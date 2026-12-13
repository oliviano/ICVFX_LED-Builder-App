
export interface SensorMode {
  id: string;
  name: string;
  width: number; // mm
  height: number; // mm
}

export interface CameraPreset {
  id: string;
  brand: string;
  name: string;
  modes: SensorMode[];
}

/** Built-in cameras. Written to the user's camera-presets.json on first launch. */
export const BUILTIN_CAMERAS: CameraPreset[] = [
  {
    id: 'arri_35', // https://tools.arri.com/flt/index.html
    brand: 'Arri',
    name: 'Alexa 35',
    modes: [
      { id: 'og', name: '4.6K 3:2 Open Gate', width: 27.99, height: 19.22 },
      { id: 'og_16x9', name: '4.6K 16:9', width: 27.99, height: 15.75 },
      { id: '4k_16x9', name: '4K 16:9', width: 24.88, height: 14.00 },
      { id: '3.8K_2.39', name: '3.8K 2.39:1', width: 23.33, height: 9.77 },
    ]
  },
  {
    id: 'arri_alexa_mini_lf', 
    brand: 'Arri',
    name: 'Alexa Mini LF',
    modes: [
      { id: 'og', name: '4.5K 3:2 Open Gate', width: 36.70, height: 25.54 },
      { id: 'og_16x9', name: '4.5K Open Gate 16x9 Crop ', width: 36.70, height: 20.64375 },
      { id: 'og_2.39', name: '4.5K Open Gate 2.39:1 Crop ', width: 36.70, height: 15.31 },
      { id: '3.8K_16x9', name: '3.8K 16:9', width: 31.68, height: 17.82 },
      { id: '2.39', name: '4.5K 2.39:1', width: 36.70, height: 15.31 },
    ]
  },
  {
    id: 'sony_venice_2', // https://pro.sony/en_AU/technology/frame-line-tool
    brand: 'Sony',
    name: 'Venice 2',
    modes: [
      { id: '8.6k_3x2', name: '8.6K 3:2 FF', width: 35.94, height: 23.96 },
      { id: '8.6k_17x9', name: '8.6K 17:9 FF', width: 35.94, height: 18.95 },
      { id: '7.6k_16x9', name: '7.6K 16:9 ', width: 31.95, height: 17.97 },
      { id: '5.8k_16x9', name: '5.8K 16:9 (S35)', width: 24.09, height: 12.71 }, // Super35 mode
    ]
  },
  {
    id: 'red_v_raptor', // https://www.red.com/tools#crop-factor
    brand: 'RED',
    name: 'V-Raptor 8K VV',
    modes: [
      { id: '8k_17x9', name: '8K 17:9', width: 40.96, height: 21.60 },
      { id: '6k_16x9', name: '6K 16:9 (S35)', width: 28.8, height: 16.2 },
      { id: '4k_16x9', name: '4K 16:9', width: 19.2, height: 10.8 },
    ]
  },
  {
    id: 'blackmagic_ursa_12k',
    brand: 'Blackmagic',
    name: 'URSA Mini Pro 12K',
    modes: [
      { id: '12k_DCI', name: '12K DCI', width: 27.03, height: 14.25 },
    ]
  },
  {
    id: 'blackmagic_ursa_cine_12k',
    brand: 'Blackmagic',
    name: 'URSA Cine 12K',
    modes: [
      { id: 'og_12k', name: '12K Open Gate', width: 35.64, height: 24.32 },
      { id: '12k_16x9', name: '12K 16x9', width: 35.64, height: 20.0475 },
    ]
  },
  {
    id: 's35',
    brand: 'Generic',
    name: 'Super 35',
    modes: [
      { id: '24x18', name: '4:3 (24x18mm)', width: 24, height: 18 },
      { id: '24x13.5', name: '16:9 (24.9x14mm)', width: 24.9, height: 14 },
    ]
  },
  {
    id: 'full_frame',
    brand: 'Generic',
    name: 'Full Frame (35mm)',
    modes: [
      { id: '36x24', name: '36x24mm Standard', width: 36, height: 24 },
      { id: '16x9', name: '16:9 (36x20.25)', width: 36, height: 20.25 },
      { id: '2.39', name: '2.39:1 (36x15)', width: 36, height: 15.06 },
    ]
  },
];

/**
 * Checks data read from the user's camera-presets.json.
 * Returns the usable presets plus a list of human-readable problems for entries that were skipped.
 */
export function validateCameraPresets(raw: unknown): { presets: CameraPreset[]; problems: string[] } {
  const problems: string[] = [];
  const presets: CameraPreset[] = [];
  if (!Array.isArray(raw)) return { presets, problems: ['The file must contain a JSON array of cameras.'] };

  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const size = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

  raw.forEach((item, i) => {
    const cam = item as Partial<CameraPreset> | null;
    const id = text(cam?.id);
    const label = id ?? `entry ${i + 1}`;
    if (!cam || typeof cam !== 'object' || !id || !text(cam.name)) {
      problems.push(`Camera ${label}: needs "id" and "name".`);
      return;
    }
    if (id === 'custom') return; // reserved: the app always adds its own Custom entry
    if (presets.some((p) => p.id === id)) {
      problems.push(`Camera ${label}: duplicate id, skipped.`);
      return;
    }
    const modes: SensorMode[] = [];
    for (const m of Array.isArray(cam.modes) ? cam.modes : []) {
      const modeId = text(m?.id);
      const width = size(m?.width);
      const height = size(m?.height);
      if (!modeId || !text(m?.name) || !width || !height) {
        problems.push(`Camera ${label}: a sensor mode needs "id", "name", and positive "width"/"height" in mm.`);
      } else if (modes.some((x) => x.id === modeId)) {
        problems.push(`Camera ${label}: duplicate sensor mode "${modeId}", skipped.`);
      } else {
        modes.push({ id: modeId, name: text(m.name)!, width, height });
      }
    }
    if (modes.length === 0) {
      problems.push(`Camera ${label}: needs at least one valid sensor mode.`);
      return;
    }
    presets.push({ id, brand: text(cam.brand) ?? '', name: text(cam.name)!, modes });
  });
  return { presets, problems };
}

/** Always available, whatever the presets file contains. */
export const CUSTOM_CAMERA: CameraPreset = {
  id: 'custom',
  brand: 'Custom',
  name: 'Manual Setup',
  modes: [{ id: 'custom', name: 'User Defined', width: 36, height: 24 }],
};
