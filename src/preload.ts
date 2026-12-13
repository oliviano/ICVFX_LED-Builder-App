import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { DesktopApi, MenuAction } from '@shared/types';

const api: DesktopApi = {
  platform: process.platform,
  project: {
    open: () => ipcRenderer.invoke('project:open'),
    save: (path, text, suggestedName) => ipcRenderer.invoke('project:save', path, text, suggestedName),
    confirmDiscard: () => ipcRenderer.invoke('project:confirmDiscard'),
    setDocument: (state) => ipcRenderer.send('project:setDocument', state),
  },
  exportTextFiles: (files) => ipcRenderer.invoke('export:textFiles', files),
  exportText: (suggestedName, text, kind) => ipcRenderer.invoke('export:text', suggestedName, text, kind),
  importJson: () => ipcRenderer.invoke('import:json'),
  exportPng: (suggestedName, data) => ipcRenderer.invoke('export:png', suggestedName, data),
  exportReport: (suggestedName, html, markdown) => ipcRenderer.invoke('export:report', suggestedName, html, markdown),
  assets: {
    pick: (kind) => ipcRenderer.invoke('assets:pick', kind),
    resolve: (path) => ipcRenderer.invoke('assets:resolve', path),
    fromDroppedFile: (file) => ipcRenderer.invoke('assets:resolve', webUtils.getPathForFile(file)),
  },
  presets: {
    load: () => ipcRenderer.invoke('presets:load'),
    save: (presets) => ipcRenderer.invoke('presets:save', presets),
  },
  cameras: {
    load: () => ipcRenderer.invoke('cameras:load'),
    openFile: () => ipcRenderer.invoke('cameras:openFile'),
    revealFile: () => ipcRenderer.invoke('cameras:revealFile'),
  },
  settings: {
    hasApiKey: () => ipcRenderer.invoke('settings:hasApiKey'),
    setApiKey: (key) => ipcRenderer.invoke('settings:setApiKey', key),
  },
  ai: {
    generate: (prompt) => ipcRenderer.invoke('ai:generate', prompt),
  },
  onMenu: (handler) => {
    const listener = (_event: IpcRendererEvent, action: MenuAction) => handler(action);
    ipcRenderer.on('menu:action', listener);
    return () => ipcRenderer.removeListener('menu:action', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
