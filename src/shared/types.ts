// ---------------------------------------------------------------------------
// Project model
// ---------------------------------------------------------------------------

/** The part of a screen that defines its mesh. This is what a preset stores. */
export interface ScreenGeometry {
  tilePreset: string; // ID from TILE_PRESETS
  tileWidth: number; // mm
  tileHeight: number; // mm
  tileResolutionX: number; // px
  tileResolutionY: number; // px
  columns: number;
  rows: number;
  curveMode: 'uniform' | 'individual';
  curveAngle: number; // degrees per joint (uniform mode)
  curveAngles: number[]; // degrees per joint (individual mode), length = columns - 1
}

export type OriginX = 'left' | 'center' | 'right';
export type OriginY = 'bottom' | 'center' | 'top';

export type MediaType = 'image' | 'video';

export type ScreenMedia =
  | { kind: 'none' }
  | {
      kind: 'pattern';
      /** Tile numbers in each cell. */
      labels: boolean;
      /** Name / size plate under the centre ring. */
      info: boolean;
      /** Logo in the centre ring. */
      logo: boolean;
      /** Image file used instead of the built-in logo. */
      logoPath?: string;
    }
  | { kind: 'file'; path: string; type: MediaType };

/** Position in metres, rotation in degrees (applied yaw, then tilt, then roll). */
export interface Placement {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export interface Screen extends ScreenGeometry, Placement {
  id: string;
  name: string;
  /** Which point of the screen sits at its position (and is the pivot for rotation). */
  originX: OriginX;
  originY: OriginY;
  media: ScreenMedia;
  textureFit: 'stretch' | 'fit-best';
}

export type SceneObjectKind = 'puck' | 'car' | 'model';

export interface SceneObject extends Placement {
  id: string;
  name: string;
  kind: SceneObjectKind;
  /** Absolute path of the .obj / .fbx file (kind "model" only). */
  path?: string;
  /** Uniform scale. Imported files are often in cm (0.01) or mm (0.001). */
  scale: number;
  visible: boolean;
  /** Base colour as #rrggbb. Unset uses the object's own default look. */
  color?: string;
}

export interface CameraConfig extends Placement {
  isCineMode: boolean;
  focalLength: number; // mm
  cameraBrand: string;
  sensorMode: string;
  sensorWidth: number; // mm
  sensorHeight: number; // mm
}

/** What the Cine Mode snapshot includes. Remembered in the project file. */
export interface SnapshotOptions {
  /** Save only the area inside the sensor frame lines (otherwise the whole viewport). */
  cropToSensor: boolean;
  /** Burn a caption with camera, lens and position into the image. */
  cameraInfo: boolean;
}

/** A saved camera: position, aim, lens and sensor. */
export interface CameraBookmark {
  id: string;
  name: string;
  camera: CameraConfig;
}

export interface Project {
  screens: Screen[];
  objects: SceneObject[];
  camera: CameraConfig;
  bookmarks: CameraBookmark[];
  snapshot: SnapshotOptions;
}

export interface ProjectFile extends Project {
  schemaVersion: 2;
  app: 'o2d-icvfx-led-builder';
}

/** A named screen geometry. Applied to the selected screen. */
export interface ScreenPreset {
  id: string;
  name: string;
  createdAt: string;
  geometry: ScreenGeometry;
}

// ---------------------------------------------------------------------------
// Desktop bridge (window.api)
// ---------------------------------------------------------------------------

export type AssetType = MediaType | 'model';

/** A file on disk that the main process has agreed to serve to the renderer. */
export interface AssetHandle {
  path: string;
  type: AssetType;
  /** When the file last changed on disk (ms since epoch). Lets the renderer notice a re-exported file. */
  modified: number;
}

export interface AIConfigResponse {
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  curveAngle: number;
  reasoning?: string;
}

export type MenuAction =
  | 'new'
  | 'open'
  | 'save'
  | 'saveAs'
  | 'exportObj'
  | 'report'
  | 'reloadCameras'
  | 'toggleSidebar'
  | 'toggleHelp';

export interface DesktopApi {
  platform: string;
  project: {
    open(): Promise<{ path: string; text: string } | null>;
    /** Saves to `path`, or asks where when `path` is null. Resolves to the saved path, or null if cancelled. */
    save(path: string | null, text: string, suggestedName: string): Promise<string | null>;
    confirmDiscard(): Promise<boolean>;
    setDocument(state: { name: string; dirty: boolean }): void;
  };
  exportText(suggestedName: string, text: string, kind: 'obj' | 'json'): Promise<string | null>;
  /** Writes several text files into a folder the user picks. Resolves to that folder, or null if cancelled. */
  exportTextFiles(files: { name: string; text: string }[]): Promise<{ folder: string; count: number } | null>;
  exportPng(suggestedName: string, data: ArrayBuffer): Promise<string | null>;
  /** Prints `html` to a PDF the user picks, and writes `markdown` beside it with the same name. */
  exportReport(suggestedName: string, html: string, markdown: string): Promise<{ pdf: string; markdown: string } | null>;
  importJson(): Promise<string | null>;
  assets: {
    pick(kind: 'media' | 'model'): Promise<AssetHandle | null>;
    /** Asks main to serve a path that came from a saved project. Null if the file is missing or unsupported. */
    resolve(path: string): Promise<AssetHandle | null>;
    fromDroppedFile(file: File): Promise<AssetHandle | null>;
  };
  presets: {
    load(): Promise<unknown[] | null>;
    save(presets: ScreenPreset[]): Promise<void>;
  };
  cameras: {
    /** Reads camera-presets.json (creating it from the built-in list on first use). */
    load(): Promise<{ path: string; text: string | null; error: string | null }>;
    /** Opens camera-presets.json in the system's default editor. */
    openFile(): Promise<void>;
    /** Shows camera-presets.json in Finder / Explorer. */
    revealFile(): Promise<void>;
  };
  settings: {
    hasApiKey(): Promise<boolean>;
    setApiKey(key: string): Promise<void>;
  };
  ai: {
    generate(prompt: string): Promise<AIConfigResponse>;
  };
  onMenu(handler: (action: MenuAction) => void): () => void;
}

/**
 * URL the renderer loads a served asset from. Pass the file's `modified` time as `version` where loads are
 * cached by URL (models), so a file that changed on disk is fetched again instead of reused.
 */
export const assetUrl = (path: string, version?: number) =>
  `media://file/${encodeURIComponent(path)}${version ? `?v=${Math.round(version)}` : ''}`;
