import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { assetUrl, type SceneObject } from '@shared/types';
import carObj from '@/assets/Car.obj?raw';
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

// --- Base colour --------------------------------------------------------------

export const DEFAULT_COLORS = { puck: '#d4d4d8', car: '#8a8f98', model: '#d4d4d8' } as const;

/** Gives every mesh under `root` one material of its own, so its colour can change per object. */
function useClay(root: THREE.Object3D | null, color: string) {
  const material = useMemo(() => clay(), []);
  useLayoutEffect(() => {
    root?.traverse((child) => {
      if (child instanceof THREE.Mesh) child.material = material;
    });
  }, [root, material]);
  useLayoutEffect(() => {
    material.color.set(color);
  }, [material, color]);
  useEffect(() => () => material.dispose(), [material]);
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

function Puck({ color }: { color?: string }) {
  const tint = color ?? DEFAULT_COLORS.puck;
  const puck = useMemo(() => getPuck()?.clone() ?? null, []);
  useClay(puck, tint);
  if (puck) return <primitive object={puck} />;
  return (
    <group>
      <mesh position={[0, 0.9, 0]} castShadow>
        <capsuleGeometry args={[0.25, 1.3, 4, 8]} />
        <meshStandardMaterial color={tint} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.7, 0]} castShadow>
        <sphereGeometry args={[0.2, 32, 32]} />
        <meshStandardMaterial color={tint} roughness={0.3} />
      </mesh>
    </group>
  );
}

// --- Preset car -------------------------------------------------------------
// An SUV (about 5.0 m long, 2.3 m wide across the mirrors, 1.66 m high), modelled in metres
// and standing on the floor. The file's nose points along +Z; it is turned so the car sits
// side-on to a camera looking down the Z axis, nose toward +X.

type PartLook = { color: string; roughness: number; metalness: number; opacity?: number };

/** Looks for the parts of Car.obj, matched against each part's name. First match wins. */
const CAR_PARTS: [RegExp, PartLook][] = [
  [/Glass/i, { color: '#0b0d10', roughness: 0.05, metalness: 0.9 }],
  [/Tire/i, { color: '#111111', roughness: 0.95, metalness: 0 }],
  [/Rim|BrakeDisc|Badges/i, { color: '#c4c7cc', roughness: 0.25, metalness: 0.9 }],
  [/Caliper/i, { color: '#7a1414', roughness: 0.5, metalness: 0.3 }],
  [/LightCluster/i, { color: '#e9e6dc', roughness: 0.15, metalness: 0.4 }],
  [/LicensePlate/i, { color: '#e4e4e7', roughness: 0.6, metalness: 0 }],
  [/Interior/i, { color: '#1c1c1f', roughness: 0.9, metalness: 0 }],
  [/Grille|Plastic|Chassis/i, { color: '#151517', roughness: 0.6, metalness: 0.2 }],
];
const isPaint = (name: string) => /Paint/i.test(name);
const paintMaterial = () => new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.7 });

let carTemplate: THREE.Group | null | undefined;
function getCar(): THREE.Group | null {
  if (carTemplate === undefined) {
    try {
      const root = prepare(new OBJLoader().parse(carObj)) as THREE.Group;
      const shared = CAR_PARTS.map(([, look]) => new THREE.MeshStandardMaterial(look));
      const fallback = new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.6, metalness: 0.2 });
      root.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        if (isPaint(child.name)) return void (child.userData.paint = true);
        const i = CAR_PARTS.findIndex(([pattern]) => pattern.test(child.name));
        child.material = i >= 0 ? shared[i] : fallback;
      });
      root.rotation.y = Math.PI / 2;
      carTemplate = root;
    } catch (err) {
      console.warn('Failed to parse Car.obj, using placeholder.', err);
      carTemplate = null;
    }
  }
  return carTemplate;
}

function Car({ color }: { color?: string }) {
  const tint = color ?? DEFAULT_COLORS.car;
  const car = useMemo(() => getCar()?.clone() ?? null, []);
  const paint = useMemo(() => paintMaterial(), []);
  useLayoutEffect(() => {
    car?.traverse((child) => {
      if (child instanceof THREE.Mesh && child.userData.paint) child.material = paint;
    });
  }, [car, paint]);
  useLayoutEffect(() => {
    paint.color.set(tint);
  }, [paint, tint]);
  useEffect(() => () => paint.dispose(), [paint]);

  if (car) return <primitive object={car} />;
  return (
    <mesh position={[0, 0.8, 0]} castShadow>
      <boxGeometry args={[5, 1.6, 2]} />
      <meshStandardMaterial color={tint} roughness={0.3} metalness={0.7} />
    </mesh>
  );
}

// --- Imported OBJ / FBX -----------------------------------------------------

function ObjModel({ url, color }: { url: string; color?: string }) {
  const source = useLoader(OBJLoader, url);
  // OBJ files loaded without their .mtl have no usable materials: give them a neutral clay.
  const model = useMemo(() => prepare(source.clone()), [source]);
  useClay(model, color ?? DEFAULT_COLORS.model);
  return <primitive object={model} />;
}

function FbxModel({ url, color }: { url: string; color?: string }) {
  const source = useLoader(FBXLoader, url);
  // FBX files carry their own materials. Each object gets its own copies so a base colour
  // can be applied to one without changing the others, and taken off again.
  const { model, materials } = useMemo(() => {
    const root = prepare(source.clone());
    const copies: { material: THREE.Material & { color: THREE.Color }; original: THREE.Color }[] = [];
    const copy = (m: THREE.Material) => {
      const c = m.clone();
      if ('color' in c && c.color instanceof THREE.Color) {
        copies.push({ material: c as THREE.Material & { color: THREE.Color }, original: c.color.clone() });
      }
      return c;
    };
    root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = Array.isArray(child.material) ? child.material.map(copy) : copy(child.material);
      }
    });
    return { model: root, materials: copies };
  }, [source]);
  useLayoutEffect(() => {
    for (const { material, original } of materials) {
      if (color) material.color.set(color);
      else material.color.copy(original);
    }
  }, [materials, color]);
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

function ImportedModel({ path, color }: { path: string; color?: string }) {
  const missing = useApp((s) => s.missing.includes(path));
  // The loader caches by URL, so the file's modified time is part of it: picking, dropping or relinking a
  // file that was re-exported to the same path loads the new version instead of the one already in memory.
  const url = assetUrl(path, useApp((s) => s.modified[path]));
  const isFbx = path.toLowerCase().endsWith('.fbx');
  const loaded = useRef<{ url: string; isFbx: boolean } | null>(null);
  useEffect(() => {
    const previous = loaded.current;
    if (previous && previous.url !== url) {
      if (previous.isFbx) useLoader.clear(FBXLoader, previous.url);
      else useLoader.clear(OBJLoader, previous.url);
    }
    loaded.current = { url, isFbx };
  }, [url, isFbx]);
  if (missing) return <Proxy color="#f59e0b" />;
  return (
    <ModelBoundary resetKey={url}>
      <Suspense fallback={<Proxy color="#71717a" />}>
        {isFbx ? <FbxModel url={url} color={color} /> : <ObjModel url={url} color={color} />}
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
      {object.kind === 'puck' ? (
        <Puck color={object.color} />
      ) : object.kind === 'car' ? (
        <Car color={object.color} />
      ) : object.path ? (
        <ImportedModel path={object.path} color={object.color} />
      ) : null}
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
