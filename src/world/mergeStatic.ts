import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Mark something that moves, so mergeStatic leaves it (and everything inside it) alone. */
export function keepMoving<T extends THREE.Object3D>(object: T): T {
  object.userData.moving = true;
  return object;
}

/**
 * Bake plain, unmoving meshes under `root` into one mesh per look. Far fewer draw calls, same picture.
 * Named, textured, transparent and moving objects are kept as they are.
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const batches = new Map<string, { material: THREE.MeshStandardMaterial; cast: boolean; receive: boolean; parts: THREE.BufferGeometry[] }>();
  const merged: THREE.Mesh[] = [];

  const visit = (object: THREE.Object3D): void => {
    if (object !== root && (object.userData.moving || !object.visible)) return;
    object.children.forEach(visit);
    if (!(object instanceof THREE.Mesh) || object.name || object.children.length) return;
    const material = object.material as THREE.MeshStandardMaterial;
    if (Array.isArray(material) || material.type !== 'MeshStandardMaterial' || material.transparent || material.map) return;
    const key = [
      material.color.getHexString(), material.emissive.getHexString(), material.emissiveIntensity, material.roughness,
      material.metalness, material.side, material.vertexColors, object.castShadow, object.receiveShadow,
    ].join();
    let batch = batches.get(key);
    if (!batch) batches.set(key, (batch = { material, cast: object.castShadow, receive: object.receiveShadow, parts: [] }));
    const source = object.geometry as THREE.BufferGeometry;
    const part = source.index ? source.toNonIndexed() : source.clone();
    part.applyMatrix4(toRoot.clone().multiply(object.matrixWorld));
    batch.parts.push(part);
    merged.push(object);
  };
  visit(root);

  for (const { material, cast, receive, parts } of batches.values()) {
    const geometry = mergeGeometries(parts);
    if (!geometry) throw new Error('mergeStatic: geometries with different attributes');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    root.add(mesh);
  }
  for (const mesh of merged) mesh.removeFromParent();
}
