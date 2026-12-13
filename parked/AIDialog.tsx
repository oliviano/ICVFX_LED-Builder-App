import { useEffect, useState } from 'react';
import { Loader2, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApp } from '@/store';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSettings: () => void;
}

export function AIDialog({ open, onOpenChange, onOpenSettings }: Props) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void window.api.settings.hasApiKey().then(setHasKey);
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await window.api.ai.generate(prompt);
      const { config, update } = useApp.getState();
      const sameTile = result.tileWidth === config.tileWidth && result.tileHeight === config.tileHeight;
      update({
        columns: result.columns,
        rows: result.rows,
        tileWidth: result.tileWidth,
        tileHeight: result.tileHeight,
        tilePreset: sameTile ? config.tilePreset : 'custom',
        curveMode: 'uniform',
        curveAngle: result.curveAngle,
      });
      onOpenChange(false);
    } catch (err) {
      // Electron prefixes IPC errors with "Error invoking remote method ...: Error: "
      const text = err instanceof Error ? err.message : String(err);
      setError(text.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="size-5 text-purple-400" />
            AI Configuration Assistant
          </DialogTitle>
          <DialogDescription>
            Describe the wall you need and Gemini will suggest columns, rows, tile size and curvature.
          </DialogDescription>
        </DialogHeader>

        {hasKey === false ? (
          <div className="space-y-3 text-sm text-zinc-300">
            <p>The assistant needs a Gemini API key. It is stored encrypted on this computer.</p>
            <Button
              onClick={() => {
                onOpenChange(false);
                onOpenSettings();
              }}
            >
              Open Settings
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <textarea
              autoFocus
              aria-label="Describe your requirements"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. A large curved screen for a talk show background, about 12 metres wide and 4 metres high."
              className="h-32 w-full resize-none rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-sm text-white outline-none focus:border-purple-500"
            />
            {error && <p className="rounded border border-red-800 bg-red-900/30 p-3 text-xs text-red-200">{error}</p>}
            <DialogFooter>
              <Button type="submit" disabled={loading || !prompt.trim()} className="bg-purple-600 hover:bg-purple-500">
                {loading ? <Loader2 className="animate-spin" /> : <Wand2 />}
                Generate Config
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
