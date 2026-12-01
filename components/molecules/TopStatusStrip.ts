import React from 'react';
import {
  Crosshair,
  Eye,
  Moon,
  Pause,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraControlMode,
  DayPhase,
  GameHudSnapshot,
  THEATERS,
} from '@/lib/game/types';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { StatReadout } from '@/components/atoms/StatReadout';
import { TacticalButton } from '@/components/atoms/TacticalButton';

export interface TopStatusStripProps {
  hud: GameHudSnapshot;
  onStartNightEarly: () => void;
  onToggleCameraMode: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function TopStatusStrip(props: TopStatusStripProps): React.ReactElement {
  const { hud, onStartNightEarly, onToggleCameraMode, onToggleMute, onTogglePause } = props;
  const theater = THEATERS[hud.theaterId];
  const isNight = hud.phase === DayPhase.NIGHT;
  const isDirect = hud.cameraMode === CameraControlMode.DIRECT;

  return React.createElement(
    'div',
    {
      className:
        'pointer-events-auto w-full max-w-[1380px] mx-auto px-4 py-2 bg-[#0d1318]/92 border border-white/12 rounded-md flex items-center justify-between gap-4',
    },
    // Left: Theater, Day & Phase Timer
    React.createElement(
      'div',
      { className: 'flex items-center gap-3 min-w-0' },
      React.createElement(
        'div',
        { className: 'flex items-center gap-2 shrink-0' },
        isNight
          ? React.createElement(Moon, { className: 'w-4 h-4 text-[#38bdf8]' })
          : React.createElement(Sun, { className: 'w-4 h-4 text-[#f59e0b]' }),
        React.createElement(
          'span',
          { className: 'font-display font-bold text-sm tracking-wide text-white whitespace-nowrap' },
          `${isNight ? 'Night' : 'Day'} ${hud.day} / ${hud.totalNights}`
        )
      ),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement(
        'span',
        { className: 'text-xs text-[#94a3b8] truncate hidden md:inline' },
        `${theater.actLabel}: ${theater.name}`
      ),
      React.createElement('span', { className: 'text-white/25 hidden md:inline', 'aria-hidden': true }, '·'),
      isNight
        ? React.createElement(StatReadout, {
            label: 'Hostiles',
            value: `${hud.waveZombiesRemaining}/${hud.waveZombiesTotal}`,
            accentClass: 'text-[#f87171]',
          })
        : React.createElement(
            'div',
            { className: 'flex items-center gap-2.5' },
            React.createElement(StatReadout, {
              label: 'Dusk',
              value: `${hud.phaseTimer}s`,
              accentClass: 'text-[#fbbf24]',
            }),
            React.createElement(TacticalButton, {
              label: 'Start Night',
              variant: 'primary',
              size: 'sm',
              onClick: onStartNightEarly,
            })
          )
    ),

    // Center: Command HQ Integrity + Resources
    React.createElement(
      'div',
      { className: 'flex items-center gap-5 shrink-0' },
      React.createElement(
        'div',
        { className: 'flex flex-col gap-1 w-32 sm:w-40' },
        React.createElement(
          'div',
          { className: 'flex items-center justify-between text-[11px]' },
          React.createElement('span', { className: 'text-[#94a3b8] font-medium' }, 'Base HQ'),
          React.createElement(
            'span',
            { className: 'font-mono tabular-nums font-semibold text-[#edf2f4]' },
            `${hud.hqHp}/${hud.hqMaxHp}`
          )
        ),
        React.createElement(ProgressBar, {
          value: hud.hqHp,
          max: hud.hqMaxHp,
          barClass:
            hud.hqHp / Math.max(1, hud.hqMaxHp) < 0.35 ? 'bg-[#ef4444]' : 'bg-[#22c55e]',
        })
      ),
      React.createElement(
        'div',
        { className: 'flex items-center gap-4' },
        React.createElement(StatReadout, {
          label: 'Supplies',
          value: hud.supplies,
          accentClass: 'text-[#fbbf24]',
        }),
        React.createElement(StatReadout, {
          label: 'Munitions',
          value: hud.munitions,
          accentClass: 'text-[#38bdf8]',
        }),
        React.createElement(StatReadout, {
          label: 'Bonds',
          value: `+${hud.warBondsEarned}`,
          accentClass: 'text-[#a3e635]',
          className: 'hidden lg:flex',
        })
      )
    ),

    // Right: View Mode, Sound & Pause
    React.createElement(
      'div',
      { className: 'flex items-center gap-1.5 shrink-0' },
      React.createElement(TacticalButton, {
        label: isDirect ? 'Tactical View' : 'Direct Control',
        hotkey: 'V',
        icon: isDirect
          ? React.createElement(Eye, { className: 'w-3.5 h-3.5' })
          : React.createElement(Crosshair, { className: 'w-3.5 h-3.5' }),
        variant: isDirect ? 'active' : 'secondary',
        size: 'sm',
        onClick: onToggleCameraMode,
      }),
      React.createElement(TacticalButton, {
        icon: hud.muted
          ? React.createElement(VolumeX, { className: 'w-4 h-4' })
          : React.createElement(Volume2, { className: 'w-4 h-4' }),
        variant: 'ghost',
        size: 'sm',
        title: hud.muted ? 'Unmute Audio' : 'Mute Audio',
        onClick: onToggleMute,
      }),
      React.createElement(TacticalButton, {
        icon: React.createElement(Pause, { className: 'w-4 h-4' }),
        variant: 'ghost',
        size: 'sm',
        title: 'Pause (Esc)',
        onClick: onTogglePause,
      })
    )
  );
}
