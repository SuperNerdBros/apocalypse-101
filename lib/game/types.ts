export enum GameScreen {
  TITLE = 'TITLE',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  VICTORY = 'VICTORY',
  GAME_OVER = 'GAME_OVER',
}

export enum DayPhase {
  DAY = 'DAY',
  NIGHT = 'NIGHT',
}

export enum CameraControlMode {
  TACTICAL = 'TACTICAL',
  DIRECT = 'DIRECT',
}

export enum TheaterId {
  BOOT_CAMP = 'BOOT_CAMP',
  LA_COAST = 'LA_COAST',
  FLORIDA_BEACH = 'FLORIDA_BEACH',
}

export enum StructureType {
  SANDBAG = 'SANDBAG',
  RAZOR_WIRE = 'RAZOR_WIRE',
  HMG_BUNKER = 'HMG_BUNKER',
  MORTAR_PIT = 'MORTAR_PIT',
  SEARCHLIGHT = 'SEARCHLIGHT',
  AMMO_DEPOT = 'AMMO_DEPOT',
  COMMS_RELAY = 'COMMS_RELAY',
  MED_TENT = 'MED_TENT',
}

export enum FireSupportType {
  AIR_STRIKE = 'AIR_STRIKE',
  DESTROYER_SALVO = 'DESTROYER_SALVO',
  NAPALM_RUN = 'NAPALM_RUN',
}

export enum UnitRole {
  RIFLEMAN = 'RIFLEMAN',
  BREACHER = 'BREACHER',
  ENGINEER = 'ENGINEER',
  MARKSMAN = 'MARKSMAN',
  IFV_TANK = 'IFV_TANK',
  PATROL_BOAT = 'PATROL_BOAT',
  GUNSHIP = 'GUNSHIP',
}

export enum ZombieType {
  SHAMBLER = 'SHAMBLER',
  SPRINTER = 'SPRINTER',
  SPITTER = 'SPITTER',
  BREACHER = 'BREACHER',
  PACK_ALPHA = 'PACK_ALPHA',
}

export enum WeatherType {
  CLEAR = 'CLEAR',
  DUSK = 'DUSK',
  STORM = 'STORM',
}

export type MissionRank = 'S' | 'A' | 'B' | 'C';

export type PortraitId =
  | 'miller'
  | 'ops'
  | 'reyes'
  | 'brooks'
  | 'vance'
  | 'kova'
  | 'pilot';

export interface TheaterConfig {
  id: TheaterId;
  actLabel: string;
  name: string;
  subtitle: string;
  totalNights: number;
  startingSupplies: number;
  startingMunitions: number;
  difficultyScale: number;
  groundTint: number;
  sandTint: number;
  waterTint: number;
  skyDay: number;
  skyDusk: number;
  skyNight: number;
  fogDay: number;
  fogDusk: number;
  fogNight: number;
  bondReward: number;
}

export interface StructureSpec {
  type: StructureType;
  name: string;
  shortName: string;
  category: 'defense' | 'support';
  costSupplies: number;
  costMunitions: number;
  upgradeCostBase: number;
  maxHp: number;
  range: number;
  damage: number;
  fireRate: number;
  unlockDay: number;
  hotkey: string;
  description: string;
}

export interface FireSupportSpec {
  type: FireSupportType;
  name: string;
  shortName: string;
  costMunitions: number;
  cooldown: number;
  radius: number;
  damage: number;
  unlockDay: number;
  hotkey: string;
  description: string;
}

export interface CurriculumModule {
  day: number;
  code: string;
  title: string;
  briefing: string;
  objectiveHint: string;
}

export interface MetaUpgradesState {
  warBonds: number;
  fortificationLevel: number;
  logisticsLevel: number;
  navalGunneryLevel: number;
  squadRigLevel: number;
  bestNightCleared: number;
  totalKills: number;
  bestCombo: number;
  clearedTheaters: TheaterId[];
  theaterRanks: Partial<Record<TheaterId, MissionRank>>;
  musicMuted: boolean;
  sfxMuted: boolean;
}

export interface MissionGradeBreakdown {
  rank: MissionRank;
  stars: number; // 1 to 3 (S = 3 gold + S seal)
  totalScore: number;
  hqScore: number;
  hqPercent: number;
  scavengeScore: number;
  cratesCollected: number;
  cratesSpawned: number;
  combatScore: number;
  peakCombo: number;
  barrelKills: number;
  rankBonusBonds: number;
}

export interface UnitHudSummary {
  id: string;
  callsign: string;
  role: UnitRole;
  portrait: PortraitId;
  hotkey: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  unlocked: boolean;
  isVehicle: boolean;
  abilityName: string;
  abilityCooldown: number;
  abilityMaxCooldown: number;
  weaponLabel: string;
}

export interface SelectedStructureSummary {
  id: string;
  type: StructureType;
  name: string;
  level: number;
  maxLevel: number;
  hp: number;
  maxHp: number;
  upgradeCost: number;
  repairCost: number;
  sellRefund: number;
  kills: number;
}

export interface RadioAlert {
  id: number;
  speaker: string;
  portrait: PortraitId;
  mood: 'calm' | 'alert' | 'victory';
  message: string;
  tone: 'info' | 'warning' | 'success' | 'support';
  talking: boolean;
}

export interface FloatingPopupHud {
  id: number;
  x: number;
  y: number;
  text: string;
  tone: 'hit' | 'crit' | 'heal' | 'supply' | 'blast';
  opacity: number;
  scale: number;
}

export interface GameHudSnapshot {
  screen: GameScreen;
  theaterId: TheaterId;
  day: number;
  totalNights: number;
  phase: DayPhase;
  weather: WeatherType;
  phaseTimer: number;
  phaseDuration: number;
  slowMoActive: boolean;
  timeScale: number;
  hqHp: number;
  hqMaxHp: number;
  supplies: number;
  munitions: number;
  warBondsEarned: number;
  waveZombiesRemaining: number;
  waveZombiesTotal: number;
  kills: number;
  comboCount: number;
  comboTimer: number;
  peakCombo: number;
  cratesRemaining: number;
  cratesCollected: number;
  barrelsRemaining: number;
  bossActive: boolean;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  cameraMode: CameraControlMode;
  selectedUnitId: string;
  selectedBuildType: StructureType | null;
  selectedFireSupport: FireSupportType | null;
  selectedStructure: SelectedStructureSummary | null;
  fireSupportCooldowns: Record<FireSupportType, number>;
  units: UnitHudSummary[];
  curriculum: CurriculumModule;
  radioAlert: RadioAlert | null;
  floatingPopups: FloatingPopupHud[];
  lastGrade: MissionGradeBreakdown | null;
  musicMuted: boolean;
  sfxMuted: boolean;
  controlsDocked: boolean;
}

export const THEATERS: Record<TheaterId, TheaterConfig> = {
  [TheaterId.BOOT_CAMP]: {
    id: TheaterId.BOOT_CAMP,
    actLabel: 'Act I',
    name: 'Camp Valiant Boot Camp',
    subtitle: 'Coastal training compound, watchtowers & beachhead extraction',
    totalNights: 4,
    startingSupplies: 260,
    startingMunitions: 90,
    difficultyScale: 1.0,
    groundTint: 0x7b8868,
    sandTint: 0xcab896,
    waterTint: 0x16445c,
    skyDay: 0x89aec9,
    skyDusk: 0xb86e4c,
    skyNight: 0x0b1526,
    fogDay: 0x9eb8cc,
    fogDusk: 0xa6644a,
    fogNight: 0x0b1424,
    bondReward: 120,
  },
  [TheaterId.LA_COAST]: {
    id: TheaterId.LA_COAST,
    actLabel: 'Act II',
    name: 'Los Angeles Carrier Coast',
    subtitle: 'Container harbor causeway & pier crane with offshore task force',
    totalNights: 5,
    startingSupplies: 300,
    startingMunitions: 110,
    difficultyScale: 1.26,
    groundTint: 0x828478,
    sandTint: 0xc8b58f,
    waterTint: 0x133d57,
    skyDay: 0x93b2c9,
    skyDusk: 0xc46b47,
    skyNight: 0x0c1322,
    fogDay: 0xa7bccb,
    fogDusk: 0xb06348,
    fogNight: 0x0b1220,
    bondReward: 185,
  },
  [TheaterId.FLORIDA_BEACH]: {
    id: TheaterId.FLORIDA_BEACH,
    actLabel: 'Act III',
    name: 'Florida Barrier Beachhead',
    subtitle: 'Tropical island causeway, lifeguard towers & apex surf waves',
    totalNights: 6,
    startingSupplies: 340,
    startingMunitions: 130,
    difficultyScale: 1.52,
    groundTint: 0x6f845e,
    sandTint: 0xd9cba8,
    waterTint: 0x125a6e,
    skyDay: 0x7fb0cf,
    skyDusk: 0xc77450,
    skyNight: 0x091728,
    fogDay: 0x96bdd4,
    fogDusk: 0xb56d4e,
    fogNight: 0x091626,
    bondReward: 265,
  },
};

export const STRUCTURE_CATALOG: Record<StructureType, StructureSpec> = {
  [StructureType.SANDBAG]: {
    type: StructureType.SANDBAG,
    name: 'Sandbag Wall',
    shortName: 'Sandbags',
    category: 'defense',
    costSupplies: 35,
    costMunitions: 0,
    upgradeCostBase: 45,
    maxHp: 340,
    range: 0,
    damage: 0,
    fireRate: 0,
    unlockDay: 1,
    hotkey: 'Z',
    description: 'Absorbs horde breaches and funnels lanes.',
  },
  [StructureType.RAZOR_WIRE]: {
    type: StructureType.RAZOR_WIRE,
    name: 'Razor Wire & Mines',
    shortName: 'Wire & Mines',
    category: 'defense',
    costSupplies: 45,
    costMunitions: 10,
    upgradeCostBase: 55,
    maxHp: 190,
    range: 2.9,
    damage: 20,
    fireRate: 1.25,
    unlockDay: 1,
    hotkey: 'X',
    description: 'Slows sprinters 55% and shreds foot hordes.',
  },
  [StructureType.HMG_BUNKER]: {
    type: StructureType.HMG_BUNKER,
    name: 'HMG Bunker Nest',
    shortName: 'HMG Bunker',
    category: 'defense',
    costSupplies: 85,
    costMunitions: 15,
    upgradeCostBase: 90,
    maxHp: 290,
    range: 17.5,
    damage: 17,
    fireRate: 5.4,
    unlockDay: 1,
    hotkey: 'C',
    description: 'Automated twin .50-cal nest with rapid suppression.',
  },
  [StructureType.MORTAR_PIT]: {
    type: StructureType.MORTAR_PIT,
    name: 'Mortar Pit',
    shortName: 'Mortar Pit',
    category: 'defense',
    costSupplies: 120,
    costMunitions: 30,
    upgradeCostBase: 115,
    maxHp: 230,
    range: 29.5,
    damage: 82,
    fireRate: 0.44,
    unlockDay: 2,
    hotkey: 'R',
    description: 'High-arc explosive shells with 4.6m splash blast.',
  },
  [StructureType.SEARCHLIGHT]: {
    type: StructureType.SEARCHLIGHT,
    name: 'Searchlight Tower',
    shortName: 'Searchlight',
    category: 'defense',
    costSupplies: 65,
    costMunitions: 10,
    upgradeCostBase: 70,
    maxHp: 200,
    range: 22.5,
    damage: 0,
    fireRate: 0,
    unlockDay: 2,
    hotkey: 'T',
    description: 'Illuminates night lanes; lit foes take +35% crit damage.',
  },
  [StructureType.AMMO_DEPOT]: {
    type: StructureType.AMMO_DEPOT,
    name: 'Ammo & Repair Depot',
    shortName: 'Ammo Depot',
    category: 'support',
    costSupplies: 95,
    costMunitions: 0,
    upgradeCostBase: 95,
    maxHp: 250,
    range: 12.5,
    damage: 0,
    fireRate: 0,
    unlockDay: 1,
    hotkey: 'Y',
    description: '+55 Supplies & +25 Munitions per dawn; auto-repairs nearby.',
  },
  [StructureType.COMMS_RELAY]: {
    type: StructureType.COMMS_RELAY,
    name: 'Carrier Comms Relay',
    shortName: 'Comms Relay',
    category: 'support',
    costSupplies: 110,
    costMunitions: 20,
    upgradeCostBase: 105,
    maxHp: 220,
    range: 0,
    damage: 0,
    fireRate: 0,
    unlockDay: 2,
    hotkey: 'U',
    description: 'Cuts Air Strike & Destroyer salvo cooldowns by 22%.',
  },
  [StructureType.MED_TENT]: {
    type: StructureType.MED_TENT,
    name: 'Field Med Tent',
    shortName: 'Med Tent',
    category: 'support',
    costSupplies: 80,
    costMunitions: 0,
    upgradeCostBase: 85,
    maxHp: 220,
    range: 14.5,
    damage: 0,
    fireRate: 0,
    unlockDay: 1,
    hotkey: 'I',
    description: 'Heals nearby recruits and halves squad respawn time.',
  },
};

export const FIRE_SUPPORT_CATALOG: Record<FireSupportType, FireSupportSpec> = {
  [FireSupportType.AIR_STRIKE]: {
    type: FireSupportType.AIR_STRIKE,
    name: 'Carrier F/A-18 Strike',
    shortName: 'Air Strike',
    costMunitions: 35,
    cooldown: 21,
    radius: 8.8,
    damage: 270,
    unlockDay: 1,
    hotkey: 'F',
    description: 'Launches twin jets from the carrier for precision strikes.',
  },
  [FireSupportType.DESTROYER_SALVO]: {
    type: FireSupportType.DESTROYER_SALVO,
    name: 'Destroyer 5" Salvo',
    shortName: 'Naval Salvo',
    costMunitions: 50,
    cooldown: 28,
    radius: 11.8,
    damage: 360,
    unlockDay: 2,
    hotkey: 'G',
    description: 'Offshore destroyer fires 4 heavy shells across the lane.',
  },
  [FireSupportType.NAPALM_RUN]: {
    type: FireSupportType.NAPALM_RUN,
    name: 'Incendiary Napalm Pass',
    shortName: 'Napalm Run',
    costMunitions: 45,
    cooldown: 25,
    radius: 9.8,
    damage: 195,
    unlockDay: 3,
    hotkey: 'B',
    description: 'Scorches a corridor with lingering blazing fire.',
  },
};

export const CURRICULUM_MODULES: CurriculumModule[] = [
  {
    day: 1,
    code: 'Module 101',
    title: 'Small Arms & Fortifications',
    briefing:
      'Breach at Camp Valiant! Build HMG bunkers, grab supply crates, and shoot red fuel barrels to ambush Night 1.',
    objectiveHint:
      'Fortify perimeter · Shoot red fuel barrels in night waves · Press [Shift] for Tactical Slow-Mo.',
  },
  {
    day: 2,
    code: 'Module 102',
    title: 'Crew Weapons & Chokepoints',
    briefing:
      'Sprinters and Spitters inbound! Mortar Pits, Searchlights, and Destroyer Naval Salvos are authorized.',
    objectiveHint:
      'Searchlights add +35% crit damage at night · Use [Shift] Slow-Mo to place precision strikes.',
  },
  {
    day: 3,
    code: 'Module 103',
    title: 'Armour, Boats & Rotary Support',
    briefing:
      'Ironclad IFV, Razorback Patrol Boat & Valkyrie Gunship online! Armored Breachers sighted.',
    objectiveHint:
      'Press [5] Tank, [6] Patrol Boat, or [7] Gunship · Press [V] to pilot directly.',
  },
  {
    day: 4,
    code: 'Module 104',
    title: 'Combined Arms & Apex Defense',
    briefing:
      'Night Squall approaching! Pack Alpha detected—coordinate Air Strikes, Naval Salvos & Napalm!',
    objectiveHint:
      'Chain barrel blasts + Searchlights + Slow-Mo [Shift] to topple the Pack Alpha boss.',
  },
];

export function getCurriculumForDay(day: number): CurriculumModule {
  const idx = Math.min(Math.max(day - 1, 0), CURRICULUM_MODULES.length - 1);
  return CURRICULUM_MODULES[idx];
}
