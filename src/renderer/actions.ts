import { create } from 'zustand';
import type { AssetHandle } from '@shared/types';
import { generateScreensOBJ } from './lib/geometry';
import { buildReport, reportHtml, reportMarkdown, type ReportView } from './lib/report';
import { patternSize, renderPatternPng } from './lib/testPattern';
import logoUrl from './assets/logo-256.png?inline';
import { captureCamera, captureHome, captureTop } from './viewer/snapshot';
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
    const found: AssetHandle[] = [];
    for (const path of new Set(projectAssetPaths(project))) {
      const handle = await window.api.assets.resolve(path);
      if (handle) found.push(handle);
      else missing.push(path);
    }
    useApp.getState().loadProject(opened.path, project, missing);
    for (const handle of found) useApp.getState().markFound(handle.path, handle.modified);
    if (missing.length) {
      notify(`${missing.length} linked file${missing.length === 1 ? '' : 's'} not found: ${missing.map(fileName).join(', ')}`, true);
    }
  } catch (err) {
    notify(`Could not open project. ${message(err)}`, true);
  }
}

export async function saveProject(saveAs = false) {
  const { screens, objects, camera, bookmarks, snapshot, filePath } = useApp.getState();
  try {
    const saved = await window.api.project.save(
      saveAs ? null : filePath,
      serializeProject({ screens, objects, camera, bookmarks, snapshot }),
      `${projectName(filePath)}.icvfx`,
    );
    if (!saved) return;
    useApp.getState().markSaved(saved);
    notify(`Saved ${fileName(saved)}`);
  } catch (err) {
    notify(`Could not save project. ${message(err)}`, true);
  }
}

export interface ObjExportOptions {
  /** One file holding every screen, or one file per screen. */
  mode: 'single' | 'separate';
  /** Write each screen unplaced, with its origin point at 0,0,0 (separate files, or a single screen). */
  atOrigin: boolean;
}

/** Exports the screens as OBJ. Resolves to true if anything was written. */
export async function exportObj({ mode, atOrigin }: ObjExportOptions): Promise<boolean> {
  const { screens, filePath } = useApp.getState();
  try {
    if (mode === 'separate' && screens.length > 1) {
      // File names must be unique even when two screens share a name.
      const used = new Set<string>();
      const files = screens.map((screen) => {
        const stem = `${safeName(screen.name)}_${screen.columns}x${screen.rows}`;
        let name = `${stem}.obj`;
        for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem}_${n}.obj`;
        used.add(name.toLowerCase());
        return { name, text: generateScreensOBJ([screen], { atOrigin }) };
      });
      const saved = await window.api.exportTextFiles(files);
      if (!saved) return false;
      notify(`Exported ${saved.count} OBJ files to ${fileName(saved.folder)}`);
      return true;
    }
    const centred = atOrigin && screens.length === 1;
    const name =
      screens.length === 1 ? `led-wall-${screens[0].columns}x${screens[0].rows}.obj` : `${projectName(filePath)}-screens.obj`;
    const saved = await window.api.exportText(name, generateScreensOBJ(screens, { atOrigin: centred }), 'obj');
    if (!saved) return false;
    notify(`Exported ${screens.length} screen${screens.length === 1 ? '' : 's'} to ${fileName(saved)}`);
    return true;
  } catch (err) {
    notify(`Could not export OBJ. ${message(err)}`, true);
    return false;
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
  state.markFound(handle.path, handle.modified);
  state.addObject('model', { path: handle.path, name: fileName(handle.path).replace(/\.[^.]+$/, '') });
}

/** Lets the user point a missing model at its new location. */
export async function relinkModel(objectId: string) {
  const handle = await window.api.assets.pick('model');
  if (!handle) return;
  const state = useApp.getState();
  state.markFound(handle.path, handle.modified);
  state.updateObject(objectId, { path: handle.path });
}

/** A file dropped on the window: media goes on the active screen, models into the scene. */
export async function dropFile(file: File) {
  const handle = await window.api.assets.fromDroppedFile(file);
  if (!handle) {
    notify('That file type is not supported. Use an image, a video (.mp4 .mov .webm) or a model (.obj .fbx).', true);
  } else if (handle.type === 'model') {
    const state = useApp.getState();
    state.markFound(handle.path, handle.modified);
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

export interface ReportOptions {
  home: boolean;
  top: boolean;
  /** Include the camera as it is set now. */
  current: boolean;
  bookmarkIds: string[];
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Report images are capped in size and stored as JPEG so the PDF stays a sensible size. */
function reportImage(canvas: HTMLCanvasElement, maxWidth = 2200): string {
  if (canvas.width <= maxWidth) return canvas.toDataURL('image/jpeg', 0.9);
  const out = document.createElement('canvas');
  out.width = maxWidth;
  out.height = Math.round((canvas.height * maxWidth) / canvas.width);
  const ctx = out.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/jpeg', 0.9);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.9);
}

/**
 * Writes the project report: a PDF with the chosen views and every screen's details, and a
 * Markdown file with the same data beside it. Resolves to true if the files were written.
 */
export async function createReport(options: ReportOptions): Promise<boolean> {
  const start = useApp.getState();
  const chosen = [
    ...(options.current ? [{ name: 'Current camera', camera: start.camera }] : []),
    ...start.bookmarks.filter((b) => options.bookmarkIds.includes(b.id)),
  ];
  try {
    // Hide gizmos and editing outlines while the views are rendered.
    start.setCapturing(true);
    await nextFrame();
    await nextFrame();
    const views: ReportView[] = [];
    try {
      if (options.home) {
        views.push({ title: '3/4 view', caption: 'Overview from above, framing every screen and object.', image: reportImage(captureHome()) });
      }
      if (options.top) {
        views.push({ title: 'Top view', caption: 'Plan view. The front of the stage (+Z) is at the bottom. Screens in blue, cameras in red with their horizontal field of view.', image: reportImage(captureTop(chosen)) });
      }
      for (const c of chosen) {
        views.push({
          title: `Camera: ${c.name}`,
          caption: `${c.camera.focalLength}mm at X ${c.camera.posX}, Y ${c.camera.posY}, Z ${c.camera.posZ} m. Pan ${c.camera.rotY}°, tilt ${c.camera.rotX}°.`,
          image: reportImage(captureCamera(c.camera)),
        });
      }
    } finally {
      useApp.getState().setCapturing(false);
    }

    const title = projectName(start.filePath);
    const data = buildReport(start, chosen, start.cameras, title, new Date());
    const saved = await window.api.exportReport(
      `${safeName(title)}_Report.pdf`,
      reportHtml(data, views, logoUrl),
      reportMarkdown(data, views.map((v) => v.title)),
    );
    if (!saved) return false;
    notify(`Saved ${fileName(saved.pdf)} and ${fileName(saved.markdown)}`);
    return true;
  } catch (err) {
    notify(`Could not create the report. ${message(err)}`, true);
    return false;
  }
}
