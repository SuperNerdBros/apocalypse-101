import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TacticalAudioEngine } from './audio';
import { TacticalCameraController } from './cameraController';
import {
  AnimatedRigHandles,
  buildCoastalTreeGroup,
  buildCommandHqModel,
  buildExplosiveBarrelModel,
  buildOffshoreFleetGroup,
  buildScavengeCrateModel,
  buildStrikeJetModel,
  buildStructureModel,
  buildTheaterLandmarks,
  buildUnitModel,
  buildZombieModel,
} from './models';
import { computeMissionGrade } from './storage';
import { createPixelTextureLibrary, PixelTextureLibrary } from './textures';
import {
  CameraControlMode,
  DayPhase,
  FIRE_SUPPORT_CATALOG,
  FireSupportType,
  FloatingPopupHud,
  GameHudSnapshot,
  GameScreen,
  getCurriculumForDay,
  MetaUpgradesState,
  MissionGradeBreakdown,
  PortraitId,
  RadioAlert,
  STRUCTURE_CATALOG,
  StructureType,
  THEATERS,
  TheaterConfig,
  TheaterId,
  UnitHudSummary,
  UnitRole,
  WeatherType,
  ZombieType,
} from './types';

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3(1, 1, 1);
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const GRID_SIZE = 7;
const CELL_SIZE = 4.0;
const DAY_DURATION = 48;
const RAIN_COUNT = 220;
const CLOUD_COUNT = 10;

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
  spawnAnim: number;
  recoil: number;
  group: THREE.Group;
  handles: AnimatedRigHandles;
}

interface UnitEntity {
  id: string;
  callsign: string;
  role: UnitRole;
  portrait: PortraitId;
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
  recoil: number;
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
  spawnAnim: number;
  group: THREE.Group;
  handles: AnimatedRigHandles;
  hpBarFill: THREE.Mesh;
}

interface ExplosiveBarrelEntity {
  id: string;
  pos: THREE.Vector3;
  hp: number;
  spawnAnim: number;
  group: THREE.Group;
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
  owner?: StructureEntity;
}

interface ParticleEntity {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  mesh: THREE.Mesh;
}

interface ShockwaveRingEntity {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface ScavengeCrateEntity {
  id: string;
  pos: THREE.Vector3;
  group: THREE.Group;
  bobPhase: number;
  spawnAnim: number;
}

interface ActiveFireSupport {
  type: FireSupportType;
  target: THREE.Vector3;
  timer: number;
  impacted: boolean;
  ringMesh: THREE.Mesh;
  jetGroup?: THREE.Group;
  jetDir?: THREE.Vector3;
  napalmDuration?: number;
  napalmTick?: number;
}

interface FloatingPopupWorld {
  id: number;
  pos: THREE.Vector3;
  text: string;
  tone: FloatingPopupHud['tone'];
  life: number;
  maxLife: number;
}

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
}

interface CloudData {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  speed: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onRunEnded: (result: {
    victory: boolean;
    theaterId: TheaterId;
    dayReached: number;
    kills: number;
    peakCombo: number;
    warBondsEarned: number;
    grade: MissionGradeBreakdown;
  }) => void;
  onAudioPrefChanged?: (musicMuted: boolean, sfxMuted: boolean) => void;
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
  private muzzleLight!: THREE.PointLight;
  private muzzleLightTimer = 0;

  private skyDome!: THREE.Mesh;
  private skyMat!: THREE.ShaderMaterial;
  private oceanMesh!: THREE.Mesh;
  private oceanBaseY: Float32Array | null = null;
  private surfFoamMesh!: THREE.Mesh;
  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: RainDrop[] = [];
  private cloudMesh!: THREE.InstancedMesh;
  private clouds: CloudData[] = [];
  private lightningFlash = 0;
  private lightningTimer = 6;

  private terrainGroup = new THREE.Group();
  private entityGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private gridOverlayGroup = new THREE.Group();
  private fleetGroup: THREE.Group | null = null;
  private carrierLaunchPos = new THREE.Vector3(-22, 6.2, 56);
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
  private weather: WeatherType = WeatherType.CLEAR;
  private phaseTimer = DAY_DURATION;
  private nightMix = 0;
  private duskMix = 0;
  private slowMoActive = false;
  private timeScale = 1.0;

  private supplies = 260;
  private munitions = 90;
  private warBondsEarned = 0;
  private kills = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private peakCombo = 0;
  private cratesSpawned = 0;
  private cratesCollected = 0;
  private barrelKills = 0;
  private lastGrade: MissionGradeBreakdown | null = null;

  // Wave Spawner
  private waveQueue: ZombieType[] = [];
  private waveTotal = 0;
  private spawnTimer = 0;

  // Entities
  private structures: StructureEntity[] = [];
  private units: UnitEntity[] = [];
  private zombies: ZombieEntity[] = [];
  private barrels: ExplosiveBarrelEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private particles: ParticleEntity[] = [];
  private shockwaves: ShockwaveRingEntity[] = [];
  private crates: ScavengeCrateEntity[] = [];
  private activeSupports: ActiveFireSupport[] = [];
  private floatingPopups: FloatingPopupWorld[] = [];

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
  private camCtrl = new TacticalCameraController();
  private hitstopTimer = 0;
  private titleOrbitAngle = 0.2;

  // Visual Helpers
  private hoverTileMesh!: THREE.Mesh;
  private rangeCircleMesh!: THREE.Mesh;
  private directReticleMesh!: THREE.Mesh;
  private waypointMesh!: THREE.Mesh;
  private waypointPulse = 0;

  // Input State (Click vs Drag state machine + Pointer Capture)
  private keys = new Set<string>();
  private mouseNdc = new THREE.Vector2();
  private mouseWorld = new THREE.Vector3();
  private hasPointerPos = false;
  private mouseDownLeft = false;
  private mouseDownMiddle = false;
  private mouseDownRight = false;
  private leftDownX = 0;
  private leftDownY = 0;
  private leftDragDist = 0;
  private leftDragging = false;
  private leftAltOrbit = false;
  private rightDownX = 0;
  private rightDownY = 0;
  private rightDragDist = 0;
  private rightDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeDragPointerId: number | null = null;
  private currentCursor = '';
  private raycaster = new THREE.Raycaster();
  private lastRaycastMs = 0;

  // Loop Lifecycle
  private frameId = 0;
  private lastTimeMs = 0;
  private hudEmitTimer = 0;
  private disposed = false;

  // Shared Geometries & Materials
  private bulletGeo = new THREE.BoxGeometry(0.18, 0.18, 0.82);
  private shellGeo = new THREE.SphereGeometry(0.3, 8, 8);
  private particleGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  private shockwaveGeo = new THREE.RingGeometry(0.75, 1.0, 28);
  private scorchGeo = new THREE.CircleGeometry(2.6, 16);
  private playerBulletMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private heavyShellMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private acidGlobMat = new THREE.MeshBasicMaterial({ color: 0xa3e635 });
  private scorchMat = new THREE.MeshBasicMaterial({
    color: 0x18181b,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  constructor(
    container: HTMLElement,
    meta: MetaUpgradesState,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.meta = { ...meta };
    this.callbacks = callbacks;
    this.audio.setInitialPrefs(meta.musicMuted, meta.sfxMuted);

    this.initRendererAndScene();
    this.initWeatherAndClouds();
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
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theater.skyDay);
    this.scene.fog = new THREE.FogExp2(this.theater.fogDay, 0.0064);

    // Procedural Atmospheric Sky Dome (Rayleigh gradient + sun/moon disc + night stars)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x3a6a9c) },
        uHorizonColor: { value: new THREE.Color(this.theater.fogDay) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.55, 0.32).normalize() },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uNightMix: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightMix;
        varying vec3 vWorldDir;
        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.35 + pow(sunDot, 180.0) * 0.9;
          col += uSunColor * halo;
          // Crisp starfield emerging during night waves
          if (uNightMix > 0.18 && dir.y > 0.08) {
            vec3 cell = floor(dir * 190.0);
            float s = hash31(cell);
            if (s > 0.9965) {
              float tw = (s - 0.9965) / 0.0035;
              col += vec3(0.85, 0.92, 1.0) * tw * uNightMix * smoothstep(0.08, 0.3, dir.y);
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(220, 24, 16), this.skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Studio environment reflections for crisp metallic & water PBR speculars
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 310);
    this.camera.position.set(0, 24, 28);
    this.camera.lookAt(0, 0, 0);

    this.textures = createPixelTextureLibrary(
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Realistic coastal 3-point outdoor PBR lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xa4c8e8, 0x4b523e, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffecd2, 1.95);
    this.sunLight.position.set(28, 42, 22);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 125;
    const d = 36;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x88b4d8, 0.45);
    this.rimLight.position.set(-28, 18, -28);
    this.scene.add(this.rimLight);

    // Dynamic pooled point-light flash for gunfire & explosions
    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 18, 1.8);
    this.muzzleLight.position.set(0, 3, 0);
    this.scene.add(this.muzzleLight);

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

  private initWeatherAndClouds(): void {
    // Organic soft sculpted cumulus cloud puffs (InstancedMesh, zero blocky boxes)
    const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xeaf0f6,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.64,
    });
    const puffCount = CLOUD_COUNT * 3;
    this.cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, puffCount);
    this.cloudMesh.frustumCulled = false;
    this.clouds = [];
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const cx = -85 + i * 19 + (Math.random() - 0.5) * 8;
      const cy = 28 + (i % 3) * 4.2;
      const cz = -52 + (i % 5) * 24;
      const spd = 0.7 + (i % 4) * 0.25;
      const baseSx = 5.5 + (i % 3) * 2.2;
      // 3 overlapping organic puffs per cloud cluster
      this.clouds.push(
        { x: cx, y: cy, z: cz, sx: baseSx, sy: 1.55, sz: baseSx * 0.65, speed: spd },
        { x: cx - baseSx * 0.58, y: cy - 0.35, z: cz + 0.6, sx: baseSx * 0.7, sy: 1.2, sz: baseSx * 0.52, speed: spd },
        { x: cx + baseSx * 0.62, y: cy - 0.28, z: cz - 0.5, sx: baseSx * 0.72, sy: 1.25, sz: baseSx * 0.55, speed: spd }
      );
    }
    this.scene.add(this.cloudMesh);

    // Coastal Night Squall Rain Streaks (InstancedMesh)
    const rainGeo = new THREE.BoxGeometry(0.035, 1.65, 0.035);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe4f8,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainDrops = [];
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 76,
        y: Math.random() * 26,
        z: (Math.random() - 0.5) * 74,
        speed: 24 + Math.random() * 10,
      });
    }
    this.scene.add(this.rainMesh);
  }

  private buildTheaterEnvironment(theaterId: TheaterId): void {
    this.theaterId = theaterId;
    this.theater = THEATERS[theaterId];

    while (this.terrainGroup.children.length > 0) {
      this.terrainGroup.remove(this.terrainGroup.children[0]);
    }
    while (this.gridOverlayGroup.children.length > 0) {
      this.gridOverlayGroup.remove(this.gridOverlayGroup.children[0]);
    }

    // 1. Sculpted Coastal Topography (flat tactical base + natural perimeter headlands & hills)
    const landGeo = new THREE.PlaneGeometry(240, 145, 48, 30);
    landGeo.rotateX(-Math.PI / 2);
    const lPos = landGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lPos.count; i++) {
      const wx = lPos.getX(i);
      const wz = lPos.getZ(i) - 54;
      // Keep tactical compound, approach lanes, and beach apron completely flat
      const onNorthRoad = Math.abs(wx) < 11 && wz < 0;
      const onSideRoad = Math.abs(wz) < 8;
      const distFromBase = Math.max(Math.abs(wx) - 24, Math.abs(wz + 4) - 24);
      let elev = 0;
      if (distFromBase > 0 && wz < 12 && !onNorthRoad && !onSideRoad) {
        const ramp = Math.min(1, distFromBase / 28);
        const ridge =
          Math.sin(wx * 0.065) * Math.cos(wz * 0.055) * 4.8 +
          Math.sin(wx * 0.14 + wz * 0.1) * 1.9 +
          3.4;
        elev = Math.max(0, ridge * ramp * ramp);
      }
      lPos.setY(i, elev);
    }
    landGeo.computeVertexNormals();
    const landMat = new THREE.MeshStandardMaterial({
      map: this.textures.coastalGrass,
      normalMap: this.textures.grassNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: this.theater.groundTint,
      roughness: 0.94,
      metalness: 0.02,
    });
    const landMesh = new THREE.Mesh(landGeo, landMat);
    landMesh.position.set(0, 0, -54);
    landMesh.receiveShadow = true;
    this.terrainGroup.add(landMesh);

    // 2. Gently Sloped Coastal Beach Sand Strip with Normal-Mapped Ripples
    const beachGeo = new THREE.PlaneGeometry(240, 20, 32, 8);
    beachGeo.rotateX(-Math.PI / 2);
    const bPos = beachGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const bz = bPos.getZ(i);
      const slope = bz > 2 ? -(bz - 2) * 0.055 : 0;
      bPos.setY(i, 0.02 + slope);
    }
    beachGeo.computeVertexNormals();
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.textures.beachSand,
      normalMap: this.textures.sandNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: this.theater.sandTint,
      roughness: 0.9,
      metalness: 0.02,
    });
    const beachMesh = new THREE.Mesh(beachGeo, sandMat);
    beachMesh.position.set(0, 0, 22);
    beachMesh.receiveShadow = true;
    this.terrainGroup.add(beachMesh);

    // 3. Realistic PBR Coastal Ocean with Multi-Frequency Wave Normals & Clearcoat Speculars
    const oceanGeo = new THREE.PlaneGeometry(260, 125, 40, 18);
    oceanGeo.rotateX(-Math.PI / 2);
    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    this.oceanBaseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      this.oceanBaseY[i] = posAttr.getY(i);
    }
    const waterMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.oceanPixel,
      normalMap: this.textures.waterNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: this.theater.waterTint,
      roughness: 0.16,
      metalness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.25,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, waterMat);
    this.oceanMesh.position.set(0, -0.14, 88);
    this.oceanMesh.receiveShadow = true;
    this.terrainGroup.add(this.oceanMesh);

    // Subtle Organic Shoreline Surf Wash
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xd9eef5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.surfFoamMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 1.6), foamMat);
    this.surfFoamMesh.rotation.x = -Math.PI / 2;
    this.surfFoamMesh.position.set(0, -0.02, 27.6);
    this.terrainGroup.add(this.surfFoamMesh);

    // 4. Shared Base Weathered Concrete Pad (7x7 grid = 28x28)
    const padSize = GRID_SIZE * CELL_SIZE;
    const padMat = new THREE.MeshStandardMaterial({
      map: this.textures.paradeConcrete,
      normalMap: this.textures.concreteNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.88,
      metalness: 0.05,
    });
    const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(padSize + 1.4, padSize + 1.4), padMat);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.set(0, 0.035, 0);
    padMesh.receiveShadow = true;
    this.terrainGroup.add(padMesh);

    // 5. North Tactical Highway & Side Patrol Roads
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltRoad,
      normalMap: this.textures.concreteNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.85,
      metalness: 0.05,
    });
    const roadNorth = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 65), roadMat);
    roadNorth.rotation.x = -Math.PI / 2;
    roadNorth.position.set(0, 0.045, -47);
    roadNorth.receiveShadow = true;
    this.terrainGroup.add(roadNorth);

    const roadWest = new THREE.Mesh(new THREE.PlaneGeometry(45, 5.4), roadMat);
    roadWest.rotation.x = -Math.PI / 2;
    roadWest.position.set(-37, 0.042, 0);
    roadWest.receiveShadow = true;
    this.terrainGroup.add(roadWest);

    const roadEast = new THREE.Mesh(new THREE.PlaneGeometry(45, 5.4), roadMat);
    roadEast.rotation.x = -Math.PI / 2;
    roadEast.position.set(37, 0.042, 0);
    roadEast.receiveShadow = true;
    this.terrainGroup.add(roadEast);

    // 6. Theater-Unique Military Landmarks (Watchtowers / Containers & Crane / Lifeguard Pier)
    const landmarks = buildTheaterLandmarks(theaterId, this.textures);
    this.terrainGroup.add(landmarks);

    // 7. Natural Coastal Groves & Weathered Granite Boulders
    const isPalm = theaterId === TheaterId.FLORIDA_BEACH || theaterId === TheaterId.LA_COAST;
    const treePositions: [number, number][] = [
      [-28, -24], [-34, -18], [-24, -29], [-39, -12], [-30, 12], [-36, 8],
      [28, -24], [34, -16], [24, -30], [39, -11], [30, 12], [36, 9],
      [-17, -33], [17, -33], [-45, -24], [45, -24], [-41, 15], [41, 15],
      [-14, 17], [14, 17], [-25, 19], [25, 19],
    ];
    treePositions.forEach(([tx, tz], idx) => {
      const tree = buildCoastalTreeGroup(isPalm || tz > 13, this.textures);
      const scale = 0.92 + ((idx * 17) % 10) * 0.036;
      tree.scale.setScalar(scale);
      tree.rotation.y = idx * 1.1;
      tree.position.set(tx, 0, tz);
      this.terrainGroup.add(tree);
    });

    const rockMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockTex,
      normalMap: this.textures.grassNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: 0x7a7e7b,
      roughness: 0.92,
      metalness: 0.05,
    });
    const rocks: [number, number, number][] = [
      [-21, 22, 1.5], [22, 22, 1.7], [-33, 24, 2.2], [34, 23, 2.0], [-14, -23, 1.2], [14, -23, 1.3],
    ];
    rocks.forEach(([rx, rz, rs], i) => {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 1), rockMat);
      rock.scale.set(1.25, 0.72, 1.08);
      rock.position.set(rx, rs * 0.28, rz);
      rock.rotation.set(i, i * 0.7, 0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.terrainGroup.add(rock);
    });

    // 8. Offshore Carrier Task Force
    const { fleet, carrierLaunchPos, destroyerMuzzleWorldPos } = buildOffshoreFleetGroup();
    this.fleetGroup = fleet;
    this.carrierLaunchPos.copy(carrierLaunchPos);
    this.destroyerMuzzlePos.copy(destroyerMuzzleWorldPos);
    this.terrainGroup.add(fleet);

    // 9. Command HQ at Grid (0,0)
    if (this.hqModel) {
      this.entityGroup.remove(this.hqModel.group);
    }
    this.hqModel = buildCommandHqModel(this.textures);
    this.hqModel.group.position.set(0, 0.04, 0);
    this.entityGroup.add(this.hqModel.group);

    // 10. Crisp Tactical Build Grid Overlay
    const half = (GRID_SIZE * CELL_SIZE) / 2;
    const gridMat = new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.34,
    });
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= GRID_SIZE; i++) {
      const offset = -half + i * CELL_SIZE;
      pts.push(new THREE.Vector3(offset, 0.09, -half), new THREE.Vector3(offset, 0.09, half));
      pts.push(new THREE.Vector3(-half, 0.09, offset), new THREE.Vector3(half, 0.09, offset));
    }
    const gridLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), gridMat);
    this.gridOverlayGroup.add(gridLines);
    this.gridOverlayGroup.visible = false;
  }

  private initTacticalHelpers(): void {
    const tileGeo = new THREE.PlaneGeometry(CELL_SIZE - 0.25, CELL_SIZE - 0.25);
    const tileMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.hoverTileMesh = new THREE.Mesh(tileGeo, tileMat);
    this.hoverTileMesh.rotation.x = -Math.PI / 2;
    this.hoverTileMesh.position.y = 0.1;
    this.hoverTileMesh.visible = false;
    this.fxGroup.add(this.hoverTileMesh);

    const ringGeo = new THREE.RingGeometry(0.94, 1.0, 42);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rangeCircleMesh = new THREE.Mesh(ringGeo, ringMat);
    this.rangeCircleMesh.rotation.x = -Math.PI / 2;
    this.rangeCircleMesh.position.y = 0.12;
    this.rangeCircleMesh.visible = false;
    this.fxGroup.add(this.rangeCircleMesh);

    const retGeo = new THREE.RingGeometry(0.55, 0.88, 24);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.directReticleMesh = new THREE.Mesh(retGeo, retMat);
    this.directReticleMesh.rotation.x = -Math.PI / 2;
    this.directReticleMesh.position.y = 0.15;
    this.directReticleMesh.visible = false;
    this.fxGroup.add(this.directReticleMesh);

    const wpGeo = new THREE.RingGeometry(0.42, 0.78, 18);
    const wpMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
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
      portrait: PortraitId;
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
        portrait: 'reyes',
        hotkey: '1',
        weaponLabel: 'M4 Carbine',
        abilityName: 'Frag Grenade',
        isVehicle: false,
        unlocked: true,
        hp: 155,
        speed: 8.8,
        range: 14.5,
        damage: 22,
        fireRate: 4.6,
        abilityCd: 8,
        pos: [-4.5, 0, -5.5],
      },
      {
        id: 'u_breach',
        callsign: 'Cpl. Brooks',
        role: UnitRole.BREACHER,
        portrait: 'brooks',
        hotkey: '2',
        weaponLabel: 'M870 Shotgun',
        abilityName: 'Breach Charge',
        isVehicle: false,
        unlocked: true,
        hp: 195,
        speed: 8.4,
        range: 10.8,
        damage: 44,
        fireRate: 1.85,
        abilityCd: 9,
        pos: [4.5, 0, -5.5],
      },
      {
        id: 'u_eng',
        callsign: 'Spc. Vance',
        role: UnitRole.ENGINEER,
        portrait: 'vance',
        hotkey: '3',
        weaponLabel: 'M249 SAW',
        abilityName: 'Field Repair Pulse',
        isVehicle: false,
        unlocked: true,
        hp: 170,
        speed: 8.2,
        range: 15.5,
        damage: 15,
        fireRate: 7.4,
        abilityCd: 11,
        pos: [-6.5, 0, 5.5],
      },
      {
        id: 'u_sniper',
        callsign: 'Sgt. Kova',
        role: UnitRole.MARKSMAN,
        portrait: 'kova',
        hotkey: '4',
        weaponLabel: 'M24 Marksman',
        abilityName: 'AP Rail Shot',
        isVehicle: false,
        unlocked: true,
        hp: 140,
        speed: 9.2,
        range: 24,
        damage: 84,
        fireRate: 1.0,
        abilityCd: 10,
        pos: [6.5, 0, 5.5],
      },
      {
        id: 'u_tank',
        callsign: 'Ironclad IFV',
        role: UnitRole.IFV_TANK,
        portrait: 'miller',
        hotkey: '5',
        weaponLabel: '30mm Autocannon',
        abilityName: '105mm HE Shell',
        isVehicle: true,
        unlocked: false,
        hp: 680,
        speed: 7.6,
        range: 20.5,
        damage: 48,
        fireRate: 2.6,
        abilityCd: 8,
        pos: [0, 0, -10.5],
      },
      {
        id: 'u_boat',
        callsign: 'Razorback Boat',
        role: UnitRole.PATROL_BOAT,
        portrait: 'ops',
        hotkey: '6',
        weaponLabel: 'Twin .50 Naval',
        abilityName: 'Coastal Barrage',
        isVehicle: true,
        unlocked: false,
        hp: 540,
        speed: 10.8,
        range: 29,
        damage: 28,
        fireRate: 5.6,
        abilityCd: 11,
        pos: [-12, 0, 31],
      },
      {
        id: 'u_heli',
        callsign: 'Valkyrie Gunship',
        role: UnitRole.GUNSHIP,
        portrait: 'pilot',
        hotkey: '7',
        weaponLabel: 'M134 Minigun',
        abilityName: 'Hydra Rockets',
        isVehicle: true,
        unlocked: false,
        hp: 480,
        speed: 14.4,
        range: 22.5,
        damage: 22,
        fireRate: 8.8,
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
        d.isVehicle ? 1.9 : 0.74,
        d.isVehicle ? 2.25 : 0.96,
        24
      );
      const selMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78,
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
        portrait: d.portrait,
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
        recoil: 0,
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
    this.audio.setSlowMoFilter(false);
    this.audio.setMusicMood('day');
    this.audio.playPhaseKlaxon(false);

    this.clearDynamicEntities();
    this.buildTheaterEnvironment(theaterId);
    this.spawnInitialSquad();

    const fortMult = 1 + this.meta.fortificationLevel * 0.15;
    this.hqMaxHp = Math.round(1000 * fortMult);
    this.hqHp = this.hqMaxHp;

    this.day = 1;
    this.phase = DayPhase.DAY;
    this.weather = WeatherType.CLEAR;
    this.phaseTimer = DAY_DURATION;
    this.nightMix = 0;
    this.duskMix = 0;
    this.slowMoActive = false;
    this.timeScale = 1.0;

    this.supplies = this.theater.startingSupplies + this.meta.logisticsLevel * 40;
    this.munitions = this.theater.startingMunitions + this.meta.logisticsLevel * 10;
    this.warBondsEarned = 0;
    this.kills = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.peakCombo = 0;
    this.cratesSpawned = 0;
    this.cratesCollected = 0;
    this.barrelKills = 0;
    this.lastGrade = null;

    this.waveQueue = [];
    this.waveTotal = 0;
    this.selectedBuildType = null;
    this.selectedFireSupport = null;
    this.selectedStructureId = null;
    this.cameraMode = CameraControlMode.TACTICAL;
    this.camCtrl.resetTactical(true);
    this.camCtrl.resetDirect();

    this.fireSupportCooldowns = {
      [FireSupportType.AIR_STRIKE]: 0,
      [FireSupportType.DESTROYER_SALVO]: 0,
      [FireSupportType.NAPALM_RUN]: 0,
    };

    // Starter sandbag chokepoints
    this.placeStructureInternal(-1, -2, StructureType.SANDBAG, true);
    this.placeStructureInternal(1, -2, StructureType.SANDBAG, true);

    this.spawnDayCrates();
    this.spawnHazardBarrels();
    this.screen = GameScreen.PLAYING;
    this.pushRadio(
      'Drill Sgt. Miller',
      'miller',
      'calm',
      'Module 101 live! Fortify the perimeter, grab crates, shoot red fuel barrels at dusk, or press [Shift] for Tactical Slow-Mo.',
      'info'
    );
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.audio.playUiClick();
    this.resetPointerState();
    this.setCanvasCursor('default');
    this.slowMoActive = false;
    this.timeScale = 1.0;
    this.audio.setSlowMoFilter(false);
    this.audio.setMusicMood('title');
    this.screen = GameScreen.TITLE;
    this.cameraMode = CameraControlMode.TACTICAL;
    this.selectedBuildType = null;
    this.selectedFireSupport = null;
    this.selectedStructureId = null;
    this.gridOverlayGroup.visible = false;
    this.hoverTileMesh.visible = false;
    this.rangeCircleMesh.visible = false;
    this.directReticleMesh.visible = false;
    this.rainMesh.visible = false;
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.screen === GameScreen.PLAYING) {
      this.screen = GameScreen.PAUSED;
      this.resetPointerState();
      this.keys.clear();
      this.setCanvasCursor('default');
      this.audio.setSlowMoFilter(true);
      this.emitHud(true);
    } else if (this.screen === GameScreen.PAUSED) {
      this.screen = GameScreen.PLAYING;
      this.audio.setSlowMoFilter(this.slowMoActive);
      this.lastTimeMs = performance.now();
      this.emitHud(true);
    }
  }

  public toggleSlowMo(): void {
    if (this.screen !== GameScreen.PLAYING) return;
    this.audio.unlock();
    this.slowMoActive = !this.slowMoActive;
    this.audio.setSlowMoFilter(this.slowMoActive);
    this.emitHud(true);
  }

  public toggleMusicMute(): void {
    this.audio.unlock();
    const m = this.audio.toggleMusicMute();
    this.callbacks.onAudioPrefChanged?.(m, this.audio.isSfxMuted());
    this.emitHud(true);
  }

  public toggleSfxMute(): void {
    this.audio.unlock();
    const s = this.audio.toggleSfxMute();
    this.callbacks.onAudioPrefChanged?.(this.audio.isMusicMuted(), s);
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
      this.pushRadio('Carrier Ops', 'ops', 'alert', `Unlocks on Day ${STRUCTURE_CATALOG[type].unlockDay}.`, 'warning');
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
        this.pushRadio('USS Valor', 'ops', 'alert', `${spec.shortName} unlocks on Day ${spec.unlockDay}.`, 'warning');
        return;
      }
      if (this.fireSupportCooldowns[type] > 0) {
        this.pushRadio(
          'USS Valor',
          'ops',
          'alert',
          `${spec.shortName} reloading (${Math.ceil(this.fireSupportCooldowns[type])}s).`,
          'warning'
        );
        return;
      }
      if (this.munitions < spec.costMunitions) {
        this.pushRadio('USS Valor', 'ops', 'alert', `Need ${spec.costMunitions} Munitions for ${spec.shortName}.`, 'warning');
        return;
      }
    }
    this.selectedFireSupport = this.selectedFireSupport === type ? null : type;
    this.selectedBuildType = null;
    this.gridOverlayGroup.visible = false;
    if (this.selectedFireSupport) {
      this.cameraMode = CameraControlMode.TACTICAL;
      this.pushRadio(
        'Viper Flight',
        'pilot',
        'calm',
        `Click battlefield to mark ${FIRE_SUPPORT_CATALOG[this.selectedFireSupport].shortName} zone!`,
        'support'
      );
    }
    this.emitHud(true);
  }

  public selectUnit(unitId: string, enterDirect = false, centerCamera = false): void {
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
      if (this.cameraMode !== CameraControlMode.DIRECT) {
        this.camCtrl.syncDirectFromTactical();
      }
      this.cameraMode = CameraControlMode.DIRECT;
    } else if (centerCamera && this.cameraMode === CameraControlMode.TACTICAL && unit.alive) {
      this.camCtrl.focusOnPoint(unit.pos.x, unit.pos.z);
    }
    this.emitHud(true);
  }

  public resetCamera(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.cameraMode === CameraControlMode.DIRECT) {
      this.camCtrl.resetDirect();
    } else {
      this.camCtrl.resetTactical(false);
    }
  }

  public focusSelectedUnit(): void {
    const unit = this.units.find((u) => u.id === this.selectedUnitId && u.unlocked && u.alive);
    if (!unit) return;
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.cameraMode === CameraControlMode.TACTICAL) {
      this.camCtrl.focusOnPoint(unit.pos.x, unit.pos.z, Math.min(this.camCtrl.getTacticalDistance(), 24));
    } else {
      this.camCtrl.resetDirect();
    }
  }

  public toggleCameraMode(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.cameraMode === CameraControlMode.TACTICAL) {
      const u =
        this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive) ||
        this.units.find((x) => x.unlocked && x.alive);
      if (!u) return;
      this.selectedUnitId = u.id;
      this.selectedBuildType = null;
      this.selectedFireSupport = null;
      this.selectedStructureId = null;
      this.gridOverlayGroup.visible = false;
      this.hoverTileMesh.visible = false;
      this.rangeCircleMesh.visible = false;
      this.camCtrl.syncDirectFromTactical();
      this.cameraMode = CameraControlMode.DIRECT;
      this.pushRadio(
        u.callsign,
        u.portrait,
        'calm',
        `Direct control online! WASD Move · LMB Fire · RMB Drag Orbit · Scroll Zoom · Space ${u.abilityName}.`,
        'info'
      );
    } else {
      const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive);
      if (u) {
        this.camCtrl.syncTacticalFromDirect(u.pos);
      }
      this.cameraMode = CameraControlMode.TACTICAL;
      this.directReticleMesh.visible = false;
    }
    this.emitHud(true);
  }

  public startNightEarly(): void {
    if (this.screen !== GameScreen.PLAYING || this.phase !== DayPhase.DAY) return;
    this.audio.unlock();
    const bonus = Math.min(50, Math.round(this.phaseTimer * 0.95));
    this.supplies += bonus;
    if (bonus > 0) {
      this.spawnPopup(0, 3.8, 0, `+${bonus} SUP`, 'supply');
    }
    this.beginNightPhase(bonus);
  }

  public upgradeSelectedStructure(): void {
    if (!this.selectedStructureId) return;
    const s = this.structures.find((x) => x.id === this.selectedStructureId);
    if (!s || s.level >= 3) return;
    const spec = STRUCTURE_CATALOG[s.type];
    const cost = Math.round(spec.upgradeCostBase * s.level);
    if (this.supplies < cost) {
      this.pushRadio('Spc. Vance', 'vance', 'alert', `Need ${cost} Supplies to upgrade ${spec.shortName}.`, 'warning');
      return;
    }
    this.supplies -= cost;
    s.level += 1;
    const fortMult = 1 + this.meta.fortificationLevel * 0.15;
    s.maxHp = Math.round(spec.maxHp * fortMult * (1 + (s.level - 1) * 0.45));
    s.hp = s.maxHp;
    s.spawnAnim = 1.0;

    const pos = s.group.position.clone();
    this.entityGroup.remove(s.group);
    const rebuilt = buildStructureModel(s.type, this.textures, s.level);
    rebuilt.group.position.copy(pos);
    this.entityGroup.add(rebuilt.group);
    s.group = rebuilt.group;
    s.handles = rebuilt.handles;

    this.audio.playBuild();
    this.spawnBurst(pos.x, 1.3, pos.z, 0xfacc15, 14, 5.2);
    this.spawnPopup(pos.x, 2.4, pos.z, `TIER ${s.level}!`, 'supply');
    this.emitHud(true);
  }

  public repairSelectedStructure(): void {
    if (!this.selectedStructureId) return;
    const s = this.structures.find((x) => x.id === this.selectedStructureId);
    if (!s || s.hp >= s.maxHp) return;
    const missingRatio = (s.maxHp - s.hp) / s.maxHp;
    const cost = Math.max(10, Math.round(STRUCTURE_CATALOG[s.type].costSupplies * 0.55 * missingRatio));
    if (this.supplies < cost) {
      this.pushRadio('Spc. Vance', 'vance', 'alert', `Need ${cost} Supplies to repair.`, 'warning');
      return;
    }
    this.supplies -= cost;
    s.hp = s.maxHp;
    s.spawnAnim = 0.65;
    this.audio.playBuild();
    this.spawnBurst(s.group.position.x, 1.0, s.group.position.z, 0x4ade80, 10, 4.0);
    this.spawnPopup(s.group.position.x, 2.2, s.group.position.z, 'REPAIRED', 'heal');
    this.emitHud(true);
  }

  public sellSelectedStructure(): void {
    if (!this.selectedStructureId) return;
    const idx = this.structures.findIndex((x) => x.id === this.selectedStructureId);
    if (idx === -1) return;
    const s = this.structures[idx];
    const refund = Math.round(STRUCTURE_CATALOG[s.type].costSupplies * 0.65 * s.level);
    this.supplies += refund;
    this.spawnPopup(s.group.position.x, 2.0, s.group.position.z, `+${refund} SUP`, 'supply');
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
    u.recoil = 0.6;
    this.audio.unlock();

    const target = this.mouseWorld.clone();
    if (u.role === UnitRole.ENGINEER) {
      this.hqHp = Math.min(this.hqMaxHp, this.hqHp + 95);
      this.structures.forEach((s) => {
        if (s.group.position.distanceTo(u.pos) < 17) {
          s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.42);
        }
      });
      this.units.forEach((ally) => {
        if (ally.alive && ally.pos.distanceTo(u.pos) < 15) {
          ally.hp = Math.min(ally.maxHp, ally.hp + 65);
        }
      });
      this.audio.playPickup();
      this.spawnBurst(u.pos.x, 1.2, u.pos.z, 0x4ade80, 20, 6.5);
      this.spawnShockwave(u.pos.x, u.pos.z, 9, 0x4ade80);
      this.spawnPopup(u.pos.x, 2.4, u.pos.z, '+REPAIR PULSE', 'heal');
      this.pushRadio(u.callsign, u.portrait, 'victory', 'Field repair pulse deployed! Perimeter patched!', 'success');
    } else if (u.role === UnitRole.IFV_TANK) {
      this.audio.playGunshot('cannon');
      this.flashMuzzleLight(u.pos.x, 2.2, u.pos.z, 0xffa62b, 5);
      this.fireProjectile(u.pos.x, 1.8, u.pos.z, target.x, 0.5, target.z, 27, u.damage * 3.5, 5.8, false, 7);
    } else if (u.role === UnitRole.PATROL_BOAT) {
      this.audio.playGunshot('mortar');
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 3.2;
        this.fireProjectile(u.pos.x, 1.6, u.pos.z, target.x + ox, 0.3, target.z, 23, u.damage * 3.3, 5.0, false, 14);
      }
    } else if (u.role === UnitRole.GUNSHIP) {
      this.audio.playGunshot('cannon');
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 4.5;
        const oz = (Math.random() - 0.5) * 4.5;
        this.fireProjectile(u.pos.x, u.pos.y - 0.5, u.pos.z, target.x + ox, 0.4, target.z + oz, 34, u.damage * 3.1, 4.4, false, 2);
      }
    } else {
      this.audio.playGunshot(u.role === UnitRole.MARKSMAN ? 'sniper' : 'mortar');
      const splash = u.role === UnitRole.MARKSMAN ? 3.0 : 4.8;
      const mult = u.role === UnitRole.MARKSMAN ? 4.4 : 5.6;
      this.fireProjectile(u.pos.x, 1.3, u.pos.z, target.x, 0.4, target.z, 23, u.damage * mult, splash, false, 12);
    }
    this.emitHud(true);
  }

  // ==================== DAY / NIGHT, WEATHER & WAVE DIRECTOR ====================

  private beginNightPhase(earlyBonus = 0): void {
    this.phase = DayPhase.NIGHT;
    this.phaseTimer = 0;
    this.audio.playPhaseKlaxon(true);

    // Coastal Night Squall storm on Day 3+ (or 50% chance on Day 2)
    const isStorm = this.day >= 3 || (this.day === 2 && this.theaterId !== TheaterId.BOOT_CAMP);
    this.weather = isStorm ? WeatherType.STORM : WeatherType.CLEAR;
    this.rainMesh.visible = isStorm;

    const diff = this.theater.difficultyScale;
    const countBase = Math.round((12 + this.day * 7) * diff);
    const queue: ZombieType[] = [];

    for (let i = 0; i < countBase; i++) {
      const r = Math.random();
      if (this.day >= 3 && r > 0.85) {
        queue.push(ZombieType.BREACHER);
      } else if (this.day >= 2 && r > 0.67) {
        queue.push(ZombieType.SPITTER);
      } else if (this.day >= 2 && r > 0.44) {
        queue.push(ZombieType.SPRINTER);
      } else {
        queue.push(ZombieType.SHAMBLER);
      }
    }

    const hasBoss = this.day >= 4 || this.day === this.theater.totalNights;
    if (hasBoss) {
      queue.push(ZombieType.PACK_ALPHA);
      if (this.day >= 5) queue.push(ZombieType.PACK_ALPHA);
    }

    this.waveQueue = queue;
    this.waveTotal = queue.length;
    this.spawnTimer = 0.75;
    this.audio.setMusicMood(hasBoss ? 'boss' : 'night');

    const stormNote = isStorm ? ' Coastal squall moving in!' : '';
    const bonusText = earlyBonus > 0 ? ` (+${earlyBonus} early bonus)` : '';
    this.pushRadio(
      'Drill Sgt. Miller',
      'miller',
      'alert',
      `Night ${this.day} assault inbound!${stormNote}${bonusText} Use [Shift] Slow-Mo if the line gets tight!`,
      'warning'
    );
    this.emitHud(true);
  }

  private completeNightAndAdvanceDay(): void {
    const bondGain = 25 + this.day * 15;
    this.warBondsEarned += bondGain;
    this.rainMesh.visible = false;
    this.weather = WeatherType.CLEAR;

    if (this.day >= this.theater.totalNights) {
      this.slowMoActive = false;
      this.timeScale = 1.0;
      this.audio.setSlowMoFilter(false);
      this.audio.setMusicMood('title');
      this.audio.playVictoryFanfare();

      const grade = computeMissionGrade({
        hqHp: this.hqHp,
        hqMaxHp: this.hqMaxHp,
        cratesCollected: this.cratesCollected,
        cratesSpawned: this.cratesSpawned,
        peakCombo: this.peakCombo,
        barrelKills: this.barrelKills,
        victory: true,
      });
      this.lastGrade = grade;
      this.warBondsEarned += this.theater.bondReward + grade.rankBonusBonds;
      this.screen = GameScreen.VICTORY;

      // Launch celebratory flares from offshore fleet!
      this.spawnBurst(-16, 12, 36, 0xfacc15, 28, 12);
      this.spawnBurst(14, 12, 36, 0x38bdf8, 28, 12);
      this.spawnBurst(0, 14, 24, 0x4ade80, 24, 10);

      this.callbacks.onRunEnded({
        victory: true,
        theaterId: this.theaterId,
        dayReached: this.day,
        kills: this.kills,
        peakCombo: this.peakCombo,
        warBondsEarned: this.warBondsEarned,
        grade,
      });
      this.emitHud(true);
      return;
    }

    // Advance to Dawn
    this.day += 1;
    this.phase = DayPhase.DAY;
    this.phaseTimer = DAY_DURATION;
    this.audio.setMusicMood('day');
    this.audio.playPhaseKlaxon(false);

    let depotSupplies = 0;
    let depotMunitions = 0;
    this.structures.forEach((s) => {
      if (s.type === StructureType.AMMO_DEPOT) {
        depotSupplies += 55 * s.level;
        depotMunitions += 25 * s.level;
      }
    });
    const baseSup = 100 + this.day * 22 + depotSupplies;
    const baseMun = 38 + this.day * 10 + depotMunitions;
    this.supplies += baseSup;
    this.munitions += baseMun;
    this.spawnPopup(0, 4.4, 0, `+${baseSup} SUP · +${baseMun} MUN`, 'supply');

    this.hqHp = Math.min(this.hqMaxHp, this.hqHp + 120);
    this.units.forEach((u) => {
      if (u.unlocked) {
        u.alive = true;
        u.hp = u.maxHp;
        u.respawnTimer = 0;
        u.group.visible = true;
      }
    });

    if (this.day === 3) {
      this.units.forEach((u) => {
        if (u.isVehicle && !u.unlocked) {
          u.unlocked = true;
          u.alive = true;
          u.hp = u.maxHp;
          u.group.visible = true;
          this.spawnBurst(u.pos.x, 1.5, u.pos.z, 0x38bdf8, 14, 6);
        }
      });
    }

    this.spawnDayCrates();
    this.spawnHazardBarrels();
    const mod = getCurriculumForDay(this.day);
    this.pushRadio(
      'Carrier Ops',
      'ops',
      'victory',
      `Dawn Day ${this.day} — ${mod.code}: ${mod.title}! +${baseSup} Sup / +${baseMun} Mun.`,
      'success'
    );
    this.emitHud(true);
  }

  private spawnDayCrates(): void {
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
        spawnAnim: 1.0,
      });
      this.cratesSpawned += 1;
    });
  }

  private spawnHazardBarrels(): void {
    this.barrels.forEach((b) => this.entityGroup.remove(b.group));
    this.barrels = [];

    // Strategic kill-zone red explosive barrels along approach lanes
    const barrelSpots: [number, number][] = [
      [-2.2, -18.5],
      [2.6, -21.5],
      [-18.5, -1.5],
      [18.5, 1.5],
      [0, 19.5],
    ];
    barrelSpots.forEach(([bx, bz], idx) => {
      const group = buildExplosiveBarrelModel(this.textures);
      group.position.set(bx, 0.04, bz);
      this.entityGroup.add(group);
      this.barrels.push({
        id: `barrel_${this.day}_${idx}`,
        pos: new THREE.Vector3(bx, 0, bz),
        hp: 35,
        spawnAnim: 1.0,
        group,
      });
    });
  }

  private detonateBarrel(barrel: ExplosiveBarrelEntity): void {
    const idx = this.barrels.indexOf(barrel);
    if (idx === -1) return;
    this.barrels.splice(idx, 1);
    this.entityGroup.remove(barrel.group);

    const bx = barrel.pos.x;
    const bz = barrel.pos.z;
    this.audio.playExplosion('heavy');
    this.camCtrl.addShake(0.85);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.05);
    this.flashMuzzleLight(bx, 2.2, bz, 0xff5a1f, 9);
    this.spawnShockwave(bx, bz, 7.2, 0xf97316);
    this.spawnBurst(bx, 1.2, bz, 0xf97316, 28, 10.5);
    this.spawnBurst(bx, 1.4, bz, 0xfef08a, 14, 6.2);
    this.spawnScorchDecal(bx, bz);
    this.spawnPopup(bx, 2.8, bz, 'BARREL BOOM!', 'blast');

    // Damage all nearby zombies and credit barrel kills
    const blastRadius = 7.6;
    const blastDmg = 285 * (1 + (this.day - 1) * 0.15);
    let killedHere = 0;
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      const d = Math.hypot(z.pos.x - bx, z.pos.z - bz);
      if (d <= blastRadius) {
        const beforeAlive = this.zombies.length;
        this.damageZombie(z, blastDmg * (1 - (d / blastRadius) * 0.35), undefined, true);
        if (this.zombies.length < beforeAlive) killedHere++;
      }
    }
    this.barrelKills += killedHere;

    // Chain-reaction detonate adjacent fuel barrels!
    const chainTargets = this.barrels.filter(
      (other) => Math.hypot(other.pos.x - bx, other.pos.z - bz) < 8.2
    );
    chainTargets.forEach((other) => this.detonateBarrel(other));

    if (killedHere >= 3) {
      this.pushRadio(
        'Cpl. Brooks',
        'brooks',
        'victory',
        `Direct barrel hit! Cleared ${killedHere} hostiles in one blast!`,
        'success'
      );
    }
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
    if (gx === 0 && gz === 0) return false;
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
          'Spc. Vance',
          'vance',
          'alert',
          `Need ${spec.costSupplies} Sup / ${spec.costMunitions} Mun for ${spec.shortName}.`,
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
      spawnAnim: free ? 0 : 1.0,
      recoil: 0,
      group: built.group,
      handles: built.handles,
    });

    if (!free) {
      this.audio.playBuild();
      this.spawnBurst(x, 0.8, z, 0xe8d9b5, 12, 4.8);
      this.spawnShockwave(x, z, 2.4, 0xf59e0b);
      this.emitHud(true);
    }
    return true;
  }

  private triggerFireSupport(type: FireSupportType, target: THREE.Vector3): void {
    const spec = FIRE_SUPPORT_CATALOG[type];
    if (this.munitions < spec.costMunitions || this.fireSupportCooldowns[type] > 0) return;

    this.munitions -= spec.costMunitions;
    const commsCount = this.structures.filter((s) => s.type === StructureType.COMMS_RELAY).length;
    const cdMult = Math.max(
      0.38,
      1 - commsCount * 0.22 - this.meta.navalGunneryLevel * 0.12
    );
    this.fireSupportCooldowns[type] = spec.cooldown * cdMult;
    this.selectedFireSupport = null;

    const ringGeo = new THREE.RingGeometry(spec.radius - 0.5, spec.radius, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.78,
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
      timer: 1.35,
      impacted: false,
      ringMesh,
    };

    if (type === FireSupportType.AIR_STRIKE || type === FireSupportType.NAPALM_RUN) {
      // Launch F/A-18 straight from offshore USS Valor carrier deck!
      const jet = buildStrikeJetModel();
      const startPos = this.carrierLaunchPos.clone().add(new THREE.Vector3(0, 7, 0));
      const dir = new THREE.Vector3(
        target.x - startPos.x,
        0,
        target.z - startPos.z
      ).normalize();
      jet.position.copy(startPos);
      jet.lookAt(target.x + dir.x * 40, startPos.y + 3, target.z + dir.z * 40);
      this.fxGroup.add(jet);
      active.jetGroup = jet;
      active.jetDir = dir;
      this.audio.playJetFlyover();
      this.pushRadio(
        'Viper Flight',
        'pilot',
        'alert',
        `Launched off USS Valor! ${spec.shortName} hot on target!`,
        'support'
      );
    } else {
      this.audio.playExplosion('medium');
      this.flashMuzzleLight(
        this.destroyerMuzzlePos.x,
        this.destroyerMuzzlePos.y + 1,
        this.destroyerMuzzlePos.z,
        0xffa500,
        8
      );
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
          spec.damage * 0.48 * dmgMult,
          spec.radius * 0.6,
          false,
          16
        );
      }
      this.pushRadio(
        'USS Arleigh Burke',
        'ops',
        'alert',
        '5-inch Naval Battery shot out! Four shells splashing!',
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
    // Animate ocean vertex swells, shoreline surf, clouds, HQ flag & radar across all screens
    this.updateDioramaAtmosphere(dt, elapsed);

    if (this.screen === GameScreen.TITLE) {
      this.titleOrbitAngle += dt * 0.14;
      const r = 34;
      this.camera.position.set(
        Math.sin(this.titleOrbitAngle) * r,
        18.2 + Math.sin(elapsed * 0.45) * 1.2,
        Math.cos(this.titleOrbitAngle) * r + 6
      );
      this.camera.lookAt(0, 1.8, 4);
      this.updateDayNightLighting(0.08, 0.15, dt);
      return;
    }

    if (this.screen !== GameScreen.PLAYING) {
      return;
    }

    // Smoothly interpolate Tactical Slow-Mo timeScale while keeping camera/UI at full 1.0x!
    const desiredScale = this.slowMoActive ? 0.25 : 1.0;
    this.timeScale = THREE.MathUtils.damp(this.timeScale, desiredScale, 12, dt);
    const simDt = dt * this.timeScale;

    // Hitstop micro-freeze for heavy explosions
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    // Muzzle/blast dynamic point-light decay
    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer -= dt;
      this.muzzleLight.intensity = Math.max(0, (this.muzzleLightTimer / 0.12) * 7.5);
    } else {
      this.muzzleLight.intensity = 0;
    }

    // Radio alert fade
    if (this.radioAlertTimer > 0) {
      this.radioAlertTimer -= dt;
      if (this.radioAlert && this.radioAlertTimer < 2.2) {
        this.radioAlert.talking = false;
      }
      if (this.radioAlertTimer <= 0) {
        this.radioAlert = null;
      }
    }

    // Combo streak decay
    if (this.comboTimer > 0) {
      this.comboTimer -= simDt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
      }
    }

    // Fire support cooldowns
    (Object.keys(this.fireSupportCooldowns) as FireSupportType[]).forEach((k) => {
      if (this.fireSupportCooldowns[k] > 0) {
        this.fireSupportCooldowns[k] = Math.max(0, this.fireSupportCooldowns[k] - simDt);
      }
    });

    // Day / Golden Dusk / Night Lighting + Storm Lightning
    const targetNight = this.phase === DayPhase.NIGHT ? 1.0 : 0.0;
    const isGoldenDusk = this.phase === DayPhase.DAY && this.phaseTimer <= 12;
    const targetDusk = isGoldenDusk ? 1.0 - this.phaseTimer / 12 : 0.0;
    if (isGoldenDusk && this.weather === WeatherType.CLEAR) {
      this.weather = WeatherType.DUSK;
    }
    this.updateDayNightLighting(targetNight, targetDusk, dt);

    if (this.weather === WeatherType.STORM) {
      this.updateRainAndLightning(simDt, dt);
    }

    if (this.phase === DayPhase.DAY) {
      this.phaseTimer -= simDt;
      if (this.phaseTimer <= 0) {
        this.beginNightPhase(0);
      }
    } else {
      if (this.waveQueue.length > 0) {
        this.spawnTimer -= simDt;
        if (this.spawnTimer <= 0) {
          const zType = this.waveQueue.shift()!;
          this.spawnZombie(zType);
          const pace = Math.max(0.45, 1.42 - this.day * 0.14);
          this.spawnTimer = pace * (0.7 + Math.random() * 0.6);
        }
      } else if (this.zombies.length === 0) {
        this.completeNightAndAdvanceDay();
      }
    }

    this.updateUnits(simDt, elapsed);
    this.updateStructures(simDt, elapsed);
    this.updateZombies(simDt, elapsed);
    this.updateBarrels(simDt);
    this.updateProjectiles(simDt);
    this.updateActiveFireSupports(simDt);
    this.updateCrates(simDt, elapsed);
    this.updateParticles(simDt);
    this.updateShockwaves(simDt);
    this.updateFloatingPopups(dt);
    this.updateCamera(dt);

    if (this.waypointPulse > 0) {
      this.waypointPulse -= dt;
      const s = 1 + (1 - Math.max(0, this.waypointPulse)) * 0.7;
      this.waypointMesh.scale.setScalar(s);
      if (this.waypointPulse <= 0) this.waypointMesh.visible = false;
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.085) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private updateDioramaAtmosphere(dt: number, elapsed: number): void {
    // Rolling coastal ocean normals & realistic wave swell displacement
    this.textures.oceanPixel.offset.y = -(elapsed * 0.06) % 1;
    this.textures.oceanPixel.offset.x = Math.sin(elapsed * 0.3) * 0.03;
    this.textures.waterNormal.offset.y = -(elapsed * 0.09) % 1;
    this.textures.waterNormal.offset.x = (elapsed * 0.035) % 1;

    if (this.oceanMesh && this.oceanBaseY) {
      const posAttr = this.oceanMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const wave = Math.sin(vx * 0.07 + elapsed * 1.45) * 0.22 + Math.cos(vz * 0.13 + elapsed * 1.1) * 0.16;
        posAttr.setY(i, this.oceanBaseY[i] + wave);
      }
      posAttr.needsUpdate = true;
    }

    if (this.surfFoamMesh) {
      this.surfFoamMesh.position.z = 27.6 + Math.sin(elapsed * 1.7) * 0.55;
      (this.surfFoamMesh.material as THREE.MeshBasicMaterial).opacity =
        0.26 + Math.sin(elapsed * 1.7) * 0.12;
    }

    if (this.fleetGroup) {
      this.fleetGroup.position.y = Math.sin(elapsed * 1.05) * 0.24;
      this.fleetGroup.rotation.z = Math.sin(elapsed * 0.65) * 0.008;
    }

    if (this.hqModel?.handles.radar) {
      this.hqModel.handles.radar.rotation.y += dt * 1.35;
    }
    if (this.hqModel?.handles.flagMesh) {
      const fPos = this.hqModel.handles.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fPos.count; i++) {
        const fx = fPos.getX(i);
        const factor = (fx + 0.725) / 1.45;
        fPos.setZ(i, Math.sin(elapsed * 6.0 + fx * 3.5) * 0.13 * factor);
      }
      fPos.needsUpdate = true;
    }

    // Drift soft cumulus clouds lazily overhead
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.x > 105) c.x = -105;
      _v1.set(c.x, c.y, c.z);
      _scaleVec.set(c.sx, c.sy, c.sz);
      _mat4.compose(_v1, _quat.identity(), _scaleVec);
      this.cloudMesh.setMatrixAt(i, _mat4);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  private updateRainAndLightning(simDt: number, dt: number): void {
    for (let i = 0; i < this.rainDrops.length; i++) {
      const r = this.rainDrops[i];
      r.y -= r.speed * simDt;
      r.x -= 4.2 * simDt;
      if (r.y < 0.2) {
        r.y = 24 + Math.random() * 6;
        r.x = (Math.random() - 0.5) * 76;
        r.z = (Math.random() - 0.5) * 72;
      }
      _v1.set(r.x, r.y, r.z);
      _quat.setFromAxisAngle(_v2.set(0, 0, 1), 0.16);
      _scaleVec.set(1, 1, 1);
      _mat4.compose(_v1, _quat, _scaleVec);
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 7 + Math.random() * 9;
      this.lightningFlash = 1.0;
      this.audio.playThunder();
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
    }
  }

  private updateDayNightLighting(targetNight: number, targetDusk: number, dt: number): void {
    this.nightMix = THREE.MathUtils.damp(this.nightMix, targetNight, 1.9, dt);
    this.duskMix = THREE.MathUtils.damp(this.duskMix, targetDusk, 2.2, dt);

    // Horizon / Fog color: Coastal Day -> Golden Dusk -> Deep Moonlit Night
    _colorA.setHex(this.theater.fogDay);
    if (this.duskMix > 0.01) {
      _colorB.setHex(this.theater.fogDusk);
      _colorA.lerp(_colorB, this.duskMix * (1 - this.nightMix));
    }
    _colorB.setHex(this.theater.fogNight);
    _colorA.lerp(_colorB, this.nightMix);
    if (this.lightningFlash > 0) {
      _colorA.lerp(_colorB.setHex(0xcbdcf0), this.lightningFlash * 0.42);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_colorA);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_colorA);
      this.scene.fog.density = THREE.MathUtils.lerp(0.0062, 0.0115, this.nightMix);
    }

    // Update procedural atmospheric sky dome uniforms
    if (this.skyMat) {
      (this.skyMat.uniforms.uHorizonColor.value as THREE.Color).copy(_colorA);
      const topCol = this.skyMat.uniforms.uTopColor.value as THREE.Color;
      topCol.setHex(0x2f5e8f);
      if (this.duskMix > 0.01) {
        topCol.lerp(_colorB.setHex(0x3a3254), this.duskMix * (1 - this.nightMix));
      }
      topCol.lerp(_colorB.setHex(0x050b18), this.nightMix);
      this.skyMat.uniforms.uNightMix.value = this.nightMix;

      const sunCol = this.skyMat.uniforms.uSunColor.value as THREE.Color;
      sunCol.setHex(0xfff1d6);
      if (this.duskMix > 0.01) {
        sunCol.lerp(_colorB.setHex(0xff8c4a), this.duskMix * (1 - this.nightMix));
      }
      sunCol.lerp(_colorB.setHex(0x88b4e6), this.nightMix);
    }

    // Cloud tint matches time of day
    if (this.cloudMesh) {
      const cMat = this.cloudMesh.material as THREE.MeshStandardMaterial;
      cMat.color.setHex(0xeaf0f6);
      if (this.duskMix > 0.01) {
        cMat.color.lerp(_colorB.setHex(0xd49678), this.duskMix * (1 - this.nightMix));
      }
      cMat.color.lerp(_colorB.setHex(0x273549), this.nightMix);
    }

    // Sun -> Warm Sunset -> Crisp Moonlight
    _colorA.setHex(0xffecd2);
    if (this.duskMix > 0.01) {
      _colorB.setHex(0xff9452);
      _colorA.lerp(_colorB, this.duskMix * (1 - this.nightMix));
    }
    _colorB.setHex(0x7ca2d4);
    this.sunLight.color.copy(_colorA.lerp(_colorB, this.nightMix));
    this.sunLight.intensity =
      THREE.MathUtils.lerp(1.95, 0.82, this.nightMix) + this.lightningFlash * 2.1;

    this.hemiLight.intensity =
      THREE.MathUtils.lerp(0.85, 0.44, this.nightMix) + this.lightningFlash * 0.75;
    this.rimLight.intensity = THREE.MathUtils.lerp(0.45, 0.78, this.nightMix);
  }

  private spawnZombie(type: ZombieType): void {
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
      sx = (Math.random() - 0.5) * 26;
      sz = 27 + Math.random() * 4;
    }

    const diff = this.theater.difficultyScale * (1 + (this.day - 1) * 0.21);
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
      hp = 295;
      speed = 2.2;
      damage = 42;
      attackRange = 2.1;
    } else if (type === ZombieType.PACK_ALPHA) {
      hp = 820;
      speed = 2.85;
      damage = 64;
      attackRange = 2.5;
      this.audio.setMusicMood('boss');
      this.pushRadio(
        'Sgt. Kova',
        'kova',
        'alert',
        'PACK ALPHA sighted on thermal! Illuminate it and pour on everything!',
        'warning'
      );
    }

    const built = buildZombieModel(type, this.textures);
    built.group.position.set(sx, 0, sz);

    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.15),
      new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide })
    );
    barBg.position.set(0, 2.32, 0);
    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.1),
      new THREE.MeshBasicMaterial({
        color: type === ZombieType.PACK_ALPHA ? 0xf43f5e : 0xef4444,
        side: THREE.DoubleSide,
      })
    );
    barFill.position.set(0, 2.32, 0.01);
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
      spawnAnim: 1.0,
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
          this.spawnBurst(u.pos.x, 1.0, u.pos.z, 0x4ade80, 12, 4.5);
          this.spawnPopup(u.pos.x, 2.2, u.pos.z, 'DEPLOYED!', 'heal');
          this.pushRadio(u.callsign, u.portrait, 'victory', 'Back on my feet and ready!', 'success');
        }
        continue;
      }

      if (u.fireCooldown > 0) u.fireCooldown -= dt;
      if (u.abilityCooldown > 0) u.abilityCooldown = Math.max(0, u.abilityCooldown - dt);

      // Spring barrel recoil recovery
      if (u.recoil > 0) {
        u.recoil = Math.max(0, u.recoil - dt * 5.2);
        if (u.handles.recoilGroup) {
          u.handles.recoilGroup.position.z = -u.recoil * 0.42;
        }
      }

      if (hasMedTent && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + dt * 6.5);
      }

      if (u.role === UnitRole.GUNSHIP) {
        if (u.handles.rotorMain) u.handles.rotorMain.rotation.y += dt * 26;
        if (u.handles.rotorTail) u.handles.rotorTail.rotation.x += dt * 34;
        u.pos.y = 6.6 + Math.sin(elapsed * 3.2) * 0.28;
      }
      if (u.role === UnitRole.PATROL_BOAT) {
        u.pos.y = 0.08 + Math.sin(elapsed * 2.6 + u.pos.x * 0.2) * 0.16;
        if (u.handles.radar) u.handles.radar.rotation.y += dt * 3.2;
      }

      const isDirectControlled =
        this.cameraMode === CameraControlMode.DIRECT && this.selectedUnitId === u.id;

      let moving = false;

      if (isDirectControlled) {
        // Direct control responds briskly even in Tactical Slow-Mo!
        const moveDt = Math.max(dt, dt / Math.max(0.45, this.timeScale));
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
          const activeYaw = this.camCtrl.getActiveYaw(true);
          const cos = Math.cos(activeYaw);
          const sin = Math.sin(activeYaw);
          const wx = ix * cos + iz * sin;
          const wz = -ix * sin + iz * cos;
          u.pos.x += wx * u.moveSpeed * moveDt;
          u.pos.z += wz * u.moveSpeed * moveDt;
          u.waypoint = null;
        }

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

        // Keep aim reticle locked under cursor every frame even while moving or orbiting camera
        if (this.hasPointerPos) {
          this.refreshMouseWorldFromNdc();
        }

        const dx = this.mouseWorld.x - u.pos.x;
        const dz = this.mouseWorld.z - u.pos.z;
        const aimYaw = Math.atan2(dx, dz);
        u.yaw = this.dampAngle(u.yaw, aimYaw, 18, moveDt);

        this.directReticleMesh.visible = true;
        this.directReticleMesh.position.set(this.mouseWorld.x, 0.18, this.mouseWorld.z);
        this.directReticleMesh.rotation.z = elapsed * 2.6;

        if (this.mouseDownLeft && !this.leftAltOrbit && u.fireCooldown <= 0) {
          this.fireUnitWeapon(u, this.mouseWorld, true);
        }
      } else {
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
          u.stridePhase += dt * 13.5;
          u.handles.leftLeg.rotation.x = Math.sin(u.stridePhase) * 0.58;
          u.handles.rightLeg.rotation.x = -Math.sin(u.stridePhase) * 0.58;
          u.group.position.y = Math.abs(Math.sin(u.stridePhase)) * 0.1;
        } else {
          u.handles.leftLeg.rotation.x *= 0.85;
          u.handles.rightLeg.rotation.x *= 0.85;
          u.group.position.y = 0;
        }
      }

      u.selectionRing.visible = this.selectedUnitId === u.id;
      u.selectionRing.position.set(u.pos.x, 0.12, u.pos.z);
    }
  }

  private fireUnitWeapon(u: UnitEntity, targetPos: THREE.Vector3, isManual: boolean): void {
    u.fireCooldown = 1 / u.fireRate;
    u.recoil = u.role === UnitRole.IFV_TANK ? 0.95 : u.role === UnitRole.BREACHER ? 0.65 : 0.35;
    const dmg = Math.round(u.damage * (isManual ? 1.28 : 1.0));

    let mx = u.pos.x;
    let my = u.pos.y + 1.0;
    let mz = u.pos.z;
    if (u.handles.muzzlePoint) {
      u.handles.muzzlePoint.getWorldPosition(_v2);
      mx = _v2.x;
      my = _v2.y;
      mz = _v2.z;
    }

    if (isManual || u.isVehicle) {
      this.flashMuzzleLight(mx, my, mz, 0xfef08a, u.isVehicle ? 5 : 3);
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
          Math.round(dmg * 0.56),
          0,
          false,
          0
        );
      }
    } else if (u.role === UnitRole.IFV_TANK) {
      this.audio.playGunshot('cannon');
      this.fireProjectile(mx, my, mz, targetPos.x, 0.8, targetPos.z, 40, dmg, 2.3, false, 0);
    } else {
      const style =
        u.role === UnitRole.MARKSMAN
          ? 'sniper'
          : u.role === UnitRole.ENGINEER ||
            u.role === UnitRole.GUNSHIP ||
            u.role === UnitRole.PATROL_BOAT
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

    this.spawnBurst(mx, my, mz, 0xfef08a, 2, 3.4);
  }

  private updateStructures(dt: number, elapsed: number): void {
    for (const s of this.structures) {
      const spec = STRUCTURE_CATALOG[s.type];
      if (s.fireCooldown > 0) s.fireCooldown -= dt;

      // Nintendo elastic squash-and-stretch build pop!
      if (s.spawnAnim > 0) {
        s.spawnAnim = Math.max(0, s.spawnAnim - dt * 3.4);
        const w = Math.sin(s.spawnAnim * Math.PI * 2.5) * s.spawnAnim * 0.24;
        s.group.scale.set(1 + w, 1 - w * 1.15, 1 + w);
      } else {
        s.group.scale.set(1, 1, 1);
      }

      // Spring barrel recoil recovery
      if (s.recoil > 0) {
        s.recoil = Math.max(0, s.recoil - dt * 6.0);
        if (s.handles.recoilGroup) {
          s.handles.recoilGroup.position.z = -s.recoil * 0.36;
        }
      }

      if (s.handles.radar) {
        s.handles.radar.rotation.y += dt * 1.9;
      }

      if (s.type === StructureType.AMMO_DEPOT) {
        for (const other of this.structures) {
          if (other.hp < other.maxHp && other.group.position.distanceTo(s.group.position) <= spec.range) {
            other.hp = Math.min(other.maxHp, other.hp + dt * 4.8 * s.level);
          }
        }
      }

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
          mat.opacity = THREE.MathUtils.lerp(0.06, 0.26, this.nightMix);
        }
        for (const z of this.zombies) {
          if (z.pos.distanceTo(s.group.position) <= spec.range) {
            z.litTimer = 1.25;
          }
        }
        continue;
      }

      if (s.type === StructureType.RAZOR_WIRE) {
        for (const z of this.zombies) {
          if (z.pos.distanceTo(s.group.position) <= spec.range) {
            z.slowTimer = 0.65;
            if (s.fireCooldown <= 0) {
              this.damageZombie(z, spec.damage * (1 + (s.level - 1) * 0.45), s);
            }
          }
        }
        if (s.fireCooldown <= 0) s.fireCooldown = 1 / spec.fireRate;
        continue;
      }

      if (s.type === StructureType.HMG_BUNKER || s.type === StructureType.MORTAR_PIT) {
        const range = spec.range * (1 + (s.level - 1) * 0.12);
        const target = this.findNearestZombie(s.group.position, range);
        if (target) {
          const aimYaw = Math.atan2(
            target.pos.x - s.group.position.x,
            target.pos.z - s.group.position.z
          );
          if (s.handles.turret) {
            s.handles.turret.rotation.y = this.dampAngle(s.handles.turret.rotation.y, aimYaw, 9.5, dt);
          }
          if (s.fireCooldown <= 0) {
            const rate = spec.fireRate * (1 + (s.level - 1) * 0.22);
            s.fireCooldown = 1 / rate;
            s.recoil = s.type === StructureType.MORTAR_PIT ? 1.0 : 0.48;
            const dmg = Math.round(spec.damage * (1 + (s.level - 1) * 0.42));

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
              this.spawnBurst(mx, my, mz, 0xfef08a, 2, 3.2);
            } else {
              this.audio.playGunshot('mortar');
              this.flashMuzzleLight(mx, my, mz, 0xff9f1c, 5);
              this.fireProjectile(mx, my, mz, target.pos.x, 0.3, target.pos.z, 19.5, dmg, 4.7, false, 16, s);
              this.spawnBurst(mx, my, mz, 0xe2e8f0, 6, 4.5);
            }
          }
        }
      }
    }
  }

  private updateBarrels(dt: number): void {
    for (const b of this.barrels) {
      if (b.spawnAnim > 0) {
        b.spawnAnim = Math.max(0, b.spawnAnim - dt * 3.5);
        const w = Math.sin(b.spawnAnim * Math.PI * 2.5) * b.spawnAnim * 0.22;
        b.group.scale.set(1 + w, 1 - w, 1 + w);
      } else {
        b.group.scale.set(1, 1, 1);
      }
    }
  }

  private updateZombies(dt: number, elapsed: number): void {
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (z.attackCooldown > 0) z.attackCooldown -= dt;
      if (z.slowTimer > 0) z.slowTimer -= dt;
      if (z.litTimer > 0) z.litTimer -= dt;

      if (z.hitFlash > 0) {
        z.hitFlash -= dt;
        const emissiveVal = z.hitFlash > 0 ? 0.65 : 0;
        z.handles.hitMeshes.forEach((m) => {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat && mat.emissive && mat.emissiveIntensity < 1.2) {
            mat.emissive.setHex(z.hitFlash > 0 ? 0xffffff : 0x000000);
            mat.emissiveIntensity = emissiveVal;
          }
        });
      }

      z.hpBarFill.parent?.children.forEach((c) => {
        if (c === z.hpBarFill || (c instanceof THREE.Mesh && c.position.y > 2.15)) {
          c.quaternion.copy(this.camera.quaternion);
        }
      });
      const ratio = Math.max(0.01, z.hp / z.maxHp);
      z.hpBarFill.scale.x = ratio;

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
        if (z.attackCooldown <= 0) {
          z.windupTimer += dt;
          if (z.handles.leftArm && z.handles.rightArm) {
            const lift = Math.sin(z.windupTimer * 12) * 0.85;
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
          z.handles.leftLeg.rotation.x = Math.sin(z.stridePhase) * 0.62;
          z.handles.rightLeg.rotation.x = -Math.sin(z.stridePhase) * 0.62;
        }
        z.group.position.y = Math.abs(Math.sin(z.stridePhase)) * 0.14;
      }

      if (z.type === ZombieType.PACK_ALPHA) {
        z.group.scale.setScalar(1.95 + Math.sin(elapsed * 4.2) * 0.05);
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
      this.camCtrl.addShake(0.35);
      if (this.hqHp <= 0) {
        this.triggerGameOver();
      }
    } else if (kind === 'structure' && structure) {
      structure.hp -= dmg;
      if (structure.hp <= 0) {
        this.audio.playExplosion('small');
        this.spawnBurst(structure.group.position.x, 1.0, structure.group.position.z, 0xf97316, 15, 5.8);
        this.spawnShockwave(structure.group.position.x, structure.group.position.z, 3.2, 0xef4444);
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
        this.pushRadio(
          'Field Med',
          'ops',
          'alert',
          `${unit.callsign} downed! Patching up at Med Station.`,
          'warning'
        );
      }
    }
  }

  private triggerGameOver(): void {
    if (this.screen === GameScreen.GAME_OVER) return;
    this.slowMoActive = false;
    this.timeScale = 1.0;
    this.audio.setSlowMoFilter(false);
    this.audio.setMusicMood('silent');
    this.screen = GameScreen.GAME_OVER;
    this.audio.playExplosion('heavy');
    this.camCtrl.addShake(1.15);
    this.spawnBurst(0, 2.2, 0, 0xf97316, 38, 9.5);
    this.spawnShockwave(0, 0, 10, 0xef4444);

    const grade = computeMissionGrade({
      hqHp: 0,
      hqMaxHp: this.hqMaxHp,
      cratesCollected: this.cratesCollected,
      cratesSpawned: this.cratesSpawned,
      peakCombo: this.peakCombo,
      barrelKills: this.barrelKills,
      victory: false,
    });
    this.lastGrade = grade;

    this.callbacks.onRunEnded({
      victory: false,
      theaterId: this.theaterId,
      dayReached: this.day,
      kills: this.kills,
      peakCombo: this.peakCombo,
      warBondsEarned: this.warBondsEarned,
      grade,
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
    const flightTime = Math.max(0.14, horizDist / speed);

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

    this.projectiles.push({
      pos: new THREE.Vector3(sx, sy, sz),
      vel: new THREE.Vector3(vx, vy, vz),
      fromEnemy,
      damage,
      splashRadius,
      gravity,
      life: flightTime + 0.45,
      mesh,
      owner: ownerStructure,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      let hit = false;

      if (!p.fromEnemy) {
        if (p.splashRadius <= 0) {
          // Check interactive explosive red barrels first!
          for (const b of this.barrels) {
            if (Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 1.15) {
              b.hp -= p.damage;
              this.spawnBurst(b.pos.x, 1.0, b.pos.z, 0xfacc15, 4, 3.5);
              hit = true;
              if (b.hp <= 0) {
                this.detonateBarrel(b);
              }
              break;
            }
          }
          if (!hit) {
            for (const z of this.zombies) {
              if (
                Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z) <
                (z.type === ZombieType.PACK_ALPHA ? 1.65 : 1.0)
              ) {
                this.damageZombie(z, p.damage, p.owner);
                hit = true;
                break;
              }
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
        if (p.pos.y <= 0.25) {
          hit = true;
          this.spawnBurst(p.pos.x, 0.4, p.pos.z, 0xa3e635, 10, 4.2);
          if (Math.hypot(p.pos.x, p.pos.z) < 3.6) {
            this.applyEnemyMeleeDamage('hq', null, null, p.damage, 0, 0);
          } else {
            const hitStruct = this.structures.find(
              (s) => Math.hypot(s.group.position.x - p.pos.x, s.group.position.z - p.pos.z) < 2.8
            );
            if (hitStruct) {
              this.applyEnemyMeleeDamage(
                'structure',
                hitStruct,
                null,
                p.damage,
                hitStruct.group.position.x,
                hitStruct.group.position.z
              );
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
    const heavy = radius >= 5.2;
    this.audio.playExplosion(heavy ? 'heavy' : 'medium');
    this.camCtrl.addShake(heavy ? 0.78 : 0.34);
    if (heavy) this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
    this.flashMuzzleLight(x, 2.0, z, 0xff7b29, heavy ? 8 : 5);
    this.spawnShockwave(x, z, radius, 0xf97316);
    this.spawnBurst(x, 0.85, z, 0xf97316, heavy ? 28 : 15, heavy ? 9.8 : 6.4);
    this.spawnBurst(x, 1.15, z, 0xfef08a, heavy ? 12 : 6, 5.2);

    // Check if splash sets off any nearby fuel barrels!
    const hitBarrels = this.barrels.filter(
      (b) => Math.hypot(b.pos.x - x, b.pos.z - z) <= radius + 0.6
    );
    hitBarrels.forEach((b) => this.detonateBarrel(b));

    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zom = this.zombies[i];
      const d = Math.hypot(zom.pos.x - x, zom.pos.z - z);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.42;
        this.damageZombie(zom, damage * falloff, owner, heavy);
      }
    }
  }

  private damageZombie(
    z: ZombieEntity,
    rawDmg: number,
    owner?: StructureEntity,
    isHeavyBlast = false
  ): void {
    const isLitCrit = z.litTimer > 0;
    const totalDmg = Math.round(rawDmg * (isLitCrit ? 1.35 : 1.0));
    z.hp -= totalDmg;
    z.hitFlash = 0.095;

    // Floating damage popup (skip tiny tick noise to keep screen crisp)
    if (totalDmg >= 16 || isLitCrit || isHeavyBlast) {
      this.spawnPopup(
        z.pos.x + (Math.random() - 0.5) * 0.7,
        2.1,
        z.pos.z,
        isLitCrit ? `${totalDmg}!` : `${totalDmg}`,
        isLitCrit ? 'crit' : isHeavyBlast ? 'blast' : 'hit'
      );
    }

    if (z.hp <= 0) {
      const idx = this.zombies.indexOf(z);
      if (idx === -1) return;
      this.zombies.splice(idx, 1);
      this.entityGroup.remove(z.group);
      this.kills += 1;
      if (owner) owner.kills += 1;

      // Update Combo Streak!
      this.comboCount += 1;
      this.comboTimer = 4.6;
      if (this.comboCount > this.peakCombo) this.peakCombo = this.comboCount;
      if (this.comboCount >= 5 && this.comboCount % 5 === 0) {
        this.audio.playComboChime(this.comboCount);
        const streakBonus = Math.min(45, 10 + this.comboCount);
        this.supplies += streakBonus;
        this.spawnPopup(z.pos.x, 3.0, z.pos.z, `${this.comboCount}x STREAK +${streakBonus}S`, 'supply');
      }

      const rewardSup =
        z.type === ZombieType.PACK_ALPHA
          ? 75
          : z.type === ZombieType.BREACHER
          ? 26
          : z.type === ZombieType.SPITTER
          ? 15
          : 10;
      const rewardMun =
        z.type === ZombieType.PACK_ALPHA ? 40 : z.type === ZombieType.BREACHER ? 12 : 3;
      this.supplies += rewardSup;
      this.munitions += rewardMun;

      if (z.type === ZombieType.PACK_ALPHA) {
        this.warBondsEarned += 30;
        this.hitstopTimer = 0.065;
        this.camCtrl.addShake(0.85);
        this.audio.playExplosion('heavy');
        this.spawnShockwave(z.pos.x, z.pos.z, 7.5, 0xf43f5e);
        this.spawnPopup(z.pos.x, 3.6, z.pos.z, 'ALPHA DOWN! +30 BONDS', 'crit');
        this.pushRadio(
          'Pvt. Reyes',
          'reyes',
          'victory',
          'Pack Alpha neutralized! Outstanding combined-arms fire!',
          'success'
        );
        // Revert music back to night theme if no more bosses remain
        if (!this.zombies.some((other) => other.type === ZombieType.PACK_ALPHA)) {
          this.audio.setMusicMood('night');
        }
      }

      this.spawnBurst(z.pos.x, 0.9, z.pos.z, 0x84cc16, 9, 4.8);
    }
  }

  private updateActiveFireSupports(dt: number): void {
    const dmgMult = 1 + this.meta.navalGunneryLevel * 0.15;

    for (let i = this.activeSupports.length - 1; i >= 0; i--) {
      const act = this.activeSupports[i];
      const spec = FIRE_SUPPORT_CATALOG[act.type];

      if (act.jetGroup && act.jetDir) {
        act.jetGroup.position.addScaledVector(act.jetDir, dt * 66);
        if (Math.random() < 0.65) {
          this.spawnBurst(
            act.jetGroup.position.x,
            act.jetGroup.position.y,
            act.jetGroup.position.z,
            0xf97316,
            1,
            2.2
          );
        }
      }

      act.timer -= dt;
      if (!act.impacted && act.timer <= 0) {
        act.impacted = true;
        if (act.type === FireSupportType.AIR_STRIKE) {
          for (let b = 0; b < 3; b++) {
            const ox = (b - 1) * 3.3;
            const oz = (b - 1) * -2.2;
            this.detonateSplash(act.target.x + ox, act.target.z + oz, spec.radius * 0.7, spec.damage * dmgMult);
          }
        } else if (act.type === FireSupportType.NAPALM_RUN) {
          this.detonateSplash(act.target.x, act.target.z, spec.radius, spec.damage * 0.78 * dmgMult);
          act.napalmDuration = 5.6;
          act.napalmTick = 0;
        }
      }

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
              this.damageZombie(z, 36 * dmgMult);
            }
          }
        }
      }

      if (act.impacted && (!act.napalmDuration || act.napalmDuration <= 0) && act.timer < -1.5) {
        this.fxGroup.remove(act.ringMesh);
        if (act.jetGroup) this.fxGroup.remove(act.jetGroup);
        this.activeSupports.splice(i, 1);
      }
    }
  }

  private updateCrates(dt: number, elapsed: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (c.spawnAnim > 0) {
        c.spawnAnim = Math.max(0, c.spawnAnim - dt * 3.0);
        const w = Math.sin(c.spawnAnim * Math.PI * 2.5) * c.spawnAnim * 0.25;
        c.group.scale.set(1 + w, 1 - w, 1 + w);
      } else {
        c.group.scale.set(1, 1, 1);
      }

      c.group.rotation.y = elapsed * 1.0 + c.bobPhase;
      c.group.position.y = 0.08 + Math.sin(elapsed * 2.9 + c.bobPhase) * 0.16;

      const collector = this.units.find(
        (u) => u.unlocked && u.alive && Math.hypot(u.pos.x - c.pos.x, u.pos.z - c.pos.z) < 2.7
      );
      if (collector) {
        this.entityGroup.remove(c.group);
        this.crates.splice(i, 1);
        this.cratesCollected += 1;
        this.supplies += 55;
        this.munitions += 24;
        this.warBondsEarned += 14;
        this.audio.playPickup();
        this.spawnBurst(c.pos.x, 1.0, c.pos.z, 0xfacc15, 16, 6.0);
        this.spawnShockwave(c.pos.x, c.pos.z, 2.8, 0xfacc15);
        this.spawnPopup(c.pos.x, 2.4, c.pos.z, '+55 SUP · +24 MUN', 'supply');
        this.pushRadio(
          collector.callsign,
          collector.portrait,
          'victory',
          'Supply crate secured! +55 Supplies · +24 Munitions · +14 Bonds.',
          'success'
        );
        this.emitHud(true);
      }
    }
  }

  // ==================== VFX & POPUPS ====================

  private flashMuzzleLight(x: number, y: number, z: number, hex: number, intensity: number): void {
    this.muzzleLight.position.set(x, y, z);
    this.muzzleLight.color.setHex(hex);
    this.muzzleLight.intensity = intensity;
    this.muzzleLightTimer = 0.12;
  }

  private spawnShockwave(x: number, z: number, maxRadius: number, hex: number): void {
    if (this.shockwaves.length > 18) return;
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.16, z);
    mesh.scale.setScalar(0.3);
    this.fxGroup.add(mesh);
    this.shockwaves.push({ mesh, life: 0.38, maxLife: 0.38, maxRadius });
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      const t = 1 - Math.max(0, s.life / s.maxLife);
      const radius = 0.4 + t * s.maxRadius;
      s.mesh.scale.setScalar(radius);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8;
      if (s.life <= 0) {
        this.fxGroup.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }
  }

  private spawnScorchDecal(x: number, z: number): void {
    const decal = new THREE.Mesh(this.scorchGeo, this.scorchMat);
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(x, 0.065, z);
    this.fxGroup.add(decal);
  }

  private spawnPopup(
    x: number,
    y: number,
    z: number,
    text: string,
    tone: FloatingPopupHud['tone']
  ): void {
    if (this.floatingPopups.length >= 22) {
      this.floatingPopups.shift();
    }
    this.floatingPopups.push({
      id: this.nextId++,
      pos: new THREE.Vector3(x, y, z),
      text,
      tone,
      life: tone === 'hit' ? 0.65 : 1.05,
      maxLife: tone === 'hit' ? 0.65 : 1.05,
    });
  }

  private updateFloatingPopups(dt: number): void {
    for (let i = this.floatingPopups.length - 1; i >= 0; i--) {
      const fp = this.floatingPopups[i];
      fp.life -= dt;
      fp.pos.y += dt * 1.9;
      if (fp.life <= 0) {
        this.floatingPopups.splice(i, 1);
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
    if (this.particles.length > 200) return;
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
        life: 0.28 + Math.random() * 0.36,
        maxLife: 0.62,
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
    const isDirect = this.cameraMode === CameraControlMode.DIRECT;

    // Q / E rotate smoothly in BOTH Tactical and Direct Control modes
    if (this.keys.has('KeyQ')) this.camCtrl.rotateYawByKeyboard(-1, dt, isDirect);
    if (this.keys.has('KeyE')) this.camCtrl.rotateYawByKeyboard(1, dt, isDirect);

    if (isDirect) {
      const u = this.units.find((x) => x.id === this.selectedUnitId && x.unlocked && x.alive);
      if (u) {
        this.camCtrl.update(this.camera, dt, true, {
          position: u.pos,
          isVehicle: u.isVehicle,
          isGunship: u.role === UnitRole.GUNSHIP,
          aimWorld: this.mouseWorld,
        });
        return;
      }
    }

    let px = 0;
    let pz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) px -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) px += 1;
    this.camCtrl.panByAxis(px, pz, dt);

    this.camCtrl.update(this.camera, dt, false, null);
  }

  // ==================== INPUT & RAYCASTING ====================

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
  }

  private setCanvasCursor(cursor: string): void {
    if (this.currentCursor === cursor) return;
    this.currentCursor = cursor;
    this.renderer.domElement.style.cursor = cursor;
  }

  private resetPointerState(): void {
    this.mouseDownLeft = false;
    this.mouseDownMiddle = false;
    this.mouseDownRight = false;
    this.leftDragging = false;
    this.leftAltOrbit = false;
    this.rightDragging = false;
    this.leftDragDist = 0;
    this.rightDragDist = 0;
    if (this.activeDragPointerId !== null) {
      try {
        this.renderer.domElement.releasePointerCapture(this.activeDragPointerId);
      } catch {
        // Ignore if capture was already released
      }
      this.activeDragPointerId = null;
    }
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.resetPointerState();
    this.setCanvasCursor('default');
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
    this.mouseNdc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.mouseNdc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    this.hasPointerPos = true;
    this.refreshMouseWorldFromNdc();
  }

  private refreshMouseWorldFromNdc(): void {
    this.raycaster.setFromCamera(this.mouseNdc, this.camera);
    this.raycaster.ray.intersectPlane(_groundPlane, this.mouseWorld);
  }

  private updateHoverCursor(): void {
    if (this.screen !== GameScreen.PLAYING) {
      this.setCanvasCursor('default');
      return;
    }
    if (
      this.leftDragging ||
      this.rightDragging ||
      this.mouseDownMiddle ||
      this.leftAltOrbit
    ) {
      this.setCanvasCursor('grabbing');
      return;
    }
    if (this.cameraMode === CameraControlMode.DIRECT || this.selectedFireSupport) {
      this.setCanvasCursor('crosshair');
      return;
    }
    if (this.selectedBuildType) {
      this.setCanvasCursor('cell');
      return;
    }

    const overBarrel = this.barrels.some(
      (b) => Math.hypot(b.pos.x - this.mouseWorld.x, b.pos.z - this.mouseWorld.z) < 1.6
    );
    const overUnit = this.units.some(
      (u) =>
        u.unlocked &&
        u.alive &&
        Math.hypot(u.pos.x - this.mouseWorld.x, u.pos.z - this.mouseWorld.z) <
          (u.isVehicle ? 2.6 : 1.55)
    );
    const overStruct = this.structures.some(
      (s) =>
        Math.hypot(s.group.position.x - this.mouseWorld.x, s.group.position.z - this.mouseWorld.z) <
        2.0
    );
    this.setCanvasCursor(overBarrel || overUnit || overStruct ? 'pointer' : 'grab');
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.screen !== GameScreen.PLAYING) {
      this.setCanvasCursor('default');
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const isDirect = this.cameraMode === CameraControlMode.DIRECT;
    const DRAG_THRESHOLD = 6;

    // 1. Middle-mouse drag: Pan in Tactical, Orbit in Direct Control
    if (this.mouseDownMiddle) {
      if (isDirect) {
        this.camCtrl.orbitByPixels(dx, dy, true);
      } else {
        this.camCtrl.panByPixels(dx, dy, this.container.clientHeight, this.camera.fov);
      }
      this.setCanvasCursor('grabbing');
    }

    // 2. Right-mouse drag: Dual-axis Orbit (Yaw + Pitch) in BOTH Tactical & Direct (Shift+RMB pans in Tactical)
    if (this.mouseDownRight) {
      this.rightDragDist = Math.hypot(e.clientX - this.rightDownX, e.clientY - this.rightDownY);
      if (this.rightDragDist >= DRAG_THRESHOLD) {
        this.rightDragging = true;
      }
      if (this.rightDragging) {
        if (e.shiftKey && !isDirect) {
          this.camCtrl.panByPixels(dx, dy, this.container.clientHeight, this.camera.fov);
        } else {
          this.camCtrl.orbitByPixels(dx, dy, isDirect);
        }
        this.setCanvasCursor('grabbing');
      }
    }

    // 3. Left-mouse drag: 1:1 terrain pan in Tactical (when no build/strike tool), or Alt+LMB orbit
    if (this.mouseDownLeft) {
      if (this.leftAltOrbit) {
        this.camCtrl.orbitByPixels(dx, dy, isDirect);
        this.setCanvasCursor('grabbing');
      } else if (!isDirect && !this.selectedBuildType && !this.selectedFireSupport) {
        this.leftDragDist = Math.hypot(e.clientX - this.leftDownX, e.clientY - this.leftDownY);
        if (this.leftDragDist >= DRAG_THRESHOLD) {
          this.leftDragging = true;
        }
        if (this.leftDragging) {
          this.camCtrl.panByPixels(dx, dy, this.container.clientHeight, this.camera.fov);
          this.setCanvasCursor('grabbing');
        }
      }
    }

    const now = performance.now();
    if (now - this.lastRaycastMs < 16) return;
    this.lastRaycastMs = now;

    this.updateMouseWorld(e.clientX, e.clientY);
    this.updateHoverCursor();

    if (this.selectedBuildType && !isDirect) {
      const cell = this.worldToGrid(this.mouseWorld.x, this.mouseWorld.z);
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
    this.lastPointerY = e.clientY;

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.activeDragPointerId = e.pointerId;
    } catch {
      // Ignore synthetic events
    }

    if (e.button === 1) {
      e.preventDefault();
      this.mouseDownMiddle = true;
      this.setCanvasCursor('grabbing');
      return;
    }

    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.leftDownX = e.clientX;
      this.leftDownY = e.clientY;
      this.leftDragDist = 0;
      this.leftDragging = false;
      this.leftAltOrbit = e.altKey;

      if (this.leftAltOrbit) {
        this.setCanvasCursor('grabbing');
        return;
      }

      if (this.cameraMode === CameraControlMode.DIRECT) return;

      // Placement & fire support respond immediately on press
      if (this.selectedFireSupport) {
        this.triggerFireSupport(this.selectedFireSupport, this.mouseWorld);
        this.rangeCircleMesh.visible = false;
        return;
      }

      if (this.selectedBuildType) {
        const cell = this.worldToGrid(this.mouseWorld.x, this.mouseWorld.z);
        if (cell) {
          this.placeStructureInternal(cell.gx, cell.gz, this.selectedBuildType, false);
        }
        return;
      }
      // Selection / barrel detonation is handled on pointerup if it was a click (not a terrain pan drag)
    } else if (e.button === 2) {
      this.mouseDownRight = true;
      this.rightDownX = e.clientX;
      this.rightDownY = e.clientY;
      this.rightDragDist = 0;
      this.rightDragging = false;
      // Right-click orders / ability are deferred to pointerup so RMB drag cleanly orbits without moving units!
    }
  };

  private handleTacticalLeftClick(): void {
    // Click red fuel barrel in Tactical View to remotely detonate it!
    const clickedBarrel = this.barrels.find(
      (b) => Math.hypot(b.pos.x - this.mouseWorld.x, b.pos.z - this.mouseWorld.z) < 1.65
    );
    if (clickedBarrel) {
      this.detonateBarrel(clickedBarrel);
      return;
    }

    const clickedUnit = this.units.find(
      (u) =>
        u.unlocked &&
        u.alive &&
        Math.hypot(u.pos.x - this.mouseWorld.x, u.pos.z - this.mouseWorld.z) <
          (u.isVehicle ? 2.6 : 1.55)
    );
    if (clickedUnit) {
      this.selectUnit(clickedUnit.id, false);
      return;
    }

    const clickedStruct = this.structures.find(
      (s) =>
        Math.hypot(s.group.position.x - this.mouseWorld.x, s.group.position.z - this.mouseWorld.z) <
        2.0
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
  }

  private handleRightClickAction(): void {
    if (this.cameraMode === CameraControlMode.DIRECT) {
      this.triggerDirectAbility();
      return;
    }

    if (this.selectedBuildType || this.selectedFireSupport) {
      this.selectedBuildType = null;
      this.selectedFireSupport = null;
      this.gridOverlayGroup.visible = false;
      this.hoverTileMesh.visible = false;
      this.rangeCircleMesh.visible = false;
      this.emitHud(true);
      return;
    }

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

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activeDragPointerId === e.pointerId) {
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      this.activeDragPointerId = null;
    }

    if (e.button === 1) {
      this.mouseDownMiddle = false;
      this.updateHoverCursor();
      return;
    }

    if (e.button === 0) {
      const wasClick =
        this.mouseDownLeft &&
        !this.leftDragging &&
        !this.leftAltOrbit &&
        this.screen === GameScreen.PLAYING &&
        this.cameraMode === CameraControlMode.TACTICAL &&
        !this.selectedBuildType &&
        !this.selectedFireSupport;

      this.mouseDownLeft = false;
      this.leftDragging = false;
      this.leftAltOrbit = false;

      if (wasClick) {
        this.updateMouseWorld(e.clientX, e.clientY);
        this.handleTacticalLeftClick();
      }
      this.updateHoverCursor();
      return;
    }

    if (e.button === 2) {
      const wasClick =
        this.mouseDownRight &&
        !this.rightDragging &&
        this.screen === GameScreen.PLAYING;

      this.mouseDownRight = false;
      this.rightDragging = false;

      if (wasClick) {
        this.updateMouseWorld(e.clientX, e.clientY);
        this.handleRightClickAction();
      }
      this.updateHoverCursor();
    }
  };

  private onPointerCancel = (): void => {
    this.resetPointerState();
    this.updateHoverCursor();
  };

  private onDoubleClick = (e: MouseEvent): void => {
    if (this.screen !== GameScreen.PLAYING) return;
    this.updateMouseWorld(e.clientX, e.clientY);
    const clickedUnit = this.units.find(
      (u) =>
        u.unlocked &&
        u.alive &&
        Math.hypot(u.pos.x - this.mouseWorld.x, u.pos.z - this.mouseWorld.z) <
          (u.isVehicle ? 2.8 : 1.7)
    );
    if (clickedUnit) {
      this.selectUnit(clickedUnit.id, true);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.screen !== GameScreen.PLAYING) return;
    e.preventDefault();
    this.updateMouseWorld(e.clientX, e.clientY);
    const isDirect = this.cameraMode === CameraControlMode.DIRECT;
    this.camCtrl.zoomByWheel(e.deltaY, isDirect, isDirect ? null : this.mouseWorld);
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

    const isDirect = this.cameraMode === CameraControlMode.DIRECT;

    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (!e.repeat) {
        this.toggleSlowMo();
      }
    } else if (e.code === 'KeyV' || e.code === 'Tab') {
      e.preventDefault();
      this.toggleCameraMode();
    } else if (e.code === 'KeyR' || e.code === 'Home') {
      this.resetCamera();
    } else if (e.code === 'KeyC') {
      this.focusSelectedUnit();
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      this.camCtrl.zoomStep(-1, isDirect);
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      this.camCtrl.zoomStep(1, isDirect);
    } else if (e.code === 'KeyH') {
      this.toggleControlsDocked();
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (isDirect) {
        this.triggerDirectAbility();
      } else {
        this.camCtrl.focusOnPoint(0, 0);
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
        this.selectUnit(unit.id, isDirect);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  // ==================== HELPERS & HUD SNAPSHOT ====================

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

  private pushRadio(
    speaker: string,
    portrait: PortraitId,
    mood: RadioAlert['mood'],
    message: string,
    tone: RadioAlert['tone']
  ): void {
    this.radioAlert = {
      id: this.nextId++,
      speaker,
      portrait,
      mood,
      message,
      tone,
      talking: true,
    };
    this.radioAlertTimer = 5.6;
  }

  private clearDynamicEntities(): void {
    this.structures.forEach((s) => this.entityGroup.remove(s.group));
    this.zombies.forEach((z) => this.entityGroup.remove(z.group));
    this.barrels.forEach((b) => this.entityGroup.remove(b.group));
    this.projectiles.forEach((p) => this.fxGroup.remove(p.mesh));
    this.particles.forEach((p) => this.fxGroup.remove(p.mesh));
    this.shockwaves.forEach((s) => this.fxGroup.remove(s.mesh));
    this.crates.forEach((c) => this.entityGroup.remove(c.group));
    this.activeSupports.forEach((a) => {
      this.fxGroup.remove(a.ringMesh);
      if (a.jetGroup) this.fxGroup.remove(a.jetGroup);
    });
    // Remove leftover scorch decals while keeping tactical helpers
    for (let i = this.fxGroup.children.length - 1; i >= 0; i--) {
      const child = this.fxGroup.children[i];
      if (
        child !== this.hoverTileMesh &&
        child !== this.rangeCircleMesh &&
        child !== this.directReticleMesh &&
        child !== this.waypointMesh &&
        !this.units.some((u) => u.selectionRing === child)
      ) {
        this.fxGroup.remove(child);
      }
    }
    this.structures = [];
    this.zombies = [];
    this.barrels = [];
    this.projectiles = [];
    this.particles = [];
    this.shockwaves = [];
    this.crates = [];
    this.activeSupports = [];
    this.floatingPopups = [];
  }

  private projectFloatingPopups(): FloatingPopupHud[] {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const out: FloatingPopupHud[] = [];
    for (const fp of this.floatingPopups) {
      _v1.copy(fp.pos).project(this.camera);
      if (_v1.z > 1) continue;
      const sx = ((_v1.x + 1) * 0.5) * width;
      const sy = ((-_v1.y + 1) * 0.5) * height;
      const progress = 1 - Math.max(0, fp.life / fp.maxLife);
      out.push({
        id: fp.id,
        x: Math.round(sx),
        y: Math.round(sy),
        text: fp.text,
        tone: fp.tone,
        opacity: Math.max(0, Math.min(1, 1 - Math.pow(progress, 2.2))),
        scale: progress < 0.2 ? 0.8 + progress * 2.0 : 1.0,
      });
    }
    return out;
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
      portrait: u.portrait,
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

    const boss = this.zombies.find((z) => z.type === ZombieType.PACK_ALPHA) || null;

    this.callbacks.onHudUpdate({
      screen: this.screen,
      theaterId: this.theaterId,
      day: this.day,
      totalNights: this.theater.totalNights,
      phase: this.phase,
      weather: this.weather,
      phaseTimer: Math.max(0, Math.ceil(this.phaseTimer)),
      phaseDuration: DAY_DURATION,
      slowMoActive: this.slowMoActive,
      timeScale: this.timeScale,
      hqHp: Math.ceil(this.hqHp),
      hqMaxHp: this.hqMaxHp,
      supplies: Math.floor(this.supplies),
      munitions: Math.floor(this.munitions),
      warBondsEarned: this.warBondsEarned,
      waveZombiesRemaining: this.zombies.length + this.waveQueue.length,
      waveZombiesTotal: this.waveTotal,
      kills: this.kills,
      comboCount: this.comboCount,
      comboTimer: this.comboTimer,
      peakCombo: this.peakCombo,
      cratesRemaining: this.crates.length,
      cratesCollected: this.cratesCollected,
      barrelsRemaining: this.barrels.length,
      bossActive: boss !== null,
      bossName: 'Pack Alpha — Apex Breacher',
      bossHp: boss ? Math.ceil(boss.hp) : 0,
      bossMaxHp: boss ? boss.maxHp : 1,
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
      floatingPopups: this.screen === GameScreen.PLAYING ? this.projectFloatingPopups() : [],
      lastGrade: this.lastGrade,
      musicMuted: this.audio.isMusicMuted(),
      sfxMuted: this.audio.isSfxMuted(),
      controlsDocked: this.controlsDocked,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.audio.dispose();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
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
    this.shockwaveGeo.dispose();
    this.scorchGeo.dispose();
    this.playerBulletMat.dispose();
    this.heavyShellMat.dispose();
    this.acidGlobMat.dispose();
    this.scorchMat.dispose();
    if (this.skyDome) {
      this.skyDome.geometry.dispose();
    }
    if (this.skyMat) {
      this.skyMat.dispose();
    }
    this.renderer.dispose();
  }
}
