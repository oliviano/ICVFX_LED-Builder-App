import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CameraConfig } from '@shared/types';
import { notify } from '@/actions';
import { distanceTo, frameSize, horizontalFov, verticalFov, viewportFov } from '@/lib/camera';
import { calculateWallTransforms, placementMatrix, screenCentre } from '@/lib/geometry';
import { activeScreen, fileName, projectName, useApp } from '@/store';
import { getNode } from './registry';

/** Renders one frame through `view` (default: the viewport camera) and hands back the WebGL canvas while its pixels are still valid. */
let grabFrame: ((view?: THREE.Camera) => HTMLCanvasElement) | null = null;

/** Lives inside the <Canvas> so the snapshot code can reach the renderer. */
export function SnapshotBridge() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    grabFrame = (view) => {
      gl.render(scene, view ?? camera);
      return gl.domElement;
    };
    return () => {
      grabFrame = null;
    };
  }, [gl, scene, camera]);
  return null;
}

const BACKDROP = '#18181b';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Lays out a camera view from a freshly rendered frame: cropped to the sensor frame, or whole
 * with the matte and frame line as in the viewport, optionally with the camera readout.
 */
function composeCine(
  source: HTMLCanvasElement,
  camera: CameraConfig,
  { cropToSensor, cameraInfo }: { cropToSensor: boolean; cameraInfo: boolean },
): HTMLCanvasElement {
  const state = useApp.getState();
  const { cameras } = state;
  // Either the area inside the sensor frame lines, or the whole viewport (canvas pixels).
  const scale = source.width / source.clientWidth;
  const frame = frameSize(camera, source.clientWidth, source.clientHeight);
  const w = cropToSensor ? Math.round(frame.width * scale) : source.width;
  const h = cropToSensor ? Math.round(frame.height * scale) : source.height;
  const sx = Math.round((source.width - w) / 2);
  const sy = Math.round((source.height - h) / 2);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Could not create the image.');
  // The WebGL canvas is transparent where nothing is drawn; put the viewport's backdrop behind it.
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, sx, sy, w, h, 0, 0, w, h);

  // The sensor frame in output pixels. `scale` is device pixels per CSS pixel, so everything
  // drawn below lines up with the on-screen preview.
  const fw = frame.width * scale;
  const fh = frame.height * scale;
  const fx = (w - fw) / 2;
  const fy = (h - fh) / 2;

  if (!cropToSensor) {
    // Same look as the viewport: dim matte outside the sensor, red frame line around it.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, 0, w, fy);
    ctx.fillRect(0, fy + fh, w, h - fy - fh);
    ctx.fillRect(0, fy, fx, fh);
    ctx.fillRect(fx + fw, fy, w - fx - fw, fh);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2 * scale;
    ctx.strokeRect(fx + scale, fy + scale, fw - 2 * scale, fh - 2 * scale);
  }

  if (cameraInfo) {
    // Mirrors the camera readout in CineOverlay: name and mode, then lens badge and figures.
    const preset = cameras.find((c) => c.id === camera.cameraBrand);
    const mode = preset?.modes.find((m) => m.id === camera.sensorMode);
    const screen = activeScreen(state);
    const title = preset ? `${preset.brand} ${preset.name}`.trim() : camera.cameraBrand;
    const sans = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const mono = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    const px = (n: number) => n * scale;
    const left = fx + px(cropToSensor ? 8 : 10);
    const bottom = fy + fh - px(cropToSensor ? 8 : 10);
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowOffsetY = px(1);
    ctx.shadowBlur = px(2);

    // Second row: focal length badge, FOV, aspect ratio, distance.
    const rowBase = bottom - px(4);
    ctx.font = `${px(10)}px ${mono}`;
    const focal = `${camera.focalLength}mm`;
    const badgeW = ctx.measureText(focal).width + px(8);
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(127,29,29,0.6)';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = px(1);
    ctx.beginPath();
    ctx.roundRect(left, bottom - px(15), badgeW, px(15), px(3));
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#fee2e2';
    ctx.fillText(focal, left + px(4), rowBase);
    let x = left + badgeW + px(12);
    const figure = (text: string, alpha: number) => {
      ctx.fillStyle = `rgba(212,212,216,${alpha})`;
      ctx.fillText(text, x, rowBase);
      x += ctx.measureText(text).width + px(12);
    };
    figure(`FOV: ${horizontalFov(camera).toFixed(1)}°H x ${verticalFov(camera).toFixed(1)}°V`, 0.8);
    figure(`AR: ${(camera.sensorWidth / camera.sensorHeight).toFixed(2)}:1`, 0.8);
    figure(`${distanceTo(camera, screenCentre(screen)).toFixed(2)}m to centre of ${screen.name}`, 1);

    // First row: camera name with the sensor mode beside it.
    const titleBase = bottom - px(15 + 2 + 5);
    ctx.font = `700 ${px(14)}px ${sans}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, left, titleBase);
    const titleW = ctx.measureText(title).width;
    ctx.font = `${px(10)}px ${sans}`;
    ctx.fillStyle = 'rgba(212,212,216,0.8)';
    ctx.fillText(mode?.name ?? camera.sensorMode, left + titleW + px(8), titleBase);
  }
  return out;
}

/** Vertical FOV, position and aim of a project camera, as a three.js camera for the given viewport shape. */
function cineCamera(config: CameraConfig, aspect: number) {
  const cam = new THREE.PerspectiveCamera(viewportFov(config, aspect), aspect, 0.05, 2000);
  cam.position.set(config.posX, config.posY, config.posZ);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(THREE.MathUtils.degToRad(config.rotX), THREE.MathUtils.degToRad(config.rotY), 0);
  cam.updateMatrixWorld();
  return cam;
}

/**
 * Saves what the cine camera sees as a PNG. Depending on the project's snapshot options it is
 * cropped to the sensor frame, or saved whole with the matte and frame line as in the viewport,
 * and can carry the same camera readout the viewport shows. Control hints are never included.
 */
export async function saveSnapshot() {
  const state = useApp.getState();
  const { camera, filePath } = state;
  if (!grabFrame || !camera.isCineMode) return;

  try {
    const out = composeCine(grabFrame(), camera, state.snapshot);
    const { width: w, height: h } = out;
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not encode the image.');
    const now = new Date();
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const saved = await window.api.exportPng(
      `${projectName(filePath)}_${camera.focalLength}mm_${stamp}.png`,
      await blob.arrayBuffer(),
    );
    if (saved) notify(`Saved snapshot ${fileName(saved)} (${w} x ${h})`);
  } catch (err) {
    notify(`Could not save the snapshot. ${err instanceof Error ? err.message : String(err)}`, true);
  }
}

// --- Report views -------------------------------------------------------------

/** Largest 16:9 area that fits in the middle of the canvas. */
function wideCrop(source: HTMLCanvasElement) {
  const w = Math.min(source.width, Math.round((source.height * 16) / 9));
  const h = Math.min(source.height, Math.round((source.width * 9) / 16));
  return { w, h, x: Math.round((source.width - w) / 2), y: Math.round((source.height - h) / 2) };
}

function copyCrop(source: HTMLCanvasElement, crop: { x: number; y: number; w: number; h: number }) {
  const out = document.createElement('canvas');
  out.width = crop.w;
  out.height = crop.h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Could not create the image.');
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, crop.w, crop.h);
  ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  return { out, ctx };
}

/** World-space bounds of each screen and visible object. */
function itemBounds(): THREE.Box3[] {
  const { screens, objects } = useApp.getState();
  const boxes: THREE.Box3[] = [];
  for (const id of [...screens.map((s) => s.id), ...objects.filter((o) => o.visible).map((o) => o.id)]) {
    const node = getNode(id);
    const box = node ? new THREE.Box3().expandByObject(node) : null;
    if (box && !box.isEmpty()) boxes.push(box);
  }
  if (boxes.length === 0) boxes.push(new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2, 2)));
  return boxes;
}

/** World-space bounds of everything in the scene. */
const sceneBounds = () => itemBounds().reduce((all, box) => all.union(box), new THREE.Box3());

const viewportCanvas = () => {
  if (!grabFrame) throw new Error('The viewport is not ready.');
  return grabFrame;
};

/** A project camera's view, cropped to its sensor with the camera readout. */
export function captureCamera(config: CameraConfig): HTMLCanvasElement {
  const grab = viewportCanvas();
  const canvas = grab();
  return composeCine(grab(cineCamera(config, canvas.width / canvas.height)), config, { cropToSensor: true, cameraInfo: true });
}

/** Three-quarter view from above and to one side of the front, framing everything in the scene. */
export function captureHome(): HTMLCanvasElement {
  const grab = viewportCanvas();
  const canvas = grab();
  const crop = wideCrop(canvas);
  const boxes = itemBounds();
  const sphere = sceneBounds().getBoundingSphere(new THREE.Sphere());
  const fov = 38;
  const azimuth = THREE.MathUtils.degToRad(38);
  const elevation = THREE.MathUtils.degToRad(30);
  const dir = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
  const cam = new THREE.PerspectiveCamera(fov, canvas.width / canvas.height, 0.05, 2000);

  // Start far enough back to see the bounding sphere, then move in until the corners of the
  // bounding boxes of the screens and objects fill most of the 16:9 crop.
  const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (crop.h / canvas.height));
  let distance = Math.max(sphere.radius, 0.5) / Math.sin(half);
  const corners = boxes.flatMap((box) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map(
      (i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z),
    ),
  );
  for (let pass = 0; pass < 4; pass++) {
    cam.position.copy(sphere.center).addScaledVector(dir, distance);
    cam.lookAt(sphere.center);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    // Largest corner offset from the centre, as a fraction of the crop's half-size.
    const extent = Math.max(
      ...corners.map((c) => {
        const p = c.clone().project(cam);
        return Math.max(Math.abs(p.x) * (canvas.width / crop.w), Math.abs(p.y) * (canvas.height / crop.h));
      }),
    );
    distance *= Math.max(0.3, extent / 0.9);
  }
  cam.position.copy(sphere.center).addScaledVector(dir, distance);
  cam.lookAt(sphere.center);
  cam.updateMatrixWorld();
  return copyCrop(grab(cam), crop).out;
}

/**
 * Plan view from directly above, front of the stage at the bottom. Screens are drawn as lines
 * (they are edge-on from above), with their names, the given cameras and a scale bar.
 */
export function captureTop(cameras: { name: string; camera: CameraConfig }[] = []): HTMLCanvasElement {
  const grab = viewportCanvas();
  const canvas = grab();
  const crop = wideCrop(canvas);
  const box = sceneBounds();
  for (const c of cameras) box.expandByPoint(new THREE.Vector3(c.camera.posX, box.min.y, c.camera.posZ));
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  // Metres per canvas pixel, so the scene fills about 80% of the crop.
  const scale = Math.max(Math.max(size.x, 1) / crop.w, Math.max(size.z, 1) / crop.h) * 1.25;

  const cam = new THREE.OrthographicCamera(
    (-canvas.width * scale) / 2,
    (canvas.width * scale) / 2,
    (canvas.height * scale) / 2,
    (-canvas.height * scale) / 2,
    0.1,
    500,
  );
  cam.position.set(centre.x, box.max.y + 20, centre.z);
  cam.up.set(0, 0, -1);
  cam.lookAt(centre.x, box.min.y, centre.z);
  cam.updateMatrixWorld();

  const { out, ctx } = copyCrop(grab(cam), crop);
  const toPixel = (x: number, z: number): [number, number] => [crop.w / 2 + (x - centre.x) / scale, crop.h / 2 + (z - centre.z) / scale];
  const text = Math.max(13, Math.round(crop.h * 0.022));
  ctx.font = `600 ${text}px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`;
  ctx.textBaseline = 'middle';

  // Screens: the line each one makes on the floor plan, then its name behind it.
  const line = Math.max(3, text * 0.28);
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const labels: { text: string; x: number; y: number; color: string }[] = [];
  for (const screen of useApp.getState().screens) {
    const { colMatrices } = calculateWallTransforms(screen);
    const world = placementMatrix(screen);
    const tw = screen.tileWidth / 1000 / 2;
    const h = (screen.rows * screen.tileHeight) / 1000;
    // Left and right edge of every column, at the bottom and top of the screen (a tilted screen covers an area).
    const edge = (c: number, x: number, y: number) => {
      const v = new THREE.Vector3(x, y, 0).applyMatrix4(colMatrices[c]).applyMatrix4(world);
      return toPixel(v.x, v.z);
    };
    const bottom = colMatrices.flatMap((_, c) => [edge(c, -tw, 0), edge(c, tw, 0)]);
    const top = colMatrices.flatMap((_, c) => [edge(c, -tw, h), edge(c, tw, h)]);
    const outline = [...bottom, ...top.reverse()];
    ctx.beginPath();
    outline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(96,165,250,0.35)';
    ctx.fill();
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = line;
    ctx.stroke();

    const xs = outline.map(([x]) => x);
    const ys = outline.map(([, y]) => y);
    const label = `${screen.name}  ${((screen.columns * screen.tileWidth) / 1000).toFixed(2)} x ${h.toFixed(2)} m`;
    labels.push({ text: label, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: Math.min(...ys) - text * 1.3, color: '#ffffff' });
  }

  // Cameras: position, and a wedge showing the horizontal field of view.
  for (const { name, camera } of cameras) {
    const [px, py] = toPixel(camera.posX, camera.posZ);
    const reach = Math.min(crop.h * 0.3, 6 / scale);
    const halfFov = THREE.MathUtils.degToRad(horizontalFov(camera) / 2);
    const pan = THREE.MathUtils.degToRad(camera.rotY);
    // Pan 0 looks down -Z (up the page); positive pan turns toward -X.
    const ray = (a: number): [number, number] => [px - Math.sin(pan + a) * reach, py - Math.cos(pan + a) * reach];
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(...ray(halfFov));
    ctx.lineTo(...ray(-halfFov));
    ctx.closePath();
    ctx.fillStyle = 'rgba(248,113,113,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(248,113,113,0.9)';
    ctx.lineWidth = Math.max(1.5, line * 0.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, line * 1.2, 0, Math.PI * 2);
    ctx.fillStyle = '#f87171';
    ctx.fill();
    const label = `${name}  ${camera.focalLength}mm`;
    labels.push({ text: label, x: px, y: py + text * 1.4, color: '#fecaca' });
  }

  // Names go on last so no shape covers them, and are kept inside the picture.
  for (const label of labels) {
    const w = ctx.measureText(label.text).width + text;
    const x = Math.min(crop.w - w / 2 - 4, Math.max(w / 2 + 4, label.x));
    const y = Math.min(crop.h - text, Math.max(text, label.y));
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(x - w / 2, y - text * 0.75, w, text * 1.5);
    ctx.fillStyle = label.color;
    ctx.fillText(label.text, x, y);
  }

  // Scale bar: a round number of metres about a sixth of the width.
  const target = (crop.w / 6) * scale;
  const metres = [0.5, 1, 2, 5, 10, 20, 50].reduce((best, v) => (Math.abs(v - target) < Math.abs(best - target) ? v : best), 1);
  const barW = metres / scale;
  const bx = text * 1.5;
  const by = crop.h - text * 1.8;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(bx - text * 0.6, by - text * 1.6, barW + text * 1.2, text * 2.4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx, by, barW, Math.max(2, text * 0.15));
  ctx.fillRect(bx, by - text * 0.3, Math.max(2, text * 0.12), text * 0.45);
  ctx.fillRect(bx + barW - Math.max(2, text * 0.12), by - text * 0.3, Math.max(2, text * 0.12), text * 0.45);
  ctx.textAlign = 'left';
  ctx.fillText(`${metres} m`, bx, by - text * 0.85);
  return out;
}
