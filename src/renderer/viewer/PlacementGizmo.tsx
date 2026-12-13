import { useSyncExternalStore } from 'react';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { useApp } from '@/store';
import { getNode, subscribeNodes } from './registry';

const round = (v: number, places: number) => {
  const f = 10 ** places;
  return Math.round(v * f) / f || 0;
};

/** Move / rotate handles on the selected screen or object (orbit view only). */
export function PlacementGizmo() {
  const selection = useApp((s) => s.selection);
  const mode = useApp((s) => s.gizmoMode);
  const isCineMode = useApp((s) => s.camera.isCineMode);
  const capturing = useApp((s) => s.capturing);
  const placeSelection = useApp((s) => s.placeSelection);
  const node = useSyncExternalStore(subscribeNodes, () => (selection ? getNode(selection.id) : null));

  if (!selection || !node || isCineMode || capturing) return null;

  return (
    <TransformControls
      object={node}
      mode={mode}
      size={0.9}
      translationSnap={null}
      rotationSnap={null}
      onObjectChange={() => {
        // The node is the source of truth while dragging; mirror it into the project.
        const e = new THREE.Euler().setFromQuaternion(node.quaternion, 'YXZ');
        const deg = THREE.MathUtils.radToDeg;
        placeSelection({
          posX: round(node.position.x, 3),
          posY: round(node.position.y, 3),
          posZ: round(node.position.z, 3),
          rotX: round(deg(e.x), 2),
          rotY: round(deg(e.y), 2),
          rotZ: round(deg(e.z), 2),
        });
      }}
    />
  );
}
