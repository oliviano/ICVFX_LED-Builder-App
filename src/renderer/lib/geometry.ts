import * as THREE from 'three';
import type { Placement, Screen } from '@shared/types';

/** The subset of a screen that determines its mesh (in the screen's own space). */
export type WallShape = Pick<
  Screen,
  | 'columns'
  | 'rows'
  | 'tileWidth'
  | 'tileHeight'
  | 'curveMode'
  | 'curveAngle'
  | 'curveAngles'
  | 'originX'
  | 'originY'
>;

interface WallTransforms {
  /** Centre-bottom of each column, in screen space. */
  colMatrices: THREE.Matrix4[];
  /** Hinge between column i and i+1, in screen space. */
  jointMatrices: THREE.Matrix4[];
}

const jointAngleRad = (config: WallShape, joint: number) => {
  const deg = config.curveMode === 'individual' ? config.curveAngles?.[joint] : config.curveAngle;
  // Positive angles are concave (wrap toward the viewer at +Z), which is a negative rotation about Y.
  return typeof deg === 'number' && Number.isFinite(deg) ? (-deg * Math.PI) / 180 : 0;
};

/**
 * Lays the columns out as a hinged chain, then re-bases everything so the
 * chosen origin point sits at (0,0,0) with the wall facing +Z there.
 */
export const calculateWallTransforms = (config: WallShape): WallTransforms => {
  const columns = Math.max(1, config.columns || 1);
  const rows = Math.max(1, config.rows || 1);
  const tw = (config.tileWidth || 500) / 1000;
  const height = (rows * (config.tileHeight || 500)) / 1000;

  const chainCols: THREE.Matrix4[] = [];
  const chainJoints: THREE.Matrix4[] = [];
  const T = (x: number, y = 0) => new THREE.Matrix4().makeTranslation(x, y, 0);

  let edge = new THREE.Matrix4(); // left edge of column 0
  let rightEnd = new THREE.Matrix4();
  for (let c = 0; c < columns; c++) {
    chainCols.push(edge.clone().multiply(T(tw / 2)));
    const joint = edge.clone().multiply(T(tw));
    if (c < columns - 1) chainJoints.push(joint);
    else rightEnd = joint;
    edge = joint.clone().multiply(new THREE.Matrix4().makeRotationY(jointAngleRad(config, c)));
  }

  // Frame of the origin point, expressed in chain space.
  let origin: THREE.Matrix4;
  if (config.originX === 'left') {
    origin = new THREE.Matrix4();
  } else if (config.originX === 'right') {
    origin = rightEnd.clone();
  } else if (columns % 2 === 1) {
    origin = chainCols[Math.floor(columns / 2)].clone();
  } else {
    // Even column count: the origin is the middle hinge, facing the bisector of its two columns.
    const mid = columns / 2;
    origin = chainCols[mid]
      .clone()
      .multiply(T(-tw / 2))
      .multiply(new THREE.Matrix4().makeRotationY(-jointAngleRad(config, mid - 1) / 2));
  }
  if (config.originY === 'center') origin.multiply(T(0, height / 2));
  else if (config.originY === 'top') origin.multiply(T(0, height));

  const inverse = origin.invert();
  return {
    colMatrices: chainCols.map((m) => inverse.clone().multiply(m)),
    jointMatrices: chainJoints.map((m) => inverse.clone().multiply(m)),
  };
};

/** One quad per tile, UVs spanning 0-1 across the whole screen. */
export const generateWallGeometry = (config: WallShape): THREE.BufferGeometry => {
  const columns = Math.max(1, config.columns || 1);
  const rows = Math.max(1, config.rows || 1);
  const tw = (config.tileWidth || 500) / 1000;
  const th = (config.tileHeight || 500) / 1000;
  const { colMatrices } = calculateWallTransforms(config);

  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const v = new THREE.Vector3();
  let offset = 0;

  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < rows; r++) {
      const y0 = r * th;
      const corners: [number, number][] = [
        [-tw / 2, y0],
        [tw / 2, y0],
        [tw / 2, y0 + th],
        [-tw / 2, y0 + th],
      ];
      for (const [x, y] of corners) {
        v.set(x, y, 0).applyMatrix4(colMatrices[c]);
        vertices.push(v.x, v.y, v.z);
      }
      const u0 = c / columns;
      const u1 = (c + 1) / columns;
      const v0 = r / rows;
      const v1 = (r + 1) / rows;
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      offset += 4;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

/** Line segments along every tile edge of a wall geometry (4 vertices per tile). */
export const generateSeamGeometry = (wall: THREE.BufferGeometry): THREE.BufferGeometry => {
  const pos = wall.getAttribute('position');
  const lines: number[] = [];
  for (let i = 0; i < pos.count; i += 4) {
    for (let e = 0; e < 4; e++) {
      const a = i + e;
      const b = i + ((e + 1) % 4);
      lines.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return geometry;
};

/** Line segments around the outside edge of a wall geometry (tiles are stored column by column, bottom to top). */
export const generateOutlineGeometry = (wall: THREE.BufferGeometry, columns: number, rows: number): THREE.BufferGeometry => {
  const pos = wall.getAttribute('position');
  const lines: number[] = [];
  const edge = (tile: number, a: number, b: number) => {
    const i = tile * 4;
    lines.push(pos.getX(i + a), pos.getY(i + a), pos.getZ(i + a), pos.getX(i + b), pos.getY(i + b), pos.getZ(i + b));
  };
  // Corner order within a tile: 0 bottom-left, 1 bottom-right, 2 top-right, 3 top-left.
  for (let c = 0; c < columns; c++) {
    edge(c * rows, 0, 1);
    edge(c * rows + rows - 1, 3, 2);
  }
  for (let r = 0; r < rows; r++) {
    edge(r, 0, 3);
    edge((columns - 1) * rows + r, 1, 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return geometry;
};

/** World transform for a placement: translate, then yaw (Y), tilt (X), roll (Z). */
export const placementMatrix = (p: Placement, scale = 1): THREE.Matrix4 => {
  const rad = THREE.MathUtils.degToRad;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(p.posX, p.posY, p.posZ),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(p.rotX), rad(p.rotY), rad(p.rotZ), 'YXZ')),
    new THREE.Vector3(scale, scale, scale),
  );
};

export const placementEuler = (p: Placement): [number, number, number, 'YXZ'] => {
  const rad = THREE.MathUtils.degToRad;
  return [rad(p.rotX), rad(p.rotY), rad(p.rotZ), 'YXZ'];
};

/** Centre of a screen's surface in world space. */
export const screenCentre = (screen: Screen): THREE.Vector3 => {
  const geometry = generateWallGeometry(screen);
  geometry.computeBoundingBox();
  const centre = geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(placementMatrix(screen));
  geometry.dispose();
  return centre;
};

const objName = (name: string) => name.trim().replace(/[^A-Za-z0-9_.-]+/g, '_') || 'Screen';

/**
 * Wavefront OBJ of the given screens (metres, Y-up), one quad per tile with UVs.
 * Screens are written where they stand in the scene, unless `atOrigin` is set: then each is
 * written unplaced, with its origin point at 0,0,0 and facing +Z.
 */
export const generateScreensOBJ = (screens: Screen[], { atOrigin = false } = {}): string => {
  const f = (n: number) => n.toFixed(6);
  let out = '# LED Builder Export\n# Units: metres, Y-up\n';
  let base = 0;

  for (const screen of screens) {
    const geometry = generateWallGeometry(screen);
    if (!atOrigin) geometry.applyMatrix4(placementMatrix(screen));
    const pos = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const nrm = geometry.getAttribute('normal');
    const tiles = pos.count / 4;

    out += `\no ${objName(screen.name)}_${screen.columns}x${screen.rows}\n`;
    for (let i = 0; i < pos.count; i++) out += `v ${f(pos.getX(i))} ${f(pos.getY(i))} ${f(pos.getZ(i))}\n`;
    for (let i = 0; i < uv.count; i++) out += `vt ${f(uv.getX(i))} ${f(uv.getY(i))}\n`;
    for (let i = 0; i < nrm.count; i++) out += `vn ${f(nrm.getX(i))} ${f(nrm.getY(i))} ${f(nrm.getZ(i))}\n`;
    out += `# ${tiles} tiles (quads)\ns off\n`;
    for (let t = 0; t < tiles; t++) {
      const a = base + t * 4 + 1;
      out += `f ${a}/${a}/${a} ${a + 1}/${a + 1}/${a + 1} ${a + 2}/${a + 2}/${a + 2} ${a + 3}/${a + 3}/${a + 3}\n`;
    }
    base += pos.count;
    geometry.dispose();
  }
  return out;
};
