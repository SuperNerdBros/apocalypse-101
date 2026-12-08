import React from 'react';
import { Award, Home, Play, RotateCcw } from 'lucide-react';
import {
  GameHudSnapshot,
  GameScreen,
  THEATERS,
  TheaterId,
} from '@/lib/game/types';
import { PixelPortraitCanvas } from '@/components/atoms/PixelPortraitCanvas';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { RankBadge } from '@/components/atoms/RankBadge';
import { StatReadout } from '@/components/atoms/StatReadout';
import { TacticalButton } from '@/components/atoms/TacticalButton';

export interface GameModalOverlayProps {
  hud: GameHudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onNextTheater: (nextId: TheaterId) => void;
  onOpenArmory: () => void;
  onReturnTitle: () => void;
}

const NEXT_THEATER_MAP: Partial<Record<TheaterId, TheaterId>> = {
  [TheaterId.BOOT_CAMP]: TheaterId.LA_COAST,
  [TheaterId.LA_COAST]: TheaterId.FLORIDA_BEACH,
};

export function GameModalOverlay(
  props: GameModalOverlayProps
): React.ReactElement | null {
  const { hud, onResume, onRestart, onNextTheater, onOpenArmory, onReturnTitle } = props;

  if (
    hud.screen !== GameScreen.PAUSED &&
    hud.screen !== GameScreen.VICTORY &&
    hud.screen !== GameScreen.GAME_OVER
  ) {
    return null;
  }

  const theater = THEATERS[hud.theaterId];
  const nextTheaterId = NEXT_THEATER_MAP[hud.theaterId];

  const isPaused = hud.screen === GameScreen.PAUSED;
  const isVictory = hud.screen === GameScreen.VICTORY;
  const grade = hud.lastGrade;

  const heading = isPaused
    ? 'Operations Paused'
    : isVictory
    ? `${theater.actLabel} Cleared`
    : 'Perimeter Overrun';

  const subtitle = isPaused
    ? `${theater.name} · Day ${hud.day} of ${hud.totalNights}`
    : isVictory
    ? `Carrier task force secured ${theater.name}. All night waves eliminated.`
    : `Command HQ fell on Day ${hud.day}. Reinforce your Armory with earned War Bonds and deploy again.`;

  return React.createElement(
    'div',
    {
      className:
        'fixed inset-0 z-30 flex items-center justify-center bg-black/74 p-4 pointer-events-auto',
    },
    React.createElement(
      'div',
      {
        className:
          'w-full max-w-[540px] bg-[#0e151b] border border-white/16 rounded-lg p-6 flex flex-col gap-5',
      },
      // Header with animated Sgt. Miller portrait
      React.createElement(
        'div',
        { className: 'flex items-start justify-between gap-4' },
        React.createElement(
          'div',
          { className: 'flex flex-col gap-1.5 min-w-0' },
          React.createElement(
            'h2',
            {
              className: `font-display font-bold text-3xl tracking-wide ${
                isVictory
                  ? 'text-[#4ade80]'
                  : isPaused
                  ? 'text-white'
                  : 'text-[#f87171]'
              }`,
            },
            heading
          ),
          React.createElement('p', { className: 'text-sm text-[#94a3b8]' }, subtitle)
        ),
        !isPaused
          ? React.createElement(PixelPortraitCanvas, {
              portrait: 'miller',
              mood: isVictory ? 'victory' : 'alert',
              talking: false,
              size: 56,
            })
          : null
      ),

      // Itemized Star Rating Breakdown (Victory & Game Over)
      !isPaused && grade
        ? React.createElement(
            'div',
            {
              className:
                'p-4 rounded-md bg-[#131c24] border border-white/12 flex flex-col gap-4',
            },
            React.createElement(
              'div',
              { className: 'flex items-center justify-between gap-4' },
              React.createElement(RankBadge, {
                rank: grade.rank,
                stars: grade.stars,
                size: 'lg',
                showStars: true,
              }),
              React.createElement(
                'div',
                { className: 'flex flex-col items-end' },
                React.createElement(
                  'span',
                  { className: 'text-[11px] font-mono text-[#94a3b8]' },
                  'MISSION SCORE'
                ),
                React.createElement(
                  'span',
                  { className: 'font-display font-extrabold text-3xl tabular-nums text-white leading-tight' },
                  `${grade.totalScore}`,
                  React.createElement(
                    'span',
                    { className: 'text-sm font-mono text-[#94a3b8]' },
                    ' / 100'
                  )
                ),
                grade.rankBonusBonds > 0
                  ? React.createElement(
                      'span',
                      { className: 'text-[11px] font-mono text-[#a3e635]' },
                      `+${grade.rankBonusBonds} Rank Bonus Bonds`
                    )
                  : null
              )
            ),

            // Score Pillars
            React.createElement(
              'div',
              { className: 'flex flex-col gap-2.5 pt-2 border-t border-white/10' },
              // HQ Integrity
              React.createElement(
                'div',
                { className: 'flex flex-col gap-1' },
                React.createElement(
                  'div',
                  { className: 'flex items-center justify-between text-xs' },
                  React.createElement(
                    'span',
                    { className: 'text-[#cbd5e1]' },
                    `Base HQ Integrity (${grade.hqPercent}%)`
                  ),
                  React.createElement(
                    'span',
                    { className: 'font-mono tabular-nums text-[#4ade80]' },
                    `${grade.hqScore} / 50`
                  )
                ),
                React.createElement(ProgressBar, {
                  value: grade.hqScore,
                  max: 50,
                  barClass: 'bg-[#22c55e]',
                  heightClass: 'h-1.5',
                })
              ),
              // Scavenge Crates
              React.createElement(
                'div',
                { className: 'flex flex-col gap-1' },
                React.createElement(
                  'div',
                  { className: 'flex items-center justify-between text-xs' },
                  React.createElement(
                    'span',
                    { className: 'text-[#cbd5e1]' },
                    `Supply Crates Secured (${grade.cratesCollected}/${grade.cratesSpawned})`
                  ),
                  React.createElement(
                    'span',
                    { className: 'font-mono tabular-nums text-[#fbbf24]' },
                    `${grade.scavengeScore} / 25`
                  )
                ),
                React.createElement(ProgressBar, {
                  value: grade.scavengeScore,
                  max: 25,
                  barClass: 'bg-[#f59e0b]',
                  heightClass: 'h-1.5',
                })
              ),
              // Combat & Traps
              React.createElement(
                'div',
                { className: 'flex flex-col gap-1' },
                React.createElement(
                  'div',
                  { className: 'flex items-center justify-between text-xs' },
                  React.createElement(
                    'span',
                    { className: 'text-[#cbd5e1]' },
                    `Combat Streak (${grade.peakCombo}x Peak · ${grade.barrelKills} Barrel Kills)`
                  ),
                  React.createElement(
                    'span',
                    { className: 'font-mono tabular-nums text-[#38bdf8]' },
                    `${grade.combatScore} / 25`
                  )
                ),
                React.createElement(ProgressBar, {
                  value: grade.combatScore,
                  max: 25,
                  barClass: 'bg-[#38bdf8]',
                  heightClass: 'h-1.5',
                })
              )
            )
          )
        : null,

      // Pause Screen Controls Reference (keeps live viewport 100% uncluttered)
      isPaused
        ? React.createElement(
            'div',
            {
              className:
                'p-3.5 rounded-md bg-[#131c24] border border-white/10 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs',
            },
            ...[
              ['Pan Camera', 'LMB / MMB Drag or WASD'],
              ['Orbit & Tilt', 'RMB Drag or Q / E'],
              ['Zoom', 'Mouse Wheel or + / -'],
              ['Move Squad', 'Right-Click Ground'],
              ['Direct Control', 'V / Tab or Double-Click Unit'],
              ['Center / Reset', 'C Unit · Space HQ · R Reset'],
              ['Tactical Slow-Mo', 'Shift (0.25x Speed)'],
              ['Fire Support', 'F Airstrike · G Salvo · B Napalm'],
            ].map(([label, keys]) =>
              React.createElement(
                'div',
                { key: label, className: 'flex items-center justify-between gap-2' },
                React.createElement('span', { className: 'text-[#94a3b8]' }, label),
                React.createElement(
                  'span',
                  { className: 'font-mono text-[11px] text-[#e2e8f0] text-right' },
                  keys
                )
              )
            )
          )
        : null,

      // Run Metrics Summary
      React.createElement(
        'div',
        {
          className:
            'grid grid-cols-4 gap-3 py-3 border-y border-white/10',
        },
        React.createElement(StatReadout, {
          label: 'Day',
          value: `${hud.day}/${hud.totalNights}`,
          accentClass: 'text-white',
        }),
        React.createElement(StatReadout, {
          label: 'Kills',
          value: hud.kills,
          accentClass: 'text-[#fbbf24]',
        }),
        React.createElement(StatReadout, {
          label: 'Peak Streak',
          value: `${hud.peakCombo}x`,
          accentClass: 'text-[#38bdf8]',
        }),
        React.createElement(StatReadout, {
          label: 'Bonds',
          value: `+${hud.warBondsEarned}`,
          accentClass: 'text-[#a3e635]',
        })
      ),

      // Actions
      React.createElement(
        'div',
        { className: 'flex flex-wrap items-center gap-2.5' },
        isPaused
          ? React.createElement(TacticalButton, {
              label: 'Resume',
              icon: React.createElement(Play, { className: 'w-4 h-4 fill-current' }),
              variant: 'primary',
              size: 'md',
              onClick: onResume,
            })
          : null,
        isVictory && nextTheaterId
          ? React.createElement(TacticalButton, {
              label: `Next: ${THEATERS[nextTheaterId].actLabel}`,
              icon: React.createElement(Play, { className: 'w-4 h-4 fill-current' }),
              variant: 'primary',
              size: 'md',
              onClick: () => onNextTheater(nextTheaterId),
            })
          : null,
        React.createElement(TacticalButton, {
          label: 'Replay Mission',
          icon: React.createElement(RotateCcw, { className: 'w-4 h-4' }),
          variant: !isPaused && !(isVictory && nextTheaterId) ? 'primary' : 'secondary',
          size: 'md',
          onClick: onRestart,
        }),
        !isPaused
          ? React.createElement(TacticalButton, {
              label: 'Armory',
              icon: React.createElement(Award, { className: 'w-4 h-4 text-[#a3e635]' }),
              variant: 'secondary',
              size: 'md',
              onClick: onOpenArmory,
            })
          : null,
        React.createElement(TacticalButton, {
          label: 'Title Screen',
          icon: React.createElement(Home, { className: 'w-4 h-4' }),
          variant: 'ghost',
          size: 'md',
          onClick: onReturnTitle,
        })
      )
    )
  );
}
