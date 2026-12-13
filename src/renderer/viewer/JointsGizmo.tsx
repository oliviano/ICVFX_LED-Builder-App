import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { NumberField } from '@/components/NumberField';
import { calculateWallTransforms } from '@/lib/geometry';
import type { Screen } from '@shared/types';
import { useApp } from '@/store';

/** Clickable hinge bars for editing individual joint angles. Rendered inside the screen's own space. */
export function JointsGizmo({ screen: shape }: { screen: Screen }) {
  const isCineMode = useApp((s) => s.camera.isCineMode);
  const capturing = useApp((s) => s.capturing);
  const selected = useApp((s) => s.selectedJoint);
  const selectJoint = useApp((s) => s.selectJoint);
  const setJointAngle = useApp((s) => s.setJointAngle);

  const joints = useMemo(() => {
    const pos = new THREE.Vector3();
    const rot = new THREE.Euler();
    return calculateWallTransforms(shape).jointMatrices.map((matrix, i) => {
      pos.setFromMatrixPosition(matrix);
      rot.setFromRotationMatrix(matrix, 'YXZ');
      return {
        id: i,
        position: [pos.x || 0, pos.y || 0, pos.z || 0] as [number, number, number],
        rotationY: rot.y || 0,
      };
    });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [
    shape.columns,
    shape.rows,
    shape.tileWidth,
    shape.tileHeight,
    shape.curveMode,
    shape.curveAngle,
    shape.curveAngles,
    shape.originX,
    shape.originY,
  ]);

  if (shape.curveMode !== 'individual' || isCineMode || capturing) return null;

  const wallHeight = (shape.rows * shape.tileHeight) / 1000;

  return (
    <group>
      {joints.map((joint) => {
        const isSelected = selected === joint.id;
        const angle = shape.curveAngles[joint.id] ?? 0;
        return (
          <group key={joint.id} position={joint.position} rotation={[0, joint.rotationY, 0]}>
            <mesh
              position={[0, wallHeight / 2, 0]}
              onClick={(e) => {
                e.stopPropagation();
                selectJoint(joint.id);
              }}
              onPointerOver={() => {
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <cylinderGeometry args={[0.04, 0.04, wallHeight, 12]} />
              <meshBasicMaterial
                color={isSelected ? '#3b82f6' : '#52525b'}
                transparent
                opacity={isSelected ? 0.8 : 0.5}
                depthTest={false}
              />
            </mesh>

            {isSelected && (
              <>
                <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.1, 0.15, 32]} />
                  <meshBasicMaterial color="#3b82f6" side={THREE.DoubleSide} transparent opacity={0.8} />
                </mesh>

                <Html position={[0, wallHeight + 0.3, 0]} center zIndexRange={[100, 0]}>
                  <div
                    className="pointer-events-auto flex min-w-[100px] flex-col gap-1 rounded-lg border border-zinc-700 bg-zinc-900/90 p-2 shadow-xl backdrop-blur"
                    onPointerDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Joint {joint.id + 1}</div>
                    <div className="flex items-center gap-2 border-t border-zinc-700/50 pt-1">
                      <NumberField
                        aria-label={`Joint ${joint.id + 1} angle`}
                        step={1}
                        value={angle}
                        onCommit={(v) => setJointAngle(joint.id, v)}
                        className="border-0 bg-transparent p-0 text-right text-sm font-bold text-blue-400"
                      />
                      <span className="text-xs text-zinc-500">°</span>
                    </div>
                  </div>
                </Html>
              </>
            )}
          </group>
        );
      })}
    </group>
  );
}
