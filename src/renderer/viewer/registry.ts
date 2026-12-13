import type { Object3D } from 'three';

/**
 * Scene nodes of placeable things (screens and objects) by id, so the
 * move/rotate gizmo can attach to whichever one is selected.
 */
const nodes = new Map<string, Object3D>();
const listeners = new Set<() => void>();

const refs = new Map<string, (node: Object3D | null) => void>();

/** Stable ref callback for the node with this id. */
export const registerNode = (id: string) => {
  let ref = refs.get(id);
  if (!ref) {
    ref = (node) => {
      if (node) nodes.set(id, node);
      else nodes.delete(id);
      listeners.forEach((l) => l());
    };
    refs.set(id, ref);
  }
  return ref;
};

export const getNode = (id: string) => nodes.get(id) ?? null;

export const subscribeNodes = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
