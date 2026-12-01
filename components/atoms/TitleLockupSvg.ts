import React from 'react';

export function TitleLockupSvg(): React.ReactElement {
  return React.createElement(
    'svg',
    {
      viewBox: '0 0 540 132',
      className: 'w-full max-w-[520px] h-auto',
      role: 'img',
      'aria-label': 'The Last Recruits: Apocalypse 101',
    },
    React.createElement(
      'defs',
      null,
      React.createElement(
        'linearGradient',
        { id: 'recruits-gold', x1: '0%', y1: '0%', x2: '100%', y2: '100%' },
        React.createElement('stop', { offset: '0%', stopColor: '#fde68a' }),
        React.createElement('stop', { offset: '50%', stopColor: '#f59e0b' }),
        React.createElement('stop', { offset: '100%', stopColor: '#d97706' })
      )
    ),
    // Stencil chevron emblem
    React.createElement('polygon', {
      points: '6,32 22,18 38,32 38,40 22,26 6,40',
      fill: '#f59e0b',
    }),
    React.createElement('polygon', {
      points: '6,45 22,31 38,45 38,53 22,39 6,53',
      fill: '#38bdf8',
    }),
    // Subtitle kicker
    React.createElement(
      'text',
      {
        x: '50',
        y: '34',
        fill: '#cbd5e1',
        fontSize: '15',
        fontFamily: 'var(--font-mono), monospace',
        fontWeight: '600',
        letterSpacing: '3',
      },
      'COASTAL FIELD CURRICULUM'
    ),
    // Main Title
    React.createElement(
      'text',
      {
        x: '48',
        y: '78',
        fill: '#f8fafc',
        fontSize: '46',
        fontFamily: 'var(--font-display), sans-serif',
        fontWeight: '700',
        letterSpacing: '1.5',
      },
      'THE LAST RECRUITS'
    ),
    // Divider line + Apocalypse 101
    React.createElement('rect', {
      x: '50',
      y: '91',
      width: '96',
      height: '3',
      fill: 'url(#recruits-gold)',
    }),
    React.createElement(
      'text',
      {
        x: '158',
        y: '115',
        fill: 'url(#recruits-gold)',
        fontSize: '28',
        fontFamily: 'var(--font-display), sans-serif',
        fontWeight: '700',
        letterSpacing: '4',
      },
      'APOCALYPSE 101'
    )
  );
}
