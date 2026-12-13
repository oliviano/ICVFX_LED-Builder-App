import type { CameraBookmark, CameraConfig, Project, Screen, SceneObject } from '@shared/types';
import type { CameraPreset } from '@shared/cameraPresets';
import { horizontalFov, verticalFov } from './camera';

/**
 * The written part of a project report: what each LED screen is, how it curves, how big it is
 * and where it sits. Pure data and text, so the PDF and the Markdown file say the same thing.
 */

export interface ScreenCurve {
  kind: 'flat' | 'uniform' | 'individual';
  /** Which way the screen bends as you face it. */
  direction: 'flat' | 'concave' | 'convex' | 'mixed';
  /** Angle at each hinge between columns, in degrees, left to right. */
  jointAngles: number[];
  /** Sum of the hinge angles: how far the screen turns from its left edge to its right. */
  totalAngle: number;
  /** Radius of the circle through the hinges, in metres (uniform curves only). */
  radius: number | null;
  /** Straight-line distance between the left and right edges, in metres. */
  chord: number;
  /** How far the surface bows away from that straight line, in metres. */
  depth: number;
}

export interface ScreenReport {
  name: string;
  columns: number;
  rows: number;
  panels: number;
  tileWidth: number;
  tileHeight: number;
  tileResolutionX: number;
  tileResolutionY: number;
  resolutionX: number;
  resolutionY: number;
  megapixels: number;
  pixelPitch: number;
  /** Width measured along the surface, and height, in metres. */
  width: number;
  height: number;
  curve: ScreenCurve;
  origin: string;
  position: [number, number, number];
  /** Yaw, tilt, roll in degrees. */
  rotation: [number, number, number];
  content: string;
}

export interface CameraReport {
  name: string;
  body: string;
  mode: string;
  sensor: [number, number];
  focalLength: number;
  fov: [number, number];
  position: [number, number, number];
  pan: number;
  tilt: number;
}

export interface ObjectReport {
  name: string;
  kind: string;
  position: [number, number, number];
  yaw: number;
  scale: number;
}

export interface ReportData {
  title: string;
  date: string;
  screens: ScreenReport[];
  totals: { screens: number; panels: number; megapixels: number };
  objects: ObjectReport[];
  cameras: CameraReport[];
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

export function screenCurve(s: Pick<Screen, 'columns' | 'tileWidth' | 'curveMode' | 'curveAngle' | 'curveAngles'>): ScreenCurve {
  const joints = Math.max(0, s.columns - 1);
  const jointAngles = Array.from({ length: joints }, (_, i) => {
    const a = s.curveMode === 'individual' ? s.curveAngles?.[i] : s.curveAngle;
    return typeof a === 'number' && Number.isFinite(a) ? a : 0;
  });
  const tw = s.tileWidth / 1000;

  // Walk the hinged chain in plan view to find the chord and the bow depth.
  const points: [number, number][] = [[0, 0]];
  let heading = 0;
  for (let c = 0; c < s.columns; c++) {
    const [x, y] = points[points.length - 1];
    points.push([x + tw * Math.cos(heading), y + tw * Math.sin(heading)]);
    if (c < joints) heading += (jointAngles[c] * Math.PI) / 180;
  }
  const [ex, ey] = points[points.length - 1];
  const chord = Math.hypot(ex, ey);
  const depth = chord > 1e-9 ? Math.max(...points.map(([x, y]) => Math.abs(x * ey - y * ex) / chord)) : 0;

  const bent = jointAngles.filter((a) => Math.abs(a) > 1e-6);
  const direction =
    bent.length === 0 ? 'flat' : bent.every((a) => a > 0) ? 'concave' : bent.every((a) => a < 0) ? 'convex' : 'mixed';
  const kind = direction === 'flat' ? 'flat' : s.curveMode === 'individual' ? 'individual' : 'uniform';
  const radius = kind === 'uniform' ? tw / 2 / Math.sin((Math.abs(s.curveAngle) * Math.PI) / 360) : null;

  return { kind, direction, jointAngles, totalAngle: jointAngles.reduce((n, a) => n + a, 0), radius, chord, depth };
}

function screenReport(s: Screen): ScreenReport {
  const resolutionX = s.columns * s.tileResolutionX;
  const resolutionY = s.rows * s.tileResolutionY;
  return {
    name: s.name,
    columns: s.columns,
    rows: s.rows,
    panels: s.columns * s.rows,
    tileWidth: s.tileWidth,
    tileHeight: s.tileHeight,
    tileResolutionX: s.tileResolutionX,
    tileResolutionY: s.tileResolutionY,
    resolutionX,
    resolutionY,
    megapixels: (resolutionX * resolutionY) / 1_000_000,
    pixelPitch: s.tileWidth / s.tileResolutionX,
    width: (s.columns * s.tileWidth) / 1000,
    height: (s.rows * s.tileHeight) / 1000,
    curve: screenCurve(s),
    origin: `${s.originY} ${s.originX}`,
    position: [s.posX, s.posY, s.posZ],
    rotation: [s.rotY, s.rotX, s.rotZ],
    content: s.media.kind === 'pattern' ? 'Test pattern' : s.media.kind === 'file' ? baseName(s.media.path) : 'None',
  };
}

export function cameraReport(name: string, c: CameraConfig, presets: CameraPreset[]): CameraReport {
  const preset = presets.find((p) => p.id === c.cameraBrand);
  return {
    name,
    body: preset ? `${preset.brand} ${preset.name}`.trim() : c.cameraBrand,
    mode: preset?.modes.find((m) => m.id === c.sensorMode)?.name ?? c.sensorMode,
    sensor: [c.sensorWidth, c.sensorHeight],
    focalLength: c.focalLength,
    fov: [horizontalFov(c), verticalFov(c)],
    position: [c.posX, c.posY, c.posZ],
    pan: c.rotY,
    tilt: c.rotX,
  };
}

const KIND_NAMES: Record<SceneObject['kind'], string> = { puck: 'Stand-in', car: 'Car', model: 'Imported model' };

export function buildReport(
  project: Pick<Project, 'screens' | 'objects'>,
  cameras: { name: string; camera: CameraConfig }[] | CameraBookmark[],
  presets: CameraPreset[],
  title: string,
  date: Date,
): ReportData {
  const screens = project.screens.map(screenReport);
  return {
    title,
    date: date.toISOString().slice(0, 10),
    screens,
    totals: {
      screens: screens.length,
      panels: screens.reduce((n, s) => n + s.panels, 0),
      megapixels: screens.reduce((n, s) => n + s.megapixels, 0),
    },
    objects: project.objects
      .filter((o) => o.visible)
      .map((o) => ({
        name: o.name,
        kind: o.kind === 'model' && o.path ? `${KIND_NAMES.model} (${baseName(o.path)})` : KIND_NAMES[o.kind],
        position: [o.posX, o.posY, o.posZ],
        yaw: o.rotY,
        scale: o.scale,
      })),
    cameras: cameras.map((c) => cameraReport(c.name, c.camera, presets)),
  };
}

// --- Formatting ---------------------------------------------------------------

const n = (v: number, places = 2) => {
  const f = 10 ** places;
  return String(Math.round(v * f) / f || 0);
};
const m = (v: number) => `${v.toFixed(2)} m`;
const deg = (v: number, places = 1) => `${n(v, places)}°`;
const xyz = (p: [number, number, number]) => `X ${n(p[0], 3)}, Y ${n(p[1], 3)}, Z ${n(p[2], 3)} m`;

/** One-line description of how a screen curves. */
export function curveSummary(c: ScreenCurve): string {
  if (c.kind === 'flat') return 'Flat';
  if (c.kind === 'uniform') {
    return `${c.direction === 'concave' ? 'Concave' : 'Convex'}, ${deg(Math.abs(c.jointAngles[0]), 2)} per joint`;
  }
  const name = c.direction === 'mixed' ? 'Mixed' : c.direction === 'concave' ? 'Concave' : 'Convex';
  return `${name}, individual joint angles`;
}

/** The rows of a screen's detail table, shared by the PDF and the Markdown file. */
export function screenRows(s: ScreenReport): [string, string][] {
  const c = s.curve;
  const rows: [string, string][] = [
    ['LED panels', `${s.panels} (${s.columns} columns x ${s.rows} rows)`],
    ['Panel size', `${n(s.tileWidth)} x ${n(s.tileHeight)} mm, ${s.tileResolutionX} x ${s.tileResolutionY} px`],
    ['Pixel pitch', `${s.pixelPitch.toFixed(2)} mm`],
    ['Resolution', `${s.resolutionX} x ${s.resolutionY} px (${s.megapixels.toFixed(2)} MP)`],
    ['Dimensions', `${m(s.width)} wide along the surface x ${m(s.height)} high`],
    ['Curve', curveSummary(c)],
  ];
  if (c.kind !== 'flat') {
    rows.push(['Total curve angle', deg(Math.abs(c.totalAngle), 2)]);
    if (c.radius !== null && Number.isFinite(c.radius)) rows.push(['Curve radius', `${m(c.radius)} (to the joints)`]);
    rows.push(['Straight-line width', `${m(c.chord)} edge to edge`]);
    rows.push(['Curve depth', m(c.depth)]);
  }
  if (c.kind === 'individual') {
    rows.push(['Joint angles', c.jointAngles.map((a, i) => `J${i + 1} ${deg(a, 2)}`).join(', ')]);
  }
  rows.push(
    ['Origin point', s.origin],
    ['Position', xyz(s.position)],
    ['Rotation', `Yaw ${deg(s.rotation[0], 2)}, Tilt ${deg(s.rotation[1], 2)}, Roll ${deg(s.rotation[2], 2)}`],
    ['Content', s.content],
  );
  return rows;
}

const SUMMARY_HEAD = ['Screen', 'Panels', 'Columns x Rows', 'Size (W x H)', 'Resolution', 'Curve', 'Position (X, Y, Z)'];
const summaryRow = (s: ScreenReport) => [
  s.name,
  String(s.panels),
  `${s.columns} x ${s.rows}`,
  `${s.width.toFixed(2)} x ${s.height.toFixed(2)} m`,
  `${s.resolutionX} x ${s.resolutionY}`,
  curveSummary(s.curve),
  `${n(s.position[0], 3)}, ${n(s.position[1], 3)}, ${n(s.position[2], 3)}`,
];

const CAMERA_HEAD = ['View', 'Camera', 'Sensor mode', 'Lens', 'FOV (H x V)', 'Position (X, Y, Z)', 'Pan / Tilt'];
const cameraRow = (c: CameraReport) => [
  c.name,
  c.body,
  `${c.mode} (${n(c.sensor[0])} x ${n(c.sensor[1])} mm)`,
  `${n(c.focalLength)} mm`,
  `${deg(c.fov[0])} x ${deg(c.fov[1])}`,
  `${n(c.position[0], 3)}, ${n(c.position[1], 3)}, ${n(c.position[2], 3)}`,
  `${deg(c.pan)} / ${deg(c.tilt)}`,
];

const OBJECT_HEAD = ['Object', 'Type', 'Position (X, Y, Z)', 'Yaw', 'Scale'];
const objectRow = (o: ObjectReport) => [
  o.name,
  o.kind,
  `${n(o.position[0], 3)}, ${n(o.position[1], 3)}, ${n(o.position[2], 3)}`,
  deg(o.yaw),
  n(o.scale, 4),
];

const totalsLine = (d: ReportData) =>
  `${d.totals.screens} screen${d.totals.screens === 1 ? '' : 's'}, ${d.totals.panels} LED panels, ${d.totals.megapixels.toFixed(2)} MP in total.`;

const UNITS_NOTE =
  'Positions are in metres and rotations in degrees. Y is up, and a screen at yaw 0 faces +Z. Positive curve angles are concave (the screen wraps toward the viewer).';

// --- Markdown -----------------------------------------------------------------

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const mdTable = (head: string[], rows: string[][]) =>
  [`| ${head.map(cell).join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');

export function reportMarkdown(d: ReportData, viewNames: string[]): string {
  const out: string[] = [`# ${d.title} - LED Screen Report`, '', `Date: ${d.date}`, '', totalsLine(d), '', UNITS_NOTE, ''];
  out.push('## Screens', '', mdTable(SUMMARY_HEAD, d.screens.map(summaryRow)), '');
  for (const s of d.screens) {
    out.push(`### ${s.name}`, '', mdTable(['Property', 'Value'], screenRows(s)), '');
  }
  if (d.cameras.length) out.push('## Cameras', '', mdTable(CAMERA_HEAD, d.cameras.map(cameraRow)), '');
  if (d.objects.length) out.push('## Scene objects', '', mdTable(OBJECT_HEAD, d.objects.map(objectRow)), '');
  if (viewNames.length) out.push('## Views in the PDF', '', ...viewNames.map((v) => `- ${v}`), '');
  return out.join('\n');
}

// --- HTML (printed to PDF by the main process) ---------------------------------

export interface ReportView {
  title: string;
  caption: string;
  /** Image as a data URL. */
  image: string;
}

const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const htmlTable = (head: string[], rows: string[][], cls = '') =>
  `<table class="${cls}"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;

const STYLE = `
@page { size: A4 landscape; margin: 12mm 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.45 -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color: #18181b; }
header { display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 2px solid #18181b; padding-bottom: 6pt; margin-bottom: 10pt; }
header .brand { display: flex; align-items: center; gap: 10pt; }
header img { height: 30pt; }
h1 { font-size: 19pt; margin: 0; line-height: 1.15; }
header .sub { font-size: 9pt; color: #52525b; text-transform: uppercase; letter-spacing: 0.08em; }
header .date { font-size: 9pt; color: #52525b; text-align: right; }
h2 { font-size: 12pt; margin: 14pt 0 6pt; text-transform: uppercase; letter-spacing: 0.06em; color: #3f3f46; }
h3 { font-size: 11pt; margin: 0 0 5pt; }
p { margin: 0 0 6pt; }
.note { font-size: 8.5pt; color: #52525b; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
th { text-align: left; font-weight: 600; background: #f4f4f5; border-bottom: 1px solid #a1a1aa; padding: 4pt 6pt; white-space: nowrap; }
td { border-bottom: 1px solid #e4e4e7; padding: 4pt 6pt; vertical-align: top; }
table.props td:first-child { width: 34%; color: #52525b; white-space: nowrap; }
table.props thead { display: none; }
tr { break-inside: avoid; }
.screens { columns: 2; column-gap: 16pt; }
.screen { break-inside: avoid; border: 1px solid #d4d4d8; border-radius: 4pt; padding: 8pt 9pt; margin-bottom: 12pt; }
h2 { break-after: avoid; }
.view { break-before: page; break-inside: avoid; }
.details { break-before: page; }
.view img { display: block; max-width: 100%; max-height: 150mm; margin: 0 auto; border: 1px solid #a1a1aa; }
.view .caption { font-size: 9pt; color: #52525b; margin-top: 5pt; text-align: center; }
section { break-inside: auto; }
`;

export function reportHtml(d: ReportData, views: ReportView[], logo: string | null): string {
  const parts: string[] = [];
  parts.push(
    `<header><div class="brand">${logo ? `<img src="${logo}" alt="">` : ''}<div><div class="sub">LED Screen Report</div><h1>${esc(d.title)}</h1></div></div><div class="date">${esc(d.date)}<br>${esc(totalsLine(d))}</div></header>`,
  );
  parts.push(`<section><h2>Screens</h2>${htmlTable(SUMMARY_HEAD, d.screens.map(summaryRow))}<p class="note" style="margin-top:6pt">${esc(UNITS_NOTE)}</p></section>`);
  if (d.cameras.length) parts.push(`<section><h2>Cameras</h2>${htmlTable(CAMERA_HEAD, d.cameras.map(cameraRow))}</section>`);
  if (d.objects.length) parts.push(`<section><h2>Scene objects</h2>${htmlTable(OBJECT_HEAD, d.objects.map(objectRow))}</section>`);
  parts.push(
    `<section class="details"><h2>Screen details</h2><div class="screens">${d.screens
      .map((s) => `<div class="screen"><h3>${esc(s.name)}</h3>${htmlTable(['Property', 'Value'], screenRows(s), 'props')}</div>`)
      .join('')}</div></section>`,
  );
  for (const v of views) {
    parts.push(
      `<section class="view"><h2>${esc(v.title)}</h2><img src="${v.image}" alt=""><div class="caption">${esc(v.caption)}</div></section>`,
    );
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.title)} - LED Screen Report</title><style>${STYLE}</style></head><body>${parts.join('')}</body></html>`;
}
