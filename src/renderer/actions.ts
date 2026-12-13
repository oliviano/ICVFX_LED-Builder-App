import { create } from 'zustand';
import { generateScreensOBJ } from './lib/geometry';
import { patternSize, renderPatternPng } from './lib/testPattern';
import {
  activeScreen,
  fileName,
  loadCameras,
  parseProject,
  projectAssetPaths,
  projectName,
  serializeProject,
  useApp,
} from './store';

/** One-line status message shown over the viewport. */
export const useNotice = create<{ text: string | null; isError: boolean }>(() => ({ text: null, isError: false }));

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function notify(text: string, isError = false) {
  useNotice.setState({ text, isError });
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => useNotice.setState({ text: null }), isError ? 9000 : 3500);
}

// Electron prefixes errors that cross from the main process.
const message = (err: unknown) =>
  (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

const safeName = (name: string) => name.trim().replace(/[^A-Za-z0-9_.-]+/g, '_') || 'Screen';

async function okToDiscard() {
  return !useApp.getState().dirty || (await window.api.project.confirmDiscard());
}

export async function newProject() {
  if (await okToDiscard()) useApp.getState().newProject();
}

export async function openProject() {
  if (!(await okToDiscard())) return;
  try {
    const opened = await window.api.project.open();
    if (!opened) return;
    const project = parseProject(opened.text);
    // Ask the main process to serve each referenced file; note the ones that have gone missing.
    const missing: string[] = [];
    for (const path of new Set(projectAssetPaths(project))) {
      if (!(await window.api.assets.resolve(path))) missing.push(path);
    }
    useApp.getState().loadProject(opened.path, project, missing);
    if (missing.length) {
      notify(`${missing.length} linked file${missing.length === 1 ? '' : 's'} not found: ${missing.map(fileName).join(', ')}`, true);
    }
  } catch (err) {
    notify(`Could not open project. ${message(err)}`, true);
  }
}

export async function saveProject(saveAs = false) {
  const { screens, objects, camera, snapshot, filePath } = useApp.getState();
  try {
    const saved = await window.api.project.save(
      saveAs ? null : filePath,
      serializeProject({ screens, objects, camera, snapshot }),
      `${projectName(filePath)}.icvfx`,
    );
    if (!saved) return;
    useApp.getState().markSaved(saved);
    notify(`Saved ${fileName(saved)}`);
  } catch (err) {
    notify(`Could not save project. ${message(err)}`, true);
  }
}

/** Exports every screen, in world space, as one OBJ with an object per screen. */
export async function exportObj() {
  const { screens, filePath } = useApp.getState();
  const name =
    screens.length === 1 ? `led-wall-${screens[0].columns}x${screens[0].rows}.obj` : `${projectName(filePath)}-screens.obj`;
  try {
    const saved = await window.api.exportText(name, generateScreensOBJ(screens), 'obj');
    if (saved) notify(`Exported ${screens.length} screen${screens.length === 1 ? '' : 's'} to ${fileName(saved)}`);
  } catch (err) {
    notify(`Could not export OBJ. ${message(err)}`, true);
  }
}

/** Saves the active screen's test pattern as a PNG at the screen's native resolution. */
export async function exportPattern() {
  const screen = activeScreen(useApp.getState());
  const { width, height } = patternSize(screen);
  try {
    const png = await renderPatternPng(screen);
    const saved = await window.api.exportPng(`TestPattern_${safeName(screen.name)}_${width}x${height}.png`, png);
    if (saved) notify(`Exported ${fileName(saved)} (${width} x ${height})`);
  } catch (err) {
    notify(`Could not export the test pattern. ${message(err)}`, true);
  }
}

function assignMedia(handle: { path: string; type: string } | null) {
  if (!handle || (handle.type !== 'image' && handle.type !== 'video')) return false;
  const state = useApp.getState();
  state.markFound(handle.path);
  state.updateScreen(state.activeScreenId, { media: { kind: 'file', path: handle.path, type: handle.type } });
  return true;
}

/** Lets the user choose an image to use as the logo on the active screen's test pattern. */
export async function pickPatternLogo() {
  const handle = await window.api.assets.pick('media');
  if (!handle) return;
  if (handle.type !== 'image') return notify('The logo needs to be an image file.', true);
  const state = useApp.getState();
  const screen = activeScreen(state);
  if (screen.media.kind !== 'pattern') return;
  state.markFound(handle.path);
  state.updateScreen(screen.id, { media: { ...screen.media, logo: true, logoPath: handle.path } });
}

export async function pickMedia() {
  assignMedia(await window.api.assets.pick('media'));
}

export async function importModel() {
  const handle = await window.api.assets.pick('model');
  if (!handle) return;
  const state = useApp.getState();
  state.markFound(handle.path);
  state.addObject('model', { path: handle.path, name: fileName(handle.path).replace(/\.[^.]+$/, '') });
}

/** Lets the user point a missing model at its new location. */
export async function relinkModel(objectId: string) {
  const handle = await window.api.assets.pick('model');
  if (!handle) return;
  const state = useApp.getState();
  state.markFound(handle.path);
  state.updateObject(objectId, { path: handle.path });
}

/** A file dropped on the window: media goes on the active screen, models into the scene. */
export async function dropFile(file: File) {
  const handle = await window.api.assets.fromDroppedFile(file);
  if (!handle) {
    notify('That file type is not supported. Use an image, a video (.mp4 .mov .webm) or a model (.obj .fbx).', true);
  } else if (handle.type === 'model') {
    const state = useApp.getState();
    state.markFound(handle.path);
    state.addObject('model', { path: handle.path, name: fileName(handle.path).replace(/\.[^.]+$/, '') });
  } else {
    assignMedia(handle);
  }
}

export async function reloadCameras(announce = true) {
  const problems = await loadCameras();
  if (problems.length) notify(problems.slice(0, 3).join(' '), true);
  else if (announce) notify(`Loaded ${useApp.getState().cameras.length - 1} camera presets`);
}
