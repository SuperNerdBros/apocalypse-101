import {
  MetaUpgradesState,
  MissionGradeBreakdown,
  MissionRank,
  TheaterId,
} from './types';

const STORAGE_KEY = 'last_recruits_apocalypse101_v2';

export const DEFAULT_META_STATE: MetaUpgradesState = {
  warBonds: 75,
  fortificationLevel: 0,
  logisticsLevel: 0,
  navalGunneryLevel: 0,
  squadRigLevel: 0,
  bestNightCleared: 0,
  totalKills: 0,
  bestCombo: 0,
  clearedTheaters: [],
  theaterRanks: {},
  musicMuted: false,
  sfxMuted: false,
};

export type MetaUpgradeKey =
  | 'fortificationLevel'
  | 'logisticsLevel'
  | 'navalGunneryLevel'
  | 'squadRigLevel';

export interface MetaUpgradeSpec {
  key: MetaUpgradeKey;
  title: string;
  effectText: string;
  baseCost: number;
  stepCost: number;
  maxLevel: number;
}

export const META_UPGRADE_SPECS: MetaUpgradeSpec[] = [
  {
    key: 'fortificationLevel',
    title: 'Reinforced Foundations',
    effectText: '+15% HQ and structure durability per tier',
    baseCost: 50,
    stepCost: 45,
    maxLevel: 4,
  },
  {
    key: 'logisticsLevel',
    title: 'Carrier Supply Chain',
    effectText: '+40 starting Supplies and +10 Munitions per tier',
    baseCost: 55,
    stepCost: 50,
    maxLevel: 4,
  },
  {
    key: 'navalGunneryLevel',
    title: 'Fire Direction Control',
    effectText: '-12% Air/Naval cooldowns and +15% blast damage',
    baseCost: 65,
    stepCost: 55,
    maxLevel: 4,
  },
  {
    key: 'squadRigLevel',
    title: 'Tactical Combat Rig',
    effectText: '+15% recruit & vehicle firepower and move speed',
    baseCost: 60,
    stepCost: 50,
    maxLevel: 4,
  },
];

const RANK_ORDER: Record<MissionRank, number> = {
  C: 1,
  B: 2,
  A: 3,
  S: 4,
};

export function pickBetterRank(
  current: MissionRank | undefined,
  candidate: MissionRank
): MissionRank {
  if (!current) return candidate;
  return RANK_ORDER[candidate] >= RANK_ORDER[current] ? candidate : current;
}

export function computeMissionGrade(params: {
  hqHp: number;
  hqMaxHp: number;
  cratesCollected: number;
  cratesSpawned: number;
  peakCombo: number;
  barrelKills: number;
  victory: boolean;
}): MissionGradeBreakdown {
  const hqPercent = Math.round(
    (Math.max(0, params.hqHp) / Math.max(1, params.hqMaxHp)) * 100
  );
  const hqScore = Math.round((hqPercent / 100) * 50);

  const crateRatio =
    params.cratesSpawned > 0
      ? Math.min(1, params.cratesCollected / Math.max(1, params.cratesSpawned * 0.65))
      : 1;
  const scavengeScore = Math.round(crateRatio * 25);

  const comboContrib = Math.min(18, params.peakCombo * 1.4);
  const barrelContrib = Math.min(7, params.barrelKills * 1.5);
  const combatScore = Math.min(25, Math.round(comboContrib + barrelContrib));

  const totalScore = Math.min(100, hqScore + scavengeScore + combatScore);

  let rank: MissionRank = 'C';
  let stars = 1;
  let rankBonusBonds = 15;

  if (!params.victory) {
    rank = totalScore >= 55 ? 'B' : 'C';
    stars = rank === 'B' ? 2 : 1;
    rankBonusBonds = 0;
  } else if (totalScore >= 86) {
    rank = 'S';
    stars = 3;
    rankBonusBonds = 85;
  } else if (totalScore >= 70) {
    rank = 'A';
    stars = 3;
    rankBonusBonds = 50;
  } else if (totalScore >= 52) {
    rank = 'B';
    stars = 2;
    rankBonusBonds = 25;
  } else {
    rank = 'C';
    stars = 1;
    rankBonusBonds = 15;
  }

  return {
    rank,
    stars,
    totalScore,
    hqScore,
    hqPercent,
    scavengeScore,
    cratesCollected: params.cratesCollected,
    cratesSpawned: params.cratesSpawned,
    combatScore,
    peakCombo: params.peakCombo,
    barrelKills: params.barrelKills,
    rankBonusBonds,
  };
}

export function getUpgradeCost(spec: MetaUpgradeSpec, currentLevel: number): number {
  return spec.baseCost + currentLevel * spec.stepCost;
}

export function loadMetaState(): MetaUpgradesState {
  if (typeof window === 'undefined') return { ...DEFAULT_META_STATE };
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem('last_recruits_apocalypse101_v1');
    if (!raw) return { ...DEFAULT_META_STATE };
    const parsed = JSON.parse(raw) as Partial<MetaUpgradesState>;
    const validRanks: Partial<Record<TheaterId, MissionRank>> = {};
    if (parsed.theaterRanks && typeof parsed.theaterRanks === 'object') {
      for (const tid of Object.values(TheaterId)) {
        const r = parsed.theaterRanks[tid];
        if (r === 'S' || r === 'A' || r === 'B' || r === 'C') {
          validRanks[tid] = r;
        }
      }
    }
    return {
      warBonds:
        typeof parsed.warBonds === 'number'
          ? parsed.warBonds
          : DEFAULT_META_STATE.warBonds,
      fortificationLevel: clampLevel(parsed.fortificationLevel),
      logisticsLevel: clampLevel(parsed.logisticsLevel),
      navalGunneryLevel: clampLevel(parsed.navalGunneryLevel),
      squadRigLevel: clampLevel(parsed.squadRigLevel),
      bestNightCleared:
        typeof parsed.bestNightCleared === 'number' ? parsed.bestNightCleared : 0,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
      clearedTheaters: Array.isArray(parsed.clearedTheaters)
        ? parsed.clearedTheaters.filter((t): t is TheaterId =>
            Object.values(TheaterId).includes(t as TheaterId)
          )
        : [],
      theaterRanks: validRanks,
      musicMuted: Boolean(parsed.musicMuted),
      sfxMuted: Boolean(parsed.sfxMuted),
    };
  } catch {
    return { ...DEFAULT_META_STATE };
  }
}

export function saveMetaState(state: MetaUpgradesState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

function clampLevel(v: unknown): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return 0;
  return Math.max(0, Math.min(4, Math.floor(v)));
}
