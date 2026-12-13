import { useEffect, useState } from 'react';
import { Camera, FileText, LayoutGrid } from 'lucide-react';
import { createReport } from '@/actions';
import { Button } from '@/components/ui/button';
import { useApp } from '@/store';
import { SectionTitle } from '../fields';
import { showSidebarTab } from '../sidebarTab';

function Option({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 p-3 hover:bg-zinc-800/40">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-blue-500" />
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium text-zinc-100">{label}</span>
        {hint && <span className="block text-[10px] leading-snug text-zinc-400">{hint}</span>}
      </span>
    </label>
  );
}

const group = 'divide-y divide-zinc-800 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/50';

/** Chooses which views go into the report, then writes the PDF and its Markdown side file. */
export function ReportTab() {
  const bookmarks = useApp((s) => s.bookmarks);
  const screens = useApp((s) => s.screens);
  const [home, setHome] = useState(true);
  const [top, setTop] = useState(true);
  const [current, setCurrent] = useState(false);
  // Bookmarks are included unless unticked, so new ones are picked up automatically.
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSkipped((ids) => ids.filter((id) => bookmarks.some((b) => b.id === id)));
  }, [bookmarks]);

  const picked = bookmarks.filter((b) => !skipped.includes(b.id));
  const panels = screens.reduce((n, s) => n + s.columns * s.rows, 0);
  const viewCount = Number(home) + Number(top) + Number(current) + picked.length;

  const run = async () => {
    setBusy(true);
    try {
      await createReport({ home, top, current, bookmarkIds: picked.map((b) => b.id) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle icon={FileText}>Report</SectionTitle>
        <p className="text-[11px] leading-relaxed text-zinc-400">
          A PDF with the views you choose and the panel count, size, curve and position of every LED screen. A
          Markdown file with the same data is saved beside it, for pasting into other documents.
        </p>
      </section>

      <section>
        <SectionTitle icon={LayoutGrid}>Overview</SectionTitle>
        <div className={group}>
          <Option checked={home} onChange={setHome} label="3/4 view" hint="From above and to one side, framing every screen and object." />
          <Option checked={top} onChange={setTop} label="Top view" hint="Plan view with screens, cameras and a scale bar." />
        </div>
      </section>

      <section>
        <SectionTitle icon={Camera}>Camera Views</SectionTitle>
        <div className={group}>
          <Option checked={current} onChange={setCurrent} label="Current camera" hint="The camera as it is set in the Camera tab now." />
          {bookmarks.map((b) => (
            <Option
              key={b.id}
              checked={!skipped.includes(b.id)}
              onChange={(v) => setSkipped((ids) => (v ? ids.filter((id) => id !== b.id) : [...ids, b.id]))}
              label={b.name}
              hint={`${b.camera.focalLength}mm at X ${b.camera.posX}, Y ${b.camera.posY}, Z ${b.camera.posZ}`}
            />
          ))}
        </div>
        {bookmarks.length === 0 && (
          <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">
            Save camera bookmarks in the{' '}
            <button type="button" className="underline hover:text-zinc-200" onClick={() => showSidebarTab('camera')}>
              Camera tab
            </button>{' '}
            to include more views.
          </p>
        )}
      </section>

      <section className="space-y-2 border-t border-zinc-800 pt-5">
        <dl className="space-y-2 rounded border border-zinc-800/50 bg-zinc-900/30 p-3 text-xs">
          <div className="flex justify-between">
            <dt className="text-zinc-500">Screens</dt>
            <dd className="font-mono text-zinc-300">
              {screens.length} ({panels} panels)
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-500">Views</dt>
            <dd className="font-mono text-zinc-300">{viewCount}</dd>
          </div>
        </dl>
        <Button className="w-full" onClick={() => void run()} disabled={busy}>
          <FileText /> {busy ? 'Creating…' : 'Create Report…'}
        </Button>
        <p className="text-center text-[10px] text-zinc-500">Views are rendered at the viewport's current size.</p>
      </section>
    </div>
  );
}
