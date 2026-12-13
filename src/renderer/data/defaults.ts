import { BUILTIN_CAMERAS } from '@shared/cameraPresets';
import type { CameraConfig, Placement, Project, Screen, ScreenGeometry, ScreenPreset, SnapshotOptions } from '@shared/types';
import { TILE_PRESETS } from './tilePresets';

const tile = TILE_PRESETS.find((t) => t.id === 'roe_bp2v2') ?? TILE_PRESETS[0];
const camera = BUILTIN_CAMERAS[0]; // Alexa 35
const mode = camera.modes[0]; // Open Gate

export const ORIGIN_PLACEMENT: Placement = { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 };

export const DEFAULT_GEOMETRY: ScreenGeometry = {
  tilePreset: tile.id,
  tileWidth: tile.width,
  tileHeight: tile.height,
  tileResolutionX: tile.resolutionX,
  tileResolutionY: tile.resolutionY,
  columns: 10,
  rows: 6,
  curveMode: 'uniform',
  curveAngle: 0,
  curveAngles: Array(9).fill(0),
};

export const DEFAULT_SCREEN: Screen = {
  id: 'screen-1',
  name: 'Main Wall',
  ...DEFAULT_GEOMETRY,
  ...ORIGIN_PLACEMENT,
  originX: 'center',
  originY: 'bottom',
  media: { kind: 'none' },
  textureFit: 'fit-best',
};

export const DEFAULT_CAMERA: CameraConfig = {
  isCineMode: false,
  focalLength: 35,
  cameraBrand: camera.id,
  sensorMode: mode.id,
  sensorWidth: mode.width,
  sensorHeight: mode.height,
  posX: 0,
  posY: 1.6, // typical eye level
  posZ: 8,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
};

export const DEFAULT_SNAPSHOT: SnapshotOptions = { cropToSensor: true, cameraInfo: true };

export const DEFAULT_PROJECT: Project = {
  screens: [DEFAULT_SCREEN],
  objects: [],
  camera: DEFAULT_CAMERA,
  bookmarks: [],
  snapshot: DEFAULT_SNAPSHOT,
};

const template = (id: string, name: string, overrides: Partial<ScreenGeometry>): ScreenPreset => ({
  id,
  name,
  createdAt: '2026-01-01T00:00:00.000Z',
  geometry: { ...DEFAULT_GEOMETRY, ...overrides },
});

/** Templates shown on first launch (ids start with `seed-`). */
export const FACTORY_PRESETS: ScreenPreset[] = [
  template('seed-curved-broadway', 'Curved VP Stage (Concave)', {
    columns: 12,
    rows: 6,
    curveAngle: 3.5,
    curveAngles: Array(11).fill(3.5),
  }),
  template('seed-flat-broadcast', 'Flat Broadcast Studio', {
    columns: 8,
    rows: 4,
    curveAngles: Array(7).fill(0),
  }),
  template('seed-immersive-wrap', 'Immersive Volume (Deep Curve)', {
    columns: 16,
    rows: 7,
    curveAngle: 5.5,
    curveAngles: Array(15).fill(5.5),
  }),
  template('seed-ceiling', 'Ceiling Panel 6x6', {
    columns: 6,
    rows: 6,
    curveAngles: Array(5).fill(0),
  }),
];
