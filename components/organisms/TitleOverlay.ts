import React from 'react';
import { Award, Check, Play, Volume2, VolumeX } from 'lucide-react';
import {
  MetaUpgradesState,
  THEATERS,
  TheaterId,
} from '@/lib/game/types';
import { TacticalButton } from '@/components/atoms/TacticalButton';
import { TitleLockupSvg } from '@/components/atoms/TitleLockupSvg';

export interface TitleOverlayProps {
  selectedTheater: TheaterId;
  meta: MetaUpgradesState;
  muted: boolean;
  onSelectTheater: (id: TheaterId) => void;
  onStartMission: () => void;
  onOpenArmory: () => void;
  onToggleMute: () => void;
}

const THEATER_ORDER: TheaterId[] = [
  TheaterId.BOOT_CAMP,
  TheaterId.LA_COAST,
  TheaterId.FLORIDA_BEACH,
];

export function TitleOverlay(props: TitleOverlayProps): React.ReactElement {
  const {
    selectedTheater,
    meta,
    muted,
    onSelectTheater,
    onStartMission,
    onOpenArmory,
    onToggleMute,
  } = props;

  const currentTheater = THEATERS[selectedTheater];

  return React.createElement(
    'div',
    {
      className:
        'fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-10',
      style: {
        background:
          'linear-gradient(95deg, rgba(9, 14, 19, 0.90) 0%, rgba(9, 14, 19, 0.68) 44%, rgba(9, 14, 19, 0.08) 78%, rgba(9, 14, 19, 0) 100%)',
      },
    },
    // Top minimal row (sound toggle only)
    React.createElement(
      'div',
      { className: 'flex items-center justify-end pointer-events-auto' },
      React.createElement(TacticalButton, {
        label: muted ? 'Audio Off' : 'Audio On',
        icon: muted
          ? React.createElement(VolumeX, { className: 'w-4 h-4' })
          : React.createElement(Volume2, { className: 'w-4 h-4' }),
        variant: 'secondary',
        size: 'sm',
        onClick: onToggleMute,
      })
    ),

    // Main left-aligned command block leaving right 45%+ open for live 3D coastal diorama
    React.createElement(
      'div',
      { className: 'max-w-[540px] flex flex-col gap-6 pointer-events-auto my-auto' },
      React.createElement(TitleLockupSvg, null),

      React.createElement(
        'p',
        { className: 'text-sm sm:text-base text-[#cbd5e1] leading-relaxed max-w-[48ch]' },
        'Fortify one shared coastal base by day, hold back multi-vector night hordes, and zoom smoothly from tactical command straight into direct recruit, armor, patrol boat, or gunship control.'
      ),

      // Theater / Campaign Act Selector
      React.createElement(
        'div',
        { className: 'flex flex-col gap-2' },
        React.createElement(
          'div',
          { className: 'flex items-center justify-between text-xs text-[#94a3b8]' },
          React.createElement('span', { className: 'font-semibold text-[#e2e8f0]' }, 'Select Coastal Theater'),
          React.createElement(
            'span',
            { className: 'font-mono tabular-nums text-[#a3e635]' },
            `${meta.warBonds} War Bonds Available`
          )
        ),
        React.createElement(
          'div',
          { className: 'grid grid-cols-1 sm:grid-cols-3 gap-2' },
          ...THEATER_ORDER.map((tid) => {
            const cfg = THEATERS[tid];
            const active = selectedTheater === tid;
            const cleared = meta.clearedTheaters.includes(tid);
            return React.createElement(
              'button',
              {
                key: tid,
                type: 'button',
                onClick: () => onSelectTheater(tid),
                className: `p-3 rounded-md border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1a2f3d] border-[#38bdf8] text-white'
                    : 'bg-[#0e151b]/90 border-white/12 hover:border-white/28 text-[#cbd5e1]'
                }`,
              },
              React.createElement(
                'div',
                { className: 'flex items-center justify-between text-[11px] font-mono text-[#fbbf24]' },
                React.createElement('span', null, `${cfg.actLabel} · ${cfg.totalNights} Nights`),
                cleared ? React.createElement(Check, { className: 'w-3.5 h-3.5 text-[#4ade80]' }) : null
              ),
              React.createElement(
                'span',
                { className: 'text-xs font-semibold leading-snug' },
                cfg.name
              )
            );
          })
        ),
        React.createElement(
          'p',
          { className: 'text-xs text-[#94a3b8]' },
          `${currentTheater.subtitle} · Completion reward +${currentTheater.bondReward} Bonds`
        )
      ),

      // Primary CTAs
      React.createElement(
        'div',
        { className: 'flex flex-wrap items-center gap-3 pt-1' },
        React.createElement(TacticalButton, {
          label: 'Start Mission',
          hotkey: 'Enter',
          icon: React.createElement(Play, { className: 'w-4 h-4 fill-current' }),
          variant: 'primary',
          size: 'lg',
          onClick: onStartMission,
        }),
        React.createElement(TacticalButton, {
          label: 'Carrier Armory',
          icon: React.createElement(Award, { className: 'w-4 h-4 text-[#a3e635]' }),
          variant: 'secondary',
          size: 'lg',
          onClick: onOpenArmory,
        })
      )
    ),

    // Single flat control-hint line at bottom
    React.createElement(
      'div',
      {
        className:
          'text-xs font-mono text-[#94a3b8] tracking-tight flex flex-wrap items-center gap-x-3 gap-y-1',
      },
      React.createElement('span', null, 'WASD Pan / Move'),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement('span', null, 'Click Build / Fire'),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement('span', null, 'Right-Click Order Squad'),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement('span', null, 'V Direct Control'),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement('span', null, 'F / G / B Fire Support'),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement('span', null, 'Esc Pause')
    )
  );
}
