import React from 'react';
import { Award, X } from 'lucide-react';
import {
  getUpgradeCost,
  META_UPGRADE_SPECS,
  MetaUpgradeKey,
} from '@/lib/game/storage';
import { MetaUpgradesState } from '@/lib/game/types';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { TacticalButton } from '@/components/atoms/TacticalButton';

export interface ArmoryModalProps {
  meta: MetaUpgradesState;
  onPurchaseUpgrade: (key: MetaUpgradeKey) => void;
  onClose: () => void;
}

export function ArmoryModal(props: ArmoryModalProps): React.ReactElement {
  const { meta, onPurchaseUpgrade, onClose } = props;

  return React.createElement(
    'div',
    {
      className:
        'fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 pointer-events-auto',
    },
    React.createElement(
      'div',
      {
        className:
          'w-full max-w-[640px] bg-[#0e151b] border border-white/16 rounded-lg p-6 flex flex-col gap-5',
      },
      // Header
      React.createElement(
        'div',
        { className: 'flex items-center justify-between gap-4 border-b border-white/10 pb-4' },
        React.createElement(
          'div',
          { className: 'flex flex-col gap-1' },
          React.createElement(
            'h2',
            { className: 'font-display font-bold text-2xl text-white tracking-wide' },
            'Carrier Armory Upgrades'
          ),
          React.createElement(
            'p',
            { className: 'text-xs text-[#94a3b8]' },
            'Persistent base and squad improvements carried across all coastal theaters.'
          )
        ),
        React.createElement(
          'div',
          { className: 'flex items-center gap-4' },
          React.createElement(
            'div',
            { className: 'flex items-center gap-1.5 text-sm font-mono tabular-nums font-semibold text-[#a3e635]' },
            React.createElement(Award, { className: 'w-4 h-4' }),
            `${meta.warBonds} Bonds`
          ),
          React.createElement(TacticalButton, {
            icon: React.createElement(X, { className: 'w-4 h-4' }),
            variant: 'ghost',
            size: 'sm',
            onClick: onClose,
          })
        )
      ),

      // Upgrade Rows
      React.createElement(
        'div',
        { className: 'flex flex-col gap-3' },
        ...META_UPGRADE_SPECS.map((spec) => {
          const level = meta[spec.key];
          const maxed = level >= spec.maxLevel;
          const cost = getUpgradeCost(spec, level);
          const canBuy = !maxed && meta.warBonds >= cost;

          return React.createElement(
            'div',
            {
              key: spec.key,
              className:
                'p-3.5 rounded-md bg-[#141d25] border border-white/10 flex items-center justify-between gap-4',
            },
            React.createElement(
              'div',
              { className: 'flex flex-col gap-1.5 flex-1 min-w-0' },
              React.createElement(
                'div',
                { className: 'flex items-center justify-between gap-2' },
                React.createElement(
                  'span',
                  { className: 'text-sm font-semibold text-white' },
                  spec.title
                ),
                React.createElement(
                  'span',
                  { className: 'text-xs font-mono tabular-nums text-[#fbbf24]' },
                  `Tier ${level} / ${spec.maxLevel}`
                )
              ),
              React.createElement(
                'p',
                { className: 'text-xs text-[#94a3b8]' },
                spec.effectText
              ),
              React.createElement(ProgressBar, {
                value: level,
                max: spec.maxLevel,
                barClass: 'bg-[#f59e0b]',
                heightClass: 'h-1',
              })
            ),
            React.createElement(TacticalButton, {
              label: maxed ? 'Maxed' : `${cost} Bonds`,
              variant: canBuy ? 'primary' : 'secondary',
              size: 'sm',
              disabled: !canBuy,
              onClick: () => onPurchaseUpgrade(spec.key),
            })
          );
        })
      ),

      // Footer
      React.createElement(
        'div',
        { className: 'flex items-center justify-between pt-2 border-t border-white/10 text-xs text-[#94a3b8]' },
        React.createElement(
          'span',
          { className: 'font-mono tabular-nums' },
          `Eliminations: ${meta.totalKills} · Best Night: ${meta.bestNightCleared} · Best Streak: ${meta.bestCombo}x`
        ),
        React.createElement(TacticalButton, {
          label: 'Done',
          variant: 'secondary',
          size: 'sm',
          onClick: onClose,
        })
      )
    )
  );
}
