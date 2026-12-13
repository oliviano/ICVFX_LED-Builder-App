import { describe, expect, it } from 'vitest';
import { BUILTIN_CAMERAS, validateCameraPresets } from '@shared/cameraPresets';
import type { Screen } from '@shared/types';
import { wallStats } from '@/components/Stats';
import { DEFAULT_CAMERA, DEFAULT_PROJECT, DEFAULT_SCREEN, FACTORY_PRESETS } from '@/data/defaults';
import { horizontalFov, lookAt, verticalFov, viewportFov } from '@/lib/camera';
import { calculateWallTransforms, generateScreensOBJ, generateWallGeometry, screenCentre } from '@/lib/geometry';
import { buildReport, reportMarkdown, screenCurve } from '@/lib/report';
import { patternSize, patternSpec } from '@/lib/testPattern';
import { mergeCamera, mergeScreen, normalizeGeometry, parseProject, sanitizePresets, serializeProject } from '@/store';

const bounds = (screen: Screen) => {
  const g = generateWallGeometry(screen);
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe('wall stats', () => {
  it('matches the spec for a 10x6 BP2V2 wall', () => {
    const s = wallStats(DEFAULT_SCREEN);
    expect([s.resX, s.resY]).toEqual([1760, 1056]);
    expect([s.widthM, s.heightM]).toEqual([5, 3]);
    expect(s.pixelPitch.toFixed(2)).toBe('2.84');
    expect(s.megapixels.toFixed(2)).toBe('1.86');
    expect(s.tiles).toBe(60);
  });
});

describe('wall geometry', () => {
  it('builds one quad per tile, centred and standing on the floor by default', () => {
    const g = generateWallGeometry(DEFAULT_SCREEN);
    expect(g.getAttribute('position').count).toBe(4 * 60);
    const b = bounds(DEFAULT_SCREEN);
    expect([b.min.x, b.max.x]).toEqual([-2.5, 2.5]);
    expect(b.min.y).toBeCloseTo(0);
    expect(b.max.y).toBeCloseTo(3);
    expect(b.max.z - b.min.z).toBeCloseTo(0);
  });

  it('curves toward the viewer (+Z) for positive angles and stays symmetric', () => {
    const b = bounds({ ...DEFAULT_SCREEN, curveAngle: 10 });
    expect(b.max.z).toBeGreaterThan(0.5);
    expect(b.min.z).toBeCloseTo(0, 1);
    expect(b.min.x).toBeCloseTo(-b.max.x);
  });

  it('puts the chosen origin point at 0,0,0', () => {
    const left = bounds({ ...DEFAULT_SCREEN, originX: 'left' });
    expect([left.min.x, left.max.x]).toEqual([0, 5]);
    const right = bounds({ ...DEFAULT_SCREEN, originX: 'right', originY: 'top' });
    expect(right.max.x).toBeCloseTo(0);
    expect(right.min.x).toBeCloseTo(-5);
    expect(right.max.y).toBeCloseTo(0);
    const centre = bounds({ ...DEFAULT_SCREEN, originY: 'center' });
    expect([centre.min.y, centre.max.y]).toEqual([-1.5, 1.5]);
    // Curved wall anchored on its right edge: that edge is at the origin, the rest wraps toward +Z.
    const curved = bounds({ ...DEFAULT_SCREEN, originX: 'right', curveAngle: 10 });
    expect(curved.max.x).toBeCloseTo(0);
    expect(curved.max.z).toBeGreaterThan(1);
  });

  it('has one joint between each pair of columns', () => {
    expect(calculateWallTransforms({ ...DEFAULT_SCREEN, columns: 7 }).jointMatrices).toHaveLength(6);
  });

  it('finds the world-space centre of a moved, rotated screen', () => {
    const c = screenCentre({ ...DEFAULT_SCREEN, posX: 4, posZ: -2, rotY: 90 });
    expect([c.x, c.y, c.z].map((n) => Math.round(n * 1000) / 1000)).toEqual([4, 1.5, -2]);
  });
});

describe('OBJ export', () => {
  const a: Screen = { ...DEFAULT_SCREEN, columns: 3, rows: 2, curveAngles: [0, 0] };
  const b: Screen = { ...a, id: 'b', name: 'Side Wall', posX: 10 };

  it('writes 4 vertices and 1 quad face per tile', () => {
    const obj = generateScreensOBJ([a]).split('\n');
    expect(obj.filter((l) => l.startsWith('v ')).length).toBe(24);
    expect(obj.filter((l) => l.startsWith('vt ')).length).toBe(24);
    expect(obj.filter((l) => l.startsWith('f ')).length).toBe(6);
    expect(obj.find((l) => l.startsWith('f '))).toBe('f 1/1/1 2/2/2 3/3/3 4/4/4');
  });

  it('writes each screen as its own object, in world space, with continuing indices', () => {
    const obj = generateScreensOBJ([a, b]).split('\n');
    expect(obj.filter((l) => l.startsWith('o '))).toEqual(['o Main_Wall_3x2', 'o Side_Wall_3x2']);
    const faces = obj.filter((l) => l.startsWith('f '));
    expect(faces).toHaveLength(12);
    expect(faces[6]).toBe('f 25/25/25 26/26/26 27/27/27 28/28/28');
    const xs = obj.filter((l) => l.startsWith('v ')).map((l) => Number(l.split(' ')[1]));
    expect(Math.max(...xs.slice(24))).toBeCloseTo(10.75);
  });

  it('can write a screen unplaced, with its origin point at 0,0,0', () => {
    const placed = generateScreensOBJ([b]);
    const local = generateScreensOBJ([b], { atOrigin: true });
    expect(local).not.toBe(placed);
    expect(local).toBe(generateScreensOBJ([{ ...b, posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 }]));
  });
});

describe('camera maths', () => {
  it('gives the Alexa 35 Open Gate field of view at 35mm', () => {
    expect(horizontalFov(DEFAULT_CAMERA).toFixed(1)).toBe('43.6');
    expect(verticalFov(DEFAULT_CAMERA).toFixed(1)).toBe('30.7');
  });

  it('widens the viewport camera when the window is narrower than the sensor', () => {
    expect(viewportFov(DEFAULT_CAMERA, 2)).toBeCloseTo(verticalFov(DEFAULT_CAMERA));
    expect(viewportFov(DEFAULT_CAMERA, 1)).toBeGreaterThan(verticalFov(DEFAULT_CAMERA));
  });

  it('aims at a target', () => {
    const target = { x: 0, y: 1.5, z: 0 };
    const front = lookAt({ posX: 0, posY: 1.5, posZ: 8 }, target);
    expect(front.rotY).toBeCloseTo(0);
    expect(front.rotX).toBeCloseTo(0);
    // From high up, the camera must tilt down (negative).
    expect(lookAt({ posX: 0, posY: 5, posZ: 8 }, target).rotX).toBeLessThan(0);
    // From the right-hand side (+X), it must pan left (positive yaw).
    expect(lookAt({ posX: 8, posY: 1.5, posZ: 0 }, target).rotY).toBeCloseTo(90);
  });
});

describe('validation', () => {
  it('ignores non-finite numbers and keeps one angle per joint', () => {
    const s = mergeScreen(DEFAULT_SCREEN, { tileWidth: NaN, columns: 4, posX: Infinity });
    expect(s.tileWidth).toBe(500);
    expect(s.posX).toBe(0);
    expect(s.curveAngles).toHaveLength(3);
    expect(mergeScreen(s, { columns: 0 }).columns).toBe(1);
  });

  it('marks unknown camera ids as custom, keeping the sensor size', () => {
    const c = mergeCamera(DEFAULT_CAMERA, { cameraBrand: 'arri_alexa_35', sensorMode: 'og', sensorWidth: 27.99 });
    expect([c.cameraBrand, c.sensorMode, c.sensorWidth]).toEqual(['custom', 'custom', 27.99]);
  });

  it('ships valid factory presets and built-in cameras', () => {
    for (const p of FACTORY_PRESETS) expect(normalizeGeometry(p.geometry)).toEqual(p.geometry);
    const { presets, problems } = validateCameraPresets(BUILTIN_CAMERAS);
    expect(problems).toEqual([]);
    expect(presets).toHaveLength(BUILTIN_CAMERAS.length);
  });

  it('reports problems in a hand-edited camera presets file without rejecting the good entries', () => {
    const { presets, problems } = validateCameraPresets([
      { id: 'mine', brand: 'Acme', name: 'Cam', modes: [{ id: 'a', name: 'Full', width: 30, height: 20 }, { id: 'b', name: 'Bad', width: 0, height: 20 }] },
      { id: 'mine', name: 'Duplicate', modes: [{ id: 'a', name: 'x', width: 1, height: 1 }] },
      { name: 'No id' },
    ]);
    expect(presets.map((p) => p.id)).toEqual(['mine']);
    expect(presets[0].modes).toHaveLength(1);
    expect(problems).toHaveLength(3);
    expect(validateCameraPresets({ nope: true }).problems).toHaveLength(1);
  });

  it('reads screen presets saved by v1.0 (whole config) as geometry', () => {
    const [p] = sanitizePresets([{ id: 'old', name: 'Old', config: { columns: 12, rows: 5, focalLength: 50, curveAngle: 4 } }]);
    expect([p.geometry.columns, p.geometry.rows, p.geometry.curveAngle]).toEqual([12, 5, 4]);
    expect(p.geometry).not.toHaveProperty('focalLength');
  });
});

describe('project files', () => {
  it('round-trips a multi-screen project', () => {
    const project = {
      ...DEFAULT_PROJECT,
      screens: [
        { ...DEFAULT_SCREEN, media: { kind: 'pattern' as const, labels: false, info: false, logo: true, logoPath: '/tmp/logo.png' } },
        { ...DEFAULT_SCREEN, id: 'ceiling', name: 'Ceiling', posY: 4, rotX: -90, originY: 'center' as const, media: { kind: 'file' as const, path: '/tmp/plate.mp4', type: 'video' as const } },
      ],
      bookmarks: [{ id: 'cam-1', name: 'Wide', camera: { ...DEFAULT_CAMERA, isCineMode: true, focalLength: 24, posX: 2 } }],
      snapshot: { cropToSensor: false, cameraInfo: true },
      objects: [{ id: 'car', name: 'Car', kind: 'car' as const, posX: 1, posY: 0, posZ: 2, rotX: 0, rotY: 30, rotZ: 0, scale: 1, visible: true }],
    };
    expect(parseProject(serializeProject(project))).toEqual(project);
  });

  it('upgrades a v1.0 project (one wall, optional stand-in)', () => {
    const v1 = {
      schemaVersion: 1,
      config: { columns: 14, rows: 6, curveMode: 'uniform', curveAngle: 5, focalLength: 24, cameraBrand: 'arri_35', sensorMode: 'og', sensorWidth: 27.99, sensorHeight: 19.22, cameraPosX: 3, cameraPosY: 1.7, cameraPosZ: 7, cameraRotX: -1.5, cameraRotY: 23, isCineMode: true, showStandIn: true, standInPosX: 1, standInPosZ: 2.5, standInRotY: 30, textureFit: 'stretch' },
      media: { path: '/tmp/a.png', type: 'image' },
    };
    const p = parseProject(JSON.stringify(v1));
    expect(p.screens).toHaveLength(1);
    expect([p.screens[0].columns, p.screens[0].curveAngle, p.screens[0].textureFit]).toEqual([14, 5, 'stretch']);
    expect(p.screens[0].media).toEqual({ kind: 'file', path: '/tmp/a.png', type: 'image' });
    expect([p.camera.posX, p.camera.rotY, p.camera.focalLength, p.camera.isCineMode]).toEqual([3, 23, 24, true]);
    expect(p.objects).toHaveLength(1);
    expect(p.snapshot).toEqual({ cropToSensor: true, cameraInfo: true });
    expect([p.objects[0].kind, p.objects[0].posZ, p.objects[0].rotY]).toEqual(['puck', 2.5, 30]);
  });

  it('rejects files that are not projects', () => {
    expect(() => parseProject('{"hello":1}')).toThrow();
    expect(() => parseProject('not json')).toThrow();
  });
});

describe('test pattern', () => {
  it('is one cell per tile at native resolution', () => {
    expect(patternSize(DEFAULT_SCREEN)).toEqual({ width: 1760, height: 1056 });
    const spec = patternSpec(DEFAULT_SCREEN);
    expect([spec.columns, spec.rows, spec.cellW, spec.cellH]).toEqual([10, 6, 176, 176]);
    // The reference patterns: 7m x 4m and 17m x 5m walls of 500mm / 176px tiles.
    expect(patternSize({ ...DEFAULT_SCREEN, columns: 14, rows: 8 })).toEqual({ width: 2464, height: 1408 });
    expect(patternSize({ ...DEFAULT_SCREEN, columns: 34, rows: 10 })).toEqual({ width: 5984, height: 1760 });
  });

  it('shrinks cells for the viewport preview of very large screens', () => {
    const spec = patternSpec({ ...DEFAULT_SCREEN, columns: 100, rows: 10 }, 4096);
    expect(spec.cellW * 100).toBeLessThanOrEqual(4200);
    expect(spec.cellW).toBeGreaterThanOrEqual(8);
  });
});

describe('report', () => {
  it('describes a flat screen', () => {
    const c = screenCurve({ columns: 10, tileWidth: 500, curveMode: 'uniform', curveAngle: 0, curveAngles: [] });
    expect(c.kind).toBe('flat');
    expect(c.chord).toBeCloseTo(5, 6);
    expect(c.depth).toBeCloseTo(0, 6);
    expect(c.radius).toBeNull();
  });

  it('measures a uniform curve', () => {
    // 4 tiles of 1 m with 90 degree joints make a closed square: three sides and back to the start.
    const square = screenCurve({ columns: 3, tileWidth: 1000, curveMode: 'uniform', curveAngle: 90, curveAngles: [] });
    expect(square.direction).toBe('concave');
    expect(square.totalAngle).toBe(180);
    expect(square.chord).toBeCloseTo(1, 6);
    expect(square.depth).toBeCloseTo(1, 6);
    expect(square.radius).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('reports individual joint angles and their direction', () => {
    const c = screenCurve({ columns: 4, tileWidth: 500, curveMode: 'individual', curveAngle: 0, curveAngles: [10, 0, -5] });
    expect(c.kind).toBe('individual');
    expect(c.direction).toBe('mixed');
    expect(c.jointAngles).toEqual([10, 0, -5]);
    expect(c.totalAngle).toBe(5);
  });

  it('writes every screen into the markdown', () => {
    const project = {
      screens: [
        { ...DEFAULT_SCREEN, name: 'Main | Wall', columns: 12, rows: 6, curveAngle: 3.5, posZ: -2 },
        { ...DEFAULT_SCREEN, id: 'b', name: 'Ceiling', columns: 4, rows: 4, rotX: -90, posY: 4 },
      ],
      objects: [],
    };
    const data = buildReport(project, [{ name: 'Wide', camera: DEFAULT_CAMERA }], BUILTIN_CAMERAS, 'Stage A', new Date('2026-12-13T10:00:00Z'));
    expect(data.totals).toMatchObject({ screens: 2, panels: 88 });
    const md = reportMarkdown(data, ['Top view']);
    expect(md).toContain('# Stage A - LED Screen Report');
    expect(md).toContain('### Main | Wall');
    expect(md).toContain('| Main \\| Wall | 72 | 12 x 6 |');
    expect(md).toContain('| LED panels | 16 (4 columns x 4 rows) |');
    expect(md).toContain('Concave, 3.5° per joint');
    expect(md).toContain('| Wide |');
    expect(md).toContain('- Top view');
  });
});
