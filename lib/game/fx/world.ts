import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BEACH_START_Z,
  COAST_ROAD_Z,
  PAD_HALF,
  ROAD_HALF_WIDTH,
  SHORE_Z,
  SIDE_ROAD_HALF_WIDTH,
} from '../worldConfig';

export { SHORE_Z };

// ---------- Noise ----------
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
export function fbm(x: number, z: number): number {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.15;
}

// Deterministic RNG so the world is identical every visit
function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Terrain height: flat combat zone, rolling hills and mountains beyond, beach sloping under the surf. */
export function terrainHeight(x: number, z: number): number {
  const ox = Math.max(0, Math.abs(x) - 165);
  const oz = Math.max(0, -180 - z);
  const out = Math.min(1, Math.hypot(ox, oz) / 70);
  let h = out * (fbm(x * 0.012, z * 0.012) * 38 + 2);
  // Distant mountain range to the north
  const ridge = THREE.MathUtils.smoothstep(-z, 330, 520);
  h += ridge * (fbm(x * 0.006 + 3, z * 0.006) * 140 + 30);
  // Gentle micro-relief inside the combat zone (kept tiny so the ground plane raycast stays exact)
  if (z > SHORE_Z - 8) h -= (z - (SHORE_Z - 8)) * 0.12;
  return Math.max(h, -6);
}

export function isOnRoadOrPad(x: number, z: number, margin: number): boolean {
  if (Math.abs(x) < PAD_HALF + margin && Math.abs(z) < PAD_HALF + margin) return true;
  if (Math.abs(x) < ROAD_HALF_WIDTH + margin && z < -PAD_HALF + 1 && z > -640) return true; // north highway
  if (Math.abs(z) < SIDE_ROAD_HALF_WIDTH + margin && Math.abs(x) > PAD_HALF - 1 && Math.abs(x) < 700) return true; // E/W
  if (Math.abs(z - COAST_ROAD_Z) < SIDE_ROAD_HALF_WIDTH + margin && Math.abs(x) < 700) return true; // coast road
  if (Math.abs(x) < SIDE_ROAD_HALF_WIDTH + margin && z > PAD_HALF - 1 && z < COAST_ROAD_Z) return true; // base -> coast
  return false;
}

/** Procedural ground detail: grass/dirt micro-variation, tiles every few metres. */
function createGroundDetailTexture(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const rnd = mulberry(7);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const u = x / S;
      const v = y / S;
      // Tileable blend of noise
      const n = (fbm(u * 16, v * 16) * (1 - u) + fbm((u - 1) * 16, v * 16) * u) * (1 - v) +
        (fbm(u * 16, (v - 1) * 16) * (1 - u) + fbm((u - 1) * 16, (v - 1) * 16) * u) * v;
      const g = 0.78 + n * 0.3 + (rnd() - 0.5) * 0.12;
      img.data[i] = Math.min(255, g * 225);
      img.data[i + 1] = Math.min(255, g * 230);
      img.data[i + 2] = Math.min(255, g * 215);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Blade strokes
  for (let k = 0; k < 2600; k++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const l = 2 + rnd() * 5;
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,230,0.12)' : 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 2, y - l);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Large vertex-coloured terrain with detail texture (grass -> rock -> sand -> wet sand). */
export function createTerrain(groundHex: number, sandHex: number, grimeNormal: THREE.Texture): THREE.Mesh {
  const W = 1400;
  const D = 860;
  const geo = new THREE.PlaneGeometry(W, D, 280, 172);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -D / 2 + 210);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(groundHex);
  const grassLight = grass.clone().offsetHSL(0.03, -0.05, 0.06);
  const grassDark = grass.clone().offsetHSL(-0.01, -0.05, -0.08);
  const dry = new THREE.Color(0x9a8f5a);
  const dirt = new THREE.Color(0x6e5a42);
  const rock = new THREE.Color(0x77736b);
  const snow = new THREE.Color(0xe8ecef);
  const sand = new THREE.Color(sandHex);
  const wetSand = sand.clone().offsetHSL(0, -0.05, -0.2);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const n = fbm(x * 0.03, z * 0.03);
    const n2 = vnoise(x * 0.2, z * 0.2);
    c.copy(grassDark).lerp(grassLight, THREE.MathUtils.smoothstep(n, 0.3, 0.75));
    c.lerp(dry, THREE.MathUtils.smoothstep(fbm(x * 0.012 + 5, z * 0.012), 0.55, 0.8) * 0.6);
    // Trampled dirt along roads and around the deck
    if (isOnRoadOrPad(x, z, 3) && !isOnRoadOrPad(x, z, 0)) c.lerp(dirt, 0.4 + n2 * 0.3);
    // Steep slopes become rock, the high peaks get snow
    const slope = 1 - nrm.getY(i);
    c.lerp(rock, THREE.MathUtils.smoothstep(slope, 0.15, 0.4));
    c.lerp(snow, THREE.MathUtils.smoothstep(y, 120, 150));
    // Beach
    const sandT = THREE.MathUtils.smoothstep(z, BEACH_START_Z - 2 + n2 * 3, BEACH_START_Z + 3 + n2 * 3);
    c.lerp(sand, sandT);
    c.lerp(wetSand, THREE.MathUtils.smoothstep(z, SHORE_Z - 4, SHORE_Z));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const detail = createGroundDetailTexture();
  detail.repeat.set(W / 7, D / 7);
  const normal = grimeNormal.clone();
  normal.needsUpdate = true;
  normal.repeat.set(W / 5, D / 5);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detail,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.96,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** Shared wind uniform for every swaying instanced plant. */
export const windUniforms = { uWindTime: { value: 0 } };

function windify(mat: THREE.Material, strength: number, heightRef = 1): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 ip = vec2(0.0);
        #endif
        float sway = sin(uWindTime * 1.4 + ip.x * 0.08 + ip.y * 0.06) * 0.6 + sin(uWindTime * 2.7 + ip.x * 0.3) * 0.2;
        float hk = max(position.y, 0.0) / ${heightRef.toFixed(2)};
        transformed.x += sway * ${strength.toFixed(3)} * hk * hk;
        transformed.z += sway * ${(strength * 0.5).toFixed(3)} * hk * hk;`
      );
  };
}

/** Dense swaying grass across the combat zone. */
export function createFoliage(groundHex: number): THREE.Group {
  const group = new THREE.Group();
  const rnd = mulberry(42);

  // Grass clump: five thin tapered blades
  const pos: number[] = [];
  const col: number[] = [];
  for (let b = 0; b < 5; b++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.12;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const w = 0.07;
    const h = 0.3 + rnd() * 0.3;
    const lean = (rnd() - 0.5) * 0.25;
    const px = Math.cos(a + Math.PI / 2) * w;
    const pz = Math.sin(a + Math.PI / 2) * w;
    // Both windings so FrontSide renders both faces with an upward normal (no back-face darkening)
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + lean, h, bz + lean * 0.4);
    pos.push(bx + px, 0, bz + pz, bx - px, 0, bz - pz, bx + lean, h, bz + lean * 0.4);
    col.push(0.75, 0.75, 0.7, 0.75, 0.75, 0.7, 1.25, 1.25, 1.05);
    col.push(0.75, 0.75, 0.7, 0.75, 0.75, 0.7, 1.25, 1.25, 1.05);
  }
  const tuftGeo = new THREE.BufferGeometry();
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tuftGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nrm = new Float32Array((pos.length / 3) * 3);
  for (let i = 0; i < nrm.length; i += 3) nrm[i + 1] = 1;
  tuftGeo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));

  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.FrontSide, roughness: 0.9 });
  windify(grassMat, 0.18, 0.6);

  const COUNT = 52000;
  const grass = new THREE.InstancedMesh(tuftGeo, grassMat, COUNT);
  grass.receiveShadow = false;
  const dummy = new THREE.Object3D();
  const base = new THREE.Color(groundHex);
  const c = new THREE.Color();
  let placed = 0;
  let guard = 0;
  while (placed < COUNT && guard < COUNT * 5) {
    guard++;
    const x = (rnd() - 0.5) * 380;
    const z = -200 + rnd() * (BEACH_START_Z + 198);
    if (isOnRoadOrPad(x, z, 0.8)) continue;
    if (fbm(x * 0.06, z * 0.06) < 0.33 + rnd() * 0.25) continue;
    dummy.position.set(x, terrainHeight(x, z), z);
    dummy.rotation.set(0, rnd() * Math.PI, 0);
    const s = 0.8 + rnd() * 1.1;
    dummy.scale.set(s, s * (0.8 + rnd() * 0.7), s);
    dummy.updateMatrix();
    grass.setMatrixAt(placed, dummy.matrix);
    c.copy(base).offsetHSL((rnd() - 0.5) * 0.05, -0.02, 0.04 + (rnd() - 0.4) * 0.08);
    if (rnd() < 0.15) c.lerp(new THREE.Color(0xa59a64), 0.5);
    grass.setColorAt(placed, c);
    placed++;
  }
  grass.count = placed;
  group.add(grass);
  return group;
}

/** Displaced icosphere for organic canopy/rock shapes. */
function lumpy(r: number, detail: number, amount: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 0.9 + seed, v.z * 0.9 + v.y * 0.7) - 0.5;
    v.multiplyScalar(1 + n * amount);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Instanced forests (broadleaf + conifer, or palms on tropical coasts) and boulders. */
export function createForests(palmCoast: boolean): THREE.Group {
  const group = new THREE.Group();
  const rnd = mulberry(1234);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4e3d2e, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: false });
  windify(leafMat, 0.12, 8);
  const needleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  windify(needleMat, 0.08, 10);

  // Broadleaf
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.32, 4.4, 7).translate(0, 2.2, 0);
  const crownGeo = mergeGeometries([
    lumpy(2.2, 1, 0.45, 1).translate(0, 5.4, 0),
    lumpy(1.7, 1, 0.5, 2).translate(1.2, 4.6, 0.4),
    lumpy(1.6, 1, 0.5, 3).translate(-1.1, 4.8, -0.5),
    lumpy(1.4, 1, 0.5, 4).translate(0.2, 6.6, -0.3),
  ]);
  // Conifer
  const pTrunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 3, 6).translate(0, 1.5, 0);
  const pineGeo = mergeGeometries([
    new THREE.ConeGeometry(2.4, 3.6, 9).translate(0, 3.6, 0),
    new THREE.ConeGeometry(1.9, 3.2, 9).translate(0, 5.4, 0),
    new THREE.ConeGeometry(1.3, 2.8, 9).translate(0, 7.1, 0),
    new THREE.ConeGeometry(0.7, 2.0, 8).translate(0, 8.6, 0),
  ]);

  const MAXB = 1800;
  const MAXP = 1600;
  const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, MAXB);
  const crowns = new THREE.InstancedMesh(crownGeo, leafMat, MAXB);
  const pTrunks = new THREE.InstancedMesh(pTrunkGeo, barkMat, MAXP);
  const pines = new THREE.InstancedMesh(pineGeo, needleMat, MAXP);
  let nb = 0;
  let np = 0;

  const ok = (x: number, z: number): boolean => {
    if (isOnRoadOrPad(x, z, 6)) return false;
    if (z > BEACH_START_Z - 6) return false;
    // Keep the inner battlefield fairly open so fights stay readable
    const r = Math.hypot(x, z);
    if (r < 55) return false;
    // Forest clusters
    const density = fbm(x * 0.018 + 11, z * 0.018 - 4);
    return density > (r < 140 ? 0.6 : 0.5);
  };

  let guard = 0;
  while ((nb < MAXB || np < MAXP) && guard < 60000) {
    guard++;
    const x = (rnd() - 0.5) * 1100;
    const z = -560 + rnd() * (BEACH_START_Z + 550);
    if (!ok(x, z)) continue;
    const y = terrainHeight(x, z) - 0.2;
    const conifer = z < -200 || fbm(x * 0.01, z * 0.01) > 0.55 || y > 30;
    const s = 0.8 + rnd() * 0.9;
    dummy.position.set(x, y, z);
    dummy.rotation.set((rnd() - 0.5) * 0.08, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.08);
    dummy.scale.set(s, s * (0.85 + rnd() * 0.35), s);
    dummy.updateMatrix();
    if (conifer && np < MAXP) {
      pTrunks.setMatrixAt(np, dummy.matrix);
      pines.setMatrixAt(np, dummy.matrix);
      pines.setColorAt(np, c.setHSL(0.31 + rnd() * 0.04, 0.32, 0.14 + rnd() * 0.06));
      np++;
    } else if (!conifer && nb < MAXB) {
      trunks.setMatrixAt(nb, dummy.matrix);
      crowns.setMatrixAt(nb, dummy.matrix);
      crowns.setColorAt(nb, c.setHSL(0.22 + rnd() * 0.07, 0.38, 0.2 + rnd() * 0.08));
      nb++;
    }
  }
  trunks.count = crowns.count = nb;
  pTrunks.count = pines.count = np;
  [trunks, crowns, pTrunks, pines].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  // Palms along the beach on tropical coasts
  if (palmCoast) {
    const frond = new THREE.PlaneGeometry(0.9, 3.4, 1, 4);
    const fp = frond.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const yy = fp.getY(i) + 1.7;
      fp.setXYZ(i, fp.getX(i) * (1 - yy / 4), -yy * yy * 0.12, yy);
    }
    const fronds: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 8; k++) {
      fronds.push(frond.clone().rotateY((k / 8) * Math.PI * 2).translate(0, 7.2, 0));
    }
    const palmCrown = mergeGeometries(fronds);
    palmCrown.computeVertexNormals();
    const palmTrunk = new THREE.CylinderGeometry(0.16, 0.28, 7.4, 7, 6).translate(0, 3.7, 0);
    const tp = palmTrunk.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tp.count; i++) {
      const yy = tp.getY(i);
      tp.setX(i, tp.getX(i) + yy * yy * 0.012);
    }
    palmTrunk.computeVertexNormals();
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x4d7a35, roughness: 0.8, side: THREE.DoubleSide });
    windify(frondMat, 0.25, 8);
    const PALMS = 160;
    const pt = new THREE.InstancedMesh(palmTrunk, new THREE.MeshStandardMaterial({ color: 0x7a664c, roughness: 0.95 }), PALMS);
    const pc = new THREE.InstancedMesh(palmCrown, frondMat, PALMS);
    let n = 0;
    while (n < PALMS) {
      const x = (rnd() - 0.5) * 700;
      const z = BEACH_START_Z - 14 + rnd() * 18;
      if (isOnRoadOrPad(x, z, 3) || Math.abs(x) < 12) continue;
      const s = 0.85 + rnd() * 0.4;
      dummy.position.set(x, terrainHeight(x, z) - 0.1, z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      pt.setMatrixAt(n, dummy.matrix);
      pc.setMatrixAt(n, dummy.matrix);
      n++;
    }
    [pt, pc].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    });
  }

  // Boulders
  const rockGeo = lumpy(1, 1, 0.5, 9);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x86827a, roughness: 0.92 });
  const ROCKS = 420;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
  let nr = 0;
  guard = 0;
  while (nr < ROCKS && guard < 20000) {
    guard++;
    const x = (rnd() - 0.5) * 1000;
    const z = -520 + rnd() * (SHORE_Z + 530);
    if (isOnRoadOrPad(x, z, 4) || Math.hypot(x, z) < 35) continue;
    const big = Math.hypot(x, z) > 180;
    const s = (big ? 2 + rnd() * 6 : 0.5 + rnd() * 1.6);
    dummy.position.set(x, terrainHeight(x, z) + s * 0.15, z);
    dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    dummy.scale.set(s, s * (0.5 + rnd() * 0.4), s * (0.8 + rnd() * 0.5));
    dummy.updateMatrix();
    rocks.setMatrixAt(nr, dummy.matrix);
    rocks.setColorAt(nr, c.setHSL(0.08, 0.05, 0.42 + rnd() * 0.14));
    nr++;
  }
  rocks.count = nr;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);

  return group;
}

/** Abandoned civilian world: wrecked cars, ruined houses, utility poles, barriers, fence, towers. */
export function createProps(mat: (p: THREE.MeshStandardMaterialParameters) => THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const rnd = mulberry(99);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = group): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // --- Wrecked cars on the road shoulders ---
  const carColors = [0x6b2b25, 0x2d3e57, 0x8a8a82, 0x3f4a3a, 0x7a6a4a, 0x1f1f22, 0xb8b4a8];
  const glass = mat({ color: 0x1b2228, roughness: 0.15, metalness: 0.3 });
  const tyre = mat({ color: 0x1a1a1a, roughness: 0.9 });
  const carBody = new THREE.BoxGeometry(1.9, 0.75, 4.3);
  const carCab = new THREE.BoxGeometry(1.7, 0.6, 2.1);
  const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12).rotateZ(Math.PI / 2);
  const spawnCar = (x: number, z: number, ry: number): void => {
    const car = new THREE.Group();
    car.position.set(x, 0, z);
    car.rotation.y = ry;
    car.rotation.z = (rnd() - 0.5) * 0.08;
    const paint = mat({ color: carColors[Math.floor(rnd() * carColors.length)], roughness: 0.55, metalness: 0.35 });
    add(carBody, paint, 0, 0.72, 0, 0, car);
    add(carCab, glass, 0, 1.38, -0.2, 0, car);
    [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]].forEach(([wx, wz]) => {
      if (rnd() < 0.85) add(wheel, tyre, wx, 0.36, wz, 0, car);
    });
    group.add(car);
  };
  for (let i = 0; i < 16; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    spawnCar(side * (ROAD_HALF_WIDTH + 1.5 + rnd() * 2), -40 - rnd() * 200, (rnd() - 0.5) * 0.8 + (rnd() < 0.5 ? Math.PI : 0));
  }
  for (let i = 0; i < 12; i++) {
    const sx = rnd() < 0.5 ? -1 : 1;
    spawnCar(sx * (35 + rnd() * 140), (rnd() < 0.5 ? -1 : 1) * (SIDE_ROAD_HALF_WIDTH + 1.6), Math.PI / 2 + (rnd() - 0.5) * 0.7);
  }
  for (let i = 0; i < 10; i++) {
    spawnCar((rnd() - 0.5) * 300, COAST_ROAD_Z + (rnd() < 0.5 ? -1 : 1) * 4.5, Math.PI / 2 + (rnd() - 0.5) * 0.6);
  }

  // --- Ruined houses in two abandoned neighbourhoods ---
  const plaster = [0xcfc6b4, 0xb7ab94, 0x9f9a8f, 0xd6cdb9, 0x8d8679];
  const roofMat = mat({ color: 0x5a3b30, roughness: 0.85 });
  const darkWin = mat({ color: 0x14171a, roughness: 0.3, metalness: 0.2 });
  const wood = mat({ color: 0x5c4632, roughness: 0.9 });
  const spawnHouse = (x: number, z: number, ry: number): void => {
    const w = 8 + rnd() * 5;
    const d = 7 + rnd() * 4;
    const h = 3.6 + (rnd() < 0.3 ? 3.2 : 0);
    const house = new THREE.Group();
    house.position.set(x, terrainHeight(x, z), z);
    house.rotation.y = ry;
    const wall = mat({ color: plaster[Math.floor(rnd() * plaster.length)], roughness: 0.92 });
    add(new THREE.BoxGeometry(w, h, d), wall, 0, h / 2, 0, 0, house);
    const ruined = rnd() < 0.35;
    if (!ruined) {
      const roof = add(new THREE.ConeGeometry(Math.hypot(w, d) * 0.55, 2.6, 4, 1), roofMat, 0, h + 1.3, 0, Math.PI / 4, house);
      roof.scale.set(w / Math.hypot(w, d) * 1.4, 1, d / Math.hypot(w, d) * 1.4);
    } else {
      // Collapsed roof beams + rubble
      for (let k = 0; k < 4; k++) {
        const beam = add(new THREE.BoxGeometry(0.2, 0.2, d * 0.9), wood, -w / 2 + 1 + k * (w - 2) / 3, h - 0.4 - rnd() * 1.6, 0, 0, house);
        beam.rotation.x = (rnd() - 0.5) * 0.7;
      }
      for (let k = 0; k < 6; k++) {
        add(new THREE.BoxGeometry(0.6 + rnd(), 0.3 + rnd() * 0.5, 0.6 + rnd()), wall, (rnd() - 0.5) * (w + 3), 0.25, (rnd() - 0.5) * (d + 3), rnd() * 3, house);
      }
    }
    // Windows + door on the long faces
    const floors = h > 5 ? 2 : 1;
    for (let f = 0; f < floors; f++) {
      for (let k = -1; k <= 1; k += 2) {
        add(new THREE.BoxGeometry(1.2, 1.1, 0.1), darkWin, k * w * 0.28, 1.8 + f * 3.1, d / 2 + 0.02, 0, house);
        add(new THREE.BoxGeometry(1.2, 1.1, 0.1), darkWin, k * w * 0.28, 1.8 + f * 3.1, -d / 2 - 0.02, 0, house);
      }
    }
    add(new THREE.BoxGeometry(1.1, 2.1, 0.12), wood, 0, 1.05, d / 2 + 0.03, 0, house);
    group.add(house);
  };
  const neighbourhoods: [number, number][] = [[-100, -85], [100, -90], [-120, 18 + 18], [115, 30]];
  neighbourhoods.forEach(([cx, cz]) => {
    for (let i = 0; i < 7; i++) {
      const x = cx + (rnd() - 0.5) * 60;
      const z = cz + (rnd() - 0.5) * 40;
      if (isOnRoadOrPad(x, z, 8)) continue;
      spawnHouse(x, z, Math.round(rnd() * 4) * (Math.PI / 2) + (rnd() - 0.5) * 0.2);
    }
  });

  // --- Utility poles with sagging lines along the highway and coast road ---
  const poleMat = mat({ color: 0x5a4a38, roughness: 0.95 });
  const poleGeo = new THREE.CylinderGeometry(0.13, 0.17, 9, 7).translate(0, 4.5, 0);
  const armGeo = new THREE.BoxGeometry(2.2, 0.14, 0.14);
  const wirePts: THREE.Vector3[] = [];
  const line = (points: [number, number][]): void => {
    for (let i = 0; i < points.length; i++) {
      const [px, pz] = points[i];
      const y0 = terrainHeight(px, pz);
      add(poleGeo, poleMat, px, y0, pz);
      add(armGeo, poleMat, px, y0 + 8.4, pz, i > 0 ? Math.atan2(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) + Math.PI / 2 : 0);
      if (i > 0) {
        const [qx, qz] = points[i - 1];
        const yq = terrainHeight(qx, qz);
        for (let s = 0; s < 8; s++) {
          const t0 = s / 8;
          const t1 = (s + 1) / 8;
          const sag = (t: number): number => -Math.sin(t * Math.PI) * 0.9;
          wirePts.push(
            new THREE.Vector3(qx + (px - qx) * t0, yq + (y0 - yq) * t0 + 8.4 + sag(t0), qz + (pz - qz) * t0),
            new THREE.Vector3(qx + (px - qx) * t1, yq + (y0 - yq) * t1 + 8.4 + sag(t1), qz + (pz - qz) * t1)
          );
        }
      }
    }
  };
  const hw: [number, number][] = [];
  for (let z = -30; z > -560; z -= 28) hw.push([ROAD_HALF_WIDTH + 3, z]);
  line(hw);
  const cr: [number, number][] = [];
  for (let x = -320; x <= 320; x += 30) cr.push([x, COAST_ROAD_Z - 6]);
  line(cr);
  group.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(wirePts),
      new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.7 })
    )
  );

  // --- Concrete jersey barriers channelling the approaches ---
  const jersey = new THREE.BoxGeometry(3, 0.9, 0.6);
  const concrete = mat({ color: 0x9d9a92, roughness: 0.95 });
  const gate = PAD_HALF + 10;
  [
    [-ROAD_HALF_WIDTH - 2.2, -gate, Math.PI / 2], [ROAD_HALF_WIDTH + 2.2, -gate, Math.PI / 2],
    [-gate, -SIDE_ROAD_HALF_WIDTH - 2.2, 0], [-gate, SIDE_ROAD_HALF_WIDTH + 2.2, 0],
    [gate, -SIDE_ROAD_HALF_WIDTH - 2.2, 0], [gate, SIDE_ROAD_HALF_WIDTH + 2.2, 0],
  ].forEach(([x, z, r]) => add(jersey, concrete, x, 0.45, z, r));

  // --- Chain-link perimeter fence around the base (gaps for the roads) ---
  const fenceR = PAD_HALF + 12;
  const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0);
  const metal = mat({ color: 0x77797a, roughness: 0.5, metalness: 0.7 });
  const meshTex = makeChainLinkTexture();
  const fenceMat = new THREE.MeshStandardMaterial({
    map: meshTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.5,
    metalness: 0.6,
    color: 0xaaaaaa,
  });
  const panelGeo = new THREE.PlaneGeometry(4, 2.4).translate(0, 1.3, 0);
  for (let side = 0; side < 4; side++) {
    for (let t = -fenceR; t < fenceR; t += 4) {
      const mid = t + 2;
      if (Math.abs(mid) < 8) continue; // road gap
      let x = 0;
      let z = 0;
      let ry = 0;
      if (side === 0) { x = mid; z = -fenceR; }
      if (side === 1) { x = mid; z = fenceR; }
      if (side === 2) { x = -fenceR; z = mid; ry = Math.PI / 2; }
      if (side === 3) { x = fenceR; z = mid; ry = Math.PI / 2; }
      const panel = add(panelGeo, fenceMat, x, 0, z, ry);
      panel.castShadow = true;
      const px = side < 2 ? t : x;
      const pz = side < 2 ? z : t;
      add(postGeo, metal, px, 0, pz);
    }
  }
  // Wooden guard towers at the fence corners
  const towerMat = mat({ color: 0x6b5238, roughness: 0.9 });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const tx = sx * (fenceR + 2);
    const tz = sz * (fenceR + 2);
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      add(new THREE.BoxGeometry(0.22, 6, 0.22), towerMat, tx + lx * 1.2, 3, tz + lz * 1.2);
    }
    add(new THREE.BoxGeometry(3.2, 0.25, 3.2), towerMat, tx, 6, tz);
    add(new THREE.BoxGeometry(3.2, 1.1, 0.12), towerMat, tx, 6.6, tz + 1.55);
    add(new THREE.BoxGeometry(3.2, 1.1, 0.12), towerMat, tx, 6.6, tz - 1.55);
    add(new THREE.ConeGeometry(2.6, 1.4, 4).rotateY(Math.PI / 4), roofMat, tx, 8.2, tz);
  });

  // --- Water tower ---
  const wt = new THREE.Group();
  wt.position.set(48, 0, -52);
  for (const [lx, lz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) add(new THREE.CylinderGeometry(0.18, 0.22, 14, 6).translate(0, 7, 0), metal, lx, 0, lz, 0, wt);
  add(new THREE.CylinderGeometry(3.6, 3.6, 5, 16), mat({ color: 0xbfc3c2, roughness: 0.5, metalness: 0.5 }), 0, 16.5, 0, 0, wt);
  add(new THREE.ConeGeometry(3.8, 1.8, 16), mat({ color: 0x8c3b30, roughness: 0.6, metalness: 0.4 }), 0, 19.9, 0, 0, wt);
  group.add(wt);

  return group;
}

function makeChainLinkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.strokeStyle = 'rgba(210,210,210,1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = -64; i < 128; i += 16) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 64, 64);
    ctx.moveTo(i + 64, 0);
    ctx.lineTo(i, 64);
  }
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Weathered concrete slabs aligned with the 4m build grid. */
export function createPadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rnd = mulberry(5);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = fbm(x * 0.03, y * 0.03);
      const g = 150 + n * 40 + (rnd() - 0.5) * 18;
      img.data[i] = g;
      img.data[i + 1] = g * 0.985;
      img.data[i + 2] = g * 0.95;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Oil stains
  for (let k = 0; k < 4; k++) {
    const gx = rnd() * size;
    const gy = rnd() * size;
    const r = 10 + rnd() * 30;
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    grad.addColorStop(0, 'rgba(40,35,30,0.25)');
    grad.addColorStop(1, 'rgba(40,35,30,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  // Expansion joints
  ctx.fillStyle = 'rgba(45,42,38,0.85)';
  ctx.fillRect(0, 0, size, 3);
  ctx.fillRect(0, 0, 3, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Worn asphalt with faded lane markings. */
export function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 128;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const rnd = mulberry(3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const n = fbm(x * 0.05, y * 0.05);
      const g = 52 + n * 22 + (rnd() - 0.5) * 20;
      img.data[i] = g;
      img.data[i + 1] = g;
      img.data[i + 2] = g * 1.04;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = 'rgba(220,220,210,0.55)';
  ctx.fillRect(5, 0, 4, H);
  ctx.fillRect(W - 9, 0, 4, H);
  ctx.fillStyle = 'rgba(214,170,60,0.6)';
  ctx.fillRect(W / 2 - 3, 30, 6, 100);
  // Patches + cracks
  for (let k = 0; k < 5; k++) {
    ctx.fillStyle = `rgba(20,20,20,${0.15 + rnd() * 0.2})`;
    ctx.fillRect(rnd() * W, rnd() * H, 10 + rnd() * 30, 6 + rnd() * 20);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** White radial glow used for fake light pools on the ground. */
export function createGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
