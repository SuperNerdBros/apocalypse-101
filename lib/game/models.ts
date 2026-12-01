import * as THREE from 'three';
import { PixelTextureLibrary } from './textures';
import { outlineHierarchy, toonMat } from './toon';
import { buildChibiRecruit, buildChibiZombie } from './chibi';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One merged mesh of individually stacked, slightly irregular sandbags (staggered courses). */
function sandbagWallGeometry(width: number, rows: number, depthBags: number): THREE.BufferGeometry {
  const bag = new RoundedBoxGeometry(0.64, 0.24, 0.38, 2, 0.1);
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let seed = 1;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 0.31;
    const rowDepth = Math.max(1, depthBags - Math.floor(r / 2));
    for (let d = 0; d < rowDepth; d++) {
      for (let x = -width / 2 + 0.32 + off; x <= width / 2 - 0.3; x += 0.63) {
        const g = bag.clone();
        e.set((rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.06);
        q.setFromEuler(e);
        const sc = 0.95 + rnd() * 0.1;
        m.compose(
          new THREE.Vector3(x, 0.12 + r * 0.23, (d - (rowDepth - 1) / 2) * 0.4),
          q,
          new THREE.Vector3(sc, 1, sc)
        );
        g.applyMatrix4(m);
        parts.push(g);
      }
    }
  }
  return mergeGeometries(parts);
}
import { StructureType, UnitRole, ZombieType } from './types';

export interface AnimatedRigHandles {
  turret?: THREE.Object3D;
  barrel?: THREE.Object3D;
  radar?: THREE.Object3D;
  rotorMain?: THREE.Object3D;
  rotorTail?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  muzzlePoint?: THREE.Object3D;
  searchBeam?: THREE.Mesh;
  body?: THREE.Object3D;
  head?: THREE.Object3D;
  sac?: THREE.Object3D;
  hitMeshes: THREE.Mesh[];
}

export interface BuiltModel {
  group: THREE.Group;
  handles: AnimatedRigHandles;
}

function addShadowDisc(group: THREE.Group, radius: number, tex: THREE.CanvasTexture): void {
  const shadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), shadowMat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.03;
  plane.renderOrder = 1;
  plane.userData.noOutline = true;
  plane.castShadow = false;
  group.add(plane);
}

function makePart(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

export function buildCommandHqModel(textures: PixelTextureLibrary): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, hit = true): THREE.Mesh => {
    const m = makePart(geo, mat, x, y, z);
    group.add(m);
    if (hit) hitMeshes.push(m);
    return m;
  };

  const concrete = toonMat({ color: 0x8a867c, roughness: 0.95 });
  const concreteDark = toonMat({ color: 0x6a675f, roughness: 0.95 });
  const olive = toonMat({ color: 0x4d573a, roughness: 0.8, metalness: 0.15 });
  const steel = toonMat({ color: 0x3d4145, roughness: 0.45, metalness: 0.7 });
  const hesco = toonMat({ color: 0x9a907a, roughness: 1.0 });
  const wire = toonMat({ color: 0x6f7173, roughness: 0.5, metalness: 0.6 });
  const net = toonMat({ color: 0x3b4429, roughness: 1.0, side: THREE.DoubleSide });
  const glass = toonMat({ color: 0x1d2a33, emissive: 0x4a90c0, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.3, clean: true });
  const red = toonMat({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 3.0, clean: true });

  // Foundation + bunker
  add(new THREE.BoxGeometry(8.2, 0.4, 8.2), concreteDark, 0, 0.2, 0);
  add(new THREE.BoxGeometry(5.4, 2.7, 4.6), concrete, -0.6, 1.75, -0.4);
  const roof = add(new THREE.BoxGeometry(5.9, 0.35, 5.1), concreteDark, -0.6, 3.25, -0.4);
  roof.rotation.x = 0.04;
  // Vision slits (glow faintly at night)
  add(new THREE.BoxGeometry(3.6, 0.22, 0.08), glass, -0.6, 2.45, 1.86, false);
  add(new THREE.BoxGeometry(0.08, 0.22, 2.6), glass, 2.06, 2.45, -0.4, false);
  // Blast door + frame
  add(new THREE.BoxGeometry(1.5, 2.0, 0.3), concreteDark, -1.9, 1.4, 1.95);
  add(new THREE.BoxGeometry(1.1, 1.75, 0.12), steel, -1.9, 1.28, 2.1);

  // Ops container (TOC) with corrugation ribs
  add(new THREE.BoxGeometry(2.4, 2.5, 5.6), olive, 2.9, 1.65, -0.2);
  for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(2.46, 2.3, 0.06), olive, 2.9, 1.65, -2.7 + i * 0.63, false);
  add(new THREE.BoxGeometry(0.06, 1.9, 0.9), steel, 1.66, 1.4, 1.6);
  // Camo net draped over the container
  const netGeo = new THREE.PlaneGeometry(4.6, 7.4, 10, 14);
  const np = netGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < np.count; i++) {
    const x = np.getX(i);
    const y = np.getY(i);
    const edge = Math.max(Math.abs(x) / 2.3, Math.abs(y) / 3.7);
    np.setZ(i, -edge * edge * 1.6 + Math.sin(x * 3 + y * 2) * 0.08);
  }
  netGeo.computeVertexNormals();
  const camo = new THREE.Mesh(netGeo, net);
  camo.rotation.x = -Math.PI / 2;
  camo.position.set(2.9, 3.15, -0.2);
  camo.castShadow = true;
  camo.receiveShadow = true;
  group.add(camo);

  // HESCO barrier ring (gap at the front for the door)
  const hescoGeo = new THREE.BoxGeometry(1.1, 1.4, 1.1);
  const ring: [number, number][] = [];
  for (let t = -3.3; t <= 3.31; t += 1.1) {
    ring.push([t, -3.8]);
    ring.push([-3.8, t]);
    ring.push([3.8, t]);
    if (t > -0.6) ring.push([t, 3.8]);
  }
  ring.forEach(([x, z]) => {
    add(hescoGeo, hesco, x, 0.9, z);
    add(new THREE.BoxGeometry(1.14, 0.05, 1.14), wire, x, 1.6, z, false);
  });

  // Comms: two masts with whip antennas, satellite dish, aviation beacon
  const mast = (x: number, z: number, h: number): void => {
    add(new THREE.CylinderGeometry(0.06, 0.1, h, 6), steel, x, 3.4 + h / 2, z);
    add(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 4), steel, x, 3.4 + h + 1.1, z, false);
  };
  mast(-2.6, -2.2, 5.5);
  mast(1.2, -2.4, 3.6);
  const beacon = add(new THREE.SphereGeometry(0.12, 8, 8), red, -2.6, 9.0, -2.2, false);
  beacon.castShadow = false;
  const dish = add(new THREE.SphereGeometry(0.8, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32), toonMat({ color: 0xd8d6cf, roughness: 0.5, side: THREE.DoubleSide }), -2.2, 3.9, 0.9);
  dish.rotation.set(-1.0, 0.6, 0);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6), steel, -2.2, 3.6, 0.9, false);

  // Rotating surveillance radar
  const radar = new THREE.Group();
  radar.position.set(0.6, 3.4, -1.6);
  const rPedestal = makePart(new THREE.CylinderGeometry(0.18, 0.24, 0.5, 8), steel, 0, 0.25, 0);
  const rDish = makePart(new THREE.BoxGeometry(1.5, 0.45, 0.1), toonMat({ color: 0x9a9c98, roughness: 0.4, metalness: 0.6 }), 0, 0.75, 0.1);
  rDish.rotation.x = -0.25;
  radar.add(rPedestal, rDish);
  group.add(radar);

  // Generator + fuel drums + sandbags at the door
  add(new THREE.BoxGeometry(1.4, 1.0, 0.9), olive, 2.6, 0.9, 3.0);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), steel, 3.1, 1.8, 3.0, false);
  const drum = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12);
  [[1.3, 3.1, 0x5a6a3a], [0.7, 3.2, 0x7a2a22], [1.0, 2.6, 0x5a6a3a]].forEach(([x, z, c]) => add(drum, toonMat({ color: c, roughness: 0.6, metalness: 0.4 }), x, 0.85, z, false));
  const sand = toonMat({ map: textures.sandbagWeave });
  add(sandbagWallGeometry(1.9, 3, 2), sand, -3.0, 0.4, 2.9);
  add(sandbagWallGeometry(1.6, 3, 2), sand, -0.4, 0.4, 3.0);

  addShadowDisc(group, 4.6, textures.contactShadow);
  return { group, handles: { radar, hitMeshes } };
}

export function buildStructureModel(
  type: StructureType,
  textures: PixelTextureLibrary,
  level = 1
): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };

  const sandMat = toonMat({
    map: textures.sandbagWeave,
    color: level >= 2 ? 0x9aa39c : 0xcbb68a,
    roughness: 0.92,
    metalness: level >= 2 ? 0.18 : 0.02,
  });
  const oliveMat = toonMat({
    map: textures.oliveArmor,
    color: level >= 3 ? 0x738a5e : 0x5c6e4a,
    roughness: 0.62,
    metalness: 0.28,
  });
  const gunMetal = toonMat({
    color: level >= 3 ? 0x62707d : 0x2d343b,
    roughness: 0.3,
    metalness: 0.85,
  });
  const hazardMat = toonMat({
    map: textures.hazardStripe,
    roughness: 0.7,
    metalness: 0.12,
  });
  const woodMat = toonMat({
    map: textures.woodCrate,
    roughness: 0.84,
    metalness: 0.05,
  });

  if (type === StructureType.SANDBAG) {
    const bags = makePart(sandbagWallGeometry(3.3, 4 + level, 3), sandMat, 0, 0, 0);
    const postL = makePart(new THREE.BoxGeometry(0.12, 1.6, 0.12), gunMetal, -1.7, 0.8, 0.55);
    const postR = makePart(new THREE.BoxGeometry(0.12, 1.6, 0.12), gunMetal, 1.7, 0.8, 0.55);
    [bags, postL, postR].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });
    if (level >= 2) {
      const armor = makePart(new THREE.BoxGeometry(2.9, 0.28, 1.25), hazardMat, 0, 0.16, 0);
      group.add(armor);
      hitMeshes.push(armor);
    }
    addShadowDisc(group, 1.9, textures.contactShadow);
  } else if (type === StructureType.RAZOR_WIRE) {
    const pad = makePart(new THREE.BoxGeometry(3.1, 0.12, 2.4), hazardMat, 0, 0.06, 0, false);
    group.add(pad);
    hitMeshes.push(pad);
    for (let i = -1; i <= 1; i++) {
      const stake = makePart(new THREE.CylinderGeometry(0.08, 0.09, 0.95, 5), woodMat, i * 1.1, 0.48, 0);
      const coil = makePart(new THREE.TorusGeometry(0.45, 0.07, 5, 10), gunMetal, i * 0.9, 0.45, 0);
      coil.rotation.y = 0.45;
      group.add(stake, coil);
      hitMeshes.push(stake, coil);
    }
    const mine = makePart(
      new THREE.CylinderGeometry(0.32, 0.36, 0.16, 8),
      toonMat({ color: 0xb91c1c, emissive: 0x7f1d1d, emissiveIntensity: 0.7, roughness: 0.4, metalness: 0.5 }),
      0,
      0.16,
      0.65
    );
    group.add(mine);
    hitMeshes.push(mine);
    addShadowDisc(group, 1.7, textures.contactShadow);
  } else if (type === StructureType.HMG_BUNKER) {
    const slab = makePart(new THREE.BoxGeometry(2.9, 0.28, 2.9), oliveMat, 0, 0.14, 0);
    const ring = makePart(new THREE.CylinderGeometry(1.25, 1.4, 0.95, 8), sandMat, 0, 0.72, 0);
    const collar = makePart(new THREE.CylinderGeometry(0.65, 0.78, 0.55, 8), oliveMat, 0, 1.35, 0);
    [slab, ring, collar].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });

    const turret = new THREE.Group();
    turret.position.set(0, 1.65, 0);
    const shield = makePart(new THREE.BoxGeometry(1.25, 0.72, 0.16), oliveMat, 0, 0.2, 0.45);
    const receiver = makePart(new THREE.BoxGeometry(0.65, 0.48, 1.05), gunMetal, 0, 0.15, 0.1);
    const barrelL = makePart(new THREE.CylinderGeometry(0.08, 0.09, 1.45, 6), gunMetal, -0.18, 0.18, 0.95);
    barrelL.rotation.x = Math.PI / 2;
    const barrelR = makePart(new THREE.CylinderGeometry(0.08, 0.09, 1.45, 6), gunMetal, 0.18, 0.18, 0.95);
    barrelR.rotation.x = Math.PI / 2;
    const ammoBox = makePart(new THREE.BoxGeometry(0.38, 0.34, 0.45), hazardMat, 0.52, 0.08, 0.05);
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.18, 1.72);
    turret.add(shield, receiver, barrelL, barrelR, ammoBox, muzzle);
    [shield, receiver, barrelL, barrelR, ammoBox].forEach((m) => hitMeshes.push(m));
    group.add(turret);
    handles.turret = turret;
    handles.muzzlePoint = muzzle;
    addShadowDisc(group, 1.9, textures.contactShadow);
  } else if (type === StructureType.MORTAR_PIT) {
    const pitWall = makePart(new THREE.CylinderGeometry(1.5, 1.68, 0.78, 8), sandMat, 0, 0.39, 0);
    const floor = makePart(new THREE.CylinderGeometry(1.18, 1.18, 0.2, 8), oliveMat, 0, 0.12, 0);
    const crate1 = makePart(new THREE.BoxGeometry(0.62, 0.48, 0.48), woodMat, -0.78, 0.45, -0.58);
    const turret = new THREE.Group();
    turret.position.set(0, 0.55, 0);
    const basePlate = makePart(new THREE.BoxGeometry(0.95, 0.22, 0.95), gunMetal, 0, 0.11, 0);
    const tube = makePart(new THREE.CylinderGeometry(0.24, 0.3, 1.85, 8), gunMetal, 0, 0.95, 0.28);
    tube.rotation.x = Math.PI / 5;
    const bipodL = makePart(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 5), oliveMat, -0.34, 0.65, 0.55);
    bipodL.rotation.z = -0.25;
    const bipodR = makePart(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 5), oliveMat, 0.34, 0.65, 0.55);
    bipodR.rotation.z = 0.25;
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 1.8, 0.78);
    turret.add(basePlate, tube, bipodL, bipodR, muzzle);
    [pitWall, floor, crate1, basePlate, tube, bipodL, bipodR].forEach((m) => hitMeshes.push(m));
    group.add(pitWall, floor, crate1, turret);
    handles.turret = turret;
    handles.muzzlePoint = muzzle;
    addShadowDisc(group, 1.95, textures.contactShadow);
  } else if (type === StructureType.SEARCHLIGHT) {
    const base = makePart(new THREE.BoxGeometry(2.1, 0.35, 2.1), oliveMat, 0, 0.175, 0);
    const tower = makePart(new THREE.BoxGeometry(0.65, 3.1, 0.65), gunMetal, 0, 1.85, 0);
    const gen = makePart(new THREE.BoxGeometry(0.9, 0.75, 0.75), hazardMat, 0.55, 0.72, -0.45);
    const turret = new THREE.Group();
    turret.position.set(0, 3.55, 0);
    const housing = makePart(new THREE.BoxGeometry(0.95, 0.75, 0.85), oliveMat, 0, 0.2, 0);
    const lensMat = toonMat({
      color: 0xfff8d6,
      emissive: 0xfef08a,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });
    const lens = makePart(new THREE.BoxGeometry(0.76, 0.56, 0.14), lensMat, 0, 0.2, 0.44, false);
    // Volumetric light beam cone
    const beamGeo = new THREE.ConeGeometry(4.2, 18.5, 12, 1, true);
    beamGeo.translate(0, -9.25, 0);
    beamGeo.rotateX(-Math.PI / 2 + 0.18);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0.2, 0.45);
    turret.add(housing, lens, beam);
    [base, tower, gen, housing, lens].forEach((m) => hitMeshes.push(m));
    group.add(base, tower, gen, turret);
    handles.turret = turret;
    beam.userData.noOutline = true;
    handles.searchBeam = beam;
    addShadowDisc(group, 1.6, textures.contactShadow);
  } else if (type === StructureType.AMMO_DEPOT) {
    const pad = makePart(new THREE.BoxGeometry(3.1, 0.24, 2.7), oliveMat, 0, 0.12, 0);
    const c1 = makePart(new THREE.BoxGeometry(0.95, 0.75, 0.85), woodMat, -0.75, 0.62, 0.35);
    const c2 = makePart(new THREE.BoxGeometry(0.95, 0.75, 0.85), woodMat, 0.45, 0.62, 0.4);
    const c3 = makePart(new THREE.BoxGeometry(0.85, 0.68, 0.75), woodMat, -0.25, 1.32, 0.25);
    const rack = makePart(new THREE.BoxGeometry(2.5, 0.2, 2.2), hazardMat, 0, 2.25, 0);
    const p1 = makePart(new THREE.BoxGeometry(0.18, 2.1, 0.18), gunMetal, -1.15, 1.15, -0.95);
    const p2 = makePart(new THREE.BoxGeometry(0.18, 2.1, 0.18), gunMetal, 1.15, 1.15, -0.95);
    const p3 = makePart(new THREE.BoxGeometry(0.18, 2.1, 0.18), gunMetal, -1.15, 1.15, 0.95);
    const p4 = makePart(new THREE.BoxGeometry(0.18, 2.1, 0.18), gunMetal, 1.15, 1.15, 0.95);
    [pad, c1, c2, c3, rack, p1, p2, p3, p4].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });
    addShadowDisc(group, 1.9, textures.contactShadow);
  } else if (type === StructureType.COMMS_RELAY) {
    const base = makePart(new THREE.BoxGeometry(2.6, 0.35, 2.6), oliveMat, 0, 0.175, 0);
    const cabin = makePart(new THREE.BoxGeometry(1.75, 1.15, 1.55), oliveMat, 0, 0.92, 0);
    const screen = makePart(
      new THREE.BoxGeometry(0.75, 0.4, 0.12),
      toonMat({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.5, roughness: 0.2 }),
      0,
      1.0,
      0.79,
      false
    );
    const mast = makePart(new THREE.CylinderGeometry(0.14, 0.22, 2.5, 6), gunMetal, 0, 2.6, 0);
    const radar = new THREE.Group();
    radar.position.set(0, 3.85, 0);
    const dish = makePart(new THREE.CylinderGeometry(1.05, 0.25, 0.38, 8), gunMetal, 0, 0.2, 0.25);
    dish.rotation.x = Math.PI / 3;
    const tip = makePart(
      new THREE.SphereGeometry(0.16, 6, 6),
      toonMat({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2 }),
      0,
      0.55,
      0.72,
      false
    );
    radar.add(dish, tip);
    [base, cabin, screen, mast, dish, tip].forEach((m) => hitMeshes.push(m));
    group.add(base, cabin, screen, mast, radar);
    handles.radar = radar;
    addShadowDisc(group, 1.8, textures.contactShadow);
  } else if (type === StructureType.MED_TENT) {
    const medMat = toonMat({
      map: textures.medCanvas,
      roughness: 0.88,
      metalness: 0.04,
    });
    const base = makePart(new THREE.BoxGeometry(3.1, 0.2, 2.6), oliveMat, 0, 0.1, 0);
    const walls = makePart(new THREE.BoxGeometry(2.7, 1.15, 2.2), medMat, 0, 0.78, 0);
    const roof = makePart(new THREE.CylinderGeometry(0.1, 1.85, 0.85, 4), medMat, 0, 1.75, 0);
    roof.rotation.y = Math.PI / 4;
    const crossSign = makePart(
      new THREE.BoxGeometry(0.95, 0.95, 0.12),
      medMat,
      0,
      1.05,
      1.12
    );
    const lantern = makePart(
      new THREE.BoxGeometry(0.32, 0.32, 0.32),
      toonMat({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 1.4 }),
      0,
      2.3,
      0,
      false
    );
    [base, walls, roof, crossSign, lantern].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });
    addShadowDisc(group, 1.9, textures.contactShadow);
  }

  outlineHierarchy(group, 0.04);
  return { group, handles };
}

export function buildUnitModel(role: UnitRole, textures: PixelTextureLibrary): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };

  const oliveMat = toonMat({
    map: textures.oliveArmor,
    roughness: 0.62,
    metalness: 0.24,
  });
  const gunMetal = toonMat({
    color: 0x252c33,
    roughness: 0.3,
    metalness: 0.85,
  });

  if (role === UnitRole.IFV_TANK) {
    const hull = makePart(new THREE.BoxGeometry(2.6, 0.95, 4.1), oliveMat, 0, 0.85, 0);
    const treadL = makePart(new THREE.BoxGeometry(0.55, 0.72, 4.3), gunMetal, -1.28, 0.42, 0);
    const treadR = makePart(new THREE.BoxGeometry(0.55, 0.72, 4.3), gunMetal, 1.28, 0.42, 0);
    const glacis = makePart(new THREE.BoxGeometry(2.4, 0.45, 0.85), oliveMat, 0, 1.15, 1.55);
    glacis.rotation.x = 0.35;
    const lightMat = toonMat({
      color: 0xfef08a,
      emissive: 0xfef08a,
      emissiveIntensity: 2.0,
    });
    const hlL = makePart(new THREE.BoxGeometry(0.32, 0.22, 0.12), lightMat, -0.82, 1.05, 2.06, false);
    const hlR = makePart(new THREE.BoxGeometry(0.32, 0.22, 0.12), lightMat, 0.82, 1.05, 2.06, false);

    const turret = new THREE.Group();
    turret.position.set(0, 1.48, -0.1);
    const tBody = makePart(new THREE.BoxGeometry(1.75, 0.68, 2.05), oliveMat, 0, 0.28, 0);
    const hatch = makePart(new THREE.CylinderGeometry(0.34, 0.38, 0.2, 8), gunMetal, -0.35, 0.68, -0.2);
    const barrel = makePart(new THREE.CylinderGeometry(0.11, 0.14, 2.85, 8), gunMetal, 0, 0.32, 2.05);
    barrel.rotation.x = Math.PI / 2;
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.32, 3.55);
    turret.add(tBody, hatch, barrel, muzzle);

    [hull, treadL, treadR, glacis, hlL, hlR, tBody, hatch, barrel].forEach((m) => hitMeshes.push(m));
    group.add(hull, treadL, treadR, glacis, hlL, hlR, turret);
    handles.turret = turret;
    handles.muzzlePoint = muzzle;
    addShadowDisc(group, 2.5, textures.contactShadow);
    outlineHierarchy(group, 0.04);
    return { group, handles };
  }

  if (role === UnitRole.PATROL_BOAT) {
    const navalGray = toonMat({
      color: 0x526270,
      roughness: 0.48,
      metalness: 0.45,
    });
    const deckMat = toonMat({
      color: 0x38444f,
      roughness: 0.72,
      metalness: 0.25,
    });
    const hull = makePart(new THREE.BoxGeometry(2.5, 0.85, 5.2), navalGray, 0, 0.42, 0);
    const bow = makePart(new THREE.ConeGeometry(1.5, 1.9, 4), navalGray, 0, 0.45, 3.5);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    const cabin = makePart(new THREE.BoxGeometry(1.65, 1.05, 1.85), navalGray, 0, 1.25, -0.45);
    const glass = makePart(
      new THREE.BoxGeometry(1.45, 0.38, 0.14),
      toonMat({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.0, roughness: 0.15 }),
      0,
      1.42,
      0.48,
      false
    );
    const radar = makePart(new THREE.BoxGeometry(1.1, 0.12, 0.2), deckMat, 0, 2.15, -0.55);

    const turret = new THREE.Group();
    turret.position.set(0, 0.95, 1.65);
    const mount = makePart(new THREE.CylinderGeometry(0.35, 0.42, 0.45, 8), gunMetal, 0, 0.22, 0);
    const gun = makePart(new THREE.CylinderGeometry(0.08, 0.1, 1.55, 6), gunMetal, 0, 0.42, 0.82);
    gun.rotation.x = Math.PI / 2;
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.42, 1.65);
    turret.add(mount, gun, muzzle);

    [hull, bow, cabin, glass, radar, mount, gun].forEach((m) => hitMeshes.push(m));
    group.add(hull, bow, cabin, glass, radar, turret);
    handles.turret = turret;
    handles.radar = radar;
    handles.muzzlePoint = muzzle;
    outlineHierarchy(group, 0.04);
    return { group, handles };
  }

  if (role === UnitRole.GUNSHIP) {
    const bodyMat = toonMat({
      color: 0x3b483d,
      roughness: 0.46,
      metalness: 0.45,
    });
    const canopyMat = toonMat({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.9,
      roughness: 0.12,
      metalness: 0.65,
    });
    const fuselage = makePart(new THREE.BoxGeometry(1.75, 1.15, 3.8), bodyMat, 0, 0.85, 0);
    const canopy = makePart(new THREE.BoxGeometry(1.45, 0.68, 1.15), canopyMat, 0, 1.05, 1.75);
    const tailBoom = makePart(new THREE.BoxGeometry(0.42, 0.48, 3.2), bodyMat, 0, 0.98, -3.2);
    const tailFin = makePart(new THREE.BoxGeometry(0.18, 1.15, 0.72), bodyMat, 0, 1.45, -4.55);
    const wingL = makePart(new THREE.BoxGeometry(1.55, 0.2, 0.8), bodyMat, -1.4, 0.75, 0.35);
    const wingR = makePart(new THREE.BoxGeometry(1.55, 0.2, 0.8), bodyMat, 1.4, 0.75, 0.35);
    const podL = makePart(new THREE.CylinderGeometry(0.24, 0.24, 1.05, 6), gunMetal, -1.85, 0.55, 0.5);
    podL.rotation.x = Math.PI / 2;
    const podR = makePart(new THREE.CylinderGeometry(0.24, 0.24, 1.05, 6), gunMetal, 1.85, 0.55, 0.5);
    podR.rotation.x = Math.PI / 2;
    const skidL = makePart(new THREE.BoxGeometry(0.16, 0.14, 2.8), gunMetal, -0.82, 0.08, 0.25);
    const skidR = makePart(new THREE.BoxGeometry(0.16, 0.14, 2.8), gunMetal, 0.82, 0.08, 0.25);

    const rotorMain = new THREE.Group();
    rotorMain.position.set(0, 1.78, 0.1);
    const blade1 = makePart(new THREE.BoxGeometry(6.8, 0.06, 0.32), gunMetal, 0, 0, 0, false);
    const blade2 = makePart(new THREE.BoxGeometry(0.32, 0.06, 6.8), gunMetal, 0, 0, 0, false);
    rotorMain.add(blade1, blade2);

    const rotorTail = new THREE.Group();
    rotorTail.position.set(0.24, 1.55, -4.65);
    const tBlade = makePart(new THREE.BoxGeometry(0.06, 1.35, 0.18), gunMetal, 0, 0, 0, false);
    rotorTail.add(tBlade);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.32, 2.4);

    [fuselage, canopy, tailBoom, tailFin, wingL, wingR, podL, podR, skidL, skidR].forEach((m) =>
      hitMeshes.push(m)
    );
    group.add(fuselage, canopy, tailBoom, tailFin, wingL, wingR, podL, podR, skidL, skidR, rotorMain, rotorTail, muzzle);
    handles.rotorMain = rotorMain;
    handles.rotorTail = rotorTail;
    handles.muzzlePoint = muzzle;
    outlineHierarchy(group, 0.04);
    return { group, handles };
  }

  return buildChibiRecruit(role);
}

export function buildZombieModel(type: ZombieType, textures: PixelTextureLibrary): BuiltModel {
  const built = buildChibiZombie(type);
  addShadowDisc(built.group, 0.62, textures.contactShadow);
  return built;
}

export function buildStrikeJetModel(): THREE.Group {
  const group = new THREE.Group();
  const jetMat = toonMat({ color: 0x64748b, roughness: 0.38, metalness: 0.72 });
  const canopyMat = toonMat({ color: 0x38bdf8, roughness: 0.15, metalness: 0.8 });
  const glowMat = toonMat({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 3.0,
  });

  const fuselage = makePart(new THREE.BoxGeometry(1.1, 0.7, 5.4), jetMat, 0, 0, 0, false);
  const nose = makePart(new THREE.ConeGeometry(0.65, 2.2, 4), jetMat, 0, 0, 3.8, false);
  nose.rotation.x = Math.PI / 2;
  nose.rotation.z = Math.PI / 4;
  const wings = makePart(new THREE.BoxGeometry(6.2, 0.14, 1.8), jetMat, 0, -0.05, -0.2, false);
  const tailL = makePart(new THREE.BoxGeometry(0.14, 1.15, 1.1), jetMat, -0.58, 0.6, -2.1, false);
  tailL.rotation.z = 0.24;
  const tailR = makePart(new THREE.BoxGeometry(0.14, 1.15, 1.1), jetMat, 0.58, 0.6, -2.1, false);
  tailR.rotation.z = -0.24;
  const canopy = makePart(new THREE.BoxGeometry(0.65, 0.42, 1.4), canopyMat, 0, 0.45, 1.2, false);
  const burnerL = makePart(new THREE.CylinderGeometry(0.22, 0.16, 0.5, 6), glowMat, -0.32, 0, -2.9, false);
  burnerL.rotation.x = Math.PI / 2;
  const burnerR = makePart(new THREE.CylinderGeometry(0.22, 0.16, 0.5, 6), glowMat, 0.32, 0, -2.9, false);
  burnerR.rotation.x = Math.PI / 2;

  group.add(fuselage, nose, wings, tailL, tailR, canopy, burnerL, burnerR);
  return group;
}

export function buildOffshoreFleetGroup(): {
  fleet: THREE.Group;
  destroyerMuzzleWorldPos: THREE.Vector3;
} {
  const fleet = new THREE.Group();
  const hullMat = toonMat({ color: 0x475569, roughness: 0.55, metalness: 0.45 });
  const deckMat = toonMat({ color: 0x262f38, roughness: 0.82, metalness: 0.15 });
  const stripeMat = toonMat({ color: 0xe2e8f0, roughness: 0.7 });
  const beaconMat = toonMat({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.2,
  });

  // Aircraft Carrier silhouette offshore
  const carrier = new THREE.Group();
  carrier.position.set(-110, -0.5, 175);
  carrier.scale.setScalar(2.6);
  carrier.rotation.y = 0.16;
  const cHull = makePart(new THREE.BoxGeometry(34, 3.8, 9.5), hullMat, 0, 1.8, 0, false, false);
  const cDeck = makePart(new THREE.BoxGeometry(37, 0.55, 11.2), deckMat, 0, 3.9, 0, false, false);
  const cStripe = makePart(new THREE.BoxGeometry(31, 0.1, 0.45), stripeMat, 0, 4.22, -0.8, false, false);
  const island = makePart(new THREE.BoxGeometry(4.4, 5.2, 2.8), hullMat, 5.5, 6.6, -3.6, false, false);
  const mast = makePart(new THREE.BoxGeometry(0.55, 4.2, 0.55), hullMat, 5.5, 10.6, -3.6, false, false);
  const light = makePart(new THREE.SphereGeometry(0.45, 6, 6), beaconMat, 5.5, 13.0, -3.6, false, false);
  carrier.add(cHull, cDeck, cStripe, island, mast, light);

  // Arleigh Burke Destroyer silhouette offshore
  const destroyer = new THREE.Group();
  destroyer.position.set(85, -0.3, 150);
  destroyer.scale.setScalar(2.2);
  destroyer.rotation.y = -0.22;
  const dHull = makePart(new THREE.BoxGeometry(19, 2.4, 4.6), hullMat, 0, 1.1, 0, false, false);
  const dBridge = makePart(new THREE.BoxGeometry(5.2, 3.4, 3.2), hullMat, -1.5, 3.6, 0, false, false);
  const dStack = makePart(new THREE.BoxGeometry(2.6, 2.6, 2.2), deckMat, 3.5, 3.2, 0, false, false);
  const dTurret = makePart(new THREE.BoxGeometry(1.9, 1.1, 1.6), hullMat, -6.4, 2.75, 0, false, false);
  const dMast = makePart(new THREE.BoxGeometry(0.4, 3.6, 0.4), hullMat, -1.5, 6.8, 0, false, false);
  const dLight = makePart(new THREE.SphereGeometry(0.35, 6, 6), beaconMat, -1.5, 8.8, 0, false, false);
  destroyer.add(dHull, dBridge, dStack, dTurret, dMast, dLight);

  fleet.add(carrier, destroyer);
  fleet.updateMatrixWorld(true);
  const muzzle = new THREE.Vector3();
  dTurret.getWorldPosition(muzzle);
  muzzle.y += 2;
  return {
    fleet,
    destroyerMuzzleWorldPos: muzzle,
  };
}

export function buildScavengeCrateModel(textures: PixelTextureLibrary): THREE.Group {
  const group = new THREE.Group();
  const crateMat = toonMat({
    map: textures.woodCrate,
    roughness: 0.78,
    metalness: 0.1,
  });
  const glowMat = toonMat({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 1.8,
    roughness: 0.25,
  });
  const box = makePart(new THREE.BoxGeometry(1.15, 0.95, 1.15), crateMat, 0, 0.48, 0);
  const strap = makePart(new THREE.BoxGeometry(1.22, 0.18, 1.22), glowMat, 0, 0.5, 0, false);
  const beacon = makePart(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), glowMat, 0, 1.5, 0, false);
  group.add(box, strap, beacon);
  addShadowDisc(group, 0.85, textures.contactShadow);
  return group;
}

export function buildCoastalTreeGroup(isPalm: boolean): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = toonMat({ color: 0x6b4f35, roughness: 0.92 });
  const leafMat = toonMat({
    color: isPalm ? 0x3f7a44 : 0x2f5a38,
    roughness: 0.82,
  });
  if (isPalm) {
    const t1 = makePart(new THREE.CylinderGeometry(0.2, 0.32, 3.6, 6), trunkMat, 0, 1.8, 0);
    t1.rotation.z = 0.08;
    group.add(t1);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const frond = makePart(new THREE.BoxGeometry(0.55, 0.14, 2.2), leafMat, Math.sin(a) * 1.0, 3.65, Math.cos(a) * 1.0);
      frond.rotation.y = a;
      frond.rotation.x = 0.32;
      group.add(frond);
    }
  } else {
    const trunk = makePart(new THREE.CylinderGeometry(0.22, 0.34, 1.9, 6), trunkMat, 0, 0.95, 0);
    const crown1 = makePart(new THREE.ConeGeometry(1.45, 2.3, 6), leafMat, 0, 2.5, 0);
    const crown2 = makePart(new THREE.ConeGeometry(1.1, 1.9, 6), leafMat, 0, 3.65, 0);
    group.add(trunk, crown1, crown2);
  }
  return group;
}
