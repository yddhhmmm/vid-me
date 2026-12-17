/**
 * Client-side Web Audio API engine for decoding uploaded WAV/MP3 files,
 * synthesizing deterministic demo audio tracks, and mixing Voiceover + BGM
 * simultaneously to speakers and a MediaStreamDestination for MediaRecorder.
 */

export interface DecodedAudioAsset {
  fileName: string;
  duration: number;
  buffer: AudioBuffer;
  objectUrl: string;
  isDemo?: boolean;
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Encode a mono Float32Array PCM buffer into a standard 16-bit WAV Blob.
 */
export function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Synthesize a 12-second voiceover narration cadence WAV (4 clear tonal phrases)
 * so demo mode plays real Web Audio API speech-paced audio and records into video.
 */
export function createDemoVoiceoverFile(durationSec = 12): File {
  const sampleRate = 24000;
  const length = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(length);

  // 4 distinct educational cadence phrases (one per 3-second scene)
  const phraseRoots = [220, 246.94, 261.63, 293.66];
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const sceneIdx = Math.min(3, Math.floor(t / (durationSec / 4)));
    const localT = t - sceneIdx * (durationSec / 4);
    const sceneLen = durationSec / 4;

    // Natural spoken syllable envelope (4-5 syllables per phrase, brief pause before scene cut)
    const phraseWindow =
      localT < 0.12
        ? localT / 0.12
        : localT > sceneLen - 0.35
          ? Math.max(0, (sceneLen - localT) / 0.35)
          : 1;
    const syllableMod = 0.55 + 0.45 * Math.sin(localT * Math.PI * 5.2) ** 2;

    const baseFreq = phraseRoots[sceneIdx] * (1 + 0.04 * Math.sin(localT * 2.1));
    // Warm vocal-like harmonic stack (fundamental + 2nd + 3rd formant warmth)
    const wave =
      0.52 * Math.sin(2 * Math.PI * baseFreq * t) +
      0.26 * Math.sin(2 * Math.PI * baseFreq * 2 * t) +
      0.12 * Math.sin(2 * Math.PI * baseFreq * 3 * t) +
      0.06 * Math.sin(2 * Math.PI * baseFreq * 4.5 * t);

    samples[i] = wave * phraseWindow * syllableMod * 0.38;
  }

  const blob = encodeWavBlob(samples, sampleRate);
  return new File([blob], 'demo-voiceover-petrichor.wav', { type: 'audio/wav' });
}

/**
 * Synthesize a warm ambient lo-fi chord bed WAV for Demo BGM.
 */
export function createDemoBgmFile(durationSec = 12): File {
  const sampleRate = 24000;
  const length = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(length);

  // Warm ambient chord progression (Dm9 -> BbMaj7 -> Fmaj7 -> Csus2)
  const chords = [
    [146.83, 220.0, 261.63, 329.63],
    [116.54, 174.61, 220.0, 293.66],
    [174.61, 220.0, 261.63, 329.63],
    [130.81, 196.0, 293.66, 392.0],
  ];

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(3, Math.floor(t / (durationSec / 4)));
    const chord = chords[chordIdx];
    const localT = t % (durationSec / 4);
    const fadeEdge =
      localT < 0.25 ? localT / 0.25 : localT > 2.75 ? (3.0 - localT) / 0.25 : 1;

    let mix = 0;
    for (let c = 0; c < chord.length; c++) {
      mix += Math.sin(2 * Math.PI * chord[c] * t + c * 0.7) * 0.22;
    }
    // Gentle rain-drop pluck pulse every 0.75s
    const beatT = t % 0.75;
    const pluckEnv = Math.exp(-beatT * 7.5);
    const pluckFreq = chord[(Math.floor(t / 0.75) + chordIdx) % chord.length] * 2;
    const pluck = Math.sin(2 * Math.PI * pluckFreq * t) * pluckEnv * 0.18;

    samples[i] = (mix * (0.75 + 0.25 * fadeEdge) + pluck) * 0.45;
  }

  const blob = encodeWavBlob(samples, sampleRate);
  return new File([blob], 'demo-bgm-hujan-ambient.wav', { type: 'audio/wav' });
}

/**
 * Decode an uploaded audio File/Blob into a Web Audio AudioBuffer.
 */
export async function decodeAudioFile(
  file: File,
  isDemo = false
): Promise<DecodedAudioAsset> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const tempCtx = new AudioCtx();
  try {
    const buffer = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
    const objectUrl = URL.createObjectURL(file);
    return {
      fileName: file.name,
      duration: buffer.duration,
      buffer,
      objectUrl,
      isDemo,
    };
  } finally {
    await tempCtx.close().catch(() => undefined);
  }
}

/**
 * Real-time Web Audio API mixer that plays synchronized Voiceover + looped BGM
 * with dynamic BGM gain control, outputting to speakers and/or MediaRecorder.
 */
export class AudioMixerSession {
  private ctx: AudioContext | null = null;
  private voSource: AudioBufferSourceNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private voGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  public async start(options: {
    voiceover: AudioBuffer | null;
    bgm: AudioBuffer | null;
    bgmVolume: number;
    offsetSeconds: number;
    durationSeconds: number;
    monitorSpeakers: boolean;
    captureStream: boolean;
  }): Promise<MediaStream | null> {
    this.stop();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await Promise.race([
        ctx.resume().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 250)),
      ]);
    }
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1.0;

    if (options.monitorSpeakers) {
      masterGain.connect(ctx.destination);
    }

    if (options.captureStream) {
      this.streamDest = ctx.createMediaStreamDestination();
      masterGain.connect(this.streamDest);
    }

    const startOffset = Math.max(0, options.offsetSeconds);
    const remaining = Math.max(0.05, options.durationSeconds - startOffset);

    if (options.voiceover) {
      const voSource = ctx.createBufferSource();
      voSource.buffer = options.voiceover;
      const voGain = ctx.createGain();
      voGain.gain.value = 1.0;
      voSource.connect(voGain);
      voGain.connect(masterGain);

      if (startOffset < options.voiceover.duration) {
        voSource.start(0, startOffset, Math.min(remaining, options.voiceover.duration - startOffset));
      }
      this.voSource = voSource;
      this.voGain = voGain;
    }

    if (options.bgm) {
      const bgmSource = ctx.createBufferSource();
      bgmSource.buffer = options.bgm;
      bgmSource.loop = true;
      const bgmGain = ctx.createGain();
      const targetVol = Math.max(0, Math.min(1, options.bgmVolume));
      bgmGain.gain.setValueAtTime(targetVol, ctx.currentTime);

      // Gentle fade-out during the final 0.7s buffer tail
      if (remaining > 0.85) {
        const fadeStart = ctx.currentTime + Math.max(0, remaining - 0.7);
        bgmGain.gain.setValueAtTime(targetVol, fadeStart);
        bgmGain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + remaining);
      }

      bgmSource.connect(bgmGain);
      bgmGain.connect(masterGain);

      const bgmOffset = options.bgm.duration > 0 ? startOffset % options.bgm.duration : 0;
      bgmSource.start(0, bgmOffset, remaining);
      this.bgmSource = bgmSource;
      this.bgmGain = bgmGain;
    }

    return this.streamDest ? this.streamDest.stream : null;
  }

  public setBgmVolume(volume: number): void {
    if (this.bgmGain && this.ctx) {
      const clamped = Math.max(0, Math.min(1, volume));
      this.bgmGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
  }

  public stop(): void {
    try {
      this.voSource?.stop();
    } catch {
      // already stopped
    }
    try {
      this.bgmSource?.stop();
    } catch {
      // already stopped
    }
    this.voSource = null;
    this.bgmSource = null;
    this.voGain = null;
    this.bgmGain = null;
    this.streamDest = null;

    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
