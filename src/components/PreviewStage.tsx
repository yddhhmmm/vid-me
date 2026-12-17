import React from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
} from 'lucide-react';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  SceneRange,
  formatTimecode,
} from '../engine/timeline';
import { RenderedOutput } from '../types/project';

interface PreviewStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  currentTime: number;
  totalDuration: number;
  sceneRanges: SceneRange[];
  isPlaying: boolean;
  activePreviewScene: number | null;
  isPreparingRender: boolean;
  isRendering: boolean;
  renderStatusText: string | null;
  renderProgress: number;
  statusError: string | null;
  renderedOutput: RenderedOutput | null;
  onTogglePlay: () => void;
  onPreviewScene: (sceneIndex: number) => void;
  onRestart: () => void;
  onSeek: (seconds: number) => void;
  onStartRender: () => void;
  onCancelRender: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  canvasRef,
  currentTime,
  totalDuration,
  sceneRanges,
  isPlaying,
  activePreviewScene,
  isPreparingRender,
  isRendering,
  renderStatusText,
  renderProgress,
  statusError,
  renderedOutput,
  onTogglePlay,
  onPreviewScene,
  onRestart,
  onSeek,
  onStartRender,
  onCancelRender,
}) => {
  const safeDuration = Math.max(0.1, totalDuration);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const activeSceneIdx = sceneRanges.findIndex(
    (r, idx) =>
      currentTime >= r.start &&
      (currentTime < r.end || idx === sceneRanges.length - 1)
  );
  const currentSceneNumber = activeSceneIdx >= 0 ? activeSceneIdx + 1 : 1;
  const isBusyRender = isPreparingRender || isRendering;

  return (
    <aside
      aria-label="Pratinjau Kanvas 9:16 dan Ekspor"
      data-state={
        isPreparingRender
          ? 'preparing'
          : isRendering
            ? 'rendering'
            : isPlaying
              ? 'playing'
              : 'idle'
      }
      className="bg-[#15181E] border border-white/[0.08] rounded-xl p-4 flex flex-col gap-3 lg:sticky lg:top-4"
    >
      {/* Stage header info (clean unboxed metadata) */}
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-semibold text-[#F4F5F7]">Pratinjau 9:16</span>
        <div className="flex items-center gap-2 font-mono tabular-nums text-[#94A0B4]">
          <span>1080×1920</span>
          <span aria-hidden="true">·</span>
          <span>Adegan {currentSceneNumber}/4</span>
        </div>
      </div>

      {/* 9:16 Native 1080x1920 Canvas Viewport */}
      <div className="relative mx-auto w-full max-w-[238px] sm:max-w-[248px] aspect-[9/16] rounded-xl overflow-hidden bg-[#090B0E] border border-white/[0.12] shadow-lg">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          data-testid="video-preview-canvas"
          aria-label="Kanvas pratinjau video vertikal 1080x1920"
          className="w-full h-full block object-contain"
        />

        {/* Preparing / Rendering Progress Overlay */}
        {isBusyRender && (
          <div className="absolute inset-0 bg-[#0D0F12]/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center gap-3">
            {isPreparingRender ? (
              <Loader2 className="w-7 h-7 text-[#FACC15] animate-spin" />
            ) : (
              <Video className="w-7 h-7 text-[#FACC15]" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#F4F5F7]">
                {isPreparingRender
                  ? 'Memuat Penuh Video'
                  : 'Merender Video 1080×1920'}
              </p>
              <p
                data-testid="render-progress-label"
                className="text-xs font-mono tabular-nums text-[#FACC15]"
              >
                {isPreparingRender
                  ? renderStatusText || 'Memeriksa readyState >= 3...'
                  : `${Math.round(renderProgress)}% · ${formatTimecode(currentTime)} / ${formatTimecode(totalDuration)}`}
              </p>
            </div>
            {!isPreparingRender && (
              <div className="w-full max-w-[200px] h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#FACC15] transition-[width] duration-100"
                  style={{ width: `${Math.min(100, renderProgress)}%` }}
                />
              </div>
            )}
            <button
              type="button"
              onClick={onCancelRender}
              className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-[#F4F5F7] transition-colors"
            >
              <Square className="w-3 h-3" />
              <span>Batalkan</span>
            </button>
          </div>
        )}
      </div>

      {/* 4-Scene Segmented Timeline & Per-Scene Preview Buttons */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
          <span data-testid="preview-timecode" className="text-[#F4F5F7] font-medium">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-[#94A0B4]">{formatTimecode(totalDuration)}</span>
        </div>

        <input
          type="range"
          aria-label="Posisi waktu pratinjau"
          min={0}
          max={safeDuration}
          step={0.05}
          value={Math.min(currentTime, safeDuration)}
          disabled={isBusyRender}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="studio-slider w-full disabled:opacity-50"
        />

        {/* Quick Per-Scene Preview Strip */}
        <div className="grid grid-cols-4 gap-1" aria-label="Preview per adegan">
          {sceneRanges.map((range) => {
            const isCurrent = activeSceneIdx === range.index;
            const isPlayingThis = activePreviewScene === range.index && isPlaying;
            return (
              <button
                key={range.index}
                type="button"
                disabled={isBusyRender}
                onClick={() => onPreviewScene(range.index)}
                title={`Putar Preview Adegan ${range.index + 1}`}
                aria-label={`Putar Adegan ${range.index + 1}`}
                className={`py-1.5 px-1 rounded text-[11px] font-mono tabular-nums inline-flex items-center justify-center gap-1 transition-colors border whitespace-nowrap ${
                  isPlayingThis
                    ? 'bg-[#FACC15] border-[#FACC15] text-[#0D0F12] font-bold'
                    : isCurrent
                      ? 'bg-[#FACC15]/15 border-[#FACC15]/60 text-[#FACC15] font-semibold'
                      : 'bg-[#0D0F12] border-white/[0.06] text-[#94A0B4] hover:text-[#F4F5F7]'
                }`}
              >
                <Play className="w-2.5 h-2.5 shrink-0" />
                <span>A{range.index + 1}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#94A0B4] font-mono tabular-nums">
          <span>
            {activePreviewScene !== null && isPlaying
              ? `Memutar Adegan ${activePreviewScene + 1}`
              : 'Progress bar atas'}
          </span>
          <span>{Math.round(progressPct)}%</span>
        </div>
      </div>

      {/* Inline Validation / Error Banner */}
      {statusError && (
        <div
          role="alert"
          className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-200 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{statusError}</span>
        </div>
      )}

      {/* Primary Action Buttons: Preview & Render */}
      <div className="space-y-2 pt-0.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isBusyRender}
            onClick={onTogglePlay}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#1D222B] hover:bg-[#262D39] text-[#F4F5F7] border border-white/[0.1] transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 text-[#FACC15]" />
                <span>Jeda Preview</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 text-[#FACC15]" />
                <span>Preview Penuh</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isBusyRender}
            onClick={onRestart}
            aria-label="Ulangi dari awal"
            title="Ulangi dari awal"
            className="p-2.5 rounded-lg bg-[#1D222B] hover:bg-[#262D39] text-[#C8D0DC] border border-white/[0.1] transition-colors disabled:opacity-50 shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={isBusyRender}
          onClick={onStartRender}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0F12] transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>
            {isPreparingRender
              ? 'Menyiapkan Video...'
              : isRendering
                ? `Merender (${Math.round(renderProgress)}%)...`
                : 'Render & Download Video'}
          </span>
        </button>
      </div>

      {/* Download Ready Result Banner */}
      {renderedOutput && !isBusyRender && (
        <div
          data-testid="rendered-download-ready"
          className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-300">
              Video selesai dirender
            </p>
            <p className="text-[11px] font-mono tabular-nums text-emerald-200/80 truncate mt-0.5">
              {renderedOutput.fileName} · {formatFileSize(renderedOutput.sizeBytes)}
            </p>
          </div>
          <a
            href={renderedOutput.url}
            download={renderedOutput.fileName}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-400 text-[#0D0F12] hover:bg-emerald-300 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh</span>
          </a>
        </div>
      )}
    </aside>
  );
};
