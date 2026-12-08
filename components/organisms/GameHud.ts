import React from 'react';
import {
  FireSupportType,
  GameHudSnapshot,
  StructureType,
} from '@/lib/game/types';
import { TopStatusStrip } from '@/components/molecules/TopStatusStrip';
import { RadioAlertBar } from '@/components/molecules/RadioAlertBar';
import { FloatingCombatLayer } from '@/components/molecules/FloatingCombatLayer';
import {
  BuildAndSupportDock,
  DockTab,
} from '@/components/molecules/BuildAndSupportDock';

export interface GameHudProps {
  hud: GameHudSnapshot;
  activeTab: DockTab;
  onChangeTab: (tab: DockTab) => void;
  onStartNightEarly: () => void;
  onToggleCameraMode: () => void;
  onResetCamera: () => void;
  onToggleSlowMo: () => void;
  onToggleMusicMute: () => void;
  onToggleSfxMute: () => void;
  onTogglePause: () => void;
  onToggleDocked: () => void;
  onSelectBuild: (type: StructureType | null) => void;
  onSelectFireSupport: (type: FireSupportType | null) => void;
  onSelectUnit: (unitId: string, enterDirect: boolean) => void;
  onTriggerAbility: () => void;
  onUpgradeStructure: () => void;
  onRepairStructure: () => void;
  onSellStructure: () => void;
}

export function GameHud(props: GameHudProps): React.ReactElement {
  const {
    hud,
    activeTab,
    onChangeTab,
    onStartNightEarly,
    onToggleCameraMode,
    onResetCamera,
    onToggleSlowMo,
    onToggleMusicMute,
    onToggleSfxMute,
    onTogglePause,
    onToggleDocked,
    onSelectBuild,
    onSelectFireSupport,
    onSelectUnit,
    onTriggerAbility,
    onUpgradeStructure,
    onRepairStructure,
    onSellStructure,
  } = props;

  return React.createElement(
    React.Fragment,
    null,
    // 3D-projected floating combat text, boss bar, combo streak & Slow-Mo vignette
    React.createElement(FloatingCombatLayer, { hud }),

    // Perimeter Command HUD
    React.createElement(
      'div',
      {
        className:
          'fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4',
      },
      // Top Perimeter Cluster (Status Strip + Animated Portrait Radio Bar)
      React.createElement(
        'div',
        { className: 'flex flex-col gap-2 w-full' },
        React.createElement(TopStatusStrip, {
          hud,
          onStartNightEarly,
          onToggleCameraMode,
          onResetCamera,
          onToggleSlowMo,
          onToggleMusicMute,
          onToggleSfxMute,
          onTogglePause,
        }),
        React.createElement(RadioAlertBar, { hud })
      ),

      // Bottom Perimeter Collapsible Dock
      React.createElement(BuildAndSupportDock, {
        hud,
        activeTab,
        onChangeTab,
        onToggleDocked,
        onSelectBuild,
        onSelectFireSupport,
        onSelectUnit,
        onTriggerAbility,
        onUpgradeStructure,
        onRepairStructure,
        onSellStructure,
      })
    )
  );
}
