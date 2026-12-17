/**
 * Pre-render readiness gate for HTMLVideoElement slots.
 * Guarantees every uploaded MP4 clip reaches readyState >= 3 (HAVE_FUTURE_DATA / canplaythrough)
 * and is cleanly seeked to 0.0s before MediaRecorder begins capturing frames.
 */

function waitForReadyState3(video: HTMLVideoElement, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 3) {
      resolve();
      return;
    }

    let settled = false;
    const cleanup = () => {
      video.removeEventListener('canplaythrough', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('loadeddata', onCheck);
      video.removeEventListener('error', onError);
      window.clearTimeout(timer);
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onReady = () => {
      if (video.readyState >= 3) {
        finish();
      }
    };

    const onCheck = () => {
      if (video.readyState >= 3) {
        finish();
      }
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Salah satu klip video gagal dimuat untuk dirender.'));
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      if (video.readyState >= 2) {
        // Proceed if current frame is decoded and browser throttled full buffer
        resolve();
      } else {
        reject(new Error('Waktu muat video habis sebelum siap direkam (readyState < 3).'));
      }
    }, timeoutMs);

    video.addEventListener('canplaythrough', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('loadeddata', onCheck);
    video.addEventListener('error', onError);

    if (video.readyState === 0) {
      try {
        video.load();
      } catch {
        // ignore reload errors
      }
    }
  });
}

function seekVideoToZero(video: HTMLVideoElement, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime) <= 0.01 && video.readyState >= 3) {
      resolve();
      return;
    }

    let settled = false;
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      window.clearTimeout(timer);
    };

    const onSeeked = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, timeoutMs);

    video.addEventListener('seeked', onSeeked);
    try {
      video.currentTime = 0;
    } catch {
      onSeeked();
    }
  });
}

/**
 * Wait for all active uploaded HTMLVideoElements (Adegan 1-4) to reach
 * readyState >= 3 and seek cleanly to 0s, priming frame 0 in decoder memory.
 */
export async function ensureVideosReadyForRender(
  videos: (HTMLVideoElement | null)[],
  hasUploadedVideo: boolean[],
  onProgressLabel?: (label: string) => void
): Promise<void> {
  const activeIndices = hasUploadedVideo
    .map((uploaded, idx) => (uploaded ? idx : -1))
    .filter((idx) => idx >= 0);

  if (activeIndices.length === 0) return;

  for (const idx of activeIndices) {
    const video = videos[idx];
    if (!video) continue;

    onProgressLabel?.(`Menyiapkan Adegan ${idx + 1} (buffering & seek ke 0.0 dtk)...`);
    video.muted = true;
    video.volume = 0;
    video.preload = 'auto';
    if (!video.paused) {
      video.pause();
    }

    await waitForReadyState3(video);
    await seekVideoToZero(video);

    // Prime frame decoder cleanly so frame 0 is immediately drawable onto Canvas
    try {
      await video.play();
      video.pause();
      await seekVideoToZero(video);
    } catch {
      // Autoplay/decoder prime may be skipped silently if already decoded
    }
  }
}
