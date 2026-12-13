import { useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  Environment,
  GizmoHelper,
  GizmoViewport,
  Grid,
  Lightformer,
  OrbitControls,
  PerspectiveCamera,
} from '@react-three/drei';
import { CircleHelp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useApp } from '@/store';
import { CineCamera, TripodControls } from './CameraRig';
import { CineOverlay } from './CineOverlay';
import { PlacementGizmo } from './PlacementGizmo';
import { SceneObjects } from './SceneObjects';
import { ScreenModel } from './ScreenModel';
import { SnapshotBridge } from './snapshot';

/** W / E switch the gizmo between move and rotate; Escape puts it away. */
function useGizmoShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { camera, selection, activeScreenId, setGizmoMode, grab, select, selectJoint } = useApp.getState();
      if (camera.isCineMode) return;
      if (e.code === 'Escape') {
        select(null);
        selectJoint(null);
      } else if (e.code === 'KeyW' || e.code === 'KeyE') {
        // With nothing picked up yet, the shortcut puts the gizmo on the active screen.
        if (!selection) grab('screen', activeScreenId);
        setGizmoMode(e.code === 'KeyW' ? 'translate' : 'rotate');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function Viewer({ fullBleed = false }: { fullBleed?: boolean }) {
  const isCineMode = useApp((s) => s.camera.isCineMode);
  const screenIds = useApp((s) => s.screens.map((sc) => sc.id).join('|'));
  const hasSelection = useApp((s) => s.selection !== null);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const showHelp = useApp((s) => s.showHelp);
  const toggleHelp = useApp((s) => s.toggleHelp);
  const jointMode = useApp((s) => s.screens.find((sc) => sc.id === s.activeScreenId)?.curveMode === 'individual');
  useGizmoShortcuts();

  return (
    <div
      className={cn(
        'relative h-full w-full overflow-hidden bg-zinc-900',
        !fullBleed && 'rounded-lg border border-zinc-800 shadow-2xl',
      )}
      // Clicking into the viewport takes focus out of side-panel fields so shortcuts work.
      onPointerDownCapture={() => {
        const el = document.activeElement;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.blur();
      }}
    >
      <CineOverlay />

      <Canvas
        shadows
        dpr={[1, 2]}
        onPointerMissed={(e) => {
          if (e.type !== 'click') return;
          const { selectJoint, select } = useApp.getState();
          selectJoint(null);
          select(null);
        }}
      >
        {isCineMode ? (
          <>
            <CineCamera />
            <TripodControls />
          </>
        ) : (
          <>
            <PerspectiveCamera makeDefault position={[0, 2, 8]} fov={50} near={0.05} far={2000} />
            <OrbitControls makeDefault minPolarAngle={0} maxPolarAngle={Math.PI / 1.5} target={[0, 1.5, 0]} />
          </>
        )}

        {screenIds.split('|').map((id) => (
          <ScreenModel key={id} id={id} />
        ))}
        <SceneObjects />
        <PlacementGizmo />
        <SnapshotBridge />
        <Grid infiniteGrid fadeDistance={40} sectionColor="#4f4f4f" cellColor="#333" position={[0, -0.01, 0]} />

        <ambientLight intensity={0.5} />
        <pointLight position={[10, 10, 10]} intensity={1} decay={0} castShadow />
        <pointLight position={[-10, 10, -5]} intensity={0.5} decay={0} color="#444" />

        {/* Procedural studio environment for reflections: nothing is downloaded at runtime. */}
        <Environment resolution={256}>
          <color attach="background" args={['#101012']} />
          <Lightformer form="rect" intensity={3} position={[0, 8, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
          <Lightformer form="rect" intensity={1.5} position={[-8, 3, 4]} rotation={[0, Math.PI / 2, 0]} scale={[10, 4, 1]} />
          <Lightformer form="rect" intensity={1.5} position={[8, 3, 4]} rotation={[0, -Math.PI / 2, 0]} scale={[10, 4, 1]} />
          <Lightformer form="rect" intensity={1} position={[0, 3, 10]} rotation={[0, Math.PI, 0]} scale={[12, 4, 1]} />
        </Environment>

        {!isCineMode && (
          <GizmoHelper alignment="bottom-right" margin={[80, 104]}>
            <GizmoViewport axisColors={['#ef4444', '#22c55e', '#3b82f6']} labelColor="white" />
          </GizmoHelper>
        )}
      </Canvas>

      <button
        type="button"
        onClick={toggleHelp}
        aria-pressed={showHelp}
        aria-label={showHelp ? 'Hide navigation help' : 'Show navigation help'}
        title={showHelp ? 'Hide navigation help (F1)' : 'Show navigation help (F1)'}
        className={cn(
          'absolute bottom-3 right-3 z-20 flex size-9 items-center justify-center rounded-md border shadow-lg backdrop-blur transition-colors',
          showHelp
            ? 'border-blue-500/60 bg-blue-500/15 text-blue-300 hover:bg-blue-500/25'
            : 'border-zinc-600 bg-zinc-900/85 text-zinc-400 hover:border-zinc-400 hover:text-zinc-100',
        )}
      >
        <CircleHelp className="size-4" />
      </button>

      {!isCineMode && showHelp && (
        <div className="pointer-events-none absolute bottom-4 left-4 font-mono text-xs text-zinc-500">
          <p>LMB: Rotate | RMB: Pan | Wheel: Zoom | Click: Select | Double-click or W / E: Move / Rotate</p>
          {hasSelection && (
            <p className="mt-1 text-blue-400">
              Gizmo: {gizmoMode === 'translate' ? 'Move' : 'Rotate'} — W move, E rotate, Esc done
            </p>
          )}
          {jointMode && !hasSelection && <p className="mt-1 text-blue-400">Select joints (bars) to adjust angles</p>}
        </div>
      )}
    </div>
  );
}
