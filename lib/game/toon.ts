import * as THREE from 'three';
import { fbm } from './fx/world';

/**
 * Realistic material helpers. (File name kept for import stability.)
 * Every model material is a MeshStandardMaterial that shares a tileable
 * procedural grime albedo + normal map so surfaces read as worn, weathered
 * real-world materials rather than flat CG colours.
 */

let grimeMap: THREE.CanvasTexture | null = null;
let grimeNormal: THREE.CanvasTexture | null = null;
let grimeRough: THREE.CanvasTexture | null = null;

function makeGrime(): void {
  if (grimeMap) return;
  const S = 256;
  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = S;
  const actx = albedo.getContext('2d')!;
  const aImg = actx.createImageData(S, S);
  const rough = document.createElement('canvas');
  rough.width = rough.height = S;
  const rctx = rough.getContext('2d')!;
  const rImg = rctx.createImageData(S, S);
  const height = new Float32Array(S * S);

  // Tileable noise: bilinear blend of four offset samples
  const tile = (x: number, y: number, f: number): number => {
    const u = x / S;
    const v = y / S;
    const a = fbm(u * f, v * f);
    const b = fbm((u - 1) * f, v * f);
    const c = fbm(u * f, (v - 1) * f);
    const d = fbm((u - 1) * f, (v - 1) * f);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const coarse = tile(x, y, 6);
      const fine = tile(x, y, 28);
      const speck = Math.random();
      height[i] = coarse * 0.6 + fine * 0.4;
      let g = 0.8 + fine * 0.18 + coarse * 0.12;
      if (coarse < 0.35) g -= (0.35 - coarse) * 0.5;
      if (speck > 0.985) g -= 0.15;
      const v = Math.max(0, Math.min(255, g * 230));
      aImg.data[i * 4] = v;
      aImg.data[i * 4 + 1] = v * 0.98;
      aImg.data[i * 4 + 2] = v * 0.94;
      aImg.data[i * 4 + 3] = 255;
      const r = Math.max(0, Math.min(255, (0.65 + (1 - fine) * 0.3 - (coarse < 0.35 ? 0.1 : 0)) * 255));
      rImg.data[i * 4] = r;
      rImg.data[i * 4 + 1] = r;
      rImg.data[i * 4 + 2] = r;
      rImg.data[i * 4 + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  const normal = document.createElement('canvas');
  normal.width = normal.height = S;
  const nctx = normal.getContext('2d')!;
  const nImg = nctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const hl = height[y * S + ((x - 1 + S) % S)];
      const hr = height[y * S + ((x + 1) % S)];
      const hu = height[((y - 1 + S) % S) * S + x];
      const hd = height[((y + 1) % S) * S + x];
      const nx = (hl - hr) * 3;
      const ny = (hu - hd) * 3;
      const len = Math.hypot(nx, ny, 1);
      nImg.data[i * 4] = ((nx / len) * 0.5 + 0.5) * 255;
      nImg.data[i * 4 + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      nImg.data[i * 4 + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      nImg.data[i * 4 + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);

  const mk = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  grimeMap = mk(albedo, true);
  grimeNormal = mk(normal, false);
  grimeRough = mk(rough, false);
}

export function getGrime(): { map: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture } {
  makeGrime();
  return { map: grimeMap!, normal: grimeNormal!, rough: grimeRough! };
}

type MatParams = THREE.MeshStandardMaterialParameters & { clean?: boolean };

/** Weathered PBR material (legacy name kept: used across all model builders). */
export function toonMat(params: MatParams = {}): THREE.MeshStandardMaterial {
  const { clean, map, ...rest } = params;
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.82,
    metalness: 0.05,
    ...rest,
  });
  const hasEmissive = (params.emissiveIntensity ?? 0) > 0.9;
  if (map && map.userData.flatColor === undefined) {
    m.map = map;
  } else {
    if (map && map.userData.flatColor !== undefined) {
      const flat = new THREE.Color(map.userData.flatColor as number);
      if (params.color !== undefined) flat.multiply(new THREE.Color(params.color as THREE.ColorRepresentation)).multiplyScalar(1.6);
      m.color.copy(flat);
    }
    if (!clean && !hasEmissive && !params.transparent) {
      const g = getGrime();
      m.map = g.map;
      m.normalMap = g.normal;
      m.normalScale.set(0.6, 0.6);
      m.roughnessMap = g.rough;
    }
  }
  return m;
}

export const pbrMat = toonMat;

/** Outlines are disabled in the realistic art direction (kept as no-ops). */
export function addOutline(mesh: THREE.Mesh, _thickness?: number, _hex?: number): THREE.Mesh {
  return mesh;
}

export function outlineHierarchy(_root: THREE.Object3D, _thickness?: number, _hex?: number): void {
  // no-op
}
