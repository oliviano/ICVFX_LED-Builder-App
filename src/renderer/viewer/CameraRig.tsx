import { useEffect, useRef } from 'react';
import { PerspectiveCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { viewportFov } from '@/lib/camera';
import { useApp } from '@/store';

/** Camera whose field of view matches the selected sensor and focal length. */
export function CineCamera() {
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const size = useThree((state) => state.size);
  const lens = useApp(
    useShallow((s) => ({
      sensorWidth: s.camera.sensorWidth,
      sensorHeight: s.camera.sensorHeight,
      focalLength: s.camera.focalLength,
    })),
  );
  const fov = viewportFov(lens, size.width / size.height);

  useEffect(() => {
    if (cameraRef.current) {
      cameraRef.current.fov = fov;
      cameraRef.current.updateProjectionMatrix();
    }
  }, [fov]);

  return <PerspectiveCamera makeDefault ref={cameraRef} fov={fov} near={0.05} far={2000} />;
}

const round = (v: number, places: number) => {
  const f = 10 ** places;
  return Math.round(v * f) / f || 0;
};
const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

const LOOK_SENSITIVITY = 0.2; // degrees per pixel
const MOVE_SPEED = 2; // metres per second
const TURN_SPEED = 45; // degrees per second
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

const isTyping = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
};

/** Unit vectors of the camera for a given pan/tilt (degrees). */
function cameraAxes(panDeg: number, tiltDeg: number) {
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(THREE.MathUtils.degToRad(tiltDeg), THREE.MathUtils.degToRad(panDeg), 0, 'YXZ'),
  );
  return {
    forward: new THREE.Vector3(0, 0, -1).applyQuaternion(q),
    right: new THREE.Vector3(1, 0, 0).applyQuaternion(q),
    up: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
  };
}

function moveCamera(offset: THREE.Vector3) {
  const { camera, updateCamera } = useApp.getState();
  updateCamera({
    posX: round(camera.posX + offset.x, 3),
    posY: round(camera.posY + offset.y, 3),
    posZ: round(camera.posZ + offset.z, 3),
  });
}

function turnCamera(panDelta: number, tiltDelta: number) {
  const { camera, updateCamera } = useApp.getState();
  updateCamera({ rotY: round(wrapDeg(camera.rotY + panDelta), 2), rotX: round(camera.rotX + tiltDelta, 2) });
}

/**
 * Drives the cine camera from the project, and lets the user operate it in the viewport:
 *
 *   Drag (left or right button)   pan / tilt
 *   Shift+drag or middle drag     truck / pedestal (slide sideways and up/down)
 *   Wheel                         dolly along the lens axis
 *   Alt+wheel                     focal length
 *   W A S D                       dolly / truck          Q E   down / up
 *   Arrow keys                    pan / tilt             Z X   focal length
 *   Hold Shift = faster, Alt = finer (keys)
 */
export function TripodControls() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const pose = useApp(
    useShallow((s) => ({ x: s.camera.posX, y: s.camera.posY, z: s.camera.posZ, tilt: s.camera.rotX, pan: s.camera.rotY })),
  );
  const keys = useRef(new Set<string>());

  useEffect(() => {
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.order = 'YXZ'; // pan, then tilt
    camera.rotation.set(THREE.MathUtils.degToRad(pose.tilt), THREE.MathUtils.degToRad(pose.pan), 0);
    camera.updateMatrixWorld();
  }, [camera, pose]);

  // Mouse
  useEffect(() => {
    const canvas = gl.domElement;
    let drag: 'look' | 'track' | null = null;
    let last = { x: 0, y: 0 };

    const onDown = (e: PointerEvent) => {
      drag = e.button === 1 || e.shiftKey ? 'track' : 'look';
      last = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      (document.activeElement as HTMLElement | null)?.blur?.(); // so keyboard moves work after clicking the view
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      const cam = useApp.getState().camera;
      if (drag === 'look') {
        // Longer lenses turn more slowly so framing stays controllable.
        const k = LOOK_SENSITIVITY * Math.min(1, 35 / cam.focalLength);
        turnCamera(-dx * k, -dy * k);
      } else {
        const { right, up } = cameraAxes(cam.rotY, cam.rotX);
        const metresPerPixel = 0.01;
        moveCamera(right.multiplyScalar(-dx * metresPerPixel).add(up.multiplyScalar(dy * metresPerPixel)));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!drag) return;
      drag = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { camera: cam, updateCamera } = useApp.getState();
      const steps = -e.deltaY / 100;
      if (e.altKey) {
        updateCamera({ focalLength: Math.round(Math.min(300, Math.max(8, cam.focalLength * 1.05 ** steps)) * 10) / 10 });
      } else {
        moveCamera(cameraAxes(cam.rotY, cam.rotX).forward.multiplyScalar(steps * 0.25));
      }
    };
    const onContextMenu = (e: Event) => e.preventDefault();

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, [gl]);

  // Keyboard
  useEffect(() => {
    const held = keys.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping() || e.metaKey || e.ctrlKey) return;
      if (MOVE_KEYS.includes(e.code)) {
        held.add(e.code);
        e.preventDefault();
      } else if (e.code === 'KeyZ' || e.code === 'KeyX') {
        const { camera: cam, updateCamera } = useApp.getState();
        const step = (e.shiftKey ? 10 : 1) * (e.code === 'KeyX' ? 1 : -1);
        updateCamera({ focalLength: Math.min(300, Math.max(8, Math.round(cam.focalLength + step))) });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => held.delete(e.code);
    const clear = () => held.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
      held.clear();
    };
  }, []);

  const modifiers = useRef({ shift: false, alt: false });
  useEffect(() => {
    const track = (e: KeyboardEvent) => {
      modifiers.current = { shift: e.shiftKey, alt: e.altKey };
    };
    window.addEventListener('keydown', track);
    window.addEventListener('keyup', track);
    return () => {
      window.removeEventListener('keydown', track);
      window.removeEventListener('keyup', track);
    };
  }, []);

  useFrame((_, delta) => {
    const held = keys.current;
    if (held.size === 0) return;
    if (isTyping()) {
      held.clear();
      return;
    }
    const dt = Math.min(delta, 0.1);
    const gain = modifiers.current.shift ? 4 : modifiers.current.alt ? 0.25 : 1;
    const axis = (plus: string, minus: string) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);

    const cam = useApp.getState().camera;
    const fwd = axis('KeyW', 'KeyS');
    const side = axis('KeyD', 'KeyA');
    const lift = axis('KeyE', 'KeyQ');
    if (fwd || side || lift) {
      // Keys move like a dolly on the floor: forward follows the pan, not the tilt.
      const { forward, right } = cameraAxes(cam.rotY, 0);
      const move = forward.multiplyScalar(fwd).add(right.multiplyScalar(side)).add(new THREE.Vector3(0, lift, 0));
      moveCamera(move.multiplyScalar(MOVE_SPEED * gain * dt));
    }
    const pan = axis('ArrowLeft', 'ArrowRight');
    const tilt = axis('ArrowUp', 'ArrowDown');
    if (pan || tilt) turnCamera(pan * TURN_SPEED * gain * dt, tilt * TURN_SPEED * gain * dt);
  });

  return null;
}
