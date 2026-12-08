'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ApocalypseEngine } from '@/lib/game/engine';
import {
  DEFAULT_META_STATE,
  getUpgradeCost,
  loadMetaState,
  META_UPGRADE_SPECS,
  MetaUpgradeKey,
  pickBetterRank,
  saveMetaState,
} from '@/lib/game/storage';
import {
  CameraControlMode,
  DayPhase,
  FireSupportType,
  GameHudSnapshot,
  GameScreen,
  getCurriculumForDay,
  MetaUpgradesState,
  StructureType,
  TheaterId,
  WeatherType,
} from '@/lib/game/types';
import { ArmoryModal } from '@/components/molecules/ArmoryModal';
import { DockTab } from '@/components/molecules/BuildAndSupportDock';
import { GameHud } from '@/components/organisms/GameHud';
import { GameModalOverlay } from '@/components/organisms/GameModalOverlay';
import { TitleOverlay } from '@/components/organisms/TitleOverlay';

const INITIAL_HUD: GameHudSnapshot = {
  screen: GameScreen.TITLE,
  theaterId: TheaterId.BOOT_CAMP,
  day: 1,
  totalNights: 4,
  phase: DayPhase.DAY,
  weather: WeatherType.CLEAR,
  phaseTimer: 48,
  phaseDuration: 48,
  slowMoActive: false,
  timeScale: 1.0,
  hqHp: 1000,
  hqMaxHp: 1000,
  supplies: 260,
  munitions: 90,
  warBondsEarned: 0,
  waveZombiesRemaining: 0,
  waveZombiesTotal: 0,
  kills: 0,
  comboCount: 0,
  comboTimer: 0,
  peakCombo: 0,
  cratesRemaining: 0,
  cratesCollected: 0,
  barrelsRemaining: 0,
  bossActive: false,
  bossName: '',
  bossHp: 0,
  bossMaxHp: 1,
  cameraMode: CameraControlMode.TACTICAL,
  selectedUnitId: 'u_rifle',
  selectedBuildType: null,
  selectedFireSupport: null,
  selectedStructure: null,
  fireSupportCooldowns: {
    [FireSupportType.AIR_STRIKE]: 0,
    [FireSupportType.DESTROYER_SALVO]: 0,
    [FireSupportType.NAPALM_RUN]: 0,
  },
  units: [],
  curriculum: getCurriculumForDay(1),
  radioAlert: null,
  floatingPopups: [],
  lastGrade: null,
  musicMuted: false,
  sfxMuted: false,
  controlsDocked: true,
};

export function GameShell(): React.ReactElement {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApocalypseEngine | null>(null);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [meta, setMeta] = useState<MetaUpgradesState>(DEFAULT_META_STATE);
  const [selectedTheater, setSelectedTheater] = useState<TheaterId>(TheaterId.BOOT_CAMP);
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('build');

  // Mount isolated WebGL canvas and engine once
  useEffect(() => {
    const loadedMeta = loadMetaState();
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setMeta(loadedMeta);
    });

    const mountEl = canvasMountRef.current;
    if (!mountEl) {
      return () => {
        cancelled = true;
      };
    }

    const engine = new ApocalypseEngine(mountEl, loadedMeta, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onAudioPrefChanged: (musicMuted, sfxMuted) => {
        setMeta((prev) => {
          const next: MetaUpgradesState = {
            ...prev,
            musicMuted,
            sfxMuted,
          };
          saveMetaState(next);
          return next;
        });
      },
      onRunEnded: (result) => {
        setMeta((prev) => {
          const cleared =
            result.victory && !prev.clearedTheaters.includes(result.theaterId)
              ? [...prev.clearedTheaters, result.theaterId]
              : prev.clearedTheaters;
          const nextRanks = { ...prev.theaterRanks };
          if (result.victory) {
            nextRanks[result.theaterId] = pickBetterRank(
              prev.theaterRanks[result.theaterId],
              result.grade.rank
            );
          }
          const next: MetaUpgradesState = {
            ...prev,
            warBonds: prev.warBonds + result.warBondsEarned,
            totalKills: prev.totalKills + result.kills,
            bestNightCleared: Math.max(prev.bestNightCleared, result.dayReached),
            bestCombo: Math.max(prev.bestCombo, result.peakCombo),
            clearedTheaters: cleared,
            theaterRanks: nextRanks,
          };
          saveMetaState(next);
          engine.updateMeta(next);
          return next;
        });
      },
    });
    engineRef.current = engine;

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectTheater = (tid: TheaterId) => {
    setSelectedTheater(tid);
    engineRef.current?.setTheaterPreview(tid);
  };

  const handleStartMission = (tid?: TheaterId) => {
    const target = tid || selectedTheater;
    setSelectedTheater(target);
    setArmoryOpen(false);
    setActiveTab('build');
    engineRef.current?.startNewCampaign(target);
  };

  const handlePurchaseUpgrade = (key: MetaUpgradeKey) => {
    const spec = META_UPGRADE_SPECS.find((s) => s.key === key);
    if (!spec) return;
    setMeta((prev) => {
      const currentLevel = prev[key];
      if (currentLevel >= spec.maxLevel) return prev;
      const cost = getUpgradeCost(spec, currentLevel);
      if (prev.warBonds < cost) return prev;
      const next: MetaUpgradesState = {
        ...prev,
        warBonds: prev.warBonds - cost,
        [key]: currentLevel + 1,
      };
      saveMetaState(next);
      engineRef.current?.updateMeta(next);
      return next;
    });
  };

  return React.createElement(
    'main',
    { className: 'relative w-screen h-screen overflow-hidden bg-[#0b1014]' },
    // Isolated WebGL Canvas Container (never re-mounted on HUD state updates)
    React.createElement('div', {
      ref: canvasMountRef,
      className: 'fixed inset-0 w-full h-full z-0',
    }),

    // Title Screen Overlay
    hud.screen === GameScreen.TITLE
      ? React.createElement(TitleOverlay, {
          selectedTheater,
          meta,
          musicMuted: hud.musicMuted,
          sfxMuted: hud.sfxMuted,
          onSelectTheater: handleSelectTheater,
          onStartMission: () => handleStartMission(selectedTheater),
          onOpenArmory: () => setArmoryOpen(true),
          onToggleMusicMute: () => engineRef.current?.toggleMusicMute(),
          onToggleSfxMute: () => engineRef.current?.toggleSfxMute(),
        })
      : null,

    // Active Gameplay HUD
    hud.screen === GameScreen.PLAYING
      ? React.createElement(GameHud, {
          hud,
          activeTab,
          onChangeTab: setActiveTab,
          onStartNightEarly: () => engineRef.current?.startNightEarly(),
          onToggleCameraMode: () => engineRef.current?.toggleCameraMode(),
          onResetCamera: () => engineRef.current?.resetCamera(),
          onToggleSlowMo: () => engineRef.current?.toggleSlowMo(),
          onToggleMusicMute: () => engineRef.current?.toggleMusicMute(),
          onToggleSfxMute: () => engineRef.current?.toggleSfxMute(),
          onTogglePause: () => engineRef.current?.togglePause(),
          onToggleDocked: () => engineRef.current?.toggleControlsDocked(),
          onSelectBuild: (type: StructureType | null) =>
            engineRef.current?.selectBuildTool(type),
          onSelectFireSupport: (type: FireSupportType | null) =>
            engineRef.current?.selectFireSupportTool(type),
          onSelectUnit: (unitId: string, enterDirect: boolean) =>
            engineRef.current?.selectUnit(unitId, enterDirect),
          onTriggerAbility: () => engineRef.current?.triggerDirectAbility(),
          onUpgradeStructure: () => engineRef.current?.upgradeSelectedStructure(),
          onRepairStructure: () => engineRef.current?.repairSelectedStructure(),
          onSellStructure: () => engineRef.current?.sellSelectedStructure(),
        })
      : null,

    // Pause / Victory / Game Over Modal (with S/A/B/C Star Rating Breakdown)
    React.createElement(GameModalOverlay, {
      hud,
      onResume: () => engineRef.current?.togglePause(),
      onRestart: () => handleStartMission(hud.theaterId),
      onNextTheater: (nextId: TheaterId) => handleStartMission(nextId),
      onOpenArmory: () => setArmoryOpen(true),
      onReturnTitle: () => engineRef.current?.returnToTitle(),
    }),

    // Persistent Carrier Armory Meta-Upgrades Modal
    armoryOpen
      ? React.createElement(ArmoryModal, {
          meta,
          onPurchaseUpgrade: handlePurchaseUpgrade,
          onClose: () => setArmoryOpen(false),
        })
      : null
  );
}
