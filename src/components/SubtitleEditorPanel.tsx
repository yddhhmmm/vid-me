import React from 'react';
import {
  SubtitleEntry,
  SubtitleMode,
  SubtitleStyle,
  formatTimecode,
  tokenizeSubtitleLine,
} from '../engine/timeline';

interface SubtitleEditorPanelProps {
  subtitleMode: SubtitleMode;
  subtitleStyle: SubtitleStyle;
  subtitleScript: string;
  keywordsRaw: string;
  parsedKeywords: string[];
  resolvedSubtitles: SubtitleEntry[];
  activeTime: number;
  onChangeSubtitleMode: (mode: SubtitleMode) => void;
  onChangeSubtitleStyle: (style: SubtitleStyle) => void;
  onChangeSubtitleScript: (script: string) => void;
  onChangeKeywordsRaw: (raw: string) => void;
  onInsertTimedTemplate: () => void;
  onSeekToTime: (seconds: number) => void;
}

export const SubtitleEditorPanel: React.FC<SubtitleEditorPanelProps> = ({
  subtitleMode,
  subtitleStyle,
  subtitleScript,
  keywordsRaw,
  parsedKeywords,
  resolvedSubtitles,
  activeTime,
  onChangeSubtitleMode,
  onChangeSubtitleStyle,
  onChangeSubtitleScript,
  onChangeKeywordsRaw,
  onInsertTimedTemplate,
  onSeekToTime,
}) => {
  return (
    <div className="space-y-6">
      {/* Mode selector + Script textarea */}
      <section aria-labelledby="subtitle-script-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="subtitle-script-heading"
              className="text-base font-semibold text-[#F4F5F7] tracking-tight"
            >
              Naskah & Subtitle Dinamis (4–6 Kata)
            </h2>
            <p className="text-xs text-[#94A0B4] mt-1">
              {subtitleMode === 'auto'
                ? 'Setiap paragraf dipecah otomatis menjadi potongan 4–6 kata (maks. 2 baris) dengan animasi pop-in 0,15 dtk.'
                : 'Format MM:SS - MM:SS | Teks. Kalimat panjang tetap dipecah otomatis menjadi potongan pendek 4–6 kata.'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Mode pembagian waktu subtitle"
            className="inline-flex items-center p-1 rounded-lg bg-[#15181E] border border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeSubtitleMode('auto')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subtitleMode === 'auto'
                  ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Otomatis Proporsional
            </button>
            <button
              type="button"
              onClick={() => onChangeSubtitleMode('timed')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subtitleMode === 'timed'
                  ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Timing Manual
            </button>
          </div>
        </div>

        {/* Visual Subtitle Style Selector (Clean Stroked Text vs Ultra-Slim Pill) */}
        <div className="bg-[#15181E] border border-white/[0.08] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#F4F5F7]">Gaya Tampilan Subtitle</p>
            <p className="text-xs text-[#94A0B4] mt-0.5">
              Tanpa kotak hitam besar — pilih teks modern dengan stroke/shadow atau pil sangat tipis.
            </p>
          </div>

          <div
            role="group"
            aria-label="Gaya tampilan subtitle"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#0D0F12] border border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeSubtitleStyle('clean')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subtitleStyle === 'clean'
                  ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Teks Bersih
            </button>
            <button
              type="button"
              onClick={() => onChangeSubtitleStyle('slim-pill')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subtitleStyle === 'slim-pill'
                  ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Pil Tipis
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="subtitle-script-textarea"
              className="text-xs font-medium text-[#C8D0DC]"
            >
              Isi Naskah Subtitle
            </label>
            {subtitleMode === 'timed' && (
              <button
                type="button"
                onClick={onInsertTimedTemplate}
                className="text-xs font-medium text-[#FACC15] hover:underline whitespace-nowrap"
              >
                Isi contoh format timing
              </button>
            )}
          </div>
          <textarea
            id="subtitle-script-textarea"
            rows={5}
            value={subtitleScript}
            onChange={(e) => onChangeSubtitleScript(e.target.value)}
            placeholder={
              subtitleMode === 'auto'
                ? 'Baris 1 (Adegan 1): Pernahkah kamu mencium aroma Petrichor saat hujan turun?\nBaris 2 (Adegan 2): Senyawa Geosmin dilepaskan oleh bakteri tanah...\nBaris 3 (Adegan 3): Tetesan air memecah gelembung Aerosol ke udara...\nBaris 4 (Adegan 4): Aroma segar hujan pun sampai ke hidung kita.'
                : '00:00 - 00:03 | Pernahkah kamu mencium aroma Petrichor saat hujan turun?\n00:03 - 00:06 | Senyawa Geosmin dilepaskan oleh bakteri tanah...'
            }
            className="w-full rounded-xl bg-[#15181E] border border-white/[0.08] px-4 py-3 text-sm text-[#F4F5F7] placeholder:text-[#5B6578] leading-relaxed focus:outline-none focus:border-[#FACC15]/70 transition-colors font-sans resize-y"
          />
        </div>
      </section>

      {/* Keyword Highlighting Input (#FACC15) */}
      <section
        aria-labelledby="keywords-heading"
        className="pt-5 border-t border-white/[0.08] space-y-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label
            id="keywords-heading"
            htmlFor="subtitle-keywords-input"
            className="text-sm font-semibold text-[#F4F5F7]"
          >
            Kata Kunci Sorotan (Kuning #FACC15)
          </label>
          <span className="text-xs text-[#94A0B4]">
            Pisahkan dengan koma · Kata lain berwarna putih (#FFFFFF)
          </span>
        </div>

        <input
          id="subtitle-keywords-input"
          type="text"
          value={keywordsRaw}
          onChange={(e) => onChangeKeywordsRaw(e.target.value)}
          placeholder="Contoh: Petrichor, Geosmin, Aerosol"
          className="w-full rounded-xl bg-[#15181E] border border-white/[0.08] px-4 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#5B6578] focus:outline-none focus:border-[#FACC15]/70 transition-colors"
        />

        {parsedKeywords.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#94A0B4]">
            <span>Terdeteksi:</span>
            {parsedKeywords.map((kw, index) => (
              <React.Fragment key={kw}>
                <span className="font-semibold text-[#FACC15]">{kw}</span>
                {index < parsedKeywords.length - 1 && (
                  <span aria-hidden="true" className="text-[#4B5568]">
                    ·
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        )}
      </section>

      {/* Computed Dynamic Chunks Table */}
      <section
        aria-labelledby="segments-preview-heading"
        className="pt-5 border-t border-white/[0.08] space-y-3"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h3
            id="segments-preview-heading"
            className="text-sm font-semibold text-[#F4F5F7]"
          >
            Potongan Subtitle Aktif (4–6 Kata / Tampilan)
          </h3>
          <span
            data-testid="subtitle-chunk-count"
            className="text-xs font-mono tabular-nums text-[#94A0B4]"
          >
            {resolvedSubtitles.length} potongan
          </span>
        </div>

        {resolvedSubtitles.length === 0 ? (
          <div className="rounded-xl bg-[#15181E] border border-white/[0.06] px-4 py-6 text-center text-xs text-[#94A0B4]">
            Masukkan naskah subtitle di atas untuk melihat pemecahan otomatis 4–6 kata per tampilan.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] rounded-xl bg-[#15181E] border border-white/[0.08] overflow-hidden max-h-[300px] overflow-y-auto">
            {resolvedSubtitles.map((entry, idx) => {
              const isActive = activeTime >= entry.start && activeTime < entry.end;
              const tokens = tokenizeSubtitleLine(entry.text, parsedKeywords);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSeekToTime(entry.start + 0.16)}
                  className={`w-full text-left px-4 py-2.5 flex items-start gap-4 transition-colors hover:bg-white/[0.03] ${
                    isActive ? 'bg-[#FACC15]/[0.08]' : ''
                  }`}
                >
                  <div className="shrink-0 w-28 font-mono tabular-nums text-xs text-[#94A0B4] pt-0.5">
                    <span className={isActive ? 'text-[#FACC15] font-semibold' : ''}>
                      {formatTimecode(entry.start)}–{formatTimecode(entry.end)}
                    </span>
                    <div className="text-[11px] text-[#6B768A] mt-0.5">
                      Potongan {idx + 1}
                    </div>
                  </div>
                  <p className="text-sm leading-snug text-white">
                    {tokens.map((token, tIdx) => (
                      <span
                        key={tIdx}
                        className={
                          token.isKeyword ? 'text-[#FACC15] font-bold' : 'text-white'
                        }
                      >
                        {token.text}
                      </span>
                    ))}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
