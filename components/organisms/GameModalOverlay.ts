import React from 'react';
import { Award, Home, Play, RotateCcw } from 'lucide-react';
import {
  GameHudSnapshot,
  GameScreen,
  THEATERS,
  TheaterId,
} from '@/lib/game/types';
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

  const heading = isPaused
    ? 'Operations Paused'
    : isVictory
    ? `${theater.actLabel} Cleared`
    : 'Perimeter Overrun';

  const subtitle = isPaused
    ? `${theater.name} · Day ${hud.day} of ${hud.totalNights}`
    : isVictory
    ? `Carrier task force secured ${theater.name}. All night waves eliminated.`
    : `Command HQ fell on Day ${hud.day}. Spend earned War Bonds in the Armory to reinforce future runs.`;

  return React.createElement(
    'div',
    {
      className:
        'fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4 pointer-events-auto',
    },
    React.createElement(
      'div',
      {
        className:
          'w-full max-w-[480px] bg-[#0e151b] border border-white/16 rounded-lg p-6 flex flex-col gap-5',
      },
      React.createElement(
        'div',
        { className: 'flex flex-col gap-1.5' },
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

      // Run Metrics Summary
      React.createElement(
        'div',
        {
          className:
            'grid grid-cols-3 gap-3 py-3 border-y border-white/10',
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
