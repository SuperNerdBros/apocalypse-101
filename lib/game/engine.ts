import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TacticalAudioEngine } from './audio';
import {
  AnimatedRigHandles,
  buildCoastalTreeGroup,
  buildCommandHqModel,
  buildOffshoreFleetGroup,
  buildScavengeCrateModel,
  buildStrikeJetModel,
  buildStructureModel,
  buildUnitModel,
  buildZombieModel,
} from './models';
import { createPixelTextureLibrary, PixelTextureLibrary } from './textures';
import {
  CameraControlMode,
  DayPhase,
  FIRE_SUPPORT_CATALOG,
  FireSupportType,
  GameHudSnapshot,
  GameScreen,
  getCurriculumForDay,
  MetaUpgradesState,
  RadioAlert,
  STRUCTURE_CATALOG,
  StructureType,
  THEATERS,
  TheaterConfig,
  TheaterId,
  UnitHudSummary,
  UnitRole,
  ZombieType,
} from './types';

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const GRID_SIZE = 7; // -3..+3 cells
const CELL_SIZE = 4.0;
const DAY_DURATION = 48;

interface StructureEntity {
  id: string;
  gx: number;
  gz: number;
  type: StructureType;
  level: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  kills: number;
  hitFlash: number;
  group: THREE.Group;
  handles: AnimatedRigHandles;
}

interface UnitEntity {
  id: string;
  callsign: string;
  role: UnitRole;
  hotkey: string;
  weaponLabel: string;
  abilityName: string;
  isVehicle: boolean;
  unlocked: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  moveSpeed: number;
  range: number;
  damage: number;
  fireRate: number;
  fireCooldown: number;
  abilityCooldown: number;
  abilityMaxCooldown: number;
  pos: THREE.Vector3;
  yaw: number;
  homePos: THREE.Vector3;
  waypoint: THREE.Vector3 | null;
  stridePhase: number;
  hitFlash: number;
  group: THREE.Group;
  handles: AnimatedRigHandles;
  selectionRing: THREE.Mesh;
}

interface ZombieEntity {
  id: string;
  type: ZombieType;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  windupTimer: number;
  pos: THREE.Vector3;
  yaw: number;
  stridePhase: number;
  hitFlash: number;
  slowTimer: number;
  litTimer: number;
  group: THREE.Group;
  handles: AnimatedRigHandles;
  hpBarFill: THREE.Mesh;
}

interface ProjectileEntity {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fromEnemy: boolean;
  damage: number;
  splashRadius: number;
  gravity: number;
  life: number;
  mesh: THREE.Mesh;
}

interface ParticleEntity {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  mesh: THREE.Mesh;
}

interface ScavengeCrateEntity {
  id: string;
  pos: THREE.Vector3;
  group: THREE.Group;
  bobPhase: number;
}

interface ActiveFireSupport {
  type: FireSupportType;
  target: THREE.Vector3;
  timer: number;
  impacted: boolean;
  ringMesh: THREE.Mesh;
  jetGroup?: THREE.Group;
  napalmDuration?: number;
  napalmTick?: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onRunEnded: (result: {
    victory: boolean;
    theaterId: TheaterId;
    dayReached: number;
    kills: number;
    warBondsEarned: number;
  }) => void;
}

export class ApocalypseEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private meta: MetaUpgradesState;
  private audio = new TacticalAudioEngine();

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: PixelTextureLibrary;

  // Lighting & Atmosphere
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private oceanMesh!: THREE.Mesh;
  private terrainGroup = new THREE.Group();
  private entityGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private gridOverlayGroup = new THREE.Group();
  private fleetGroup: THREE.Group | null = null;
  private destroyerMuzzlePos = new THREE.Vector3(16, 4.5, 47);

  // Command HQ
  private hqModel: { group: THREE.Group; handles: AnimatedRigHandles } | null = null;
  private hqHp = 1000;
  private hqMaxHp = 1000;

  // Game State
  private screen: GameScreen = GameScreen.TITLE;
  private theaterId: TheaterId = TheaterId.BOOT_CAMP;
  private theater: TheaterConfig = THEATERS[TheaterId.BOOT_CAMP];
  private day = 1;
  private phase: DayPhase = DayPhase.DAY;
  private phaseTimer = DAY_DURATION;
  private nightMix = 0; // 0 = bright day, 1 = deep moonlit night
  private supplies = 240;
  private munitions = 80;
  private warBondsEarned = 0;
  private kills = 0;

  // Wave Spawner
  private waveQueue: ZombieType[] = [];
  private waveTotal = 0;
  private spawnTimer = 0;

  // Entities
  private structures: StructureEntity[] = [];
  private units: UnitEntity[] = [];
  private zombies: ZombieEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private particles: ParticleEntity[] = [];
  private crates: ScavengeCrateEntity[] = [];
  private activeSupports: ActiveFireSupport[] = [];

  // Selection, Modes & Input
  private cameraMode: CameraControlMode = CameraControlMode.TACTICAL;
  private selectedUnitId = 'u_rifle';
  private selectedBuildType: StructureType | null = null;
  private selectedFireSupport: FireSupportType | null = null;
  private selectedStructureId: string | null = null;
  private fireSupportCooldowns: Record<FireSupportType, number> = {
    [FireSupportType.AIR_STRIKE]: 0,
    [FireSupportType.DESTROYER_SALVO]: 0,
    [FireSupportType.NAPALM_RUN]: 0,
  };
  private controlsDocked = true;
  private radioAlert: RadioAlert | null = null;
  private radioAlertTimer = 0;
  private nextId = 1;

  // Camera & Feel
  private camFocus = new THREE.Vector3(0, 0, 2);
  private camYaw = 0.0;
  private camDistance = 30;
  private camPitch = 0.72;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private titleOrbitAngle = 0.2;

  // Visual Helpers
  private hoverTileMesh!: THREE.Mesh;
  private rangeCircleMesh!: THREE.Mesh;
  private directReticleMesh!: THREE.Mesh;
  private waypointMesh!: THREE.Mesh;
  private waypointPulse = 0;

  // Input State
  private keys = new Set<string>();
  private mouseNdc = new THREE.Vector2();
  private mouseWorld = new THREE.Vector3();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private lastPointerX = 0;
  private hoverCell: { gx: number; gz: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private lastRaycastMs = 0;

  // Loop Lifecycle
  private frameId = 0;
  private lastTimeMs = 0;
  private hudEmitTimer = 0;
  private disposed = false;

  // Shared Geometries & Materials for pooled projectiles/particles
  private bulletGeo = new THREE.BoxGeometry(0.16, 0.16, 0.75);
  private shellGeo = new THREE.SphereGeometry(0.28, 6, 6);
  private particleGeo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
  private playerBulletMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private heavyShellMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private acidGlobMat = new THREE.MeshBasicMaterial({ color: 0x84cc16 });

  constructor(
    container: HTMLElement,
    meta: MetaUpgradesState,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.meta = { ...meta };
    this.callbacks = callbacks;

    this.initRendererAndScene();
    this.buildTheaterEnvironment(this.theaterId);
    this.initTacticalHelpers();
    this.spawnInitialSquad();
    this.bindEvents();
    this.emitHud(true);

    this.lastTimeMs = performance.now();
    this.startLoop();
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theater.skyDay);
    this.scene.fog = new THREE.FogExp2(this.theater.fogDay, 0.0085);

    // Mandatory studio environment map for crisp PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 280);
    this.camera.position.set(0, 24, 28);
    this.camera.lookAt(0, 0, 0);

    this.textures = createPixelTextureLibrary(
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Balanced 3-point outdoor warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xaad8f5, 0x4b5338, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 1.85);
    this.sunLight.position.set(28, 42, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 120;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x7cc4f5, 0.55);
    this.rimLight.position.set(-25, 18, -28);
    this.scene.add(this.rimLight);

    this.scene.add(
      this.terrainGroup,
      this.gridOverlayGroup,
      this.entityGroup,
      this.fxGroup
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildTheaterEnvironment(theaterId: TheaterId): void {
    this.theaterId = theaterId;
    this.theater = THEATERS[theaterId];

    // Clear previous terrain
    while (this.terrainGroup.children.length > 0) {
      this.terrainGroup.remove(this.terrainGroup.children[0]);
    }
    while (this.gridOverlayGroup.children.length > 0) {
      this.gridOverlayGroup.remove(this.gridOverlayGroup.children[0]);
    }

    // 1. Extended coastal turf terrain (no floating box void)
    const landMat = new THREE.MeshStandardMaterial({
      map: this.textures.coastalGrass,
      color: this.theater.groundTint,
      roughness: 0.92,
      metalness: 0.02,
    });
    const landMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 145), landMat);
    landMesh.rotation.x = -Math.PI / 2;
    landMesh.position.set(0, 0, -54);
    landMesh.receiveShadow = true;
    this.terrainGroup.add(landMesh);

    // 2. Coastal Beach Sand strip (z = 16 to z = 30)
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.textures.beachSand,
      color: this.theater.sandTint,
      roughness: 0.9,
      metalness: 0.02,
    });
    const beachMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 18), sandMat);
    beachMesh.rotation.x = -Math.PI / 2;
    beachMesh.position.set(0, 0.02, 22);
    beachMesh.receiveShadow = true;
    this.terrainGroup.add(beachMesh);

    // 3. Animated Coastal Ocean (z = 27 to z = 140)
    const waterMat = new THREE.MeshStandardMaterial({
      map: this.textures.oceanPixel,
      color: this.theater.waterTint,
      roughness: 0.28,
      metalness: 0.35,
    });
    this.oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 120), waterMat);
    this.oceanMesh.rotation.x = -Math.PI / 2;
    this.oceanMesh.position.set(0, -0.08, 86);
    this.oceanMesh.receiveShadow = true;
    this.terrainGroup.add(this.oceanMesh);

    // Shoreline white surf foam line
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xd9f2f8,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(240, 1.4), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(0, 0.04, 27.6);
    this.terrainGroup.add(foam);

    // 4. Shared Base Parade Concrete Pad (7x7 grid = 28x28)
    const padSize = GRID_SIZE * CELL_SIZE;
    const padMat = new THREE.MeshStandardMaterial({
      map: this.textures.paradeConcrete,
      roughness: 0.85,
      metalness: 0.08,
    });
    const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(padSize + 1.2, padSize + 1.2), padMat);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.set(0, 0.04, 0);
    padMesh.receiveShadow = true;
    this.terrainGroup.add(padMesh);

    // 5. North Tactical Highway leading into Base Perimeter
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltRoad,
      roughness: 0.82,
      metalness: 0.05,
    });
    const roadNorth = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 65), roadMat);
    roadNorth.rotation.x = -Math.PI / 2;
    roadNorth.position.set(0, 0.05, -47);
    roadNorth.receiveShadow = true;
    this.terrainGroup.add(roadNorth);

    // Side patrol roads (East & West approaches)
    const roadWest = new THREE.Mesh(new THREE.PlaneGeometry(45, 5.2), roadMat);
    roadWest.rotation.x = -Math.PI / 2;
    roadWest.position.set(-37, 0.045, 0);
    roadWest.receiveShadow = true;
    this.terrainGroup.add(roadWest);

    const roadEast = new THREE.Mesh(new THREE.PlaneGeometry(45, 5.2), roadMat);
    roadEast.rotation.x = -Math.PI / 2;
    roadEast.position.set(37, 0.045, 0);
    roadEast.receiveShadow = true;
    this.terrainGroup.add(roadEast);

    // 6. Natural Perimeter Groves & Coastal Rocks (natural boundaries, never rectangular walls!)
    const isPalm = theaterId === TheaterId.FLORIDA_BEACH || theaterId === TheaterId.LA_COAST;
    const treePositions: [number, number][] = [
      [-26, -24], [-32, -18], [-22, -28], [-38, -12], [-28, 12], [-34, 8],
      [26, -24], [32, -16], [22, -30], [38, -11], [28, 12], [35, 9],
      [-18, -32], [18, -32], [-44, -24], [44, -24], [-40, 14], [40, 14],
      [-15, 16], [15, 16], [-24, 18], [24, 18],
    ];
    treePositions.forEach(([tx, tz], idx) => {
      const tree = buildCoastalTreeGroup(isPalm || tz > 13);
      const scale = 0.88 + ((idx * 17) % 10) * 0.032;
      tree.scale.setScalar(scale);
      tree.rotation.y = idx * 1.1;
      tree.position.set(tx, 0, tz);
      this.terrainGroup.add(tree);
    });

    // Coastal basalt boulders flanking outer beachhead
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x5c6166, roughness: 0.92 });
    const rocks: [number, number, number][] = [
      [-20, 21, 1.5], [21, 21, 1.7], [-32, 23, 2.2], [33, 22, 2.0], [-14, -22, 1.2], [14, -22, 1.3],
    ];
    rocks.forEach(([rx, rz, rs], i) => {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
      rock.position.set(rx, rs * 0.4, rz);
      rock.rotation.set(i, i * 0.7, 0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.terrainGroup.add(rock);
    });

    // 7. Offshore Carrier Task Force (USS Valor + Destroyer)
    const { fleet, destroyerMuzzleWorldPos } = buildOffshoreFleetGroup();
    this.fleetGroup = fleet;
    this.destroyerMuzzlePos.copy(destroyerMuzzleWorldPos);
    this.terrainGroup.add(fleet);

    // 8. Command HQ at Grid (0,0)
    if (this.hqModel) {
      this.entityGroup.remove(this.hqModel.group);
    }
    this.hqModel = buildCommandHqModel(this.textures);
    this.hqModel.group.position.set(0, 0.04, 0);
    this.entityGroup.add(this.hqModel.group);

    // 9. Crisp Tactical Build Grid Overlay (shown cleanly during Build Mode)
    const half = (GRID_SIZE * CELL_SIZE) / 2;
    const gridMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.28,
    });
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= GRID_SIZE; i++) {
      const offset = -half + i * CELL_SIZE;
      pts.push(new THREE.Vector3(offset, 0.08, -half), new THREE.Vector3(offset, 0.08, half));
      pts.push(new THREE.Vector3(-half, 0.08, offset), new THREE.Vector3(half, 0.08, offset));
    }
    const gridLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), gridMat);
    this.gridOverlayGroup.add(gridLines);
    this.gridOverlayGroup.visible = false;
  }

  private initTacticalHelpers(): void {
    // Hover tile indicator
    const tileGeo = new THREE.PlaneGeometry(CELL_SIZE - 0.25, CELL_SIZE - 0.25);
    const tileMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.hoverTileMesh = new THREE.Mesh(tileGeo, tileMat);
    this.hoverTileMesh.rotation.x = -Math.PI / 2;
    this.hoverTileMesh.position.y = 0.1;
    this.hoverTileMesh.visible = false;
    this.fxGroup.add(this.hoverTileMesh);

    // Range preview circle
    const ringGeo = new THREE.RingGeometry(0.94, 1.0, 40);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rangeCircleMesh = new THREE.Mesh(ringGeo, ringMat);
    this.rangeCircleMesh.rotation.x = -Math.PI / 2;
    this.rangeCircleMesh.position.y = 0.12;
    this.rangeCircleMesh.visible = false;
    this.fxGroup.add(this.rangeCircleMesh);

    // Direct-control aiming reticle
    const retGeo = new THREE.RingGeometry(0.55, 0.85, 24);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.directReticleMesh = new THREE.Mesh(retGeo, retMat);
    this.directReticleMesh.rotation.x = -Math.PI / 2;
    this.directReticleMesh.position.y = 0.15;
    this.directReticleMesh.visible = false;
    this.fxGroup.add(this.directReticleMesh);

    // RTS Waypoint indicator
    const wpGeo = new THREE.RingGeometry(0.4, 0.72, 16);
    const wpMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waypointMesh = new THREE.Mesh(wpGeo, wpMat);
    this.waypointMesh.rotation.x = -Math.PI / 2;
    this.waypointMesh.position.y = 0.14;
    this.waypointMesh.visible = false;
    this.fxGroup.add(this.waypointMesh);
  }

  private spawnInitialSquad(): void {
    // Clean existing units
    this.units.forEach((u) => {
      this.entityGroup.remove(u.group);
      this.fxGroup.remove(u.selectionRing);
    });
    this.units = [];

    const rigMult = 1 + this.meta.squadRigLevel * 0.15;

    const defs: Array<{
      id: string;
      callsign: string;
      role: UnitRole;
      hotkey: string;
      weaponLabel: string;
      abilityName: string;
      isVehicle: boolean;
      unlocked: boolean;
      hp: number;
      speed: number;
      range: number;
      damage: number;
      fireRate: number;
      abilityCd: number;
      pos: [number, number, number];
    }> = [
      {
        id: 'u_rifle',
        callsign: 'Pvt. Reyes',
        role: UnitRole.RIFLEMAN,
        hotkey: '1',
        weaponLabel: 'M4 Carbine',
        abilityName: 'Frag Grenade',
        isVehicle: false,
        unlocked: true,
        hp: 150,
        speed: 8.6,
        range: 14,
        damage: 20,
        fireRate: 4.5,
        abilityCd: 8,
        pos: [-4.5, 0, -5.5],
      },
      {
        id: 'u_breach',
        callsign: 'Cpl. Brooks',
        role: UnitRole.BREACHER,
        hotkey: '2',
        weaponLabel: 'M870 Shotgun',
        abilityName: 'Breach Charge',
        isVehicle: false,
        unlocked: true,
        hp: 190,
        speed: 8.2,
        range: 10.5,
        damage: 42,
        fireRate: 1.8,
        abilityCd: 9,
        pos: [4.5, 0, -5.5],
      },
      {
        id: 'u_eng',
        callsign: 'Spc. Vance',
        role: UnitRole.ENGINEER,
        hotkey: '3',
        weaponLabel: 'M249 SAW',
        abilityName: 'Field Repair Pulse',
        isVehicle: false,
        unlocked: true,
        hp: 165,
        speed: 8.0,
        range: 15,
        damage: 14,
        fireRate: 7.2,
        abilityCd: 11,
        pos: [-6.5, 0, 5.5],
      },
      {
        id: 'u_sniper',
        callsign: 'Sgt. Kova',
        role: UnitRole.MARKSMAN,
        hotkey: '4',
        weaponLabel: 'M24 Marksman',
        abilityName: 'AP Rail Shot',
        isVehicle: false,
        unlocked: true,
        hp: 135,
        speed: 9.0,
        range: 23,
        damage: 78,
        fireRate: 0.95,
        abilityCd: 10,
        pos: [6.5, 0, 5.5],
      },
      {
        id: 'u_tank',
        callsign: 'Ironclad IFV',
        role: UnitRole.IFV_TANK,
        hotkey: '5',
        weaponLabel: '30mm Autocannon',
        abilityName: '105mm HE Shell',
        isVehicle: true,
        unlocked: false,
        hp: 650,
        speed: 7.4,
        range: 20,
        damage: 45,
        fireRate: 2.5,
        abilityCd: 8,
        pos: [0, 0, -10.5],
      },
      {
        id: 'u_boat',
        callsign: 'Razorback Boat',
        role: UnitRole.PATROL_BOAT,
        hotkey: '6',
        weaponLabel: 'Twin .50 Naval',
        abilityName: 'Coastal Barrage',
        isVehicle: true,
        unlocked: false,
        hp: 520,
        speed: 10.5,
        range: 28,
        damage: 26,
        fireRate: 5.5,
        abilityCd: 11,
        pos: [-12, 0, 31],
      },
      {
        id: 'u_heli',
        callsign: 'Valkyrie Gunship',
        role: UnitRole.GUNSHIP,
        hotkey: '7',
        weaponLabel: 'M134 Minigun',
        abilityName: 'Hydra Rockets',
        isVehicle: true,
        unlocked: false,
        hp: 460,
        speed: 14.0,
        range: 22,
        damage: 20,
        fireRate: 8.5,
        abilityCd: 10,
        pos: [12, 6.8, 12],
      },
    ];

    defs.forEach((d) => {
      const built = buildUnitModel(d.role, this.textures);
      built.group.position.set(d.pos[0], d.pos[1], d.pos[2]);
      built.group.visible = d.unlocked;
      this.entityGroup.add(built.group);

      const selGeo = new THREE.RingGeometry(
        d.isVehicle ? 1.85 : 0.72,
        d.isVehicle ? 2.15 : 0.92,
        24
      );
      const selMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const selectionRing = new THREE.Mesh(selGeo, selMat);
      selectionRing.rotation.x = -Math.PI / 2;
      selectionRing.position.set(d.pos[0], 0.12, d.pos[2]);
      selectionRing.visible = false;
      this.fxGroup.add(selectionRing);

      this.units.push({
        id: d.id,
        callsign: d.callsign,
        role: d.role,
        hotkey: d.hotkey,
        weaponLabel: d.weaponLabel,
        abilityName: d.abilityName,
        isVehicle: d.isVehicle,
        unlocked: d.unlocked,
        hp: d.hp,
        maxHp: d.hp,
        alive: true,
        respawnTimer: 0,
        moveSpeed: d.speed * (1 + this.meta.squadRigLevel * 0.08),
        range: d.range,
        damage: Math.round(d.damage * rigMult),
        fireRate: d.fireRate,
        fireCooldown: 0,
        abilityCooldown: 0,
        abilityMaxCooldown: d.abilityCd,
        pos: new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]),
        yaw: 0,
        homePos: new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]),
        waypoint: null,
        stridePhase: 0,
        hitFlash: 0,
        group: built.group,
        handles: built.handles,
        selectionRing,
      });
    });

    this.selectedUnitId = 'u_rifle';
  }

  // ==================== PUBLIC API FOR REACT SHELL ====================

  public updateMeta(meta: MetaUpgradesState): void {
    this.meta = { ...meta };
  }

  public setTheaterPreview(theaterId: TheaterId): void {
    if (this.screen !== GameScreen.TITLE) return;
    this.buildTheaterEnvironment(theaterId);
    this.emitHud(true);
  }

  public startNewCampaign(theaterId: TheaterId): void {
    this.audio.unlock();
    this.audio.playPhaseKlaxon(false);

    this.clearDynamicEntities();
    this.buildTheaterEnvironment(theaterId);
    this.spawnInitialSquad();

    const fortMult = 1 + this.meta.fortificationLevel * 0.15;
    this.hqMaxHp = Math.round(1000 * fortMult);
    this.hqHp = this.hqMaxHp;

    this.day = 1;
    this.phase = DayPhase.DAY;
    this.phaseTimer = DAY_DURATION;
    this.nightMix = 0;
    this.supplies = this.theater.startingSupplies + this.meta.logisticsLevel * 40;
    this.munitions = this.theater.startingMunitions + this.meta.logisticsLevel * 10;
    this.warBondsEarned = 0;
    this.kills = 0;

    this.waveQueue = [];
    this.waveTotal = 0;
    this.selectedBuildType = null;
    this.selectedFireSupport = null;
    this.selectedStructureId = null;
    this.cameraMode = CameraControlMode.TACTICAL;
    this.camFocus.set(0, 0, 2);
    this.camDistance = 30;
    this.camYaw = 0;

    this.fireSupportCooldowns = {
      [FireSupportType.AIR_STRIKE]: 0,
      [FireSupportType.DESTROYER_SALVO]: 0,
      [FireSupportType.NAPALM_RUN]: 0,
    };

    // Place 2 starter sandbag walls along northern approach for immediate visual grounding
    this.placeStructureInternal(-1, -2, StructureType.SANDBAG, true);
    this.placeStructureInternal(1, -2, StructureType.SANDBAG, true);

    this.spawnDayCrates();
    this.screen = GameScreen.PLAYING;
    this.pushRadio(
      'Drill Sgt. Miller',
      'Module 101 live! Fortify the north highway, grab perimeter crates, or press [V] for direct control.',
      'info'
    );
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.audio.playUiClick();
    this.screen = GameScreen.TITLE;
    this.cameraMode = CameraControlMode.TACTICAL;
    this.selectedBuildType = null;
    this.selectedFireSupport = null;
    this.selectedStructureId = null;
    this.gridOverlayGroup.visible = false;
    this.hoverTileMesh.visible = false;
    this.rangeCircleMesh.visible = false;
    this.directReticleMesh.visible = false;
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.screen === GameScreen.PLAYING) {
      this.screen = GameScreen.PAUSED;
      this.keys.clear();
      this.mouseDownLeft = false;
      this.emitHud(true);
    } else if (this.screen === GameScreen.PAUSED) {
      this.screen = GameScreen.PLAYING;
      this.lastTimeMs = performance.now();
      this.emitHud(true);
    }
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitHud(true);
  }

  public toggleControlsDocked(): void {
    this.controlsDocked = !this.controlsDocked;
    this.emitHud(true);
  }

  public selectBuildTool(type: StructureType | null): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (type && STRUCTURE_CATALOG[type].unlockDay > this.day) {
      this.pushRadio('Ops Command', `Unlocks on Day ${STRUCTURE_CATALOG[type].unlockDay}.`, 'warning');
      return;
    }
    this.selectedBuildType = this.selectedBuildType === type ? null : type;
    this.selectedFireSupport = null;
    if (this.selectedBuildType) {
      this.selectedStructureId = null;
      this.cameraMode = CameraControlMode.TACTICAL;
    }
    this.gridOverlayGroup.visible = this.selectedBuildType !== null;
    this.emitHud(true);
  }

  public selectFireSupportTool(type: FireSupportType | null): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (type) {
      const spec = FIRE_SUPPORT_CATALOG[type];
      if (spec.unlockDay > this.day) {
        this.pushRadio('USS Valor', `${spec.shortName} unlocks on Day ${spec.unlockDay}.`, 'warning');
        return;
      }
      if (this.fireSupportCooldowns[type] > 0) {
        this.pushRadio('USS Valor', `${spec.shortName} reloading (${Math.ceil(this.fireSupportCooldowns[type])}s).`, 'warning');
        return;
      }
      if (this.munitions < spec.costMunitions) {
        this.pushRadio('USS Valor', `Need ${spec.costMunitions} Munitions for ${spec.shortName}.`, 'warning');
        return;
      }
    }
    this.selectedFireSupport = this.selectedFireSupport === type ? null : type;
    this.selectedBuildType = null;
    this.gridOverlayGroup.visible = false;
    if (this.selectedFireSupport) {
      this.cameraMode = CameraControlMode.TACTICAL;
      this.pushRadio('USS Valor', `Click battlefield to designate ${FIRE_SUPPORT_CATALOG[this.selectedFireSupport].shortName} target zone.`, 'support');
    }
    this.emitHud(true);
  }

  public selectUnit(unitId: string, enterDirect = false): void {
    const unit = this.units.find((u) => u.id === unitId && u.unlocked);
    if (!unit) return;
    this.audio.unlock();
    this.audio.playUiClick();
    this.selectedUnitId = unit.id;
    this.selectedBuildType = null;
    this.selectedFireSupport = null;
    this.selectedStructureId = null;
    this.gridOverlayGroup.visible = false;
    if (enterDirect && unit.alive) {
      this.cameraMode = CameraControlMode.DIRECT;
    }
    this.emitHud(true);
  }

  public toggleCameraMode(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.cameraMode === CameraControlMode.TACTICAL) {
      const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive)
        || this.units.find((x) => x.unlocked && x.alive);
      if (!u) return;
      this.selectedUnitId = u.id;
      this.selectedBuildType = null;
      this.selectedFireSupport = null;
      this.selectedStructureId = null;
      this.gridOverlayGroup.visible = false;
      this.cameraMode = CameraControlMode.DIRECT;
      this.pushRadio(u.callsign, `Direct control active. WASD move · Aim & Click fire · Space ${u.abilityName}.`, 'info');
    } else {
      this.cameraMode = CameraControlMode.TACTICAL;
      this.directReticleMesh.visible = false;
    }
    this.emitHud(true);
  }

  public startNightEarly(): void {
    if (this.screen !== GameScreen.PLAYING || this.phase !== DayPhase.DAY) return;
    this.audio.unlock();
    const bonus = Math.min(45, Math.round(this.phaseTimer * 0.9));
    this.supplies += bonus;
    this.beginNightPhase(bonus);
  }

  public upgradeSelectedStructure(): void {
    if (!this.selectedStructureId) return;
    const s = this.structures.find((x) => x.id === this.selectedStructureId);
    if (!s || s.level >= 3) return;
    const spec = STRUCTURE_CATALOG[s.type];
    const cost = Math.round(spec.upgradeCostBase * s.level);
    if (this.supplies < cost) {
      this.pushRadio('Quartermaster', `Need ${cost} Supplies to upgrade ${spec.shortName}.`, 'warning');
      return;
    }
    this.supplies -= cost;
    s.level += 1;
    const fortMult = 1 + this.meta.fortificationLevel * 0.15;
    s.maxHp = Math.round(spec.maxHp * fortMult * (1 + (s.level - 1) * 0.45));
    s.hp = s.maxHp;

    // Rebuild upgraded model
    const pos = s.group.position.clone();
    this.entityGroup.remove(s.group);
    const rebuilt = buildStructureModel(s.type, this.textures, s.level);
    rebuilt.group.position.copy(pos);
    this.entityGroup.add(rebuilt.group);
    s.group = rebuilt.group;
    s.handles = rebuilt.handles;

    this.audio.playBuild();
    this.spawnBurst(pos.x, 1.2, pos.z, 0xfacc15, 10, 4.5);
    this.emitHud(true);
  }

  public repairSelectedStructure(): void {
    if (!this.selectedStructureId) return;
    const s = this.structures.find((x) => x.id === this.selectedStructureId);
    if (!s || s.hp >= s.maxHp) return;
    const missingRatio = (s.maxHp - s.hp) / s.maxHp;
    const cost = Math.max(10, Math.round(STRUCTURE_CATALOG[s.type].costSupplies * 0.55 * missingRatio));
    if (this.supplies < cost) {
      this.pushRadio('Quartermaster', `Need ${cost} Supplies to repair.`, 'warning');
      return;
    }
    this.supplies -= cost;
    s.hp = s.maxHp;
    this.audio.playBuild();
    this.spawnBurst(s.group.position.x, 1.0, s.group.position.z, 0x4ade80, 8, 3.5);
    this.emitHud(true);
  }

  public sellSelectedStructure(): void {
    if (!this.selectedStructureId) return;
    const idx = this.structures.findIndex((x) => x.id === this.selectedStructureId);
    if (idx === -1) return;
    const s = this.structures[idx];
    const refund = Math.round(STRUCTURE_CATALOG[s.type].costSupplies * 0.65 * s.level);
    this.supplies += refund;
    this.entityGroup.remove(s.group);
    this.structures.splice(idx, 1);
    this.selectedStructureId = null;
    this.audio.playUiClick();
    this.emitHud(true);
  }

  public triggerDirectAbility(): void {
    const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive);
    if (!u || u.abilityCooldown > 0) return;
    u.abilityCooldown = u.abilityMaxCooldown;
    this.audio.unlock();

    const target = this.mouseWorld.clone();
    if (u.role === UnitRole.ENGINEER) {
      // Field Repair Pulse: heals HQ & nearby structures + squad
      this.hqHp = Math.min(this.hqMaxHp, this.hqHp + 85);
      this.structures.forEach((s) => {
        if (s.group.position.distanceTo(u.pos) < 16) {
          s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.38);
        }
      });
      this.units.forEach((ally) => {
        if (ally.alive && ally.pos.distanceTo(u.pos) < 14) {
          ally.hp = Math.min(ally.maxHp, ally.hp + 55);
        }
      });
      this.audio.playPickup();
      this.spawnBurst(u.pos.x, 1.2, u.pos.z, 0x4ade80, 18, 6);
      this.pushRadio(u.callsign, 'Field repair pulse deployed!', 'success');
    } else if (u.role === UnitRole.IFV_TANK) {
      this.audio.playGunshot('cannon');
      this.fireProjectile(u.pos.x, 1.8, u.pos.z, target.x, 0.5, target.z, 26, u.damage * 3.4, 5.5, false, 7);
    } else if (u.role === UnitRole.PATROL_BOAT) {
      this.audio.playGunshot('mortar');
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 3.2;
        this.fireProjectile(u.pos.x, 1.6, u.pos.z, target.x + ox, 0.3, target.z, 22, u.damage * 3.2, 4.8, false, 14);
      }
    } else if (u.role === UnitRole.GUNSHIP) {
      this.audio.playGunshot('cannon');
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 4.5;
        const oz = (Math.random() - 0.5) * 4.5;
        this.fireProjectile(u.pos.x, u.pos.y - 0.5, u.pos.z, target.x + ox, 0.4, target.z + oz, 32, u.damage * 3.0, 4.2, false, 2);
      }
    } else {
      // Infantry Frag Grenade / Breach Charge / AP Shot
      this.audio.playGunshot(u.role === UnitRole.MARKSMAN ? 'sniper' : 'mortar');
      const splash = u.role === UnitRole.MARKSMAN ? 2.8 : 4.6;
      const mult = u.role === UnitRole.MARKSMAN ? 4.2 : 5.5;
      this.fireProjectile(u.pos.x, 1.3, u.pos.z, target.x, 0.4, target.z, 22, u.damage * mult, splash, false, 12);
    }
    this.emitHud(true);
  }

  // ==================== DAY / NIGHT & WAVE DIRECTOR ====================

  private beginNightPhase(earlyBonus = 0): void {
    this.phase = DayPhase.NIGHT;
    this.phaseTimer = 0;
    this.audio.playPhaseKlaxon(true);

    // Build wave queue scaled by day & theater difficulty
    const diff = this.theater.difficultyScale;
    const countBase = Math.round((12 + this.day * 7) * diff);
    const queue: ZombieType[] = [];

    for (let i = 0; i < countBase; i++) {
      const r = Math.random();
      if (this.day >= 3 && r > 0.86) {
        queue.push(ZombieType.BREACHER);
      } else if (this.day >= 2 && r > 0.68) {
        queue.push(ZombieType.SPITTER);
      } else if (this.day >= 2 && r > 0.44) {
        queue.push(ZombieType.SPRINTER);
      } else {
        queue.push(ZombieType.SHAMBLER);
      }
    }
    // Apex Pack Alpha Boss on Day 4+ or final night
    if (this.day >= 4 || this.day === this.theater.totalNights) {
      queue.push(ZombieType.PACK_ALPHA);
      if (this.day >= 5) queue.push(ZombieType.PACK_ALPHA);
    }

    this.waveQueue = queue;
    this.waveTotal = queue.length;
    this.spawnTimer = 0.8;

    const bonusText = earlyBonus > 0 ? ` (+${earlyBonus} early readiness Supplies)` : '';
    this.pushRadio(
      'Perimeter Radar',
      `Night ${this.day} horde inbound across highway & surf!${bonusText}`,
      'warning'
    );
    this.emitHud(true);
  }

  private completeNightAndAdvanceDay(): void {
    // Check theater victory
    const bondGain = 25 + this.day * 15;
    this.warBondsEarned += bondGain;

    if (this.day >= this.theater.totalNights) {
      this.warBondsEarned += this.theater.bondReward;
      this.screen = GameScreen.VICTORY;
      this.audio.playPhaseKlaxon(false);
      this.callbacks.onRunEnded({
        victory: true,
        theaterId: this.theaterId,
        dayReached: this.day,
        kills: this.kills,
        warBondsEarned: this.warBondsEarned,
      });
      this.emitHud(true);
      return;
    }

    // Advance to next Day
    this.day += 1;
    this.phase = DayPhase.DAY;
    this.phaseTimer = DAY_DURATION;
    this.audio.playPhaseKlaxon(false);

    // Dawn economy income (base + Ammo Depots)
    let depotSupplies = 0;
    let depotMunitions = 0;
    this.structures.forEach((s) => {
      if (s.type === StructureType.AMMO_DEPOT) {
        depotSupplies += 55 * s.level;
        depotMunitions += 25 * s.level;
      }
    });
    const baseSup = 95 + this.day * 20 + depotSupplies;
    const baseMun = 35 + this.day * 10 + depotMunitions;
    this.supplies += baseSup;
    this.munitions += baseMun;

    // Heal HQ slightly & revive squad at dawn
    this.hqHp = Math.min(this.hqMaxHp, this.hqHp + 110);
    this.units.forEach((u) => {
      if (u.unlocked) {
        u.alive = true;
        u.hp = u.maxHp;
        u.respawnTimer = 0;
        u.group.visible = true;
      }
    });

    // Unlock combined-arms vehicles on Day 3!
    if (this.day === 3) {
      this.units.forEach((u) => {
        if (u.isVehicle && !u.unlocked) {
          u.unlocked = true;
          u.alive = true;
          u.hp = u.maxHp;
          u.group.visible = true;
        }
      });
    }

    this.spawnDayCrates();
    const mod = getCurriculumForDay(this.day);
    this.pushRadio(
      'Carrier Task Force',
      `Dawn Day ${this.day} — ${mod.code}: ${mod.title}. +${baseSup} Sup / +${baseMun} Mun.`,
      'success'
    );
    this.emitHud(true);
  }

  private spawnDayCrates(): void {
    // Clear leftover crates
    this.crates.forEach((c) => this.entityGroup.remove(c.group));
    this.crates = [];

    const spots: [number, number][] = [
      [-18, -16],
      [18, -15],
      [0, -24],
      [-19, 17],
      [19, 18],
    ];
    spots.forEach(([x, z], idx) => {
      const group = buildScavengeCrateModel(this.textures);
      group.position.set(x, 0.05, z);
      this.entityGroup.add(group);
      this.crates.push({
        id: `crate_${this.day}_${idx}`,
        pos: new THREE.Vector3(x, 0, z),
        group,
        bobPhase: idx * 1.2,
      });
    });
  }

  // ==================== BUILD & FIRE SUPPORT ACTIONS ====================

  private gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return { x: gx * CELL_SIZE, z: gz * CELL_SIZE };
  }

  private worldToGrid(x: number, z: number): { gx: number; gz: number } | null {
    const gx = Math.round(x / CELL_SIZE);
    const gz = Math.round(z / CELL_SIZE);
    const half = Math.floor(GRID_SIZE / 2);
    if (gx < -half || gx > half || gz < -half || gz > half) return null;
    return { gx, gz };
  }

  private canPlaceAt(gx: number, gz: number): boolean {
    if (gx === 0 && gz === 0) return false; // Command HQ tile
    return !this.structures.some((s) => s.gx === gx && s.gz === gz);
  }

  private placeStructureInternal(
    gx: number,
    gz: number,
    type: StructureType,
    free = false
  ): boolean {
    if (!this.canPlaceAt(gx, gz)) return false;
    const spec = STRUCTURE_CATALOG[type];
    if (!free) {
      if (this.supplies < spec.costSupplies || this.munitions < spec.costMunitions) {
        this.pushRadio(
          'Quartermaster',
          `Insufficient resources for ${spec.shortName} (${spec.costSupplies} Sup / ${spec.costMunitions} Mun).`,
          'warning'
        );
        return false;
      }
      this.supplies -= spec.costSupplies;
      this.munitions -= spec.costMunitions;
    }

    const { x, z } = this.gridToWorld(gx, gz);
    const built = buildStructureModel(type, this.textures, 1);
    built.group.position.set(x, 0.04, z);
    this.entityGroup.add(built.group);

    const fortMult = 1 + this.meta.fortificationLevel * 0.15;
    const maxHp = Math.round(spec.maxHp * fortMult);
    this.structures.push({
      id: `s_${this.nextId++}`,
      gx,
      gz,
      type,
      level: 1,
      hp: maxHp,
      maxHp,
      fireCooldown: 0,
      kills: 0,
      hitFlash: 0,
      group: built.group,
      handles: built.handles,
    });

    if (!free) {
      this.audio.playBuild();
      this.spawnBurst(x, 0.8, z, 0xd4c5a3, 9, 4.0);
      this.emitHud(true);
    }
    return true;
  }

  private triggerFireSupport(type: FireSupportType, target: THREE.Vector3): void {
    const spec = FIRE_SUPPORT_CATALOG[type];
    if (this.munitions < spec.costMunitions || this.fireSupportCooldowns[type] > 0) return;

    this.munitions -= spec.costMunitions;
    // Comms Relays + Naval Gunnery meta upgrade reduce cooldown
    const commsCount = this.structures.filter((s) => s.type === StructureType.COMMS_RELAY).length;
    const cdMult = Math.max(
      0.38,
      1 - commsCount * 0.22 - this.meta.navalGunneryLevel * 0.12
    );
    this.fireSupportCooldowns[type] = spec.cooldown * cdMult;
    this.selectedFireSupport = null;

    // Glowing red target laser zone
    const ringGeo = new THREE.RingGeometry(spec.radius - 0.45, spec.radius, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(target.x, 0.16, target.z);
    this.fxGroup.add(ringMesh);

    const active: ActiveFireSupport = {
      type,
      target: target.clone(),
      timer: 1.45,
      impacted: false,
      ringMesh,
    };

    if (type === FireSupportType.AIR_STRIKE || type === FireSupportType.NAPALM_RUN) {
      const jet = buildStrikeJetModel();
      jet.position.set(target.x - 52, 17, target.z + 36);
      jet.lookAt(target.x + 52, 17, target.z - 36);
      this.fxGroup.add(jet);
      active.jetGroup = jet;
      this.audio.playJetFlyover();
      this.pushRadio(
        'Viper Flight',
        `${spec.shortName} inbound on your smoke! Danger close!`,
        'support'
      );
    } else {
      // Offshore Destroyer 5-inch Salvo
      this.audio.playExplosion('medium');
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 6.5;
        const oz = (Math.random() - 0.5) * 6.5;
        const dmgMult = 1 + this.meta.navalGunneryLevel * 0.15;
        this.fireProjectile(
          this.destroyerMuzzlePos.x,
          this.destroyerMuzzlePos.y,
          this.destroyerMuzzlePos.z,
          target.x + ox,
          0.3,
          target.z + oz,
          36 + i * 2.5,
          spec.damage * 0.45 * dmgMult,
          spec.radius * 0.58,
          false,
          16
        );
      }
      this.pushRadio(
        'USS Arleigh Burke',
        'Naval battery shot out! Four rounds splashing on target!',
        'support'
      );
    }

    this.activeSupports.push(active);
    this.emitHud(true);
  }

  // ==================== SIMULATION LOOP ====================

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimeMs) / 1000;
      this.lastTimeMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt, now * 0.001);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number, elapsed: number): void {
    // Animate ocean surf & fleet bobbing in all screens
    this.textures.oceanPixel.offset.y = -(elapsed * 0.12) % 1;
    this.textures.oceanPixel.offset.x = Math.sin(elapsed * 0.4) * 0.04;
    if (this.fleetGroup) {
      this.fleetGroup.position.y = Math.sin(elapsed * 1.1) * 0.22;
      this.fleetGroup.rotation.z = Math.sin(elapsed * 0.7) * 0.008;
    }
    if (this.hqModel?.handles.radar) {
      this.hqModel.handles.radar.rotation.y += dt * 1.4;
    }

    // Title screen atmospheric pan
    if (this.screen === GameScreen.TITLE) {
      this.titleOrbitAngle += dt * 0.14;
      const r = 34;
      this.camera.position.set(
        Math.sin(this.titleOrbitAngle) * r,
        18.5 + Math.sin(elapsed * 0.4) * 1.2,
        Math.cos(this.titleOrbitAngle) * r + 6
      );
      this.camera.lookAt(0, 1.5, 4);
      this.updateDayNightLighting(0.18, dt);
      return;
    }

    if (this.screen !== GameScreen.PLAYING) {
      return;
    }

    // Hitstop micro-freeze for heavy explosions
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    // Radio alert fade
    if (this.radioAlertTimer > 0) {
      this.radioAlertTimer -= dt;
      if (this.radioAlertTimer <= 0) {
        this.radioAlert = null;
      }
    }

    // Fire support cooldowns
    (Object.keys(this.fireSupportCooldowns) as FireSupportType[]).forEach((k) => {
      if (this.fireSupportCooldowns[k] > 0) {
        this.fireSupportCooldowns[k] = Math.max(0, this.fireSupportCooldowns[k] - dt);
      }
    });

    // Day / Night Cycle Timer
    const targetNight = this.phase === DayPhase.NIGHT ? 1.0 : 0.0;
    this.updateDayNightLighting(targetNight, dt);

    if (this.phase === DayPhase.DAY) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.beginNightPhase(0);
      }
    } else {
      // Spawn zombies from wave queue
      if (this.waveQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const zType = this.waveQueue.shift()!;
          this.spawnZombie(zType);
          const pace = Math.max(0.45, 1.45 - this.day * 0.14);
          this.spawnTimer = pace * (0.7 + Math.random() * 0.6);
        }
      } else if (this.zombies.length === 0) {
        this.completeNightAndAdvanceDay();
      }
    }

    this.updateUnits(dt, elapsed);
    this.updateStructures(dt, elapsed);
    this.updateZombies(dt, elapsed);
    this.updateProjectiles(dt);
    this.updateActiveFireSupports(dt);
    this.updateCrates(dt, elapsed);
    this.updateParticles(dt);
    this.updateCamera(dt);

    // Decay waypoint visual pulse
    if (this.waypointPulse > 0) {
      this.waypointPulse -= dt;
      const s = 1 + (1 - Math.max(0, this.waypointPulse)) * 0.7;
      this.waypointMesh.scale.setScalar(s);
      if (this.waypointPulse <= 0) this.waypointMesh.visible = false;
    }

    // Throttled HUD snapshot push (~10Hz) so React stays buttery smooth
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private updateDayNightLighting(targetNight: number, dt: number): void {
    this.nightMix = THREE.MathUtils.damp(this.nightMix, targetNight, 1.8, dt);

    _colorA.setHex(this.theater.skyDay);
    _colorB.setHex(this.theater.skyNight);
    _colorA.lerp(_colorB, this.nightMix);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_colorA);
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      _colorA.setHex(this.theater.fogDay);
      _colorB.setHex(this.theater.fogNight);
      _colorA.lerp(_colorB, this.nightMix);
      this.scene.fog.color.copy(_colorA);
      this.scene.fog.density = THREE.MathUtils.lerp(0.0075, 0.0125, this.nightMix);
    }

    // Sun -> Cool Moonlight
    _colorA.setHex(0xfff1d0);
    _colorB.setHex(0x6b93c9);
    this.sunLight.color.copy(_colorA.lerp(_colorB, this.nightMix));
    this.sunLight.intensity = THREE.MathUtils.lerp(1.85, 0.78, this.nightMix);

    this.hemiLight.intensity = THREE.MathUtils.lerp(0.85, 0.42, this.nightMix);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.55, 0.85, this.nightMix);
  }

  private spawnZombie(type: ZombieType): void {
    // Multi-vector spawns: North Highway (45%), West/East Treelines (30%), South Beach Surf (25%)
    const roll = Math.random();
    let sx = 0;
    let sz = -36;
    if (roll < 0.45) {
      sx = (Math.random() - 0.5) * 14;
      sz = -34 - Math.random() * 6;
    } else if (roll < 0.6) {
      sx = -34 - Math.random() * 5;
      sz = (Math.random() - 0.5) * 18;
    } else if (roll < 0.75) {
      sx = 34 + Math.random() * 5;
      sz = (Math.random() - 0.5) * 18;
    } else {
      // Amphibious surf assault from southern beach!
      sx = (Math.random() - 0.5) * 26;
      sz = 27 + Math.random() * 4;
    }

    const diff = this.theater.difficultyScale * (1 + (this.day - 1) * 0.22);
    let hp = 68;
    let speed = 3.2;
    let damage = 14;
    let attackRange = 1.65;

    if (type === ZombieType.SPRINTER) {
      hp = 48;
      speed = 6.2;
      damage = 12;
    } else if (type === ZombieType.SPITTER) {
      hp = 62;
      speed = 3.0;
      damage = 16;
      attackRange = 12.0;
    } else if (type === ZombieType.BREACHER) {
      hp = 290;
      speed = 2.2;
      damage = 42;
      attackRange = 2.1;
    } else if (type === ZombieType.PACK_ALPHA) {
      hp = 780;
      speed = 2.85;
      damage = 64;
      attackRange = 2.5;
    }

    const built = buildZombieModel(type, this.textures);
    built.group.position.set(sx, 0, sz);

    // Compact overhead health bar
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide })
    );
    barBg.position.set(0, 2.25, 0);
    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.04, 0.1),
      new THREE.MeshBasicMaterial({
        color: type === ZombieType.PACK_ALPHA ? 0xf43f5e : 0xef4444,
        side: THREE.DoubleSide,
      })
    );
    barFill.position.set(0, 2.25, 0.01);
    built.group.add(barBg, barFill);

    this.entityGroup.add(built.group);
    const scaledHp = Math.round(hp * diff);
    this.zombies.push({
      id: `z_${this.nextId++}`,
      type,
      hp: scaledHp,
      maxHp: scaledHp,
      speed,
      damage: Math.round(damage * this.theater.difficultyScale),
      attackRange,
      attackCooldown: 0,
      windupTimer: 0,
      pos: new THREE.Vector3(sx, 0, sz),
      yaw: 0,
      stridePhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      slowTimer: 0,
      litTimer: 0,
      group: built.group,
      handles: built.handles,
      hpBarFill: barFill,
    });
  }

  private updateUnits(dt: number, elapsed: number): void {
    const hasMedTent = this.structures.some((s) => s.type === StructureType.MED_TENT);

    for (const u of this.units) {
      if (!u.unlocked) continue;

      if (!u.alive) {
        u.respawnTimer -= dt * (hasMedTent ? 2.0 : 1.0);
        if (u.respawnTimer <= 0) {
          u.alive = true;
          u.hp = u.maxHp;
          u.pos.copy(u.homePos);
          u.group.position.copy(u.pos);
          u.group.visible = true;
          this.spawnBurst(u.pos.x, 1.0, u.pos.z, 0x4ade80, 10, 4);
          this.pushRadio('Field Med', `${u.callsign} back in the fight!`, 'success');
        }
        continue;
      }

      if (u.fireCooldown > 0) u.fireCooldown -= dt;
      if (u.abilityCooldown > 0) u.abilityCooldown = Math.max(0, u.abilityCooldown - dt);

      // Med tent passive healing
      if (hasMedTent && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + dt * 6);
      }

      // Helicopter rotor spin & hover bob
      if (u.role === UnitRole.GUNSHIP) {
        if (u.handles.rotorMain) u.handles.rotorMain.rotation.y += dt * 24;
        if (u.handles.rotorTail) u.handles.rotorTail.rotation.x += dt * 32;
        u.pos.y = 6.6 + Math.sin(elapsed * 3.2) * 0.28;
      }
      if (u.role === UnitRole.PATROL_BOAT) {
        u.pos.y = 0.05 + Math.sin(elapsed * 2.6 + u.pos.x * 0.2) * 0.14;
        if (u.handles.radar) u.handles.radar.rotation.y += dt * 3.0;
      }

      const isDirectControlled =
        this.cameraMode === CameraControlMode.DIRECT && this.selectedUnitId === u.id;

      let moving = false;

      if (isDirectControlled) {
        // Direct WASD movement relative to camera yaw
        let ix = 0;
        let iz = 0;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

        if (ix !== 0 || iz !== 0) {
          moving = true;
          const len = Math.hypot(ix, iz);
          ix /= len;
          iz /= len;
          const cos = Math.cos(this.camYaw);
          const sin = Math.sin(this.camYaw);
          const wx = ix * cos + iz * sin;
          const wz = -ix * sin + iz * cos;
          u.pos.x += wx * u.moveSpeed * dt;
          u.pos.z += wz * u.moveSpeed * dt;
          u.waypoint = null;
        }

        // Clamp bounds per unit domain
        if (u.role === UnitRole.PATROL_BOAT) {
          u.pos.x = THREE.MathUtils.clamp(u.pos.x, -36, 36);
          u.pos.z = THREE.MathUtils.clamp(u.pos.z, 29, 41);
        } else if (u.role === UnitRole.GUNSHIP) {
          u.pos.x = THREE.MathUtils.clamp(u.pos.x, -36, 36);
          u.pos.z = THREE.MathUtils.clamp(u.pos.z, -32, 34);
        } else {
          u.pos.x = THREE.MathUtils.clamp(u.pos.x, -32, 32);
          u.pos.z = THREE.MathUtils.clamp(u.pos.z, -30, 24);
        }

        // Aim toward mouseWorld
        const dx = this.mouseWorld.x - u.pos.x;
        const dz = this.mouseWorld.z - u.pos.z;
        const aimYaw = Math.atan2(dx, dz);
        u.yaw = this.dampAngle(u.yaw, aimYaw, 14, dt);

        this.directReticleMesh.visible = true;
        this.directReticleMesh.position.set(this.mouseWorld.x, 0.18, this.mouseWorld.z);
        this.directReticleMesh.rotation.z = elapsed * 2.4;

        // Manual Fire (Left Mouse Hold)
        if (this.mouseDownLeft && u.fireCooldown <= 0) {
          this.fireUnitWeapon(u, this.mouseWorld, true);
        }
      } else {
        // AI / RTS Waypoint Movement
        if (u.waypoint) {
          _v1.set(u.waypoint.x - u.pos.x, 0, u.waypoint.z - u.pos.z);
          const dist = _v1.length();
          if (dist > 0.6) {
            moving = true;
            _v1.divideScalar(dist);
            u.pos.x += _v1.x * u.moveSpeed * dt;
            u.pos.z += _v1.z * u.moveSpeed * dt;
            u.yaw = this.dampAngle(u.yaw, Math.atan2(_v1.x, _v1.z), 10, dt);
          } else {
            u.waypoint = null;
          }
        }

        // Auto-target nearest zombie within range
        const target = this.findNearestZombie(u.pos, u.range);
        if (target) {
          const aimYaw = Math.atan2(target.pos.x - u.pos.x, target.pos.z - u.pos.z);
          if (u.handles.turret) {
            u.handles.turret.rotation.y = this.dampAngle(
              u.handles.turret.rotation.y,
              aimYaw - u.group.rotation.y,
              12,
              dt
            );
          } else if (!moving) {
            u.yaw = this.dampAngle(u.yaw, aimYaw, 12, dt);
          }
          if (u.fireCooldown <= 0) {
            this.fireUnitWeapon(u, target.pos, false);
          }
        }
      }

      // Sync visual transform & walk stride
      u.group.position.copy(u.pos);
      if (u.handles.turret && isDirectControlled) {
        if (moving) {
          u.group.rotation.y = this.dampAngle(u.group.rotation.y, u.yaw, 5, dt);
        }
        u.handles.turret.rotation.y = u.yaw - u.group.rotation.y;
      } else {
        u.group.rotation.y = u.yaw;
      }

      if (!u.isVehicle && u.handles.leftLeg && u.handles.rightLeg) {
        if (moving) {
          u.stridePhase += dt * 13;
          u.handles.leftLeg.rotation.x = Math.sin(u.stridePhase) * 0.55;
          u.handles.rightLeg.rotation.x = -Math.sin(u.stridePhase) * 0.55;
        } else {
          u.handles.leftLeg.rotation.x *= 0.85;
          u.handles.rightLeg.rotation.x *= 0.85;
        }
      }

      // Selection ring
      u.selectionRing.visible = this.selectedUnitId === u.id;
      u.selectionRing.position.set(u.pos.x, 0.12, u.pos.z);
    }
  }

  private fireUnitWeapon(u: UnitEntity, targetPos: THREE.Vector3, isManual: boolean): void {
    u.fireCooldown = 1 / u.fireRate;
    const dmg = Math.round(u.damage * (isManual ? 1.25 : 1.0));

    let mx = u.pos.x;
    let my = u.pos.y + 1.0;
    let mz = u.pos.z;
    if (u.handles.muzzlePoint) {
      u.handles.muzzlePoint.getWorldPosition(_v2);
      mx = _v2.x;
      my = _v2.y;
      mz = _v2.z;
    }

    if (u.role === UnitRole.BREACHER) {
      this.audio.playGunshot('shotgun');
      for (let i = -1; i <= 1; i++) {
        this.fireProjectile(
          mx,
          my,
          mz,
          targetPos.x + i * 1.1,
          0.9,
          targetPos.z + (Math.random() - 0.5) * 0.8,
          36,
          Math.round(dmg * 0.55),
          0,
          false,
          0
        );
      }
    } else if (u.role === UnitRole.IFV_TANK) {
      this.audio.playGunshot('cannon');
      this.fireProjectile(mx, my, mz, targetPos.x, 0.8, targetPos.z, 40, dmg, 2.2, false, 0);
    } else {
      const style =
        u.role === UnitRole.MARKSMAN
          ? 'sniper'
          : u.role === UnitRole.ENGINEER || u.role === UnitRole.GUNSHIP || u.role === UnitRole.PATROL_BOAT
          ? 'hmg'
          : 'rifle';
      this.audio.playGunshot(style);
      this.fireProjectile(
        mx,
        my,
        mz,
        targetPos.x + (Math.random() - 0.5) * 0.4,
        0.9,
        targetPos.z + (Math.random() - 0.5) * 0.4,
        46,
        dmg,
        u.role === UnitRole.GUNSHIP ? 1.4 : 0,
        false,
        0
      );
    }

    this.spawnBurst(mx, my, mz, 0xfef08a, 2, 3.2);
  }

  private updateStructures(dt: number, elapsed: number): void {
    for (const s of this.structures) {
      const spec = STRUCTURE_CATALOG[s.type];
      if (s.fireCooldown > 0) s.fireCooldown -= dt;

      if (s.handles.radar) {
        s.handles.radar.rotation.y += dt * 1.8;
      }

      // Ammo Depot auto-repairs nearby structures during day/night
      if (s.type === StructureType.AMMO_DEPOT) {
        for (const other of this.structures) {
          if (other.hp < other.maxHp && other.group.position.distanceTo(s.group.position) <= spec.range) {
            other.hp = Math.min(other.maxHp, other.hp + dt * 4.5 * s.level);
          }
        }
      }

      // Searchlight sweeps and illuminates zombies (+30% damage debuff)
      if (s.type === StructureType.SEARCHLIGHT && s.handles.turret) {
        const nearest = this.findNearestZombie(s.group.position, spec.range);
        if (nearest) {
          const desired = Math.atan2(
            nearest.pos.x - s.group.position.x,
            nearest.pos.z - s.group.position.z
          );
          s.handles.turret.rotation.y = this.dampAngle(s.handles.turret.rotation.y, desired, 5, dt);
        } else {
          s.handles.turret.rotation.y = Math.sin(elapsed * 0.65 + s.gx) * 1.25 + Math.PI;
        }
        if (s.handles.searchBeam) {
          const mat = s.handles.searchBeam.material as THREE.MeshBasicMaterial;
          mat.opacity = THREE.MathUtils.lerp(0.05, 0.24, this.nightMix);
        }
        // Tag zombies within range
        for (const z of this.zombies) {
          if (z.pos.distanceTo(s.group.position) <= spec.range) {
            z.litTimer = 1.2;
          }
        }
        continue;
      }

      // Razor wire slows and damages zombies crossing its tile
      if (s.type === StructureType.RAZOR_WIRE) {
        for (const z of this.zombies) {
          if (z.pos.distanceTo(s.group.position) <= spec.range) {
            z.slowTimer = 0.6;
            if (s.fireCooldown <= 0) {
              this.damageZombie(z, spec.damage * (1 + (s.level - 1) * 0.45), s);
            }
          }
        }
        if (s.fireCooldown <= 0) s.fireCooldown = 1 / spec.fireRate;
        continue;
      }

      // HMG Bunker & Mortar Pit
      if (s.type === StructureType.HMG_BUNKER || s.type === StructureType.MORTAR_PIT) {
        const range = spec.range * (1 + (s.level - 1) * 0.12);
        const target = this.findNearestZombie(s.group.position, range);
        if (target) {
          const aimYaw = Math.atan2(
            target.pos.x - s.group.position.x,
            target.pos.z - s.group.position.z
          );
          if (s.handles.turret) {
            s.handles.turret.rotation.y = this.dampAngle(s.handles.turret.rotation.y, aimYaw, 9, dt);
          }
          if (s.fireCooldown <= 0) {
            const rate = spec.fireRate * (1 + (s.level - 1) * 0.22);
            s.fireCooldown = 1 / rate;
            const dmg = Math.round(spec.damage * (1 + (s.level - 1) * 0.4));

            let mx = s.group.position.x;
            let my = 1.8;
            let mz = s.group.position.z;
            if (s.handles.muzzlePoint) {
              s.handles.muzzlePoint.getWorldPosition(_v2);
              mx = _v2.x;
              my = _v2.y;
              mz = _v2.z;
            }

            if (s.type === StructureType.HMG_BUNKER) {
              this.audio.playGunshot('hmg');
              this.fireProjectile(mx, my, mz, target.pos.x, 0.9, target.pos.z, 44, dmg, 0, false, 0, s);
              this.spawnBurst(mx, my, mz, 0xfef08a, 2, 3);
            } else {
              this.audio.playGunshot('mortar');
              this.fireProjectile(mx, my, mz, target.pos.x, 0.3, target.pos.z, 19, dmg, 4.6, false, 16, s);
              this.spawnBurst(mx, my, mz, 0xd4d4d8, 5, 4);
            }
          }
        }
      }
    }
  }

  private updateZombies(dt: number, elapsed: number): void {
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (z.attackCooldown > 0) z.attackCooldown -= dt;
      if (z.slowTimer > 0) z.slowTimer -= dt;
      if (z.litTimer > 0) z.litTimer -= dt;

      // Hit flash visual recovery
      if (z.hitFlash > 0) {
        z.hitFlash -= dt;
        const emissiveVal = z.hitFlash > 0 ? 0.55 : 0;
        z.handles.hitMeshes.forEach((m) => {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat && mat.emissive && mat.emissiveIntensity < 1.2) {
            mat.emissive.setHex(z.hitFlash > 0 ? 0xffffff : 0x000000);
            mat.emissiveIntensity = emissiveVal;
          }
        });
      }

      // Health bar billboards toward camera
      z.hpBarFill.parent?.children.forEach((c) => {
        if (c === z.hpBarFill || (c instanceof THREE.Mesh && c.position.y > 2.1)) {
          c.quaternion.copy(this.camera.quaternion);
        }
      });
      const ratio = Math.max(0.01, z.hp / z.maxHp);
      z.hpBarFill.scale.x = ratio;

      // Pick nearest target: nearby blocking structure, nearby alive ground unit, or Command HQ (0,0)
      let targetX = 0;
      let targetZ = 0;
      let targetKind: 'hq' | 'structure' | 'unit' = 'hq';
      let targetStructure: StructureEntity | null = null;
      let targetUnit: UnitEntity | null = null;
      let bestDist = Math.hypot(z.pos.x, z.pos.z) - 2.4;

      for (const s of this.structures) {
        const d = Math.hypot(s.group.position.x - z.pos.x, s.group.position.z - z.pos.z) - 1.4;
        if (d < bestDist && d < 9.5) {
          bestDist = d;
          targetX = s.group.position.x;
          targetZ = s.group.position.z;
          targetKind = 'structure';
          targetStructure = s;
        }
      }
      for (const u of this.units) {
        if (!u.unlocked || !u.alive || u.role === UnitRole.GUNSHIP || u.role === UnitRole.PATROL_BOAT) continue;
        const d = Math.hypot(u.pos.x - z.pos.x, u.pos.z - z.pos.z) - 0.8;
        if (d < bestDist && d < 8.5) {
          bestDist = d;
          targetX = u.pos.x;
          targetZ = u.pos.z;
          targetKind = 'unit';
          targetUnit = u;
        }
      }

      const dx = targetX - z.pos.x;
      const dz = targetZ - z.pos.z;
      const dist = Math.hypot(dx, dz);
      const effectiveDist = targetKind === 'hq' ? Math.max(0, dist - 2.6) : Math.max(0, dist - 1.3);

      z.yaw = this.dampAngle(z.yaw, Math.atan2(dx, dz), 10, dt);

      if (effectiveDist <= z.attackRange) {
        // Attack windup telegraph + strike
        if (z.attackCooldown <= 0) {
          z.windupTimer += dt;
          if (z.handles.leftArm && z.handles.rightArm) {
            const lift = Math.sin(z.windupTimer * 12) * 0.8;
            z.handles.leftArm.rotation.x = -lift;
            z.handles.rightArm.rotation.x = -lift;
          }
          const windupRequired = z.type === ZombieType.SPITTER ? 0.5 : 0.35;
          if (z.windupTimer >= windupRequired) {
            z.windupTimer = 0;
            z.attackCooldown = z.type === ZombieType.SPITTER ? 2.1 : 1.15;

            if (z.type === ZombieType.SPITTER) {
              this.fireProjectile(z.pos.x, 1.4, z.pos.z, targetX, 0.9, targetZ, 18, z.damage, 1.8, true, 6);
            } else {
              this.applyEnemyMeleeDamage(targetKind, targetStructure, targetUnit, z.damage, targetX, targetZ);
            }
          }
        }
      } else {
        z.windupTimer = 0;
        const spd = z.speed * (z.slowTimer > 0 ? 0.45 : 1.0);
        if (dist > 0.01) {
          z.pos.x += (dx / dist) * spd * dt;
          z.pos.z += (dz / dist) * spd * dt;
        }
        z.stridePhase += dt * spd * 3.1;
        if (z.handles.leftLeg && z.handles.rightLeg) {
          z.handles.leftLeg.rotation.x = Math.sin(z.stridePhase) * 0.6;
          z.handles.rightLeg.rotation.x = -Math.sin(z.stridePhase) * 0.6;
        }
        // Subtle hunch bob
        z.group.position.y = Math.abs(Math.sin(z.stridePhase)) * 0.12;
      }

      // Pack Alpha boss aura pulses lightly
      if (z.type === ZombieType.PACK_ALPHA) {
        z.group.scale.setScalar(1.85 + Math.sin(elapsed * 4) * 0.04);
      }

      z.group.position.x = z.pos.x;
      z.group.position.z = z.pos.z;
      z.group.rotation.y = z.yaw;
    }
  }

  private applyEnemyMeleeDamage(
    kind: 'hq' | 'structure' | 'unit',
    structure: StructureEntity | null,
    unit: UnitEntity | null,
    dmg: number,
    tx: number,
    tz: number
  ): void {
    this.spawnBurst(tx, 1.0, tz, 0xef4444, 5, 3.2);
    if (kind === 'hq') {
      this.hqHp = Math.max(0, this.hqHp - dmg);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
      if (this.hqHp <= 0) {
        this.triggerGameOver();
      }
    } else if (kind === 'structure' && structure) {
      structure.hp -= dmg;
      if (structure.hp <= 0) {
        this.audio.playExplosion('small');
        this.spawnBurst(structure.group.position.x, 1.0, structure.group.position.z, 0xf97316, 14, 5.5);
        this.entityGroup.remove(structure.group);
        const idx = this.structures.indexOf(structure);
        if (idx !== -1) this.structures.splice(idx, 1);
        if (this.selectedStructureId === structure.id) this.selectedStructureId = null;
      }
    } else if (kind === 'unit' && unit && unit.alive) {
      unit.hp -= dmg;
      if (unit.hp <= 0) {
        unit.alive = false;
        unit.hp = 0;
        unit.respawnTimer = 14;
        unit.group.visible = false;
        if (this.cameraMode === CameraControlMode.DIRECT && this.selectedUnitId === unit.id) {
          this.cameraMode = CameraControlMode.TACTICAL;
          this.directReticleMesh.visible = false;
        }
        this.pushRadio('Field Med', `${unit.callsign} downed! Respawning at Med Station.`, 'warning');
      }
    }
  }

  private triggerGameOver(): void {
    if (this.screen === GameScreen.GAME_OVER) return;
    this.screen = GameScreen.GAME_OVER;
    this.audio.playExplosion('heavy');
    this.shakeIntensity = 1.2;
    this.spawnBurst(0, 2.2, 0, 0xf97316, 36, 9);
    this.callbacks.onRunEnded({
      victory: false,
      theaterId: this.theaterId,
      dayReached: this.day,
      kills: this.kills,
      warBondsEarned: this.warBondsEarned,
    });
    this.emitHud(true);
  }

  private fireProjectile(
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    speed: number,
    damage: number,
    splashRadius: number,
    fromEnemy: boolean,
    gravity: number,
    ownerStructure?: StructureEntity
  ): void {
    const dx = tx - sx;
    const dy = ty - sy;
    const dz = tz - sz;
    const horizDist = Math.hypot(dx, dz);
    const flightTime = Math.max(0.15, horizDist / speed);

    const vx = dx / flightTime;
    const vz = dz / flightTime;
    const vy = (dy + 0.5 * gravity * flightTime * flightTime) / flightTime;

    const isHeavy = splashRadius > 0;
    const mesh = new THREE.Mesh(
      isHeavy ? this.shellGeo : this.bulletGeo,
      fromEnemy ? this.acidGlobMat : isHeavy ? this.heavyShellMat : this.playerBulletMat
    );
    mesh.position.set(sx, sy, sz);
    mesh.lookAt(tx, ty, tz);
    this.fxGroup.add(mesh);

    const p: ProjectileEntity & { owner?: StructureEntity } = {
      pos: new THREE.Vector3(sx, sy, sz),
      vel: new THREE.Vector3(vx, vy, vz),
      fromEnemy,
      damage,
      splashRadius,
      gravity,
      life: flightTime + 0.45,
      mesh,
      owner: ownerStructure,
    };
    this.projectiles.push(p);
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i] as ProjectileEntity & { owner?: StructureEntity };
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      let hit = false;

      if (!p.fromEnemy) {
        if (p.splashRadius <= 0) {
          for (const z of this.zombies) {
            if (Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z) < (z.type === ZombieType.PACK_ALPHA ? 1.5 : 0.95)) {
              this.damageZombie(z, p.damage, p.owner);
              hit = true;
              break;
            }
          }
        }
        if (p.pos.y <= 0.18) {
          hit = true;
          if (p.splashRadius > 0) {
            this.detonateSplash(p.pos.x, p.pos.z, p.splashRadius, p.damage, p.owner);
          }
        }
      } else {
        // Enemy acid glob
        if (p.pos.y <= 0.25) {
          hit = true;
          this.spawnBurst(p.pos.x, 0.4, p.pos.z, 0x84cc16, 10, 4);
          // Damage nearby structures / units / HQ
          if (Math.hypot(p.pos.x, p.pos.z) < 3.6) {
            this.applyEnemyMeleeDamage('hq', null, null, p.damage, 0, 0);
          } else {
            const hitStruct = this.structures.find(
              (s) => Math.hypot(s.group.position.x - p.pos.x, s.group.position.z - p.pos.z) < 2.8
            );
            if (hitStruct) {
              this.applyEnemyMeleeDamage('structure', hitStruct, null, p.damage, hitStruct.group.position.x, hitStruct.group.position.z);
            }
          }
        }
      }

      if (hit || p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private detonateSplash(
    x: number,
    z: number,
    radius: number,
    damage: number,
    owner?: StructureEntity
  ): void {
    const heavy = radius >= 5.5;
    this.audio.playExplosion(heavy ? 'heavy' : 'medium');
    this.shakeIntensity = Math.max(this.shakeIntensity, heavy ? 0.72 : 0.3);
    if (heavy) this.hitstopTimer = 0.04;
    this.spawnBurst(x, 0.8, z, 0xf97316, heavy ? 26 : 14, heavy ? 9.5 : 6.2);
    this.spawnBurst(x, 1.1, z, 0xfef08a, heavy ? 12 : 6, 5.0);

    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zom = this.zombies[i];
      const d = Math.hypot(zom.pos.x - x, zom.pos.z - z);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.45;
        this.damageZombie(zom, damage * falloff, owner);
      }
    }
  }

  private damageZombie(z: ZombieEntity, rawDmg: number, owner?: StructureEntity): void {
    const litMult = z.litTimer > 0 ? 1.3 : 1.0;
    z.hp -= rawDmg * litMult;
    z.hitFlash = 0.09;

    if (z.hp <= 0) {
      const idx = this.zombies.indexOf(z);
      if (idx === -1) return;
      this.zombies.splice(idx, 1);
      this.entityGroup.remove(z.group);
      this.kills += 1;
      if (owner) owner.kills += 1;

      const rewardSup =
        z.type === ZombieType.PACK_ALPHA
          ? 70
          : z.type === ZombieType.BREACHER
          ? 24
          : z.type === ZombieType.SPITTER
          ? 14
          : 9;
      const rewardMun = z.type === ZombieType.PACK_ALPHA ? 35 : z.type === ZombieType.BREACHER ? 10 : 3;
      this.supplies += rewardSup;
      this.munitions += rewardMun;
      if (z.type === ZombieType.PACK_ALPHA) {
        this.warBondsEarned += 25;
        this.hitstopTimer = 0.055;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.65);
        this.audio.playExplosion('medium');
      }

      this.spawnBurst(z.pos.x, 0.9, z.pos.z, 0x84cc16, 8, 4.5);
    }
  }

  private updateActiveFireSupports(dt: number): void {
    const dmgMult = 1 + this.meta.navalGunneryLevel * 0.15;

    for (let i = this.activeSupports.length - 1; i >= 0; i--) {
      const act = this.activeSupports[i];
      const spec = FIRE_SUPPORT_CATALOG[act.type];

      if (act.jetGroup) {
        // Swoop strike jet swiftly across target zone
        const dir = _v3.set(104, 0, -72).normalize();
        act.jetGroup.position.addScaledVector(dir, dt * 62);
      }

      act.timer -= dt;
      if (!act.impacted && act.timer <= 0) {
        act.impacted = true;
        if (act.type === FireSupportType.AIR_STRIKE) {
          for (let b = 0; b < 3; b++) {
            const ox = (b - 1) * 3.2;
            const oz = (b - 1) * -2.2;
            this.detonateSplash(act.target.x + ox, act.target.z + oz, spec.radius * 0.68, spec.damage * dmgMult);
          }
        } else if (act.type === FireSupportType.NAPALM_RUN) {
          this.detonateSplash(act.target.x, act.target.z, spec.radius, spec.damage * 0.75 * dmgMult);
          act.napalmDuration = 5.5;
          act.napalmTick = 0;
        }
      }

      // Lingering Napalm burn
      if (act.napalmDuration && act.napalmDuration > 0) {
        act.napalmDuration -= dt;
        act.napalmTick = (act.napalmTick || 0) - dt;
        if (act.napalmTick <= 0) {
          act.napalmTick = 0.35;
          const rx = act.target.x + (Math.random() - 0.5) * spec.radius * 1.2;
          const rz = act.target.z + (Math.random() - 0.5) * spec.radius * 1.2;
          this.spawnBurst(rx, 0.5, rz, 0xf97316, 6, 3.5);
          for (let zi = this.zombies.length - 1; zi >= 0; zi--) {
            const z = this.zombies[zi];
            if (Math.hypot(z.pos.x - act.target.x, z.pos.z - act.target.z) <= spec.radius) {
              this.damageZombie(z, 34 * dmgMult);
            }
          }
        }
      }

      if (act.impacted && (!act.napalmDuration || act.napalmDuration <= 0) && act.timer < -1.4) {
        this.fxGroup.remove(act.ringMesh);
        if (act.jetGroup) this.fxGroup.remove(act.jetGroup);
        this.activeSupports.splice(i, 1);
      }
    }
  }

  private updateCrates(dt: number, elapsed: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.group.rotation.y = elapsed * 0.9 + c.bobPhase;
      c.group.position.y = 0.08 + Math.sin(elapsed * 2.8 + c.bobPhase) * 0.14;

      // Any unlocked alive unit picking up crate
      const collector = this.units.find(
        (u) => u.unlocked && u.alive && Math.hypot(u.pos.x - c.pos.x, u.pos.z - c.pos.z) < 2.6
      );
      if (collector) {
        this.entityGroup.remove(c.group);
        this.crates.splice(i, 1);
        this.supplies += 50;
        this.munitions += 22;
        this.warBondsEarned += 12;
        this.audio.playPickup();
        this.spawnBurst(c.pos.x, 1.0, c.pos.z, 0xfacc15, 14, 5.5);
        this.pushRadio(
          collector.callsign,
          'Supply drop secured! +50 Supplies · +22 Munitions · +12 Bonds.',
          'success'
        );
        this.emitHud(true);
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    hex: number,
    count: number,
    speed: number
  ): void {
    if (this.particles.length > 180) return;
    const mat = new THREE.MeshBasicMaterial({ color: hex });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const v = (0.35 + Math.random() * 0.75) * speed;
      this.fxGroup.add(mesh);
      this.particles.push({
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(Math.cos(a) * v, 1.6 + Math.random() * speed * 0.6, Math.sin(a) * v),
        life: 0.28 + Math.random() * 0.35,
        maxLife: 0.6,
        gravity: 14,
        mesh,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
    }

    if (this.cameraMode === CameraControlMode.DIRECT) {
      const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive);
      if (u) {
        const backDist = u.role === UnitRole.GUNSHIP ? 14 : u.isVehicle ? 11.5 : 8.2;
        const height = u.role === UnitRole.GUNSHIP ? 13.5 : u.isVehicle ? 7.5 : 5.8;
        const desiredPos = _v1.set(
          u.pos.x + Math.sin(this.camYaw) * backDist,
          height,
          u.pos.z + Math.cos(this.camYaw) * backDist
        );
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredPos.x, 7.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredPos.y, 7.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredPos.z, 7.5, dt);

        if (this.shakeIntensity > 0) {
          this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
          this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
        }
        this.camera.lookAt(u.pos.x, u.pos.y + 1.1, u.pos.z);
        return;
      }
    }

    // Tactical Operations View WASD panning + Q/E rotation
    const panSpeed = this.camDistance * 0.85;
    let px = 0;
    let pz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) px -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) px += 1;
    if (this.keys.has('KeyQ')) this.camYaw -= dt * 1.4;
    if (this.keys.has('KeyE')) this.camYaw += dt * 1.4;

    if (px !== 0 || pz !== 0) {
      const cos = Math.cos(this.camYaw);
      const sin = Math.sin(this.camYaw);
      this.camFocus.x = THREE.MathUtils.clamp(
        this.camFocus.x + (px * cos + pz * sin) * panSpeed * dt,
        -26,
        26
      );
      this.camFocus.z = THREE.MathUtils.clamp(
        this.camFocus.z + (-px * sin + pz * cos) * panSpeed * dt,
        -24,
        28
      );
    }

    const horiz = Math.cos(this.camPitch) * this.camDistance;
    const vert = Math.sin(this.camPitch) * this.camDistance;
    const targetX = this.camFocus.x + Math.sin(this.camYaw) * horiz;
    const targetY = vert;
    const targetZ = this.camFocus.z + Math.cos(this.camYaw) * horiz;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 8, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, 8, dt);

    if (this.shakeIntensity > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
    }
    this.camera.lookAt(this.camFocus.x, 0.5, this.camFocus.z);
  }

  // ==================== INPUT & RAYCASTING ====================

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private updateMouseWorld(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.mouseNdc, this.camera);
    this.raycaster.ray.intersectPlane(_groundPlane, this.mouseWorld);
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.screen !== GameScreen.PLAYING) return;

    if (this.mouseDownRight && this.cameraMode === CameraControlMode.TACTICAL) {
      const dx = e.clientX - this.lastPointerX;
      this.camYaw -= dx * 0.006;
    }
    this.lastPointerX = e.clientX;

    const now = performance.now();
    if (now - this.lastRaycastMs < 24) return;
    this.lastRaycastMs = now;

    this.updateMouseWorld(e.clientX, e.clientY);

    // Build mode hover preview
    if (this.selectedBuildType && this.cameraMode === CameraControlMode.TACTICAL) {
      const cell = this.worldToGrid(this.mouseWorld.x, this.mouseWorld.z);
      this.hoverCell = cell;
      if (cell) {
        const { x, z } = this.gridToWorld(cell.gx, cell.gz);
        const valid = this.canPlaceAt(cell.gx, cell.gz);
        this.hoverTileMesh.visible = true;
        this.hoverTileMesh.position.set(x, 0.11, z);
        (this.hoverTileMesh.material as THREE.MeshBasicMaterial).color.setHex(
          valid ? 0x22c55e : 0xef4444
        );
        const range = STRUCTURE_CATALOG[this.selectedBuildType].range;
        if (range > 0) {
          this.rangeCircleMesh.visible = true;
          this.rangeCircleMesh.position.set(x, 0.13, z);
          this.rangeCircleMesh.scale.setScalar(range);
          (this.rangeCircleMesh.material as THREE.MeshBasicMaterial).color.setHex(0x38bdf8);
        } else {
          this.rangeCircleMesh.visible = false;
        }
      } else {
        this.hoverTileMesh.visible = false;
        this.rangeCircleMesh.visible = false;
      }
    } else if (this.selectedFireSupport) {
      this.hoverTileMesh.visible = false;
      const radius = FIRE_SUPPORT_CATALOG[this.selectedFireSupport].radius;
      this.rangeCircleMesh.visible = true;
      this.rangeCircleMesh.position.set(this.mouseWorld.x, 0.15, this.mouseWorld.z);
      this.rangeCircleMesh.scale.setScalar(radius);
      (this.rangeCircleMesh.material as THREE.MeshBasicMaterial).color.setHex(0xef4444);
    } else {
      this.hoverTileMesh.visible = false;
      this.rangeCircleMesh.visible = false;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.screen !== GameScreen.PLAYING) return;
    this.updateMouseWorld(e.clientX, e.clientY);
    this.lastPointerX = e.clientX;

    if (e.button === 0) {
      this.mouseDownLeft = true;

      if (this.cameraMode === CameraControlMode.DIRECT) {
        return; // Firing handled continuously in updateUnits
      }

      // 1. Fire Support Targeting
      if (this.selectedFireSupport) {
        this.triggerFireSupport(this.selectedFireSupport, this.mouseWorld);
        this.rangeCircleMesh.visible = false;
        return;
      }

      // 2. Build Placement
      if (this.selectedBuildType) {
        const cell = this.worldToGrid(this.mouseWorld.x, this.mouseWorld.z);
        if (cell) {
          this.placeStructureInternal(cell.gx, cell.gz, this.selectedBuildType, false);
        }
        return;
      }

      // 3. Click to select Unit
      const clickedUnit = this.units.find(
        (u) => u.unlocked && u.alive && Math.hypot(u.pos.x - this.mouseWorld.x, u.pos.z - this.mouseWorld.z) < (u.isVehicle ? 2.6 : 1.5)
      );
      if (clickedUnit) {
        this.selectUnit(clickedUnit.id, false);
        return;
      }

      // 4. Click to select Structure (for Upgrade/Repair/Sell)
      const clickedStruct = this.structures.find(
        (s) => Math.hypot(s.group.position.x - this.mouseWorld.x, s.group.position.z - this.mouseWorld.z) < 2.0
      );
      if (clickedStruct) {
        this.selectedStructureId = clickedStruct.id;
        this.audio.playUiClick();
        this.emitHud(true);
        return;
      }

      if (this.selectedStructureId) {
        this.selectedStructureId = null;
        this.emitHud(true);
      }
    } else if (e.button === 2) {
      this.mouseDownRight = true;

      if (this.cameraMode === CameraControlMode.DIRECT) {
        this.triggerDirectAbility();
        return;
      }

      // Cancel active placement tool on right-click
      if (this.selectedBuildType || this.selectedFireSupport) {
        this.selectedBuildType = null;
        this.selectedFireSupport = null;
        this.gridOverlayGroup.visible = false;
        this.hoverTileMesh.visible = false;
        this.rangeCircleMesh.visible = false;
        this.emitHud(true);
        return;
      }

      // RTS Waypoint Order for Selected Unit!
      const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive);
      if (u) {
        let tx = this.mouseWorld.x;
        let tz = this.mouseWorld.z;
        if (u.role === UnitRole.PATROL_BOAT) {
          tx = THREE.MathUtils.clamp(tx, -35, 35);
          tz = THREE.MathUtils.clamp(tz, 29, 41);
        } else {
          tx = THREE.MathUtils.clamp(tx, -32, 32);
          tz = THREE.MathUtils.clamp(tz, -30, 24);
        }
        u.waypoint = new THREE.Vector3(tx, u.pos.y, tz);
        this.waypointMesh.position.set(tx, 0.15, tz);
        this.waypointMesh.scale.setScalar(1);
        this.waypointMesh.visible = true;
        this.waypointPulse = 0.8;
        this.audio.playUiClick();
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) this.mouseDownRight = false;
  };

  private onDoubleClick = (e: MouseEvent): void => {
    if (this.screen !== GameScreen.PLAYING) return;
    this.updateMouseWorld(e.clientX, e.clientY);
    const clickedUnit = this.units.find(
      (u) => u.unlocked && u.alive && Math.hypot(u.pos.x - this.mouseWorld.x, u.pos.z - this.mouseWorld.z) < (u.isVehicle ? 2.8 : 1.7)
    );
    if (clickedUnit) {
      this.selectUnit(clickedUnit.id, true);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.screen !== GameScreen.PLAYING || this.cameraMode !== CameraControlMode.TACTICAL) return;
    e.preventDefault();
    this.camDistance = THREE.MathUtils.clamp(this.camDistance + e.deltaY * 0.025, 16, 48);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);

    if (this.screen === GameScreen.TITLE) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startNewCampaign(this.theaterId);
      }
      return;
    }

    if (e.code === 'Escape') {
      if (this.selectedBuildType || this.selectedFireSupport || this.selectedStructureId) {
        this.selectedBuildType = null;
        this.selectedFireSupport = null;
        this.selectedStructureId = null;
        this.gridOverlayGroup.visible = false;
        this.hoverTileMesh.visible = false;
        this.rangeCircleMesh.visible = false;
        this.emitHud(true);
      } else {
        this.togglePause();
      }
      return;
    }

    if (this.screen !== GameScreen.PLAYING) return;

    if (e.code === 'KeyV' || e.code === 'Tab') {
      e.preventDefault();
      this.toggleCameraMode();
    } else if (e.code === 'KeyH') {
      this.toggleControlsDocked();
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (this.cameraMode === CameraControlMode.DIRECT) {
        this.triggerDirectAbility();
      }
    } else if (e.code === 'KeyF') {
      this.selectFireSupportTool(FireSupportType.AIR_STRIKE);
    } else if (e.code === 'KeyG') {
      this.selectFireSupportTool(FireSupportType.DESTROYER_SALVO);
    } else if (e.code === 'KeyB') {
      this.selectFireSupportTool(FireSupportType.NAPALM_RUN);
    } else if (e.code.startsWith('Digit')) {
      const digit = e.code.replace('Digit', '');
      const unit = this.units.find((u) => u.hotkey === digit && u.unlocked);
      if (unit) {
        this.selectUnit(unit.id, this.cameraMode === CameraControlMode.DIRECT);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  // ==================== HELPERS & SNAPSHOT ====================

  private findNearestZombie(origin: THREE.Vector3, maxRange: number): ZombieEntity | null {
    let best: ZombieEntity | null = null;
    let bestDist = maxRange;
    for (const z of this.zombies) {
      const d = Math.hypot(z.pos.x - origin.x, z.pos.z - origin.z);
      if (d <= bestDist) {
        bestDist = d;
        best = z;
      }
    }
    return best;
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private pushRadio(speaker: string, message: string, tone: RadioAlert['tone']): void {
    this.radioAlert = { id: this.nextId++, speaker, message, tone };
    this.radioAlertTimer = 5.5;
  }

  private clearDynamicEntities(): void {
    this.structures.forEach((s) => this.entityGroup.remove(s.group));
    this.zombies.forEach((z) => this.entityGroup.remove(z.group));
    this.projectiles.forEach((p) => this.fxGroup.remove(p.mesh));
    this.particles.forEach((p) => this.fxGroup.remove(p.mesh));
    this.crates.forEach((c) => this.entityGroup.remove(c.group));
    this.activeSupports.forEach((a) => {
      this.fxGroup.remove(a.ringMesh);
      if (a.jetGroup) this.fxGroup.remove(a.jetGroup);
    });
    this.structures = [];
    this.zombies = [];
    this.projectiles = [];
    this.particles = [];
    this.crates = [];
    this.activeSupports = [];
  }

  private emitHud(_force: boolean): void {
    const selStruct = this.selectedStructureId
      ? this.structures.find((s) => s.id === this.selectedStructureId) || null
      : null;

    const selectedStructure = selStruct
      ? {
          id: selStruct.id,
          type: selStruct.type,
          name: STRUCTURE_CATALOG[selStruct.type].name,
          level: selStruct.level,
          maxLevel: 3,
          hp: Math.ceil(selStruct.hp),
          maxHp: selStruct.maxHp,
          upgradeCost: Math.round(STRUCTURE_CATALOG[selStruct.type].upgradeCostBase * selStruct.level),
          repairCost:
            selStruct.hp >= selStruct.maxHp
              ? 0
              : Math.max(
                  10,
                  Math.round(
                    STRUCTURE_CATALOG[selStruct.type].costSupplies *
                      0.55 *
                      ((selStruct.maxHp - selStruct.hp) / selStruct.maxHp)
                  )
                ),
          sellRefund: Math.round(STRUCTURE_CATALOG[selStruct.type].costSupplies * 0.65 * selStruct.level),
          kills: selStruct.kills,
        }
      : null;

    const unitSummaries: UnitHudSummary[] = this.units.map((u) => ({
      id: u.id,
      callsign: u.callsign,
      role: u.role,
      hotkey: u.hotkey,
      hp: Math.ceil(u.hp),
      maxHp: u.maxHp,
      alive: u.alive,
      respawnTimer: Math.ceil(u.respawnTimer),
      unlocked: u.unlocked,
      isVehicle: u.isVehicle,
      abilityName: u.abilityName,
      abilityCooldown: Math.ceil(u.abilityCooldown),
      abilityMaxCooldown: u.abilityMaxCooldown,
      weaponLabel: u.weaponLabel,
    }));

    this.callbacks.onHudUpdate({
      screen: this.screen,
      theaterId: this.theaterId,
      day: this.day,
      totalNights: this.theater.totalNights,
      phase: this.phase,
      phaseTimer: Math.max(0, Math.ceil(this.phaseTimer)),
      phaseDuration: DAY_DURATION,
      hqHp: Math.ceil(this.hqHp),
      hqMaxHp: this.hqMaxHp,
      supplies: Math.floor(this.supplies),
      munitions: Math.floor(this.munitions),
      warBondsEarned: this.warBondsEarned,
      waveZombiesRemaining: this.zombies.length + this.waveQueue.length,
      waveZombiesTotal: this.waveTotal,
      kills: this.kills,
      cratesRemaining: this.crates.length,
      cameraMode: this.cameraMode,
      selectedUnitId: this.selectedUnitId,
      selectedBuildType: this.selectedBuildType,
      selectedFireSupport: this.selectedFireSupport,
      selectedStructure,
      fireSupportCooldowns: {
        [FireSupportType.AIR_STRIKE]: Math.ceil(this.fireSupportCooldowns[FireSupportType.AIR_STRIKE]),
        [FireSupportType.DESTROYER_SALVO]: Math.ceil(this.fireSupportCooldowns[FireSupportType.DESTROYER_SALVO]),
        [FireSupportType.NAPALM_RUN]: Math.ceil(this.fireSupportCooldowns[FireSupportType.NAPALM_RUN]),
      },
      units: unitSummaries,
      curriculum: getCurriculumForDay(this.day),
      radioAlert: this.radioAlert,
      muted: this.audio.isMuted(),
      controlsDocked: this.controlsDocked,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('dblclick', this.onDoubleClick);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);

    this.textures.dispose();
    this.bulletGeo.dispose();
    this.shellGeo.dispose();
    this.particleGeo.dispose();
    this.playerBulletMat.dispose();
    this.heavyShellMat.dispose();
    this.acidGlobMat.dispose();
    this.renderer.dispose();
  }
}
