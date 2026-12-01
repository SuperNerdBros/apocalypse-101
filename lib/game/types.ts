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
  skyNight: number;
  fogDay: number;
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
  fortificationLevel: number; // +15% structure & HQ HP per level (max 4)
  logisticsLevel: number; // +40 starting supplies & +10 munitions per level (max 4)
  navalGunneryLevel: number; // -12% fire support cooldown & +15% blast damage (max 4)
  squadRigLevel: number; // +15% recruit & vehicle damage/speed (max 4)
  bestNightCleared: number;
  totalKills: number;
  clearedTheaters: TheaterId[];
}

export interface UnitHudSummary {
  id: string;
  callsign: string;
  role: UnitRole;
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
  rank: number;
  xp: number;
  xpNext: number;
  dashCooldown: number;
}

export interface BannerEvent {
  id: number;
  kicker: string;
  title: string;
  subtitle: string;
  tone: 'night' | 'dawn' | 'boss' | 'unlock' | 'victory';
}

export interface BossHud {
  name: string;
  hp: number;
  maxHp: number;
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
  message: string;
  tone: 'info' | 'warning' | 'success' | 'support';
}

export interface GameHudSnapshot {
  screen: GameScreen;
  theaterId: TheaterId;
  day: number;
  totalNights: number;
  phase: DayPhase;
  phaseTimer: number;
  phaseDuration: number;
  hqHp: number;
  hqMaxHp: number;
  supplies: number;
  munitions: number;
  warBondsEarned: number;
  waveZombiesRemaining: number;
  waveZombiesTotal: number;
  kills: number;
  cratesRemaining: number;
  cameraMode: CameraControlMode;
  selectedUnitId: string;
  selectedBuildType: StructureType | null;
  selectedFireSupport: FireSupportType | null;
  selectedStructure: SelectedStructureSummary | null;
  fireSupportCooldowns: Record<FireSupportType, number>;
  units: UnitHudSummary[];
  curriculum: CurriculumModule;
  radioAlert: RadioAlert | null;
  muted: boolean;
  controlsDocked: boolean;
  banner: BannerEvent | null;
  boss: BossHud | null;
  combo: number;
  comboTimer: number;
  bestCombo: number;
}

export const THEATERS: Record<TheaterId, TheaterConfig> = {
  [TheaterId.BOOT_CAMP]: {
    id: TheaterId.BOOT_CAMP,
    actLabel: 'Act I',
    name: 'Camp Valiant Boot Camp',
    subtitle: 'Coastal training compound breach & beachhead extraction',
    totalNights: 4,
    startingSupplies: 240,
    startingMunitions: 80,
    difficultyScale: 1.0,
    groundTint: 0x5e7a3a,
    sandTint: 0xcdb68a,
    waterTint: 0x1f5f7a,
    skyDay: 0x4a7fb8,
    skyNight: 0x05070f,
    fogDay: 0xb3c5d3,
    fogNight: 0x0b1020,
    bondReward: 120,
  },
  [TheaterId.LA_COAST]: {
    id: TheaterId.LA_COAST,
    actLabel: 'Act II',
    name: 'Los Angeles Carrier Coast',
    subtitle: 'Harbor causeway defense with offshore carrier task force',
    totalNights: 5,
    startingSupplies: 280,
    startingMunitions: 100,
    difficultyScale: 1.28,
    groundTint: 0x7a7d45,
    sandTint: 0xd4bd90,
    waterTint: 0x1d5a80,
    skyDay: 0x5487bd,
    skyNight: 0x070712,
    fogDay: 0xd6cbb8,
    fogNight: 0x141022,
    bondReward: 180,
  },
  [TheaterId.FLORIDA_BEACH]: {
    id: TheaterId.FLORIDA_BEACH,
    actLabel: 'Act III',
    name: 'Florida Barrier Beachhead',
    subtitle: 'Barrier island perimeter against apex amphibious hordes',
    totalNights: 6,
    startingSupplies: 320,
    startingMunitions: 120,
    difficultyScale: 1.55,
    groundTint: 0x4f7a3a,
    sandTint: 0xe3d3ac,
    waterTint: 0x1a7a8a,
    skyDay: 0x3f84c4,
    skyNight: 0x040a14,
    fogDay: 0xbfd6e0,
    fogNight: 0x0a1622,
    bondReward: 260,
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
    maxHp: 320,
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
    maxHp: 180,
    range: 2.8,
    damage: 18,
    fireRate: 1.2,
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
    maxHp: 280,
    range: 17,
    damage: 16,
    fireRate: 5.2,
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
    maxHp: 220,
    range: 29,
    damage: 78,
    fireRate: 0.42,
    unlockDay: 2,
    hotkey: 'R',
    description: 'High-arc explosive shells with 4.5m splash blast.',
  },
  [StructureType.SEARCHLIGHT]: {
    type: StructureType.SEARCHLIGHT,
    name: 'Searchlight Tower',
    shortName: 'Searchlight',
    category: 'defense',
    costSupplies: 65,
    costMunitions: 10,
    upgradeCostBase: 70,
    maxHp: 190,
    range: 22,
    damage: 0,
    fireRate: 0,
    unlockDay: 2,
    hotkey: 'T',
    description: 'Illuminates night lanes; lit foes take +30% damage.',
  },
  [StructureType.AMMO_DEPOT]: {
    type: StructureType.AMMO_DEPOT,
    name: 'Ammo & Repair Depot',
    shortName: 'Ammo Depot',
    category: 'support',
    costSupplies: 95,
    costMunitions: 0,
    upgradeCostBase: 95,
    maxHp: 240,
    range: 12,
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
    maxHp: 210,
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
    maxHp: 210,
    range: 14,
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
    cooldown: 22,
    radius: 8.5,
    damage: 260,
    unlockDay: 1,
    hotkey: 'F',
    description: 'Twin carrier jets drop precision cluster ordnance.',
  },
  [FireSupportType.DESTROYER_SALVO]: {
    type: FireSupportType.DESTROYER_SALVO,
    name: 'Destroyer 5" Salvo',
    shortName: 'Naval Salvo',
    costMunitions: 50,
    cooldown: 30,
    radius: 11.5,
    damage: 340,
    unlockDay: 2,
    hotkey: 'G',
    description: 'Offshore destroyer fires 4 heavy shells from sea.',
  },
  [FireSupportType.NAPALM_RUN]: {
    type: FireSupportType.NAPALM_RUN,
    name: 'Incendiary Napalm Pass',
    shortName: 'Napalm Run',
    costMunitions: 45,
    cooldown: 26,
    radius: 9.5,
    damage: 185,
    unlockDay: 3,
    hotkey: 'B',
    description: 'Scorches a corridor with lingering fire damage.',
  },
};

export const CURRICULUM_MODULES: CurriculumModule[] = [
  {
    day: 1,
    code: 'Module 101',
    title: 'Small Arms & Fortifications',
    briefing: 'Breach at Camp Valiant. Build barricades & HMG nests, grab supply crates, and hold Night 1.',
    objectiveHint: 'Place structures on the grid, click crates with squad, or press [V] for direct control.',
  },
  {
    day: 2,
    code: 'Module 102',
    title: 'Crew Weapons & Chokepoints',
    briefing: 'Sprinters and Spitters inbound. Mortar Pits, Searchlights & Destroyer Salvos are cleared.',
    objectiveHint: 'Light up dark approaches with Searchlights and shell packs with Mortars.',
  },
  {
    day: 3,
    code: 'Module 103',
    title: 'Armour, Boats & Rotary Support',
    briefing: 'IFV Tank, Littoral Patrol Boat & Gunship Chopper deployed. Armored Breachers detected.',
    objectiveHint: 'Press [5] Tank, [6] Patrol Boat, or [7] Gunship — press [V] to pilot directly.',
  },
  {
    day: 4,
    code: 'Module 104',
    title: 'Combined Arms & Apex Defense',
    briefing: 'Full Carrier Task Force fire support authorized. Expect multi-vector waves and Pack Alpha.',
    objectiveHint: 'Coordinate Air Strikes [F], Naval Salvos [G], and Napalm [B] to break the siege.',
  },
];

export function getCurriculumForDay(day: number): CurriculumModule {
  const idx = Math.min(Math.max(day - 1, 0), CURRICULUM_MODULES.length - 1);
  return CURRICULUM_MODULES[idx];
}
