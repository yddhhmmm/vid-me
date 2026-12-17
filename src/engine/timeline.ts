export type FitMode = 'speed' | 'loop';
export type SubtitleMode = 'auto' | 'timed';
export type SubtitleStyle = 'clean' | 'slim-pill';
export type CalloutPosition = 'top-left' | 'near-subject';

export interface SceneRange {
  index: number;
  start: number;
  end: number;
  duration: number;
}

export interface SubtitleEntry {
  id: string;
  start: number;
  end: number;
  text: string;
  sceneIndex?: number;
}

export interface SubtitleToken {
  text: string;
  isKeyword: boolean;
}

export interface SceneMixResult {
  primaryIndex: number;
  primaryAlpha: number;
  primaryLocalTime: number;
  primarySceneDuration: number;
  secondaryIndex: number | null;
  secondaryAlpha: number;
  secondaryLocalTime: number;
  secondarySceneDuration: number;
  isTransitioning: boolean;
}

export interface VideoPlaybackParams {
  playbackRate: number;
  targetTime: number;
}

export interface KenBurnsTransform {
  scale: number;
  panX: number;
  panY: number;
}

export interface PopInAnimation {
  opacity: number;
  offsetY: number;
  scale: number;
}

export interface SlideInAnimation {
  opacity: number;
  offsetX: number;
}

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;
export const CROSSFADE_DURATION = 0.5;
export const END_BUFFER_SECONDS = 0.8;
export const SUBTITLE_POP_DURATION = 0.15;
export const BADGE_SLIDE_DURATION = 0.38;
export const PUNCH_IN_MIN_SCENE_DURATION = 10;
export const PUNCH_IN_TARGET_SCALE = 1.08;
export const PUNCH_IN_EASE_DURATION = 0.35;
export const SCENE_COUNT = 4;

/**
 * Parse comma- or newline-separated keywords into clean, unique tokens
 * sorted longest-first so multi-word phrases match before substrings.
 */
export function parseKeywords(raw: string): string[] {
  const parts = raw
    .split(/[,\n;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  const seen = new Set<string>();
  const unique: string[] = [];

  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(part);
    }
  }

  return unique.sort((a, b) => b.length - a.length);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Split a subtitle string into styled word/phrase segments where matching
 * keywords receive isKeyword = true (#FACC15) and other text gets #FFFFFF.
 */
export function tokenizeSubtitleLine(text: string, keywords: string[]): SubtitleToken[] {
  if (!text) return [];
  const cleanedKeywords = keywords.map((k) => k.trim()).filter(Boolean);
  if (cleanedKeywords.length === 0) {
    return [{ text, isKeyword: false }];
  }

  const sorted = [...cleanedKeywords].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${sorted.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`,
    'giu'
  );

  const tokens: SubtitleToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      tokens.push({
        text: text.slice(lastIndex, matchIndex),
        isKeyword: false,
      });
    }
    tokens.push({
      text: match[0],
      isKeyword: true,
    });
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push({
      text: text.slice(lastIndex),
      isKeyword: false,
    });
  }

  return tokens;
}

/**
 * Split any sentence or paragraph into punchy dynamic subtitle chunks
 * of 4-6 words max (fits cleanly in 1-2 short lines) without orphan 1-word tails.
 */
export function chunkTextIntoShortPhrases(
  text: string,
  minWords = 4,
  maxWords = 6
): string[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);

  if (words.length === 0) return [];
  if (words.length <= maxWords) return [words.join(' ')];

  const chunks: string[][] = [];
  let current: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    current.push(word);

    const remaining = words.length - (i + 1);
    const endsPunctuation = /[,.;:!?]$/.test(word);

    // Prefer breaking naturally on punctuation when we have 3+ words and enough left
    if (endsPunctuation && current.length >= Math.max(3, minWords - 1) && remaining >= 2) {
      chunks.push(current);
      current = [];
      continue;
    }

    // Target balanced split when near the end so we never leave a 1-2 word orphan chunk
    if (current.length >= maxWords) {
      chunks.push(current);
      current = [];
    } else if (
      current.length >= minWords &&
      remaining > 0 &&
      remaining < minWords &&
      current.length + remaining > maxWords
    ) {
      // Split remaining evenly across two balanced chunks (e.g. 7 words -> 4 + 3)
      const splitPoint = Math.ceil((current.length + remaining) / 2);
      if (current.length >= splitPoint) {
        chunks.push(current);
        current = [];
      }
    }
  }

  if (current.length > 0) {
    // Rebalance if last chunk is a tiny 1-word orphan and previous chunk can lend a word
    if (current.length === 1 && chunks.length > 0 && chunks[chunks.length - 1].length >= 4) {
      const prev = chunks[chunks.length - 1];
      const moved = prev.pop()!;
      current.unshift(moved);
    }
    chunks.push(current);
  }

  return chunks.map((group) => group.join(' '));
}

/**
 * Distribute an array of short phrase chunks proportionally across [rangeStart, rangeEnd]
 * by spoken word/character weight.
 */
function distributeChunksAcrossRange(
  chunks: string[],
  rangeStart: number,
  rangeEnd: number,
  idPrefix: string,
  sceneIndex?: number
): SubtitleEntry[] {
  if (chunks.length === 0) return [];
  const span = Math.max(0.15, rangeEnd - rangeStart);
  const weights = chunks.map((c) => Math.max(8, c.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = rangeStart;
  return chunks.map((chunkText, idx) => {
    const slice =
      idx === chunks.length - 1
        ? Math.max(0.1, rangeEnd - cursor)
        : (weights[idx] / totalWeight) * span;
    const start = cursor;
    const end = idx === chunks.length - 1 ? rangeEnd : cursor + slice;
    cursor = end;

    return {
      id: `${idPrefix}-c${idx}`,
      start,
      end,
      text: chunkText,
      sceneIndex,
    };
  });
}

/**
 * Parse a timecode string like "00:03.5", "01:12", or "4.5" into seconds.
 */
export function parseTimecode(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(':');
  if (parts.length === 1) {
    const sec = Number(parts[0].replace(',', '.'));
    return Number.isFinite(sec) && sec >= 0 ? sec : null;
  }
  if (parts.length === 2) {
    const min = Number(parts[0]);
    const sec = Number(parts[1].replace(',', '.'));
    if (Number.isFinite(min) && Number.isFinite(sec) && min >= 0 && sec >= 0) {
      return min * 60 + sec;
    }
    return null;
  }
  if (parts.length === 3) {
    const hr = Number(parts[0]);
    const min = Number(parts[1]);
    const sec = Number(parts[2].replace(',', '.'));
    if (
      Number.isFinite(hr) &&
      Number.isFinite(min) &&
      Number.isFinite(sec) &&
      hr >= 0 &&
      min >= 0 &&
      sec >= 0
    ) {
      return hr * 3600 + min * 60 + sec;
    }
    return null;
  }

  return null;
}

/**
 * Parse timed subtitle script and auto-chunk long lines (> 6 words) into
 * proportional 4-6 word dynamic displays within each timed interval.
 */
export function parseTimedSubtitles(script: string, audioDuration: number): SubtitleEntry[] {
  const safeDuration = Math.max(0.1, audioDuration);
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const entries: SubtitleEntry[] = [];
  const lineRegex =
    /^\[?\s*(\d+(?::\d+)*(?:[.,]\d+)?)\s*(?:-|–|-->|to)\s*(\d+(?::\d+)*(?:[.,]\d+)?)\s*\]?\s*(?:\||:|-)?\s*(.+)$/i;

  lines.forEach((line, idx) => {
    const match = line.match(lineRegex);
    if (!match) return;

    const start = parseTimecode(match[1]);
    const end = parseTimecode(match[2]);
    const text = match[3].trim();

    if (start === null || end === null || !text) return;
    const clampedStart = Math.max(0, Math.min(start, safeDuration));
    const clampedEnd = Math.max(clampedStart + 0.1, Math.min(end, safeDuration));

    const phrases = chunkTextIntoShortPhrases(text, 4, 6);
    const chunkedEntries = distributeChunksAcrossRange(
      phrases,
      clampedStart,
      clampedEnd,
      `timed-${idx}`
    );
    entries.push(...chunkedEntries);
  });

  return entries.sort((a, b) => a.start - b.start);
}

/**
 * Split subtitle script into paragraph blocks distributed proportionally across audioDuration,
 * then break each block into crisp 4-6 word dynamic subtitle chunks.
 */
export function buildProportionalSubtitles(
  script: string,
  audioDuration: number
): SubtitleEntry[] {
  const safeDuration = Math.max(0.4, audioDuration);
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return [];

  const weights = lines.map((line) => Math.max(12, line.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  const allEntries: SubtitleEntry[] = [];
  let cursor = 0;

  lines.forEach((line, idx) => {
    const slice =
      idx === lines.length - 1
        ? Math.max(0.1, safeDuration - cursor)
        : (weights[idx] / totalWeight) * safeDuration;
    const start = cursor;
    const end = idx === lines.length - 1 ? safeDuration : cursor + slice;
    cursor = end;

    const sceneIndex = Math.min(
      SCENE_COUNT - 1,
      Math.floor((idx / lines.length) * SCENE_COUNT)
    );
    const phrases = chunkTextIntoShortPhrases(line, 4, 6);
    allEntries.push(
      ...distributeChunksAcrossRange(phrases, start, end, `auto-${idx}`, sceneIndex)
    );
  });

  return allEntries;
}

/**
 * Compute the 4 scene time ranges across `audioDuration + endBuffer`.
 * Scene 1..3 align to the voiceover narrative blocks; Scene 4 includes the
 * +0.8s tail buffer so the final spoken word is never clipped.
 */
export function computeSceneRanges(
  audioDuration: number,
  subtitleMode: SubtitleMode,
  rawParagraphLines: string[],
  endBuffer: number = END_BUFFER_SECONDS
): SceneRange[] {
  const safeAudio = Math.max(1.6, audioDuration);
  const safeBuffer = Math.max(0, endBuffer);
  const totalVideoDuration = safeAudio + safeBuffer;

  if (subtitleMode === 'auto' && rawParagraphLines.length === SCENE_COUNT) {
    const minShare = safeAudio * 0.14;
    const weights = rawParagraphLines.map((line) => Math.max(12, line.length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const rawDurations = weights.map((w) => Math.max(minShare, (w / totalWeight) * safeAudio));
    const sum = rawDurations.reduce((a, b) => a + b, 0);

    let cursor = 0;
    return rawDurations.map((raw, index) => {
      const audioSlice =
        index === SCENE_COUNT - 1
          ? Math.max(0.2, safeAudio - cursor)
          : (raw / sum) * safeAudio;
      const start = cursor;
      const end = index === SCENE_COUNT - 1 ? totalVideoDuration : cursor + audioSlice;
      cursor = index === SCENE_COUNT - 1 ? totalVideoDuration : cursor + audioSlice;
      return { index, start, end, duration: end - start };
    });
  }

  const segment = safeAudio / SCENE_COUNT;
  return Array.from({ length: SCENE_COUNT }, (_, index) => {
    const start = index * segment;
    const end = index === SCENE_COUNT - 1 ? totalVideoDuration : (index + 1) * segment;
    return {
      index,
      start,
      end,
      duration: end - start,
    };
  });
}

/**
 * Resolve dynamic 4-6 word subtitle chunks and the 4 scene ranges (with +0.8s tail buffer)
 * in exact lockstep with the voiceover duration.
 */
export function resolveSubtitles(
  script: string,
  mode: SubtitleMode,
  audioDuration: number,
  endBuffer: number = END_BUFFER_SECONDS
): {
  subtitles: SubtitleEntry[];
  sceneRanges: SceneRange[];
  totalVideoDuration: number;
} {
  const safeAudio = Math.max(1.6, audioDuration);
  const safeBuffer = Math.max(0, endBuffer);
  const totalVideoDuration = safeAudio + safeBuffer;

  const nonEmptyLines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const sceneRanges = computeSceneRanges(safeAudio, mode, nonEmptyLines, safeBuffer);

  if (mode === 'timed') {
    const parsed = parseTimedSubtitles(script, safeAudio);
    return { subtitles: parsed, sceneRanges, totalVideoDuration };
  }

  // When 4 lines are given in auto mode, chunk each line strictly within its matching scene's audio window
  if (nonEmptyLines.length === SCENE_COUNT) {
    const aligned: SubtitleEntry[] = [];
    nonEmptyLines.forEach((line, idx) => {
      const range = sceneRanges[idx];
      const audioEnd = idx === SCENE_COUNT - 1 ? safeAudio : range.end;
      const phrases = chunkTextIntoShortPhrases(line, 4, 6);
      aligned.push(
        ...distributeChunksAcrossRange(phrases, range.start, audioEnd, `scene-${idx}`, idx)
      );
    });
    return { subtitles: aligned, sceneRanges, totalVideoDuration };
  }

  const rawAuto = buildProportionalSubtitles(script, safeAudio);
  return { subtitles: rawAuto, sceneRanges, totalVideoDuration };
}

/**
 * Find the active subtitle chunk at a given playback timestamp.
 * Allows the final subtitle chunk to linger gracefully during the +0.8s tail buffer.
 */
export function getActiveSubtitle(
  subtitles: SubtitleEntry[],
  currentTime: number,
  tailLingerSeconds = END_BUFFER_SECONDS
): SubtitleEntry | null {
  for (let i = 0; i < subtitles.length; i++) {
    const item = subtitles[i];
    const isLast = i === subtitles.length - 1;
    const effectiveEnd = isLast ? item.end + tailLingerSeconds : item.end;
    if (currentTime >= item.start && currentTime <= effectiveEnd) {
      return item;
    }
  }
  return null;
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Determine the local trigger time (seconds from scene start) for automatic
 * Punch-in Zoom on scenes longer than 10 seconds. Snaps to the subtitle chunk
 * transition closest to 50% of the scene duration (within 35%–65%), or falls
 * back to exact 50% if no subtitle boundary sits in that window.
 */
export function computePunchInTriggerLocalTime(
  sceneRange: SceneRange,
  subtitles: SubtitleEntry[]
): number | null {
  if (sceneRange.duration <= PUNCH_IN_MIN_SCENE_DURATION) {
    return null;
  }

  const midpointGlobal = sceneRange.start + sceneRange.duration * 0.5;
  const windowStart = sceneRange.start + sceneRange.duration * 0.35;
  const windowEnd = sceneRange.start + sceneRange.duration * 0.65;

  let bestGlobal: number | null = null;
  let bestDistance = Infinity;

  for (const sub of subtitles) {
    if (sub.start >= windowStart && sub.start <= windowEnd) {
      const dist = Math.abs(sub.start - midpointGlobal);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestGlobal = sub.start;
      }
    }
  }

  const chosenGlobal = bestGlobal ?? midpointGlobal;
  return Math.max(0.5, chosenGlobal - sceneRange.start);
}

/**
 * Compute continuous Ken Burns slow camera zoom (1.00 -> 1.06) and gentle
 * alternating pan across each scene, plus optional automatic Punch-in Zoom
 * to 1.08x (0.35s fast ease-out, slightly centered toward subject) near 50%
 * for scenes longer than 10 seconds.
 */
export function computeKenBurnsTransform(
  localTime: number,
  sceneDuration: number,
  sceneIndex: number,
  options?: {
    punchInEnabled?: boolean;
    punchInTriggerLocalTime?: number | null;
  }
): KenBurnsTransform {
  const safeDuration = Math.max(0.1, sceneDuration);
  const progress = Math.max(0, Math.min(1, localTime / safeDuration));
  const eased = progress * 0.8 + smoothstep(progress) * 0.2;
  const baseScale = 1.0 + 0.06 * eased;

  const dirX = sceneIndex % 2 === 0 ? 1 : -1;
  const dirY = sceneIndex % 3 === 0 ? -1 : 1;
  let panX = dirX * (eased - 0.5) * 24;
  let panY = dirY * (eased - 0.5) * 20;

  const trigger = options?.punchInTriggerLocalTime ?? null;
  if (
    options?.punchInEnabled &&
    safeDuration > PUNCH_IN_MIN_SCENE_DURATION &&
    trigger !== null &&
    localTime >= trigger
  ) {
    // Capture the base Ken Burns scale right at the trigger moment so there is zero jump
    const triggerProgress = Math.max(0, Math.min(1, trigger / safeDuration));
    const triggerEased = triggerProgress * 0.8 + smoothstep(triggerProgress) * 0.2;
    const scaleAtTrigger = 1.0 + 0.06 * triggerEased;

    const punchElapsed = localTime - trigger;
    const punchT = Math.max(0, Math.min(1, punchElapsed / PUNCH_IN_EASE_DURATION));
    const punchEase = easeOutCubic(punchT);

    // Snappy 0.35s punch-in to 1.08x, then subtle micro-drift (+0.012x) through scene end
    const afterStart = trigger + PUNCH_IN_EASE_DURATION;
    const afterSpan = Math.max(0.1, safeDuration - afterStart);
    const afterProgress =
      localTime > afterStart
        ? Math.max(0, Math.min(1, (localTime - afterStart) / afterSpan))
        : 0;

    const scale =
      scaleAtTrigger +
      (PUNCH_IN_TARGET_SCALE - scaleAtTrigger) * punchEase +
      afterProgress * 0.012;

    // Pull framing slightly closer toward center of subject on punch-in
    const centerPull = 1 - punchEase * 0.65;
    panX *= centerPull;
    panY *= centerPull;

    return { scale, panX, panY };
  }

  return { scale: baseScale, panX, panY };
}

/**
 * Compute smooth 0.15s pop-in / fade-up animation whenever a new subtitle chunk appears.
 */
export function computeSubtitlePopIn(
  elapsedInChunk: number,
  duration: number = SUBTITLE_POP_DURATION
): PopInAnimation {
  const t = Math.max(0, Math.min(1, elapsedInChunk / Math.max(0.01, duration)));
  const eased = easeOutCubic(t);
  return {
    opacity: eased,
    offsetY: (1 - eased) * 26,
    scale: 0.94 + 0.06 * eased,
  };
}

/**
 * Compute smooth slide-in animation for the glassmorphism Callout Badge at each scene start.
 */
export function computeBadgeSlideIn(
  localTime: number,
  duration: number = BADGE_SLIDE_DURATION
): SlideInAnimation {
  const t = Math.max(0, Math.min(1, localTime / Math.max(0.01, duration)));
  const eased = easeOutCubic(t);
  const rawOffset = (1 - eased) * -48;
  return {
    opacity: eased,
    offsetX: rawOffset === 0 ? 0 : rawOffset,
  };
}

/**
 * Compute which scene(s) should be drawn at `currentTime`, including
 * a smooth 0.5s cross-dissolve ending cleanly at each scene boundary.
 */
export function computeSceneMix(
  currentTime: number,
  sceneRanges: SceneRange[],
  fadeDuration: number = CROSSFADE_DURATION
): SceneMixResult {
  if (sceneRanges.length === 0) {
    return {
      primaryIndex: 0,
      primaryAlpha: 1,
      primaryLocalTime: 0,
      primarySceneDuration: 1,
      secondaryIndex: null,
      secondaryAlpha: 0,
      secondaryLocalTime: 0,
      secondarySceneDuration: 1,
      isTransitioning: false,
    };
  }

  const totalDuration = sceneRanges[sceneRanges.length - 1].end;
  const t = Math.max(0, Math.min(currentTime, totalDuration));

  let activeIdx = sceneRanges.length - 1;
  for (let i = 0; i < sceneRanges.length; i++) {
    if (t < sceneRanges[i].end || i === sceneRanges.length - 1) {
      activeIdx = i;
      break;
    }
  }

  const currentRange = sceneRanges[activeIdx];
  const localTime = Math.max(0, t - currentRange.start);

  if (activeIdx < sceneRanges.length - 1) {
    const effectiveFade = Math.min(
      fadeDuration,
      currentRange.duration * 0.45,
      sceneRanges[activeIdx + 1].duration * 0.45
    );
    const fadeStart = currentRange.end - effectiveFade;

    if (effectiveFade > 0.01 && t >= fadeStart) {
      const rawProgress = (t - fadeStart) / effectiveFade;
      const incomingAlpha = smoothstep(rawProgress);
      const outgoingAlpha = 1 - incomingAlpha;
      const nextRange = sceneRanges[activeIdx + 1];

      return {
        primaryIndex: activeIdx,
        primaryAlpha: outgoingAlpha,
        primaryLocalTime: localTime,
        primarySceneDuration: currentRange.duration,
        secondaryIndex: activeIdx + 1,
        secondaryAlpha: incomingAlpha,
        secondaryLocalTime: Math.max(0, t - fadeStart),
        secondarySceneDuration: nextRange.duration,
        isTransitioning: true,
      };
    }
  }

  return {
    primaryIndex: activeIdx,
    primaryAlpha: 1,
    primaryLocalTime: localTime,
    primarySceneDuration: currentRange.duration,
    secondaryIndex: null,
    secondaryAlpha: 0,
    secondaryLocalTime: 0,
    secondarySceneDuration: 1,
    isTransitioning: false,
  };
}

/**
 * Calculate playbackRate and seek target for an HTMLVideoElement so that
 * it fits the target scene duration either by adjusting speed or looping.
 */
export function computeVideoPlayback(
  clipDuration: number,
  sceneDuration: number,
  localTime: number,
  fitMode: FitMode
): VideoPlaybackParams {
  const safeClip = Math.max(0.1, clipDuration);
  const safeScene = Math.max(0.1, sceneDuration);
  const safeLocal = Math.max(0, localTime);

  if (fitMode === 'speed') {
    const idealRate = safeClip / safeScene;
    const clampedRate = Math.max(0.25, Math.min(4.0, idealRate));
    const rawTime = safeLocal * clampedRate;
    const targetTime =
      rawTime >= safeClip ? rawTime % safeClip : Math.min(rawTime, Math.max(0, safeClip - 0.04));
    return {
      playbackRate: Number(clampedRate.toFixed(3)),
      targetTime,
    };
  }

  return {
    playbackRate: 1.0,
    targetTime: safeLocal % safeClip,
  };
}

/**
 * Format seconds as tabular MM:SS.d timecode.
 */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatShortDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
