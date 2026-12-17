import { FitMode } from '../engine/timeline';

export interface VideoSceneSlot {
  index: number;
  label: string;
  fileName: string | null;
  objectUrl: string | null;
  duration: number;
  fitMode: FitMode;
  isDemo: boolean;
  demoTitle?: string;
}

export type ActiveTab = 'media' | 'subtitle' | 'callout';

export interface RenderedOutput {
  url: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
}

export const INITIAL_VIDEO_SLOTS: VideoSceneSlot[] = [
  { index: 0, label: 'Adegan 1', fileName: null, objectUrl: null, duration: 0, fitMode: 'speed', isDemo: false },
  { index: 1, label: 'Adegan 2', fileName: null, objectUrl: null, duration: 0, fitMode: 'speed', isDemo: false },
  { index: 2, label: 'Adegan 3', fileName: null, objectUrl: null, duration: 0, fitMode: 'speed', isDemo: false },
  { index: 3, label: 'Adegan 4', fileName: null, objectUrl: null, duration: 0, fitMode: 'speed', isDemo: false },
];

export const DEMO_SUBTITLE_AUTO = [
  'Pernahkah kamu mencium aroma segar Petrichor saat hujan pertama turun ke tanah kering?',
  'Bau khas ini dihasilkan oleh senyawa organik Geosmin yang diproduksi bakteri tanah.',
  'Saat tetesan hujan menghantam permukaan berpori, gelembung kecil melepaskan Aerosol ke udara.',
  'Aerosol inilah yang membawa aroma Petrichor terbawa angin hingga tercium oleh hidung kita.',
].join('\n');

export const DEMO_SUBTITLE_TIMED = [
  '00:00 - 00:03 | Pernahkah kamu mencium aroma segar Petrichor saat hujan pertama turun?',
  '00:03 - 00:06 | Bau khas ini dihasilkan oleh senyawa organik Geosmin dari bakteri tanah.',
  '00:06 - 00:09 | Tetesan hujan memecah gelembung kecil dan melepaskan Aerosol ke udara.',
  '00:09 - 00:12 | Aerosol membawa aroma Petrichor terbawa angin hingga tercium oleh hidung kita.',
].join('\n');

export const DEMO_KEYWORDS = 'Petrichor, Geosmin, Aerosol';

export const DEMO_CALLOUTS = [
  '01 • Minyak Tanaman & Geosmin',
  '02 • Gelembung Udara Mikro',
  '03 • Semprotan Aerosol',
  '04 • Indra Penciuman',
];

export const DEMO_SCENE_TITLES = [
  'hujan-pertama-demo.mp4 (Simulasi)',
  'bakteri-tanah-geosmin-demo.mp4 (Simulasi)',
  'pelepasan-aerosol-demo.mp4 (Simulasi)',
  'udara-hutan-segar-demo.mp4 (Simulasi)',
];
