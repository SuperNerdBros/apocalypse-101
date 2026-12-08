import React from 'react';
import { Star } from 'lucide-react';
import { MissionRank } from '@/lib/game/types';

export interface RankBadgeProps {
  rank: MissionRank;
  stars?: number;
  size?: 'sm' | 'lg';
  showStars?: boolean;
}

const RANK_STYLES: Record<
  MissionRank,
  {
    text: string;
    border: string;
    bg: string;
    starColor: string;
    label: string;
  }
> = {
  S: {
    text: 'text-[#fde047]',
    border: 'border-[#f59e0b]',
    bg: 'bg-[#451a03]/90',
    starColor: 'text-[#fbbf24]',
    label: 'S-RANK COMMANDER',
  },
  A: {
    text: 'text-[#38bdf8]',
    border: 'border-[#0ea5e9]',
    bg: 'bg-[#082f49]/90',
    starColor: 'text-[#38bdf8]',
    label: 'A-RANK TACTICIAN',
  },
  B: {
    text: 'text-[#4ade80]',
    border: 'border-[#22c55e]',
    bg: 'bg-[#052e16]/90',
    starColor: 'text-[#4ade80]',
    label: 'B-RANK VETERAN',
  },
  C: {
    text: 'text-[#cbd5e1]',
    border: 'border-white/25',
    bg: 'bg-[#1e293b]/90',
    starColor: 'text-[#94a3b8]',
    label: 'C-RANK RECRUIT',
  },
};

export function RankBadge(props: RankBadgeProps): React.ReactElement {
  const { rank, stars, size = 'sm', showStars = true } = props;
  const style = RANK_STYLES[rank];
  const starCount =
    typeof stars === 'number'
      ? stars
      : rank === 'S' || rank === 'A'
      ? 3
      : rank === 'B'
      ? 2
      : 1;

  if (size === 'lg') {
    return React.createElement(
      'div',
      { className: 'flex items-center gap-4' },
      React.createElement(
        'div',
        {
          className: `w-16 h-16 rounded-md border-2 ${style.border} ${style.bg} flex items-center justify-center shrink-0`,
        },
        React.createElement(
          'span',
          {
            className: `font-display font-extrabold text-4xl leading-none ${style.text}`,
          },
          rank
        )
      ),
      React.createElement(
        'div',
        { className: 'flex flex-col gap-1.5' },
        React.createElement(
          'span',
          {
            className: `font-mono text-xs font-bold tracking-wider ${style.text}`,
          },
          style.label
        ),
        showStars
          ? React.createElement(
              'div',
              { className: 'flex items-center gap-1' },
              ...[0, 1, 2].map((i) =>
                React.createElement(Star, {
                  key: i,
                  className: `w-5 h-5 ${
                    i < starCount
                      ? `${style.starColor} fill-current`
                      : 'text-white/15'
                  }`,
                })
              )
            )
          : null
      )
    );
  }

  // Compact theater card badge
  return React.createElement(
    'div',
    { className: 'flex items-center gap-1.5' },
    showStars
      ? React.createElement(
          'div',
          { className: 'flex items-center gap-0.5' },
          ...[0, 1, 2].map((i) =>
            React.createElement(Star, {
              key: i,
              className: `w-3 h-3 ${
                i < starCount ? `${style.starColor} fill-current` : 'text-white/15'
              }`,
            })
          )
        )
      : null,
    React.createElement(
      'span',
      {
        className: `px-1.5 py-0.5 rounded-sm border font-display font-bold text-[11px] leading-none ${style.border} ${style.bg} ${style.text}`,
      },
      rank
    )
  );
}
