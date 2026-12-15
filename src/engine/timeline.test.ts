import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CROSSFADE_DURATION,
  buildProportionalSubtitles,
  computeSceneMix,
  computeSceneRanges,
  computeVideoPlayback,
  formatTimecode,
  getActiveSubtitle,
  parseKeywords,
  parseTimedSubtitles,
  resolveSubtitles,
  tokenizeSubtitleLine,
} from './timeline';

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

  const reconstructed = tokens.map((t) => t.text).join('');
  assert.equal(
    reconstructed,
    'Aroma Petrichor berasal dari senyawa geosmin yang terangkat menjadi aerosol!'
  );
});

test('tokenizeSubtitleLine avoids partial word false positives', () => {
  const tokens = tokenizeSubtitleLine('Bakteri tanah dan geosminisasi tidak cocok', ['Geosmin']);
  assert.equal(tokens.some((t) => t.isKeyword), false);
});

test('parseTimedSubtitles parses MM:SS and numeric formats in sorted order', () => {
  const script = `
    00:03 - 00:06 | Senyawa Geosmin dilepaskan bakteri tanah.
    00:00 - 00:03 | Pernah mencium Petrichor saat hujan turun?
    [6 - 9.5] Tetesan air memecah gelembung Aerosol ke udara.
  `;
  const parsed = parseTimedSubtitles(script, 12);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].start, 0);
  assert.equal(parsed[0].end, 3);
  assert.equal(parsed[1].start, 3);
  assert.equal(parsed[1].end, 6);
  assert.equal(parsed[2].start, 6);
  assert.equal(parsed[2].end, 9.5);
});

test('buildProportionalSubtitles distributes duration continuously up to totalDuration', () => {
  const script = [
    'Kalimat pertama pendek.',
    'Kalimat kedua jauh lebih panjang untuk menguji pembagian durasi secara proporsional.',
    'Kalimat ketiga sedang saja.',
    'Kalimat keempat penutup.',
  ].join('\n');

  const subs = buildProportionalSubtitles(script, 16);
  assert.equal(subs.length, 4);
  assert.equal(subs[0].start, 0);
  assert.equal(subs[3].end, 16);

  const secondDur = subs[1].end - subs[1].start;
  const firstDur = subs[0].end - subs[0].start;
  assert.ok(secondDur > firstDur, 'Longer subtitle line should receive longer duration');
});

test('resolveSubtitles in auto mode aligns 4 blocks with 4 scene ranges', () => {
  const script = [
    'Adegan satu Petrichor',
    'Adegan dua Geosmin di tanah kering yang menyerap air hujan pertama',
    'Adegan tiga Aerosol',
    'Adegan empat penutup sains',
  ].join('\n');

  const { subtitles, sceneRanges } = resolveSubtitles(script, 'auto', 12);
  assert.equal(subtitles.length, 4);
  assert.equal(sceneRanges.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(subtitles[i].start, sceneRanges[i].start);
    assert.equal(subtitles[i].end, sceneRanges[i].end);
  }
  assert.equal(sceneRanges[3].end, 12);
});

test('computeSceneMix executes smooth 0.4s cross-fade between scenes', () => {
  const ranges = computeSceneRanges(12, 'timed', []);
  // Scene 0: [0, 3], Scene 1: [3, 6]
  const steady = computeSceneMix(1.5, ranges, CROSSFADE_DURATION);
  assert.equal(steady.primaryIndex, 0);
  assert.equal(steady.isTransitioning, false);
  assert.equal(steady.primaryAlpha, 1);

  // Midpoint of cross-fade at 3.0 - 0.2 = 2.8s
  const midpoint = computeSceneMix(2.8, ranges, CROSSFADE_DURATION);
  assert.equal(midpoint.isTransitioning, true);
  assert.equal(midpoint.primaryIndex, 0);
  assert.equal(midpoint.secondaryIndex, 1);
  assert.ok(Math.abs(midpoint.primaryAlpha - 0.5) < 0.01);
  assert.ok(Math.abs(midpoint.secondaryAlpha - 0.5) < 0.01);

  // After boundary at 3.1s
  const after = computeSceneMix(3.1, ranges, CROSSFADE_DURATION);
  assert.equal(after.primaryIndex, 1);
  assert.equal(after.isTransitioning, false);
});

test('computeVideoPlayback adjusts speed in speed mode and loops at 1x in loop mode', () => {
  // 6s clip squeezed into 3s scene => 2.0x speed
  const speedFit = computeVideoPlayback(6, 3, 1.5, 'speed');
  assert.equal(speedFit.playbackRate, 2);
  assert.equal(speedFit.targetTime, 3);

  // 2s clip looped over 5s scene at t=4.5 => 1.0x speed, wrapped to 0.5s
  const loopFit = computeVideoPlayback(2, 5, 4.5, 'loop');
  assert.equal(loopFit.playbackRate, 1);
  assert.ok(Math.abs(loopFit.targetTime - 0.5) < 0.001);
});

test('getActiveSubtitle and formatTimecode handle edges cleanly', () => {
  const subs = parseTimedSubtitles('00:00 - 00:03 | Halo\n00:03 - 00:06 | Dunia', 6);
  assert.equal(getActiveSubtitle(subs, 0)?.text, 'Halo');
  assert.equal(getActiveSubtitle(subs, 3.0)?.text, 'Dunia');
  assert.equal(getActiveSubtitle(subs, 6.0)?.text, 'Dunia');
  assert.equal(formatTimecode(65.43), '01:05.4');
});
