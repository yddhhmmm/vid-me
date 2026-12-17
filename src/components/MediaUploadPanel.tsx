import React from 'react';
import { Film, Mic, Music, Play, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { DecodedAudioAsset } from '../engine/audioEngine';
import { FitMode, SceneRange, formatTimecode } from '../engine/timeline';
import { VideoSceneSlot } from '../types/project';

interface MediaUploadPanelProps {
  slots: VideoSceneSlot[];
  sceneRanges: SceneRange[];
  voiceover: DecodedAudioAsset | null;
  bgm: DecodedAudioAsset | null;
  bgmVolume: number;
  enableAmbientParticles: boolean;
  enablePunchInZoom: boolean;
  isLoadingAudio: 'voiceover' | 'bgm' | null;
  activePreviewScene: number | null;
  isRendering: boolean;
  onUploadVideo: (sceneIndex: number, file: File) => void;
  onRemoveVideo: (sceneIndex: number) => void;
  onChangeFitMode: (sceneIndex: number, mode: FitMode) => void;
  onSelectSceneTime: (seconds: number) => void;
  onPreviewScene: (sceneIndex: number) => void;
  onUploadVoiceover: (file: File) => void;
  onRemoveVoiceover: () => void;
  onUploadBgm: (file: File) => void;
  onRemoveBgm: () => void;
  onChangeBgmVolume: (volume: number) => void;
  onToggleAmbientParticles: (enabled: boolean) => void;
  onTogglePunchInZoom: (enabled: boolean) => void;
}

export const MediaUploadPanel: React.FC<MediaUploadPanelProps> = ({
  slots,
  sceneRanges,
  voiceover,
  bgm,
  bgmVolume,
  enableAmbientParticles,
  enablePunchInZoom,
  isLoadingAudio,
  activePreviewScene,
  isRendering,
  onUploadVideo,
  onRemoveVideo,
  onChangeFitMode,
  onSelectSceneTime,
  onPreviewScene,
  onUploadVoiceover,
  onRemoveVoiceover,
  onUploadBgm,
  onRemoveBgm,
  onChangeBgmVolume,
  onToggleAmbientParticles,
  onTogglePunchInZoom,
}) => {
  const bgmPercent = Math.round(bgmVolume * 100);

  return (
    <div className="space-y-6">
      {/* 4 Video Scene Slots */}
      <section aria-labelledby="video-slots-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
          <div>
            <h2
              id="video-slots-heading"
              className="text-base font-semibold text-[#F4F5F7] tracking-tight"
            >
              Klip Video Adegan (4 Slot MP4)
            </h2>
            <p className="text-xs text-[#94A0B4] mt-1">
              Audio asli dibisukan otomatis · Cross-dissolve 0,5 dtk + zoom halus Ken Burns (1,00–1,06×).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#94A0B4]">
            {slots.filter((s) => s.objectUrl || s.isDemo).length}/4 terisi
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {slots.map((slot) => {
            const range = sceneRanges[slot.index];
            const hasMedia = Boolean(slot.objectUrl || slot.isDemo);
            const isPreviewingThis = activePreviewScene === slot.index;
            const inputId = `video-upload-slot-${slot.index}`;

            return (
              <div
                key={slot.index}
                className="bg-[#15181E] border border-white/[0.08] rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors hover:border-white/[0.14]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F5F7]">
                      <span>{slot.label}</span>
                      {range && (
                        <button
                          type="button"
                          onClick={() => onSelectSceneTime(range.start + 0.05)}
                          className="text-xs font-mono tabular-nums font-normal text-[#94A0B4] hover:text-[#FACC15] transition-colors whitespace-nowrap"
                          title={`Lompat pratinjau ke ${slot.label}`}
                        >
                          · {formatTimecode(range.start)}–{formatTimecode(range.end)}
                        </button>
                      )}
                    </div>
                    <p
                      className="text-xs text-[#94A0B4] truncate mt-1"
                      title={slot.fileName || slot.demoTitle || 'Belum ada video'}
                    >
                      {hasMedia
                        ? slot.fileName || slot.demoTitle
                        : 'Belum ada file MP4 dipilih'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => onPreviewScene(slot.index)}
                      aria-label={`Preview ${slot.label}`}
                      title={`Putar pratinjau ${slot.label}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-50 ${
                        isPreviewingThis
                          ? 'bg-[#FACC15] text-[#0D0F12] border-[#FACC15] font-semibold'
                          : 'bg-[#1D222B] hover:bg-[#252B37] text-[#F4F5F7] border-white/[0.08]'
                      }`}
                    >
                      <Play className="w-3 h-3" />
                      <span>Preview</span>
                    </button>

                    {hasMedia && (
                      <button
                        type="button"
                        onClick={() => onRemoveVideo(slot.index)}
                        aria-label={`Hapus video ${slot.label}`}
                        className="p-1.5 rounded-lg text-[#94A0B4] hover:text-rose-400 hover:bg-white/[0.05] transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Upload trigger + metadata */}
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={inputId}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1D222B] hover:bg-[#252B37] text-[#F4F5F7] border border-white/[0.08] cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-within:ring-2 focus-within:ring-[#FACC15]/50"
                  >
                    {hasMedia ? (
                      <Film className="w-3.5 h-3.5 text-[#FACC15]" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#94A0B4]" />
                    )}
                    <span>{hasMedia ? `Ganti ${slot.label}` : `Unggah ${slot.label}`}</span>
                    <input
                      id={inputId}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/*"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          onUploadVideo(slot.index, file);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>

                  <div className="text-right text-xs font-mono tabular-nums text-[#94A0B4] whitespace-nowrap">
                    {slot.objectUrl && slot.duration > 0
                      ? `Durasi ${formatTimecode(slot.duration)}`
                      : slot.isDemo
                        ? 'Visual Demo 9:16'
                        : 'MP4 · Muted'}
                  </div>
                </div>

                {/* Fit mode selector */}
                <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <span className="text-xs text-[#94A0B4]">Penyesuaian durasi</span>
                  <div
                    role="group"
                    aria-label={`Mode durasi ${slot.label}`}
                    className="inline-flex items-center p-0.5 rounded-lg bg-[#0D0F12] border border-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => onChangeFitMode(slot.index, 'speed')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        slot.fitMode === 'speed'
                          ? 'bg-[#252B37] text-[#FACC15]'
                          : 'text-[#94A0B4] hover:text-[#F4F5F7]'
                      }`}
                    >
                      Kecepatan
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeFitMode(slot.index, 'loop')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        slot.fitMode === 'loop'
                          ? 'bg-[#252B37] text-[#FACC15]'
                          : 'text-[#94A0B4] hover:text-[#F4F5F7]'
                      }`}
                    >
                      Loop
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Audio Tracks + Ambient Overlay Section */}
      <section aria-labelledby="audio-tracks-heading" className="pt-4 border-t border-white/[0.08] space-y-4">
        <div>
          <h2
            id="audio-tracks-heading"
            className="text-base font-semibold text-[#F4F5F7] tracking-tight"
          >
            Trek Audio & Atmosfer Visual
          </h2>
          <p className="text-xs text-[#94A0B4] mt-1">
            Buffer +0,8 detik otomatis ditambahkan setelah Voiceover agar kata terakhir tidak terpotong.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Voiceover Slot */}
          <div className="bg-[#15181E] border border-white/[0.08] rounded-xl p-4 flex flex-col justify-between gap-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F4F5F7]">
                  Voiceover Utama (WAV / MP3)
                </div>
                <p
                  className="text-xs text-[#94A0B4] truncate mt-1"
                  title={voiceover?.fileName ?? 'Wajib untuk menentukan durasi video'}
                >
                  {isLoadingAudio === 'voiceover'
                    ? 'Memproses audio Voiceover...'
                    : voiceover
                      ? voiceover.fileName
                      : 'Belum ada file Voiceover'}
                </p>
              </div>
              {voiceover && (
                <button
                  type="button"
                  onClick={onRemoveVoiceover}
                  aria-label="Hapus audio Voiceover"
                  className="p-1.5 rounded-lg text-[#94A0B4] hover:text-rose-400 hover:bg-white/[0.05] transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="voiceover-upload-input"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1D222B] hover:bg-[#252B37] text-[#F4F5F7] border border-white/[0.08] cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>{voiceover ? 'Ganti Voiceover' : 'Unggah Voiceover'}</span>
                <input
                  id="voiceover-upload-input"
                  type="file"
                  accept="audio/wav,audio/mpeg,audio/mp3,audio/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadVoiceover(file);
                      e.target.value = '';
                    }
                  }}
                />
              </label>

              <span className="text-xs font-mono tabular-nums text-[#F4F5F7] whitespace-nowrap">
                {voiceover ? `${formatTimecode(voiceover.duration)} (+0.8s)` : '00:00.0'}
              </span>
            </div>

            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-[#94A0B4]">Buffer akhir anti-potong</span>
              <span className="font-mono tabular-nums text-[#C8D0DC]">
                {voiceover ? '+0,8 dtk aktif' : 'Menunggu audio'}
              </span>
            </div>
          </div>

          {/* BGM Slot + Volume Slider */}
          <div className="bg-[#15181E] border border-white/[0.08] rounded-xl p-4 flex flex-col justify-between gap-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F4F5F7]">
                  Musik Latar / BGM (MP3 / WAV)
                </div>
                <p
                  className="text-xs text-[#94A0B4] truncate mt-1"
                  title={bgm?.fileName ?? 'Opsional — musik latar otomatis menyesuaikan volume'}
                >
                  {isLoadingAudio === 'bgm'
                    ? 'Memproses audio BGM...'
                    : bgm
                      ? bgm.fileName
                      : 'Opsional — belum ada file BGM'}
                </p>
              </div>
              {bgm && (
                <button
                  type="button"
                  onClick={onRemoveBgm}
                  aria-label="Hapus audio Musik Latar"
                  className="p-1.5 rounded-lg text-[#94A0B4] hover:text-rose-400 hover:bg-white/[0.05] transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="bgm-upload-input"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1D222B] hover:bg-[#252B37] text-[#F4F5F7] border border-white/[0.08] cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Music className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>{bgm ? 'Ganti BGM' : 'Unggah BGM'}</span>
                <input
                  id="bgm-upload-input"
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadBgm(file);
                      e.target.value = '';
                    }
                  }}
                />
              </label>

              <span className="text-xs font-mono tabular-nums text-[#94A0B4] whitespace-nowrap">
                {bgm ? formatTimecode(bgm.duration) : 'Opsional'}
              </span>
            </div>

            {/* Volume Slider (default 15%) */}
            <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="bgm-volume-slider"
                  className="inline-flex items-center gap-1.5 text-[#94A0B4]"
                >
                  {bgmPercent === 0 ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#FACC15]" />
                  )}
                  <span>Volume BGM</span>
                </label>
                <span
                  data-testid="bgm-volume-readout"
                  className="font-mono tabular-nums font-medium text-[#F4F5F7]"
                >
                  {bgmPercent}%
                </span>
              </div>
              <input
                id="bgm-volume-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={bgmPercent}
                onChange={(e) => onChangeBgmVolume(Number(e.target.value) / 100)}
                className="studio-slider w-full"
              />
            </div>
          </div>
        </div>

        {/* Continuous Ambient Bokeh / Dust Overlay Toggle */}
        <div className="bg-[#15181E] border border-white/[0.08] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#F4F5F7]">
              Partikel Debu & Bokeh Melayang
            </p>
            <p className="text-xs text-[#94A0B4] mt-0.5">
              Overlay atmosfer tipis yang mengalir kontinu di atas keempat adegan agar visual terasa menyatu.
            </p>
          </div>

          <div
            role="group"
            aria-label="Partikel Bokeh Halus"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#0D0F12] border border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => onToggleAmbientParticles(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                enableAmbientParticles
                  ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Aktif
            </button>
            <button
              type="button"
              onClick={() => onToggleAmbientParticles(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !enableAmbientParticles
                  ? 'bg-[#252B37] text-[#F4F5F7] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Nonaktif
            </button>
          </div>
        </div>

        {/* Automatic Punch-in Zoom (1,08x) Toggle directly below Ambient Particles */}
        <div className="bg-[#15181E] border border-white/[0.08] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#F4F5F7]">
              Punch-in Zoom (1,08×)
            </p>
            <p className="text-xs text-[#94A0B4] mt-0.5">
              Zoom cepat 0,35 dtk ke tengah objek pada pertengahan adegan (&gt;10 dtk) saat berganti potongan subtitle.
            </p>
          </div>

          <div
            role="group"
            aria-label="Punch-in Zoom (1,08×)"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#0D0F12] border border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => onTogglePunchInZoom(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                enablePunchInZoom
                  ? 'bg-[#FACC15] text-[#0D0F12] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Aktif
            </button>
            <button
              type="button"
              onClick={() => onTogglePunchInZoom(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !enablePunchInZoom
                  ? 'bg-[#252B37] text-[#F4F5F7] font-semibold'
                  : 'text-[#94A0B4] hover:text-[#F4F5F7]'
              }`}
            >
              Nonaktif
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
