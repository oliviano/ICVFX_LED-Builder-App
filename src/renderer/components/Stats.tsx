import { useState } from 'react';
import { ChevronDown, Minus } from 'lucide-react';
import type { ScreenGeometry } from '@shared/types';
import { useActiveScreen, useApp } from '@/store';

/** Totals derived from the tile spec and array size. */
export function wallStats(c: Pick<ScreenGeometry, 'columns' | 'rows' | 'tileWidth' | 'tileHeight' | 'tileResolutionX' | 'tileResolutionY'>) {
  const resX = c.columns * c.tileResolutionX;
  const resY = c.rows * c.tileResolutionY;
  return {
    widthM: (c.columns * c.tileWidth) / 1000,
    heightM: (c.rows * c.tileHeight) / 1000,
    resX,
    resY,
    megapixels: (resX * resY) / 1_000_000,
    pixelPitch: c.tileWidth / c.tileResolutionX,
    tiles: c.columns * c.rows,
  };
}

export function Stats() {
  const screen = useActiveScreen();
  const screens = useApp((s) => s.screens);
  const stats = wallStats(screen);
  // Remembered between launches, like the viewport help toggle.
  const [minimized, setMinimized] = useState(() => localStorage.getItem('statsMinimized') === '1');
  const toggle = () =>
    setMinimized((m) => {
      localStorage.setItem('statsMinimized', m ? '0' : '1');
      return !m;
    });
  const rows: [string, string][] = [
    ['Resolution', `${stats.resX} x ${stats.resY}`],
    ['Dimensions', `${stats.widthM.toFixed(2)}m x ${stats.heightM.toFixed(2)}m`],
    ['Pixel Pitch', `${stats.pixelPitch.toFixed(2)}mm`],
    ['Total Pixels', `${stats.megapixels.toFixed(2)} MP`],
    ['Tiles', `${stats.tiles} units`],
  ];
  const all = screens.map(wallStats);
  const totals: [string, string][] = [
    ['Screens', String(screens.length)],
    ['Total Pixels', `${all.reduce((n, s) => n + s.megapixels, 0).toFixed(2)} MP`],
    ['Tiles', `${all.reduce((n, s) => n + s.tiles, 0)} units`],
  ];

  const list = (items: [string, string][]) => (
    <dl className="divide-y divide-zinc-800 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="flex justify-between py-2 first:pt-0 last:pb-0">
          <dt className="text-zinc-500">{label}</dt>
          <dd className="font-mono text-white">{value}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <div
      className={`pointer-events-none absolute right-4 top-4 rounded-lg border border-zinc-700 bg-zinc-900/90 text-zinc-200 shadow-xl backdrop-blur-md ${minimized ? 'max-w-64 py-2 pl-3 pr-2' : 'w-64 p-4'}`}
    >
      <div className={`flex items-center gap-2 ${minimized ? '' : 'mb-3'}`}>
        <h3 className="min-w-0 flex-1 truncate text-xs font-bold uppercase tracking-wider text-zinc-400">{screen.name}</h3>
        {minimized && (
          <span className="whitespace-nowrap font-mono text-xs text-white">
            {stats.resX} x {stats.resY}
          </span>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!minimized}
          aria-label={minimized ? 'Show wall stats' : 'Minimise wall stats'}
          title={minimized ? 'Show wall stats' : 'Minimise wall stats'}
          className="pointer-events-auto -my-1 -mr-1 flex size-6 shrink-0 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          {minimized ? <ChevronDown className="size-4" /> : <Minus className="size-4" />}
        </button>
      </div>
      {!minimized && list(rows)}
      {!minimized && screens.length > 1 && (
        <>
          <h3 className="mb-3 mt-4 border-t border-zinc-700 pt-3 text-xs font-bold uppercase tracking-wider text-zinc-400">
            All Screens
          </h3>
          {list(totals)}
        </>
      )}
    </div>
  );
}
