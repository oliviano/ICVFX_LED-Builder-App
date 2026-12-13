import type { CameraConfig } from '@shared/types';

const DEG = 180 / Math.PI;

type Lens = Pick<CameraConfig, 'sensorWidth' | 'sensorHeight' | 'focalLength'>;
type Point = { x: number; y: number; z: number };

/** Physical field of view of the lens/sensor pair, in degrees. */
export const verticalFov = (c: Lens) => 2 * Math.atan(c.sensorHeight / (2 * c.focalLength)) * DEG;
export const horizontalFov = (c: Lens) => 2 * Math.atan(c.sensorWidth / (2 * c.focalLength)) * DEG;

/**
 * Vertical FOV to give the viewport camera so the full sensor frame is visible.
 * When the viewport is narrower than the sensor aspect, the camera widens so the
 * sensor width fits (letterboxing); otherwise the sensor height fills the viewport.
 */
export const viewportFov = (c: Lens, viewportAspect: number) => {
  const sensorAspect = c.sensorWidth / c.sensorHeight;
  const half = Math.atan(c.sensorHeight / (2 * c.focalLength));
  if (viewportAspect < sensorAspect) {
    return 2 * Math.atan(Math.tan(half) * (sensorAspect / viewportAspect)) * DEG;
  }
  return 2 * half * DEG;
};

/** Size in px of the sensor frame inside a viewport of the given size. */
export const frameSize = (c: Lens, vpW: number, vpH: number) => {
  const sensorAspect = c.sensorWidth / c.sensorHeight;
  return vpW / vpH < sensorAspect
    ? { width: vpW, height: vpW / sensorAspect }
    : { width: vpH * sensorAspect, height: vpH };
};

/** Pan/tilt (degrees) that aim a camera at `target`. */
export const lookAt = (c: Pick<CameraConfig, 'posX' | 'posY' | 'posZ'>, target: Point) => {
  const dx = target.x - c.posX;
  const dy = target.y - c.posY;
  const dz = target.z - c.posZ;
  // Three.js cameras look down -Z, so a camera at +Z facing the origin has pan 0.
  let pan = Math.atan2(dx, dz) * DEG + 180;
  if (pan > 180) pan -= 360;
  return { rotY: pan, rotX: Math.atan2(dy, Math.hypot(dx, dz)) * DEG };
};

export const distanceTo = (c: Pick<CameraConfig, 'posX' | 'posY' | 'posZ'>, target: Point) =>
  Math.hypot(target.x - c.posX, target.y - c.posY, target.z - c.posZ);
