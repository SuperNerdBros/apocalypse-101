import * as THREE from 'three';

/**
 * Fixed-size pool of point lights for muzzle flashes and explosions.
 * The count never changes, so no shader recompiles mid-fight.
 */
export class FlashLightPool {
  readonly group = new THREE.Group();
  private lights: { light: THREE.PointLight; life: number; maxLife: number; peak: number }[] = [];
  private cursor = 0;

  constructor(count = 6) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xffaa55, 0, 14, 1.6);
      light.castShadow = false;
      this.group.add(light);
      this.lights.push({ light, life: 0, maxLife: 1, peak: 0 });
    }
  }

  flash(x: number, y: number, z: number, hex: number, intensity: number, distance: number, duration: number): void {
    // Prefer an idle slot, otherwise recycle round-robin
    let slot = this.lights.find((l) => l.life <= 0);
    if (!slot) {
      slot = this.lights[this.cursor];
      this.cursor = (this.cursor + 1) % this.lights.length;
    }
    slot.light.position.set(x, y, z);
    slot.light.color.setHex(hex);
    slot.light.distance = distance;
    slot.life = duration;
    slot.maxLife = duration;
    slot.peak = intensity;
  }

  update(dt: number, nightBoost: number): void {
    for (const l of this.lights) {
      if (l.life <= 0) {
        l.light.intensity = 0;
        continue;
      }
      l.life -= dt;
      const t = Math.max(0, l.life) / l.maxLife;
      l.light.intensity = l.peak * t * t * (0.6 + nightBoost * 0.8);
    }
  }
}

interface Popup {
  sprite: THREE.Sprite;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  life: number;
  maxLife: number;
  vy: number;
  vx: number;
  baseScale: number;
}

/** Bouncy floating combat text ("128", "CRIT!", "+50") rendered as sprites. */
export class PopupTextPool {
  readonly group = new THREE.Group();
  private pool: Popup[] = [];
  private cursor = 0;

  constructor(count = 48) {
    for (let i = 0; i < count; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false, fog: false, sizeAttenuation: true })
      );
      sprite.visible = false;
      sprite.renderOrder = 20;
      this.group.add(sprite);
      this.pool.push({ sprite, ctx, tex, life: 0, maxLife: 1, vy: 0, vx: 0, baseScale: 1 });
    }
  }

  spawn(x: number, y: number, z: number, text: string, fill: string, size = 1, stroke = '#1b1020'): void {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    const { ctx } = p;
    ctx.clearRect(0, 0, 256, 96);
    ctx.font = '900 64px "Chakra Petch", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, 128, 50);
    ctx.fillStyle = fill;
    ctx.fillText(text, 128, 50);
    // Glossy top highlight
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(0, 0, 256, 40);
    ctx.globalCompositeOperation = 'source-over';
    p.tex.needsUpdate = true;

    p.sprite.position.set(x + (Math.random() - 0.5) * 0.6, y, z);
    p.life = 0.95;
    p.maxLife = 0.95;
    p.vy = 4.2;
    p.vx = (Math.random() - 0.5) * 1.5;
    p.baseScale = size;
    p.sprite.visible = true;
    (p.sprite.material as THREE.SpriteMaterial).opacity = 1;
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const t = 1 - Math.max(0, p.life) / p.maxLife;
      p.vy -= 9 * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.x += p.vx * dt;
      // Elastic pop-in then shrink
      const pop = t < 0.15 ? THREE.MathUtils.lerp(0.3, 1.35, t / 0.15) : THREE.MathUtils.lerp(1.35, 1.0, Math.min(1, (t - 0.15) / 0.2));
      const s = p.baseScale * pop * 0.75;
      p.sprite.scale.set(s * 2.67, s, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      if (p.life <= 0) p.sprite.visible = false;
    }
  }

  clear(): void {
    this.pool.forEach((p) => {
      p.life = 0;
      p.sprite.visible = false;
    });
  }
}
