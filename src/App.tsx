import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Download, RotateCcw } from 'lucide-react';
import {
  AudioMixerSession,
  DecodedAudioAsset,
  createDemoBgmFile,
  createDemoVoiceoverFile,
  decodeAudioFile,
} from './engine/audioEngine';
import { renderCompositionFrame } from './engine/canvasRenderer';
import {
  CROSSFADE_DURATION,
  CalloutPosition,
  END_BUFFER_SECONDS,
  FitMode,
  SubtitleMode,
  SubtitleStyle,
  computeSceneMix,
  computeVideoPlayback,
  formatTimecode,
  parseKeywords,
  resolveSubtitles,
} from './engine/timeline';
import { ensureVideosReadyForRender } from './engine/videoReadiness';
import {
  ActiveRecordingHandle,
  startCanvasAudioRecording,
  triggerBlobDownload,
} from './engine/videoRecorder';
import { CalloutPanel } from './components/CalloutPanel';
import { MediaUploadPanel } from './components/MediaUploadPanel';
import { PreviewStage } from './components/PreviewStage';
import { SubtitleEditorPanel } from './components/SubtitleEditorPanel';
import {
  ActiveTab,
  DEMO_CALLOUTS,
  DEMO_KEYWORDS,
  DEMO_SCENE_TITLES,
  DEMO_SUBTITLE_AUTO,
  DEMO_SUBTITLE_TIMED,
  INITIAL_VIDEO_SLOTS,
  RenderedOutput,
  VideoSceneSlot,
} from './types/project';

const DEFAULT_EMPTY_AUDIO_DURATION = 12;

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('media');
  const [slots, setSlots] = useState<VideoSceneSlot[]>(INITIAL_VIDEO_SLOTS);
  const [voiceover, setVoiceover] = useState<DecodedAudioAsset | null>(null);
  const [bgm, setBgm] = useState<DecodedAudioAsset | null>(null);
  const [bgmVolume, setBgmVolume] = useState<number>(0.15);
  const [isLoadingAudio, setIsLoadingAudio] = useState<'voiceover' | 'bgm' | null>(null);

  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>('auto');
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>('clean');
  const [subtitleScript, setSubtitleScript] = useState<string>('');
  const [keywordsRaw, setKeywordsRaw] = useState<string>(DEMO_KEYWORDS);
  const [callouts, setCallouts] = useState<string[]>(['', '', '', '']);
  const [calloutPosition, setCalloutPosition] = useState<CalloutPosition>('top-left');
  const [enableAmbientParticles, setEnableAmbientParticles] = useState<boolean>(true);
  const [enablePunchInZoom, setEnablePunchInZoom] = useState<boolean>(true);

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activePreviewScene, setActivePreviewScene] = useState<number | null>(null);
  const [isPreparingRender, setIsPreparingRender] = useState<boolean>(false);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderStatusText, setRenderStatusText] = useState<string | null>(null);
  const [renderProgress, setRenderProgress] = useState<number>(0);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [renderedOutput, setRenderedOutput] = useState<RenderedOutput | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([null, null, null, null]);
  const frameCacheRefs = useRef<(HTMLCanvasElement | null)[]>([null, null, null, null]);
  const audioMixerRef = useRef<AudioMixerSession>(new AudioMixerSession());
  const recorderRef = useRef<ActiveRecordingHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const isRenderingRef = useRef<boolean>(false);
  const isPreparingRef = useRef<boolean>(false);
  const currentTimeRef = useRef<number>(0);

  // Initialize 4 offscreen frame caches once so uploaded videos never flash black mid-seek
  useEffect(() => {
    frameCacheRefs.current = Array.from({ length: 4 }, () => document.createElement('canvas'));
  }, []);

  // Base audio duration follows Voiceover; final video adds +0.8s buffer tail
  const audioDuration = useMemo(() => {
    if (voiceover && voiceover.duration > 0.2) {
      return voiceover.duration;
    }
    const uploadedDurations = slots.map((s) => s.duration).filter((d) => d > 0);
    if (uploadedDurations.length > 0) {
      return Math.max(4, uploadedDurations.reduce((a, b) => a + b, 0));
    }
    return DEFAULT_EMPTY_AUDIO_DURATION;
  }, [voiceover, slots]);

  const parsedKeywords = useMemo(() => parseKeywords(keywordsRaw), [keywordsRaw]);

  const {
    subtitles: resolvedSubtitles,
    sceneRanges,
    totalVideoDuration: totalDuration,
  } = useMemo(
    () => resolveSubtitles(subtitleScript, subtitleMode, audioDuration, END_BUFFER_SECONDS),
    [subtitleScript, subtitleMode, audioDuration]
  );

  // Keep latest render parameters accessible to animation frame loop without tearing down canvas
  const stateRef = useRef({
    slots,
    sceneRanges,
    resolvedSubtitles,
    parsedKeywords,
    callouts,
    totalDuration,
    voiceover,
    bgm,
    bgmVolume,
    subtitleStyle,
    calloutPosition,
    enableAmbientParticles,
    enablePunchInZoom,
  });

  useEffect(() => {
    stateRef.current = {
      slots,
      sceneRanges,
      resolvedSubtitles,
      parsedKeywords,
      callouts,
      totalDuration,
      voiceover,
      bgm,
      bgmVolume,
      subtitleStyle,
      calloutPosition,
      enableAmbientParticles,
      enablePunchInZoom,
    };
  }, [
    slots,
    sceneRanges,
    resolvedSubtitles,
    parsedKeywords,
    callouts,
    totalDuration,
    voiceover,
    bgm,
    bgmVolume,
    subtitleStyle,
    calloutPosition,
    enableAmbientParticles,
    enablePunchInZoom,
  ]);

  const drawAtTime = useCallback((timeSeconds: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const latest = stateRef.current;
    renderCompositionFrame(ctx, {
      currentTime: timeSeconds,
      totalDuration: latest.totalDuration,
      sceneRanges: latest.sceneRanges,
      slots: latest.slots.map((slot, idx) => ({
        index: idx,
        videoEl: videoRefs.current[idx],
        hasVideo: Boolean(slot.objectUrl),
        isDemo: slot.isDemo,
        callout: latest.callouts[idx] ?? '',
        lastFrameCache: frameCacheRefs.current[idx],
      })),
      subtitles: latest.resolvedSubtitles,
      keywords: latest.parsedKeywords,
      subtitleStyle: latest.subtitleStyle,
      calloutPosition: latest.calloutPosition,
      enableAmbientParticles: latest.enableAmbientParticles,
      enablePunchInZoom: latest.enablePunchInZoom,
    });
  }, []);

  const syncVideosForTime = useCallback((timeSeconds: number, playing: boolean) => {
    const latest = stateRef.current;
    const mix = computeSceneMix(timeSeconds, latest.sceneRanges, CROSSFADE_DURATION);

    const activeIndices = new Set<number>([mix.primaryIndex]);
    if (mix.isTransitioning && mix.secondaryIndex !== null) {
      activeIndices.add(mix.secondaryIndex);
    }

    // Pre-warm the upcoming scene's video 0.35s before cross-dissolve so frame 0 is ready
    const currentRange = latest.sceneRanges[mix.primaryIndex];
    if (
      playing &&
      currentRange &&
      mix.primaryIndex < latest.sceneRanges.length - 1 &&
      currentRange.end - timeSeconds <= CROSSFADE_DURATION + 0.35
    ) {
      const nextIdx = mix.primaryIndex + 1;
      const nextVideo = videoRefs.current[nextIdx];
      if (nextVideo && latest.slots[nextIdx]?.objectUrl && !activeIndices.has(nextIdx)) {
        nextVideo.muted = true;
        nextVideo.volume = 0;
        if (Math.abs(nextVideo.currentTime) > 0.08) {
          try {
            nextVideo.currentTime = 0;
          } catch {
            // ignore seek
          }
        }
      }
    }

    latest.slots.forEach((slot, idx) => {
      const video = videoRefs.current[idx];
      if (!video || !slot.objectUrl) return;

      if (!video.muted) video.muted = true;
      if (video.volume !== 0) video.volume = 0;

      if (!activeIndices.has(idx)) {
        if (!video.paused) video.pause();
        return;
      }

      const clipDur =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : slot.duration || 1;
      const localTime =
        idx === mix.primaryIndex ? mix.primaryLocalTime : mix.secondaryLocalTime;
      const sceneDur =
        idx === mix.primaryIndex
          ? mix.primarySceneDuration
          : mix.secondarySceneDuration;

      const { playbackRate, targetTime } = computeVideoPlayback(
        clipDur,
        sceneDur,
        localTime,
        slot.fitMode
      );

      video.loop = slot.fitMode === 'loop';
      if (Math.abs(video.playbackRate - playbackRate) > 0.02) {
        try {
          video.playbackRate = playbackRate;
        } catch {
          // ignore bounds
        }
      }

      if (playing) {
        if (video.paused) {
          if (Math.abs(video.currentTime - targetTime) > 0.15) {
            try {
              video.currentTime = targetTime;
            } catch {
              // ignore
            }
          }
          video.play().catch(() => undefined);
        } else if (Math.abs(video.currentTime - targetTime) > 0.45) {
          try {
            video.currentTime = targetTime;
          } catch {
            // ignore
          }
        }
      } else {
        if (!video.paused) video.pause();
        if (Math.abs(video.currentTime - targetTime) > 0.04) {
          try {
            video.currentTime = targetTime;
          } catch {
            // ignore
          }
        }
      }
    });
  }, []);

  // Redraw canvas whenever edits occur while paused
  useEffect(() => {
    if (!isPlayingRef.current && !isRenderingRef.current) {
      syncVideosForTime(currentTimeRef.current, false);
      drawAtTime(currentTimeRef.current);
    }
  }, [
    slots,
    sceneRanges,
    resolvedSubtitles,
    parsedKeywords,
    callouts,
    totalDuration,
    subtitleStyle,
    calloutPosition,
    enableAmbientParticles,
    enablePunchInZoom,
    drawAtTime,
    syncVideosForTime,
  ]);

  // Live BGM volume updates
  useEffect(() => {
    audioMixerRef.current.setBgmVolume(bgmVolume);
  }, [bgmVolume]);

  const stopPlayback = useCallback((pauseVideos = true) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioMixerRef.current.stop();
    isPlayingRef.current = false;
    setIsPlaying(false);
    setActivePreviewScene(null);

    if (pauseVideos) {
      videoRefs.current.forEach((v) => {
        if (v && !v.paused) v.pause();
      });
    }
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioMixerRef.current.stop();
      recorderRef.current?.stop();
    };
  }, []);

  const validateProjectReady = useCallback((): string | null => {
    const hasAnyVideo = slots.some((s) => Boolean(s.objectUrl || s.isDemo));
    if (!voiceover && !hasAnyVideo) {
      return 'Unggah audio Voiceover dan klip video MP4 terlebih dahulu, atau klik "Muat Contoh Demo" untuk mencoba langsung.';
    }
    if (!voiceover) {
      return 'Unggah audio Voiceover (WAV/MP3) terlebih dahulu agar durasi video dan sinkronisasi audio dapat dihitung.';
    }
    return null;
  }, [slots, voiceover]);

  const handleSeek = useCallback(
    (seconds: number) => {
      if (isRenderingRef.current || isPreparingRef.current) return;
      const clamped = Math.max(0, Math.min(seconds, stateRef.current.totalDuration));
      if (isPlayingRef.current) {
        stopPlayback();
      }
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);
      syncVideosForTime(clamped, false);
      drawAtTime(clamped);
    },
    [drawAtTime, stopPlayback, syncVideosForTime]
  );

  // Shared preview runner supporting both Full Preview and Per-Scene Preview
  const startPreviewRange = useCallback(
    async (startOffset: number, endLimit: number, sceneIndex: number | null) => {
      if (isRenderingRef.current || isPreparingRef.current) return;

      const validationError = validateProjectReady();
      if (validationError) {
        setStatusError(validationError);
        return;
      }
      setStatusError(null);
      stopPlayback();

      const latest = stateRef.current;
      const safeStart = Math.max(0, Math.min(startOffset, latest.totalDuration));
      const safeEnd = Math.max(safeStart + 0.1, Math.min(endLimit, latest.totalDuration));

      currentTimeRef.current = safeStart;
      setCurrentTime(safeStart);
      setActivePreviewScene(sceneIndex);
      syncVideosForTime(safeStart, false);
      drawAtTime(safeStart);

      try {
        await audioMixerRef.current.start({
          voiceover: latest.voiceover?.buffer ?? null,
          bgm: latest.bgm?.buffer ?? null,
          bgmVolume: latest.bgmVolume,
          offsetSeconds: safeStart,
          durationSeconds: safeEnd,
          monitorSpeakers: true,
          captureStream: false,
        });
      } catch {
        // Headless fallback
      }

      isPlayingRef.current = true;
      setIsPlaying(true);
      const wallStart = performance.now();
      let lastDraw = 0;
      let lastUiUpdate = 0;

      const step = (now: number) => {
        if (!isPlayingRef.current) return;
        const elapsed = safeStart + (now - wallStart) / 1000;

        if (elapsed >= safeEnd) {
          currentTimeRef.current = safeEnd;
          setCurrentTime(safeEnd);
          syncVideosForTime(safeEnd, false);
          drawAtTime(safeEnd);
          stopPlayback();
          return;
        }

        currentTimeRef.current = elapsed;

        if (now - lastDraw >= 32) {
          lastDraw = now;
          syncVideosForTime(elapsed, true);
          drawAtTime(elapsed);
        }

        if (now - lastUiUpdate >= 80) {
          lastUiUpdate = now;
          setCurrentTime(elapsed);
        }

        rafRef.current = requestAnimationFrame(step);
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [drawAtTime, stopPlayback, syncVideosForTime, validateProjectReady]
  );

  const handleTogglePlay = useCallback(async () => {
    if (isRenderingRef.current || isPreparingRef.current) return;
    if (isPlayingRef.current) {
      stopPlayback();
      return;
    }

    const latest = stateRef.current;
    const startOffset =
      currentTimeRef.current >= latest.totalDuration - 0.08
        ? 0
        : currentTimeRef.current;
    await startPreviewRange(startOffset, latest.totalDuration, null);
  }, [startPreviewRange, stopPlayback]);

  // Dedicated per-scene Preview button handler
  const handlePreviewScene = useCallback(
    async (sceneIndex: number) => {
      if (isRenderingRef.current || isPreparingRef.current) return;
      const range = stateRef.current.sceneRanges[sceneIndex];
      if (!range) return;

      // Toggle off if already previewing this exact scene
      if (isPlayingRef.current && activePreviewScene === sceneIndex) {
        stopPlayback();
        return;
      }

      await startPreviewRange(range.start, range.end, sceneIndex);
    },
    [activePreviewScene, startPreviewRange, stopPlayback]
  );

  const handleRestart = useCallback(() => {
    handleSeek(0);
  }, [handleSeek]);

  const handleCancelRender = useCallback(() => {
    if (!isRenderingRef.current && !isPreparingRef.current) return;
    isPreparingRef.current = false;
    isRenderingRef.current = false;
    setIsPreparingRender(false);
    setIsRendering(false);
    setRenderStatusText(null);
    setRenderProgress(0);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioMixerRef.current.stop();
    try {
      recorderRef.current?.stop();
    } catch {
      // ignore
    }
    recorderRef.current = null;
    videoRefs.current.forEach((v) => {
      if (v && !v.paused) v.pause();
    });
  }, []);

  // Render full 1080x1920 video with mandatory readyState >= 3 + seek(0) gate & +0.8s tail buffer
  const handleStartRender = useCallback(async () => {
    if (isRenderingRef.current || isPreparingRef.current) return;

    const validationError = validateProjectReady();
    if (validationError) {
      setStatusError(validationError);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      setStatusError('Kanvas pratinjau tidak tersedia untuk direkam.');
      return;
    }

    setStatusError(null);
    stopPlayback();

    const latest = stateRef.current;
    const duration = latest.totalDuration; // includes +0.8s end buffer

    // Step 1: Wait until all uploaded MP4 slots reach readyState >= 3 & seek to 0.0s
    isPreparingRef.current = true;
    setIsPreparingRender(true);
    setRenderStatusText('Memeriksa kesiapan video (readyState >= 3)...');

    try {
      await ensureVideosReadyForRender(
        videoRefs.current,
        latest.slots.map((s) => Boolean(s.objectUrl)),
        (label) => setRenderStatusText(label)
      );
    } catch (err) {
      isPreparingRef.current = false;
      setIsPreparingRender(false);
      setRenderStatusText(null);
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Salah satu klip video belum siap direkam. Coba unggah ulang video MP4 Anda.'
      );
      return;
    }

    // Abort if user clicked Cancel while preparing
    if (!isPreparingRef.current) return;
    isPreparingRef.current = false;
    setIsPreparingRender(false);
    setRenderStatusText(null);

    // Draw primed frame 0 onto canvas before starting MediaRecorder captureStream
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setRenderProgress(0);
    syncVideosForTime(0, false);
    drawAtTime(0);

    try {
      const audioStream = await audioMixerRef.current.start({
        voiceover: latest.voiceover?.buffer ?? null,
        bgm: latest.bgm?.buffer ?? null,
        bgmVolume: latest.bgmVolume,
        offsetSeconds: 0,
        durationSeconds: duration,
        monitorSpeakers: false,
        captureStream: true,
      });

      const handle = startCanvasAudioRecording(canvas, audioStream, 30);
      recorderRef.current = handle;
      isRenderingRef.current = true;
      setIsRendering(true);

      const wallStart = performance.now();
      let lastDraw = 0;
      let lastUiUpdate = 0;

      const finishRender = async () => {
        if (!isRenderingRef.current) return;
        isRenderingRef.current = false;
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        audioMixerRef.current.stop();
        videoRefs.current.forEach((v) => {
          if (v && !v.paused) v.pause();
        });

        handle.stop();
        try {
          const { blob, extension, mimeType } = await handle.resultPromise;
          if (renderedOutput?.url) {
            URL.revokeObjectURL(renderedOutput.url);
          }
          const stamp = new Date().toISOString().slice(0, 10);
          const fileName = `rakit-edukasi-9x16-${stamp}.${extension}`;
          const url = triggerBlobDownload(blob, fileName);
          setRenderedOutput({
            url,
            fileName,
            sizeBytes: blob.size,
            mimeType,
          });
          setRenderProgress(100);
        } catch (err) {
          setStatusError(
            err instanceof Error ? err.message : 'Gagal menyelesaikan proses rekaman video.'
          );
        } finally {
          recorderRef.current = null;
          setIsRendering(false);
        }
      };

      const step = (now: number) => {
        if (!isRenderingRef.current) return;
        const elapsed = (now - wallStart) / 1000;

        if (elapsed >= duration) {
          currentTimeRef.current = duration;
          setCurrentTime(duration);
          drawAtTime(duration);
          void finishRender();
          return;
        }

        currentTimeRef.current = elapsed;

        if (now - lastDraw >= 32) {
          lastDraw = now;
          syncVideosForTime(elapsed, true);
          drawAtTime(elapsed);
        }

        if (now - lastUiUpdate >= 90) {
          lastUiUpdate = now;
          setCurrentTime(elapsed);
          setRenderProgress(Math.min(99, (elapsed / duration) * 100));
        }

        rafRef.current = requestAnimationFrame(step);
      };

      rafRef.current = requestAnimationFrame(step);
    } catch (err) {
      isRenderingRef.current = false;
      setIsRendering(false);
      audioMixerRef.current.stop();
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Browser tidak mendukung perekaman kanvas atau audio.'
      );
    }
  }, [drawAtTime, renderedOutput, stopPlayback, syncVideosForTime, validateProjectReady]);

  const handleUploadVideo = useCallback((sceneIndex: number, file: File) => {
    setStatusError(null);
    const objectUrl = URL.createObjectURL(file);

    // Clear stale frame cache for this slot
    const cache = frameCacheRefs.current[sceneIndex];
    if (cache) {
      cache.width = 0;
      cache.height = 0;
    }

    setSlots((prev) =>
      prev.map((slot) => {
        if (slot.index !== sceneIndex) return slot;
        if (slot.objectUrl) URL.revokeObjectURL(slot.objectUrl);
        return {
          ...slot,
          fileName: file.name,
          objectUrl,
          duration: 0,
          isDemo: false,
          demoTitle: undefined,
        };
      })
    );
  }, []);

  const handleRemoveVideo = useCallback((sceneIndex: number) => {
    const cache = frameCacheRefs.current[sceneIndex];
    if (cache) {
      cache.width = 0;
      cache.height = 0;
    }
    setSlots((prev) =>
      prev.map((slot) => {
        if (slot.index !== sceneIndex) return slot;
        if (slot.objectUrl) URL.revokeObjectURL(slot.objectUrl);
        return {
          ...slot,
          fileName: null,
          objectUrl: null,
          duration: 0,
          isDemo: false,
          demoTitle: undefined,
        };
      })
    );
  }, []);

  const handleChangeFitMode = useCallback((sceneIndex: number, mode: FitMode) => {
    setSlots((prev) =>
      prev.map((slot) => (slot.index === sceneIndex ? { ...slot, fitMode: mode } : slot))
    );
  }, []);

  const handleUploadVoiceover = useCallback(async (file: File) => {
    setStatusError(null);
    setIsLoadingAudio('voiceover');
    try {
      const decoded = await decodeAudioFile(file, false);
      setVoiceover((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return decoded;
      });
    } catch {
      setStatusError('Gagal membaca file audio Voiceover. Pastikan format WAV atau MP3 valid.');
    } finally {
      setIsLoadingAudio(null);
    }
  }, []);

  const handleRemoveVoiceover = useCallback(() => {
    stopPlayback();
    setVoiceover((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }, [stopPlayback]);

  const handleUploadBgm = useCallback(async (file: File) => {
    setStatusError(null);
    setIsLoadingAudio('bgm');
    try {
      const decoded = await decodeAudioFile(file, false);
      setBgm((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return decoded;
      });
    } catch {
      setStatusError('Gagal membaca file Musik Latar (BGM). Pastikan format MP3 atau WAV valid.');
    } finally {
      setIsLoadingAudio(null);
    }
  }, []);

  const handleRemoveBgm = useCallback(() => {
    setBgm((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }, []);

  const handleLoadDemo = useCallback(async () => {
    if (isRenderingRef.current || isPreparingRef.current) return;
    stopPlayback();
    setStatusError(null);
    setIsLoadingAudio('voiceover');

    try {
      const demoVoFile = createDemoVoiceoverFile(12);
      const demoBgmFile = createDemoBgmFile(12);
      const [decodedVo, decodedBgm] = await Promise.all([
        decodeAudioFile(demoVoFile, true),
        decodeAudioFile(demoBgmFile, true),
      ]);

      setSlots((prev) =>
        prev.map((slot, idx) => {
          if (slot.objectUrl) URL.revokeObjectURL(slot.objectUrl);
          return {
            ...slot,
            fileName: null,
            objectUrl: null,
            duration: 3,
            isDemo: true,
            demoTitle: DEMO_SCENE_TITLES[idx],
          };
        })
      );

      setVoiceover((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return decodedVo;
      });
      setBgm((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return decodedBgm;
      });

      setBgmVolume(0.15);
      setSubtitleMode('auto');
      setSubtitleStyle('clean');
      setSubtitleScript(DEMO_SUBTITLE_AUTO);
      setKeywordsRaw(DEMO_KEYWORDS);
      setCallouts([...DEMO_CALLOUTS]);
      setCalloutPosition('top-left');
      setEnableAmbientParticles(true);
      // Park initially at 0.45s so user immediately sees settled glassmorphism badge & crisp chunked subtitle
      currentTimeRef.current = 0.45;
      setCurrentTime(0.45);
    } catch {
      setStatusError('Gagal menyiapkan proyek demo audio di browser ini.');
    } finally {
      setIsLoadingAudio(null);
    }
  }, [stopPlayback]);

  const handleResetProject = useCallback(() => {
    if (isRenderingRef.current || isPreparingRef.current) return;
    stopPlayback();
    setStatusError(null);
    setSlots((prev) => {
      prev.forEach((s) => {
        if (s.objectUrl) URL.revokeObjectURL(s.objectUrl);
      });
      return INITIAL_VIDEO_SLOTS.map((s) => ({ ...s }));
    });
    setVoiceover((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
    setBgm((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
    setBgmVolume(0.15);
    setSubtitleScript('');
    setKeywordsRaw(DEMO_KEYWORDS);
    setCallouts(['', '', '', '']);
    setRenderedOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    currentTimeRef.current = 0;
    setCurrentTime(0);
  }, [stopPlayback]);

  const hasAnyContent = Boolean(
    voiceover ||
      bgm ||
      slots.some((s) => s.objectUrl || s.isDemo) ||
      subtitleScript.trim() ||
      callouts.some((c) => c.trim())
  );

  const isBusyRender = isPreparingRender || isRendering;

  return (
    <div className="min-h-screen bg-[#0D0F12] text-[#F4F5F7] flex flex-col">
      {/* Offscreen muted HTMLVideoElement pool for the 4 MP4 slots */}
      <div className="sr-only" aria-hidden="true">
        {slots.map((slot) => (
          <video
            key={slot.index}
            ref={(el) => {
              videoRefs.current[slot.index] = el;
            }}
            src={slot.objectUrl ?? undefined}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              video.muted = true;
              video.volume = 0;
              const dur = Number.isFinite(video.duration) ? video.duration : 0;
              setSlots((prev) =>
                prev.map((item) =>
                  item.index === slot.index ? { ...item, duration: dur } : item
                )
              );
            }}
            onLoadedData={() => {
              if (!isPlayingRef.current && !isRenderingRef.current) {
                drawAtTime(currentTimeRef.current);
              }
            }}
            onSeeked={() => {
              if (!isPlayingRef.current && !isRenderingRef.current) {
                drawAtTime(currentTimeRef.current);
              }
            }}
          />
        ))}
      </div>

      {/* Top Bar — 3-Zone Contract: Brand | Clean Single-Line Nav Tabs | 1 Primary CTA */}
      <header className="border-b border-white/[0.08] bg-[#0D0F12]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('media');
            }}
            className="text-lg font-extrabold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0"
          >
            Rakit 9:16
          </a>

          <nav
            role="tablist"
            aria-label="Bagian editor video"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'media'}
              onClick={() => setActiveTab('media')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'media'
                  ? 'border-[#FACC15] text-[#F4F5F7]'
                  : 'border-transparent text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Media & Audio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'subtitle'}
              onClick={() => setActiveTab('subtitle')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'subtitle'
                  ? 'border-[#FACC15] text-[#F4F5F7]'
                  : 'border-transparent text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Naskah & Subtitle
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'callout'}
              onClick={() => setActiveTab('callout')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'callout'
                  ? 'border-[#FACC15] text-[#F4F5F7]'
                  : 'border-transparent text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Callout Adegan
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              disabled={isBusyRender}
              onClick={handleStartRender}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0F12] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>
                {isPreparingRender
                  ? 'Menyiapkan...'
                  : isRendering
                    ? `Merender ${Math.round(renderProgress)}%`
                    : 'Render & Download'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main id="top" className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-5">
        {/* Studio Toolbar Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-white/[0.08]">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F4F5F7] text-balance">
              Perakit Video Edukasi Vertikal 9:16
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#94A0B4] mt-1.5 font-mono tabular-nums">
              <span>1080×1920</span>
              <span aria-hidden="true">·</span>
              <span>Cross-dissolve 0,5 dtk</span>
              <span aria-hidden="true">·</span>
              <span>Ken Burns 1,06×</span>
              <span aria-hidden="true">·</span>
              <span>Durasi {formatTimecode(totalDuration)} (+0,8 dtk)</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isBusyRender}
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1D222B] hover:bg-[#252C38] text-[#FACC15] border border-[#FACC15]/30 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>Muat Contoh Demo</span>
            </button>

            {hasAnyContent && (
              <button
                type="button"
                disabled={isBusyRender}
                onClick={handleResetProject}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#15181E] hover:bg-[#1D222B] text-[#94A0B4] hover:text-[#F4F5F7] border border-white/[0.08] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Selector */}
        <div
          role="tablist"
          aria-label="Navigasi panel editor seluler"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#15181E] border border-white/[0.08] mb-5 md:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'media'}
            onClick={() => setActiveTab('media')}
            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'media'
                ? 'bg-[#252B37] text-[#FACC15] font-semibold'
                : 'text-[#94A0B4]'
            }`}
          >
            Media
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'subtitle'}
            onClick={() => setActiveTab('subtitle')}
            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'subtitle'
                ? 'bg-[#252B37] text-[#FACC15] font-semibold'
                : 'text-[#94A0B4]'
            }`}
          >
            Subtitle
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'callout'}
            onClick={() => setActiveTab('callout')}
            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'callout'
                ? 'bg-[#252B37] text-[#FACC15] font-semibold'
                : 'text-[#94A0B4]'
            }`}
          >
            Callout
          </button>
        </div>

        {/* 2-Column Workstation Grid */}
        <div className="flex flex-col lg:flex-row items-start gap-8">
          {/* Left Editor Panel */}
          <div className="flex-1 min-w-0 w-full">
            {activeTab === 'media' && (
              <MediaUploadPanel
                slots={slots}
                sceneRanges={sceneRanges}
                voiceover={voiceover}
                bgm={bgm}
                bgmVolume={bgmVolume}
                enableAmbientParticles={enableAmbientParticles}
                enablePunchInZoom={enablePunchInZoom}
                isLoadingAudio={isLoadingAudio}
                activePreviewScene={activePreviewScene}
                isRendering={isBusyRender}
                onUploadVideo={handleUploadVideo}
                onRemoveVideo={handleRemoveVideo}
                onChangeFitMode={handleChangeFitMode}
                onSelectSceneTime={handleSeek}
                onPreviewScene={handlePreviewScene}
                onUploadVoiceover={handleUploadVoiceover}
                onRemoveVoiceover={handleRemoveVoiceover}
                onUploadBgm={handleUploadBgm}
                onRemoveBgm={handleRemoveBgm}
                onChangeBgmVolume={setBgmVolume}
                onToggleAmbientParticles={setEnableAmbientParticles}
                onTogglePunchInZoom={setEnablePunchInZoom}
              />
            )}

            {activeTab === 'subtitle' && (
              <SubtitleEditorPanel
                subtitleMode={subtitleMode}
                subtitleStyle={subtitleStyle}
                subtitleScript={subtitleScript}
                keywordsRaw={keywordsRaw}
                parsedKeywords={parsedKeywords}
                resolvedSubtitles={resolvedSubtitles}
                activeTime={currentTime}
                onChangeSubtitleMode={setSubtitleMode}
                onChangeSubtitleStyle={setSubtitleStyle}
                onChangeSubtitleScript={setSubtitleScript}
                onChangeKeywordsRaw={setKeywordsRaw}
                onInsertTimedTemplate={() => setSubtitleScript(DEMO_SUBTITLE_TIMED)}
                onSeekToTime={handleSeek}
              />
            )}

            {activeTab === 'callout' && (
              <CalloutPanel
                callouts={callouts}
                calloutPosition={calloutPosition}
                sceneRanges={sceneRanges}
                activePreviewScene={activePreviewScene}
                isRendering={isBusyRender}
                onChangeCallout={(sceneIndex, value) =>
                  setCallouts((prev) =>
                    prev.map((item, idx) => (idx === sceneIndex ? value : item))
                  )
                }
                onChangeCalloutPosition={setCalloutPosition}
                onInspectScene={handleSeek}
                onPreviewScene={handlePreviewScene}
              />
            )}
          </div>

          {/* Right Persistent 9:16 Live Preview & Export Stage */}
          <div className="w-full lg:w-[390px] xl:w-[410px] shrink-0">
            <PreviewStage
              canvasRef={canvasRef}
              currentTime={currentTime}
              totalDuration={totalDuration}
              sceneRanges={sceneRanges}
              isPlaying={isPlaying}
              activePreviewScene={activePreviewScene}
              isPreparingRender={isPreparingRender}
              isRendering={isRendering}
              renderStatusText={renderStatusText}
              renderProgress={renderProgress}
              statusError={statusError}
              renderedOutput={renderedOutput}
              onTogglePlay={handleTogglePlay}
              onPreviewScene={handlePreviewScene}
              onRestart={handleRestart}
              onSeek={handleSeek}
              onStartRender={handleStartRender}
              onCancelRender={handleCancelRender}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
