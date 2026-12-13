import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera as CameraIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { distanceTo, frameSize, horizontalFov, verticalFov } from '@/lib/camera';
import { screenCentre } from '@/lib/geometry';
import { useActiveScreen, useApp } from '@/store';
import { saveSnapshot } from './snapshot';

/** Snapshot button with its two options, which are remembered in the project file. */
function SnapshotControl() {
  const options = useApp((s) => s.snapshot);
  const updateSnapshot = useApp((s) => s.updateSnapshot);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close when clicking elsewhere or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const option = (key: 'cropToSensor' | 'cameraInfo', label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input
        type="checkbox"
        checked={options[key]}
        onChange={(e) => updateSnapshot({ [key]: e.target.checked })}
        className="mt-0.5 size-4 accent-blue-500"
      />
      <span>
        <span className="block text-xs font-medium text-zinc-100">{label}</span>
        <span className="block text-[10px] leading-snug text-zinc-400">{hint}</span>
      </span>
    </label>
  );

  return (
    <div ref={ref} className="pointer-events-auto absolute bottom-3 right-14 flex flex-col items-end gap-2">
      {open && (
        <div
          role="dialog"
          aria-label="Snapshot options"
          className="w-64 space-y-3 rounded-lg border border-zinc-600 bg-zinc-900/95 p-3 shadow-2xl backdrop-blur"
        >
          {option('cropToSensor', 'Crop to sensor', 'Only what is inside the frame lines. Off saves the whole viewport with the frame line and dimmed surround.')}
          {option('cameraInfo', 'Camera info', 'Camera, lens, field of view and distance, as shown in the viewport.')}
          <Button
            size="sm"
            className="w-full"
            onClick={() => {
              setOpen(false);
              void saveSnapshot();
            }}
          >
            <CameraIcon /> Save Snapshot…
          </Button>
          <p className="text-[10px] text-zinc-500">These choices are saved with the project.</p>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="Save a snapshot of the camera view as a PNG"
        className="flex items-center gap-2 rounded-md border border-zinc-600 bg-zinc-900/85 px-3 py-2 text-xs font-medium text-zinc-100 shadow-lg backdrop-blur transition-colors hover:border-zinc-400 hover:bg-zinc-800"
      >
        <CameraIcon className="size-4" />
        Snapshot
      </button>
    </div>
  );
}

/** Sensor frame lines, matte and camera HUD drawn over the viewport in Cine Mode. */
export function CineOverlay() {
  const camera = useApp((s) => s.camera);
  const cameras = useApp((s) => s.cameras);
  const showHelp = useApp((s) => s.showHelp);
  const screen = useActiveScreen();
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 1, height: 1 });

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setViewport({ width: Math.max(1, width), height: Math.max(1, height) });
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const target = useMemo(() => screenCentre(screen), [screen]);

  if (!camera.isCineMode) {
    return <div ref={containerRef} className="pointer-events-none absolute inset-0" />;
  }

  const preset = cameras.find((c) => c.id === camera.cameraBrand);
  const cameraName = preset ? `${preset.brand} ${preset.name}`.trim() : camera.cameraBrand;
  const modeName = preset?.modes.find((m) => m.id === camera.sensorMode)?.name ?? camera.sensorMode;
  const frame = frameSize(camera, viewport.width, viewport.height);
  // The hints sit under the frame. When the frame fills the viewport height there is no room
  // there, so the camera readout moves up to stay clear of them.
  const gapBelow = (viewport.height - frame.height) / 2;
  const hudBottom = showHelp ? Math.max(8, 60 - gapBelow) : 8;
  const corner = 'absolute h-4 w-4 border-red-500/80';

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
    >
      <div
        className="relative border-2 border-red-500"
        style={{ width: frame.width, height: frame.height, boxShadow: '0 0 0 100vmax rgba(0,0,0,0.3)' }}
      >
        <div className={`${corner} -left-0.5 -top-0.5 border-l-2 border-t-2`} />
        <div className={`${corner} -right-0.5 -top-0.5 border-r-2 border-t-2`} />
        <div className={`${corner} -bottom-0.5 -left-0.5 border-b-2 border-l-2`} />
        <div className={`${corner} -bottom-0.5 -right-0.5 border-b-2 border-r-2`} />

        <div className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 opacity-30">
          <div className="absolute left-0 top-1/2 h-px w-full bg-white" />
          <div className="absolute left-1/2 top-0 h-full w-px bg-white" />
        </div>

        <div
          className="absolute left-2 right-2 flex flex-col gap-0.5 text-zinc-300 [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]"
          style={{ bottom: hudBottom }}
        >
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-bold text-white">{cameraName}</span>
            <span className="text-[10px] opacity-80">{modeName}</span>
          </div>
          <div className="flex items-center gap-3 whitespace-nowrap font-mono text-[10px]">
            <span className="rounded border border-red-900 bg-red-900/60 px-1 text-red-100">{camera.focalLength}mm</span>
            <span className="opacity-80">
              FOV: {horizontalFov(camera).toFixed(1)}°H x {verticalFov(camera).toFixed(1)}°V
            </span>
            <span className="opacity-80">AR: {(camera.sensorWidth / camera.sensorHeight).toFixed(2)}:1</span>
            <span>
              {distanceTo(camera, target).toFixed(2)}m to centre of {screen.name}
            </span>
          </div>
        </div>
      </div>

      {showHelp && (
        <div className="absolute bottom-4 left-4 font-mono text-xs text-zinc-400 [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]">
          <p>Drag: Pan/Tilt | Shift+Drag: Truck/Pedestal | Wheel: Dolly | Alt+Wheel: Focal length</p>
          <p>WASD: Move | Q/E: Down/Up | Arrows: Pan/Tilt | Z/X: Focal | Shift: Fast | Alt: Fine</p>
        </div>
      )}

      <SnapshotControl />
    </div>
  );
}
