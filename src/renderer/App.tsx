import { useEffect, useState } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import { dropFile, newProject, openProject, reloadCameras, saveProject, useNotice } from './actions';
import { ExportObjDialog, openExportObjDialog } from './components/ExportObjDialog';
import { Sidebar } from './components/Sidebar';
import { showSidebarTab } from './components/sidebarTab';
import { Stats } from './components/Stats';
import { cn } from './lib/utils';
import { loadPresets, projectName, useApp } from './store';
import { Viewer } from './viewer/Viewer';

export function App() {
  const [dropping, setDropping] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const isMac = window.api.platform === 'darwin';
  const isCineMode = useApp((s) => s.camera.isCineMode);
  const filePath = useApp((s) => s.filePath);
  const dirty = useApp((s) => s.dirty);
  const notice = useNotice();

  useEffect(() => {
    void loadPresets();
    void reloadCameras(false);
    return window.api.onMenu((action) => {
      if (action === 'new') void newProject();
      else if (action === 'open') void openProject();
      else if (action === 'save') void saveProject();
      else if (action === 'saveAs') void saveProject(true);
      else if (action === 'exportObj') openExportObjDialog();
      else if (action === 'report') {
        setSidebarOpen(true);
        showSidebarTab('report');
      }
      else if (action === 'reloadCameras') void reloadCameras();
      else if (action === 'toggleSidebar') setSidebarOpen((open) => !open);
      else if (action === 'toggleHelp') useApp.getState().toggleHelp();
    });
  }, []);

  // Keep the native window title / unsaved-changes guard in sync.
  useEffect(() => {
    window.api.project.setDocument({ name: projectName(filePath), dirty });
  }, [filePath, dirty]);

  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');

  return (
    <div
      className="flex h-screen w-screen overflow-hidden bg-black"
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        const file = e.dataTransfer.files[0];
        if (file) void dropFile(file);
      }}
    >
      {sidebarOpen && <Sidebar onCollapse={() => setSidebarOpen(false)} />}

      {/* With the panel hidden the viewport fills the whole window. */}
      <main className={cn('relative flex h-full min-w-0 flex-1 flex-col', sidebarOpen && 'p-4')}>
        {sidebarOpen && <div className="drag absolute inset-x-0 top-0 h-4" />}
        <Viewer fullBleed={!sidebarOpen} />
        {!sidebarOpen && (
          <>
            {isMac && <div className="drag absolute inset-x-0 top-0 z-20 h-9" />}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="Show side panel (Cmd/Ctrl+B)"
              aria-label="Show side panel"
              className={cn(
                'no-drag absolute top-1.5 z-30 rounded-md border border-zinc-700 bg-zinc-900/80 p-1.5 text-zinc-300 backdrop-blur transition-colors hover:bg-zinc-800 hover:text-white',
                isMac ? 'left-[84px]' : 'left-2',
              )}
            >
              <PanelLeftOpen className="size-4" />
            </button>
          </>
        )}
        {!isCineMode && <Stats />}

        {notice.text && (
          <div
            role="status"
            className={cn(
              'absolute bottom-8 left-1/2 z-20 max-w-[80%] -translate-x-1/2 rounded-md border px-3 py-2 text-xs shadow-xl backdrop-blur',
              notice.isError
                ? 'border-red-800 bg-red-950/90 text-red-100'
                : 'border-zinc-700 bg-zinc-900/90 text-zinc-200',
            )}
          >
            {notice.text}
          </div>
        )}

        {dropping && (
          <div className="pointer-events-none absolute inset-4 z-30 flex items-center justify-center rounded-lg border-2 border-dashed border-blue-500 bg-blue-500/10 text-sm font-medium text-blue-200">
            Drop media to show it on the selected screen, or a model to add it to the scene
          </div>
        )}
      </main>
      <ExportObjDialog />
    </div>
  );
}
