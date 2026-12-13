import { Copy, Monitor, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useApp } from '@/store';
import { SectionTitle } from './fields';

/** The project's screens. The highlighted one is what the Layout and Media panels edit. */
export function ScreenList() {
  const screens = useApp((s) => s.screens);
  const activeId = useApp((s) => s.activeScreenId);
  const setActiveScreen = useApp((s) => s.setActiveScreen);
  const addScreen = useApp((s) => s.addScreen);
  const removeScreen = useApp((s) => s.removeScreen);
  const updateScreen = useApp((s) => s.updateScreen);

  return (
    <section>
      <SectionTitle
        icon={Monitor}
        aside={
          <Button variant="secondary" size="xs" onClick={() => addScreen()}>
            <Plus /> Add Screen
          </Button>
        }
      >
        Screens
      </SectionTitle>
      <ul className="space-y-1.5">
        {screens.map((screen) => {
          const isActive = screen.id === activeId;
          return (
            <li
              key={screen.id}
              className={cn(
                'group flex items-center gap-1 rounded border pr-1 transition-colors',
                isActive ? 'border-blue-500/70 bg-blue-500/10' : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700',
              )}
            >
              {isActive ? (
                <input
                  aria-label="Screen name"
                  value={screen.name}
                  onChange={(e) => updateScreen(screen.id, { name: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-xs font-medium text-blue-100 outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveScreen(screen.id)}
                  className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-xs font-medium text-zinc-300"
                >
                  {screen.name}
                </button>
              )}
              <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                {screen.columns}x{screen.rows}
              </span>
              <button
                type="button"
                title="Duplicate screen"
                aria-label={`Duplicate ${screen.name}`}
                onClick={() => addScreen(screen.id)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <Copy className="size-3.5" />
              </button>
              <button
                type="button"
                title={screens.length > 1 ? 'Delete screen' : 'A project needs at least one screen'}
                aria-label={`Delete ${screen.name}`}
                disabled={screens.length <= 1}
                onClick={() => removeScreen(screen.id)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-400 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-zinc-500"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
