import * as THREE from 'three';

/** Tiled surface variation with no external imagery or geographic information. */
export function surfaceGrain(repeatX: number, repeatY: number, contrast: number): THREE.DataTexture {
  const size = 128;
  const rgba = new Uint8Array(size * size * 4);
  let seed = 22171;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = x * 2 * Math.PI / size;
      const v = y * 2 * Math.PI / size;
      const variation = 0.50 + 0.23 * Math.sin(3 * u + 2 * v) * Math.cos(2 * u - 3 * v);
      const shade = 255 - contrast * (variation + (seed / 4294967296 - 0.5) * 0.44);
      const index = (y * size + x) * 4;
      rgba[index] = rgba[index + 1] = rgba[index + 2] = shade;
      rgba[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(rgba, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
