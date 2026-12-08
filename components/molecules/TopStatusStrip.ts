import React from 'react';
import {
  Clock,
  CloudRain,
  Compass,
  Crosshair,
  Eye,
  Moon,
  Music,
  Pause,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraControlMode,
  DayPhase,
  GameHudSnapshot,
  THEATERS,
  WeatherType,
} from '@/lib/game/types';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { StatReadout } from '@/components/atoms/StatReadout';
import { TacticalButton } from '@/components/atoms/TacticalButton';

export interface TopStatusStripProps {
  hud: GameHudSnapshot;
  onStartNightEarly: () => void;
  onToggleCameraMode: () => void;
  onResetCamera: () => void;
  onToggleSlowMo: () => void;
  onToggleMusicMute: () => void;
  onToggleSfxMute: () => void;
  onTogglePause: () => void;
}

export function TopStatusStrip(props: TopStatusStripProps): React.ReactElement {
  const {
    hud,
    onStartNightEarly,
    onToggleCameraMode,
    onResetCamera,
    onToggleSlowMo,
    onToggleMusicMute,
    onToggleSfxMute,
    onTogglePause,
  } = props;
  const theater = THEATERS[hud.theaterId];
  const isNight = hud.phase === DayPhase.NIGHT;
  const isDirect = hud.cameraMode === CameraControlMode.DIRECT;

  const weatherIcon =
    hud.weather === WeatherType.STORM
      ? React.createElement(CloudRain, { className: 'w-4 h-4 text-[#60a5fa]' })
      : hud.weather === WeatherType.DUSK
      ? React.createElement(Sunset, { className: 'w-4 h-4 text-[#fb923c]' })
      : isNight
      ? React.createElement(Moon, { className: 'w-4 h-4 text-[#38bdf8]' })
      : React.createElement(Sun, { className: 'w-4 h-4 text-[#f59e0b]' });

  return React.createElement(
    'div',
    {
      className:
        'pointer-events-auto w-full max-w-[1400px] mx-auto px-3.5 py-2 bg-[#0d1318]/92 border border-white/12 rounded-md flex items-center justify-between gap-3',
    },
    // Left: Theater, Day, Weather & Phase Timer
    React.createElement(
      'div',
      { className: 'flex items-center gap-2.5 min-w-0' },
      React.createElement(
        'div',
        { className: 'flex items-center gap-2 shrink-0' },
        weatherIcon,
        React.createElement(
          'span',
          { className: 'font-display font-bold text-sm tracking-wide text-white whitespace-nowrap' },
          `${isNight ? 'Night' : 'Day'} ${hud.day} / ${hud.totalNights}`
        )
      ),
      React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
      React.createElement(
        'span',
        { className: 'text-xs text-[#94a3b8] truncate hidden xl:inline' },
        `${theater.actLabel}: ${theater.name}`
      ),
      React.createElement('span', { className: 'text-white/25 hidden xl:inline', 'aria-hidden': true }, '·'),
      isNight
        ? React.createElement(StatReadout, {
            label: 'Hostiles',
            value: `${hud.waveZombiesRemaining}/${hud.waveZombiesTotal}`,
            accentClass: 'text-[#f87171]',
          })
        : React.createElement(
            'div',
            { className: 'flex items-center gap-2' },
            React.createElement(StatReadout, {
              label: hud.weather === WeatherType.DUSK ? 'Dusk' : 'Prep',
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
      { className: 'flex items-center gap-4 shrink-0' },
      React.createElement(
        'div',
        { className: 'flex flex-col gap-1 w-28 sm:w-36' },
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
        { className: 'flex items-center gap-3.5' },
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

    // Right: Slow-Mo, View Mode, Music/SFX & Pause
    React.createElement(
      'div',
      { className: 'flex items-center gap-1.5 shrink-0' },
      React.createElement(TacticalButton, {
        label: hud.slowMoActive ? 'Slow-Mo On' : 'Slow-Mo',
        hotkey: 'Shift',
        icon: React.createElement(Clock, { className: 'w-3.5 h-3.5' }),
        variant: hud.slowMoActive ? 'active' : 'secondary',
        size: 'sm',
        title: 'Toggle Tactical Slow-Mo (0.25x Speed)',
        onClick: onToggleSlowMo,
      }),
      React.createElement(TacticalButton, {
        label: isDirect ? 'Tactical' : 'Direct',
        hotkey: 'V',
        icon: isDirect
          ? React.createElement(Eye, { className: 'w-3.5 h-3.5' })
          : React.createElement(Crosshair, { className: 'w-3.5 h-3.5' }),
        variant: isDirect ? 'active' : 'secondary',
        size: 'sm',
        onClick: onToggleCameraMode,
      }),
      React.createElement(TacticalButton, {
        icon: React.createElement(Compass, { className: 'w-4 h-4' }),
        variant: 'ghost',
        size: 'sm',
        title: 'Reset Camera Angle & Center (R)',
        onClick: onResetCamera,
      }),
      React.createElement(TacticalButton, {
        icon: React.createElement(Music, {
          className: `w-4 h-4 ${hud.musicMuted ? 'opacity-35' : 'text-[#38bdf8]'}`,
        }),
        variant: 'ghost',
        size: 'sm',
        title: hud.musicMuted ? 'Unmute Music' : 'Mute Music',
        onClick: onToggleMusicMute,
      }),
      React.createElement(TacticalButton, {
        icon: hud.sfxMuted
          ? React.createElement(VolumeX, { className: 'w-4 h-4 opacity-45' })
          : React.createElement(Volume2, { className: 'w-4 h-4' }),
        variant: 'ghost',
        size: 'sm',
        title: hud.sfxMuted ? 'Unmute SFX' : 'Mute SFX',
        onClick: onToggleSfxMute,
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
