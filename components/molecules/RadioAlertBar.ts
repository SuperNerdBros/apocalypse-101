import React from 'react';
import { Radio } from 'lucide-react';
import { GameHudSnapshot, PortraitId } from '@/lib/game/types';
import { PixelPortraitCanvas } from '@/components/atoms/PixelPortraitCanvas';

export interface RadioAlertBarProps {
  hud: GameHudSnapshot;
}

export function RadioAlertBar(props: RadioAlertBarProps): React.ReactElement {
  const { hud } = props;
  const alert = hud.radioAlert;

  const portrait: PortraitId = alert ? alert.portrait : 'miller';
  const mood: 'calm' | 'alert' | 'victory' = alert ? alert.mood : 'calm';
  const talking = alert ? alert.talking : false;

  const speaker = alert
    ? alert.speaker
    : `${hud.curriculum.code} · ${hud.curriculum.title}`;

  const extraIntelParts: string[] = [];
  if (hud.cratesRemaining > 0) extraIntelParts.push(`${hud.cratesRemaining} crates`);
  if (hud.barrelsRemaining > 0) extraIntelParts.push(`${hud.barrelsRemaining} fuel barrels`);
  const extraIntel = extraIntelParts.length > 0 ? ` (${extraIntelParts.join(' · ')})` : '';

  const message = alert
    ? alert.message
    : `${hud.curriculum.objectiveHint}${extraIntel}`;

  const speakerTone = !alert
    ? 'text-[#fbbf24]'
    : alert.tone === 'warning'
    ? 'text-[#f87171]'
    : alert.tone === 'success'
    ? 'text-[#4ade80]'
    : alert.tone === 'support'
    ? 'text-[#38bdf8]'
    : 'text-[#fbbf24]';

  const borderTone =
    alert?.tone === 'warning'
      ? 'border-[#ef4444]/40'
      : alert?.tone === 'support'
      ? 'border-[#38bdf8]/40'
      : alert?.tone === 'success'
      ? 'border-[#22c55e]/40'
      : 'border-white/12';

  return React.createElement(
    'div',
    {
      className: `pointer-events-none mx-auto max-w-[820px] px-2.5 py-1.5 bg-[#0d1318]/90 border ${borderTone} rounded-md flex items-center gap-3`,
    },
    React.createElement(PixelPortraitCanvas, {
      portrait,
      mood,
      talking,
      size: 42,
    }),
    React.createElement(
      'div',
      { className: 'flex flex-col min-w-0 gap-0.5' },
      React.createElement(
        'div',
        { className: 'flex items-center gap-1.5 text-[11px]' },
        React.createElement(Radio, { className: `w-3 h-3 shrink-0 ${speakerTone}` }),
        React.createElement(
          'span',
          { className: `font-display font-bold tracking-wide whitespace-nowrap ${speakerTone}` },
          speaker
        )
      ),
      React.createElement(
        'p',
        { className: 'text-xs text-[#e2e8f0] leading-snug line-clamp-1' },
        message
      )
    )
  );
}
