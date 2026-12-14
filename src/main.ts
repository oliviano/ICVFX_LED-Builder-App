import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  safeStorage,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import started from 'electron-squirrel-startup';
import { BUILTIN_CAMERAS } from '@shared/cameraPresets';
import type { AIConfigResponse, AssetHandle, AssetType, MenuAction, ScreenPreset } from '@shared/types';

if (started) {
  app.quit();
}

const APP_TITLE = 'LED Builder';
const PROJECT_EXT = 'icvfx';

const ASSET_TYPES: Record<string, { type: AssetType; mime: string }> = {
  '.png': { type: 'image', mime: 'image/png' },
  '.jpg': { type: 'image', mime: 'image/jpeg' },
  '.jpeg': { type: 'image', mime: 'image/jpeg' },
  '.webp': { type: 'image', mime: 'image/webp' },
  '.gif': { type: 'image', mime: 'image/gif' },
  '.bmp': { type: 'image', mime: 'image/bmp' },
  '.mp4': { type: 'video', mime: 'video/mp4' },
  '.m4v': { type: 'video', mime: 'video/mp4' },
  '.mov': { type: 'video', mime: 'video/quicktime' },
  '.webm': { type: 'video', mime: 'video/webm' },
  '.obj': { type: 'model', mime: 'text/plain' },
  '.fbx': { type: 'model', mime: 'application/octet-stream' },
};

// Must happen before app is ready: lets <img>/<video>/WebGL load media:// URLs like normal web content.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

let mainWindow: BrowserWindow | null = null;
let documentDirty = false;

/** Only files the user picked (or that a project they opened refers to) are ever served. */
const servedMedia = new Set<string>();

function assetHandle(filePath: string): AssetHandle | null {
  const info = ASSET_TYPES[path.extname(filePath).toLowerCase()];
  if (!info) return null;
  let modified: number;
  try {
    modified = fs.statSync(filePath).mtimeMs;
  } catch {
    return null; // missing or unreadable
  }
  servedMedia.add(filePath);
  return { path: filePath, type: info.type, modified };
}

// ---------------------------------------------------------------------------
// Camera presets: a plain JSON file the user can edit (see docs/CAMERA_PRESETS.md)
// ---------------------------------------------------------------------------

const camerasFile = () => path.join(app.getPath('userData'), 'camera-presets.json');

async function ensureCamerasFile() {
  const file = camerasFile();
  if (!fs.existsSync(file)) {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const content = {
      _help: [
        'Camera presets for LED Builder. Edit this file, then choose Camera > Reload Camera Presets in the app.',
        'Each camera needs: id (unique), brand, name, and modes. Each mode needs: id, name, width and height (sensor size in mm).',
        'Delete this file to restore the built-in list.',
      ],
      cameras: BUILTIN_CAMERAS,
    };
    await fsp.writeFile(file, JSON.stringify(content, null, 2), 'utf8');
  }
  return file;
}

function registerMediaProtocol() {
  protocol.handle('media', async (request) => {
    const filePath = decodeURIComponent(new URL(request.url).pathname.slice(1));
    const info = ASSET_TYPES[path.extname(filePath).toLowerCase()];
    if (!info || !servedMedia.has(filePath)) return new Response(null, { status: 403 });

    let size: number;
    try {
      size = (await fsp.stat(filePath)).size;
    } catch {
      return new Response(null, { status: 404 });
    }

    const headers = new Headers({
      'Content-Type': info.mime,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache',
    });

    // Video elements seek (and loop) with Range requests.
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(end, size - 1);
      if (start > end) {
        headers.set('Content-Range', `bytes */${size}`);
        return new Response(null, { status: 416, headers });
      }
      headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
      headers.set('Content-Length', String(end - start + 1));
      const stream = Readable.toWeb(fs.createReadStream(filePath, { start, end }));
      return new Response(stream as unknown as ReadableStream, { status: 206, headers });
    }

    headers.set('Content-Length', String(size));
    const stream = Readable.toWeb(fs.createReadStream(filePath));
    return new Response(stream as unknown as ReadableStream, { status: 200, headers });
  });
}

// ---------------------------------------------------------------------------
// Small JSON files in the user-data folder (presets, settings)
// ---------------------------------------------------------------------------

const userFile = (name: string) => path.join(app.getPath('userData'), name);

async function readJson<T>(name: string): Promise<T | null> {
  try {
    return JSON.parse(await fsp.readFile(userFile(name), 'utf8')) as T;
  } catch {
    return null;
  }
}

async function writeJson(name: string, value: unknown) {
  await fsp.mkdir(app.getPath('userData'), { recursive: true });
  await fsp.writeFile(userFile(name), JSON.stringify(value, null, 2), 'utf8');
}

interface Settings {
  geminiKey?: string; // base64 of safeStorage-encrypted key
}

async function getApiKey(): Promise<string | null> {
  const settings = await readJson<Settings>('settings.json');
  if (!settings?.geminiKey || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(settings.geminiKey, 'base64'));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// AI assistant (Gemini, user-supplied key, called from main so the key stays out of the renderer)
// ---------------------------------------------------------------------------

const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3.1-flash-lite'];

async function generateConfig(prompt: string): Promise<AIConfigResponse> {
  const apiKey = await getApiKey();
  if (!apiKey) throw new Error('No Gemini API key set. Add one in Settings.');

  const body = {
    contents: [
      {
        parts: [
          {
            text: `You are an expert Virtual Production Supervisor.
Generate an LED volume configuration based on this user request: ${JSON.stringify(prompt)}.
Standard tile sizes are usually 500x500mm or 500x1000mm.
Typical angles for curves are between 0 and 15 degrees.
Positive angles create a concave curve (surrounding the viewer).
Negative angles create a convex curve.
Be realistic for professional AV setups.`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          columns: { type: 'INTEGER', description: 'Number of columns of LED tiles' },
          rows: { type: 'INTEGER', description: 'Number of rows of LED tiles' },
          tileWidth: { type: 'NUMBER', description: 'Width of a single tile in millimeters (standard is 500)' },
          tileHeight: { type: 'NUMBER', description: 'Height of a single tile in millimeters (standard is 500)' },
          curveAngle: {
            type: 'NUMBER',
            description: 'Angle between columns in degrees (0 flat, positive concave, negative convex)',
          },
          reasoning: { type: 'STRING', description: 'Brief explanation of why these specs were chosen' },
        },
        required: ['columns', 'rows', 'tileWidth', 'tileHeight', 'curveAngle'],
      },
    },
  };

  let lastError = 'Failed to generate configuration';
  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
        },
      );
      const json = (await res.json()) as {
        error?: { message?: string };
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      if (!res.ok) {
        lastError = json.error?.message ?? `Gemini responded with status ${res.status}`;
        continue;
      }
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      const parsed = JSON.parse(text.replace(/```json|```/g, '').trim()) as AIConfigResponse;
      for (const key of ['columns', 'rows', 'tileWidth', 'tileHeight', 'curveAngle'] as const) {
        if (typeof parsed[key] !== 'number' || !Number.isFinite(parsed[key])) {
          throw new Error('AI returned invalid configuration data.');
        }
      }
      return parsed;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.handle('project:open', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'LED Builder Project', extensions: [PROJECT_EXT, 'json'] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    return { path: filePath, text: await fsp.readFile(filePath, 'utf8') };
  });

  ipcMain.handle('project:save', async (_e, filePath: string | null, text: string, suggestedName: string) => {
    if (!mainWindow) return null;
    let target = filePath;
    if (!target) {
      const result = await dialog.showSaveDialog(mainWindow, {
        defaultPath: suggestedName,
        filters: [{ name: 'LED Builder Project', extensions: [PROJECT_EXT] }],
      });
      if (result.canceled || !result.filePath) return null;
      target = result.filePath;
    }
    await fsp.writeFile(target, text, 'utf8');
    return target;
  });

  ipcMain.handle('project:confirmDiscard', async () => {
    if (!mainWindow) return true;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      message: 'You have unsaved changes.',
      detail: 'If you continue, your changes to this project will be lost.',
      buttons: ['Discard Changes', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    });
    return response === 0;
  });

  ipcMain.on('project:setDocument', (_e, state: { name: string; dirty: boolean }) => {
    documentDirty = state.dirty;
    if (!mainWindow) return;
    mainWindow.setTitle(`${state.name}${state.dirty ? ' — Edited' : ''} — ${APP_TITLE}`);
    if (process.platform === 'darwin') mainWindow.setDocumentEdited(state.dirty);
  });

  ipcMain.handle('export:text', async (_e, suggestedName: string, text: string, kind: 'obj' | 'json') => {
    if (!mainWindow) return null;
    const filter =
      kind === 'obj' ? { name: 'Wavefront OBJ', extensions: ['obj'] } : { name: 'JSON', extensions: ['json'] };
    const result = await dialog.showSaveDialog(mainWindow, { defaultPath: suggestedName, filters: [filter] });
    if (result.canceled || !result.filePath) return null;
    await fsp.writeFile(result.filePath, text, 'utf8');
    return result.filePath;
  });

  ipcMain.handle('import:json', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return fsp.readFile(result.filePaths[0], 'utf8');
  });

  ipcMain.handle('assets:pick', async (_e, kind: 'media' | 'model') => {
    if (!mainWindow) return null;
    const wanted = (t: AssetType) => (kind === 'model' ? t === 'model' : t !== 'model');
    const exts = Object.entries(ASSET_TYPES)
      .filter(([, info]) => wanted(info.type))
      .map(([ext]) => ext.slice(1));
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: kind === 'model' ? '3D Models (OBJ, FBX)' : 'Images and Video', extensions: exts }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return assetHandle(result.filePaths[0]);
  });

  ipcMain.handle('assets:resolve', (_e, filePath: string) =>
    typeof filePath === 'string' && path.isAbsolute(filePath) ? assetHandle(filePath) : null,
  );

  ipcMain.handle('export:png', async (_e, suggestedName: string, data: ArrayBuffer) => {
    if (!mainWindow) return null;
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: suggestedName,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return null;
    await fsp.writeFile(result.filePath, Buffer.from(data));
    return result.filePath;
  });

  ipcMain.handle('export:textFiles', async (_e, files: { name: string; text: string }[]) => {
    if (!mainWindow || !Array.isArray(files) || files.length === 0) return null;
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a folder for the exported files',
      buttonLabel: 'Export Here',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const folder = picked.filePaths[0];
    // Names come from the renderer: keep only the file name part so nothing lands outside the folder.
    const targets = files
      .filter((f) => f && typeof f.name === 'string' && typeof f.text === 'string')
      .map((f) => ({ file: path.join(folder, path.basename(f.name)), text: f.text }));
    const existing = targets.filter((t) => fs.existsSync(t.file)).map((t) => path.basename(t.file));
    if (existing.length > 0) {
      const answer = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        buttons: ['Replace', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: existing.length === 1 ? `"${existing[0]}" already exists in this folder.` : `${existing.length} of these files already exist in this folder.`,
        detail: `${existing.slice(0, 8).join('\n')}${existing.length > 8 ? '\n…' : ''}\n\nReplacing them cannot be undone.`,
      });
      if (answer.response !== 0) return null;
    }
    for (const t of targets) await fsp.writeFile(t.file, t.text, 'utf8');
    return { folder, count: targets.length };
  });

  ipcMain.handle('export:report', async (_e, suggestedName: string, html: string, markdown: string) => {
    if (!mainWindow || typeof html !== 'string' || typeof markdown !== 'string') return null;
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: suggestedName,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const pdfPath = result.filePath;
    const mdPath = pdfPath.replace(/\.pdf$/i, '') + '.md';

    // The page is laid out by a hidden window with scripting off, then printed.
    const tmpDir = await fsp.mkdtemp(path.join(app.getPath('temp'), 'led-builder-report-'));
    const tmpFile = path.join(tmpDir, 'report.html');
    const printer = new BrowserWindow({
      show: false,
      width: 1123,
      height: 794,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true },
    });
    try {
      await fsp.writeFile(tmpFile, html, 'utf8');
      await printer.loadFile(tmpFile);
      const pdf = await printer.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
      await fsp.writeFile(pdfPath, pdf);
      await fsp.writeFile(mdPath, markdown, 'utf8');
    } finally {
      printer.destroy();
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
    return { pdf: pdfPath, markdown: mdPath };
  });

  ipcMain.handle('cameras:load', async () => {
    try {
      const file = await ensureCamerasFile();
      return { path: file, text: await fsp.readFile(file, 'utf8'), error: null };
    } catch (err) {
      return { path: camerasFile(), text: null, error: err instanceof Error ? err.message : String(err) };
    }
  });
  ipcMain.handle('cameras:openFile', async () => {
    const error = await shell.openPath(await ensureCamerasFile());
    if (error) shell.showItemInFolder(camerasFile());
  });
  ipcMain.handle('cameras:revealFile', async () => shell.showItemInFolder(await ensureCamerasFile()));

  ipcMain.handle('presets:load', () => readJson<unknown[]>('presets.json'));
  ipcMain.handle('presets:save', (_e, presets: ScreenPreset[]) => writeJson('presets.json', presets));

  ipcMain.handle('settings:hasApiKey', async () => (await getApiKey()) !== null);
  ipcMain.handle('settings:setApiKey', async (_e, key: string) => {
    const settings = (await readJson<Settings>('settings.json')) ?? {};
    const trimmed = key.trim();
    if (!trimmed) {
      delete settings.geminiKey;
    } else {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('Secure storage is not available on this system, so the key was not saved.');
      }
      settings.geminiKey = safeStorage.encryptString(trimmed).toString('base64');
    }
    await writeJson('settings.json', settings);
  });

  ipcMain.handle('ai:generate', (_e, prompt: string) => generateConfig(String(prompt)));
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

function sendMenu(action: MenuAction) {
  mainWindow?.webContents.send('menu:action', action);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          } as MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Project', accelerator: 'CmdOrCtrl+N', click: () => sendMenu('new') },
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => sendMenu('open') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => sendMenu('save') },
        { label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendMenu('saveAs') },
        { type: 'separator' },
        { label: 'Export OBJ…', accelerator: 'CmdOrCtrl+E', click: () => sendMenu('exportObj') },
        { label: 'Create Report…', accelerator: 'CmdOrCtrl+Shift+E', click: () => sendMenu('report') },
        ...(isMac
          ? []
          : ([{ type: 'separator' }, { role: 'quit' }] as MenuItemConstructorOptions[])),
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Camera',
      submenu: [
        {
          label: 'Edit Camera Presets File…',
          click: async () => {
            const error = await shell.openPath(await ensureCamerasFile());
            if (error) shell.showItemInFolder(camerasFile());
          },
        },
        {
          label: process.platform === 'darwin' ? 'Show Presets File in Finder' : 'Show Presets File in Explorer',
          click: async () => shell.showItemInFolder(await ensureCamerasFile()),
        },
        { type: 'separator' },
        { label: 'Reload Camera Presets', accelerator: 'CmdOrCtrl+Shift+R', click: () => sendMenu('reloadCameras') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Show / Hide Side Panel', accelerator: 'CmdOrCtrl+B', click: () => sendMenu('toggleSidebar') },
        { label: 'Show / Hide Viewport Help', accelerator: 'F1', click: () => sendMenu('toggleHelp') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

/**
 * Packaged builds get their icon from forge.config.mts. In development (`npm start`) the app runs
 * inside the stock Electron binary, so the icon has to be set by hand.
 */
function devIconPath(): string | undefined {
  if (app.isPackaged) return undefined;
  const file = path.join(app.getAppPath(), 'assets/icons/icon.png');
  return fs.existsSync(file) ? file : undefined;
}

function createWindow() {
  documentDirty = false;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: APP_TITLE,
    backgroundColor: '#000000',
    // Windows and Linux take the window icon here; macOS ignores it and uses the Dock icon.
    icon: devIconPath(),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // The app is a single local page: never navigate away, open real links in the browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    // Allow the dev server to reload itself; block everything else.
    const dev = MAIN_WINDOW_VITE_DEV_SERVER_URL;
    if (!dev || new URL(url).origin !== new URL(dev).origin) event.preventDefault();
  });

  mainWindow.on('close', (event) => {
    if (!documentDirty || !mainWindow) return;
    const response = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      message: 'You have unsaved changes.',
      detail: 'If you close now, your changes to this project will be lost.',
      buttons: ['Discard Changes', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    });
    if (response === 1) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }
}

void app.whenReady().then(() => {
  registerMediaProtocol();
  registerIpc();
  buildMenu();
  const devIcon = devIconPath();
  if (devIcon && process.platform === 'darwin') app.dock?.setIcon(devIcon);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
