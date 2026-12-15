import React from 'react';
import { Eye, X } from 'lucide-react';
import { SceneRange, formatTimecode } from '../engine/timeline';

interface CalloutPanelProps {
  callouts: string[];
  sceneRanges: SceneRange[];
  onChangeCallout: (sceneIndex: number, value: string) => void;
  onInspectScene: (seconds: number) => void;
}

export const CalloutPanel: React.FC<CalloutPanelProps> = ({
  callouts,
  sceneRanges,
  onChangeCallout,
  onInspectScene,
}) => {
  return (
    <section aria-labelledby="callout-panel-heading" className="space-y-5">
      <div>
        <h2
          id="callout-panel-heading"
          className="text-base font-semibold text-[#F4F5F7] tracking-tight"
        >
          Callout Badge Tiap Adegan (Opsional)
        </h2>
        <p className="text-xs text-[#94A0B4] mt-1">
          Label ringkas yang ditampilkan di pojok kiri atas kanvas 9:16 selama adegan berlangsung. Kosongkan jika tidak diperlukan.
        </p>
      </div>

      <div className="space-y-4">
        {callouts.map((value, idx) => {
          const range = sceneRanges[idx];
          const inputId = `callout-badge-input-${idx}`;
          return (
            <div
              key={idx}
              className="bg-[#15181E] border border-white/[0.08] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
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
                  <button
                    type="button"
                    onClick={() => onInspectScene(range.start + 0.2)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A0B4] hover:text-[#FACC15] transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Lihat di kanvas</span>
                  </button>
                )}
              </div>

              <div className="relative flex items-center">
                <input
                  id={inputId}
                  type="text"
                  maxLength={42}
                  value={value}
                  onChange={(e) => onChangeCallout(idx, e.target.value)}
                  placeholder={`Contoh: 0${idx + 1} · Topik Adegan ${idx + 1}`}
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
