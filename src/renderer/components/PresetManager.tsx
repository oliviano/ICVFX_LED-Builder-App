import { useState } from 'react';
import { Bookmark, Calendar, ChevronDown, Download, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { ScreenPreset } from '@shared/types';
import { notify } from '@/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FACTORY_PRESETS } from '@/data/defaults';
import { cn } from '@/lib/utils';
import { activeScreen, pickGeometry, sanitizePresets, useApp } from '@/store';

const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

/** Puts `incoming` first and keeps any existing presets whose ids are not replaced. */
const mergePresets = (incoming: ScreenPreset[], existing: ScreenPreset[]) => [
  ...incoming,
  ...existing.filter((e) => !incoming.some((i) => i.id === e.id)),
];

export function PresetManager() {
  const presets = useApp((s) => s.presets);
  const setPresets = useApp((s) => s.setPresets);
  const updateScreen = useApp((s) => s.updateScreen);
  const activeId = useApp((s) => s.activeScreenId);
  const [isOpen, setIsOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const savePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const preset: ScreenPreset = {
      id: `preset-${Date.now()}`,
      name: name.trim(),
      createdAt: new Date().toISOString(),
      geometry: pickGeometry(activeScreen(useApp.getState())),
    };
    setPresets([preset, ...presets]);
    setName('');
    setNaming(false);
  };

  const exportPresets = async () => {
    const saved = await window.api.exportText(
      `led-builder-screen-presets-${new Date().toISOString().split('T')[0]}.json`,
      JSON.stringify(presets, null, 2),
      'json',
    );
    if (saved) notify('Presets exported');
  };

  const importPresets = async () => {
    try {
      const text = await window.api.importJson();
      if (text === null) return;
      const data: unknown = JSON.parse(text);
      if (!Array.isArray(data)) throw new Error('The file must contain a list of presets.');
      const imported = sanitizePresets(data);
      if (imported.length === 0) throw new Error('No valid presets found in the file.');
      setPresets(mergePresets(imported, presets));
      notify(`Imported ${imported.length} preset${imported.length === 1 ? '' : 's'}`);
    } catch (err) {
      notify(`Import failed. ${err instanceof Error ? err.message : 'Could not read the file.'}`, true);
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between bg-zinc-900/60 px-4 py-3 text-zinc-200 transition-colors hover:bg-zinc-900"
      >
        <span className="flex items-center gap-2">
          <Bookmark className={cn('size-4 text-blue-400', isOpen && 'fill-blue-400/20')} />
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Screen Presets</span>
          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{presets.length}</span>
        </span>
        <ChevronDown className={cn('size-4 text-zinc-500 transition-transform', isOpen && 'rotate-180')} />
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-zinc-800/80 bg-zinc-950/40 p-3">
          {!naming ? (
            <button
              type="button"
              onClick={() => setNaming(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-zinc-700 py-2 text-xs text-zinc-400 transition-all hover:border-blue-500 hover:text-blue-400"
            >
              <Plus className="size-3.5" />
              Save This Screen's Geometry
            </button>
          ) : (
            <form onSubmit={savePreset} className="space-y-2 rounded border border-zinc-800 bg-zinc-900/40 p-2">
              <Input
                autoFocus
                required
                aria-label="Preset name"
                placeholder="Preset name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-8 text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="xs" onClick={() => { setNaming(false); setName(''); }}>
                  Cancel
                </Button>
                <Button type="submit" size="xs">
                  Save Preset
                </Button>
              </div>
            </form>
          )}

          <div className="thin-scroll max-h-56 space-y-2 overflow-y-auto">
            {presets.length === 0 ? (
              <p className="rounded border border-dashed border-zinc-800 py-6 text-center text-xs text-zinc-500">
                No presets yet. A preset stores a screen's tile spec, size and curve.
              </p>
            ) : (
              presets.map((preset) => {
                const c = preset.geometry;
                const curve = c.curveMode === 'uniform' ? `Uniform ${c.curveAngle}°` : 'Per-joint';
                const confirming = pendingDelete === preset.id;
                return (
                  <div
                    key={preset.id}
                    className="group flex items-center justify-between rounded border border-zinc-800 bg-zinc-900/50 transition-all hover:border-zinc-700 hover:bg-zinc-900"
                  >
                    <button
                      type="button"
                      onClick={() => updateScreen(activeId, pickGeometry(c))}
                      title="Apply to the selected screen"
                      className="min-w-0 flex-1 p-2.5 text-left"
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-zinc-200 group-hover:text-blue-300">
                          {preset.name}
                        </span>
                        {preset.id.startsWith('seed-') && (
                          <span className="shrink-0 rounded bg-zinc-800 px-1 text-[8px] font-bold uppercase tracking-wide text-zinc-500">
                            Template
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10px] leading-tight text-zinc-500">
                        {c.columns}x{c.rows} tiles • {c.tileWidth}x{c.tileHeight}mm • {curve}
                      </span>
                      <span className="mt-1 flex items-center gap-1 font-mono text-[9px] text-zinc-600">
                        <Calendar className="size-2.5" />
                        {formatDate(preset.createdAt)}
                      </span>
                    </button>
                    {confirming ? (
                      <Button
                        variant="destructive"
                        size="xs"
                        className="mr-2"
                        onClick={() => {
                          setPresets(presets.filter((p) => p.id !== preset.id));
                          setPendingDelete(null);
                        }}
                        onBlur={() => setPendingDelete(null)}
                        autoFocus
                      >
                        Delete?
                      </Button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDelete(preset.id)}
                        title="Delete preset"
                        aria-label={`Delete preset ${preset.name}`}
                        className="mr-2 shrink-0 rounded p-1 text-zinc-600 opacity-0 transition-all hover:bg-zinc-800 hover:text-red-400 focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-zinc-800/60 pt-2 font-mono text-[10px] text-zinc-500">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => void exportPresets()} className="flex items-center gap-1 hover:text-zinc-300">
                <Download className="size-3" /> Export
              </button>
              <button type="button" onClick={() => void importPresets()} className="flex items-center gap-1 hover:text-zinc-300">
                <Upload className="size-3" /> Import
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPresets(mergePresets(FACTORY_PRESETS, presets))}
              title="Restore the built-in templates (your presets are kept)"
              className="flex items-center gap-1 hover:text-zinc-300"
            >
              <RefreshCw className="size-2.5" /> Restore Templates
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
