import React from 'react';
import { Clock, Flame, Skull } from 'lucide-react';
import { FloatingPopupHud, GameHudSnapshot } from '@/lib/game/types';

export interface FloatingCombatLayerProps {
  hud: GameHudSnapshot;
}

const POPUP_COLORS: Record<FloatingPopupHud['tone'], string> = {
  hit: '#f8fafc',
  crit: '#fde047',
  heal: '#4ade80',
  supply: '#fbbf24',
  blast: '#fb923c',
};

export function FloatingCombatLayer(
  props: FloatingCombatLayerProps
): React.ReactElement {
  const { hud } = props;
  const bossPct = hud.bossActive
    ? Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100))
    : 0;

  return React.createElement(
    'div',
    {
      className: 'fixed inset-0 z-10 pointer-events-none overflow-hidden select-none',
    },
    // Subtle Tactical Slow-Mo perimeter vignette (no backdrop-filter over WebGL)
    hud.slowMoActive
      ? React.createElement(
          'div',
          {
            className: 'fixed inset-0 pointer-events-none',
            style: {
              boxShadow:
                'inset 0 0 0 2px rgba(56, 189, 248, 0.50), inset 0 0 68px rgba(14, 165, 233, 0.22)',
            },
          },
          React.createElement(
            'div',
            {
              className:
                'absolute top-[118px] left-1/2 -translate-x-1/2 px-3 py-1 bg-[#082f49]/92 border border-[#38bdf8]/60 rounded-sm flex items-center gap-2 font-mono text-[11px] tracking-wider text-[#bae6fd]',
            },
            React.createElement(Clock, { className: 'w-3.5 h-3.5 text-[#38bdf8]' }),
            'TACTICAL SLOW-MO · 0.25x · SHIFT TO RESUME'
          )
        )
      : null,

    // Pack Alpha Boss Health Bar
    hud.bossActive
      ? React.createElement(
          'div',
          {
            className: `absolute ${
              hud.slowMoActive ? 'top-[152px]' : 'top-[120px]'
            } left-1/2 -translate-x-1/2 w-[min(480px,84vw)] px-3 py-2 bg-[#160b0d]/92 border border-[#ef4444]/60 rounded-md flex flex-col gap-1.5`,
          },
          React.createElement(
            'div',
            { className: 'flex items-center justify-between text-xs' },
            React.createElement(
              'div',
              { className: 'flex items-center gap-1.5 font-display font-bold tracking-wider text-[#fca5a5]' },
              React.createElement(Skull, { className: 'w-3.5 h-3.5 text-[#ef4444]' }),
              hud.bossName
            ),
            React.createElement(
              'span',
              { className: 'font-mono tabular-nums text-[11px] text-[#fecaca]' },
              `${hud.bossHp} / ${hud.bossMaxHp}`
            )
          ),
          React.createElement(
            'div',
            { className: 'h-2.5 w-full bg-black/75 rounded-sm overflow-hidden border border-[#ef4444]/30' },
            React.createElement('div', {
              className: 'h-full transition-[width] duration-150',
              style: {
                width: `${bossPct}%`,
                background: 'linear-gradient(90deg, #991b1b 0%, #ef4444 65%, #fb923c 100%)',
              },
            })
          )
        )
      : null,

    // Live Killstreak / Combo Callout (top-right, unobstructed center)
    hud.comboCount >= 3
      ? React.createElement(
          'div',
          {
            className:
              'absolute right-4 top-[122px] px-3 py-2 bg-[#12171e]/90 border border-[#f59e0b]/45 rounded-md flex flex-col items-end gap-1',
          },
          React.createElement(
            'div',
            { className: 'flex items-center gap-1.5' },
            React.createElement(Flame, { className: 'w-4 h-4 text-[#f59e0b]' }),
            React.createElement(
              'span',
              {
                className:
                  'font-display font-extrabold text-2xl leading-none tabular-nums text-[#fde047]',
              },
              `${hud.comboCount}x`
            )
          ),
          React.createElement(
            'span',
            { className: 'font-mono text-[10px] tracking-widest text-[#fbbf24]' },
            'KILL STREAK'
          ),
          React.createElement(
            'div',
            { className: 'w-20 h-1 bg-white/12 rounded-sm overflow-hidden' },
            React.createElement('div', {
              className: 'h-full bg-[#fbbf24]',
              style: {
                width: `${Math.max(0, Math.min(100, (hud.comboTimer / 4.2) * 100))}%`,
              },
            })
          )
        )
      : null,

    // 3D-to-Screen Projected Floating Combat Popups (compositor transform only)
    ...hud.floatingPopups.map((p) => {
      const color = POPUP_COLORS[p.tone] || '#ffffff';
      const isHeavy = p.tone === 'crit' || p.tone === 'blast';
      return React.createElement(
        'div',
        {
          key: p.id,
          className: `absolute top-0 left-0 font-display font-extrabold whitespace-nowrap tabular-nums ${
            isHeavy ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
          }`,
          style: {
            color,
            opacity: p.opacity,
            transform: `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%) scale(${p.scale})`,
            textShadow:
              '-1px -1px 0 #090d12, 1px -1px 0 #090d12, -1px 1px 0 #090d12, 1px 1px 0 #090d12, 0 2px 6px rgba(0,0,0,0.8)',
            willChange: 'transform, opacity',
          },
        },
        p.text
      );
    })
  );
}
