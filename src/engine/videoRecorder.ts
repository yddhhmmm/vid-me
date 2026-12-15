/**
 * Client-side MediaRecorder video export helper combining
 * canvas.captureStream(30) and Web Audio API mixed audio tracks.
 */

export interface SupportedRecorderFormat {
  mimeType: string;
  extension: 'mp4' | 'webm';
}

export function detectBestRecorderFormat(): SupportedRecorderFormat {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm' };
  }

  const candidates: SupportedRecorderFormat[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // continue checking
    }
  }

  return { mimeType: '', extension: 'webm' };
}

export interface ActiveRecordingHandle {
  recorder: MediaRecorder;
  format: SupportedRecorderFormat;
  resultPromise: Promise<{ blob: Blob; extension: 'mp4' | 'webm'; mimeType: string }>;
  stop: () => void;
}

export function startCanvasAudioRecording(
  canvas: HTMLCanvasElement,
  audioStream: MediaStream | null,
  fps = 30
): ActiveRecordingHandle {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser ini tidak mendukung MediaRecorder API.');
  }

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream();

  canvasStream.getVideoTracks().forEach((track) => combinedStream.addTrack(track));
  if (audioStream) {
    audioStream.getAudioTracks().forEach((track) => combinedStream.addTrack(track));
  }

  const format = detectBestRecorderFormat();
  const options: MediaRecorderOptions = {
    videoBitsPerSecond: 8_000_000,
    audioBitsPerSecond: 192_000,
  };
  if (format.mimeType) {
    options.mimeType = format.mimeType;
  }

  const recorder = new MediaRecorder(combinedStream, options);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const resultPromise = new Promise<{
    blob: Blob;
    extension: 'mp4' | 'webm';
    mimeType: string;
  }>((resolve, reject) => {
    recorder.onstop = () => {
      const resolvedMime =
        recorder.mimeType || format.mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: resolvedMime });
      canvasStream.getTracks().forEach((track) => track.stop());
      resolve({
        blob,
        extension: resolvedMime.includes('mp4') ? 'mp4' : 'webm',
        mimeType: resolvedMime,
      });
    };
    recorder.onerror = () => {
      canvasStream.getTracks().forEach((track) => track.stop());
      reject(new Error('Terjadi kesalahan saat merekam video dengan MediaRecorder.'));
    };
  });

  recorder.start(250);

  return {
    recorder,
    format,
    resultPromise,
    stop: () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    },
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return url;
}
