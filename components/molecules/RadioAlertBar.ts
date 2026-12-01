import React from 'react';
import { Radio } from 'lucide-react';
import { GameHudSnapshot } from '@/lib/game/types';

export interface RadioAlertBarProps {
  hud: GameHudSnapshot;
}

export function RadioAlertBar(props: RadioAlertBarProps): React.ReactElement {
  const { hud } = props;
  const alert = hud.radioAlert;

  const speaker = alert ? alert.speaker : `${hud.curriculum.code} · ${hud.curriculum.title}`;
  const message = alert
    ? alert.message
    : hud.cratesRemaining > 0
    ? `${hud.curriculum.objectiveHint} (${hud.cratesRemaining} crates remaining)`
    : hud.curriculum.objectiveHint;

  const speakerTone = !alert
    ? 'text-[#fbbf24]'
    : alert.tone === 'warning'
    ? 'text-[#f87171]'
    : alert.tone === 'success'
    ? 'text-[#4ade80]'
    : alert.tone === 'support'
    ? 'text-[#38bdf8]'
    : 'text-[#fbbf24]';

  return React.createElement(
    'div',
    {
      className:
        'pointer-events-none mx-auto max-w-[780px] px-3.5 py-1.5 bg-[#0d1318]/86 border border-white/10 rounded-md flex items-center gap-2.5 text-xs',
    },
    React.createElement(Radio, { className: `w-3.5 h-3.5 shrink-0 ${speakerTone}` }),
    React.createElement(
      'span',
      { className: `font-semibold whitespace-nowrap shrink-0 ${speakerTone}` },
      speaker
    ),
    React.createElement('span', { className: 'text-white/25', 'aria-hidden': true }, '·'),
    React.createElement(
      'span',
      { className: 'text-[#cbd5e1] truncate' },
      message
    )
  );
}
