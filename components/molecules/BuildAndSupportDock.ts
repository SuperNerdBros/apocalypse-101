import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Hammer,
  Plane,
  Shield,
  Ship,
  Trash2,
  Users,
  Wrench,
  ArrowUpCircle,
} from 'lucide-react';
import {
  CameraControlMode,
  FIRE_SUPPORT_CATALOG,
  FireSupportType,
  GameHudSnapshot,
  STRUCTURE_CATALOG,
  StructureType,
} from '@/lib/game/types';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { TacticalButton } from '@/components/atoms/TacticalButton';

export type DockTab = 'build' | 'squad' | 'support';

export interface BuildAndSupportDockProps {
  hud: GameHudSnapshot;
  activeTab: DockTab;
  onChangeTab: (tab: DockTab) => void;
  onToggleDocked: () => void;
  onSelectBuild: (type: StructureType | null) => void;
  onSelectFireSupport: (type: FireSupportType | null) => void;
  onSelectUnit: (unitId: string, enterDirect: boolean) => void;
  onTriggerAbility: () => void;
  onUpgradeStructure: () => void;
  onRepairStructure: () => void;
  onSellStructure: () => void;
}

const ORDERED_STRUCTURES: StructureType[] = [
  StructureType.SANDBAG,
  StructureType.RAZOR_WIRE,
  StructureType.HMG_BUNKER,
  StructureType.MORTAR_PIT,
  StructureType.SEARCHLIGHT,
  StructureType.AMMO_DEPOT,
  StructureType.COMMS_RELAY,
  StructureType.MED_TENT,
];

const ORDERED_SUPPORTS: FireSupportType[] = [
  FireSupportType.AIR_STRIKE,
  FireSupportType.DESTROYER_SALVO,
  FireSupportType.NAPALM_RUN,
];

export function BuildAndSupportDock(
  props: BuildAndSupportDockProps
): React.ReactElement {
  const {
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
  } = props;

  const isDirect = hud.cameraMode === CameraControlMode.DIRECT;
  const activeUnit = hud.units.find((u) => u.id === hud.selectedUnitId) || hud.units[0];

  // Direct Control Compact Action Bar
  if (isDirect && activeUnit) {
    return React.createElement(
      'div',
      { className: 'pointer-events-auto mx-auto w-full max-w-[780px] flex flex-col items-center' },
      React.createElement(
        'div',
        {
          className:
            'w-full px-4 py-2.5 bg-[#0d1318]/92 border border-[#38bdf8]/40 rounded-md flex flex-wrap items-center justify-between gap-3',
        },
        React.createElement(
          'div',
          { className: 'flex items-center gap-3' },
          React.createElement(Crosshair, { className: 'w-4 h-4 text-[#38bdf8]' }),
          React.createElement(
            'div',
            { className: 'flex flex-col' },
            React.createElement(
              'span',
              { className: 'font-display font-bold text-sm text-white leading-tight' },
              `${activeUnit.callsign} · ${activeUnit.weaponLabel} · ${rankLabel(activeUnit.rank)}`
            ),
            React.createElement(
              'span',
              { className: 'text-[11px] text-[#94a3b8]' },
              `WASD Move · Hold LMB Fire · Space Special · Shift ${activeUnit.dashCooldown > 0 ? `Sprint (${activeUnit.dashCooldown.toFixed(1)}s)` : 'Sprint'} · 1-7 Swap`
            ),
            React.createElement(XpBar, { xp: activeUnit.xp, next: activeUnit.xpNext, rank: activeUnit.rank })
          )
        ),
        React.createElement(
          'div',
          { className: 'flex items-center gap-3' },
          React.createElement(
            'div',
            { className: 'w-28 flex flex-col gap-1' },
            React.createElement(
              'div',
              { className: 'flex justify-between text-[10px] font-mono tabular-nums text-[#cbd5e1]' },
              React.createElement('span', null, 'Armor'),
              React.createElement('span', null, `${activeUnit.hp}/${activeUnit.maxHp}`)
            ),
            React.createElement(ProgressBar, {
              value: activeUnit.hp,
              max: activeUnit.maxHp,
              barClass: 'bg-[#38bdf8]',
            })
          ),
          React.createElement(TacticalButton, {
            label:
              activeUnit.abilityCooldown > 0
                ? `${activeUnit.abilityName} (${activeUnit.abilityCooldown}s)`
                : activeUnit.abilityName,
            hotkey: 'Space',
            variant: activeUnit.abilityCooldown > 0 ? 'secondary' : 'primary',
            size: 'sm',
            disabled: activeUnit.abilityCooldown > 0,
            onClick: onTriggerAbility,
          })
        )
      )
    );
  }

  // Unified Collapsible Bottom Tactical Dock
  const selStruct = hud.selectedStructure;

  return React.createElement(
    'div',
    {
      className: 'pointer-events-auto mx-auto w-full max-w-[960px] flex flex-col items-center',
    },
    // Collapse / Expand Handle (Zen Mode)
    React.createElement(
      'button',
      {
        type: 'button',
        onClick: onToggleDocked,
        className:
          'px-3 py-1 bg-[#0d1318]/92 border border-b-0 border-white/14 rounded-t-md text-[11px] font-medium text-[#cbd5e1] hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors',
      },
      hud.controlsDocked
        ? React.createElement(ChevronDown, { className: 'w-3.5 h-3.5' })
        : React.createElement(ChevronUp, { className: 'w-3.5 h-3.5' }),
      hud.controlsDocked ? 'Hide Dock (H)' : 'Show Dock (H)'
    ),

    hud.controlsDocked
      ? React.createElement(
          'div',
          {
            className:
              'w-full bg-[#0d1318]/94 border border-white/14 rounded-md p-2.5 flex flex-col gap-2.5',
          },
          // Top row: Tab selector + contextual hint or structure inspector
          React.createElement(
            'div',
            { className: 'flex items-center justify-between gap-3 border-b border-white/10 pb-2' },
            React.createElement(
              'div',
              { className: 'flex items-center gap-1.5' },
              React.createElement(TacticalButton, {
                label: 'Fortify Base',
                icon: React.createElement(Hammer, { className: 'w-3.5 h-3.5' }),
                variant: activeTab === 'build' ? 'active' : 'ghost',
                size: 'sm',
                onClick: () => onChangeTab('build'),
              }),
              React.createElement(TacticalButton, {
                label: 'Squad & Vehicles',
                icon: React.createElement(Users, { className: 'w-3.5 h-3.5' }),
                variant: activeTab === 'squad' ? 'active' : 'ghost',
                size: 'sm',
                onClick: () => onChangeTab('squad'),
              }),
              React.createElement(TacticalButton, {
                label: 'Carrier Fire Support',
                icon: React.createElement(Plane, { className: 'w-3.5 h-3.5' }),
                variant: activeTab === 'support' ? 'active' : 'ghost',
                size: 'sm',
                onClick: () => onChangeTab('support'),
              })
            ),

            // Selected structure quick controls (Upgrade / Repair / Sell) or concise instruction
            selStruct
              ? React.createElement(
                  'div',
                  { className: 'flex items-center gap-2' },
                  React.createElement(
                    'span',
                    { className: 'text-xs font-semibold text-white whitespace-nowrap' },
                    `${selStruct.name} · Tier ${selStruct.level}`
                  ),
                  React.createElement(
                    'span',
                    { className: 'text-[11px] font-mono tabular-nums text-[#94a3b8]' },
                    `${selStruct.hp}/${selStruct.maxHp} HP`
                  ),
                  selStruct.level < selStruct.maxLevel
                    ? React.createElement(TacticalButton, {
                        label: `Upgrade (${selStruct.upgradeCost})`,
                        icon: React.createElement(ArrowUpCircle, { className: 'w-3.5 h-3.5' }),
                        variant: 'primary',
                        size: 'sm',
                        disabled: hud.supplies < selStruct.upgradeCost,
                        onClick: onUpgradeStructure,
                      })
                    : null,
                  selStruct.repairCost > 0
                    ? React.createElement(TacticalButton, {
                        label: `Repair (${selStruct.repairCost})`,
                        icon: React.createElement(Wrench, { className: 'w-3.5 h-3.5' }),
                        variant: 'secondary',
                        size: 'sm',
                        disabled: hud.supplies < selStruct.repairCost,
                        onClick: onRepairStructure,
                      })
                    : null,
                  React.createElement(TacticalButton, {
                    label: `Salvage +${selStruct.sellRefund}`,
                    icon: React.createElement(Trash2, { className: 'w-3.5 h-3.5' }),
                    variant: 'danger',
                    size: 'sm',
                    onClick: onSellStructure,
                  })
                )
              : React.createElement(
                  'span',
                  { className: 'text-[11px] text-[#94a3b8] hidden md:inline truncate' },
                  hud.selectedBuildType
                    ? 'Left-Click green grid cell to build · Right-Click cancel'
                    : hud.selectedFireSupport
                    ? 'Left-Click battlefield to call strike · Right-Click cancel'
                    : 'Right-Click ground to move unit · Double-Click unit or press V for Direct Control'
                )
          ),

          // Active Tab Body
          activeTab === 'build'
            ? React.createElement(
                'div',
                { className: 'grid grid-cols-4 sm:grid-cols-8 gap-1.5' },
                ...ORDERED_STRUCTURES.map((type) => {
                  const spec = STRUCTURE_CATALOG[type];
                  const locked = spec.unlockDay > hud.day;
                  const active = hud.selectedBuildType === type;
                  const affordable =
                    hud.supplies >= spec.costSupplies && hud.munitions >= spec.costMunitions;
                  return React.createElement(
                    'button',
                    {
                      key: type,
                      type: 'button',
                      disabled: locked,
                      title: `${spec.name}: ${spec.description}`,
                      onClick: () => onSelectBuild(type),
                      className: `px-2 py-2 rounded-md border text-left flex flex-col justify-between gap-1 transition-colors cursor-pointer ${
                        locked
                          ? 'bg-[#10161c] border-white/6 opacity-40 cursor-not-allowed'
                          : active
                          ? 'bg-[#1e3a4c] border-[#38bdf8] text-white'
                          : affordable
                          ? 'bg-[#141d24] border-white/12 hover:border-white/30 text-[#e2e8f0]'
                          : 'bg-[#14191e] border-white/8 text-[#94a3b8]'
                      }`,
                    },
                    React.createElement(
                      'div',
                      { className: 'flex items-center justify-between gap-1' },
                      React.createElement(
                        'span',
                        { className: 'text-[11px] font-semibold leading-tight truncate' },
                        spec.shortName
                      ),
                      React.createElement(Shield, {
                        className: `w-3 h-3 shrink-0 ${
                          spec.category === 'support' ? 'text-[#4ade80]' : 'text-[#fbbf24]'
                        }`,
                      })
                    ),
                    React.createElement(
                      'div',
                      { className: 'text-[10px] font-mono tabular-nums text-[#94a3b8] truncate' },
                      locked
                        ? `Day ${spec.unlockDay}`
                        : spec.costMunitions > 0
                        ? `${spec.costSupplies}S · ${spec.costMunitions}M`
                        : `${spec.costSupplies}S`
                    )
                  );
                })
              )
            : activeTab === 'squad'
            ? React.createElement(
                'div',
                { className: 'grid grid-cols-4 sm:grid-cols-7 gap-1.5' },
                ...hud.units.map((u) => {
                  const selected = hud.selectedUnitId === u.id;
                  return React.createElement(
                    'button',
                    {
                      key: u.id,
                      type: 'button',
                      disabled: !u.unlocked,
                      onClick: () => onSelectUnit(u.id, false),
                      onDoubleClick: () => onSelectUnit(u.id, true),
                      title: `${u.callsign} (${u.weaponLabel}) — Double-click for Direct Control`,
                      className: `px-2 py-1.5 rounded-md border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                        !u.unlocked
                          ? 'bg-[#10161c] border-white/6 opacity-35 cursor-not-allowed'
                          : selected
                          ? 'bg-[#1e3a4c] border-[#38bdf8] text-white'
                          : 'bg-[#141d24] border-white/12 hover:border-white/30 text-[#e2e8f0]'
                      }`,
                    },
                    React.createElement(
                      'div',
                      { className: 'flex items-center justify-between text-[11px]' },
                      React.createElement('span', { className: 'font-semibold truncate' }, u.callsign),
                      React.createElement(
                        'span',
                        { className: 'font-mono text-[10px] text-[#94a3b8] flex items-center gap-1' },
                        u.rank > 1
                          ? React.createElement('span', { className: 'text-[#e8c66a]', title: rankLabel(u.rank) }, '★'.repeat(u.rank - 1))
                          : null,
                        u.hotkey
                      )
                    ),
                    !u.unlocked
                      ? React.createElement(
                          'span',
                          { className: 'text-[10px] font-mono text-[#94a3b8]' },
                          'Day 3'
                        )
                      : !u.alive
                      ? React.createElement(
                          'span',
                          { className: 'text-[10px] font-mono text-[#f87171]' },
                          `Med ${u.respawnTimer}s`
                        )
                      : React.createElement(ProgressBar, {
                          value: u.hp,
                          max: u.maxHp,
                          barClass: u.isVehicle ? 'bg-[#fbbf24]' : 'bg-[#4ade80]',
                          heightClass: 'h-1',
                        })
                  );
                })
              )
            : React.createElement(
                'div',
                { className: 'grid grid-cols-1 sm:grid-cols-3 gap-2' },
                ...ORDERED_SUPPORTS.map((type) => {
                  const spec = FIRE_SUPPORT_CATALOG[type];
                  const locked = spec.unlockDay > hud.day;
                  const cd = hud.fireSupportCooldowns[type];
                  const active = hud.selectedFireSupport === type;
                  const canUse = !locked && cd <= 0 && hud.munitions >= spec.costMunitions;
                  const IconComp =
                    type === FireSupportType.AIR_STRIKE
                      ? Plane
                      : type === FireSupportType.DESTROYER_SALVO
                      ? Ship
                      : Flame;

                  return React.createElement(
                    'button',
                    {
                      key: type,
                      type: 'button',
                      disabled: locked || cd > 0,
                      onClick: () => onSelectFireSupport(type),
                      className: `px-3 py-2 rounded-md border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        locked
                          ? 'bg-[#10161c] border-white/6 opacity-40 cursor-not-allowed'
                          : active
                          ? 'bg-[#45171b] border-[#ef4444] text-white'
                          : canUse
                          ? 'bg-[#141d24] border-white/14 hover:border-[#f59e0b] text-[#edf2f4]'
                          : 'bg-[#14191e] border-white/8 text-[#94a3b8]'
                      }`,
                    },
                    React.createElement(
                      'div',
                      { className: 'flex items-center gap-2.5 min-w-0' },
                      React.createElement(IconComp, {
                        className: 'w-4 h-4 shrink-0 text-[#f59e0b]',
                      }),
                      React.createElement(
                        'div',
                        { className: 'flex flex-col min-w-0' },
                        React.createElement(
                          'span',
                          { className: 'text-xs font-semibold truncate' },
                          `${spec.name} (${spec.hotkey})`
                        ),
                        React.createElement(
                          'span',
                          { className: 'text-[10px] text-[#94a3b8] truncate' },
                          spec.description
                        )
                      )
                    ),
                    React.createElement(
                      'span',
                      { className: 'text-xs font-mono tabular-nums font-semibold shrink-0 text-[#38bdf8]' },
                      locked ? `Day ${spec.unlockDay}` : cd > 0 ? `${cd}s` : `${spec.costMunitions}M`
                    )
                  );
                })
              )
        )
      : null
  );
}

const RANK_NAMES = ['Recruit', 'Private', 'Corporal', 'Sergeant', 'Veteran'];
function rankLabel(rank: number): string {
  return RANK_NAMES[Math.min(rank, RANK_NAMES.length) - 1] ?? 'Recruit';
}

function XpBar(props: { xp: number; next: number; rank: number }): React.ReactElement {
  const max = props.rank >= RANK_NAMES.length;
  const pct = max ? 100 : Math.min(100, (props.xp / Math.max(1, props.next)) * 100);
  return React.createElement(
    'div',
    { className: 'mt-1 h-[3px] w-48 bg-white/10 rounded-full overflow-hidden', title: max ? 'Max rank' : `${props.xp}/${props.next} XP` },
    React.createElement('div', { className: 'h-full bg-[#e8c66a] transition-all duration-300', style: { width: `${pct}%` } })
  );
}
