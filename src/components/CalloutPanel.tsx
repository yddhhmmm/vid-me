import React from 'react';
import { Eye, Play, X } from 'lucide-react';
import { CalloutPosition, SceneRange, formatTimecode } from '../engine/timeline';

interface CalloutPanelProps {
  callouts: string[];
  calloutPosition: CalloutPosition;
  sceneRanges: SceneRange[];
  activePreviewScene: number | null;
  isRendering: boolean;
  onChangeCallout: (sceneIndex: number, value: string) => void;
  onChangeCalloutPosition: (pos: CalloutPosition) => void;
  onInspectScene: (seconds: number) => void;
  onPreviewScene: (sceneIndex: number) => void;
}

export const CalloutPanel: React.FC<CalloutPanelProps> = ({
  callouts,
  calloutPosition,
  sceneRanges,
  activePreviewScene,
  isRendering,
  onChangeCallout,
  onChangeCalloutPosition,
  onInspectScene,
  onPreviewScene,
}) => {
  return (
    <section aria-labelledby="callout-panel-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="callout-panel-heading"
            className="text-base font-semibold text-[#F4F5F7] tracking-tight"
          >
            Callout Badge Glassmorphism (Opsional)
          </h2>
          <p className="text-xs text-[#94A0B4] mt-1">
            Pil kaca semi-transparan dengan animasi slide-in halus di awal setiap adegan.
          </p>
        </div>

        <div
          role="group"
          aria-label="Posisi Callout Badge"
          className="inline-flex items-center p-0.5 rounded-lg bg-[#15181E] border border-white/[0.08] shrink-0"
        >
          <button
            type="button"
            onClick={() => onChangeCalloutPosition('top-left')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              calloutPosition === 'top-left'
                ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                : 'text-[#94A0B4] hover:text-[#F4F5F7]'
            }`}
          >
            Pojok Kiri Atas
          </button>
          <button
            type="button"
            onClick={() => onChangeCalloutPosition('near-subject')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              calloutPosition === 'near-subject'
                ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                : 'text-[#94A0B4] hover:text-[#F4F5F7]'
            }`}
          >
            Dekat Objek
          </button>
        </div>
      </div>

      <div className="space-y-3.5">
        {callouts.map((value, idx) => {
          const range = sceneRanges[idx];
          const inputId = `callout-badge-input-${idx}`;
          const isPreviewingThis = activePreviewScene === idx;

          return (
            <div
              key={idx}
              className="bg-[#15181E] border border-white/[0.08] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={inputId}
                  className="text-sm font-semibold text-[#F4F5F7]"
                >
                  Callout Adegan {idx + 1}
                  {range && (
                    <span className="ml-2 text-xs font-mono tabular-nums font-normal text-[#94A0B4]">
                      · {formatTimecode(range.start)}–{formatTimecode(range.end)}
                    </span>
                  )}
                </label>

                {range && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => onInspectScene(range.start + 0.45)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#94A0B4] hover:text-[#F4F5F7] transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Lihat posisi</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => onPreviewScene(idx)}
                      aria-label={`Preview Adegan ${idx + 1}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-50 ${
                        isPreviewingThis
                          ? 'bg-[#FACC15] text-[#0D0F12] border-[#FACC15] font-semibold'
                          : 'bg-[#1D222B] hover:bg-[#252B37] text-[#FACC15] border-white/[0.08]'
                      }`}
                    >
                      <Play className="w-3 h-3" />
                      <span>Preview Adegan {idx + 1}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="relative flex items-center">
                <input
                  id={inputId}
                  type="text"
                  maxLength={46}
                  value={value}
                  onChange={(e) => onChangeCallout(idx, e.target.value)}
                  placeholder={`Contoh: 0${idx + 1} • Topik Adegan ${idx + 1}`}
                  className="w-full rounded-lg bg-[#0D0F12] border border-white/[0.08] pl-3.5 pr-9 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#5B6578] focus:outline-none focus:border-[#FACC15]/70 transition-colors"
                />
                {value && (
                  <button
                    type="button"
                    onClick={() => onChangeCallout(idx, '')}
                    aria-label={`Kosongkan Callout Adegan ${idx + 1}`}
                    className="absolute right-2.5 p-1 text-[#94A0B4] hover:text-[#F4F5F7] transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
