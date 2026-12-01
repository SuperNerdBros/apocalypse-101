import React from 'react';
import { cn } from '@/lib/utils';

export interface StatReadoutProps {
  label: string;
  value: string | number;
  accentClass?: string;
  className?: string;
}

export function StatReadout(props: StatReadoutProps): React.ReactElement {
  const { label, value, accentClass = 'text-[#edf2f4]', className } = props;

  return React.createElement(
    'div',
    { className: cn('flex items-baseline gap-1.5 whitespace-nowrap shrink-0', className) },
    React.createElement(
      'span',
      { className: 'text-[11px] font-medium text-[#94a3b8]' },
      label
    ),
    React.createElement(
      'span',
      { className: cn('text-sm font-mono font-semibold tabular-nums', accentClass) },
      String(value)
    )
  );
}
