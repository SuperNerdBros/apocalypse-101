import React from 'react';
import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  value: number;
  max: number;
  barClass?: string;
  trackClass?: string;
  heightClass?: string;
  className?: string;
}

export function ProgressBar(props: ProgressBarProps): React.ReactElement {
  const {
    value,
    max,
    barClass = 'bg-[#22c55e]',
    trackClass = 'bg-white/12',
    heightClass = 'h-1.5',
    className,
  } = props;

  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  return React.createElement(
    'div',
    {
      className: cn('w-full overflow-hidden rounded-xs', trackClass, heightClass, className),
    },
    React.createElement('div', {
      className: cn('h-full transition-transform duration-150 origin-left', barClass),
      style: { transform: `scaleX(${pct / 100})` },
    })
  );
}
