import * as THREE from 'three';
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
import { PostFxPipeline } from './fx/postfx';
import { CloudLayer, SkyDome } from './fx/sky';
import { createToonOcean } from './fx/water';
import { ParticleFX } from './fx/particles';
import { FlashLightPool, PopupTextPool } from './fx/feedback';
import {
  createFoliage,
  createForests,
  createGlowTexture,
  createProps,
  createPadTexture,
  createRoadTexture,
  createTerrain,
  SHORE_Z,
  terrainHeight,
  windUniforms,
} from './fx/world';
import { getGrime, toonMat } from './toon';
import {
  CAM_MAX_X,
  CAM_MAX_Z,
  CAM_MIN_X,
  CAM_MIN_Z,
  CELL_SIZE,
  COAST_ROAD_Z,
  GRID_SIZE,
  LAND_MAX_X,
  LAND_MAX_Z,
  LAND_MIN_X,
  LAND_MIN_Z,
  PAD_HALF,
  ROAD_HALF_WIDTH,
  SEA_MAX_Z,
  SEA_MIN_Z,
  SIDE_ROAD_HALF_WIDTH,
  SPAWN_NORTH_Z,
  SPAWN_SIDE_X,
} from './worldConfig';
import {
  BannerEvent,
  BossHud,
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
const _q1 = new THREE.Quaternion();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _duskColor = new THREE.Color(1.0, 0.55, 0.3);
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const DAY_DURATION = 60;
const RANK_XP = [0, 6, 16, 34, 60]; // kills needed for rank 2..5
const COMBO_WINDOW = 2.6;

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
  baseDamage: number;
  xp: number;
  rank: number;
  dashTimer: number;
  dashCooldown: number;
  dashDir: THREE.Vector3;
  recoil: number;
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
  hpBarGroup: THREE.Group;
  baseScale: number;
  squash: number;
  knockback: THREE.Vector3;
  emergeTimer: number;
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
  ownerUnit?: UnitEntity;
  trailHex?: number;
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
  private camDistance = 34;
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
  private playerBulletMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 1.1) });
  private heavyShellMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.3, 0.35) });
  private acidGlobMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 2.6, 0.3) });

  // Polish layer: post FX, sky, water, particles, feedback
  private postfx: PostFxPipeline | null = null;
  private sky!: SkyDome;
  private clouds!: CloudLayer;
  private oceanMat: THREE.ShaderMaterial | null = null;
  private fx!: ParticleFX;
  private flashes!: FlashLightPool;
  private popups!: PopupTextPool;
  private hqLight!: THREE.PointLight;
  private lampGlows: THREE.Mesh[] = [];
  private lampBulbs: THREE.MeshStandardMaterial[] = [];
  private sunDir = new THREE.Vector3(0.55, 0.62, 0.35).normalize();
  private damagePulse = 0;
  private screenFlash = 0;
  private ambientTimer = 0;
  private camDistanceTarget = 34;
  private elapsed = 0;

  // Game-feel systems
  private combo = 0;
  private comboTimer = 0;
  private bestCombo = 0;
  private banner: BannerEvent | null = null;
  private bannerTimer = 0;
  private bossRef: ZombieEntity | null = null;
  private projectileOwnerUnit: UnitEntity | null = null;
  private corpses: { group: THREE.Group; life: number; sink: number }[] = [];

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
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theater.fogDay);
    this.scene.fog = new THREE.FogExp2(this.theater.fogDay, 0.0022);


    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 1800);
    this.camera.position.set(0, 24, 28);
    this.camera.lookAt(0, 0, 0);

    this.textures = createPixelTextureLibrary(
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Bright, saturated storybook lighting: sky/ground bounce + warm key sun + cool rim
    this.hemiLight = new THREE.HemisphereLight(0xbcd6f0, 0x5d5a45, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d8, 3.4);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(120);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowRes = Math.min(4096, this.renderer.capabilities.maxTextureSize);
    this.sunLight.shadow.mapSize.width = shadowRes;
    this.sunLight.shadow.mapSize.height = shadowRes;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 60;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.radius = 3;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x9fc4e8, 0.35);
    this.rimLight.position.set(-25, 18, -28);
    this.scene.add(this.rimLight);

    // Warm HQ floodlight that pools around the base at night
    this.hqLight = new THREE.PointLight(0xffd6a0, 0, 45, 1.3);
    this.hqLight.position.set(0, 6, 3);
    this.scene.add(this.hqLight);

    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh);
    this.clouds = new CloudLayer();
    this.scene.add(this.clouds.group);

    this.fx = new ParticleFX();
    this.flashes = new FlashLightPool(6);
    this.popups = new PopupTextPool(56);

    this.scene.add(
      this.terrainGroup,
      this.gridOverlayGroup,
      this.entityGroup,
      this.fxGroup,
      this.fx.group,
      this.flashes.group,
      this.popups.group
    );

    if (!this.isSoftwareGl) {
      this.postfx = new PostFxPipeline(this.renderer, this.scene, this.camera, width, height);
    }
    this.fx.setViewport(height * this.renderer.getPixelRatio(), this.camera.fov);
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

    // 1. Large terrain: combat plain, hills, distant mountains, beach
    const grime = getGrime();
    this.terrainGroup.add(createTerrain(this.theater.groundTint, this.theater.sandTint, grime.normal));
    this.terrainGroup.add(createFoliage(this.theater.groundTint));
    const isPalm = theaterId === TheaterId.FLORIDA_BEACH || theaterId === TheaterId.LA_COAST;
    this.terrainGroup.add(createForests(isPalm));
    this.terrainGroup.add(createProps((p) => toonMat(p)));

    // 2. Ocean
    const ocean = createToonOcean(SHORE_Z);
    this.oceanMesh = ocean.mesh;
    this.oceanMat = ocean.material;
    this.oceanMesh.position.set(0, -0.15, SHORE_Z + 340);
    const waterCol = new THREE.Color(this.theater.waterTint);
    ocean.material.uniforms.uDeep.value.copy(waterCol).offsetHSL(0.0, -0.1, -0.2);
    ocean.material.uniforms.uShallow.value.copy(waterCol).offsetHSL(-0.03, -0.05, 0.08);
    this.terrainGroup.add(this.oceanMesh);

    // 3. Sky palette per theatre
    this.sky.setPalette(this.theater.skyDay, this.theater.fogDay, this.theater.skyNight, this.theater.fogNight);

    // 4. Concrete parade deck aligned to the 4m build grid, with a kerb
    const padSize = GRID_SIZE * CELL_SIZE;
    const padTex = createPadTexture(this.renderer.capabilities.getMaxAnisotropy());
    const padW = padSize + 1.2;
    padTex.repeat.set(padW / CELL_SIZE, padW / CELL_SIZE);
    padTex.offset.set(-(0.6 + CELL_SIZE / 2) / CELL_SIZE, -(0.6 + CELL_SIZE / 2) / CELL_SIZE);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(padW + 1.2, 0.5, padW + 1.2), toonMat({ color: 0x86837c }));
    curb.position.set(0, -0.2, 0);
    curb.receiveShadow = true;
    this.terrainGroup.add(curb);
    const padMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(padW, padW),
      new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.9, normalMap: grime.normal, normalScale: new THREE.Vector2(0.4, 0.4) })
    );
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.set(0, 0.055, 0);
    padMesh.receiveShadow = true;
    this.terrainGroup.add(padMesh);

    // 5. Road network: north highway, E/W roads, base->coast link, coastal road
    const roadTex = createRoadTexture(this.renderer.capabilities.getMaxAnisotropy());
    const road = (w: number, len: number, x: number, z: number, horizontal: boolean): void => {
      const t = roadTex.clone();
      t.repeat.set(1, len / (w * 1.8));
      t.needsUpdate = true;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, len),
        new THREE.MeshStandardMaterial({ map: t, roughness: 0.88 })
      );
      m.rotation.x = -Math.PI / 2;
      if (horizontal) m.rotation.z = Math.PI / 2;
      m.position.set(x, 0.03, z);
      m.receiveShadow = true;
      this.terrainGroup.add(m);
    };
    road(ROAD_HALF_WIDTH * 2, 560, 0, -PAD_HALF - 280, false);
    road(SIDE_ROAD_HALF_WIDTH * 2, 560, -PAD_HALF - 280, 0, true);
    road(SIDE_ROAD_HALF_WIDTH * 2, 560, PAD_HALF + 280, 0, true);
    road(SIDE_ROAD_HALF_WIDTH * 2, COAST_ROAD_Z - PAD_HALF, 0, (COAST_ROAD_Z + PAD_HALF) / 2, false);
    road(SIDE_ROAD_HALF_WIDTH * 2, 700, 0, COAST_ROAD_Z, true);

    // Floodlight masts at the deck corners (emissive lamps + light pools at night)
    this.lampGlows = [];
    this.lampBulbs = [];
    const poleMat = toonMat({ color: 0x5a5e63, roughness: 0.5, metalness: 0.6 });
    const glowTex = createGlowTexture();
    const lc = PAD_HALF + 1.6;
    [[-lc, -lc], [lc, -lc], [-lc, lc], [lc, lc]].forEach(([lx, lz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 8, 8), poleMat);
      pole.position.set(lx, 4, lz);
      pole.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.6), poleMat);
      head.position.set(lx, 8.1, lz);
      head.lookAt(0, 8.1, 0);
      const bulbMat = toonMat({ color: 0xfff2c4, emissive: 0xffe2b0, emissiveIntensity: 0.1, clean: true });
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.4), bulbMat);
      bulb.position.set(lx, 7.9, lz);
      bulb.lookAt(0, 7.9, 0);
      this.lampBulbs.push(bulbMat);
      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(22, 22),
        new THREE.MeshBasicMaterial({
          map: glowTex,
          color: 0xffd8a0,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lx * 0.75, 0.09, lz * 0.75);
      pool.renderOrder = 3;
      this.lampGlows.push(pool);
      this.terrainGroup.add(pole, head, bulb, pool);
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
        pos: [-6, 0, -8],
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
        pos: [6, 0, -8],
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
        pos: [-9, 0, 7],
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
        pos: [9, 0, 7],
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
        pos: [0, 0, -26],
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
        pos: [-20, 0, 82],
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
        pos: [22, 9, 20],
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
        color: new THREE.Color(0.6, 1.6, 2.4),
        transparent: true,
        opacity: 0.9,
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
        baseDamage: Math.round(d.damage * rigMult),
        xp: 0,
        rank: 1,
        dashTimer: 0,
        dashCooldown: 0,
        dashDir: new THREE.Vector3(),
        recoil: 0,
      });
    });

    this.selectedUnitId = 'u_rifle';
  }

  // ==================== PUBLIC API FOR REACT SHELL ====================

  // ==================== MINIMAP ====================

  private minimap: HTMLCanvasElement | null = null;
  private minimapTimer = 0;
  private static readonly MAP_MIN_X = -165;
  private static readonly MAP_MAX_X = 165;
  private static readonly MAP_MIN_Z = -175;
  private static readonly MAP_MAX_Z = 120;

  public attachMinimap(canvas: HTMLCanvasElement | null): void {
    this.minimap = canvas;
  }

  /** Jump the command camera to a world point (minimap clicks). */
  public focusCameraAt(nx: number, ny: number): void {
    const E = ApocalypseEngine;
    this.camFocus.x = THREE.MathUtils.clamp(E.MAP_MIN_X + nx * (E.MAP_MAX_X - E.MAP_MIN_X), CAM_MIN_X, CAM_MAX_X);
    this.camFocus.z = THREE.MathUtils.clamp(E.MAP_MIN_Z + ny * (E.MAP_MAX_Z - E.MAP_MIN_Z), CAM_MIN_Z, CAM_MAX_Z);
    if (this.cameraMode === CameraControlMode.DIRECT) this.toggleCameraMode();
  }

  private drawMinimap(): void {
    const cv = this.minimap;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cv.width;
    const H = cv.height;
    const E = ApocalypseEngine;
    const mx = (x: number): number => ((x - E.MAP_MIN_X) / (E.MAP_MAX_X - E.MAP_MIN_X)) * W;
    const mz = (z: number): number => ((z - E.MAP_MIN_Z) / (E.MAP_MAX_Z - E.MAP_MIN_Z)) * H;

    // Terrain
    ctx.fillStyle = '#26301f';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#7d7257';
    ctx.fillRect(0, mz(52), W, mz(SHORE_Z) - mz(52));
    ctx.fillStyle = '#163449';
    ctx.fillRect(0, mz(SHORE_Z), W, H - mz(SHORE_Z));
    // Roads
    ctx.fillStyle = '#4a4c50';
    ctx.fillRect(mx(-ROAD_HALF_WIDTH), 0, mx(ROAD_HALF_WIDTH) - mx(-ROAD_HALF_WIDTH), mz(0));
    ctx.fillRect(0, mz(-SIDE_ROAD_HALF_WIDTH), W, Math.max(2, mz(SIDE_ROAD_HALF_WIDTH) - mz(-SIDE_ROAD_HALF_WIDTH)));
    ctx.fillRect(0, mz(COAST_ROAD_Z - SIDE_ROAD_HALF_WIDTH), W, Math.max(2, mz(SIDE_ROAD_HALF_WIDTH) - mz(-SIDE_ROAD_HALF_WIDTH)));
    ctx.fillRect(mx(-SIDE_ROAD_HALF_WIDTH), mz(0), Math.max(2, mx(SIDE_ROAD_HALF_WIDTH) - mx(-SIDE_ROAD_HALF_WIDTH)), mz(COAST_ROAD_Z) - mz(0));
    // Base deck
    ctx.fillStyle = '#8f8b80';
    ctx.fillRect(mx(-PAD_HALF), mz(-PAD_HALF), mx(PAD_HALF) - mx(-PAD_HALF), mz(PAD_HALF) - mz(-PAD_HALF));
    // Structures
    ctx.fillStyle = '#d8cfb4';
    for (const st of this.structures) ctx.fillRect(mx(st.group.position.x) - 2, mz(st.group.position.z) - 2, 4, 4);
    // HQ
    ctx.fillStyle = '#e8e2cc';
    ctx.fillRect(mx(0) - 3, mz(0) - 3, 6, 6);
    // Crates
    ctx.fillStyle = '#f2c14e';
    for (const c of this.crates) {
      ctx.beginPath();
      ctx.arc(mx(c.pos.x), mz(c.pos.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hostiles
    ctx.fillStyle = '#ff4d3d';
    for (const z of this.zombies) {
      const r = z.type === ZombieType.PACK_ALPHA ? 4 : z.type === ZombieType.BREACHER ? 2.5 : 1.7;
      ctx.fillRect(mx(z.pos.x) - r / 2, mz(z.pos.z) - r / 2, r, r);
    }
    // Squad
    for (const u of this.units) {
      if (!u.unlocked || !u.alive) continue;
      ctx.fillStyle = u.id === this.selectedUnitId ? '#ffffff' : '#5fb4ff';
      ctx.beginPath();
      ctx.arc(mx(u.pos.x), mz(u.pos.z), u.id === this.selectedUnitId ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Camera view marker
    const f = this.cameraMode === CameraControlMode.DIRECT
      ? this.units.find((u) => u.id === this.selectedUnitId)?.pos ?? this.camFocus
      : this.camFocus;
    const half = this.camDistance * 0.7;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx(f.x - half), mz(f.z - half * 0.7), mx(f.x + half) - mx(f.x - half), mz(f.z + half * 0.7) - mz(f.z - half * 0.7));
  }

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
    this.camDistance = 34;
    this.camDistanceTarget = 34;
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
      this.fx.healPulse(u.pos.x, u.pos.z, 14);
      this.fx.healPulse(0, 0, 6);
      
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

  public triggerDash(): void {
    const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive);
    if (!u || u.dashCooldown > 0 || u.role === UnitRole.GUNSHIP) return;
    if (u.dashDir.lengthSq() < 0.01) u.dashDir.set(Math.sin(u.yaw), 0, Math.cos(u.yaw));
    u.dashDir.normalize();
    u.dashTimer = 0.24;
    u.dashCooldown = u.isVehicle ? 2.2 : 1.1;
    this.fx.smokePuff(u.pos.x, 0.3, u.pos.z, 0x9a8f7a, 1.2, 0.6);
    this.audio.playUiClick();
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
    this.showBanner(
      `Night ${this.day} of ${this.theater.totalNights}`,
      this.day === this.theater.totalNights ? 'FINAL STAND' : 'HOLD THE LINE',
      `${queue.length} hostiles inbound · highway, treelines & surf`,
      'night',
      3
    );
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
      this.banner = null;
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
    this.showBanner(
      'Dawn Breaks',
      this.day === 3 ? 'ARMOR ARRIVED' : `DAY ${this.day}`,
      this.day === 3 ? 'IFV, patrol boat & gunship ready · keys 5 6 7' : `Night survived! +${baseSup} Supplies · +${baseMun} Munitions`,
      this.day === 3 ? 'unlock' : 'dawn',
      3.2
    );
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
      [-42, -38],
      [46, -34],
      [-8, -78],
      [-68, 22],
      [70, 26],
      [-30, 48],
      [34, 46],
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
      color: new THREE.Color(2.4, 0.3, 0.25),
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
      this.updatePresentation(dt, now * 0.001);
      if (this.postfx) {
        this.postfx.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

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
    // Animate fleet bobbing in all screens
    if (this.fleetGroup) {
      this.fleetGroup.position.y = Math.sin(elapsed * 1.1) * 0.22;
      this.fleetGroup.rotation.z = Math.sin(elapsed * 0.7) * 0.008;
    }
    if (this.hqModel?.handles.radar) {
      this.hqModel.handles.radar.rotation.y += dt * 1.4;
    }

    // Title screen atmospheric pan
    if (this.screen === GameScreen.TITLE) {
      this.titleOrbitAngle += dt * 0.035;
      const r = 70;
      this.camera.position.set(
        Math.sin(this.titleOrbitAngle) * r + 10,
        24 + Math.sin(elapsed * 0.3) * 1.5,
        Math.cos(this.titleOrbitAngle) * r + 10
      );
      this.camera.lookAt(12, 2, 6);
      this.updateDayNightLighting(0.08, dt);
      this.animateIdleSquad(dt, elapsed);
      this.fx.update(dt);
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

    // Combo window + banner lifetime
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
      }
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner = null;
    }
    if (this.damagePulse > 0) this.damagePulse = Math.max(0, this.damagePulse - dt * 1.6);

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
    this.updateCorpses(dt);
    this.fx.update(dt);
    this.updateCamera(dt);

    // Decay waypoint visual pulse
    if (this.waypointPulse > 0) {
      this.waypointPulse -= dt;
      const s = 1 + (1 - Math.max(0, this.waypointPulse)) * 0.7;
      this.waypointMesh.scale.setScalar(s);
      if (this.waypointPulse <= 0) this.waypointMesh.visible = false;
    }

    this.minimapTimer -= dt;
    if (this.minimapTimer <= 0) {
      this.minimapTimer = 0.1;
      this.drawMinimap();
    }

    // Throttled HUD snapshot push (~10Hz) so React stays buttery smooth
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private updateDayNightLighting(targetNight: number, dt: number): void {
    this.nightMix = THREE.MathUtils.damp(this.nightMix, targetNight, 1.4, dt);
    const n = this.nightMix;

    // Horizon/fog colour follows the sky palette
    _colorA.setHex(this.theater.fogDay);
    _colorB.setHex(this.theater.fogNight);
    _colorA.lerp(_colorB, n);
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(_colorA);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_colorA);
      this.scene.fog.density = THREE.MathUtils.lerp(0.0019, 0.0042, n);
    }

    // Sun arcs down to a golden dusk, then becomes cool moonlight from the other side
    const dusk = Math.sin(Math.PI * n);
    this.sunDir.set(
      THREE.MathUtils.lerp(0.55, -0.45, n),
      THREE.MathUtils.lerp(0.62, 0.7, n) - dusk * 0.4,
      THREE.MathUtils.lerp(0.35, -0.3, n)
    ).normalize();
    _colorA.setHex(0xfff0d2);
    _colorB.setHex(0x7d9be0);
    _colorA.lerp(_colorB, n);
    _colorA.lerp(_duskColor, dusk * 0.45);
    this.sunLight.color.copy(_colorA);
    this.sunLight.intensity = THREE.MathUtils.lerp(3.4, 0.45, n);

    _colorA.setHex(0xbcd6f0).lerp(_colorB.setHex(0x1e2a4a), n);
    this.hemiLight.color.copy(_colorA);
    _colorA.setHex(0x5d5a45).lerp(_colorB.setHex(0x0e1118), n);
    this.hemiLight.groundColor.copy(_colorA);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.9, 0.38, n);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.35, 0.7, n);

    // Base lights wake up at dusk
    this.hqLight.intensity = THREE.MathUtils.smoothstep(n, 0.3, 0.9) * 60;
    const lampOn = THREE.MathUtils.smoothstep(n, 0.25, 0.8);
    this.lampGlows.forEach((g) => ((g.material as THREE.MeshBasicMaterial).opacity = lampOn * 0.4));
    this.lampBulbs.forEach((m) => (m.emissiveIntensity = 0.1 + lampOn * 6));
  }

  /** Per-frame visual systems that run on every screen (sky, water, post FX). */
  private updatePresentation(dt: number, elapsed: number): void {
    this.elapsed = elapsed;
    const n = this.nightMix;
    windUniforms.uWindTime.value = elapsed;

    // Keep the shadow frustum centred on what the camera is looking at
    const focus = this.cameraMode === CameraControlMode.DIRECT
      ? this.units.find((u) => u.id === this.selectedUnitId)?.pos ?? this.camFocus
      : this.camFocus;
    this.sunLight.target.position.set(focus.x, 0, focus.z);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(120).add(this.sunLight.target.position);

    this.sky.update(this.camera, n, elapsed, this.sunDir);
    this.clouds.update(dt, n, this.sunDir, this.camera.position);
    if (this.oceanMat) {
      const u = this.oceanMat.uniforms;
      u.uTime.value = elapsed;
      u.uNight.value = n;
      u.uSunDir.value.copy(this.sunDir);
      u.uSunColor.value.copy(this.sunLight.color);
      u.uAmbient.value.setScalar(THREE.MathUtils.lerp(1.0, 0.25, n));
      if (this.scene.background instanceof THREE.Color) u.uSkyColor.value.copy(this.scene.background);
    }
    this.flashes.update(dt, n);
    this.popups.update(dt);
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 3.5);

    // Ambient life: pollen by day, fireflies by night
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = 0.08;
      const fx = this.camFocus.x + (Math.random() - 0.5) * 60;
      const fz = this.camFocus.z + (Math.random() - 0.5) * 50;
      if (Math.abs(fx) > 15 || Math.abs(fz) > 15) {
        if (n > 0.5) {
          this.fx.ambientMote(fx, 0.4 + Math.random() * 1.5, Math.min(fz, 14), 0xd9ff6b, 0.22, 2.5 + Math.random() * 2);
        }
      }
    }

    if (this.postfx) {
      this.postfx.update({
        night: n,
        damage: this.damagePulse,
        flash: this.screenFlash,
        time: elapsed,
        tilt: 0,
      });
    }
  }

  /** Idle breathing for the squad on the title screen. */
  private animateIdleSquad(dt: number, elapsed: number): void {
    for (const u of this.units) {
      if (!u.unlocked || !u.handles.body) continue;
      u.handles.body.position.y = Math.sin(elapsed * 1.6 + u.pos.x) * 0.006;
    }
    if (this.hqModel?.handles.radar) this.hqModel.handles.radar.rotation.y += dt * 1.4;
  }

  private showBanner(kicker: string, title: string, subtitle: string, tone: BannerEvent['tone'], duration = 2.8): void {
    this.banner = { id: this.nextId++, kicker, title, subtitle, tone };
    this.bannerTimer = duration;
    this.emitHud(true);
  }

  /** Leave the body where it fell: tip it over, keep it a while, then sink it into the ground. */
  private spawnCorpse(z: ZombieEntity): void {
    const g = z.group;
    z.hpBarGroup.visible = false;
    g.rotation.x = -Math.PI / 2 + 0.15;
    g.rotation.z = (Math.random() - 0.5) * 0.6;
    g.position.y = 0.18 * z.baseScale;
    if (z.handles.leftArm) z.handles.leftArm.rotation.x = -0.4;
    if (z.handles.rightArm) z.handles.rightArm.rotation.x = 0.3;
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        const m = o.material as THREE.MeshStandardMaterial;
        if (m.emissive) m.emissiveIntensity = 0;
      }
    });
    this.entityGroup.add(g);
    this.corpses.push({ group: g, life: 18, sink: 0 });
    if (this.corpses.length > 60) {
      const old = this.corpses.shift()!;
      this.entityGroup.remove(old.group);
    }
  }

  private updateCorpses(dt: number): void {
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.life -= dt;
      if (c.life < 3) c.group.position.y -= dt * 0.25;
      if (c.life <= 0) {
        this.entityGroup.remove(c.group);
        this.corpses.splice(i, 1);
      }
    }
  }

  private registerKill(z: ZombieEntity, unit?: UnitEntity): void {
    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    // Combo bonus supplies every 5 chained kills
    if (this.combo % 5 === 0) {
      const bonus = Math.min(40, this.combo);
      this.supplies += bonus;
      this.pushRadio('Ops Command', `${this.combo}-kill streak! +${bonus} Supplies bonus.`, 'success');
      this.audio.playPickup();
    }
    if (unit) this.awardXp(unit, z.type === ZombieType.PACK_ALPHA ? 10 : z.type === ZombieType.BREACHER ? 3 : 1);
  }

  private awardXp(u: UnitEntity, amount: number): void {
    if (u.rank >= RANK_XP.length) return;
    u.xp += amount;
    const need = RANK_XP[u.rank];
    if (u.xp >= need) {
      u.rank += 1;
      u.damage = Math.round(u.baseDamage * (1 + (u.rank - 1) * 0.14));
      u.maxHp = Math.round(u.maxHp * 1.08);
      u.hp = u.maxHp;
      this.fx.ring(u.pos.x, u.pos.z, 0xe8c66a, 2.5, 0.6);
      this.audio.playPickup();
      this.pushRadio(u.callsign, `Promoted to Rank ${u.rank}! Damage +${(u.rank - 1) * 14}%.`, 'success');
    }
  }

  private spawnZombie(type: ZombieType): void {
    // Multi-vector spawns: North Highway (45%), West/East Treelines (30%), South Beach Surf (25%)
    const roll = Math.random();
    let sx = 0;
    let sz = SPAWN_NORTH_Z;
    if (roll < 0.45) {
      sx = (Math.random() - 0.5) * 40;
      sz = SPAWN_NORTH_Z - Math.random() * 15;
    } else if (roll < 0.6) {
      sx = -SPAWN_SIDE_X - Math.random() * 12;
      sz = (Math.random() - 0.5) * 60;
    } else if (roll < 0.75) {
      sx = SPAWN_SIDE_X + Math.random() * 12;
      sz = (Math.random() - 0.5) * 60;
    } else {
      // Amphibious surf assault from the southern beach
      sx = (Math.random() - 0.5) * 80;
      sz = SHORE_Z + 4 + Math.random() * 5;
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

    speed *= 1.5;
    const built = buildZombieModel(type, this.textures);
    const fromSurf = sz > SHORE_Z - 2;
    built.group.position.set(sx, fromSurf ? -0.6 : -1.6, sz);

    // Rounded pill health bar (hidden until first hit)
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, 2.35, 0);
    hpBarGroup.visible = false;
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.2),
      new THREE.MeshBasicMaterial({ color: 0x1b1020, depthWrite: false, transparent: true, opacity: 0.85 })
    );
    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.11),
      new THREE.MeshBasicMaterial({
        color: type === ZombieType.PACK_ALPHA ? new THREE.Color(2.2, 0.2, 0.6) : new THREE.Color(1.6, 0.25, 0.2),
        depthWrite: false,
        transparent: true,
      })
    );
    barFill.geometry.translate(0.54, 0, 0);
    barFill.position.set(-0.54, 0, 0.01);
    hpBarGroup.add(barBg, barFill);
    hpBarGroup.renderOrder = 15;
    built.group.add(hpBarGroup);

    this.entityGroup.add(built.group);
    const scaledHp = Math.round(hp * diff);
    const z: ZombieEntity = {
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
      yaw: Math.atan2(-sx, -sz),
      stridePhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      slowTimer: 0,
      litTimer: 0,
      group: built.group,
      handles: built.handles,
      hpBarFill: barFill,
      hpBarGroup,
      baseScale: built.group.scale.x,
      squash: 0,
      knockback: new THREE.Vector3(),
      emergeTimer: fromSurf ? 0.6 : 0.9,
    };
    this.zombies.push(z);

    // Dirt eruption / splash as it emerges
    if (fromSurf) {
      this.fx.waterSplash(sx, sz);
    } else {
      this.fx.debrisBurst(sx, 0.2, sz, 0x6b4f35, 6, 4, 0.2);
      this.fx.smokePuff(sx, 0.4, sz, 0x9a8466, 1.4, 1);
    }

    if (type === ZombieType.PACK_ALPHA) {
      this.bossRef = z;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.8);
      this.audio.playPhaseKlaxon(true);
      this.showBanner('Boss Incoming', 'PACK ALPHA', 'Focus fire! Call in the carrier.', 'boss', 3.2);
    }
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
      if (u.dashCooldown > 0) u.dashCooldown = Math.max(0, u.dashCooldown - dt);
      if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 8);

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

        if (u.dashTimer > 0) {
          // Dodge roll / boost: fast burst along the dash direction
          u.dashTimer -= dt;
          moving = true;
          u.pos.addScaledVector(u.dashDir, u.moveSpeed * 3.4 * dt);
          if (Math.random() < 0.5) this.fx.smokePuff(u.pos.x, 0.2, u.pos.z, 0x9a8f7a, 0.6, 0.4);
        } else if (ix !== 0 || iz !== 0) {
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
          u.dashDir.set(wx, 0, wz);
          u.waypoint = null;
        }

        // Clamp bounds per unit domain
        if (u.role === UnitRole.PATROL_BOAT) {
          u.pos.x = THREE.MathUtils.clamp(u.pos.x, LAND_MIN_X, LAND_MAX_X);
          u.pos.z = THREE.MathUtils.clamp(u.pos.z, SEA_MIN_Z, SEA_MAX_Z);
        } else if (u.role === UnitRole.GUNSHIP) {
          u.pos.x = THREE.MathUtils.clamp(u.pos.x, LAND_MIN_X, LAND_MAX_X);
          u.pos.z = THREE.MathUtils.clamp(u.pos.z, LAND_MIN_Z, SEA_MAX_Z);
        } else {
          u.pos.x = THREE.MathUtils.clamp(u.pos.x, LAND_MIN_X, LAND_MAX_X);
          u.pos.z = THREE.MathUtils.clamp(u.pos.z, LAND_MIN_Z, LAND_MAX_Z);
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
        const body = u.handles.body;
        if (u.dashTimer > 0 && body) {
          // Combat sprint burst: low forward lean
          body.rotation.x = 0.35;
          body.position.y = -0.08;
          u.handles.leftLeg.rotation.x = Math.sin(u.stridePhase += dt * 22) * 0.9;
          u.handles.rightLeg.rotation.x = -Math.sin(u.stridePhase) * 0.9;
        } else if (moving) {
          u.stridePhase += dt * 11;
          u.handles.leftLeg.rotation.x = Math.sin(u.stridePhase) * 0.6;
          u.handles.rightLeg.rotation.x = -Math.sin(u.stridePhase) * 0.6;
          if (body) {
            const step = Math.abs(Math.sin(u.stridePhase));
            body.position.y = step * 0.04;
            body.scale.set(1, 1, 1);
            body.rotation.x = 0.1;
            body.rotation.z = Math.sin(u.stridePhase) * 0.025;
          }
        } else {
          u.handles.leftLeg.rotation.x *= 0.85;
          u.handles.rightLeg.rotation.x *= 0.85;
          if (body) {
            const breathe = Math.sin(elapsed * 1.6 + u.homePos.x);
            body.position.y = breathe * 0.006;
            body.scale.set(1, 1 + breathe * 0.006, 1);
            body.rotation.x *= 0.8;
            body.rotation.z *= 0.8;
          }
        }
        if (body && u.recoil > 0) body.position.z = -u.recoil * 0.04;
        else if (body) body.position.z = 0;
      } else if (u.isVehicle && u.handles.turret) {
        const t = u.handles.turret;
        if (t.userData.baseZ === undefined) t.userData.baseZ = t.position.z;
        t.position.z = t.userData.baseZ - u.recoil * 0.25;
      }

      // Selection ring
      u.selectionRing.visible = this.selectedUnitId === u.id;
      u.selectionRing.position.set(u.pos.x, 0.12, u.pos.z);
    }
  }

  private fireUnitWeapon(u: UnitEntity, targetPos: THREE.Vector3, isManual: boolean): void {
    u.fireCooldown = 1 / u.fireRate;
    u.recoil = 1;
    this.projectileOwnerUnit = u;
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

    this.projectileOwnerUnit = null;
    const heavy = u.role === UnitRole.IFV_TANK || u.role === UnitRole.BREACHER;
    this.fx.muzzleFlash(mx, my, mz, 0xffe08a, heavy ? 1.6 : 1);
    if (heavy || Math.random() < 0.35) {
      this.flashes.flash(mx, my + 0.3, mz, 0xffb85c, heavy ? 30 : 14, heavy ? 12 : 8, 0.08);
    }
    if (isManual && heavy) this.shakeIntensity = Math.max(this.shakeIntensity, 0.12);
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
              this.fx.muzzleFlash(mx, my, mz, 0xffe08a, 1.1);
              if (Math.random() < 0.4) this.flashes.flash(mx, my + 0.4, mz, 0xffb85c, 16, 9, 0.07);
            } else {
              this.audio.playGunshot('mortar');
              this.fireProjectile(mx, my, mz, target.pos.x, 0.3, target.pos.z, 19, dmg, 4.6, false, 16, s);
              this.fx.muzzleFlash(mx, my, mz, 0xffc27a, 1.6);
              for (let k = 0; k < 4; k++) this.fx.smokePuff(mx, my, mz, 0xd4d4d8, 1.1, 2.5);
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

      // Health bar billboards toward camera (counter the group's yaw)
      if (z.hpBarGroup.visible) {
        z.group.getWorldQuaternion(_q1).invert();
        z.hpBarGroup.quaternion.copy(_q1).multiply(this.camera.quaternion);
        const ratio = Math.max(0.01, z.hp / z.maxHp);
        z.hpBarFill.scale.x = THREE.MathUtils.damp(z.hpBarFill.scale.x, ratio, 14, dt);
      }

      // Rising out of the ground / wading out of the surf
      if (z.emergeTimer > 0) {
        z.emergeTimer -= dt;
        const t = 1 - Math.max(0, z.emergeTimer) / 0.9;
        z.group.position.set(z.pos.x, THREE.MathUtils.lerp(z.group.position.y, 0, 1 - Math.exp(-8 * dt)), z.pos.z);
        z.group.rotation.y = z.yaw;
        if (z.handles.leftArm) z.handles.leftArm.rotation.x = -1.2 * (1 - t);
        if (z.handles.rightArm) z.handles.rightArm.rotation.x = -1.4 * (1 - t);
        continue;
      }

      // Knockback impulse decays quickly
      if (z.knockback.lengthSq() > 0.0001) {
        z.pos.addScaledVector(z.knockback, dt * 6);
        z.knockback.multiplyScalar(Math.exp(-10 * dt));
      }
      // Hit squash spring
      if (z.squash > 0) z.squash = Math.max(0, z.squash - dt * 6);
      if (z.handles.body) {
        const sq = Math.sin(z.squash * Math.PI) * 0.05;
        z.handles.body.scale.set(1 + sq, 1 - sq, 1 + sq);
      }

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
        // Lurching gait: hop, side-to-side wobble, flailing reaching arms
        z.group.position.y = Math.abs(Math.sin(z.stridePhase)) * 0.04;
        if (z.handles.body) z.handles.body.rotation.z = Math.sin(z.stridePhase) * 0.07;
        if (z.handles.leftArm && z.handles.rightArm) {
          z.handles.leftArm.rotation.x = -0.15 + Math.sin(z.stridePhase * 0.5 + 1) * 0.25;
          z.handles.rightArm.rotation.x = -0.25 + Math.sin(z.stridePhase * 0.5) * 0.25;
        }
        if (z.handles.head) z.handles.head.rotation.x = Math.sin(z.stridePhase * 0.5) * 0.12;
      }
      if (z.handles.sac) z.handles.sac.scale.setScalar(1 + Math.sin(elapsed * 6 + z.stridePhase) * 0.08);

      // Pack Alpha boss aura pulses lightly
      if (z.type === ZombieType.PACK_ALPHA) {
        z.group.scale.setScalar(z.baseScale + Math.sin(elapsed * 4) * 0.04);
        if (Math.random() < 0.3) this.fx.trail(z.pos.x + (Math.random() - 0.5) * 2, 0.3, z.pos.z + (Math.random() - 0.5) * 2, 0xff2a6d, 0.5);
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
    if (kind === 'unit' && unit && unit.dashTimer > 0) {
      
      return;
    }
    this.fx.dustHit(tx, 1.0, tz);
    if (kind === 'hq') {
      this.hqHp = Math.max(0, this.hqHp - dmg);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
      this.damagePulse = Math.min(1, this.damagePulse + 0.35);
      if (this.hqHp <= 0) {
        this.triggerGameOver();
      }
    } else if (kind === 'structure' && structure) {
      structure.hp -= dmg;
      if (structure.hp <= 0) {
        this.audio.playExplosion('small');
        this.fx.explosion(structure.group.position.x, structure.group.position.z, 3.5);
        this.fx.debrisBurst(structure.group.position.x, 1, structure.group.position.z, 0xc9b38a, 10, 7, 0.32);
        this.entityGroup.remove(structure.group);
        const idx = this.structures.indexOf(structure);
        if (idx !== -1) this.structures.splice(idx, 1);
        if (this.selectedStructureId === structure.id) this.selectedStructureId = null;
      }
    } else if (kind === 'unit' && unit && unit.alive) {
      unit.hp -= dmg;
      if (this.cameraMode === CameraControlMode.DIRECT && this.selectedUnitId === unit.id) {
        this.damagePulse = Math.min(1, this.damagePulse + 0.3);
      }
      if (unit.hp <= 0) {
        this.fx.bloodHit(unit.pos.x, 1.0, unit.pos.z, 1.6);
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
    this.fx.explosion(0, 0, 9);
    this.fx.explosion(2, -1, 6);
    this.screenFlash = 0.6;
    this.banner = null;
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
      ownerUnit: this.projectileOwnerUnit ?? undefined,
      trailHex: fromEnemy ? 0x9bff3d : isHeavy ? 0xff9a3c : undefined,
    };
    if (isHeavy || fromEnemy) mesh.scale.setScalar(1.25);
    this.projectiles.push(p);
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i] as ProjectileEntity & { owner?: StructureEntity };
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      if (p.splashRadius <= 0 && !p.fromEnemy) {
        _v2.copy(p.pos).add(p.vel);
        p.mesh.lookAt(_v2);
      }
      if (p.trailHex !== undefined) {
        this.fx.trail(p.pos.x, p.pos.y, p.pos.z, p.trailHex, p.fromEnemy ? 0.5 : 0.6);
        if (!p.fromEnemy && Math.random() < 0.3) this.fx.smokePuff(p.pos.x, p.pos.y, p.pos.z, 0xbfb8ae, 0.5, 0.3);
      }

      let hit = false;

      if (!p.fromEnemy) {
        if (p.splashRadius <= 0) {
          for (const z of this.zombies) {
            if (Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z) < (z.type === ZombieType.PACK_ALPHA ? 1.5 : 0.95)) {
              _v1.copy(p.vel).setY(0).normalize();
              this.damageZombie(z, p.damage, p.owner, p.ownerUnit, _v1);
              hit = true;
              break;
            }
          }
        }
        if (p.pos.y <= 0.18) {
          hit = true;
          if (p.splashRadius > 0) {
            this.detonateSplash(p.pos.x, p.pos.z, p.splashRadius, p.damage, p.owner, p.ownerUnit);
          }
        }
      } else {
        // Enemy acid glob
        if (p.pos.y <= 0.25) {
          hit = true;
          this.fx.acidSplash(p.pos.x, p.pos.z);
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
    owner?: StructureEntity,
    ownerUnit?: UnitEntity
  ): void {
    const heavy = radius >= 5.5;
    this.audio.playExplosion(heavy ? 'heavy' : 'medium');
    this.shakeIntensity = Math.max(this.shakeIntensity, heavy ? 0.8 : 0.32);
    if (heavy) {
      this.hitstopTimer = 0.05;
      this.screenFlash = Math.max(this.screenFlash, 0.18);
    }
    this.fx.explosion(x, z, radius);
    this.flashes.flash(x, 2.2, z, 0xff9a3c, heavy ? 120 : 60, radius * 3.2, heavy ? 0.45 : 0.3);

    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zom = this.zombies[i];
      const d = Math.hypot(zom.pos.x - x, zom.pos.z - z);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.45;
        _v1.set(zom.pos.x - x, 0, zom.pos.z - z).normalize().multiplyScalar(2.2);
        this.damageZombie(zom, damage * falloff, owner, ownerUnit, _v1);
      }
    }
  }

  private damageZombie(
    z: ZombieEntity,
    rawDmg: number,
    owner?: StructureEntity,
    ownerUnit?: UnitEntity,
    push?: THREE.Vector3
  ): void {
    if (!this.zombies.includes(z)) return;
    const litMult = z.litTimer > 0 ? 1.3 : 1.0;
    // Small crit chance for manual-era punchiness
    const crit = Math.random() < 0.08;
    const dmg = rawDmg * litMult * (crit ? 2 : 1);
    z.hp -= dmg;
    z.hitFlash = 0.1;
    z.squash = 1;
    z.hpBarGroup.visible = true;
    if (push) z.knockback.addScaledVector(push, z.type === ZombieType.PACK_ALPHA ? 0.3 : z.type === ZombieType.BREACHER ? 0.6 : 1.6);

    this.fx.bloodHit(z.pos.x, 1.2 * z.baseScale, z.pos.z, crit ? 1.4 : 0.8);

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

      // Cartoon poof + bouncing chunks in the zombie's colours + coin sparkle
      const s = z.baseScale;
      this.fx.deathBurst(z.pos.x, z.pos.z, s);
      this.spawnCorpse(z);

      if (z.type === ZombieType.SPITTER) {
        this.fx.acidSplash(z.pos.x, z.pos.z);
      }
      if (z.type === ZombieType.PACK_ALPHA) {
        this.warBondsEarned += 25;
        this.hitstopTimer = 0.12;
        this.shakeIntensity = Math.max(this.shakeIntensity, 1.0);
        this.screenFlash = 0.35;
        this.audio.playExplosion('heavy');
        this.fx.explosion(z.pos.x, z.pos.z, 7);
        if (this.bossRef === z) this.bossRef = null;
        this.showBanner('Boss Down', 'ALPHA ELIMINATED', '+25 War Bonds · +70 Supplies', 'victory', 2.6);
      }
      this.registerKill(z, ownerUnit);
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
        _v2.set(0, 0, -3.2).applyQuaternion(act.jetGroup.quaternion).add(act.jetGroup.position);
        this.fx.trail(_v2.x, _v2.y, _v2.z, 0xff9a3c, 1.1);
        this.fx.smokePuff(_v2.x, _v2.y, _v2.z, 0xe8eef5, 0.9, 0);
      }

      act.timer -= dt;
      act.ringMesh.rotation.z += dt * 2;
      (act.ringMesh.material as THREE.MeshBasicMaterial).opacity = act.impacted ? Math.max(0, 0.7 + act.timer * 0.5) : 0.5 + Math.sin(this.elapsed * 18) * 0.3;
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
          for (let f = 0; f < 6; f++) {
            const fx = act.target.x + (Math.random() - 0.5) * spec.radius * 1.4;
            const fz = act.target.z + (Math.random() - 0.5) * spec.radius * 1.4;
            this.fx.trail(fx, 0.4 + Math.random() * 0.8, fz, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, 1.4);
          }
          this.fx.smokePuff(rx, 1.2, rz, 0x3d3638, 1.8, 2.2);
          this.flashes.flash(act.target.x, 1.5, act.target.z, 0xff7a1a, 25, spec.radius * 2.5, 0.4);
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
      if (Math.random() < dt * 6) {
        this.fx.flare(c.pos.x, c.pos.z);
      }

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
        this.fx.sparks(c.pos.x, 1.0, c.pos.z, 0xffd9a0, 12, 4);
        this.popups.spawn(c.pos.x, 2.6, c.pos.z, '+50 SUP', '#f2e2b8', 0.8);
        this.popups.spawn(c.pos.x + 0.8, 1.9, c.pos.z, '+22 MUN', '#bcd6e6', 0.6);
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
    this.fx.sparks(x, y, z, hex, Math.ceil(count * 1.3), speed);
    if (count >= 8) this.fx.debrisBurst(x, y, z, hex, Math.ceil(count / 3), speed * 0.8, 0.18);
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
    this.camDistance = THREE.MathUtils.damp(this.camDistance, this.camDistanceTarget, 9, dt);
    // Pitch flattens slightly as you zoom in for a closer diorama angle
    this.camPitch = THREE.MathUtils.lerp(0.5, 1.0, THREE.MathUtils.clamp((this.camDistance - 12) / 110, 0, 1));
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
        CAM_MIN_X,
        CAM_MAX_X
      );
      this.camFocus.z = THREE.MathUtils.clamp(
        this.camFocus.z + (-px * sin + pz * cos) * panSpeed * dt,
        CAM_MIN_Z,
        CAM_MAX_Z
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
    this.postfx?.setSize(width, height);
    this.fx.setViewport(height * this.renderer.getPixelRatio(), this.camera.fov);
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
          tx = THREE.MathUtils.clamp(tx, LAND_MIN_X, LAND_MAX_X);
          tz = THREE.MathUtils.clamp(tz, SEA_MIN_Z, SEA_MAX_Z);
        } else if (u.role === UnitRole.GUNSHIP) {
          tx = THREE.MathUtils.clamp(tx, LAND_MIN_X, LAND_MAX_X);
          tz = THREE.MathUtils.clamp(tz, LAND_MIN_Z, SEA_MAX_Z);
        } else {
          tx = THREE.MathUtils.clamp(tx, LAND_MIN_X, LAND_MAX_X);
          tz = THREE.MathUtils.clamp(tz, LAND_MIN_Z, LAND_MAX_Z);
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
    this.camDistanceTarget = THREE.MathUtils.clamp(this.camDistanceTarget * (1 + e.deltaY * 0.0012), 12, 140);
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
    } else if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && this.cameraMode === CameraControlMode.DIRECT) {
      this.triggerDash();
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
    this.fx.clear();
    this.popups.clear();
    this.corpses.forEach((c) => this.entityGroup.remove(c.group));
    this.corpses = [];
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.banner = null;
    this.bannerTimer = 0;
    this.bossRef = null;
    this.damagePulse = 0;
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
      rank: u.rank,
      xp: u.xp,
      xpNext: RANK_XP[Math.min(u.rank, RANK_XP.length - 1)],
      dashCooldown: Math.max(0, u.dashCooldown),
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
      banner: this.banner,
      boss:
        this.bossRef && this.zombies.includes(this.bossRef)
          ? { name: 'PACK ALPHA', hp: Math.max(0, Math.ceil(this.bossRef.hp)), maxHp: this.bossRef.maxHp }
          : null,
      combo: this.combo,
      comboTimer: this.comboTimer,
      bestCombo: this.bestCombo,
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
    this.postfx?.dispose();
    this.renderer.dispose();
  }
}
