import { assetUrl, type Screen, type ScreenMedia } from '@shared/types';
// Inlined as a data URL: an image loaded from file:// would taint the canvas and block export.
import logoUrl from '@/assets/logo-mark.png?inline';

/**
 * Screen test pattern: one colour cell per LED tile, so tile seams, tile count,
 * orientation and stretch are all visible at a glance.
 *
 *  - cells: hue sweeps red (top-left) to violet (bottom-right), with a wide red corner and a
 *    narrow green band; neighbours alternate
 *    in brightness so every tile edge is visible
 *  - white grid on the tile seams, heavier centre cross
 *  - circles the full height of the screen (they only look round if the mapping is undistorted)
 *  - corner-to-corner diagonals and a 1-pixel-safe outer border (checks nothing is cropped)
 *  - centre mark + screen name, pixel size and physical size
 */

export interface PatternSpec {
  columns: number;
  rows: number;
  /** Pixel size of one tile in the output image. */
  cellW: number;
  cellH: number;
  labels: boolean;
  /** Name / size plate under the centre ring. */
  info: boolean;
  title: string;
  subtitle: string;
}

/** Browsers refuse canvases beyond roughly this size. */
const MAX_SIDE = 16384;
const MAX_AREA = 16384 * 16384;

export const patternSize = (s: Pick<Screen, 'columns' | 'rows' | 'tileResolutionX' | 'tileResolutionY'>) => ({
  width: s.columns * s.tileResolutionX,
  height: s.rows * s.tileResolutionY,
});

export const patternTooLarge = (width: number, height: number) =>
  width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_AREA;

export function patternSpec(screen: Screen, maxSide?: number): PatternSpec {
  const full = patternSize(screen);
  // For the viewport preview the tile size is reduced (never below 8px) to keep the texture small.
  const scale = maxSide ? Math.min(1, maxSide / Math.max(full.width, full.height)) : 1;
  const widthM = (screen.columns * screen.tileWidth) / 1000;
  const heightM = (screen.rows * screen.tileHeight) / 1000;
  const trim = (n: number) => String(Math.round(n * 100) / 100);
  return {
    columns: screen.columns,
    rows: screen.rows,
    cellW: Math.max(8, Math.round(screen.tileResolutionX * scale)),
    cellH: Math.max(8, Math.round(screen.tileResolutionY * scale)),
    labels: screen.media.kind === 'pattern' ? screen.media.labels : true,
    info: screen.media.kind === 'pattern' ? screen.media.info : true,
    title: screen.name,
    subtitle: `${full.width} x ${full.height} px   ${trim(widthM)} x ${trim(heightM)} m   ${screen.columns} x ${screen.rows} tiles`,
  };
}

function hsv(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return `rgb(${f(5)},${f(3)},${f(1)})`;
}

/**
 * Hue along the top-left to bottom-right sweep (t = 0..1). A straight ramp gives red only the
 * very corner and green a wide diagonal, so the ramp is held back in the reds and hurried
 * through the greens.
 */
const HUE_STOPS: [number, number][] = [
  [0, 0],
  [0.16, 10],
  [0.3, 42],
  [0.4, 66],
  [0.46, 92],
  [0.54, 150],
  [0.64, 186],
  [0.8, 236],
  [1, 295],
];

export function patternHue(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < HUE_STOPS.length; i++) {
    const [t1, h1] = HUE_STOPS[i];
    if (x <= t1) {
      const [t0, h0] = HUE_STOPS[i - 1];
      return h0 + ((x - t0) / (t1 - t0)) * (h1 - h0);
    }
  }
  return 295;
}

let logoPromise: Promise<HTMLCanvasElement | null> | null = null;

/** The O2D mark is supplied as black artwork on transparency; the pattern needs it in white. */
export const loadPatternLogo = () =>
  (logoPromise ??= new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(null);
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = pixels.data;
      for (let i = 0; i < d.length; i += 4) {
        // black -> white, dark grey -> light grey; alpha untouched
        const v = Math.max(0, 255 - d[i] * 1.35);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      ctx.putImageData(pixels, 0, 0);
      resolve(canvas);
    };
    img.src = logoUrl;
  }));

const customLogos = new Map<string, Promise<HTMLImageElement | null>>();

/** A user-supplied logo, drawn as it is. Resolves to null if the file cannot be read. */
const loadCustomLogo = (path: string) => {
  let pending = customLogos.get(path);
  if (!pending) {
    pending = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // keeps the pattern canvas exportable
      img.onload = () => resolve(img);
      img.onerror = () => {
        customLogos.delete(path); // allow a retry once the file is relinked
        resolve(null);
      };
      img.src = assetUrl(path);
    });
    customLogos.set(path, pending);
  }
  return pending;
};

/** The logo a pattern should carry: none, the user's own, or the built-in mark. */
export async function loadLogoFor(media: ScreenMedia): Promise<CanvasImageSource | null> {
  if (media.kind !== 'pattern' || !media.logo) return null;
  if (media.logoPath) return (await loadCustomLogo(media.logoPath)) ?? null;
  return loadPatternLogo();
}

export function drawTestPattern(canvas: HTMLCanvasElement | OffscreenCanvas, spec: PatternSpec, logo: CanvasImageSource | null) {
  const { columns: C, rows: R, cellW, cellH } = spec;
  const W = C * cellW;
  const H = R * cellH;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const unit = Math.min(W, H); // sizes of the centre graphics scale with the short side
  const hair = Math.max(1, Math.round(H / 900));

  // 1. Tile cells
  const rowGain = [1, 0.9, 0.96];
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const u = C > 1 ? c / (C - 1) : 0.5;
      const v = R > 1 ? r / (R - 1) : 0.5;
      const value = (c % 2 === 0 ? 0.74 : 1) * rowGain[(r + (c % 2)) % 3];
      ctx.fillStyle = hsv(patternHue((u + v) / 2), 1, value);
      ctx.fillRect(c * cellW, r * cellH, cellW, cellH);
    }
  }

  // 2. Tile labels (column.row, counted from the top-left as you face the screen)
  if (spec.labels) {
    const size = Math.max(7, Math.round(Math.min(cellW, cellH) * 0.13));
    if (size <= Math.min(cellW, cellH) / 3) {
      ctx.font = `600 ${size}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      const pad = Math.max(2, Math.round(size * 0.45));
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          const text = `${c + 1}.${r + 1}`;
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillText(text, c * cellW + pad + 1, r * cellH + pad + 1);
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.fillText(text, c * cellW + pad, r * cellH + pad);
        }
      }
    }
  }

  // 3. Seams
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let c = 1; c < C; c++) ctx.fillRect(c * cellW - hair / 2, 0, hair, H);
  for (let r = 1; r < R; r++) ctx.fillRect(0, r * cellH - hair / 2, W, hair);

  // 4. Centre cross
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(W / 2 - hair / 2, 0, hair, H);
  ctx.fillStyle = 'rgba(0,255,200,0.85)';
  ctx.fillRect(0, H / 2 - hair / 2, W, hair);

  // 5. Full-height circles, evenly spaced with one on the centre line
  ctx.lineWidth = hair;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  let n = Math.max(4, Math.round(W / H / 0.85));
  if (n % 2) n++;
  const radius = H * 0.486;
  for (let k = 0; k <= n; k++) {
    ctx.beginPath();
    ctx.arc((k * W) / n, H / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 6. Diagonals
  ctx.lineWidth = hair;
  ctx.strokeStyle = '#ff6a00';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, H);
  ctx.stroke();
  ctx.strokeStyle = '#00ffff';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(W, 0);
  ctx.stroke();

  // 7. Centre: spectrum ring (violet at the top to red at the bottom, mirrored) and mark
  const cx = W / 2;
  const cy = H / 2;
  const ringR = unit * 0.31;
  ctx.lineWidth = Math.max(2, unit * 0.007);
  const steps = 180;
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1.2) / steps) * Math.PI * 2 - Math.PI / 2;
    const fromTop = Math.abs(((i + 0.5) / steps) * 2 - 1); // 1 at the top, 0 at the bottom
    ctx.strokeStyle = hsv(275 * fromTop, 1, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, a0, a1);
    ctx.stroke();
  }

  if (logo instanceof HTMLCanvasElement) {
    // Built-in mark: its own ring spans 87% of its square image.
    const size = (unit * 0.2 * 2) / 0.87;
    ctx.drawImage(logo, cx - size / 2, cy - size / 2, size, size);
  } else if (logo instanceof HTMLImageElement && logo.naturalWidth > 0) {
    // Custom logo: kept in proportion and sized to sit inside the ring.
    const box = ringR * 1.3;
    const k = box / Math.max(logo.naturalWidth, logo.naturalHeight);
    const lw = logo.naturalWidth * k;
    const lh = logo.naturalHeight * k;
    ctx.drawImage(logo, cx - lw / 2, cy - lh / 2, lw, lh);
  }

  // 8. Name and size, on a plate under the ring so it stays readable on any cell colour
  const titleSize = Math.max(9, Math.round(unit * 0.034));
  const subSize = Math.max(8, Math.round(unit * 0.022));
  if (spec.info && unit >= 160) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${titleSize}px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`;
    const titleW = ctx.measureText(spec.title).width;
    ctx.font = `500 ${subSize}px ui-monospace, Menlo, Consolas, monospace`;
    const subW = ctx.measureText(spec.subtitle).width;
    const plateW = Math.min(W * 0.96, Math.max(titleW, subW) + titleSize * 1.6);
    const plateH = titleSize + subSize + titleSize * 0.9;
    const plateY = Math.min(H - plateH - hair * 4, cy + ringR + unit * 0.025);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(cx - plateW / 2, plateY, plateW, plateH);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${titleSize}px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`;
    ctx.fillText(spec.title, cx, plateY + titleSize * 0.85, plateW * 0.95);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `500 ${subSize}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.fillText(spec.subtitle, cx, plateY + titleSize * 1.45 + subSize * 0.55, plateW * 0.95);
  }

  // 9. Border: the outermost pixel row/column must be visible on every edge
  const b = Math.max(2, hair * 2);
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, W, b);
  ctx.fillRect(0, H - b, W, b);
  ctx.fillRect(0, 0, b, H);
  ctx.fillRect(W - b, 0, b, H);
}

/** Full-resolution PNG of a screen's pattern (one tile = its real pixel size). */
export async function renderPatternPng(screen: Screen): Promise<ArrayBuffer> {
  const { width, height } = patternSize(screen);
  if (patternTooLarge(width, height)) {
    throw new Error(`${width} x ${height} px is larger than a single image can hold. Split the screen or reduce tile resolution.`);
  }
  const canvas = document.createElement('canvas');
  drawTestPattern(canvas, patternSpec(screen), await loadLogoFor(screen.media));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode the image.');
  return blob.arrayBuffer();
}
