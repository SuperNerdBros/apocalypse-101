import * as THREE from 'three';
import { PixelTextureLibrary } from './textures';
import { StructureType, TheaterId, UnitRole, ZombieType } from './types';

export interface AnimatedRigHandles {
  turret?: THREE.Object3D;
  recoilGroup?: THREE.Object3D;
  radar?: THREE.Object3D;
  flagMesh?: THREE.Mesh;
  rotorMain?: THREE.Object3D;
  rotorTail?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  muzzlePoint?: THREE.Object3D;
  searchBeam?: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
}

export interface BuiltModel {
  group: THREE.Group;
  handles: AnimatedRigHandles;
}

// Extrude a 2D side profile (in Z-Y plane) across width X for realistic sloped hulls & fuselages
function createSideProfileGeo(
  pointsZY: [number, number][],
  width: number,
  bevel = 0.04
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  // Rotate so profile X becomes +Z (forward) and extrusion depth becomes X (width)
  geo.rotateY(-Math.PI / 2);
  return geo;
}

// Extrude a 2D top-down planform (X-Z) vertically by height Y (for boat hulls, carrier decks, swept wings)
function createPlanformGeo(
  pointsXZ: [number, number][],
  height: number,
  bevel = 0.04
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pointsXZ[0][0], pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i++) {
    shape.lineTo(pointsXZ[i][0], pointsXZ[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.04, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  return geo;
}

// Realistic turned artillery / autocannon barrel with bore evacuator & slotted muzzle brake
function createSculptedBarrelGeo(length: number, radius: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.005, 0),
    new THREE.Vector2(radius * 1.45, 0),
    new THREE.Vector2(radius * 1.42, length * 0.2),
    new THREE.Vector2(radius * 1.05, length * 0.24),
    new THREE.Vector2(radius * 1.0, length * 0.44),
    new THREE.Vector2(radius * 1.28, length * 0.47),
    new THREE.Vector2(radius * 1.28, length * 0.58),
    new THREE.Vector2(radius * 0.88, length * 0.62),
    new THREE.Vector2(radius * 0.82, length * 0.88),
    new THREE.Vector2(radius * 1.25, length * 0.9),
    new THREE.Vector2(radius * 1.25, length),
    new THREE.Vector2(radius * 0.42, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function addShadowDisc(group: THREE.Group, radius: number, tex: THREE.CanvasTexture): void {
  const shadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), shadowMat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.025;
  plane.renderOrder = 1;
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

// Helper to add a row of realistic pillowy burlap sandbags
function addSandbagRow(
  parent: THREE.Object3D,
  hitMeshes: THREE.Mesh[],
  mat: THREE.Material,
  count: number,
  span: number,
  y: number,
  z: number,
  stagger = 0
): void {
  const bagGeo = new THREE.CapsuleGeometry(0.19, Math.max(0.18, span / count - 0.34), 4, 8);
  bagGeo.rotateZ(Math.PI / 2);
  const step = span / count;
  const start = -span / 2 + step / 2 + stagger;
  for (let i = 0; i < count; i++) {
    const bag = makePart(bagGeo, mat, start + i * step, y, z);
    bag.scale.set(1, 0.72, 1.15);
    parent.add(bag);
    hitMeshes.push(bag);
  }
}

export function buildCommandHqModel(textures: PixelTextureLibrary): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.paradeConcrete,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xa6aaa2,
    roughness: 0.88,
    metalness: 0.05,
  });
  const oliveMat = new THREE.MeshStandardMaterial({
    map: textures.oliveArmor,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.64,
    metalness: 0.25,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x353d45,
    roughness: 0.38,
    metalness: 0.78,
  });
  const sandMat = new THREE.MeshStandardMaterial({
    map: textures.sandbagWeave,
    normalMap: textures.sandbagNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.94,
    metalness: 0.02,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: textures.hazardStripe,
    roughness: 0.72,
    metalness: 0.14,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a384a,
    emissive: 0x1d4e68,
    emissiveIntensity: 0.75,
    roughness: 0.12,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });

  // 1. Concrete foundation apron with sloped curbing
  const base = makePart(new THREE.BoxGeometry(6.2, 0.38, 6.2), concreteMat, 0, 0.19, 0);
  // 2. Sloped reinforced concrete bunker walls (angled fortress profile)
  const bunkerGeo = createSideProfileGeo(
    [
      [-2.3, -1.15],
      [2.3, -1.15],
      [2.05, 1.15],
      [-2.05, 1.15],
    ],
    4.9,
    0.08
  );
  const body = makePart(bunkerGeo, concreteMat, 0, 1.48, 0);
  // 3. Armored steel upper command cab & parapet roof
  const parapet = makePart(new THREE.BoxGeometry(4.5, 0.34, 4.3), concreteMat, 0, 2.75, 0);
  const upperCab = makePart(new THREE.BoxGeometry(3.1, 1.05, 2.9), oliveMat, 0, 3.32, -0.2);
  const roofOverhang = makePart(new THREE.BoxGeometry(3.45, 0.18, 3.25), steelMat, 0, 3.88, -0.2);
  // 4. Recessed ballistic command observation slit + armor mullions
  const visor = makePart(new THREE.BoxGeometry(2.5, 0.36, 0.16), glassMat, 0, 3.38, 1.24, false);
  const mullionL = makePart(new THREE.BoxGeometry(0.1, 0.4, 0.22), steelMat, -0.82, 3.38, 1.26);
  const mullionR = makePart(new THREE.BoxGeometry(0.1, 0.4, 0.22), steelMat, 0.82, 3.38, 1.26);
  // 5. Recessed steel blast door + frame + safety threshold
  const doorFrame = makePart(new THREE.BoxGeometry(1.75, 1.85, 0.28), steelMat, 0, 1.28, 2.15);
  const door = makePart(new THREE.BoxGeometry(1.38, 1.62, 0.34), oliveMat, 0, 1.24, 2.18);
  const threshold = makePart(new THREE.BoxGeometry(2.1, 0.14, 0.55), hazardMat, 0, 0.42, 2.38);

  // 6. Corner Hesco sandbag bastions & rooftop sandbags
  const hescoGeo = new THREE.BoxGeometry(1.18, 1.15, 1.18);
  const h1 = makePart(hescoGeo, sandMat, -2.55, 0.95, 2.45);
  const h2 = makePart(hescoGeo, sandMat, 2.55, 0.95, 2.45);
  const h3 = makePart(hescoGeo, sandMat, -2.55, 0.95, -2.45);
  const h4 = makePart(hescoGeo, sandMat, 2.55, 0.95, -2.45);

  // 7. Side diesel generator + exhaust stack
  const genBox = makePart(new THREE.BoxGeometry(0.85, 0.95, 1.55), oliveMat, -2.75, 0.85, 0.1);
  const exhaust = makePart(new THREE.CylinderGeometry(0.08, 0.09, 1.65, 8), steelMat, -2.9, 1.85, -0.45);

  // 8. Rooftop comms mast & weathered unit banner flag
  const flagPole = makePart(new THREE.CylinderGeometry(0.055, 0.08, 3.1, 8), steelMat, -1.25, 5.4, -0.9);
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xb9382c,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const flagMesh = makePart(new THREE.PlaneGeometry(1.45, 0.72, 6, 1), flagMat, -0.52, 6.45, -0.9, false);

  // 9. Rotating tactical parabolic radar dish
  const radar = new THREE.Group();
  radar.position.set(1.05, 3.98, -0.45);
  const rPed = makePart(new THREE.CylinderGeometry(0.2, 0.3, 0.65, 10), steelMat, 0, 0.32, 0);
  const dishPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.5, 0.1),
    new THREE.Vector2(0.92, 0.34),
    new THREE.Vector2(0.88, 0.39),
    new THREE.Vector2(0.01, 0.06),
  ];
  const rDish = makePart(new THREE.LatheGeometry(dishPts, 14), concreteMat, 0, 0.82, 0.08);
  rDish.rotation.x = Math.PI / 2 - 0.32;
  const rBoom = makePart(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 6), steelMat, 0, 0.85, 0.36);
  rBoom.rotation.x = Math.PI / 2;
  const rFeed = makePart(new THREE.CylinderGeometry(0.11, 0.07, 0.16, 8), steelMat, 0, 0.85, 0.66);
  rFeed.rotation.x = Math.PI / 2;
  radar.add(rPed, rDish, rBoom, rFeed);

  [
    base, body, parapet, upperCab, roofOverhang, visor, mullionL, mullionR,
    doorFrame, door, threshold, h1, h2, h3, h4, genBox, exhaust, flagPole, flagMesh,
  ].forEach((m) => {
    group.add(m);
    hitMeshes.push(m);
  });
  group.add(radar);
  addShadowDisc(group, 4.1, textures.contactShadow);

  return { group, handles: { radar, flagMesh, hitMeshes } };
}

export function buildStructureModel(
  type: StructureType,
  textures: PixelTextureLibrary,
  level = 1
): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };

  const sandMat = new THREE.MeshStandardMaterial({
    map: textures.sandbagWeave,
    normalMap: textures.sandbagNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: level >= 2 ? 0xc2c0b2 : 0xd9cbb0,
    roughness: 0.94,
    metalness: 0.02,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.paradeConcrete,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.86,
    metalness: 0.05,
  });
  const oliveMat = new THREE.MeshStandardMaterial({
    map: textures.oliveArmor,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: level >= 3 ? 0x8e9a7e : level === 2 ? 0x7a856b : 0x6b755d,
    roughness: 0.62,
    metalness: 0.28,
  });
  const gunMetal = new THREE.MeshStandardMaterial({
    color: level >= 3 ? 0x5c6874 : 0x262d34,
    roughness: 0.34,
    metalness: 0.84,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb59449,
    roughness: 0.32,
    metalness: 0.82,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: textures.hazardStripe,
    roughness: 0.72,
    metalness: 0.14,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodCrate,
    roughness: 0.84,
    metalness: 0.06,
  });

  if (type === StructureType.SANDBAG) {
    // Realistic staggered stacked burlap sandbags + timber/steel brace posts
    addSandbagRow(group, hitMeshes, sandMat, 4, 3.2, 0.18, 0.22, 0);
    addSandbagRow(group, hitMeshes, sandMat, 4, 3.2, 0.18, -0.22, 0.18);
    addSandbagRow(group, hitMeshes, sandMat, 4, 3.05, 0.46, 0.14, 0.12);
    addSandbagRow(group, hitMeshes, sandMat, 4, 3.05, 0.46, -0.14, -0.1);
    addSandbagRow(group, hitMeshes, level >= 2 ? concreteMat : sandMat, 3, 2.75, 0.76, 0, 0);

    const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 1.35, 8);
    const postL = makePart(postGeo, gunMetal, -1.62, 0.68, 0);
    const postR = makePart(postGeo, gunMetal, 1.62, 0.68, 0);
    group.add(postL, postR);
    hitMeshes.push(postL, postR);

    if (level >= 2) {
      const jerseyWall = makePart(
        createSideProfileGeo([[-0.45, -0.5], [0.45, -0.5], [0.22, 0.5], [-0.22, 0.5]], 3.1, 0.04),
        concreteMat,
        0,
        0.52,
        -0.38
      );
      group.add(jerseyWall);
      hitMeshes.push(jerseyWall);
    }
    if (level >= 3) {
      for (let i = -1; i <= 1; i++) {
        const wire = makePart(new THREE.TorusGeometry(0.32, 0.035, 6, 14), gunMetal, i * 0.95, 1.18, 0.08);
        wire.rotation.y = 0.4;
        group.add(wire);
        hitMeshes.push(wire);
      }
    }
    addShadowDisc(group, 1.95, textures.contactShadow);
  } else if (type === StructureType.RAZOR_WIRE) {
    // Realistic concertina wire coils strung between angled steel pickets + M15 mines
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.15;
      const picket1 = makePart(new THREE.CylinderGeometry(0.045, 0.055, 1.1, 6), gunMetal, x, 0.48, -0.15);
      picket1.rotation.x = 0.26;
      const picket2 = makePart(new THREE.CylinderGeometry(0.045, 0.055, 1.1, 6), gunMetal, x, 0.48, 0.15);
      picket2.rotation.x = -0.26;
      group.add(picket1, picket2);
      hitMeshes.push(picket1, picket2);
    }
    for (let c = -3; c <= 3; c++) {
      const coil = makePart(new THREE.TorusGeometry(0.46, 0.035, 6, 16), gunMetal, c * 0.44, 0.46, (c % 2) * 0.12);
      coil.rotation.y = 0.55 + c * 0.12;
      coil.rotation.x = 0.15;
      group.add(coil);
      hitMeshes.push(coil);
    }
    // Realistic olive anti-personnel/anti-tank pressure mines
    const mineMat = new THREE.MeshStandardMaterial({ color: 0x4b543b, roughness: 0.65, metalness: 0.3 });
    const fuseMat = new THREE.MeshStandardMaterial({
      color: 0xd9483b,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.7,
      roughness: 0.4,
    });
    [
      [-0.68, 0.76],
      [0.72, -0.74],
      [0.05, 0.85],
    ].forEach(([mx, mz]) => {
      const disc = makePart(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 12), mineMat, mx, 0.07, mz);
      const cap = makePart(new THREE.CylinderGeometry(0.09, 0.11, 0.07, 8), fuseMat, mx, 0.15, mz, false);
      group.add(disc, cap);
      hitMeshes.push(disc);
    });
    addShadowDisc(group, 1.85, textures.contactShadow);
  } else if (type === StructureType.HMG_BUNKER) {
    // Reinforced concrete slab + circular sandbag revetment + twin M2 .50 cal HMG nest
    const slab = makePart(new THREE.CylinderGeometry(1.62, 1.72, 0.22, 16), concreteMat, 0, 0.11, 0);
    const revetment = makePart(new THREE.CylinderGeometry(1.36, 1.54, 0.92, 16), sandMat, 0, 0.65, 0);
    const innerRing = makePart(new THREE.CylinderGeometry(0.95, 1.05, 0.45, 14), concreteMat, 0, 1.18, 0);
    const pedestal = makePart(new THREE.CylinderGeometry(0.26, 0.38, 0.75, 10), gunMetal, 0, 1.38, 0);
    [slab, revetment, innerRing, pedestal].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });

    const turret = new THREE.Group();
    turret.position.set(0, 1.75, 0);
    // Angled armored ballistic gun shield
    const shieldMain = makePart(new THREE.BoxGeometry(1.36, 0.76, 0.12), oliveMat, 0, 0.26, 0.48);
    shieldMain.rotation.x = -0.18;
    const shieldL = makePart(new THREE.BoxGeometry(0.1, 0.74, 0.48), oliveMat, -0.68, 0.26, 0.26);
    const shieldR = makePart(new THREE.BoxGeometry(0.1, 0.74, 0.48), oliveMat, 0.68, 0.26, 0.26);
    const receiver = makePart(new THREE.BoxGeometry(0.68, 0.38, 1.05), gunMetal, 0, 0.14, 0.08);
    const ammoCan = makePart(new THREE.BoxGeometry(0.32, 0.34, 0.46), oliveMat, 0.54, 0.1, 0.02);
    const belt = makePart(new THREE.BoxGeometry(0.22, 0.08, 0.26), brassMat, 0.36, 0.18, 0.02);

    const recoilGroup = new THREE.Group();
    const barrelGeo = createSculptedBarrelGeo(1.62, 0.07);
    const barrelL = makePart(barrelGeo, gunMetal, -0.19, 0.2, 0.36);
    const barrelR = makePart(barrelGeo, gunMetal, 0.19, 0.2, 0.36);
    recoilGroup.add(barrelL, barrelR);
    if (level >= 3) {
      const barrelMid = makePart(barrelGeo, brassMat, 0, 0.36, 0.36);
      recoilGroup.add(barrelMid);
      hitMeshes.push(barrelMid);
    }

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.2, 2.02);
    turret.add(shieldMain, shieldL, shieldR, receiver, ammoCan, belt, recoilGroup, muzzle);
    [shieldMain, receiver, ammoCan, barrelL, barrelR].forEach((m) => hitMeshes.push(m));
    group.add(turret);
    handles.turret = turret;
    handles.recoilGroup = recoilGroup;
    handles.muzzlePoint = muzzle;
    addShadowDisc(group, 2.05, textures.contactShadow);
  } else if (type === StructureType.MORTAR_PIT) {
    const wall = makePart(new THREE.CylinderGeometry(1.58, 1.78, 0.78, 16), sandMat, 0, 0.39, 0);
    const floor = makePart(new THREE.CylinderGeometry(1.3, 1.3, 0.18, 16), concreteMat, 0, 0.09, 0);
    const crate = makePart(new THREE.BoxGeometry(0.68, 0.42, 0.48), woodMat, -0.84, 0.39, -0.58);
    // Stacked green mortar shell canisters
    const tubeAmmoGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.78, 8);
    tubeAmmoGeo.rotateZ(Math.PI / 2);
    const a1 = makePart(tubeAmmoGeo, oliveMat, 0.78, 0.28, -0.62);
    const a2 = makePart(tubeAmmoGeo, oliveMat, 0.78, 0.48, -0.56);

    const turret = new THREE.Group();
    turret.position.set(0, 0.42, 0);
    const basePlate = makePart(new THREE.CylinderGeometry(0.66, 0.72, 0.16, 12), gunMetal, 0, 0.08, 0);
    const recoilGroup = new THREE.Group();
    const tube = makePart(createSculptedBarrelGeo(2.05, 0.2), gunMetal, 0, 0.24, -0.14);
    tube.rotation.x = -Math.PI / 3.05;
    recoilGroup.add(tube);

    const bipodL = makePart(new THREE.CylinderGeometry(0.05, 0.055, 1.28, 8), oliveMat, -0.34, 0.68, 0.56);
    bipodL.rotation.z = -0.25;
    const bipodR = makePart(new THREE.CylinderGeometry(0.05, 0.055, 1.28, 8), oliveMat, 0.34, 0.68, 0.56);
    bipodR.rotation.z = 0.25;
    const collar = makePart(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 10), brassMat, 0, 1.24, 0.52);
    collar.rotation.x = -Math.PI / 3.05;
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 1.92, 0.88);

    turret.add(basePlate, recoilGroup, bipodL, bipodR, collar, muzzle);
    [wall, floor, crate, a1, a2, basePlate, tube, bipodL, bipodR].forEach((m) => hitMeshes.push(m));
    group.add(wall, floor, crate, a1, a2, turret);
    handles.turret = turret;
    handles.recoilGroup = recoilGroup;
    handles.muzzlePoint = muzzle;
    addShadowDisc(group, 2.1, textures.contactShadow);
  } else if (type === StructureType.SEARCHLIGHT) {
    // Open 4-leg steel lattice truss tower + diesel generator + gimbaled halogen floodlight
    const pad = makePart(new THREE.BoxGeometry(2.3, 0.28, 2.3), concreteMat, 0, 0.14, 0);
    const gen = makePart(new THREE.BoxGeometry(0.95, 0.72, 0.72), oliveMat, 0.52, 0.62, -0.45);
    const deck = makePart(new THREE.BoxGeometry(1.45, 0.14, 1.45), gunMetal, 0, 3.45, 0);
    [pad, gen, deck].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });
    const legGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6);
    [
      [-0.55, -0.55],
      [0.55, -0.55],
      [-0.55, 0.55],
      [0.55, 0.55],
    ].forEach(([lx, lz]) => {
      const leg = makePart(legGeo, gunMetal, lx, 1.75, lz);
      group.add(leg);
      hitMeshes.push(leg);
    });
    // Cross-bracing rings
    [1.1, 2.3].forEach((by) => {
      const brace = makePart(new THREE.BoxGeometry(1.16, 0.08, 1.16), gunMetal, 0, by, 0);
      group.add(brace);
    });

    const turret = new THREE.Group();
    turret.position.set(0, 3.65, 0);
    const yoke = makePart(new THREE.BoxGeometry(1.12, 0.14, 0.3), gunMetal, 0, 0.05, 0);
    const drum = makePart(new THREE.CylinderGeometry(0.46, 0.42, 0.96, 14), oliveMat, 0, 0.45, 0);
    drum.rotation.x = Math.PI / 2;
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff8e1,
      emissive: 0xffe4a0,
      emissiveIntensity: 2.2,
      roughness: 0.08,
      clearcoat: 1.0,
    });
    const lens = makePart(new THREE.CylinderGeometry(0.39, 0.39, 0.12, 14), lensMat, 0, 0.45, 0.48, false);
    lens.rotation.x = Math.PI / 2;

    const beamGeo = new THREE.ConeGeometry(4.6, 19.5, 18, 1, true);
    beamGeo.translate(0, -9.75, 0);
    beamGeo.rotateX(-Math.PI / 2 + 0.18);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2cc,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0.45, 0.52);
    turret.add(yoke, drum, lens, beam);
    [yoke, drum, lens].forEach((m) => hitMeshes.push(m));
    group.add(turret);
    handles.turret = turret;
    handles.searchBeam = beam;
    addShadowDisc(group, 1.75, textures.contactShadow);
  } else if (type === StructureType.AMMO_DEPOT) {
    const pad = makePart(new THREE.BoxGeometry(3.25, 0.22, 2.85), concreteMat, 0, 0.11, 0);
    const c1 = makePart(new THREE.BoxGeometry(0.96, 0.72, 0.84), woodMat, -0.78, 0.58, 0.32);
    const c2 = makePart(new THREE.BoxGeometry(0.96, 0.72, 0.84), woodMat, 0.48, 0.58, 0.36);
    const c3 = makePart(new THREE.BoxGeometry(0.84, 0.62, 0.74), woodMat, -0.18, 1.24, 0.28);
    const drum = makePart(new THREE.CylinderGeometry(0.3, 0.3, 0.82, 10), oliveMat, 0.96, 0.62, -0.52);
    const roof = makePart(new THREE.BoxGeometry(2.9, 0.14, 2.5), oliveMat, 0, 2.34, 0);
    roof.rotation.x = 0.08;
    const beamTrim = makePart(new THREE.BoxGeometry(2.94, 0.12, 0.16), hazardMat, 0, 2.22, 1.2);
    const postGeo = new THREE.CylinderGeometry(0.075, 0.085, 2.2, 8);
    const p1 = makePart(postGeo, gunMetal, -1.24, 1.18, -1.0);
    const p2 = makePart(postGeo, gunMetal, 1.24, 1.18, -1.0);
    const p3 = makePart(postGeo, gunMetal, -1.24, 1.18, 1.0);
    const p4 = makePart(postGeo, gunMetal, 1.24, 1.18, 1.0);
    [pad, c1, c2, c3, drum, roof, beamTrim, p1, p2, p3, p4].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });
    addShadowDisc(group, 2.0, textures.contactShadow);
  } else if (type === StructureType.COMMS_RELAY) {
    const pad = makePart(new THREE.BoxGeometry(2.85, 0.26, 2.85), concreteMat, 0, 0.13, 0);
    const shelter = makePart(new THREE.BoxGeometry(1.95, 1.25, 1.75), oliveMat, -0.1, 0.88, 0);
    const acUnit = makePart(new THREE.BoxGeometry(0.45, 0.55, 0.65), gunMetal, 0.98, 0.88, 0);
    const mast = makePart(new THREE.CylinderGeometry(0.1, 0.18, 2.65, 8), gunMetal, 0, 2.68, 0);
    const radar = new THREE.Group();
    radar.position.set(0, 4.02, 0);
    const dishPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.58, 0.12),
      new THREE.Vector2(1.06, 0.42),
      new THREE.Vector2(1.02, 0.46),
      new THREE.Vector2(0.01, 0.06),
    ];
    const dish = makePart(new THREE.LatheGeometry(dishPts, 14), concreteMat, 0, 0.18, 0.2);
    dish.rotation.x = Math.PI / 2 - 0.35;
    const feed = makePart(new THREE.CylinderGeometry(0.09, 0.06, 0.55, 8), gunMetal, 0, 0.36, 0.55);
    feed.rotation.x = Math.PI / 2 - 0.35;
    radar.add(dish, feed);
    [pad, shelter, acUnit, mast, dish, feed].forEach((m) => hitMeshes.push(m));
    group.add(pad, shelter, acUnit, mast, radar);
    handles.radar = radar;
    addShadowDisc(group, 1.9, textures.contactShadow);
  } else if (type === StructureType.MED_TENT) {
    // Authentic arched GP-medium military field hospital tent
    const medMat = new THREE.MeshStandardMaterial({
      map: textures.medCanvas,
      roughness: 0.9,
      metalness: 0.02,
    });
    const base = makePart(new THREE.BoxGeometry(3.3, 0.18, 2.8), concreteMat, 0, 0.09, 0);
    const archGeo = new THREE.CylinderGeometry(1.3, 1.38, 2.85, 14, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    const canopy = makePart(archGeo, medMat, 0, 0.65, 0);
    const lowerWall = makePart(new THREE.BoxGeometry(2.68, 0.56, 2.75), oliveMat, 0, 0.44, 0);
    const entry = makePart(new THREE.BoxGeometry(0.95, 1.25, 0.16), gunMetal, 0, 0.82, 1.38);
    const warmLight = makePart(
      new THREE.BoxGeometry(0.72, 0.14, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
      }),
      0,
      1.54,
      1.42,
      false
    );
    [base, canopy, lowerWall, entry, warmLight].forEach((m) => {
      group.add(m);
      hitMeshes.push(m);
    });
    addShadowDisc(group, 2.05, textures.contactShadow);
  }

  return { group, handles };
}

export function buildUnitModel(role: UnitRole, textures: PixelTextureLibrary): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };

  const oliveMat = new THREE.MeshStandardMaterial({
    map: textures.oliveArmor,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.64,
    metalness: 0.24,
  });
  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x252b31,
    roughness: 0.34,
    metalness: 0.82,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e22,
    roughness: 0.9,
    metalness: 0.06,
  });

  if (role === UnitRole.IFV_TANK) {
    // Realistic M2 Bradley / Infantry Fighting Vehicle with sloped armored hull profile
    const hullGeo = createSideProfileGeo(
      [
        [-2.2, -0.45],
        [1.85, -0.45],
        [2.32, 0.05],
        [1.55, 0.52],
        [-2.05, 0.52],
        [-2.25, 0.18],
      ],
      2.62,
      0.06
    );
    const hull = makePart(hullGeo, oliveMat, 0, 1.02, 0);
    // Side ERA reactive armor skirts
    const skirtL = makePart(new THREE.BoxGeometry(0.18, 0.56, 4.15), oliveMat, -1.44, 0.86, -0.05);
    const skirtR = makePart(new THREE.BoxGeometry(0.18, 0.56, 4.15), oliveMat, 1.44, 0.86, -0.05);
    // Track assemblies + 6 roadwheels per side
    const trackGeo = createSideProfileGeo(
      [
        [-1.95, -0.32],
        [1.95, -0.32],
        [2.24, 0.15],
        [1.92, 0.34],
        [-1.92, 0.34],
        [-2.22, 0.15],
      ],
      0.5,
      0.04
    );
    const treadL = makePart(trackGeo, rubberMat, -1.25, 0.42, 0);
    const treadR = makePart(trackGeo, rubberMat, 1.25, 0.42, 0);
    const wheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.56, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    for (let wi = -1.65; wi <= 1.66; wi += 0.66) {
      const wL = makePart(wheelGeo, gunMetal, -1.27, 0.34, wi);
      const wR = makePart(wheelGeo, gunMetal, 1.27, 0.34, wi);
      group.add(wL, wR);
    }
    // Headlights & rear ramp detail
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfde68a,
      emissiveIntensity: 1.9,
    });
    const hlL = makePart(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 8), lightMat, -0.92, 1.12, 2.08, false);
    hlL.rotation.x = Math.PI / 2;
    const hlR = makePart(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 8), lightMat, 0.92, 1.12, 2.08, false);
    hlR.rotation.x = Math.PI / 2;

    // Sloped Armored Turret + TOW Missile Launcher + 30mm Bushmaster Autocannon
    const turret = new THREE.Group();
    turret.position.set(0, 1.56, -0.15);
    const turretGeo = createSideProfileGeo(
      [
        [-1.12, -0.34],
        [1.1, -0.34],
        [0.88, 0.34],
        [-0.95, 0.34],
      ],
      1.78,
      0.06
    );
    const tBody = makePart(turretGeo, oliveMat, 0, 0.3, 0);
    const mantlet = makePart(new THREE.BoxGeometry(0.68, 0.44, 0.56), gunMetal, 0, 0.3, 1.05);
    const towPod = makePart(new THREE.BoxGeometry(0.42, 0.5, 1.22), oliveMat, -1.14, 0.42, -0.1);
    const cupola = makePart(new THREE.CylinderGeometry(0.36, 0.4, 0.24, 12), gunMetal, 0.36, 0.72, -0.22);
    const antenna1 = makePart(new THREE.CylinderGeometry(0.018, 0.028, 1.9, 6), gunMetal, 0.74, 1.38, -0.78, false);
    const antenna2 = makePart(new THREE.CylinderGeometry(0.018, 0.028, 1.5, 6), gunMetal, -0.74, 1.18, -0.78, false);

    const recoilGroup = new THREE.Group();
    const barrel = makePart(createSculptedBarrelGeo(2.85, 0.1), gunMetal, 0, 0.32, 1.18);
    recoilGroup.add(barrel);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.32, 4.05);
    turret.add(tBody, mantlet, towPod, cupola, antenna1, antenna2, recoilGroup, muzzle);

    [hull, skirtL, skirtR, treadL, treadR, tBody, mantlet, towPod, cupola, barrel].forEach((m) =>
      hitMeshes.push(m)
    );
    group.add(hull, skirtL, skirtR, treadL, treadR, hlL, hlR, turret);
    handles.turret = turret;
    handles.recoilGroup = recoilGroup;
    handles.muzzlePoint = muzzle;
    addShadowDisc(group, 2.75, textures.contactShadow);
    return { group, handles };
  }

  if (role === UnitRole.PATROL_BOAT) {
    // Sleek Coastal Riverine / Mk VI Patrol Craft with pointed planform V-hull
    const navalGray = new THREE.MeshStandardMaterial({
      color: 0x52616e,
      normalMap: textures.armorNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.46,
      metalness: 0.44,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x323b44,
      roughness: 0.78,
      metalness: 0.18,
    });
    const hullGeo = createPlanformGeo(
      [
        [0, 3.9],
        [1.15, 2.2],
        [1.42, 0.4],
        [1.36, -3.2],
        [-1.36, -3.2],
        [-1.42, 0.4],
        [-1.15, 2.2],
      ],
      0.95,
      0.08
    );
    const hull = makePart(hullGeo, navalGray, 0, 0.46, 0);
    const rubRail = makePart(
      createPlanformGeo(
        [
          [0, 4.02],
          [1.22, 2.25],
          [1.5, 0.4],
          [1.44, -3.28],
          [-1.44, -3.28],
          [-1.5, 0.4],
          [-1.22, 2.25],
        ],
        0.18,
        0.04
      ),
      rubberMat,
      0,
      0.86,
      0
    );
    const deck = makePart(new THREE.BoxGeometry(2.35, 0.08, 5.2), deckMat, 0, 0.94, -0.35);

    // Sloped Armored Pilothouse
    const cabinGeo = createSideProfileGeo(
      [
        [-1.45, -0.55],
        [1.25, -0.55],
        [0.85, 0.55],
        [-1.35, 0.55],
      ],
      1.85,
      0.06
    );
    const cabin = makePart(cabinGeo, navalGray, 0, 1.48, -0.55);
    const glass = makePart(
      new THREE.BoxGeometry(1.62, 0.4, 0.14),
      new THREE.MeshPhysicalMaterial({
        color: 0x0f2536,
        emissive: 0x0c344d,
        emissiveIntensity: 0.5,
        roughness: 0.08,
        metalness: 0.4,
        clearcoat: 1.0,
      }),
      0,
      1.66,
      0.46,
      false
    );
    glass.rotation.x = -0.3;
    const mast = makePart(new THREE.CylinderGeometry(0.06, 0.1, 1.3, 8), gunMetal, 0, 2.55, -0.95);
    const radar = makePart(new THREE.BoxGeometry(1.15, 0.12, 0.2), new THREE.MeshStandardMaterial({ color: 0xd8dee4, roughness: 0.5 }), 0, 3.12, -0.95);
    // Navigation lights
    const navL = makePart(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }), -0.96, 2.02, 0.1, false);
    const navR = makePart(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }), 0.96, 2.02, 0.1, false);

    // Forward Stabilized Remote Weapon Station
    const turret = new THREE.Group();
    turret.position.set(0, 1.0, 1.85);
    const mount = makePart(new THREE.CylinderGeometry(0.32, 0.42, 0.44, 12), gunMetal, 0, 0.22, 0);
    const recoilGroup = new THREE.Group();
    const gun = makePart(createSculptedBarrelGeo(1.55, 0.075), gunMetal, 0, 0.42, 0.14);
    recoilGroup.add(gun);
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.42, 1.72);
    turret.add(mount, recoilGroup, muzzle);

    [hull, rubRail, deck, cabin, glass, mast, radar, mount, gun].forEach((m) => hitMeshes.push(m));
    group.add(hull, rubRail, deck, cabin, glass, mast, radar, navL, navR, turret);
    handles.turret = turret;
    handles.recoilGroup = recoilGroup;
    handles.radar = radar;
    handles.muzzlePoint = muzzle;
    return { group, handles };
  }

  if (role === UnitRole.GUNSHIP) {
    // Realistic AH-64 Apache / Attack Helicopter silhouette
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3a423a,
      normalMap: textures.armorNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.52,
      metalness: 0.42,
    });
    const canopyMat = new THREE.MeshPhysicalMaterial({
      color: 0x102331,
      roughness: 0.08,
      metalness: 0.45,
      clearcoat: 1.0,
    });
    const fuselageGeo = createSideProfileGeo(
      [
        [-2.2, -0.35],
        [1.8, -0.45],
        [2.9, -0.15],
        [2.25, 0.35],
        [0.85, 0.72],
        [-1.5, 0.62],
        [-2.3, 0.15],
      ],
      1.32,
      0.08
    );
    const fuselage = makePart(fuselageGeo, bodyMat, 0, 0.92, 0.15);
    const canopy = makePart(
      createSideProfileGeo(
        [
          [-0.65, -0.2],
          [1.35, -0.22],
          [0.75, 0.38],
          [-0.45, 0.42],
        ],
        1.04,
        0.04
      ),
      canopyMat,
      0,
      1.32,
      1.28
    );
    // Twin side turbine nacelles
    const engGeo = new THREE.CylinderGeometry(0.28, 0.3, 2.0, 10);
    engGeo.rotateX(Math.PI / 2);
    const engL = makePart(engGeo, bodyMat, -0.82, 1.32, -0.35);
    const engR = makePart(engGeo, bodyMat, 0.82, 1.32, -0.35);
    // Tapered tail boom + horizontal stabilator + swept fin
    const tailBoom = makePart(new THREE.CylinderGeometry(0.14, 0.32, 3.85, 8), bodyMat, 0, 1.02, -3.55);
    tailBoom.rotation.x = Math.PI / 2;
    const tailFin = makePart(
      createSideProfileGeo([[-0.45, -0.5], [0.25, -0.5], [0.55, 0.85], [-0.15, 0.85]], 0.14, 0.02),
      bodyMat,
      0,
      1.55,
      -5.25
    );
    const tailStab = makePart(new THREE.BoxGeometry(2.1, 0.1, 0.48), bodyMat, 0, 0.95, -4.95);
    // Stub wings + Hydra rocket pods + Hellfire rails
    const wingGeo = new THREE.BoxGeometry(1.75, 0.16, 0.82);
    const wingL = makePart(wingGeo, bodyMat, -1.38, 0.85, 0.25);
    wingL.rotation.z = 0.14;
    const wingR = makePart(wingGeo, bodyMat, 1.38, 0.85, 0.25);
    wingR.rotation.z = -0.14;
    const podGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.2, 10);
    podGeo.rotateX(Math.PI / 2);
    const podL = makePart(podGeo, gunMetal, -1.92, 0.62, 0.38);
    const podR = makePart(podGeo, gunMetal, 1.92, 0.62, 0.38);
    // Chin TADS sensor ball + 30mm chain gun
    const sensor = makePart(new THREE.SphereGeometry(0.24, 10, 10), gunMetal, 0, 0.72, 2.95);
    const chainGun = makePart(createSculptedBarrelGeo(1.1, 0.055), gunMetal, 0, 0.42, 1.85);
    // Landing gear wheels
    const gearL = makePart(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10), rubberMat, -0.76, 0.2, 0.95);
    gearL.rotation.z = Math.PI / 2;
    const gearR = makePart(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10), rubberMat, 0.76, 0.2, 0.95);
    gearR.rotation.z = Math.PI / 2;

    const rotorMain = new THREE.Group();
    rotorMain.position.set(0, 1.92, 0.12);
    const mast = makePart(new THREE.CylinderGeometry(0.12, 0.18, 0.42, 10), gunMetal, 0, -0.16, 0, false);
    const dome = makePart(new THREE.CylinderGeometry(0.32, 0.28, 0.24, 12), bodyMat, 0, 0.16, 0, false);
    const blade1 = makePart(new THREE.BoxGeometry(7.8, 0.04, 0.26), rubberMat, 0, 0, 0, false);
    const blade2 = makePart(new THREE.BoxGeometry(0.26, 0.04, 7.8), rubberMat, 0, 0, 0, false);
    rotorMain.add(mast, dome, blade1, blade2);

    const rotorTail = new THREE.Group();
    rotorTail.position.set(0.2, 1.78, -5.32);
    const tBlade1 = makePart(new THREE.BoxGeometry(0.05, 1.48, 0.12), rubberMat, 0, 0, 0, false);
    const tBlade2 = makePart(new THREE.BoxGeometry(0.05, 0.12, 1.48), rubberMat, 0, 0, 0, false);
    rotorTail.add(tBlade1, tBlade2);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.42, 2.95);

    [fuselage, canopy, engL, engR, tailBoom, tailFin, tailStab, wingL, wingR, podL, podR, sensor, chainGun].forEach(
      (m) => hitMeshes.push(m)
    );
    group.add(
      fuselage, canopy, engL, engR, tailBoom, tailFin, tailStab,
      wingL, wingR, podL, podR, sensor, chainGun, gearL, gearR,
      rotorMain, rotorTail, muzzle
    );
    handles.rotorMain = rotorMain;
    handles.rotorTail = rotorTail;
    handles.muzzlePoint = muzzle;
    return { group, handles };
  }

  // Realistic Articulated Tactical Infantry Soldier (Anatomical Proportions)
  const camoColors: Record<string, { bdu: number; rig: number; patch: number; skin: number }> = {
    [UnitRole.RIFLEMAN]: { bdu: 0x545d47, rig: 0x3d4335, patch: 0x3b82f6, skin: 0xd19f7b },
    [UnitRole.BREACHER]: { bdu: 0x3b4248, rig: 0x2a2f35, patch: 0xd97706, skin: 0x8f6246 },
    [UnitRole.ENGINEER]: { bdu: 0x5c5844, rig: 0x454132, patch: 0xeab308, skin: 0xdcb08e },
    [UnitRole.MARKSMAN]: { bdu: 0x434f3d, rig: 0x323b2d, patch: 0x22c55e, skin: 0xd6a688 },
  };
  const pal = camoColors[role] || camoColors[UnitRole.RIFLEMAN];

  const bduMat = new THREE.MeshStandardMaterial({
    color: pal.bdu,
    normalMap: textures.sandbagNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.9,
    metalness: 0.04,
  });
  const rigMat = new THREE.MeshStandardMaterial({
    color: pal.rig,
    roughness: 0.82,
    metalness: 0.12,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: role === UnitRole.BREACHER ? 0x2d343b : 0x4a5340,
    roughness: 0.62,
    metalness: 0.18,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: pal.skin,
    roughness: 0.78,
    metalness: 0.02,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x2c2620,
    roughness: 0.84,
    metalness: 0.08,
  });
  const patchMat = new THREE.MeshStandardMaterial({
    color: pal.patch,
    emissive: pal.patch,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });

  // Articulated Left & Right Legs (pivoted near hip for natural stride)
  const makeLeg = (xOff: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOff, 0.72, 0);
    const thigh = makePart(new THREE.CapsuleGeometry(0.115, 0.28, 4, 8), bduMat, 0, -0.2, 0);
    const knee = makePart(new THREE.BoxGeometry(0.14, 0.12, 0.12), rubberMat, 0, -0.38, 0.07);
    const calf = makePart(new THREE.CapsuleGeometry(0.095, 0.26, 4, 8), bduMat, 0, -0.5, -0.02);
    const boot = makePart(new THREE.BoxGeometry(0.17, 0.15, 0.28), bootMat, 0, -0.64, 0.04);
    legGroup.add(thigh, knee, calf, boot);
    hitMeshes.push(thigh, calf, boot);
    return legGroup;
  };
  const leftLeg = makeLeg(-0.15);
  const rightLeg = makeLeg(0.15);

  // Sculpted Torso, MOLLE Plate Carrier, Mag Pouches & Assault Pack
  const pelvis = makePart(new THREE.CylinderGeometry(0.21, 0.2, 0.2, 10), bduMat, 0, 0.78, 0);
  const torso = makePart(new THREE.CapsuleGeometry(0.22, 0.34, 5, 10), bduMat, 0, 1.08, 0);
  torso.scale.set(1.18, 1.0, 0.84);
  const carrier = makePart(new THREE.BoxGeometry(0.46, 0.44, 0.34), rigMat, 0, 1.12, 0.02);
  const pouches = makePart(new THREE.BoxGeometry(0.38, 0.16, 0.12), rigMat, 0, 0.98, 0.21);
  const patch = makePart(new THREE.BoxGeometry(0.12, 0.08, 0.04), patchMat, 0, 1.24, 0.2, false);
  const pack = makePart(new THREE.BoxGeometry(0.36, 0.46, 0.22), rigMat, 0, 1.1, -0.26);
  const radioAnt = makePart(new THREE.CylinderGeometry(0.012, 0.014, 0.56, 5), gunMetal, -0.14, 1.56, -0.28, false);

  // Realistic Head, Neck, Curved ACH Helmet, Goggles & Headset
  const neck = makePart(new THREE.CylinderGeometry(0.085, 0.1, 0.14, 8), skinMat, 0, 1.4, 0);
  const head = makePart(new THREE.SphereGeometry(0.175, 12, 10), skinMat, 0, 1.56, 0.02);
  head.scale.set(0.92, 1.08, 0.98);
  const helmetDome = makePart(
    new THREE.SphereGeometry(0.205, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat,
    0,
    1.59,
    0.01
  );
  const nvgMount = makePart(new THREE.BoxGeometry(0.09, 0.09, 0.08), gunMetal, 0, 1.66, 0.2);
  const goggles = makePart(
    new THREE.BoxGeometry(0.28, 0.08, 0.07),
    new THREE.MeshPhysicalMaterial({ color: 0x16202a, roughness: 0.12, metalness: 0.4, clearcoat: 1.0 }),
    0,
    1.58,
    0.17,
    false
  );

  // Articulated Arms holding firearm
  const leftArm = makePart(new THREE.CapsuleGeometry(0.085, 0.38, 4, 8), bduMat, -0.26, 1.06, 0.22);
  leftArm.rotation.x = Math.PI / 2.6;
  leftArm.rotation.z = -0.35;
  const rightArm = makePart(new THREE.CapsuleGeometry(0.085, 0.36, 4, 8), bduMat, 0.3, 1.06, 0.14);
  rightArm.rotation.x = Math.PI / 2.8;
  rightArm.rotation.z = 0.15;

  // Multi-part Realistic Weapon Assembly inside Recoil Group
  const recoilGroup = new THREE.Group();
  const isSniper = role === UnitRole.MARKSMAN;
  const isShotgun = role === UnitRole.BREACHER;
  const isSaw = role === UnitRole.ENGINEER;
  const wLen = isSniper ? 1.42 : isShotgun ? 0.96 : isSaw ? 1.15 : 1.02;

  const stock = makePart(new THREE.BoxGeometry(0.07, 0.14, 0.28), rubberMat, 0.22, 1.06, 0.1);
  const receiver = makePart(new THREE.BoxGeometry(0.09, 0.14, 0.42), gunMetal, 0.22, 1.08, 0.42);
  const barrel = makePart(
    new THREE.CylinderGeometry(isSniper ? 0.028 : 0.022, 0.026, wLen * 0.65, 8),
    gunMetal,
    0.22,
    1.1,
    0.52 + wLen * 0.32
  );
  barrel.rotation.x = Math.PI / 2;
  const mag = makePart(
    new THREE.BoxGeometry(isSaw ? 0.16 : 0.06, isSaw ? 0.18 : 0.22, isSaw ? 0.16 : 0.09),
    isSaw ? oliveMat : gunMetal,
    0.22,
    0.94,
    0.48
  );
  recoilGroup.add(stock, receiver, barrel, mag);
  if (isSniper || role === UnitRole.RIFLEMAN) {
    const scope = makePart(
      new THREE.CylinderGeometry(0.032, 0.028, isSniper ? 0.36 : 0.18, 8),
      gunMetal,
      0.22,
      1.2,
      0.44
    );
    scope.rotation.x = Math.PI / 2;
    recoilGroup.add(scope);
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.22, 1.1, 0.56 + wLen * 0.65);

  [pelvis, torso, carrier, pouches, pack, head, helmetDome, leftArm, rightArm, receiver].forEach((m) =>
    hitMeshes.push(m)
  );
  group.add(
    leftLeg, rightLeg, pelvis, torso, carrier, pouches, patch, pack, radioAnt,
    neck, head, helmetDome, nvgMount, goggles, leftArm, rightArm, recoilGroup, muzzle
  );
  handles.leftLeg = leftLeg;
  handles.rightLeg = rightLeg;
  handles.recoilGroup = recoilGroup;
  handles.muzzlePoint = muzzle;
  addShadowDisc(group, 0.68, textures.contactShadow);

  return { group, handles };
}

export function buildZombieModel(type: ZombieType, textures: PixelTextureLibrary): BuiltModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const handles: AnimatedRigHandles = { hitMeshes };

  let scale = 1.02;
  let skinHex = 0x7b856f;
  let clothesHex = 0x3b3e38;
  let eyeHex = 0xe11d48;

  if (type === ZombieType.SPRINTER) {
    scale = 0.96;
    skinHex = 0x87776c;
    clothesHex = 0x6b2824;
    eyeHex = 0xf59e0b;
  } else if (type === ZombieType.SPITTER) {
    scale = 1.08;
    skinHex = 0x677a59;
    clothesHex = 0x2c362c;
    eyeHex = 0x84cc16;
  } else if (type === ZombieType.BREACHER) {
    scale = 1.48;
    skinHex = 0x636b65;
    clothesHex = 0x232a32;
    eyeHex = 0xea580c;
  } else if (type === ZombieType.PACK_ALPHA) {
    scale = 1.92;
    skinHex = 0x45323b;
    clothesHex = 0x1c171d;
    eyeHex = 0xff1e42;
  }

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    normalMap: textures.sandbagNormal,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughness: 0.76,
    metalness: 0.04,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    color: clothesHex,
    roughness: 0.92,
    metalness: 0.04,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeHex,
    emissive: eyeHex,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  // Articulated Gaunt Infected Limbs
  const makeZLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0.7, 0);
    const upper = makePart(new THREE.CapsuleGeometry(0.1, 0.28, 4, 8), clothMat, 0, -0.2, 0.02);
    const lower = makePart(new THREE.CapsuleGeometry(0.08, 0.28, 4, 8), skinMat, 0, -0.5, -0.02);
    leg.add(upper, lower);
    hitMeshes.push(upper, lower);
    return leg;
  };
  const leftLeg = makeZLeg(-0.15);
  const rightLeg = makeZLeg(0.15);

  const torso = makePart(new THREE.CapsuleGeometry(0.2, 0.38, 5, 10), clothMat, 0, 1.04, 0.08);
  torso.scale.set(1.12, 1.0, 0.8);
  torso.rotation.x = type === ZombieType.SPRINTER ? 0.42 : 0.24;

  const head = makePart(new THREE.SphereGeometry(0.175, 10, 10), skinMat, 0, 1.48, 0.22);
  head.scale.set(0.9, 1.12, 0.98);
  const eyeL = makePart(new THREE.SphereGeometry(0.036, 6, 6), eyeMat, -0.065, 1.5, 0.37, false);
  const eyeR = makePart(new THREE.SphereGeometry(0.036, 6, 6), eyeMat, 0.065, 1.5, 0.37, false);

  const makeZArm = (xOff: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOff, 1.24, 0.12);
    const seg = makePart(new THREE.CapsuleGeometry(0.075, 0.56, 4, 8), skinMat, 0, -0.02, 0.32);
    seg.rotation.x = Math.PI / 2 - 0.15;
    arm.add(seg);
    hitMeshes.push(seg);
    return arm;
  };
  const leftArm = makeZArm(-0.3);
  const rightArm = makeZArm(0.3);

  [torso, head].forEach((m) => hitMeshes.push(m));
  group.add(leftLeg, rightLeg, torso, head, eyeL, eyeR, leftArm, rightArm);

  if (type === ZombieType.SPITTER) {
    const sacMat = new THREE.MeshPhysicalMaterial({
      color: 0x84cc16,
      emissive: 0x4d7c0f,
      emissiveIntensity: 1.5,
      roughness: 0.26,
      clearcoat: 0.85,
    });
    const sac1 = makePart(new THREE.SphereGeometry(0.28, 10, 10), sacMat, 0, 1.12, -0.18);
    const sac2 = makePart(new THREE.SphereGeometry(0.18, 8, 8), sacMat, 0.2, 1.26, -0.08);
    const sac3 = makePart(new THREE.SphereGeometry(0.16, 8, 8), sacMat, -0.18, 1.0, -0.2);
    group.add(sac1, sac2, sac3);
    hitMeshes.push(sac1, sac2, sac3);
  } else if (type === ZombieType.BREACHER) {
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x26303b, roughness: 0.38, metalness: 0.78 });
    const shield = makePart(new THREE.BoxGeometry(0.78, 1.18, 0.14), armorMat, -0.44, 0.94, 0.58);
    const slit = makePart(new THREE.BoxGeometry(0.46, 0.1, 0.18), eyeMat, -0.44, 1.28, 0.58, false);
    const helm = makePart(new THREE.SphereGeometry(0.23, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), armorMat, 0, 1.52, 0.21);
    const pauldronL = makePart(new THREE.SphereGeometry(0.18, 8, 8), armorMat, -0.34, 1.26, 0.1);
    const pauldronR = makePart(new THREE.SphereGeometry(0.18, 8, 8), armorMat, 0.34, 1.26, 0.1);
    group.add(shield, slit, helm, pauldronL, pauldronR);
    hitMeshes.push(shield, helm, pauldronL, pauldronR);
  } else if (type === ZombieType.PACK_ALPHA) {
    const crestMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0x991b1b,
      emissiveIntensity: 1.25,
      roughness: 0.42,
    });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0x9e9582, roughness: 0.68 });
    const hornL = makePart(new THREE.ConeGeometry(0.09, 0.48, 7), boneMat, -0.15, 1.76, 0.2);
    hornL.rotation.z = 0.28;
    const hornR = makePart(new THREE.ConeGeometry(0.09, 0.48, 7), boneMat, 0.15, 1.76, 0.2);
    hornR.rotation.z = -0.28;
    const spine1 = makePart(new THREE.ConeGeometry(0.12, 0.44, 6), crestMat, 0, 1.32, -0.14);
    spine1.rotation.x = -0.65;
    const spine2 = makePart(new THREE.ConeGeometry(0.1, 0.36, 6), crestMat, 0, 0.96, -0.18);
    spine2.rotation.x = -0.75;
    const shoulderL = makePart(new THREE.SphereGeometry(0.22, 8, 8), skinMat, -0.34, 1.28, 0.1);
    const shoulderR = makePart(new THREE.SphereGeometry(0.22, 8, 8), skinMat, 0.34, 1.28, 0.1);
    group.add(hornL, hornR, spine1, spine2, shoulderL, shoulderR);
    hitMeshes.push(hornL, hornR, spine1, spine2);
  }

  group.scale.setScalar(scale);
  handles.leftLeg = leftLeg;
  handles.rightLeg = rightLeg;
  handles.leftArm = leftArm;
  handles.rightArm = rightArm;
  addShadowDisc(group, 0.64, textures.contactShadow);

  return { group, handles };
}

export function buildExplosiveBarrelModel(textures: PixelTextureLibrary): THREE.Group {
  const group = new THREE.Group();
  const barrelMat = new THREE.MeshStandardMaterial({
    map: textures.barrelRed,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.48,
    metalness: 0.52,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x2d343c,
    roughness: 0.36,
    metalness: 0.82,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xd99b26,
    emissive: 0x92400e,
    emissiveIntensity: 0.6,
    roughness: 0.4,
    metalness: 0.6,
  });

  const drum = makePart(new THREE.CylinderGeometry(0.56, 0.56, 1.48, 16), barrelMat, 0, 0.74, 0);
  const rimTop = makePart(new THREE.TorusGeometry(0.56, 0.045, 6, 16), rimMat, 0, 1.44, 0);
  rimTop.rotation.x = Math.PI / 2;
  const rimMid1 = makePart(new THREE.TorusGeometry(0.57, 0.035, 6, 16), rimMat, 0, 1.0, 0);
  rimMid1.rotation.x = Math.PI / 2;
  const rimMid2 = makePart(new THREE.TorusGeometry(0.57, 0.035, 6, 16), rimMat, 0, 0.48, 0);
  rimMid2.rotation.x = Math.PI / 2;
  const bung = makePart(new THREE.CylinderGeometry(0.11, 0.12, 0.12, 8), capMat, 0.2, 1.52, 0.12, false);

  group.add(drum, rimTop, rimMid1, rimMid2, bung);
  addShadowDisc(group, 0.82, textures.contactShadow);
  return group;
}

export function buildStrikeJetModel(): THREE.Group {
  const group = new THREE.Group();
  const jetMat = new THREE.MeshStandardMaterial({ color: 0x6b7785, roughness: 0.38, metalness: 0.66 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x283038, roughness: 0.45, metalness: 0.72 });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x172b3b,
    roughness: 0.08,
    metalness: 0.55,
    clearcoat: 1.0,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 3.0,
  });

  // F/A-18 Super Hornet swept planform
  const fuselage = makePart(new THREE.CylinderGeometry(0.48, 0.56, 5.4, 10), jetMat, 0, 0, 0, false);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.scale.set(1.25, 0.72, 1.0);
  const nose = makePart(new THREE.ConeGeometry(0.48, 2.3, 10), darkMat, 0, -0.02, 3.8, false);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1.1, 0.75, 1.0);

  const wingsGeo = createPlanformGeo(
    [
      [0, 1.65],
      [3.55, -0.75],
      [3.45, -1.6],
      [0, -1.2],
      [-3.45, -1.6],
      [-3.55, -0.75],
    ],
    0.12,
    0.02
  );
  const wings = makePart(wingsGeo, jetMat, 0, -0.04, 0.05, false);

  const stabsGeo = createPlanformGeo(
    [
      [0, -1.7],
      [1.85, -2.55],
      [1.7, -3.1],
      [0, -2.75],
      [-1.7, -3.1],
      [-1.85, -2.55],
    ],
    0.08,
    0.015
  );
  const stabs = makePart(stabsGeo, jetMat, 0, -0.04, 0, false);

  const finGeo = createSideProfileGeo([[-0.65, -0.45], [0.45, -0.45], [-0.1, 0.75], [-0.55, 0.75]], 0.09, 0.015);
  const tailL = makePart(finGeo, jetMat, -0.58, 0.58, -2.05, false);
  tailL.rotation.z = 0.28;
  const tailR = makePart(finGeo, jetMat, 0.58, 0.58, -2.05, false);
  tailR.rotation.z = -0.28;

  const canopy = makePart(new THREE.CapsuleGeometry(0.32, 1.15, 6, 10), canopyMat, 0, 0.36, 1.35, false);
  canopy.rotation.x = Math.PI / 2;
  const burnerL = makePart(new THREE.CylinderGeometry(0.2, 0.14, 0.6, 8), glowMat, -0.32, 0, -2.85, false);
  burnerL.rotation.x = Math.PI / 2;
  const burnerR = makePart(new THREE.CylinderGeometry(0.2, 0.14, 0.6, 8), glowMat, 0.32, 0, -2.85, false);
  burnerR.rotation.x = Math.PI / 2;

  group.add(fuselage, nose, wings, stabs, tailL, tailR, canopy, burnerL, burnerR);
  return group;
}

export function buildOffshoreFleetGroup(): {
  fleet: THREE.Group;
  carrierLaunchPos: THREE.Vector3;
  destroyerMuzzleWorldPos: THREE.Vector3;
} {
  const fleet = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b5866, roughness: 0.56, metalness: 0.42 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x262e36, roughness: 0.84, metalness: 0.14 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2e8, roughness: 0.72 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xc99c2c, roughness: 0.65 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.2,
  });

  // Nimitz-class Aircraft Carrier with angled flight deck silhouette
  const carrier = new THREE.Group();
  carrier.position.set(-22, 0, 56);
  carrier.rotation.y = 0.16;

  const hullGeo = createPlanformGeo(
    [
      [-19, 0],
      [-14, 4.4],
      [16, 4.4],
      [19, 2.2],
      [19, -2.2],
      [16, -4.4],
      [-14, -4.4],
    ],
    3.9,
    0.16
  );
  const cHull = makePart(hullGeo, hullMat, 0, 1.8, 0, false, false);

  const deckGeo = createPlanformGeo(
    [
      [-21, -2.5],
      [-21, 3.6],
      [-8, 6.4],
      [14, 6.2],
      [20.5, 3.6],
      [20.5, -5.6],
      [-15, -5.6],
    ],
    0.55,
    0.08
  );
  const cDeck = makePart(deckGeo, deckMat, 0, 4.02, 0, false, false);
  const cStripe = makePart(new THREE.BoxGeometry(33, 0.08, 0.38), stripeMat, -1, 4.33, 0.9, false, false);
  cStripe.rotation.y = -0.14;
  const cCatapult = makePart(new THREE.BoxGeometry(15, 0.08, 0.28), yellowMat, -8, 4.33, -1.6, false, false);
  const island = makePart(new THREE.BoxGeometry(4.8, 5.2, 2.8), hullMat, 6.5, 6.8, -3.9, false, false);
  const bridgeWin = makePart(new THREE.BoxGeometry(4.9, 0.55, 2.9), deckMat, 6.5, 8.4, -3.9, false, false);
  const mast = makePart(new THREE.CylinderGeometry(0.18, 0.36, 4.8, 8), hullMat, 6.5, 11.4, -3.9, false, false);
  const radarBar = makePart(new THREE.BoxGeometry(0.4, 0.35, 2.8), hullMat, 6.5, 12.6, -3.9, false, false);
  const light = makePart(new THREE.SphereGeometry(0.36, 8, 8), beaconMat, 6.5, 14.0, -3.9, false, false);
  carrier.add(cHull, cDeck, cStripe, cCatapult, island, bridgeWin, mast, radarBar, light);

  // 3 Parked F/A-18s along carrier deck
  [-12, -5.5, 1.5].forEach((jx) => {
    const miniJet = buildStrikeJetModel();
    miniJet.scale.setScalar(0.42);
    miniJet.position.set(jx, 4.55, -3.4);
    miniJet.rotation.y = 0.42;
    carrier.add(miniJet);
  });

  // Arleigh Burke-class Guided Missile Destroyer with sharp stealth bow
  const destroyer = new THREE.Group();
  destroyer.position.set(22, 0, 48);
  destroyer.rotation.y = -0.22;

  const dHullGeo = createPlanformGeo(
    [
      [-11.5, 0],
      [-7.2, 2.2],
      [9.5, 2.2],
      [10.2, 1.5],
      [10.2, -1.5],
      [9.5, -2.2],
      [-7.2, -2.2],
    ],
    2.4,
    0.12
  );
  const dHull = makePart(dHullGeo, hullMat, 0, 1.1, 0, false, false);
  const dBridge = makePart(
    createSideProfileGeo([[-2.8, -1.6], [2.4, -1.6], [1.6, 1.6], [-2.2, 1.6]], 3.2, 0.08),
    hullMat,
    -1.2,
    3.7,
    0,
    false,
    false
  );
  dBridge.rotation.y = Math.PI / 2;
  const dStack = makePart(new THREE.BoxGeometry(2.6, 2.3, 2.1), deckMat, 3.8, 3.2, 0, false, false);
  const dTurret = makePart(new THREE.BoxGeometry(1.8, 1.1, 1.5), hullMat, -6.5, 2.75, 0, false, false);
  const dBarrel = makePart(createSculptedBarrelGeo(2.8, 0.14), hullMat, -7.8, 2.9, 0, false, false);
  dBarrel.rotation.y = -Math.PI / 2;
  const dMast = makePart(new THREE.CylinderGeometry(0.12, 0.28, 4.2, 8), hullMat, -1.2, 7.1, 0, false, false);
  const dLight = makePart(new THREE.SphereGeometry(0.3, 8, 8), beaconMat, -1.2, 9.3, 0, false, false);
  destroyer.add(dHull, dBridge, dStack, dTurret, dBarrel, dMast, dLight);

  fleet.add(carrier, destroyer);
  return {
    fleet,
    carrierLaunchPos: new THREE.Vector3(-22, 6.2, 56),
    destroyerMuzzleWorldPos: new THREE.Vector3(16, 4.5, 47),
  };
}

export function buildTheaterLandmarks(
  theaterId: TheaterId,
  textures: PixelTextureLibrary
): THREE.Group {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.86 });
  const oliveMat = new THREE.MeshStandardMaterial({
    map: textures.oliveArmor,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.68,
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a434d, roughness: 0.45, metalness: 0.72 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xd8dcd6, roughness: 0.74 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x2c6e82, roughness: 0.68 });
  const craneYellow = new THREE.MeshStandardMaterial({ color: 0xb88228, roughness: 0.52, metalness: 0.45 });
  const blueContMat = new THREE.MeshStandardMaterial({
    map: textures.containerBlue,
    roughness: 0.64,
    metalness: 0.34,
  });
  const orangeContMat = new THREE.MeshStandardMaterial({
    map: textures.containerOrange,
    roughness: 0.64,
    metalness: 0.34,
  });

  if (theaterId === TheaterId.BOOT_CAMP) {
    // Realistic Timber & Corrugated Steel Guard Watchtowers
    [
      [-21, -18],
      [21, -18],
    ].forEach(([wx, wz]) => {
      const tower = new THREE.Group();
      tower.position.set(wx, 0, wz);
      [
        [-0.95, -0.95],
        [0.95, -0.95],
        [-0.95, 0.95],
        [0.95, 0.95],
      ].forEach(([lx, lz]) => {
        tower.add(makePart(new THREE.CylinderGeometry(0.12, 0.15, 5.0, 8), woodMat, lx, 2.5, lz));
      });
      // X-braces + deck + cabin + corrugated hip roof
      tower.add(makePart(new THREE.BoxGeometry(2.1, 0.14, 2.1), woodMat, 0, 2.4, 0));
      tower.add(makePart(new THREE.BoxGeometry(2.9, 0.26, 2.9), woodMat, 0, 4.95, 0));
      tower.add(makePart(new THREE.BoxGeometry(2.55, 1.05, 2.55), oliveMat, 0, 5.55, 0));
      const roof = makePart(new THREE.ConeGeometry(2.25, 1.05, 4), steelMat, 0, 7.1, 0);
      roof.rotation.y = Math.PI / 4;
      tower.add(roof);
      group.add(tower);
    });

    // Boot Camp Confidence Course Timber Walls & Tire Pit
    [-19, -24].forEach((ox) => {
      group.add(makePart(new THREE.BoxGeometry(0.32, 2.2, 3.8), woodMat, ox, 1.1, 8));
      group.add(makePart(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 6), steelMat, ox, 1.2, 6.2));
      group.add(makePart(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 6), steelMat, ox, 1.2, 9.8));
    });
  } else if (theaterId === TheaterId.LA_COAST) {
    // Weathered Corrugated Port Shipping Containers
    const stacks: [number, number, number, boolean, number][] = [
      [-22, 1.2, -16, true, 0.12],
      [-22, 3.6, -16, false, 0.12],
      [22, 1.2, -15, false, -0.18],
      [25, 1.2, 10, true, 0.08],
      [-25, 1.2, 11, false, -0.05],
    ];
    stacks.forEach(([cx, cy, cz, isBlue, rot]) => {
      const c = makePart(
        new THREE.BoxGeometry(5.9, 2.38, 2.45),
        isBlue ? blueContMat : orangeContMat,
        cx,
        cy,
        cz
      );
      c.rotation.y = rot;
      group.add(c);
    });

    // Steel Port Gantry Crane
    const crane = new THREE.Group();
    crane.position.set(27, 0, 17);
    crane.add(makePart(new THREE.BoxGeometry(0.85, 11.8, 0.85), craneYellow, -2.4, 5.9, 0));
    crane.add(makePart(new THREE.BoxGeometry(0.85, 11.8, 0.85), craneYellow, 2.4, 5.9, 0));
    crane.add(makePart(new THREE.BoxGeometry(5.4, 0.65, 0.9), craneYellow, 0, 5.6, 0));
    crane.add(makePart(new THREE.BoxGeometry(15.2, 0.95, 1.5), craneYellow, -1.5, 11.6, 0));
    crane.add(makePart(new THREE.BoxGeometry(1.9, 1.35, 1.7), whiteMat, -3.5, 10.35, 0));
    group.add(crane);
  } else {
    // Florida Barrier Beachhead: Coastal Lifeguard Towers & Weathered Timber Pier
    [
      [-18, 21],
      [18, 21],
    ].forEach(([lx, lz]) => {
      const lg = new THREE.Group();
      lg.position.set(lx, 0, lz);
      [
        [-0.85, -0.85],
        [0.85, -0.85],
        [-0.85, 0.85],
        [0.85, 0.85],
      ].forEach(([px, pz]) => {
        lg.add(makePart(new THREE.CylinderGeometry(0.11, 0.13, 3.1, 8), woodMat, px, 1.55, pz));
      });
      lg.add(makePart(new THREE.BoxGeometry(2.65, 0.24, 2.65), woodMat, 0, 3.08, 0));
      lg.add(makePart(new THREE.BoxGeometry(2.1, 1.55, 2.1), tealMat, 0, 3.92, 0));
      const roof = makePart(new THREE.ConeGeometry(2.0, 0.9, 4), whiteMat, 0, 5.15, 0);
      roof.rotation.y = Math.PI / 4;
      lg.add(roof);
      group.add(lg);
    });

    const pier = makePart(new THREE.BoxGeometry(4.8, 0.35, 14.5), woodMat, 0, 0.82, 29.5);
    group.add(pier);
    for (let pz = 23; pz <= 35; pz += 3.5) {
      group.add(makePart(new THREE.CylinderGeometry(0.2, 0.24, 2.6, 8), woodMat, -2.0, 0.0, pz));
      group.add(makePart(new THREE.CylinderGeometry(0.2, 0.24, 2.6, 8), woodMat, 2.0, 0.0, pz));
    }
  }

  return group;
}

export function buildScavengeCrateModel(textures: PixelTextureLibrary): THREE.Group {
  const group = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodCrate,
    roughness: 0.78,
    metalness: 0.12,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: 0xd9a126,
    emissive: 0x92400e,
    emissiveIntensity: 0.75,
    roughness: 0.35,
    metalness: 0.5,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const box = makePart(new THREE.BoxGeometry(1.22, 0.96, 1.22), crateMat, 0, 0.48, 0);
  const strap = makePart(new THREE.BoxGeometry(1.28, 0.14, 1.28), strapMat, 0, 0.48, 0, false);
  const rod = makePart(new THREE.CylinderGeometry(0.035, 0.045, 1.75, 8), strapMat, 0, 1.55, 0, false);
  const strobe = makePart(new THREE.SphereGeometry(0.18, 10, 10), beaconMat, 0, 2.52, 0, false);
  group.add(box, strap, rod, strobe);
  addShadowDisc(group, 0.92, textures.contactShadow);
  return group;
}

export function buildCoastalTreeGroup(
  isPalm: boolean,
  textures?: PixelTextureLibrary
): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures?.barkTex,
    color: isPalm ? 0x856d54 : 0x5c4634,
    roughness: 0.94,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: isPalm ? 0x43683b : 0x2f4d32,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });
  const leafDarkMat = new THREE.MeshStandardMaterial({
    color: isPalm ? 0x35542f : 0x243d27,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });

  if (isPalm) {
    // Organic curved segmented palm trunk + arched multi-segment drooping fronds
    let cx = 0;
    let cy = 0;
    for (let s = 0; s < 5; s++) {
      const lean = 0.05 + s * 0.04;
      const seg = makePart(
        new THREE.CylinderGeometry(0.24 - s * 0.028, 0.28 - s * 0.028, 1.02, 8),
        trunkMat,
        cx,
        cy + 0.5,
        0
      );
      seg.rotation.z = lean;
      group.add(seg);
      cx -= Math.sin(lean) * 0.95;
      cy += Math.cos(lean) * 0.95;
    }

    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(0.42, 0.9, 0.14, 2.35);
    frondShape.lineTo(0, 2.75);
    frondShape.lineTo(-0.14, 2.35);
    frondShape.quadraticCurveTo(-0.42, 0.9, 0, 0);
    const frondGeo = new THREE.ShapeGeometry(frondShape, 5);
    // Curve the frond downward along its length
    const pos = frondGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < pos.count; vi++) {
      const yv = pos.getY(vi);
      const droop = -(yv * yv) * 0.18;
      pos.setZ(vi, droop);
    }
    frondGeo.computeVertexNormals();
    frondGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (i % 2) * 0.2;
      const frond = makePart(frondGeo, i % 2 === 0 ? leafMat : leafDarkMat, cx, cy + 0.05, 0);
      frond.rotation.y = a;
      frond.rotation.x = -0.18 + (i % 2) * 0.24;
      group.add(frond);
    }
  } else {
    // Realistic Coastal Pine with textured trunk & multi-tier organic bough clusters
    const trunk = makePart(new THREE.CylinderGeometry(0.16, 0.34, 2.4, 9), trunkMat, 0, 1.2, 0);
    group.add(trunk);
    const tiers: [number, number, number][] = [
      [2.15, 1.85, 2.1],
      [1.75, 1.65, 3.05],
      [1.32, 1.45, 3.95],
      [0.85, 1.15, 4.75],
    ];
    tiers.forEach(([r, h, y], idx) => {
      const cone = makePart(
        new THREE.ConeGeometry(r, h, 9),
        idx % 2 === 0 ? leafMat : leafDarkMat,
        0,
        y,
        0
      );
      cone.rotation.y = idx * 0.55;
      group.add(cone);
    });
  }
  return group;
}
