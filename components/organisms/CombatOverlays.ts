import React, { useEffect, useRef } from 'react';
import { BannerEvent, GameHudSnapshot } from '@/lib/game/types';

export interface CombatOverlaysProps {
  hud: GameHudSnapshot;
  onAttachMinimap: (canvas: HTMLCanvasElement | null) => void;
  onMinimapClick: (nx: number, ny: number) => void;
}

const TONE: Record<BannerEvent['tone'], { accent: string; glow: string }> = {
  night: { accent: '#e05a47', glow: 'rgba(224,90,71,0.35)' },
  dawn: { accent: '#e8c66a', glow: 'rgba(232,198,106,0.3)' },
  boss: { accent: '#ff3b3b', glow: 'rgba(255,59,59,0.45)' },
  unlock: { accent: '#7fb6e0', glow: 'rgba(127,182,224,0.3)' },
  victory: { accent: '#8fd18a', glow: 'rgba(143,209,138,0.3)' },
};

/** Cinematic centre-screen banner (keyed so each new event replays its animation). */
function Banner({ banner }: { banner: BannerEvent }): React.ReactElement {
  const t = TONE[banner.tone];
  return React.createElement(
    'div',
    {
      key: banner.id,
      className: 'apoc-banner absolute left-0 right-0 top-[26%] flex flex-col items-center pointer-events-none select-none',
    },
    React.createElement('div', {
      className: 'apoc-banner-band absolute inset-x-0 -top-6 -bottom-6',
      style: { background: `linear-gradient(90deg, transparent, rgba(6,8,10,0.78) 22%, rgba(6,8,10,0.78) 78%, transparent)` },
    }),
    React.createElement(
      'span',
      {
        className: 'relative font-mono text-[11px] sm:text-xs tracking-[0.42em] uppercase',
        style: { color: t.accent },
      },
      banner.kicker
    ),
    React.createElement(
      'h2',
      {
        className: 'apoc-banner-title relative font-display font-bold text-4xl sm:text-6xl tracking-[0.08em] text-[#f1ede4]',
        style: { textShadow: `0 0 28px ${t.glow}, 0 2px 0 rgba(0,0,0,0.6)` },
      },
      banner.title
    ),
    React.createElement('div', {
      className: 'apoc-banner-rule relative h-[2px] w-56 my-2',
      style: { background: `linear-gradient(90deg, transparent, ${t.accent}, transparent)` },
    }),
    React.createElement('p', { className: 'relative text-xs sm:text-sm text-[#c9c4b8] tracking-wide' }, banner.subtitle)
  );
}

export function CombatOverlays(props: CombatOverlaysProps): React.ReactElement {
  const { hud, onAttachMinimap, onMinimapClick } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    onAttachMinimap(canvasRef.current);
    return () => onAttachMinimap(null);
  }, [onAttachMinimap]);

  const boss = hud.boss;
  const bossPct = boss ? Math.max(0, (boss.hp / boss.maxHp) * 100) : 0;

  return React.createElement(
    'div',
    { className: 'fixed inset-0 z-10 pointer-events-none' },

    hud.banner ? React.createElement(Banner, { key: hud.banner.id, banner: hud.banner }) : null,

    // Boss health bar
    boss
      ? React.createElement(
          'div',
          { className: 'absolute top-[118px] left-1/2 -translate-x-1/2 w-[min(560px,80vw)] flex flex-col gap-1 apoc-fade-in' },
          React.createElement(
            'div',
            { className: 'flex justify-between items-end font-mono text-[11px] tracking-[0.3em] text-[#ff8a7a]' },
            React.createElement('span', null, `☠ ${boss.name}`),
            React.createElement('span', { className: 'tabular-nums text-[#e6d8d4] tracking-normal' }, `${boss.hp} / ${boss.maxHp}`)
          ),
          React.createElement(
            'div',
            { className: 'h-3 bg-black/70 border border-[#ff3b3b]/50 rounded-sm overflow-hidden' },
            React.createElement('div', {
              className: 'h-full transition-[width] duration-200',
              style: { width: `${bossPct}%`, background: 'linear-gradient(90deg,#7a0e0e,#e0302a)' },
            })
          )
        )
      : null,

    // Combo / kill-streak counter
    hud.combo >= 3
      ? React.createElement(
          'div',
          {
            key: `combo_${Math.floor(hud.combo / 5)}`,
            className: 'absolute right-5 top-[40%] flex flex-col items-end apoc-pop',
          },
          React.createElement(
            'span',
            { className: 'font-display font-bold text-4xl text-[#f1ede4] tabular-nums leading-none', style: { textShadow: '0 2px 8px rgba(0,0,0,0.7)' } },
            `${hud.combo}`
          ),
          React.createElement('span', { className: 'font-mono text-[10px] tracking-[0.35em] text-[#e8c66a]' }, 'KILL STREAK'),
          React.createElement(
            'div',
            { className: 'mt-1 h-[3px] w-24 bg-white/10 rounded-full overflow-hidden' },
            React.createElement('div', {
              className: 'h-full bg-[#e8c66a]',
              style: { width: `${Math.min(100, (hud.comboTimer / 2.6) * 100)}%` },
            })
          ),
          hud.bestCombo > hud.combo
            ? React.createElement('span', { className: 'mt-1 font-mono text-[10px] text-white/45' }, `Best ${hud.bestCombo}`)
            : null
        )
      : null,

    // Tactical minimap
    React.createElement(
      'div',
      {
        className: `absolute right-4 ${hud.controlsDocked ? 'bottom-[150px]' : 'bottom-16'} pointer-events-auto rounded-md border border-white/15 bg-black/60 p-1 shadow-lg transition-[bottom] duration-200`,
      },
      React.createElement('canvas', {
        ref: canvasRef,
        width: 200,
        height: 178,
        className: 'block w-[200px] h-[178px] rounded-sm cursor-crosshair',
        title: 'Click to move the command camera',
        onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          onMinimapClick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
        },
      }),
      React.createElement(
        'div',
        { className: 'flex justify-between px-1 pt-1 font-mono text-[9px] tracking-widest text-white/50' },
        React.createElement('span', null, 'TAC MAP'),
        React.createElement(
          'span',
          { className: hud.waveZombiesRemaining > 0 ? 'text-[#ff8a7a]' : '' },
          hud.waveZombiesRemaining > 0 ? `${hud.waveZombiesRemaining} HOSTILE` : `${hud.cratesRemaining} CRATES`
        )
      )
    )
  );
}
