import * as THREE from 'three';

export interface PixelTextureLibrary {
  paradeConcrete: THREE.CanvasTexture;
  coastalGrass: THREE.CanvasTexture;
  beachSand: THREE.CanvasTexture;
  asphaltRoad: THREE.CanvasTexture;
  oliveArmor: THREE.CanvasTexture;
  sandbagWeave: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  medCanvas: THREE.CanvasTexture;
  oceanPixel: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createPixelCanvas(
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
  ctx.imageSmoothingEnabled = false;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  if (!isData) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createPixelTextureLibrary(maxAnisotropy: number): PixelTextureLibrary {
  const paradeConcrete = createPixelCanvas(
    32,
    (ctx, s) => {
      const rand = seededRand(101);
      ctx.fillStyle = '#6f746d';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const n = rand();
          ctx.fillStyle = n > 0.72 ? '#7c817a' : n < 0.25 ? '#616660' : '#6c716a';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      // Slab seams
      ctx.fillStyle = '#4e524d';
      ctx.fillRect(0, 0, s, 1);
      ctx.fillRect(0, 0, 1, s);
      ctx.fillRect(0, s / 2, s, 1);
      ctx.fillRect(s / 2, 0, 1, s);
    },
    maxAnisotropy,
    8,
    8
  );

  const coastalGrass = createPixelCanvas(
    32,
    (ctx, s) => {
      const rand = seededRand(202);
      ctx.fillStyle = '#536240';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const n = rand();
          ctx.fillStyle =
            n > 0.8
              ? '#64754d'
              : n > 0.55
              ? '#586744'
              : n < 0.2
              ? '#435032'
              : '#4d5b3b';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    maxAnisotropy,
    18,
    18
  );

  const beachSand = createPixelCanvas(
    32,
    (ctx, s) => {
      const rand = seededRand(303);
      ctx.fillStyle = '#cbb688';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const n = rand();
          ctx.fillStyle =
            n > 0.82
              ? '#dcc89c'
              : n < 0.2
              ? '#b49e72'
              : '#c9b385';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    maxAnisotropy,
    14,
    6
  );

  const asphaltRoad = createPixelCanvas(
    32,
    (ctx, s) => {
      const rand = seededRand(404);
      ctx.fillStyle = '#33383d';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const n = rand();
          ctx.fillStyle = n > 0.78 ? '#3f454b' : n < 0.22 ? '#292d31' : '#33383d';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      // Center dashed tactical yellow stripe
      ctx.fillStyle = '#d6a437';
      ctx.fillRect(s / 2 - 1, 2, 2, 10);
      ctx.fillRect(s / 2 - 1, 18, 2, 10);
      // Side shoulder lines
      ctx.fillStyle = '#9aa1a7';
      ctx.fillRect(1, 0, 1, s);
      ctx.fillRect(s - 2, 0, 1, s);
    },
    maxAnisotropy,
    1,
    10
  );

  const oliveArmor = createPixelCanvas(
    16,
    (ctx, s) => {
      const rand = seededRand(505);
      ctx.fillStyle = '#4e5d3e';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const n = rand();
          if (n > 0.85) {
            ctx.fillStyle = '#5c6d49';
            ctx.fillRect(x, y, 1, 1);
          } else if (n < 0.16) {
            ctx.fillStyle = '#3c4830';
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      // Corner rivets
      ctx.fillStyle = '#758264';
      ctx.fillRect(1, 1, 1, 1);
      ctx.fillRect(s - 2, 1, 1, 1);
      ctx.fillRect(1, s - 2, 1, 1);
      ctx.fillRect(s - 2, s - 2, 1, 1);
    },
    maxAnisotropy
  );

  const sandbagWeave = createPixelCanvas(
    16,
    (ctx, s) => {
      ctx.fillStyle = '#a89268';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          ctx.fillStyle = (x + y) % 4 === 0 ? '#b7a176' : '#968058';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      // Horizontal sack seams
      ctx.fillStyle = '#6f5d3e';
      ctx.fillRect(0, 5, s, 1);
      ctx.fillRect(0, 11, s, 1);
    },
    maxAnisotropy
  );

  const hazardStripe = createPixelCanvas(
    16,
    (ctx, s) => {
      ctx.fillStyle = '#e0a92b';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#1d2226';
      for (let i = -s; i < s * 2; i += 6) {
        for (let y = 0; y < s; y++) {
          ctx.fillRect(i + y, y, 3, 1);
        }
      }
    },
    maxAnisotropy
  );

  const woodCrate = createPixelCanvas(
    16,
    (ctx, s) => {
      ctx.fillStyle = '#8b633c';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#73502f';
      ctx.fillRect(0, 0, s, 2);
      ctx.fillRect(0, s - 2, s, 2);
      ctx.fillRect(0, 0, 2, s);
      ctx.fillRect(s - 2, 0, 2, s);
      ctx.fillStyle = '#a67a4e';
      ctx.fillRect(2, 2, s - 4, 2);
      ctx.fillRect(2, 7, s - 4, 2);
      ctx.fillRect(2, 12, s - 4, 2);
      // Stencil dot
      ctx.fillStyle = '#e3b341';
      ctx.fillRect(6, 6, 4, 4);
    },
    maxAnisotropy
  );

  const medCanvas = createPixelCanvas(
    16,
    (ctx, s) => {
      ctx.fillStyle = '#d4d9cf';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#c4cabf';
      ctx.fillRect(0, 0, s, 2);
      ctx.fillRect(0, s - 2, s, 2);
      // Crisp red cross
      ctx.fillStyle = '#c9332b';
      ctx.fillRect(6, 3, 4, 10);
      ctx.fillRect(3, 6, 10, 4);
    },
    maxAnisotropy
  );

  const oceanPixel = createPixelCanvas(
    32,
    (ctx, s) => {
      const rand = seededRand(808);
      ctx.fillStyle = '#1b5878';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const n = rand();
          ctx.fillStyle =
            n > 0.88
              ? '#3f89a8'
              : n > 0.65
              ? '#246a8c'
              : n < 0.2
              ? '#13445e'
              : '#1b5878';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      // Subtle horizontal wave crests
      ctx.fillStyle = '#6db8cf';
      ctx.fillRect(3, 6, 8, 1);
      ctx.fillRect(18, 16, 10, 1);
      ctx.fillRect(6, 26, 7, 1);
    },
    maxAnisotropy,
    18,
    10
  );

  const contactShadow = createPixelCanvas(
    64,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(0,0,0,0.58)');
      grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    1,
    1,
    1,
    false
  );
  contactShadow.magFilter = THREE.LinearFilter;
  contactShadow.minFilter = THREE.LinearFilter;

  // Toon pass: these pixel textures are replaced by flat cel colours on models
  paradeConcrete.userData.flatColor = 0x8f8c85;
  oliveArmor.userData.flatColor = 0x545b3e;
  sandbagWeave.userData.flatColor = 0xa89470;
  woodCrate.userData.flatColor = 0x7d5d3c;
  medCanvas.userData.flatColor = 0xc9c2ae;
  [hazardStripe].forEach((t) => {
    t.magFilter = THREE.LinearFilter;
  });

  const all = [
    paradeConcrete,
    coastalGrass,
    beachSand,
    asphaltRoad,
    oliveArmor,
    sandbagWeave,
    hazardStripe,
    woodCrate,
    medCanvas,
    oceanPixel,
    contactShadow,
  ];

  return {
    paradeConcrete,
    coastalGrass,
    beachSand,
    asphaltRoad,
    oliveArmor,
    sandbagWeave,
    hazardStripe,
    woodCrate,
    medCanvas,
    oceanPixel,
    contactShadow,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
