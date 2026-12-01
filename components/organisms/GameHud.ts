import React from 'react';
import {
  FireSupportType,
  GameHudSnapshot,
  StructureType,
} from '@/lib/game/types';
import { TopStatusStrip } from '@/components/molecules/TopStatusStrip';
import { RadioAlertBar } from '@/components/molecules/RadioAlertBar';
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
  onToggleMute: () => void;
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
    onToggleMute,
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
    'div',
    {
      className:
        'fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4',
    },
    // Top Perimeter Cluster (Status Strip + Compact Radio Objective)
    React.createElement(
      'div',
      { className: 'flex flex-col gap-2 w-full' },
      React.createElement(TopStatusStrip, {
        hud,
        onStartNightEarly,
        onToggleCameraMode,
        onToggleMute,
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
  );
}
