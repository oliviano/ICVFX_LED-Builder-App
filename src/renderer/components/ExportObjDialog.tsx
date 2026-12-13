import { useState } from 'react';
import { create } from 'zustand';
import { Box } from 'lucide-react';
import { exportObj } from '@/actions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useApp } from '@/store';

const useExportObjDialog = create<{ open: boolean }>(() => ({ open: false }));
export const openExportObjDialog = () => useExportObjDialog.setState({ open: true });

function Choice({ selected, onSelect, label, hint }: { selected: boolean; onSelect: () => void; label: string; hint: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition-colors',
        selected ? 'border-blue-500/70 bg-blue-500/10' : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-600',
      )}
    >
      <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', selected ? 'border-blue-400' : 'border-zinc-600')}>
        {selected && <span className="size-2 rounded-full bg-blue-400" />}
      </span>
      <span>
        <span className="block text-xs font-medium text-zinc-100">{label}</span>
        <span className="block text-[10px] leading-snug text-zinc-400">{hint}</span>
      </span>
    </button>
  );
}

/** Asks how the screens should be written before exporting them as OBJ. */
export function ExportObjDialog() {
  const open = useExportObjDialog((s) => s.open);
  const count = useApp((s) => s.screens.length);
  const [mode, setMode] = useState<'single' | 'separate'>('single');
  const [atOrigin, setAtOrigin] = useState(false);
  const [busy, setBusy] = useState(false);
  const several = count > 1;
  // Moving screens to the origin only makes sense when each one is on its own.
  const canCentre = !several || mode === 'separate';

  const close = () => !busy && useExportObjDialog.setState({ open: false });
  const run = async () => {
    setBusy(true);
    try {
      const done = await exportObj({ mode: several ? mode : 'single', atOrigin: canCentre && atOrigin });
      if (done) useExportObjDialog.setState({ open: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Export OBJ</DialogTitle>
          <DialogDescription>
            {several ? `${count} screens, in metres with Y up, one quad per LED panel.` : 'One screen, in metres with Y up, one quad per LED panel.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {several && (
            <div role="radiogroup" aria-label="Files" className="space-y-2">
              <Choice
                selected={mode === 'single'}
                onSelect={() => setMode('single')}
                label="One file with all screens"
                hint="Each screen is a named object inside the file, placed as in the scene."
              />
              <Choice
                selected={mode === 'separate'}
                onSelect={() => setMode('separate')}
                label="A separate file for each screen"
                hint="You choose a folder; each file is named after its screen."
              />
            </div>
          )}

          <label className={cn('flex items-start gap-2.5 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3', canCentre ? 'cursor-pointer' : 'opacity-50')}>
            <input
              type="checkbox"
              disabled={!canCentre}
              checked={canCentre && atOrigin}
              onChange={(e) => setAtOrigin(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-blue-500"
            />
            <span>
              <span className="block text-xs font-medium text-zinc-100">{several ? 'Centre each screen at 0, 0, 0' : 'Centre the screen at 0, 0, 0'}</span>
              <span className="block text-[10px] leading-snug text-zinc-400">
                {canCentre
                  ? 'Ignores position and rotation: the screen\u2019s origin point sits at 0, 0, 0 and it faces +Z. Off keeps it where it stands in the scene.'
                  : 'Available when each screen is saved to its own file.'}
              </span>
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void run()} disabled={busy}>
            <Box /> {busy ? 'Exporting…' : 'Export…'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
