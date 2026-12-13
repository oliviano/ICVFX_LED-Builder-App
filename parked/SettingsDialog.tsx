import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKey('');
    setError(null);
    void window.api.settings.hasApiKey().then(setHasKey);
  }, [open]);

  const save = async (value: string) => {
    try {
      await window.api.settings.setApiKey(value);
      onOpenChange(false);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      setError(text.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            The AI assistant uses your own Gemini API key. It is encrypted with your operating system's keychain and
            only sent to Google when you use the assistant.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save(key);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="gemini-key">Gemini API key</Label>
            <Input
              id="gemini-key"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={hasKey ? 'A key is saved. Enter a new one to replace it.' : 'Paste your key'}
            />
          </div>
          {error && <p className="text-xs text-red-300">{error}</p>}
          <DialogFooter>
            {hasKey && (
              <Button type="button" variant="outline" onClick={() => void save('')}>
                Remove Key
              </Button>
            )}
            <Button type="submit" disabled={!key.trim()}>
              Save Key
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
