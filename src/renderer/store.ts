import { create } from 'zustand';
import { BUILTIN_CAMERAS, CUSTOM_CAMERA, validateCameraPresets, type CameraPreset } from '@shared/cameraPresets';
import type {
  CameraConfig,
  Placement,
  Project,
  ProjectFile,
  SceneObject,
  SceneObjectKind,
  Screen,
  ScreenGeometry,
  ScreenMedia,
  ScreenPreset,
  SnapshotOptions,
} from '@shared/types';
import {
  DEFAULT_CAMERA,
  DEFAULT_GEOMETRY,
  DEFAULT_PROJECT,
  DEFAULT_SCREEN,
  DEFAULT_SNAPSHOT,
  FACTORY_PRESETS,
  ORIGIN_PLACEMENT,
} from './data/defaults';
import { TILE_PRESETS } from './data/tilePresets';

// ---------------------------------------------------------------------------
// Validation: everything that enters the store goes through these, so the 3D
// scene can rely on finite numbers, at least one tile, one angle per joint, etc.
// ---------------------------------------------------------------------------

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Copies fields from `patch` onto `base` when they have the same type as the default (finite for numbers). */
function mergeTyped<T extends object>(base: T, patch: unknown, shape: T): T {
  const next = { ...base } as Record<string, unknown>;
  if (!isObj(patch)) return next as T;
  for (const key of Object.keys(shape)) {
    if (!(key in patch)) continue;
    const value = patch[key];
    const expected = (shape as Record<string, unknown>)[key];
    if (typeof expected === 'number') {
      if (typeof value === 'number' && Number.isFinite(value)) next[key] = value;
    } else if (Array.isArray(expected)) {
      if (Array.isArray(value)) next[key] = value;
    } else if (typeof value === typeof expected && !isObj(expected)) {
      next[key] = value;
    }
  }
  return next as T;
}

const GEOMETRY_KEYS = Object.keys(DEFAULT_GEOMETRY) as (keyof ScreenGeometry)[];

export const pickGeometry = (s: ScreenGeometry): ScreenGeometry =>
  Object.fromEntries(GEOMETRY_KEYS.map((k) => [k, Array.isArray(s[k]) ? [...(s[k] as number[])] : s[k]])) as unknown as ScreenGeometry;

function fixGeometry<T extends ScreenGeometry>(g: T): T {
  g.columns = clamp(Math.round(g.columns), 1, 100);
  g.rows = clamp(Math.round(g.rows), 1, 50);
  g.tileWidth = Math.max(1, g.tileWidth);
  g.tileHeight = Math.max(1, g.tileHeight);
  g.tileResolutionX = Math.max(1, Math.round(g.tileResolutionX));
  g.tileResolutionY = Math.max(1, Math.round(g.tileResolutionY));
  if (g.curveMode !== 'individual') g.curveMode = 'uniform';
  const joints = g.columns - 1;
  if (g.curveAngles.length !== joints || g.curveAngles.some((a) => !Number.isFinite(a))) {
    g.curveAngles = Array.from({ length: joints }, (_, i) => (Number.isFinite(g.curveAngles[i]) ? g.curveAngles[i] : 0));
  }
  if (!TILE_PRESETS.some((t) => t.id === g.tilePreset)) g.tilePreset = 'custom';
  return g;
}

export const normalizeGeometry = (raw: unknown): ScreenGeometry =>
  fixGeometry(mergeTyped(DEFAULT_GEOMETRY, raw, DEFAULT_GEOMETRY));

function normalizeMedia(raw: unknown): ScreenMedia {
  if (isObj(raw)) {
    if (raw.kind === 'pattern') {
      return {
        kind: 'pattern',
        labels: raw.labels !== false,
        info: raw.info !== false,
        logo: raw.logo !== false,
        ...(typeof raw.logoPath === 'string' && raw.logoPath ? { logoPath: raw.logoPath } : {}),
      };
    }
    if (raw.kind === 'file' && typeof raw.path === 'string' && (raw.type === 'image' || raw.type === 'video')) {
      return { kind: 'file', path: raw.path, type: raw.type };
    }
  }
  return { kind: 'none' };
}

export function mergeScreen(prev: Screen, patch: unknown): Screen {
  const s = fixGeometry(mergeTyped(prev, patch, DEFAULT_SCREEN));
  if (!['left', 'center', 'right'].includes(s.originX)) s.originX = 'center';
  if (!['bottom', 'center', 'top'].includes(s.originY)) s.originY = 'bottom';
  if (s.textureFit !== 'stretch') s.textureFit = 'fit-best';
  if (isObj(patch) && 'media' in patch) s.media = normalizeMedia(patch.media);
  if (!s.name.trim()) s.name = prev.name || 'Screen';
  return s;
}

const DEFAULT_OBJECT: SceneObject = {
  id: '',
  name: 'Object',
  kind: 'puck',
  ...ORIGIN_PLACEMENT,
  scale: 1,
  visible: true,
};

export function mergeObject(prev: SceneObject, patch: unknown): SceneObject {
  const o = mergeTyped(prev, patch, DEFAULT_OBJECT);
  if (!['puck', 'car', 'model'].includes(o.kind)) o.kind = 'puck';
  o.scale = clamp(o.scale, 0.0001, 10000);
  if (isObj(patch) && typeof patch.path === 'string') o.path = patch.path;
  if (isObj(patch) && 'color' in patch) {
    if (typeof patch.color === 'string' && /^#[0-9a-f]{6}$/i.test(patch.color)) o.color = patch.color.toLowerCase();
    else delete o.color;
  }
  return o;
}

let cameraList: CameraPreset[] = [...BUILTIN_CAMERAS, CUSTOM_CAMERA];

export function mergeCamera(prev: CameraConfig, patch: unknown): CameraConfig {
  const c = mergeTyped(prev, patch, DEFAULT_CAMERA);
  c.focalLength = Math.max(1, c.focalLength);
  c.sensorWidth = Math.max(0.1, c.sensorWidth);
  c.sensorHeight = Math.max(0.1, c.sensorHeight);
  c.rotX = clamp(c.rotX, -90, 90);
  c.rotZ = 0;
  const preset = cameraList.find((cam) => cam.id === c.cameraBrand);
  if (!preset || !preset.modes.some((m) => m.id === c.sensorMode)) {
    // Unknown camera (e.g. a preset that was removed from the presets file): keep the sensor size.
    c.cameraBrand = 'custom';
    c.sensorMode = 'custom';
  }
  return c;
}

let idCounter = 0;
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

/** Builds a valid project from untrusted data: current files, and files saved by v1.0 (single wall). */
export function normalizeProject(raw: unknown): Project {
  if (!isObj(raw)) throw new Error('This file is not an LED Builder project.');

  // v1 files: { config: {...flat wall + camera + stand-in...}, media }
  if (isObj(raw.config) && !Array.isArray(raw.screens)) {
    const c = raw.config;
    const media = isObj(raw.media) ? { kind: 'file', ...raw.media } : { kind: 'none' };
    const screen = mergeScreen({ ...DEFAULT_SCREEN }, { ...c, media });
    const camera = mergeCamera(DEFAULT_CAMERA, {
      ...c,
      posX: c.cameraPosX,
      posY: c.cameraPosY,
      posZ: c.cameraPosZ,
      rotX: c.cameraRotX,
      rotY: c.cameraRotY,
    });
    const objects: SceneObject[] = c.showStandIn
      ? [mergeObject({ ...DEFAULT_OBJECT, id: newId('obj'), name: 'Stand-In' }, { posX: c.standInPosX, posZ: c.standInPosZ, rotY: c.standInRotY })]
      : [];
    return { screens: [screen], objects, camera, bookmarks: [], snapshot: { ...DEFAULT_SNAPSHOT } };
  }

  if (!Array.isArray(raw.screens)) throw new Error('This file is not an LED Builder project.');
  const ids = new Set<string>();
  const uniqueId = (candidate: unknown, prefix: string) => {
    const id = typeof candidate === 'string' && candidate && !ids.has(candidate) ? candidate : newId(prefix);
    ids.add(id);
    return id;
  };
  const screens = raw.screens.filter(isObj).map((s, i) => ({
    ...mergeScreen({ ...DEFAULT_SCREEN, name: `Screen ${i + 1}` }, s),
    id: uniqueId(s.id, 'screen'),
  }));
  if (screens.length === 0) screens.push({ ...DEFAULT_SCREEN });
  const objects = (Array.isArray(raw.objects) ? raw.objects : [])
    .filter(isObj)
    .filter((o) => o.kind !== 'model' || typeof o.path === 'string')
    .map((o) => ({ ...mergeObject({ ...DEFAULT_OBJECT }, o), id: uniqueId(o.id, 'obj') }));
  const bookmarks = (Array.isArray(raw.bookmarks) ? raw.bookmarks : []).filter(isObj).map((b, i) => ({
    id: uniqueId(b.id, 'cam'),
    name: typeof b.name === 'string' && b.name.trim() ? b.name : `Camera ${i + 1}`,
    camera: mergeCamera(DEFAULT_CAMERA, b.camera),
  }));
  return {
    screens,
    objects,
    bookmarks,
    camera: mergeCamera(DEFAULT_CAMERA, raw.camera),
    snapshot: mergeTyped(DEFAULT_SNAPSHOT, raw.snapshot, DEFAULT_SNAPSHOT),
  };
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export type Selection = { kind: 'screen' | 'object'; id: string } | null;

interface AppState extends Project {
  /** The screen the Layout and Media panels edit. */
  activeScreenId: string;
  /** What the viewport move/rotate gizmo is attached to. */
  selection: Selection;
  gizmoMode: 'translate' | 'rotate';
  selectedJoint: number | null;
  filePath: string | null;
  dirty: boolean;
  presets: ScreenPreset[];
  cameras: CameraPreset[];
  camerasPath: string;
  /** Paths of project files (media, models) that could not be found on disk. */
  missing: string[];
  /** Last-modified time of each linked model file, as of when it was last picked, dropped or opened. */
  modified: Record<string, number>;
  /** Viewport control hints (F1). An app preference, not part of the project. */
  showHelp: boolean;
  /** True while report views are rendered: editing helpers in the viewport hide themselves. */
  capturing: boolean;

  updateScreen: (id: string, patch: Partial<Screen>) => void;
  addScreen: (duplicateOf?: string) => void;
  removeScreen: (id: string) => void;
  setActiveScreen: (id: string) => void;
  setJointAngle: (index: number, angle: number) => void;
  selectJoint: (index: number | null) => void;

  addObject: (kind: SceneObjectKind, model?: { path: string; name: string }) => void;
  updateObject: (id: string, patch: Partial<SceneObject>) => void;
  removeObject: (id: string) => void;

  updateCamera: (patch: Partial<CameraConfig>) => void;
  updateSnapshot: (patch: Partial<SnapshotOptions>) => void;
  /** Saves the current camera as a bookmark. */
  addBookmark: () => void;
  /** Moves the camera to a bookmark and looks through it. */
  applyBookmark: (id: string) => void;
  /** Overwrites a bookmark with the current camera. */
  updateBookmark: (id: string) => void;
  renameBookmark: (id: string, name: string) => void;
  removeBookmark: (id: string) => void;
  setCapturing: (capturing: boolean) => void;
  toggleHelp: () => void;
  /** Selects a screen or object and puts the gizmo on it in move mode. */
  grab: (kind: 'screen' | 'object', id: string) => void;

  select: (selection: Selection) => void;
  setGizmoMode: (mode: 'translate' | 'rotate') => void;
  /** Applies a gizmo drag to whatever is selected. */
  placeSelection: (placement: Partial<Placement>) => void;

  newProject: () => void;
  loadProject: (path: string, project: Project, missing: string[]) => void;
  markSaved: (path: string) => void;
  /** Notes that a file is on disk again and, when given, when it last changed. */
  markFound: (path: string, modified?: number) => void;
  setPresets: (presets: ScreenPreset[]) => void;
  setCameras: (cameras: CameraPreset[], path: string) => void;
}

const freshProject = (): Project => structuredClone(DEFAULT_PROJECT);

export const useApp = create<AppState>((set, get) => ({
  ...freshProject(),
  activeScreenId: DEFAULT_SCREEN.id,
  selection: null,
  gizmoMode: 'translate',
  selectedJoint: null,
  filePath: null,
  dirty: false,
  presets: [],
  cameras: cameraList,
  camerasPath: '',
  missing: [],
  modified: {},
  showHelp: typeof localStorage === 'undefined' || localStorage.getItem('showHelp') !== '0',
  capturing: false,

  updateScreen: (id, patch) =>
    set((s) => {
      const screens = s.screens.map((sc) => (sc.id === id ? mergeScreen(sc, patch) : sc));
      const active = screens.find((sc) => sc.id === s.activeScreenId);
      const selectedJoint =
        s.selectedJoint !== null && active && (active.curveMode !== 'individual' || s.selectedJoint >= active.columns - 1)
          ? null
          : s.selectedJoint;
      return { screens, selectedJoint, dirty: true };
    }),

  addScreen: (duplicateOf) =>
    set((s) => {
      const source = s.screens.find((sc) => sc.id === duplicateOf);
      const names = new Set(s.screens.map((sc) => sc.name));
      let n = s.screens.length + 1;
      while (names.has(`Screen ${n}`)) n++;
      const screen: Screen = source
        ? { ...structuredClone(source), id: newId('screen'), name: `${source.name} copy`, posX: source.posX + 1 }
        : {
            ...structuredClone(DEFAULT_SCREEN),
            id: newId('screen'),
            name: `Screen ${n}`,
            // Start to the right of everything else rather than on top of it.
            posX:
              Math.ceil(Math.max(...s.screens.map((sc) => sc.posX + (sc.columns * sc.tileWidth) / 2000)) + 0.5) +
              (DEFAULT_SCREEN.columns * DEFAULT_SCREEN.tileWidth) / 2000,
          };
      return { screens: [...s.screens, screen], activeScreenId: screen.id, selectedJoint: null, dirty: true };
    }),

  removeScreen: (id) =>
    set((s) => {
      if (s.screens.length <= 1) return s;
      const screens = s.screens.filter((sc) => sc.id !== id);
      return {
        screens,
        activeScreenId: s.activeScreenId === id ? screens[0].id : s.activeScreenId,
        selection: s.selection?.id === id ? null : s.selection,
        selectedJoint: null,
        dirty: true,
      };
    }),

  setActiveScreen: (id) =>
    set((s) => ({
      activeScreenId: id,
      selectedJoint: null,
      // Keep the gizmo on screens if it was on one; never steal it from an object silently.
      selection: s.selection?.kind === 'screen' ? { kind: 'screen', id } : s.selection,
    })),

  setJointAngle: (index, angle) => {
    if (!Number.isFinite(angle)) return;
    const screen = activeScreen(get());
    const angles = [...screen.curveAngles];
    if (index < 0 || index >= angles.length) return;
    angles[index] = angle;
    get().updateScreen(screen.id, { curveAngles: angles });
  },

  selectJoint: (index) => set({ selectedJoint: index }),

  addObject: (kind, model) =>
    set((s) => {
      const base = kind === 'puck' ? 'Stand-In' : kind === 'car' ? 'Car' : (model?.name ?? 'Model');
      const count = s.objects.filter((o) => o.kind === kind).length;
      const object: SceneObject = {
        ...DEFAULT_OBJECT,
        id: newId('obj'),
        kind,
        name: kind === 'model' || count === 0 ? base : `${base} ${count + 1}`,
        path: model?.path,
        // Drop new things in front of the wall, spaced out so they don't stack.
        posX: s.objects.length * 0.8,
        posZ: 3,
      };
      return { objects: [...s.objects, object], selection: { kind: 'object', id: object.id }, dirty: true };
    }),

  updateObject: (id, patch) =>
    set((s) => ({ objects: s.objects.map((o) => (o.id === id ? mergeObject(o, patch) : o)), dirty: true })),

  removeObject: (id) =>
    set((s) => ({
      objects: s.objects.filter((o) => o.id !== id),
      selection: s.selection?.id === id ? null : s.selection,
      dirty: true,
    })),

  updateCamera: (patch) => set((s) => ({ camera: mergeCamera(s.camera, patch), dirty: true })),

  updateSnapshot: (patch) =>
    set((s) => ({ snapshot: mergeTyped(s.snapshot, patch, DEFAULT_SNAPSHOT), dirty: true })),

  addBookmark: () =>
    set((s) => {
      const taken = new Set(s.bookmarks.map((b) => b.name));
      let n = s.bookmarks.length + 1;
      while (taken.has(`Camera ${n}`)) n++;
      const bookmark = { id: newId('cam'), name: `Camera ${n}`, camera: { ...s.camera, isCineMode: true } };
      return { bookmarks: [...s.bookmarks, bookmark], dirty: true };
    }),

  applyBookmark: (id) =>
    set((s) => {
      const bookmark = s.bookmarks.find((b) => b.id === id);
      if (!bookmark) return s;
      return { camera: mergeCamera(s.camera, { ...bookmark.camera, isCineMode: true }), selection: null, dirty: true };
    }),

  updateBookmark: (id) =>
    set((s) => ({
      bookmarks: s.bookmarks.map((b) => (b.id === id ? { ...b, camera: { ...s.camera, isCineMode: true } } : b)),
      dirty: true,
    })),

  renameBookmark: (id, name) =>
    set((s) => ({ bookmarks: s.bookmarks.map((b) => (b.id === id ? { ...b, name } : b)), dirty: true })),

  removeBookmark: (id) => set((s) => ({ bookmarks: s.bookmarks.filter((b) => b.id !== id), dirty: true })),

  setCapturing: (capturing) => set({ capturing }),

  toggleHelp: () =>
    set((s) => {
      localStorage.setItem('showHelp', s.showHelp ? '0' : '1');
      return { showHelp: !s.showHelp };
    }),

  grab: (kind, id) =>
    set((s) => ({
      selection: { kind, id },
      gizmoMode: 'translate',
      selectedJoint: null,
      activeScreenId: kind === 'screen' ? id : s.activeScreenId,
    })),

  select: (selection) => set({ selection }),
  setGizmoMode: (gizmoMode) => set({ gizmoMode }),

  placeSelection: (placement) => {
    const { selection, updateScreen, updateObject } = get();
    if (selection?.kind === 'screen') updateScreen(selection.id, placement);
    else if (selection?.kind === 'object') updateObject(selection.id, placement);
  },

  newProject: () =>
    set({
      ...freshProject(),
      activeScreenId: DEFAULT_SCREEN.id,
      selection: null,
      selectedJoint: null,
      filePath: null,
      dirty: false,
      missing: [],
    }),

  loadProject: (path, project, missing) =>
    set({
      ...project,
      activeScreenId: project.screens[0].id,
      selection: null,
      selectedJoint: null,
      filePath: path,
      dirty: false,
      missing,
    }),

  markSaved: (path) => set({ filePath: path, dirty: false }),
  markFound: (path, modified) =>
    set((s) => ({
      missing: s.missing.filter((p) => p !== path),
      modified: modified === undefined || s.modified[path] === modified ? s.modified : { ...s.modified, [path]: modified },
    })),

  setPresets: (presets) => {
    set({ presets });
    void window.api.presets.save(presets);
  },

  setCameras: (cameras, camerasPath) => {
    cameraList = [...cameras, CUSTOM_CAMERA];
    // Re-validate the current camera against the new list.
    set((s) => ({ cameras: cameraList, camerasPath, camera: mergeCamera(s.camera, {}) }));
  },
}));

export const activeScreen = (s: Pick<AppState, 'screens' | 'activeScreenId'>): Screen =>
  s.screens.find((sc) => sc.id === s.activeScreenId) ?? s.screens[0];

/** Hook: the screen currently being edited. */
export const useActiveScreen = () => useApp(activeScreen);

export const projectName = (filePath: string | null) =>
  filePath ? (filePath.split(/[\\/]/).pop() ?? 'Untitled').replace(/\.(icvfx|json)$/i, '') : 'Untitled';

export const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export function serializeProject(project: Project): string {
  const file: ProjectFile = {
    schemaVersion: 2,
    app: 'o2d-icvfx-led-builder',
    screens: project.screens,
    objects: project.objects,
    camera: project.camera,
    bookmarks: project.bookmarks,
    snapshot: project.snapshot,
  };
  return JSON.stringify(file, null, 2);
}

/** Parses a project file. Throws with a readable message if it is not one. */
export function parseProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (isObj(raw) && typeof raw.schemaVersion === 'number' && raw.schemaVersion > 2) {
    throw new Error('This project was saved by a newer version of LED Builder.');
  }
  return normalizeProject(raw);
}

/** Every file on disk a project refers to. */
export const projectAssetPaths = (project: Project): string[] => [
  ...project.screens.flatMap((s) =>
    s.media.kind === 'file' ? [s.media.path] : s.media.kind === 'pattern' && s.media.logoPath ? [s.media.logoPath] : [],
  ),
  ...project.objects.flatMap((o) => (o.kind === 'model' && o.path ? [o.path] : [])),
];

/** Accepts current presets and ones saved by v1.0 (which stored a whole config). */
export function sanitizePresets(list: unknown[]): ScreenPreset[] {
  const out: ScreenPreset[] = [];
  for (const p of list) {
    if (!isObj(p) || typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    const geometry = p.geometry ?? p.config;
    if (!isObj(geometry)) continue;
    out.push({
      id: p.id,
      name: p.name,
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      geometry: normalizeGeometry(geometry),
    });
  }
  return out;
}

/** Loads presets from disk, seeding the factory templates on first launch. */
export async function loadPresets() {
  const stored = await window.api.presets.load();
  if (Array.isArray(stored)) useApp.setState({ presets: sanitizePresets(stored) });
  else useApp.getState().setPresets(FACTORY_PRESETS);
}

/** Reads the user's camera-presets.json. Returns problems to show, if any. */
export async function loadCameras(): Promise<string[]> {
  const file = await window.api.cameras.load();
  if (file.text === null) {
    useApp.getState().setCameras(BUILTIN_CAMERAS, file.path);
    return [file.error ?? 'Could not read the camera presets file. Using the built-in list.'];
  }
  let data: unknown;
  try {
    data = JSON.parse(file.text);
  } catch (err) {
    useApp.getState().setCameras(BUILTIN_CAMERAS, file.path);
    return [`camera-presets.json is not valid JSON (${err instanceof Error ? err.message : 'parse error'}). Using the built-in list.`];
  }
  // The file may be a bare array or { "cameras": [...] }.
  const { presets, problems } = validateCameraPresets(isObj(data) ? data.cameras : data);
  if (presets.length === 0) {
    useApp.getState().setCameras(BUILTIN_CAMERAS, file.path);
    return [...problems, 'No usable cameras in camera-presets.json. Using the built-in list.'];
  }
  useApp.getState().setCameras(presets, file.path);
  return problems;
}
