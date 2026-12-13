import { Component, Suspense, useMemo, type ReactNode } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { assetUrl, type SceneObject } from '@shared/types';
import puckObj from '@/assets/Puck.obj?raw';
import { placementEuler } from '@/lib/geometry';
import { useApp } from '@/store';
import { registerNode } from './registry';

const clay = () =>
  new THREE.MeshStandardMaterial({ color: '#d4d4d8', roughness: 0.6, metalness: 0.1, flatShading: true });

function prepare(root: THREE.Object3D, override?: THREE.Material) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (override) child.material = override;
    } else if (child instanceof THREE.Line || child instanceof THREE.Points) {
      child.visible = false; // exporter artefacts (bounding boxes, curves)
    }
  });
  return root;
}

// --- Stand-in figure --------------------------------------------------------

let puckTemplate: THREE.Group | null | undefined;
function getPuck(): THREE.Group | null {
  if (puckTemplate === undefined) {
    try {
      puckTemplate = prepare(new OBJLoader().parse(puckObj), clay()) as THREE.Group;
    } catch (err) {
      console.warn('Failed to parse Puck.obj, using placeholder.', err);
      puckTemplate = null;
    }
  }
  return puckTemplate;
}

function Puck() {
  const puck = useMemo(() => getPuck()?.clone() ?? null, []);
  if (puck) return <primitive object={puck} />;
  return (
    <group>
      <mesh position={[0, 0.9, 0]} castShadow>
        <capsuleGeometry args={[0.25, 1.3, 4, 8]} />
        <meshStandardMaterial color="#d4d4d8" roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.7, 0]} castShadow>
        <sphereGeometry args={[0.2, 32, 32]} />
        <meshStandardMaterial color="#e4e4e7" roughness={0.3} />
      </mesh>
    </group>
  );
}

// --- Preset car -------------------------------------------------------------
// A generic mid-size saloon (4.7 m long, 1.85 m wide, 1.45 m high) for blocking
// and reflections checks. Its length runs along X, so it sits side-on to a
// camera looking down the Z axis; the nose points toward +X.

const CAR_WIDTH = 1.85;

function carShape(points: [number, number][]) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

function extrudeAcross(shape: THREE.Shape, width: number, bevel: number) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, -(width - bevel * 2) / 2);
  return geometry;
}

function Car() {
  const { body, cabin } = useMemo(() => {
    const bodyShape = carShape([
      [-2.33, 0.4], [-2.35, 0.72], [-2.2, 0.9], [-1.45, 0.96], [0.85, 0.94], [1.75, 0.84],
      [2.3, 0.7], [2.35, 0.45], [2.2, 0.28], [-2.2, 0.28],
    ]);
    const cabinShape = carShape([
      [-1.5, 0.93], [-0.95, 1.4], [0.15, 1.44], [0.95, 0.94],
    ]);
    return { body: extrudeAcross(bodyShape, CAR_WIDTH, 0.06), cabin: extrudeAcross(cabinShape, CAR_WIDTH - 0.28, 0.05) };
  }, []);

  const wheels: [number, number][] = [
    [-1.42, 1], [-1.42, -1], [1.42, 1], [1.42, -1],
  ];

  return (
    <group>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial color="#8a8f98" roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh geometry={cabin} castShadow>
        <meshStandardMaterial color="#111318" roughness={0.08} metalness={0.9} />
      </mesh>
      {wheels.map(([x, side]) => (
        <group key={`${x}:${side}`} position={[x, 0.34, side * (CAR_WIDTH / 2 - 0.13)]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.34, 0.34, 0.24, 28]} />
            <meshStandardMaterial color="#141414" roughness={0.9} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.2, 0.2, 0.25, 20]} />
            <meshStandardMaterial color="#b9bcc2" roughness={0.3} metalness={0.8} />
          </mesh>
        </group>
      ))}
      {/* Head and tail lights: tells you which way it faces */}
      <mesh position={[2.33, 0.68, 0]}>
        <boxGeometry args={[0.04, 0.1, CAR_WIDTH - 0.5]} />
        <meshBasicMaterial color="#f5f3e6" />
      </mesh>
      <mesh position={[-2.33, 0.76, 0]}>
        <boxGeometry args={[0.04, 0.08, CAR_WIDTH - 0.5]} />
        <meshBasicMaterial color="#c81e1e" />
      </mesh>
    </group>
  );
}

// --- Imported OBJ / FBX -----------------------------------------------------

function ObjModel({ url }: { url: string }) {
  const source = useLoader(OBJLoader, url);
  // OBJ files loaded without their .mtl have no usable materials: give them a neutral clay.
  const model = useMemo(() => prepare(source.clone(), clay()), [source]);
  return <primitive object={model} />;
}

function FbxModel({ url }: { url: string }) {
  const source = useLoader(FBXLoader, url);
  const model = useMemo(() => prepare(source.clone()), [source]);
  return <primitive object={model} />;
}

/** Shown while a model loads, and in place of one that cannot be read. */
const Proxy = ({ color }: { color: string }) => (
  <mesh position={[0, 0.5, 0]}>
    <boxGeometry args={[1, 1, 1]} />
    <meshBasicMaterial color={color} wireframe />
  </mesh>
);

class ModelBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('Could not load model', error);
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <Proxy color="#ef4444" /> : this.props.children;
  }
}

function ImportedModel({ path }: { path: string }) {
  const missing = useApp((s) => s.missing.includes(path));
  if (missing) return <Proxy color="#f59e0b" />;
  const url = assetUrl(path);
  return (
    <ModelBoundary resetKey={url}>
      <Suspense fallback={<Proxy color="#71717a" />}>
        {path.toLowerCase().endsWith('.fbx') ? <FbxModel url={url} /> : <ObjModel url={url} />}
      </Suspense>
    </ModelBoundary>
  );
}

// ---------------------------------------------------------------------------

function ObjectNode({ object }: { object: SceneObject }) {
  const select = useApp((s) => s.select);
  const grab = useApp((s) => s.grab);
  const isCineMode = useApp((s) => s.camera.isCineMode);
  if (!object.visible) return null;

  return (
    <group
      ref={registerNode(object.id)}
      position={[object.posX, object.posY, object.posZ]}
      rotation={placementEuler(object)}
      scale={object.scale}
      onClick={(e) => {
        if (isCineMode || e.delta > 4) return;
        e.stopPropagation();
        select({ kind: 'object', id: object.id });
      }}
      onDoubleClick={(e) => {
        if (isCineMode) return;
        e.stopPropagation();
        grab('object', object.id);
      }}
    >
      {object.kind === 'puck' ? <Puck /> : object.kind === 'car' ? <Car /> : object.path ? <ImportedModel path={object.path} /> : null}
    </group>
  );
}

export function SceneObjects() {
  const objects = useApp((s) => s.objects);
  return (
    <>
      {objects.map((o) => (
        <ObjectNode key={o.id} object={o} />
      ))}
    </>
  );
}
