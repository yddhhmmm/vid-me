import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BADGE_SLIDE_DURATION,
  CROSSFADE_DURATION,
  END_BUFFER_SECONDS,
  SUBTITLE_POP_DURATION,
  buildProportionalSubtitles,
  chunkTextIntoShortPhrases,
  computeBadgeSlideIn,
  computeKenBurnsTransform,
  computeSceneMix,
  computeSceneRanges,
  computeSubtitlePopIn,
  computeVideoPlayback,
  formatTimecode,
  getActiveSubtitle,
  parseKeywords,
  parseTimedSubtitles,
  resolveSubtitles,
  tokenizeSubtitleLine,
} from './timeline';

test('constants enforce 0.5s cross-dissolve and +0.8s end buffer', () => {
  assert.equal(CROSSFADE_DURATION, 0.5);
  assert.equal(END_BUFFER_SECONDS, 0.8);
  assert.equal(SUBTITLE_POP_DURATION, 0.15);
});

test('parseKeywords trims, deduplicates, and sorts longest first', () => {
  const result = parseKeywords('Petrichor, Geosmin, aerosol, PETRICHOR, bau hujan');
  assert.deepEqual(result, ['Petrichor', 'bau hujan', 'Geosmin', 'aerosol']);
});

test('tokenizeSubtitleLine highlights keywords case-insensitively and preserves punctuation', () => {
  const keywords = parseKeywords('Petrichor, Geosmin, Aerosol');
  const tokens = tokenizeSubtitleLine(
    'Aroma Petrichor berasal dari senyawa geosmin yang terangkat menjadi aerosol!',
    keywords
  );

  const highlighted = tokens.filter((t) => t.isKeyword).map((t) => t.text);
  assert.deepEqual(highlighted, ['Petrichor', 'geosmin', 'aerosol']);
  assert.equal(
    tokens.map((t) => t.text).join(''),
    'Aroma Petrichor berasal dari senyawa geosmin yang terangkat menjadi aerosol!'
  );
});

test('chunkTextIntoShortPhrases breaks paragraphs into 4-6 word dynamic chunks without orphan 1-word tails', () => {
  const sentence =
    'Pernahkah kamu mencium aroma segar Petrichor saat hujan pertama turun ke tanah kering?';
  const chunks = chunkTextIntoShortPhrases(sentence, 4, 6);

  assert.ok(chunks.length >= 2, 'Long sentence should split into multiple short chunks');
  for (const chunk of chunks) {
    const wordCount = chunk.split(/\s+/).length;
    assert.ok(wordCount <= 6, `Chunk "${chunk}" exceeded 6 words (${wordCount})`);
    assert.ok(wordCount >= 2, `Chunk "${chunk}" should not be a 1-word orphan`);
  }
  assert.equal(chunks.join(' '), sentence);
});

test('parseTimedSubtitles parses timestamps and auto-chunks long lines within their interval', () => {
  const script = `
    00:00 - 00:03 | Pernahkah kamu mencium aroma segar Petrichor saat hujan pertama turun ke tanah?
    [3 - 6.5] Geosmin dilepaskan bakteri tanah.
  `;
  const parsed = parseTimedSubtitles(script, 12);
  assert.ok(parsed.length >= 3, 'First long timed line should split into multiple chunks');
  assert.equal(parsed[0].start, 0);
  const lastChunkOfFirst = parsed.filter((p) => p.id.startsWith('timed-0')).at(-1);
  assert.equal(lastChunkOfFirst?.end, 3);
  const secondEntry = parsed.find((p) => p.id.startsWith('timed-1'));
  assert.equal(secondEntry?.start, 3);
  assert.equal(secondEntry?.end, 6.5);
});

test('buildProportionalSubtitles distributes dynamic short chunks continuously up to audioDuration', () => {
  const script = [
    'Kalimat pertama pendek sekali.',
    'Kalimat kedua jauh lebih panjang untuk menguji pembagian durasi dan pemecahan kata pendek.',
    'Kalimat ketiga sedang saja.',
    'Kalimat keempat penutup.',
  ].join('\n');

  const subs = buildProportionalSubtitles(script, 16);
  assert.ok(subs.length >= 5);
  assert.equal(subs[0].start, 0);
  assert.ok(Math.abs(subs[subs.length - 1].end - 16) < 0.001);
});

test('resolveSubtitles adds +0.8s end buffer to scene 4 while subtitles fit audioDuration cleanly', () => {
  const script = [
    'Adegan satu tentang aroma Petrichor saat hujan pertama turun menyapa tanah kering.',
    'Adegan dua menjelaskan senyawa Geosmin di tanah kering yang menyerap air hujan.',
    'Adegan tiga tetesan air memecah gelembung mikro melepaskan Aerosol ke udara.',
    'Adegan empat membawa aroma segar itu langsung ke indra penciuman kita.',
  ].join('\n');

  const { subtitles, sceneRanges, totalVideoDuration } = resolveSubtitles(
    script,
    'auto',
    12,
    END_BUFFER_SECONDS
  );

  assert.equal(totalVideoDuration, 12.8);
  assert.equal(sceneRanges.length, 4);
  assert.equal(sceneRanges[3].end, 12.8);
  assert.ok(subtitles.length >= 8, '4 paragraphs should split into dynamic 4-6 word chunks');
  assert.ok(Math.abs(subtitles[subtitles.length - 1].end - 12) < 0.001);
  // Last subtitle lingers gracefully during the +0.8s tail
  assert.equal(getActiveSubtitle(subtitles, 12.5)?.id, subtitles[subtitles.length - 1].id);
});

test('computeSceneMix executes smooth 0.5s cross-dissolve between scenes', () => {
  const ranges = computeSceneRanges(12, 'timed', [], END_BUFFER_SECONDS);
  // Scene 0: [0, 3], Scene 1: [3, 6]
  const steady = computeSceneMix(1.5, ranges, CROSSFADE_DURATION);
  assert.equal(steady.primaryIndex, 0);
  assert.equal(steady.isTransitioning, false);

  // Midpoint of 0.5s cross-dissolve at 3.0 - 0.25 = 2.75s
  const midpoint = computeSceneMix(2.75, ranges, CROSSFADE_DURATION);
  assert.equal(midpoint.isTransitioning, true);
  assert.equal(midpoint.primaryIndex, 0);
  assert.equal(midpoint.secondaryIndex, 1);
  assert.ok(Math.abs(midpoint.primaryAlpha - 0.5) < 0.01);
  assert.ok(Math.abs(midpoint.secondaryAlpha - 0.5) < 0.01);

  const after = computeSceneMix(3.1, ranges, CROSSFADE_DURATION);
  assert.equal(after.primaryIndex, 1);
  assert.equal(after.isTransitioning, false);
});

test('computeKenBurnsTransform smoothly zooms from 1.00 to 1.06 across scene', () => {
  const start = computeKenBurnsTransform(0, 3, 0);
  const mid = computeKenBurnsTransform(1.5, 3, 0);
  const end = computeKenBurnsTransform(3, 3, 0);

  assert.equal(start.scale, 1.0);
  assert.ok(mid.scale > 1.02 && mid.scale < 1.04);
  assert.ok(Math.abs(end.scale - 1.06) < 0.001);
});

test('computeSubtitlePopIn and computeBadgeSlideIn ease smoothly to resting state', () => {
  const popStart = computeSubtitlePopIn(0);
  const popEnd = computeSubtitlePopIn(SUBTITLE_POP_DURATION);
  assert.equal(popStart.opacity, 0);
  assert.ok(popStart.offsetY > 20);
  assert.equal(popEnd.opacity, 1);
  assert.equal(popEnd.offsetY, 0);
  assert.equal(popEnd.scale, 1);

  const badgeStart = computeBadgeSlideIn(0);
  const badgeEnd = computeBadgeSlideIn(BADGE_SLIDE_DURATION);
  assert.equal(badgeStart.opacity, 0);
  assert.ok(badgeStart.offsetX < -40);
  assert.equal(badgeEnd.opacity, 1);
  assert.equal(badgeEnd.offsetX, 0);
});

test('computeVideoPlayback adjusts speed in speed mode and loops at 1x in loop mode', () => {
  const speedFit = computeVideoPlayback(6, 3, 1.5, 'speed');
  assert.equal(speedFit.playbackRate, 2);
  assert.equal(speedFit.targetTime, 3);

  const loopFit = computeVideoPlayback(2, 5, 4.5, 'loop');
  assert.equal(loopFit.playbackRate, 1);
  assert.ok(Math.abs(loopFit.targetTime - 0.5) < 0.001);
});

test('formatTimecode formats tabular MM:SS.d cleanly', () => {
  assert.equal(formatTimecode(65.43), '01:05.4');
});
