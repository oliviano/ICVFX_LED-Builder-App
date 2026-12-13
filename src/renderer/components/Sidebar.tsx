import { useEffect } from 'react';
import { Camera, FileText, Grid3X3, Image as ImageIcon, PanelLeftClose, Users } from 'lucide-react';
import logoUrl from '@/assets/logo-256.png';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { projectName, useApp } from '@/store';
import { CameraTab } from './tabs/CameraTab';
import { LayoutTab } from './tabs/LayoutTab';
import { MediaTab } from './tabs/MediaTab';
import { ReportTab } from './tabs/ReportTab';
import { SceneTab } from './tabs/SceneTab';
import { showSidebarTab, useSidebarTab } from './sidebarTab';

const TABS = [
  { id: 'layout', label: 'Layout', icon: Grid3X3, content: LayoutTab },
  { id: 'media', label: 'Media', icon: ImageIcon, content: MediaTab },
  { id: 'camera', label: 'Camera', icon: Camera, content: CameraTab },
  { id: 'scene', label: 'Scene', icon: Users, content: SceneTab },
  { id: 'report', label: 'Report', icon: FileText, content: ReportTab },
] as const;

export function Sidebar({ onCollapse }: { onCollapse: () => void }) {
  const filePath = useApp((s) => s.filePath);
  const dirty = useApp((s) => s.dirty);
  const isMac = window.api.platform === 'darwin';
  const tab = useSidebarTab((s) => s.tab);
  const setTab = showSidebarTab;
  // Picking an object in the viewport brings up its controls.
  const selectedKind = useApp((s) => s.selection?.kind);
  const selectedId = useApp((s) => s.selection?.id);
  useEffect(() => {
    if (selectedKind === 'object') setTab('scene');
  }, [selectedKind, selectedId, setTab]);

  return (
    <aside className="flex h-full w-[23.5rem] shrink-0 flex-col overflow-hidden border-r border-zinc-800 bg-zinc-950 text-zinc-100">
      {/* On macOS the traffic lights sit over this strip, which also drags the window. */}
      <header className={cn('drag shrink-0 border-b border-zinc-800 px-5 pb-4', isMac ? 'pt-10' : 'pt-5')}>
        <div className="flex items-center gap-3">
          <img src={logoUrl} alt="O2D" className="size-10 shrink-0 rounded-lg" draggable={false} />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight">LED Builder</h1>
            <p className="truncate font-mono text-[10px] uppercase tracking-wider text-zinc-500" title={filePath ?? undefined}>
              {projectName(filePath)}
              {dirty && <span className="text-amber-400"> • edited</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={onCollapse}
            title="Hide side panel (Cmd/Ctrl+B)"
            aria-label="Hide side panel"
            className="no-drag shrink-0 rounded-md p-2 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
          >
            <PanelLeftClose className="size-4" />
          </button>
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-0">
        <TabsList className="h-auto w-full items-stretch group-data-[orientation=horizontal]/tabs:h-auto shrink-0 rounded-none border-b border-zinc-800 bg-zinc-900/50 p-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="h-auto flex-1 flex-col gap-1.5 rounded-none border-0 border-b-2 border-transparent py-3.5 text-[11px] text-zinc-500 data-[state=active]:border-blue-400 data-[state=active]:bg-zinc-800 data-[state=active]:text-blue-400 dark:data-[state=active]:border-blue-400 dark:data-[state=active]:bg-zinc-800"
            >
              <Icon className="size-5" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="thin-scroll min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden p-5">
          {TABS.map(({ id, content: Content }) => (
            <TabsContent key={id} value={id}>
              <Content />
            </TabsContent>
          ))}
        </div>
      </Tabs>
    </aside>
  );
}
