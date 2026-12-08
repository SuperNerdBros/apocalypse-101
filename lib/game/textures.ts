import * as THREE from 'three';

export interface PixelTextureLibrary {
  paradeConcrete: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  coastalGrass: THREE.CanvasTexture;
  grassNormal: THREE.CanvasTexture;
  beachSand: THREE.CanvasTexture;
  sandNormal: THREE.CanvasTexture;
  asphaltRoad: THREE.CanvasTexture;
  oliveArmor: THREE.CanvasTexture;
  armorNormal: THREE.CanvasTexture;
  sandbagWeave: THREE.CanvasTexture;
  sandbagNormal: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  medCanvas: THREE.CanvasTexture;
  oceanPixel: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  barrelRed: THREE.CanvasTexture;
  containerBlue: THREE.CanvasTexture;
  containerOrange: THREE.CanvasTexture;
  panelBump: THREE.CanvasTexture;
  barkTex: THREE.CanvasTexture;
  rockTex: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

// Fast deterministic 2D hash & tileable value noise / fBm for realistic PBR maps
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableNoise(
  u: number,
  v: number,
  freq: number,
  seed: number
): number {
  const x = u * freq;
  const y = v * freq;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % freq) + freq) % freq;
  const x1 = (x0 + 1) % freq;
  const y0 = ((yi % freq) + freq) % freq;
  const y1 = (y0 + 1) % freq;

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);

  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbmTileable(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += tileableNoise(u, v, freq, seed + o * 19) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function createPbrTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isData = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  if (!isData) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

// Convert a scalar heightfield (0..1) into a true tangent-space normal map
function createNormalFromHeight(
  size: number,
  heightFn: (u: number, v: number) => number,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightFn(x / size, y / size);
    }
  }

  return createPbrTexture(
    size,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const data = img.data;
      for (let y = 0; y < s; y++) {
        const ym = (y - 1 + s) % s;
        const yp = (y + 1) % s;
        for (let x = 0; x < s; x++) {
          const xm = (x - 1 + s) % s;
          const xp = (x + 1) % s;
          const dx = (heights[y * s + xp] - heights[y * s + xm]) * strength;
          const dy = (heights[yp * s + x] - heights[ym * s + x]) * strength;
          let nx = -dx;
          let ny = -dy;
          let nz = 1.0;
          const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          nx /= len;
          ny /= len;
          nz /= len;
          const idx = (y * s + x) * 4;
          data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
          data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy,
    repeatX,
    repeatY,
    true
  );
}

export function createPixelTextureLibrary(maxAnisotropy: number): PixelTextureLibrary {
  // 1. Weathered Military Concrete Parade Ground + Normal Map
  const concreteHeight = (u: number, v: number) => {
    const n = fbmTileable(u, v, 8, 4, 11);
    const fine = tileableNoise(u, v, 32, 23) * 0.2;
    // Recessed expansion joints (2x2 slab grid)
    const jx = Math.min(u, 1 - u, Math.abs(u - 0.5));
    const jy = Math.min(v, 1 - v, Math.abs(v - 0.5));
    const joint = jx < 0.014 || jy < 0.014 ? -0.45 : 0;
    return n * 0.7 + fine + joint;
  };

  const paradeConcrete = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const macro = fbmTileable(u, v, 4, 4, 11);
          const grain = tileableNoise(u, v, 48, 29);
          const stain = fbmTileable(u, v, 2, 3, 41);
          const jx = Math.min(u, 1 - u, Math.abs(u - 0.5));
          const jy = Math.min(v, 1 - v, Math.abs(v - 0.5));
          const inJoint = jx < 0.012 || jy < 0.012;
          const nearJoint = jx < 0.025 || jy < 0.025;

          let base = 114 + (macro - 0.5) * 32 + (grain - 0.5) * 18;
          if (stain > 0.65) base -= (stain - 0.65) * 42;
          if (nearJoint) base -= 10;
          if (inJoint) base = 58 + grain * 14;

          const idx = (y * s + x) * 4;
          d[idx] = Math.max(0, Math.min(255, Math.round(base * 1.01)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(base * 1.0)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(base * 0.95)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy,
    7,
    7
  );

  const concreteNormal = createNormalFromHeight(256, concreteHeight, 3.2, maxAnisotropy, 7, 7);

  // 2. Realistic Coastal Scrub & Grass Terrain + Normal Map
  const grassHeight = (u: number, v: number) => {
    const turf = fbmTileable(u, v, 8, 4, 53);
    const blades = tileableNoise(u, v, 40, 67);
    return turf * 0.65 + blades * 0.35;
  };

  const coastalGrass = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const patch = fbmTileable(u, v, 4, 4, 53);
          const turf = fbmTileable(u, v, 16, 3, 61);
          const fine = tileableNoise(u, v, 64, 71);
          // Blend lush olive turf with dry sandy coastal soil patches
          const dry = Math.max(0, Math.min(1, (patch - 0.52) * 2.4));
          const rGrass = 72 + turf * 34 + (fine - 0.5) * 16;
          const gGrass = 96 + turf * 38 + (fine - 0.5) * 18;
          const bGrass = 54 + turf * 18 + (fine - 0.5) * 10;

          const rDirt = 118 + turf * 28 + (fine - 0.5) * 14;
          const gDirt = 104 + turf * 24 + (fine - 0.5) * 14;
          const bDirt = 76 + turf * 18 + (fine - 0.5) * 10;

          const idx = (y * s + x) * 4;
          d[idx] = Math.round(rGrass + (rDirt - rGrass) * dry);
          d[idx + 1] = Math.round(gGrass + (gDirt - gGrass) * dry);
          d[idx + 2] = Math.round(bGrass + (bDirt - bGrass) * dry);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy,
    18,
    18
  );

  const grassNormal = createNormalFromHeight(256, grassHeight, 2.4, maxAnisotropy, 18, 18);

  // 3. Wind-Rippled Coastal Beach Sand + Normal Map
  const sandHeight = (u: number, v: number) => {
    const warp = fbmTileable(u, v, 4, 3, 83) * 0.45;
    const ripple = Math.sin((v * 10 + warp) * Math.PI * 2) * 0.5 + 0.5;
    const grain = tileableNoise(u, v, 48, 89) * 0.3;
    return ripple * 0.7 + grain;
  };

  const beachSand = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const h = sandHeight(u, v);
          const grain = tileableNoise(u, v, 64, 97);
          const pebble = grain > 0.96 ? -28 : 0;
          const idx = (y * s + x) * 4;
          d[idx] = Math.max(0, Math.min(255, Math.round(188 + (h - 0.5) * 28 + pebble)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(170 + (h - 0.5) * 24 + pebble)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(136 + (h - 0.5) * 20 + pebble)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy,
    16,
    5
  );

  const sandNormal = createNormalFromHeight(256, sandHeight, 2.8, maxAnisotropy, 16, 5);

  // 4. Realistic Weathered Asphalt Highway
  const asphaltRoad = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const wear = fbmTileable(u, v, 4, 4, 107);
          const agg = tileableNoise(u, v, 64, 113);
          // Darker tire track lanes
          const tireL = Math.exp(-Math.pow((u - 0.28) / 0.09, 2)) * 12;
          const tireR = Math.exp(-Math.pow((u - 0.72) / 0.09, 2)) * 12;
          const base = 52 + (wear - 0.5) * 20 + (agg - 0.5) * 18 - tireL - tireR;
          const idx = (y * s + x) * 4;
          d[idx] = Math.max(0, Math.min(255, Math.round(base)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(base + 2)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(base + 5)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // Weathered worn road markings
      ctx.fillStyle = 'rgba(204, 168, 72, 0.72)';
      ctx.fillRect(s / 2 - 4, 18, 8, 74);
      ctx.fillRect(s / 2 - 4, 146, 8, 74);
      ctx.fillStyle = 'rgba(205, 210, 214, 0.55)';
      ctx.fillRect(10, 0, 6, s);
      ctx.fillRect(s - 16, 0, 6, s);
    },
    maxAnisotropy,
    1,
    10
  );

  // 5. Realistic Military CARC Olive Painted Armor + Riveted Panel Normal Map
  const armorHeight = (u: number, v: number) => {
    const brush = fbmTileable(u, v, 8, 3, 131) * 0.25;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const seam = edge < 0.035 ? -0.4 : 0;
    // Corner bolts
    const bx = Math.min(Math.abs(u - 0.1), Math.abs(u - 0.9));
    const by = Math.min(Math.abs(v - 0.1), Math.abs(v - 0.9));
    const bolt = Math.hypot(bx, by) < 0.032 ? 0.5 : 0;
    return brush + seam + bolt;
  };

  const oliveArmor = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const m = fbmTileable(u, v, 6, 4, 131);
          const fine = tileableNoise(u, v, 48, 137);
          const edge = Math.min(u, 1 - u, v, 1 - v);
          // Subtle metallic edge chipping + recessed seam grime
          const seamDark = edge < 0.03 ? -26 : edge < 0.055 ? 8 : 0;
          const grime = Math.max(0, (v - 0.65) * 45) * (0.6 + m * 0.4);
          const idx = (y * s + x) * 4;
          d[idx] = Math.max(0, Math.min(255, Math.round(74 + (m - 0.5) * 20 + (fine - 0.5) * 8 + seamDark - grime * 0.35)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(84 + (m - 0.5) * 22 + (fine - 0.5) * 8 + seamDark - grime * 0.45)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(62 + (m - 0.5) * 16 + (fine - 0.5) * 6 + seamDark - grime * 0.5)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy
  );

  const armorNormal = createNormalFromHeight(256, armorHeight, 3.0, maxAnisotropy);

  // 6. Realistic Burlap Sandbag Cloth Weave + Normal Map
  const sandbagHeight = (u: number, v: number) => {
    const weave = (Math.sin(u * Math.PI * 64) * 0.5 + Math.sin(v * Math.PI * 64) * 0.5) * 0.14;
    const row = Math.floor(v * 4);
    const uShift = (u + (row % 2) * 0.25) % 1;
    const bagU = (uShift * 2) % 1;
    const bagV = (v * 4) % 1;
    const pillow = Math.sin(bagU * Math.PI) * Math.sin(bagV * Math.PI);
    return pillow * 0.8 + weave;
  };

  const sandbagWeave = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const h = sandbagHeight(u, v);
          const cloth = fbmTileable(u, v, 16, 3, 149);
          const idx = (y * s + x) * 4;
          const shade = 0.64 + h * 0.44 + (cloth - 0.5) * 0.14;
          d[idx] = Math.max(0, Math.min(255, Math.round(166 * shade)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(145 * shade)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(108 * shade)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy
  );

  const sandbagNormal = createNormalFromHeight(256, sandbagHeight, 4.2, maxAnisotropy);

  // 7. Weathered Industrial Caution Striping
  const hazardStripe = createPbrTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#b98b2c';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#23272c';
      ctx.beginPath();
      for (let i = -s; i < s * 2; i += 48) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 24, 0);
        ctx.lineTo(i + 24 - s, s);
        ctx.lineTo(i - s, s);
        ctx.closePath();
      }
      ctx.fill();
      // Grime overlay
      for (let i = 0; i < 600; i++) {
        const rx = hash2(i, 1, 7) * s;
        const ry = hash2(i, 2, 9) * s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(30,28,24,0.16)' : 'rgba(180,170,150,0.08)';
        ctx.fillRect(rx, ry, 4 + hash2(i, 3, 11) * 10, 3 + hash2(i, 4, 13) * 8);
      }
    },
    maxAnisotropy
  );

  // 8. Realistic Military Supply Wood Crate
  const woodCrate = createPbrTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#735739';
      ctx.fillRect(0, 0, s, s);
      // Wood plank grain
      for (let p = 0; p < 5; p++) {
        const py = p * (s / 5);
        ctx.fillStyle = p % 2 === 0 ? '#7c5f40' : '#6c5135';
        ctx.fillRect(0, py, s, s / 5 - 2);
        for (let g = 0; g < 12; g++) {
          ctx.fillStyle = 'rgba(42,28,16,0.16)';
          ctx.fillRect(0, py + g * 4, s, 1.5);
        }
        ctx.fillStyle = '#3d2a18';
        ctx.fillRect(0, py + s / 5 - 2, s, 2);
      }
      // Heavy braced frame & dark steel corner hardware
      ctx.strokeStyle = '#533c25';
      ctx.lineWidth = 22;
      ctx.strokeRect(11, 11, s - 22, s - 22);
      ctx.fillStyle = '#2e353d';
      [
        [0, 0],
        [s - 34, 0],
        [0, s - 34],
        [s - 34, s - 34],
      ].forEach(([cx, cy]) => {
        ctx.fillRect(cx, cy, 34, 34);
      });
      // Stenciled military supply lettering band
      ctx.fillStyle = 'rgba(218, 192, 108, 0.78)';
      ctx.fillRect(58, 112, 140, 10);
      ctx.fillRect(78, 130, 100, 7);
    },
    maxAnisotropy
  );

  // 9. Realistic Field Hospital Olive-Khaki Canvas with Weathered Red Cross
  const medCanvas = createPbrTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#c8c3b2';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(90,82,66,0.08)' : 'rgba(255,252,240,0.08)';
        ctx.fillRect(hash2(i, 1, 21) * s, hash2(i, 2, 22) * s, 18, 4);
      }
      ctx.fillStyle = '#a32929';
      ctx.fillRect(s / 2 - 22, 46, 44, s - 92);
      ctx.fillRect(46, s / 2 - 22, s - 92, 44);
    },
    maxAnisotropy
  );

  // 10. Deep Coastal Ocean Albedo + Multi-Frequency Wave Normal Map
  const waterHeight = (u: number, v: number) => {
    const w1 = fbmTileable(u, v, 6, 4, 211);
    const w2 = fbmTileable(u + 0.37, v + 0.19, 12, 3, 223);
    const swell = Math.sin((u * 4 + v * 2 + w1 * 0.6) * Math.PI * 2) * 0.18;
    return w1 * 0.55 + w2 * 0.45 + swell;
  };

  const oceanPixel = createPbrTexture(
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const h = waterHeight(u, v);
          const crest = Math.max(0, (h - 0.72) * 2.5);
          const idx = (y * s + x) * 4;
          d[idx] = Math.max(0, Math.min(255, Math.round(18 + h * 26 + crest * 110)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(52 + h * 46 + crest * 115)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(74 + h * 52 + crest * 110)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy,
    14,
    8
  );

  const waterNormal = createNormalFromHeight(256, waterHeight, 3.8, maxAnisotropy, 14, 8);

  // 11. Realistic Industrial Fuel Drum (Weathered Red Steel + Warning Band)
  const barrelRed = createPbrTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#8f2420';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#c99b2e';
      ctx.fillRect(0, 92, s, 64);
      ctx.fillStyle = '#1f1d1b';
      ctx.fillRect(0, 92, s, 5);
      ctx.fillRect(0, 151, s, 5);
      // Hazard diamond stencil
      ctx.save();
      ctx.translate(s / 2, 124);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#1a1816';
      ctx.fillRect(-16, -16, 32, 32);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(-12, -12, 24, 24);
      ctx.restore();
      // Scuffs & rust grime
      for (let i = 0; i < 450; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(35,20,14,0.22)' : 'rgba(210,195,180,0.08)';
        ctx.fillRect(hash2(i, 1, 31) * s, hash2(i, 2, 33) * s, 5, 2);
      }
    },
    maxAnisotropy
  );

  // 12. Realistic Corrugated Steel Shipping Containers
  const makeContainerTex = (base: string, light: string, dark: string) =>
    createPbrTexture(
      256,
      (ctx, s) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, s, s);
        for (let x = 8; x < s - 8; x += 16) {
          ctx.fillStyle = light;
          ctx.fillRect(x, 14, 7, s - 28);
          ctx.fillStyle = dark;
          ctx.fillRect(x + 7, 14, 5, s - 28);
        }
        ctx.fillStyle = dark;
        ctx.fillRect(0, 0, s, 14);
        ctx.fillRect(0, s - 14, s, 14);
        for (let i = 0; i < 300; i++) {
          ctx.fillStyle = 'rgba(48,28,16,0.14)';
          ctx.fillRect(hash2(i, 1, 45) * s, hash2(i, 2, 47) * s, 8, 4);
        }
      },
      maxAnisotropy
    );

  const containerBlue = makeContainerTex('#264c6b', '#336085', '#1b364d');
  const containerOrange = makeContainerTex('#8c4327', '#a65332', '#612d19');

  // 13. Tree Bark & Granite Rock Textures
  const barkTex = createPbrTexture(
    128,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const ridge = fbmTileable(u * 2.5, v * 0.6, 8, 3, 173);
          const idx = (y * s + x) * 4;
          d[idx] = Math.round(62 + ridge * 44);
          d[idx + 1] = Math.round(48 + ridge * 34);
          d[idx + 2] = Math.round(36 + ridge * 24);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy,
    1,
    2
  );

  const rockTex = createPbrTexture(
    128,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      for (let y = 0; y < s; y++) {
        const v = y / s;
        for (let x = 0; x < s; x++) {
          const u = x / s;
          const n = fbmTileable(u, v, 6, 4, 191);
          const base = 76 + n * 58;
          const idx = (y * s + x) * 4;
          d[idx] = Math.round(base * 1.02);
          d[idx + 1] = Math.round(base * 1.0);
          d[idx + 2] = Math.round(base * 0.96);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    maxAnisotropy
  );

  // Subtle linear panel bump map
  const panelBump = armorNormal;

  const contactShadow = createPbrTexture(
    128,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const grad = ctx.createRadialGradient(s / 2, s / 2, 6, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(0,0,0,0.68)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.32)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    1
  );

  const all = [
    paradeConcrete,
    concreteNormal,
    coastalGrass,
    grassNormal,
    beachSand,
    sandNormal,
    asphaltRoad,
    oliveArmor,
    armorNormal,
    sandbagWeave,
    sandbagNormal,
    hazardStripe,
    woodCrate,
    medCanvas,
    oceanPixel,
    waterNormal,
    barrelRed,
    containerBlue,
    containerOrange,
    barkTex,
    rockTex,
    contactShadow,
  ];

  return {
    paradeConcrete,
    concreteNormal,
    coastalGrass,
    grassNormal,
    beachSand,
    sandNormal,
    asphaltRoad,
    oliveArmor,
    armorNormal,
    sandbagWeave,
    sandbagNormal,
    hazardStripe,
    woodCrate,
    medCanvas,
    oceanPixel,
    waterNormal,
    barrelRed,
    containerBlue,
    containerOrange,
    panelBump,
    barkTex,
    rockTex,
    contactShadow,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
