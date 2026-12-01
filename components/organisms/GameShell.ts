'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ApocalypseEngine } from '@/lib/game/engine';
import {
  DEFAULT_META_STATE,
  getUpgradeCost,
  loadMetaState,
  META_UPGRADE_SPECS,
  MetaUpgradeKey,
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
} from '@/lib/game/types';
import { ArmoryModal } from '@/components/molecules/ArmoryModal';
import { DockTab } from '@/components/molecules/BuildAndSupportDock';
import { GameHud } from '@/components/organisms/GameHud';
import { CombatOverlays } from '@/components/organisms/CombatOverlays';
import { GameModalOverlay } from '@/components/organisms/GameModalOverlay';
import { TitleOverlay } from '@/components/organisms/TitleOverlay';

const INITIAL_HUD: GameHudSnapshot = {
  screen: GameScreen.TITLE,
  theaterId: TheaterId.BOOT_CAMP,
  day: 1,
  totalNights: 4,
  phase: DayPhase.DAY,
  phaseTimer: 48,
  phaseDuration: 48,
  hqHp: 1000,
  hqMaxHp: 1000,
  supplies: 240,
  munitions: 80,
  warBondsEarned: 0,
  waveZombiesRemaining: 0,
  waveZombiesTotal: 0,
  kills: 0,
  cratesRemaining: 0,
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
  muted: false,
  controlsDocked: true,
  banner: null,
  boss: null,
  combo: 0,
  comboTimer: 0,
  bestCombo: 0,
};

export function GameShell(): React.ReactElement {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApocalypseEngine | null>(null);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [meta, setMeta] = useState<MetaUpgradesState>(DEFAULT_META_STATE);
  const [selectedTheater, setSelectedTheater] = useState<TheaterId>(TheaterId.BOOT_CAMP);
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('build');
  const attachMinimap = useCallback((c: HTMLCanvasElement | null) => engineRef.current?.attachMinimap(c), []);
  const minimapClick = useCallback((nx: number, ny: number) => engineRef.current?.focusCameraAt(nx, ny), []);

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
      onRunEnded: (result) => {
        setMeta((prev) => {
          const cleared =
            result.victory && !prev.clearedTheaters.includes(result.theaterId)
              ? [...prev.clearedTheaters, result.theaterId]
              : prev.clearedTheaters;
          const next: MetaUpgradesState = {
            ...prev,
            warBonds: prev.warBonds + result.warBondsEarned,
            totalKills: prev.totalKills + result.kills,
            bestNightCleared: Math.max(prev.bestNightCleared, result.dayReached),
            clearedTheaters: cleared,
          };
          saveMetaState(next);
          engine.updateMeta(next);
          return next;
        });
      },
    });
    engineRef.current = engine;
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __engine?: ApocalypseEngine }).__engine = engine;
    }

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
          muted: hud.muted,
          onSelectTheater: handleSelectTheater,
          onStartMission: () => handleStartMission(selectedTheater),
          onOpenArmory: () => setArmoryOpen(true),
          onToggleMute: () => engineRef.current?.toggleMute(),
        })
      : null,

    // Cinematic banners, boss bar, kill streak, minimap
    hud.screen === GameScreen.PLAYING || hud.screen === GameScreen.PAUSED
      ? React.createElement(CombatOverlays, {
          hud,
          onAttachMinimap: attachMinimap,
          onMinimapClick: minimapClick,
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
          onToggleMute: () => engineRef.current?.toggleMute(),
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

    // Pause / Victory / Game Over Modal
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
