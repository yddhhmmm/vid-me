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
  FitMode,
  SubtitleMode,
  computeSceneMix,
  computeVideoPlayback,
  formatTimecode,
  parseKeywords,
  resolveSubtitles,
} from './engine/timeline';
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

const DEFAULT_EMPTY_DURATION = 12;

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('media');
  const [slots, setSlots] = useState<VideoSceneSlot[]>(INITIAL_VIDEO_SLOTS);
  const [voiceover, setVoiceover] = useState<DecodedAudioAsset | null>(null);
  const [bgm, setBgm] = useState<DecodedAudioAsset | null>(null);
  const [bgmVolume, setBgmVolume] = useState<number>(0.15); // Default 15% per spec
  const [isLoadingAudio, setIsLoadingAudio] = useState<'voiceover' | 'bgm' | null>(null);

  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>('auto');
  const [subtitleScript, setSubtitleScript] = useState<string>('');
  const [keywordsRaw, setKeywordsRaw] = useState<string>(DEMO_KEYWORDS);
  const [callouts, setCallouts] = useState<string[]>(['', '', '', '']);

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderProgress, setRenderProgress] = useState<number>(0);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [renderedOutput, setRenderedOutput] = useState<RenderedOutput | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([null, null, null, null]);
  const audioMixerRef = useRef<AudioMixerSession>(new AudioMixerSession());
  const recorderRef = useRef<ActiveRecordingHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const isRenderingRef = useRef<boolean>(false);
  const currentTimeRef = useRef<number>(0);

  // Master duration strictly follows Voiceover duration when available
  const totalDuration = useMemo(() => {
    if (voiceover && voiceover.duration > 0.2) {
      return voiceover.duration;
    }
    const uploadedDurations = slots.map((s) => s.duration).filter((d) => d > 0);
    if (uploadedDurations.length > 0) {
      return Math.max(4, uploadedDurations.reduce((a, b) => a + b, 0));
    }
    return DEFAULT_EMPTY_DURATION;
  }, [voiceover, slots]);

  const parsedKeywords = useMemo(() => parseKeywords(keywordsRaw), [keywordsRaw]);

  const { subtitles: resolvedSubtitles, sceneRanges } = useMemo(
    () => resolveSubtitles(subtitleScript, subtitleMode, totalDuration),
    [subtitleScript, subtitleMode, totalDuration]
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
  ]);

  // Draw a single composite frame at a given timeline timestamp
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
      })),
      subtitles: latest.resolvedSubtitles,
      keywords: latest.parsedKeywords,
    });
  }, []);

  // Synchronize HTMLVideoElements (always muted!) for real-time playback or seeking
  const syncVideosForTime = useCallback((timeSeconds: number, playing: boolean) => {
    const latest = stateRef.current;
    const mix = computeSceneMix(timeSeconds, latest.sceneRanges, CROSSFADE_DURATION);

    const activeIndices = new Set<number>([mix.primaryIndex]);
    if (mix.isTransitioning && mix.secondaryIndex !== null) {
      activeIndices.add(mix.secondaryIndex);
    }

    latest.slots.forEach((slot, idx) => {
      const video = videoRefs.current[idx];
      if (!video || !slot.objectUrl) return;

      // Always keep original MP4 audio strictly muted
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
          // Ignore browser playbackRate bounds
        }
      }

      if (playing) {
        if (video.paused) {
          if (Math.abs(video.currentTime - targetTime) > 0.15) {
            try {
              video.currentTime = targetTime;
            } catch {
              // ignore seek before metadata
            }
          }
          video.play().catch(() => undefined);
        } else if (Math.abs(video.currentTime - targetTime) > 0.45) {
          try {
            video.currentTime = targetTime;
          } catch {
            // ignore seek error
          }
        }
      } else {
        if (!video.paused) video.pause();
        if (Math.abs(video.currentTime - targetTime) > 0.04) {
          try {
            video.currentTime = targetTime;
          } catch {
            // ignore seek error
          }
        }
      }
    });
  }, []);

  // Redraw canvas whenever non-playing state changes (edits to script, keywords, callouts, slots)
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
    drawAtTime,
    syncVideosForTime,
  ]);

  // Live BGM volume slider updates Web Audio GainNode in real time during Preview
  useEffect(() => {
    audioMixerRef.current.setBgmVolume(bgmVolume);
  }, [bgmVolume]);

  // Stop any running preview playback or recording cleanly
  const stopPlayback = useCallback((pauseVideos = true) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioMixerRef.current.stop();
    isPlayingRef.current = false;
    setIsPlaying(false);

    if (pauseVideos) {
      videoRefs.current.forEach((v) => {
        if (v && !v.paused) v.pause();
      });
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioMixerRef.current.stop();
      recorderRef.current?.stop();
    };
  }, []);

  // Check readiness before preview or render (no silent fake fallback)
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

  // Seek playhead when paused or scrubbing
  const handleSeek = useCallback(
    (seconds: number) => {
      if (isRenderingRef.current) return;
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

  // Start or pause real-time Preview on the 9:16 canvas
  const handleTogglePlay = useCallback(async () => {
    if (isRenderingRef.current) return;
    if (isPlayingRef.current) {
      stopPlayback();
      return;
    }

    const validationError = validateProjectReady();
    if (validationError) {
      setStatusError(validationError);
      return;
    }
    setStatusError(null);

    const latest = stateRef.current;
    const startOffset =
      currentTimeRef.current >= latest.totalDuration - 0.08
        ? 0
        : currentTimeRef.current;

    currentTimeRef.current = startOffset;
    setCurrentTime(startOffset);

    try {
      await audioMixerRef.current.start({
        voiceover: latest.voiceover?.buffer ?? null,
        bgm: latest.bgm?.buffer ?? null,
        bgmVolume: latest.bgmVolume,
        offsetSeconds: startOffset,
        durationSeconds: latest.totalDuration,
        monitorSpeakers: true,
        captureStream: false,
      });
    } catch {
      // Headless browsers without audio output device can still preview visual timeline
    }

    isPlayingRef.current = true;
    setIsPlaying(true);
    const wallStart = performance.now();
    let lastDraw = 0;
    let lastUiUpdate = 0;

    const step = (now: number) => {
      if (!isPlayingRef.current) return;
      const elapsed = startOffset + (now - wallStart) / 1000;
      const duration = stateRef.current.totalDuration;

      if (elapsed >= duration) {
        currentTimeRef.current = duration;
        setCurrentTime(duration);
        syncVideosForTime(duration, false);
        drawAtTime(duration);
        stopPlayback();
        return;
      }

      currentTimeRef.current = elapsed;

      // Pace 1080x1920 canvas redraws at ~30fps to prevent main-thread saturation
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
  }, [drawAtTime, stopPlayback, syncVideosForTime, validateProjectReady]);

  const handleRestart = useCallback(() => {
    handleSeek(0);
  }, [handleSeek]);

  // Cancel an active MediaRecorder render
  const handleCancelRender = useCallback(() => {
    if (!isRenderingRef.current) return;
    isRenderingRef.current = false;
    setIsRendering(false);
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

  // Render full 1080x1920 video + Web Audio mixed VO+BGM with MediaRecorder and auto-download
  const handleStartRender = useCallback(async () => {
    if (isRenderingRef.current) return;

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
    const duration = latest.totalDuration;

    // Reset playhead and draw frame 0 before starting captureStream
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

  // Upload MP4 video into scene slot 0..3
  const handleUploadVideo = useCallback(
    (sceneIndex: number, file: File) => {
      setStatusError(null);
      const objectUrl = URL.createObjectURL(file);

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
    },
    []
  );

  const handleRemoveVideo = useCallback((sceneIndex: number) => {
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

  // Load complete interactive Petrichor demo project with real synthesized WAV Voiceover + BGM
  const handleLoadDemo = useCallback(async () => {
    if (isRenderingRef.current) return;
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
      setSubtitleScript(DEMO_SUBTITLE_AUTO);
      setKeywordsRaw(DEMO_KEYWORDS);
      setCallouts([...DEMO_CALLOUTS]);
      currentTimeRef.current = 0;
      setCurrentTime(0);
    } catch {
      setStatusError('Gagal menyiapkan proyek demo audio di browser ini.');
    } finally {
      setIsLoadingAudio(null);
    }
  }, [stopPlayback]);

  const handleResetProject = useCallback(() => {
    if (isRenderingRef.current) return;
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
              disabled={isRendering}
              onClick={handleStartRender}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0F12] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>
                {isRendering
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
              <span>Cross-fade 0,4 dtk</span>
              <span aria-hidden="true">·</span>
              <span>Durasi {formatTimecode(totalDuration)}</span>
              <span aria-hidden="true">·</span>
              <span>Proses 100% di browser</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isRendering}
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1D222B] hover:bg-[#252C38] text-[#FACC15] border border-[#FACC15]/30 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>Muat Contoh Demo</span>
            </button>

            {hasAnyContent && (
              <button
                type="button"
                disabled={isRendering}
                onClick={handleResetProject}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#15181E] hover:bg-[#1D222B] text-[#94A0B4] hover:text-[#F4F5F7] border border-white/[0.08] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Selector (visible below md breakpoint) */}
        <div
          role="tablist"
          aria-label="Navigasi panel editor seluler"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#15181E] border border-white/[0.08] mb-6 md:hidden"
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
                isLoadingAudio={isLoadingAudio}
                onUploadVideo={handleUploadVideo}
                onRemoveVideo={handleRemoveVideo}
                onChangeFitMode={handleChangeFitMode}
                onSelectSceneTime={handleSeek}
                onUploadVoiceover={handleUploadVoiceover}
                onRemoveVoiceover={handleRemoveVoiceover}
                onUploadBgm={handleUploadBgm}
                onRemoveBgm={handleRemoveBgm}
                onChangeBgmVolume={setBgmVolume}
              />
            )}

            {activeTab === 'subtitle' && (
              <SubtitleEditorPanel
                subtitleMode={subtitleMode}
                subtitleScript={subtitleScript}
                keywordsRaw={keywordsRaw}
                parsedKeywords={parsedKeywords}
                resolvedSubtitles={resolvedSubtitles}
                activeTime={currentTime}
                onChangeSubtitleMode={setSubtitleMode}
                onChangeSubtitleScript={setSubtitleScript}
                onChangeKeywordsRaw={setKeywordsRaw}
                onInsertTimedTemplate={() => setSubtitleScript(DEMO_SUBTITLE_TIMED)}
                onSeekToTime={handleSeek}
              />
            )}

            {activeTab === 'callout' && (
              <CalloutPanel
                callouts={callouts}
                sceneRanges={sceneRanges}
                onChangeCallout={(sceneIndex, value) =>
                  setCallouts((prev) =>
                    prev.map((item, idx) => (idx === sceneIndex ? value : item))
                  )
                }
                onInspectScene={handleSeek}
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
              isRendering={isRendering}
              renderProgress={renderProgress}
              statusError={statusError}
              renderedOutput={renderedOutput}
              onTogglePlay={handleTogglePlay}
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
