import React from 'react';
import { cn } from '@/lib/utils';

export type TacticalButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'active';
export type TacticalButtonSize = 'sm' | 'md' | 'lg';

export interface TacticalButtonProps {
  label?: string;
  sublabel?: string;
  hotkey?: string;
  icon?: React.ReactNode;
  variant?: TacticalButtonVariant;
  size?: TacticalButtonSize;
  disabled?: boolean;
  className?: string;
  title?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

const VARIANT_CLASSES: Record<TacticalButtonVariant, string> = {
  primary:
    'bg-[#d98a1c] text-[#0b1014] border border-[#f5b041]/70 hover:bg-[#e89b2c] font-semibold',
  active:
    'bg-[#1e3a4c] text-[#e0f2fe] border border-[#38bdf8] font-semibold',
  secondary:
    'bg-[#151e25] text-[#e2e8f0] border border-white/14 hover:bg-[#1d2933] hover:border-white/25 font-medium',
  danger:
    'bg-[#45171b] text-[#fecaca] border border-[#ef4444]/50 hover:bg-[#5c1e24] font-medium',
  ghost:
    'bg-transparent text-[#cbd5e1] border border-transparent hover:bg-white/8 hover:text-white font-medium',
};

const SIZE_CLASSES: Record<TacticalButtonSize, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5',
  md: 'h-10 px-3.5 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2.5',
};

export function TacticalButton(props: TacticalButtonProps): React.ReactElement {
  const {
    label,
    sublabel,
    hotkey,
    icon,
    variant = 'secondary',
    size = 'md',
    disabled = false,
    className,
    title,
    onClick,
  } = props;

  return React.createElement(
    'button',
    {
      type: 'button',
      disabled,
      title,
      onClick,
      className: cn(
        'inline-flex items-center justify-center rounded-md whitespace-nowrap shrink-0',
        'transition-colors duration-150 ease-out cursor-pointer select-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
        disabled && 'opacity-40 cursor-not-allowed pointer-events-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      ),
    },
    icon ? React.createElement('span', { className: 'shrink-0 flex items-center' }, icon) : null,
    label
      ? React.createElement(
          'span',
          { className: 'flex flex-col items-start leading-tight' },
          React.createElement('span', { className: 'truncate' }, label),
          sublabel
            ? React.createElement(
                'span',
                { className: 'text-[10px] font-mono tabular-nums opacity-75' },
                sublabel
              )
            : null
        )
      : null,
    hotkey
      ? React.createElement(
          'span',
          {
            className:
              'ml-1 text-[10px] font-mono tabular-nums opacity-65 tracking-tight',
          },
          hotkey
        )
      : null
  );
}
