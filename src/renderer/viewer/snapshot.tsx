import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { notify } from '@/actions';
import { distanceTo, frameSize, horizontalFov, verticalFov } from '@/lib/camera';
import { screenCentre } from '@/lib/geometry';
import { activeScreen, fileName, projectName, useApp } from '@/store';

/** Renders one frame and hands back the WebGL canvas while its pixels are still valid. */
let grabFrame: (() => HTMLCanvasElement) | null = null;

/** Lives inside the <Canvas> so the snapshot code can reach the renderer. */
export function SnapshotBridge() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    grabFrame = () => {
      gl.render(scene, camera);
      return gl.domElement;
    };
    return () => {
      grabFrame = null;
    };
  }, [gl, scene, camera]);
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Saves what the cine camera sees as a PNG. Depending on the project's snapshot options it is
 * cropped to the sensor frame, or saved whole with the matte and frame line as in the viewport,
 * and can carry the same camera readout the viewport shows. Control hints are never included.
 */
export async function saveSnapshot() {
  const state = useApp.getState();
  const { camera, cameras, filePath } = state;
  if (!grabFrame || !camera.isCineMode) return;

  try {
    const source = grabFrame();
    const { cropToSensor, cameraInfo } = state.snapshot;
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
    ctx.fillStyle = '#18181b';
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
