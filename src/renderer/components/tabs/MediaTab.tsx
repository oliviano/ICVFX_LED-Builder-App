import { FileDown, FileWarning, Grid2X2, ImageIcon, Maximize, Trash2, Upload } from 'lucide-react';
import { assetUrl, type ScreenMedia } from '@shared/types';
import { exportPattern, pickMedia, pickPatternLogo } from '@/actions';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { patternSize, patternTooLarge } from '@/lib/testPattern';
import { fileName, useActiveScreen, useApp } from '@/store';
import { SectionTitle, Segmented } from '../fields';

type Source = 'file' | 'pattern';

export function MediaTab() {
  const screen = useActiveScreen();
  const screens = useApp((s) => s.screens);
  const updateScreen = useApp((s) => s.updateScreen);
  const missing = useApp((s) => s.missing);
  const media = screen.media;
  const setMedia = (m: ScreenMedia) => updateScreen(screen.id, { media: m });
  const source: Source = media.kind === 'pattern' ? 'pattern' : 'file';
  const isMissing = media.kind === 'file' && missing.includes(media.path);
  const size = patternSize(screen);
  const logoMissing = media.kind === 'pattern' && !!media.logoPath && missing.includes(media.logoPath);

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle icon={ImageIcon}>Content</SectionTitle>
        <p className="mb-3 truncate text-[11px] text-zinc-500">
          For <span className="font-medium text-zinc-300">{screen.name}</span>
          {screens.length > 1 && ' (pick another screen in Layout, or click it in the viewport)'}
        </p>
        <Segmented<Source>
          value={source}
          onChange={(v) => {
            if (v === source) return;
            setMedia(v === 'pattern' ? { kind: 'pattern', labels: true, info: true, logo: true } : { kind: 'none' });
          }}
          options={[
            { value: 'file', label: 'Image / Video' },
            { value: 'pattern', label: 'Test Pattern' },
          ]}
        />
      </section>

      {source === 'file' && (
        <section>
          {media.kind !== 'file' ? (
            <button
              type="button"
              onClick={() => void pickMedia()}
              className="flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-zinc-800 p-8 text-zinc-500 transition-all hover:border-blue-500 hover:bg-zinc-900/50"
            >
              <Upload className="mb-2 size-8 opacity-50" />
              <span className="text-xs font-medium">Choose File…</span>
              <span className="text-[10px] opacity-70">or drop an image / video on the window</span>
            </button>
          ) : (
            <div className="space-y-2">
              <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900">
                {isMissing ? (
                  <div className="flex flex-col items-center gap-2 p-4 text-center text-xs text-amber-300">
                    <FileWarning className="size-6" />
                    File not found
                  </div>
                ) : media.type === 'video' ? (
                  <video src={assetUrl(media.path)} muted className="max-h-full max-w-full" />
                ) : (
                  <img src={assetUrl(media.path)} alt="" className="max-h-full max-w-full object-contain" />
                )}
                <button
                  type="button"
                  onClick={() => setMedia({ kind: 'none' })}
                  title="Remove media"
                  aria-label="Remove media"
                  className="absolute right-2 top-2 rounded bg-black/50 p-1.5 text-white backdrop-blur transition-colors hover:bg-red-900/80"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <p className="truncate text-center font-mono text-[10px] text-zinc-500" title={media.path}>
                {fileName(media.path)}
              </p>
              <Button variant="outline" size="sm" className="w-full text-xs" onClick={() => void pickMedia()}>
                {isMissing ? 'Relink…' : 'Replace…'}
              </Button>
            </div>
          )}
        </section>
      )}

      {media.kind === 'file' && !isMissing && (
        <section>
          <SectionTitle icon={Maximize}>Mapping</SectionTitle>
          <Segmented
            value={screen.textureFit}
            onChange={(v) => updateScreen(screen.id, { textureFit: v })}
            options={[
              { value: 'stretch', label: 'Stretch' },
              { value: 'fit-best', label: 'Fit-Best (Cover)' },
            ]}
          />
          <p className="mt-2 text-[10px] text-zinc-500">
            {screen.textureFit === 'stretch'
              ? 'Stretches media to fill the entire LED surface.'
              : 'Crops media to fill the screen while keeping its aspect ratio.'}
          </p>
        </section>
      )}

      {media.kind === 'pattern' && (
        <section className="space-y-4">
          <SectionTitle icon={Grid2X2}>Test Pattern</SectionTitle>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            One colour cell per LED tile, with circles, diagonals and a border to check mapping, stretch and cropping.
          </p>

          <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/50">
            <div className="flex items-center justify-between p-3">
              <label htmlFor="pattern-labels" className="text-xs text-zinc-200">
                Tile numbers <span className="text-zinc-500">(column.row)</span>
              </label>
              <Switch
                id="pattern-labels"
                checked={media.labels}
                onCheckedChange={(labels) => setMedia({ ...media, labels })}
              />
            </div>
            <div className="flex items-center justify-between p-3">
              <label htmlFor="pattern-info" className="text-xs text-zinc-200">
                Info box <span className="text-zinc-500">(name and size)</span>
              </label>
              <Switch id="pattern-info" checked={media.info} onCheckedChange={(info) => setMedia({ ...media, info })} />
            </div>
            <div className="space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <label htmlFor="pattern-logo" className="text-xs text-zinc-200">
                  Logo
                </label>
                <Switch id="pattern-logo" checked={media.logo} onCheckedChange={(logo) => setMedia({ ...media, logo })} />
              </div>
              {media.logo && (
                <>
                  <p
                    className={`truncate font-mono text-[10px] ${logoMissing ? 'text-amber-300' : 'text-zinc-500'}`}
                    title={media.logoPath}
                  >
                    {media.logoPath
                      ? `${fileName(media.logoPath)}${logoMissing ? ' (file not found)' : ''}`
                      : 'Built-in O2D logo'}
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1 text-xs" onClick={() => void pickPatternLogo()}>
                      <Upload /> {media.logoPath ? 'Replace Logo…' : 'Custom Logo…'}
                    </Button>
                    {media.logoPath && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        onClick={() => setMedia({ kind: 'pattern', labels: media.labels, info: media.info, logo: true })}
                      >
                        Use Built-in
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <dl className="space-y-2 rounded border border-zinc-800/50 bg-zinc-900/30 p-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-zinc-500">Pattern size</dt>
              <dd className="font-mono text-zinc-300">
                {size.width} x {size.height} px
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Cell size</dt>
              <dd className="font-mono text-zinc-300">
                {screen.tileResolutionX} x {screen.tileResolutionY} px
              </dd>
            </div>
          </dl>

          <Button
            className="w-full"
            disabled={patternTooLarge(size.width, size.height)}
            onClick={() => void exportPattern()}
          >
            <FileDown /> Export PNG…
          </Button>
          <p className="text-center text-[10px] text-zinc-500">
            {patternTooLarge(size.width, size.height)
              ? 'This screen is too large to export as one image.'
              : "Saved at the screen's native resolution, pixel for pixel."}
          </p>

          {screens.length > 1 && (
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={() => screens.forEach((s) => updateScreen(s.id, { media: { ...media } }))}
            >
              Show Test Pattern on All Screens
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
