export type FitMode = 'speed' | 'loop';
export type SubtitleMode = 'auto' | 'timed';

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

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;
export const CROSSFADE_DURATION = 0.4;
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
  // Match whole words/phrases case-insensitively with Unicode-safe boundaries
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
 * Parse timed subtitle script.
 * Supported formats per line:
 *   00:00 - 00:03 | Pernahkah kamu mencium aroma Petrichor saat hujan turun?
 *   [00:00 - 00:03] Pernahkah kamu mencium aroma Petrichor?
 *   0 - 3.5 | Teks subtitle
 */
export function parseTimedSubtitles(script: string, totalDuration: number): SubtitleEntry[] {
  const safeDuration = Math.max(0.1, totalDuration);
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

    entries.push({
      id: `timed-${idx}`,
      start: clampedStart,
      end: clampedEnd,
      text,
    });
  });

  return entries.sort((a, b) => a.start - b.start);
}

/**
 * Split subtitle script proportionally by character weight across totalDuration.
 * When mode is 'auto', each non-empty line gets a proportional duration slice.
 */
export function buildProportionalSubtitles(
  script: string,
  totalDuration: number
): SubtitleEntry[] {
  const safeDuration = Math.max(0.4, totalDuration);
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return [];

  // Weight each line by character length (with a floor so very short lines remain readable)
  const weights = lines.map((line) => Math.max(12, line.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = 0;
  return lines.map((text, idx) => {
    const slice =
      idx === lines.length - 1
        ? Math.max(0.1, safeDuration - cursor)
        : (weights[idx] / totalWeight) * safeDuration;
    const start = cursor;
    const end = idx === lines.length - 1 ? safeDuration : cursor + slice;
    cursor = end;

    return {
      id: `auto-${idx}`,
      start,
      end,
      text,
      sceneIndex: Math.min(SCENE_COUNT - 1, Math.floor((idx / lines.length) * SCENE_COUNT)),
    };
  });
}

/**
 * Compute the 4 scene time ranges spanning [0, totalDuration].
 * If auto mode has exactly 4 subtitle blocks, scene boundaries align proportionally
 * to those 4 blocks (clamped to a healthy minimum duration so cross-fade stays smooth).
 * Otherwise, divides totalDuration evenly into 4 equal scene ranges.
 */
export function computeSceneRanges(
  totalDuration: number,
  subtitleMode: SubtitleMode,
  subtitles: SubtitleEntry[]
): SceneRange[] {
  const safeDuration = Math.max(1.6, totalDuration);

  if (subtitleMode === 'auto' && subtitles.length === SCENE_COUNT) {
    // Ensure each scene is at least 12% of total duration for visual stability
    const minShare = safeDuration * 0.12;
    const rawDurations = subtitles.map((s) => Math.max(minShare, s.end - s.start));
    const sum = rawDurations.reduce((a, b) => a + b, 0);

    let cursor = 0;
    return rawDurations.map((raw, index) => {
      const duration =
        index === SCENE_COUNT - 1
          ? Math.max(0.2, safeDuration - cursor)
          : (raw / sum) * safeDuration;
      const start = cursor;
      const end = index === SCENE_COUNT - 1 ? safeDuration : cursor + duration;
      cursor = end;
      return { index, start, end, duration };
    });
  }

  const segment = safeDuration / SCENE_COUNT;
  return Array.from({ length: SCENE_COUNT }, (_, index) => {
    const start = index * segment;
    const end = index === SCENE_COUNT - 1 ? safeDuration : (index + 1) * segment;
    return {
      index,
      start,
      end,
      duration: end - start,
    };
  });
}

/**
 * Resolve active subtitles cleanly against the final computed scene ranges when
 * in auto mode with 4 blocks so subtitles and scenes switch in exact lockstep.
 */
export function resolveSubtitles(
  script: string,
  mode: SubtitleMode,
  totalDuration: number
): { subtitles: SubtitleEntry[]; sceneRanges: SceneRange[] } {
  const safeDuration = Math.max(1.6, totalDuration);
  if (mode === 'timed') {
    const parsed = parseTimedSubtitles(script, safeDuration);
    const sceneRanges = computeSceneRanges(safeDuration, 'timed', parsed);
    return { subtitles: parsed, sceneRanges };
  }

  const rawAuto = buildProportionalSubtitles(script, safeDuration);
  const sceneRanges = computeSceneRanges(safeDuration, 'auto', rawAuto);

  if (rawAuto.length === SCENE_COUNT) {
    const aligned = rawAuto.map((entry, idx) => ({
      ...entry,
      start: sceneRanges[idx].start,
      end: sceneRanges[idx].end,
      sceneIndex: idx,
    }));
    return { subtitles: aligned, sceneRanges };
  }

  return { subtitles: rawAuto, sceneRanges };
}

/**
 * Find the active subtitle entry at a given playback timestamp.
 */
export function getActiveSubtitle(
  subtitles: SubtitleEntry[],
  currentTime: number
): SubtitleEntry | null {
  for (let i = 0; i < subtitles.length; i++) {
    const item = subtitles[i];
    const isLast = i === subtitles.length - 1;
    if (
      currentTime >= item.start &&
      (currentTime < item.end || (isLast && currentTime <= item.end + 0.05))
    ) {
      return item;
    }
  }
  return null;
}

/**
 * Smoothstep easing for cinematic cross-fades.
 */
function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Compute which scene(s) should be drawn at `currentTime`, including
 * a smooth 0.4s cross-fade centered/ending cleanly at each scene boundary.
 * The cross-fade begins `fadeDuration` seconds before the end of scene i,
 * blending outgoing scene i (1 -> 0) into incoming scene i+1 (0 -> 1).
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

  // Check if we are in the final `fadeDuration` window of a non-final scene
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

  // Loop mode plays at 1.0x and wraps seamlessly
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
