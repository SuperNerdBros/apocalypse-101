import { MetaUpgradesState, TheaterId } from './types';

const STORAGE_KEY = 'last_recruits_apocalypse101_v1';

export const DEFAULT_META_STATE: MetaUpgradesState = {
  warBonds: 60,
  fortificationLevel: 0,
  logisticsLevel: 0,
  navalGunneryLevel: 0,
  squadRigLevel: 0,
  bestNightCleared: 0,
  totalKills: 0,
  clearedTheaters: [],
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

export function getUpgradeCost(spec: MetaUpgradeSpec, currentLevel: number): number {
  return spec.baseCost + currentLevel * spec.stepCost;
}

export function loadMetaState(): MetaUpgradesState {
  if (typeof window === 'undefined') return { ...DEFAULT_META_STATE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_META_STATE };
    const parsed = JSON.parse(raw) as Partial<MetaUpgradesState>;
    return {
      warBonds: typeof parsed.warBonds === 'number' ? parsed.warBonds : DEFAULT_META_STATE.warBonds,
      fortificationLevel: clampLevel(parsed.fortificationLevel),
      logisticsLevel: clampLevel(parsed.logisticsLevel),
      navalGunneryLevel: clampLevel(parsed.navalGunneryLevel),
      squadRigLevel: clampLevel(parsed.squadRigLevel),
      bestNightCleared: typeof parsed.bestNightCleared === 'number' ? parsed.bestNightCleared : 0,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      clearedTheaters: Array.isArray(parsed.clearedTheaters)
        ? (parsed.clearedTheaters.filter((t): t is TheaterId =>
            Object.values(TheaterId).includes(t as TheaterId)
          ))
        : [],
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
