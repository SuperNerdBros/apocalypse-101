import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toonMat } from './toon';
import { UnitRole, ZombieType } from './types';
import type { AnimatedRigHandles, BuiltModel } from './models';

/**
 * Realistic-proportion infantry and infected. (File name kept for import
 * stability.) ~1.8m tall humans built from capsules and bevelled boxes with
 * weathered PBR materials, articulated at hips and shoulders.
 */

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
export function rbox(w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry {
  return cached(`rb_${w}_${h}_${d}_${r}`, () =>
    new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001))
  );
}
function cap(r: number, len: number): THREE.BufferGeometry {
  return cached(`cap_${r}_${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 10));
}
function cyl(rt: number, rb: number, h: number, seg = 10): THREE.BufferGeometry {
  return cached(`cy_${rt}_${rb}_${h}_${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}
function sph(r: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  return cached(`sp_${r}_${sx}_${sy}_${sz}`, () => new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz));
}
function dome(r: number): THREE.BufferGeometry {
  return cached(`dome_${r}`, () => new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
}

function part(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  hit?: THREE.Mesh[],
  shadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  if (hit) hit.push(m);
  parent.add(m);
  return m;
}

function pivot(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// IR-tape / armband colours so squad roles stay readable from the command view
const ROLE_ACCENT: Record<string, number> = {
  [UnitRole.RIFLEMAN]: 0x3b9ae1,
  [UnitRole.BREACHER]: 0xd9642b,
  [UnitRole.ENGINEER]: 0xd8b234,
  [UnitRole.MARKSMAN]: 0x5fae63,
};
const SKIN: Record<string, number> = {
  [UnitRole.RIFLEMAN]: 0xc99a7a,
  [UnitRole.BREACHER]: 0x7a5038,
  [UnitRole.ENGINEER]: 0xe0b896,
  [UnitRole.MARKSMAN]: 0xa8765a,
};

function buildRifle(parent: THREE.Object3D, role: UnitRole, hit: THREE.Mesh[]): THREE.Object3D {
  const metal = toonMat({ color: 0x24272b, roughness: 0.45, metalness: 0.6 });
  const polymer = toonMat({ color: 0x2f2e2a, roughness: 0.7 });
  const tan = toonMat({ color: 0x8b7a5a, roughness: 0.75 });
  const gun = pivot(parent, 0.1, 1.3, 0.22);

  let len = 0.78;
  if (role === UnitRole.MARKSMAN) len = 1.1;
  if (role === UnitRole.BREACHER) len = 0.82;
  if (role === UnitRole.ENGINEER) len = 0.95;

  // Receiver + handguard
  part(gun, rbox(0.055, 0.09, len * 0.45, 0.01), role === UnitRole.MARKSMAN ? tan : metal, 0, 0, len * 0.18, hit);
  part(gun, rbox(0.06, 0.07, len * 0.32, 0.01), polymer, 0, -0.005, len * 0.52, hit);
  // Barrel
  const barrel = part(gun, cyl(0.014, 0.014, len * 0.32, 8), metal, 0, 0.005, len * 0.8);
  barrel.rotation.x = Math.PI / 2;
  // Stock
  part(gun, rbox(0.05, 0.1, 0.24, 0.015), polymer, 0, -0.03, -0.14, hit);
  // Grip + magazine
  const grip = part(gun, rbox(0.04, 0.1, 0.05, 0.01), polymer, 0, -0.08, 0.04);
  grip.rotation.x = -0.3;
  if (role === UnitRole.ENGINEER) {
    part(gun, rbox(0.12, 0.1, 0.12, 0.01), tan, 0.04, -0.09, 0.2); // SAW ammo box
    const bip = part(gun, cyl(0.008, 0.008, 0.2, 6), metal, 0, -0.1, len * 0.7);
    bip.rotation.x = 0.3;
  } else if (role === UnitRole.BREACHER) {
    const tube = part(gun, cyl(0.02, 0.02, len * 0.45, 8), metal, 0, -0.04, len * 0.55);
    tube.rotation.x = Math.PI / 2;
  } else {
    const mag = part(gun, rbox(0.035, 0.14, 0.06, 0.008), polymer, 0, -0.1, 0.16);
    mag.rotation.x = 0.2;
  }
  // Optic
  if (role === UnitRole.MARKSMAN) {
    const scope = part(gun, cyl(0.025, 0.025, 0.3, 10), metal, 0, 0.075, len * 0.2);
    scope.rotation.x = Math.PI / 2;
  } else {
    part(gun, rbox(0.04, 0.05, 0.08, 0.008), metal, 0, 0.07, len * 0.18);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, len * 0.97);
  gun.add(muzzle);
  return muzzle;
}

/** ~1.8m soldier in combat uniform, plate carrier, helmet and role-specific weapon. */
export function buildChibiRecruit(role: UnitRole): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };
  const accent = ROLE_ACCENT[role] ?? 0x3b9ae1;

  const uniform = toonMat({ color: role === UnitRole.MARKSMAN ? 0x55573e : 0x6e6a50, roughness: 0.92 });
  const carrier = toonMat({ color: 0x5c5843, roughness: 0.9 });
  const gear = toonMat({ color: 0x4a4636, roughness: 0.9 });
  const boots = toonMat({ color: 0x3d3328, roughness: 0.85 });
  const skin = toonMat({ color: SKIN[role] ?? 0xc99a7a, roughness: 0.6 });
  const helmetMat = toonMat({ color: 0x5f5c46, roughness: 0.7 });
  const accentMat = toonMat({ color: accent, roughness: 0.6, clean: true, emissive: accent, emissiveIntensity: 0.25 });
  const glove = toonMat({ color: 0x2e2b25, roughness: 0.8 });

  // Legs: pivot at the hip so stride rotation swings the whole leg
  const leftLeg = pivot(group, -0.11, 0.94, 0);
  const rightLeg = pivot(group, 0.11, 0.94, 0);
  [leftLeg, rightLeg].forEach((leg) => {
    part(leg, cap(0.085, 0.3), uniform, 0, -0.24, 0, hitMeshes);
    part(leg, cap(0.07, 0.3), uniform, 0, -0.6, 0.01, hitMeshes);
    part(leg, rbox(0.13, 0.12, 0.27, 0.03), boots, 0, -0.88, 0.04, hitMeshes);
    part(leg, rbox(0.11, 0.09, 0.07, 0.02), gear, 0, -0.42, 0.06); // knee pad
  });

  const body = pivot(group, 0, 0, 0);
  part(body, rbox(0.34, 0.16, 0.22, 0.04), uniform, 0, 0.98, 0, hitMeshes); // pelvis
  part(body, rbox(0.36, 0.06, 0.24, 0.02), gear, 0, 1.05, 0); // belt
  part(body, rbox(0.36, 0.46, 0.22, 0.06), uniform, 0, 1.3, 0, hitMeshes); // torso
  part(body, rbox(0.4, 0.34, 0.28, 0.03), carrier, 0, 1.3, 0.01, hitMeshes); // plate carrier
  for (let i = -1; i <= 1; i++) part(body, rbox(0.09, 0.12, 0.06, 0.01), gear, i * 0.11, 1.2, 0.17); // mag pouches
  part(body, rbox(0.3, 0.36, 0.16, 0.03), gear, 0, 1.33, -0.21, hitMeshes); // assault pack
  part(body, cyl(0.05, 0.06, 0.08), skin, 0, 1.55, 0); // neck

  // Head + helmet
  const head = pivot(body, 0, 1.68, 0.01);
  part(head, sph(0.11, 0.95, 1.12, 1.05), skin, 0, 0, 0, hitMeshes);
  part(head, rbox(0.1, 0.02, 0.02, 0.005), toonMat({ color: 0x2b2420, clean: true }), 0, 0.03, 0.105); // brow/eyes shadow line
  const helm = part(head, dome(0.145), helmetMat, 0, 0.02, -0.005, hitMeshes);
  helm.scale.set(1, 0.95, 1.08);
  part(head, rbox(0.29, 0.03, 0.31, 0.01), accentMat, 0, 0.045, -0.005); // IR band in role colour
  part(head, rbox(0.06, 0.05, 0.03, 0.01), gear, 0, 0.1, 0.14); // NVG mount
  if (role === UnitRole.ENGINEER) {
    part(head, rbox(0.2, 0.05, 0.05, 0.015), toonMat({ color: 0x2a2d30, roughness: 0.3, metalness: 0.4 }), 0, 0.1, 0.12);
  }

  // Arms: shoulder pivots, held in a low-ready rifle carry
  const rArm = pivot(body, 0.23, 1.46, 0);
  const rUpper = part(rArm, cap(0.06, 0.2), uniform, 0, -0.15, 0.03, hitMeshes);
  rUpper.rotation.x = 0.3;
  const rFore = part(rArm, cap(0.05, 0.2), uniform, -0.05, -0.24, 0.2, hitMeshes);
  rFore.rotation.x = Math.PI / 2 - 0.2;
  part(rArm, sph(0.045), glove, -0.1, -0.2, 0.32);
  part(rArm, rbox(0.13, 0.05, 0.13, 0.01), accentMat, 0, -0.05, 0); // armband
  const lArm = pivot(body, -0.23, 1.46, 0);
  const lUpper = part(lArm, cap(0.06, 0.2), uniform, 0.03, -0.14, 0.06, hitMeshes);
  lUpper.rotation.x = 0.55;
  const lFore = part(lArm, cap(0.05, 0.22), uniform, 0.12, -0.2, 0.3, hitMeshes);
  lFore.rotation.set(Math.PI / 2 - 0.1, 0, -0.5);
  part(lArm, sph(0.045), glove, 0.23, -0.16, 0.46);

  const muzzle = buildRifle(body, role, hitMeshes);

  handles.leftLeg = leftLeg;
  handles.rightLeg = rightLeg;
  handles.body = body;
  handles.head = head;
  handles.muzzlePoint = muzzle;
  return { group, handles };
}

interface InfectedStyle {
  scale: number;
  skin: number;
  shirt: number;
  pants: number;
  eye: number;
  bulk: number;
}

const STYLES: Record<ZombieType, InfectedStyle> = {
  [ZombieType.SHAMBLER]: { scale: 1.0, skin: 0x8c917a, shirt: 0x4b5566, pants: 0x3e3a33, eye: 0xd8d2a0, bulk: 1 },
  [ZombieType.SPRINTER]: { scale: 0.97, skin: 0x9a9784, shirt: 0x6b2a26, pants: 0x2f3542, eye: 0xffc65a, bulk: 0.85 },
  [ZombieType.SPITTER]: { scale: 1.02, skin: 0x8a9a6a, shirt: 0x4d5238, pants: 0x3a3428, eye: 0xc9ff6b, bulk: 1.25 },
  [ZombieType.BREACHER]: { scale: 1.3, skin: 0x7c8270, shirt: 0x232a33, pants: 0x1d232b, eye: 0xff9a40, bulk: 1.3 },
  [ZombieType.PACK_ALPHA]: { scale: 1.9, skin: 0x6e5a58, shirt: 0x231a1a, pants: 0x1a1416, eye: 0xff3a3a, bulk: 1.5 },
};

/** Gaunt, hunched infected with torn clothing, blood stains and reaching arms. */
export function buildChibiZombie(type: ZombieType): BuiltModel {
  const st = STYLES[type];
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };
  const b = st.bulk;

  const skin = toonMat({ color: st.skin, roughness: 0.55 });
  const shirt = toonMat({ color: st.shirt, roughness: 0.95 });
  const pants = toonMat({ color: st.pants, roughness: 0.95 });
  const blood = toonMat({ color: 0x3d0808, roughness: 0.35, clean: true });
  const eyeMat = toonMat({ color: st.eye, emissive: st.eye, emissiveIntensity: 1.4, clean: true });
  const mouth = toonMat({ color: 0x1c0a0a, roughness: 0.4, clean: true });

  const leftLeg = pivot(group, -0.11, 0.9, 0);
  const rightLeg = pivot(group, 0.11, 0.9, 0);
  [leftLeg, rightLeg].forEach((leg, i) => {
    part(leg, cap(0.075 * b, 0.3), pants, 0, -0.23, 0, hitMeshes);
    part(leg, cap(0.06 * b, 0.3), i === 0 ? pants : skin, 0, -0.58, 0.01, hitMeshes); // one torn trouser leg
    part(leg, rbox(0.11, 0.08, 0.24, 0.03), i === 0 ? toonMat({ color: 0x2b2622 }) : skin, 0, -0.85, 0.04, hitMeshes);
  });

  const body = pivot(group, 0, 0, 0);
  part(body, rbox(0.32 * b, 0.15, 0.2 * b, 0.04), pants, 0, 0.94, 0, hitMeshes);
  const torso = pivot(body, 0, 1.0, 0);
  torso.rotation.x = type === ZombieType.SPRINTER ? 0.55 : 0.38;
  part(torso, rbox(0.34 * b, 0.46, 0.2 * b, 0.06), shirt, 0, 0.26, 0, hitMeshes);
  // Exposed skin through a ripped shirt + blood stains
  part(torso, rbox(0.14, 0.16, 0.02, 0.01), skin, 0.08, 0.18, 0.1 * b + 0.005);
  part(torso, rbox(0.12, 0.2, 0.02, 0.01), blood, -0.07, 0.3, 0.1 * b + 0.006);
  part(torso, rbox(0.2, 0.06, 0.02, 0.01), blood, 0.04, 0.42, 0.1 * b + 0.006);
  part(torso, cyl(0.05, 0.055, 0.08), skin, 0, 0.53, 0.02);

  const head = pivot(torso, 0, 0.66, 0.06);
  head.rotation.set(0.25, 0, 0.22);
  part(head, sph(0.105, 0.95, 1.12, 1.05), skin, 0, 0, 0, hitMeshes);
  part(head, sph(0.022), eyeMat, -0.04, 0.025, 0.095, undefined, false);
  part(head, sph(0.018), eyeMat, 0.045, 0.02, 0.095, undefined, false);
  part(head, rbox(0.07, 0.03, 0.02, 0.008), mouth, 0, -0.06, 0.1, undefined, false);
  part(head, rbox(0.05, 0.08, 0.02, 0.008), blood, 0.01, -0.1, 0.098, undefined, false);
  part(head, sph(0.1, 1, 0.5, 1), toonMat({ color: 0x2a2420, roughness: 0.9 }), 0, 0.07, -0.02); // matted hair

  // Arms reaching forward
  const leftArm = pivot(torso, -0.21 * b, 0.44, 0.02);
  const rightArm = pivot(torso, 0.21 * b, 0.44, 0.02);
  [leftArm, rightArm].forEach((arm, i) => {
    const up = part(arm, cap(0.055 * b, 0.22), i === 0 ? shirt : skin, 0, -0.04, 0.14, hitMeshes);
    up.rotation.x = Math.PI / 2 - 0.4;
    const fo = part(arm, cap(0.045 * b, 0.24), skin, 0, -0.12, 0.38, hitMeshes);
    fo.rotation.x = Math.PI / 2 - 0.2;
    part(arm, sph(0.05, 1, 0.7, 1.4), skin, 0, -0.15, 0.55);
    arm.rotation.x = -0.1 - i * 0.15;
  });

  if (type === ZombieType.SPRINTER) {
    part(head, dome(0.135), shirt, 0, 0.0, -0.03, hitMeshes); // hoodie hood
  } else if (type === ZombieType.SPITTER) {
    const sacMat = toonMat({ color: 0xa2b04a, emissive: 0x6f8f10, emissiveIntensity: 0.55, roughness: 0.25, clean: true });
    const sac = part(torso, sph(0.2, 1.1, 1, 0.9), sacMat, 0, 0.3, -0.16, hitMeshes);
    handles.sac = sac;
    part(head, sph(0.07, 1, 0.8, 1), sacMat, 0, -0.1, 0.05);
    for (let i = 0; i < 4; i++) part(torso, sph(0.035), sacMat, -0.1 + i * 0.07, 0.15 + (i % 2) * 0.12, 0.11);
  } else if (type === ZombieType.BREACHER) {
    const armor = toonMat({ color: 0x2c333c, roughness: 0.55, metalness: 0.2 });
    const visor = toonMat({ color: 0x15191e, roughness: 0.1, metalness: 0.4, clean: true });
    part(head, dome(0.15), armor, 0, 0.01, 0, hitMeshes);
    part(head, rbox(0.2, 0.1, 0.03, 0.01), visor, 0, 0.0, 0.12);
    part(torso, rbox(0.48, 0.4, 0.32, 0.04), armor, 0, 0.27, 0, hitMeshes);
    const shield = part(leftArm, rbox(0.04, 0.8, 0.5, 0.02), toonMat({ color: 0x3a434e, roughness: 0.3, metalness: 0.3 }), -0.08, -0.1, 0.45, hitMeshes);
    shield.rotation.y = Math.PI / 2;
    part(leftArm, rbox(0.3, 0.07, 0.01, 0.005), toonMat({ color: 0xd8d8d8, clean: true }), -0.08, 0.1, 0.7);
  } else if (type === ZombieType.PACK_ALPHA) {
    const bone = toonMat({ color: 0xcfc4a8, roughness: 0.6 });
    for (let i = 0; i < 5; i++) {
      const sp = part(torso, cyl(0.0, 0.045, 0.22, 6), bone, 0, 0.45 - i * 0.09, -0.13 - i * 0.01);
      sp.rotation.x = -1.0;
    }
    for (let i = 0; i < 3; i++) part(torso, rbox(0.3, 0.02, 0.02, 0.008), bone, 0, 0.12 + i * 0.07, 0.115); // exposed ribs
    const hl = part(head, cyl(0, 0.03, 0.16, 6), bone, -0.08, 0.12, 0.0);
    hl.rotation.z = 0.5;
    const hr = part(head, cyl(0, 0.03, 0.16, 6), bone, 0.08, 0.12, 0.0);
    hr.rotation.z = -0.5;
    part(torso, rbox(0.06, 0.2, 0.02, 0.008), blood, 0.1, 0.3, 0.12);
  }

  group.scale.setScalar(st.scale);
  handles.leftLeg = leftLeg;
  handles.rightLeg = rightLeg;
  handles.leftArm = leftArm;
  handles.rightArm = rightArm;
  handles.body = body;
  handles.head = head;
  return { group, handles };
}
