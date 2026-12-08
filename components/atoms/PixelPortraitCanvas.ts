'use client';

import React, { useEffect, useRef } from 'react';
import { PortraitId } from '@/lib/game/types';

export interface PixelPortraitCanvasProps {
  portrait: PortraitId;
  mood?: 'calm' | 'alert' | 'victory';
  talking?: boolean;
  size?: number;
  className?: string;
}

interface CharacterPalette {
  bgTop: string;
  bgBottom: string;
  skin: string;
  skinShade: string;
  helmet: string;
  helmetLight: string;
  helmetAccent: string;
  uniform: string;
  uniformAccent: string;
  hair: string;
  visor?: string;
  visorGlint?: string;
  hasMustache?: boolean;
  hasMonocle?: boolean;
  hasMask?: boolean;
  hasDrillHat?: boolean;
}

const PALETTES: Record<PortraitId, CharacterPalette> = {
  miller: {
    bgTop: '#243624',
    bgBottom: '#131d14',
    skin: '#e0a97c',
    skinShade: '#b87f54',
    helmet: '#4d5c3a',
    helmetLight: '#6b7e50',
    helmetAccent: '#eab308',
    uniform: '#3d4d2f',
    uniformAccent: '#f59e0b',
    hair: '#4a3525',
    hasMustache: true,
    hasDrillHat: true,
  },
  ops: {
    bgTop: '#162c46',
    bgBottom: '#0c1829',
    skin: '#f0bfa0',
    skinShade: '#c99374',
    helmet: '#1e3a5f',
    helmetLight: '#2e5485',
    helmetAccent: '#fbbf24',
    uniform: '#1b314d',
    uniformAccent: '#38bdf8',
    hair: '#2b2420',
  },
  reyes: {
    bgTop: '#20332b',
    bgBottom: '#111b18',
    skin: '#d99e73',
    skinShade: '#af744b',
    helmet: '#485d3c',
    helmetLight: '#658055',
    helmetAccent: '#94a3b8',
    uniform: '#3b4e32',
    uniformAccent: '#e2e8f0',
    hair: '#261d17',
  },
  brooks: {
    bgTop: '#33241d',
    bgBottom: '#1a120f',
    skin: '#8c5a3c',
    skinShade: '#663e26',
    helmet: '#334155',
    helmetLight: '#475569',
    helmetAccent: '#f97316',
    uniform: '#273140',
    uniformAccent: '#fb923c',
    hair: '#1a1412',
    visor: '#f59e0b',
    visorGlint: '#fef08a',
  },
  vance: {
    bgTop: '#362d1a',
    bgBottom: '#1b160d',
    skin: '#ebb893',
    skinShade: '#c48d67',
    helmet: '#d97706',
    helmetLight: '#f59e0b',
    helmetAccent: '#fef08a',
    uniform: '#47553b',
    uniformAccent: '#fbbf24',
    hair: '#5c3b21',
  },
  kova: {
    bgTop: '#1b2f34',
    bgBottom: '#0e191c',
    skin: '#e8bca3',
    skinShade: '#bf9076',
    helmet: '#364938',
    helmetLight: '#4f6851',
    helmetAccent: '#4ade80',
    uniform: '#2b3a2e',
    uniformAccent: '#22c55e',
    hair: '#3b2e26',
    hasMonocle: true,
  },
  pilot: {
    bgTop: '#152a45',
    bgBottom: '#0a1524',
    skin: '#e3b08e',
    skinShade: '#ba8564',
    helmet: '#e2e8f0',
    helmetLight: '#ffffff',
    helmetAccent: '#ef4444',
    uniform: '#334a3a',
    uniformAccent: '#fbbf24',
    hair: '#221c18',
    visor: '#0284c7',
    visorGlint: '#bae6fd',
    hasMask: true,
  },
};

function drawPortraitFrame(
  ctx: CanvasRenderingContext2D,
  portrait: PortraitId,
  mood: 'calm' | 'alert' | 'victory',
  blink: boolean,
  mouthState: number
): void {
  const p = PALETTES[portrait] || PALETTES.miller;

  // 16x16 pixel grid background
  ctx.fillStyle = p.bgTop;
  ctx.fillRect(0, 0, 16, 10);
  ctx.fillStyle = p.bgBottom;
  ctx.fillRect(0, 10, 16, 6);

  // Subtle scanline / grid accent
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(0, 2, 16, 1);
  ctx.fillRect(0, 6, 16, 1);

  // Mood corner indicator
  if (mood === 'alert') {
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(13, 1, 2, 2);
  } else if (mood === 'victory') {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(13, 1, 2, 1);
    ctx.fillRect(14, 2, 1, 1);
  }

  // Shoulders / uniform
  ctx.fillStyle = p.uniform;
  ctx.fillRect(2, 13, 12, 3);
  ctx.fillRect(3, 12, 10, 1);
  ctx.fillStyle = p.uniformAccent;
  ctx.fillRect(4, 13, 2, 1);
  ctx.fillRect(10, 13, 2, 1);
  ctx.fillRect(7, 14, 2, 2);

  // Neck
  ctx.fillStyle = p.skinShade;
  ctx.fillRect(6, 11, 4, 2);

  // Head / face block
  ctx.fillStyle = p.skin;
  ctx.fillRect(4, 5, 8, 6);
  ctx.fillRect(5, 11, 6, 1);
  // Subtle jaw shading
  ctx.fillStyle = p.skinShade;
  ctx.fillRect(4, 9, 1, 2);
  ctx.fillRect(11, 9, 1, 2);
  ctx.fillRect(5, 11, 6, 1);

  // Hair sideburns
  ctx.fillStyle = p.hair;
  ctx.fillRect(4, 6, 1, 2);
  ctx.fillRect(11, 6, 1, 2);

  // Headgear
  if (p.hasDrillHat) {
    // Campaign drill hat with wide brim
    ctx.fillStyle = p.helmet;
    ctx.fillRect(5, 1, 6, 3);
    ctx.fillStyle = p.helmetLight;
    ctx.fillRect(6, 1, 4, 1);
    ctx.fillStyle = p.helmetAccent;
    ctx.fillRect(5, 3, 6, 1);
    ctx.fillStyle = '#2d3822';
    ctx.fillRect(2, 4, 12, 1);
  } else {
    // Sculpted combat / ops / flight helmet
    ctx.fillStyle = p.helmet;
    ctx.fillRect(4, 2, 8, 3);
    ctx.fillRect(3, 4, 10, 2);
    ctx.fillStyle = p.helmetLight;
    ctx.fillRect(5, 2, 5, 1);
    ctx.fillStyle = p.helmetAccent;
    ctx.fillRect(7, 3, 2, 1);
    ctx.fillRect(4, 4, 8, 1);
  }

  // Headset boom mic (left ear)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(3, 6, 1, 3);
  ctx.fillRect(4, 9, 2, 1);

  // Eyes / Visor
  if (p.visor) {
    ctx.fillStyle = p.visor;
    ctx.fillRect(4, 6, 8, 2);
    ctx.fillStyle = p.visorGlint || '#ffffff';
    ctx.fillRect(5, 6, 2, 1);
    if (mood === 'alert') {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(10, 6, 1, 1);
    }
  } else {
    // Brows
    ctx.fillStyle = p.hair;
    if (mood === 'alert') {
      ctx.fillRect(5, 6, 2, 1);
      ctx.fillRect(9, 6, 2, 1);
      ctx.fillRect(7, 7, 2, 1);
    } else {
      ctx.fillRect(5, 6, 2, 1);
      ctx.fillRect(9, 6, 2, 1);
    }

    // Eyes
    if (blink) {
      ctx.fillStyle = p.skinShade;
      ctx.fillRect(5, 7, 2, 1);
      ctx.fillRect(9, 7, 2, 1);
    } else if (mood === 'victory') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(5, 7, 1, 1);
      ctx.fillRect(10, 7, 1, 1);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(5, 7, 2, 1);
      ctx.fillRect(9, 7, 2, 1);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, 7, 1, 1);
      ctx.fillRect(9, 7, 1, 1);
    }

    // Recon scope monocle for Kova
    if (p.hasMonocle) {
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(9, 6, 3, 2);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(10, 6, 1, 1);
    }
  }

  // Mustache for Sgt. Miller
  if (p.hasMustache) {
    ctx.fillStyle = p.hair;
    ctx.fillRect(5, 9, 6, 1);
  }

  // Mouth / Oxygen Mask
  if (p.hasMask) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(6, 9, 4, 3);
    ctx.fillStyle = mouthState > 0 ? '#38bdf8' : '#64748b';
    ctx.fillRect(7, 10, 2, 1);
  } else {
    const mouthY = 10;
    if (mouthState === 2) {
      // Wide open talking
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(6, mouthY, 4, 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(7, mouthY, 2, 1);
    } else if (mouthState === 1) {
      // Half open talking
      ctx.fillStyle = '#571b1b';
      ctx.fillRect(6, mouthY, 4, 1);
    } else if (mood === 'victory') {
      // Confident grin
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, mouthY, 4, 1);
    } else {
      // Closed calm / alert
      ctx.fillStyle = '#7c4331';
      ctx.fillRect(6, mouthY, 4, 1);
    }
  }
}

export function PixelPortraitCanvas(
  props: PixelPortraitCanvasProps
): React.ReactElement {
  const {
    portrait,
    mood = 'calm',
    talking = false,
    size = 44,
    className = '',
  } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let tick = 0;
    const render = () => {
      const blink = tick % 23 === 0 || tick % 23 === 1;
      const mouthState = talking
        ? tick % 3 === 0
          ? 2
          : tick % 3 === 1
          ? 1
          : 0
        : 0;
      ctx.clearRect(0, 0, 16, 16);
      drawPortraitFrame(ctx, portrait, mood, blink, mouthState);
      tick += 1;
    };

    render();
    const interval = window.setInterval(render, 130);
    return () => {
      window.clearInterval(interval);
    };
  }, [portrait, mood, talking]);

  const borderAccent =
    mood === 'alert'
      ? 'border-[#ef4444]/70'
      : mood === 'victory'
      ? 'border-[#fbbf24]/80'
      : 'border-white/20';

  return React.createElement('canvas', {
    ref: canvasRef,
    width: 16,
    height: 16,
    style: {
      width: `${size}px`,
      height: `${size}px`,
      imageRendering: 'pixelated',
    },
    className: `shrink-0 rounded-sm border ${borderAccent} bg-[#0b1014] ${className}`,
  });
}
