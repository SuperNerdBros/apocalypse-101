import * as THREE from 'three';

/**
 * GPU-cheap particle pools: one draw call per pool.
 *  - glow   : additive soft points (fire, sparks, muzzle flashes, magic)
 *  - smoke  : alpha-blended soft points (smoke, dust, poofs)
 *  - debris : instanced chunky lit cubes with gravity + ground bounce
 *  - rings  : pooled expanding shockwave rings
 *  - scorch : pooled ground decals that fade out slowly
 */

class PointPool {
  readonly points: THREE.Points;
  private max: number;
  private cursor = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private col0: Float32Array;
  private col1: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size0: Float32Array;
  private size1: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private aPos: THREE.BufferAttribute;
  private aCol: THREE.BufferAttribute;
  private aSize: THREE.BufferAttribute;
  private aAlpha: THREE.BufferAttribute;
  readonly material: THREE.ShaderMaterial;

  constructor(max: number, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col0 = new Float32Array(max * 3);
    this.col1 = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(max * 3), 3);
    this.aCol = new THREE.BufferAttribute(new Float32Array(max * 3), 3);
    this.aSize = new THREE.BufferAttribute(new Float32Array(max), 1);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(max), 1);
    [this.aPos, this.aCol, this.aSize, this.aAlpha].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('color', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexColors: true,
      uniforms: { uScale: { value: 400 } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: additive
        ? /* glsl */ `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = length(c) * 2.0;
            float a = smoothstep(1.0, 0.0, d);
            a = a * a;
            if (a * vAlpha < 0.003) discard;
            gl_FragColor = vec4(vColor * a * vAlpha * 2.2, 1.0);
          }
        `
        : /* glsl */ `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = length(c) * 2.0;
            // Cartoon puff: solid core with soft rim + shaded underside
            float a = smoothstep(1.0, 0.15, d);
            a *= a;
            if (a * vAlpha < 0.01) discard;
            float shade = 0.85 + 0.3 * (0.5 - gl_PointCoord.y);
            gl_FragColor = vec4(vColor * shade, a * vAlpha * 0.8);
          }
        `,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  emit(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number,
    c0: THREE.Color, c1: THREE.Color,
    gravity = 0, drag = 0
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col0[i3] = c0.r; this.col0[i3 + 1] = c0.g; this.col0[i3 + 2] = c0.b;
    this.col1[i3] = c1.r; this.col1[i3 + 1] = c1.g; this.col1[i3 + 2] = c1.b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size0[i] = s0;
    this.size1[i] = s1;
    this.grav[i] = gravity;
    this.drag[i] = drag;
  }

  update(dt: number): void {
    const pa = this.aPos.array as Float32Array;
    const ca = this.aCol.array as Float32Array;
    const sa = this.aSize.array as Float32Array;
    const aa = this.aAlpha.array as Float32Array;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (aa[i] !== 0) { aa[i] = 0; sa[i] = 0; }
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= k;
      this.vel[i3 + 1] = this.vel[i3 + 1] * k - this.grav[i] * dt;
      this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.05) { this.pos[i3 + 1] = 0.05; this.vel[i3 + 1] *= -0.3; }
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      pa[i3] = this.pos[i3]; pa[i3 + 1] = this.pos[i3 + 1]; pa[i3 + 2] = this.pos[i3 + 2];
      ca[i3] = this.col0[i3] + (this.col1[i3] - this.col0[i3]) * t;
      ca[i3 + 1] = this.col0[i3 + 1] + (this.col1[i3 + 1] - this.col0[i3 + 1]) * t;
      ca[i3 + 2] = this.col0[i3 + 2] + (this.col1[i3 + 2] - this.col0[i3 + 2]) * t;
      sa[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      // Pop in fast, fade out late
      aa[i] = Math.min(1, t * 12) * (1 - t * t);
    }
    this.aPos.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
  }
}

class DebrisPool {
  readonly mesh: THREE.InstancedMesh;
  private max: number;
  private cursor = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private life: Float32Array;
  private scale: Float32Array;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(max: number) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3);
    this.spin = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.scale = new Float32Array(max);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < max; i++) {
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color.setHex(0xffffff));
    }
  }

  emit(x: number, y: number, z: number, hex: number, speed: number, size: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    const a = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 0.8) * speed;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = Math.cos(a) * v;
    this.vel[i3 + 1] = 3 + Math.random() * speed * 1.1;
    this.vel[i3 + 2] = Math.sin(a) * v;
    this.rot[i3] = Math.random() * 6; this.rot[i3 + 1] = Math.random() * 6; this.rot[i3 + 2] = 0;
    this.spin[i3] = (Math.random() - 0.5) * 18; this.spin[i3 + 1] = (Math.random() - 0.5) * 18; this.spin[i3 + 2] = (Math.random() - 0.5) * 18;
    this.life[i] = 0.9 + Math.random() * 0.7;
    this.scale[i] = size * (0.6 + Math.random() * 0.7);
    this.mesh.setColorAt(i, this.color.setHex(hex));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      this.vel[i3 + 1] -= 26 * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.1) {
        this.pos[i3 + 1] = 0.1;
        this.vel[i3 + 1] *= -0.42;
        this.vel[i3] *= 0.6;
        this.vel[i3 + 2] *= 0.6;
        this.spin[i3] *= 0.5; this.spin[i3 + 1] *= 0.5; this.spin[i3 + 2] *= 0.5;
      }
      this.rot[i3] += this.spin[i3] * dt;
      this.rot[i3 + 1] += this.spin[i3 + 1] * dt;
      this.rot[i3 + 2] += this.spin[i3 + 2] * dt;
      const s = this.scale[i] * Math.min(1, this.life[i] * 3);
      this.dummy.position.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
      this.dummy.rotation.set(this.rot[i3], this.rot[i3 + 1], this.rot[i3 + 2]);
      this.dummy.scale.setScalar(Math.max(0, s));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

interface RingFx { mesh: THREE.Mesh; life: number; maxLife: number; maxScale: number; }
interface ScorchFx { mesh: THREE.Mesh; life: number; }

const _c0 = new THREE.Color();
const _c1 = new THREE.Color();

export class ParticleFX {
  readonly group = new THREE.Group();
  private glow = new PointPool(1400, true);
  private smoke = new PointPool(700, false);
  private debris = new DebrisPool(220);
  private rings: RingFx[] = [];
  private ringCursor = 0;
  private scorches: ScorchFx[] = [];
  private scorchCursor = 0;

  constructor() {
    this.group.add(this.glow.points, this.smoke.points, this.debris.mesh);
    const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.rings.push({ mesh, life: 0, maxLife: 1, maxScale: 1 });
    }
    const scorchTex = makeScorchTexture();
    const scorchGeo = new THREE.PlaneGeometry(1, 1);
    scorchGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(
        scorchGeo,
        new THREE.MeshBasicMaterial({
          map: scorchTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.scorches.push({ mesh, life: 0 });
    }
  }

  setViewport(heightPx: number, fovDeg: number): void {
    const scale = (heightPx * 0.5) / Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5);
    this.glow.material.uniforms.uScale.value = scale;
    this.smoke.material.uniforms.uScale.value = scale;
  }

  /** Simple glowing spray — replacement for the old cube bursts. */
  sparks(x: number, y: number, z: number, hex: number, count: number, speed: number): void {
    _c0.setHex(hex).multiplyScalar(1.4);
    _c1.setHex(hex).multiplyScalar(0.25);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.35 + Math.random() * 0.75) * speed;
      this.glow.emit(x, y, z, Math.cos(a) * v, 1.5 + Math.random() * speed * 0.7, Math.sin(a) * v,
        0.3 + Math.random() * 0.35, 0.45, 0.12, _c0, _c1, 14, 1.5);
    }
  }

  muzzleFlash(x: number, y: number, z: number, hex: number, size = 1): void {
    _c0.setHex(hex).multiplyScalar(2.2);
    _c1.setHex(0xff6a00).multiplyScalar(0.4);
    this.glow.emit(x, y, z, 0, 0, 0, 0.07, 1.4 * size, 0.6 * size, _c0, _c1);
    for (let i = 0; i < 2; i++) {
      this.glow.emit(x, y, z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6,
        0.12, 0.25, 0.05, _c0, _c1, 10);
    }
  }

  trail(x: number, y: number, z: number, hex: number, size = 0.35): void {
    _c0.setHex(hex).multiplyScalar(1.6);
    _c1.setHex(hex).multiplyScalar(0.1);
    this.glow.emit(x, y, z, 0, 0, 0, 0.14, size, size * 0.2, _c0, _c1);
  }

  smokePuff(x: number, y: number, z: number, hex = 0x8a8f98, size = 1.2, rise = 1.4): void {
    _c0.setHex(hex);
    _c1.setHex(hex).multiplyScalar(0.7);
    this.smoke.emit(x, y, z, (Math.random() - 0.5) * 1.2, rise * (0.6 + Math.random() * 0.6), (Math.random() - 0.5) * 1.2,
      1.4 + Math.random() * 1.4, size * 0.6, size * 2.2, _c0, _c1, -0.3, 0.9);
  }

  /** Cartoon "poof": a ring of fat puffs + a few sparkles (enemy death). */
  poof(x: number, y: number, z: number, hex: number, scale = 1): void {
    _c0.setHex(0xf4f1ea);
    _c1.setHex(0xb9b3a8);
    const n = Math.round(8 * scale);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const v = 3.2 * scale;
      this.smoke.emit(x, y, z, Math.cos(a) * v, 0.8 + Math.random(), Math.sin(a) * v,
        0.45 + Math.random() * 0.2, 0.9 * scale, 1.7 * scale, _c0, _c1, 0, 5);
    }
    _c0.setHex(hex).multiplyScalar(1.8);
    _c1.setHex(0xffffff).multiplyScalar(0.3);
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      this.glow.emit(x, y + 0.5, z, Math.cos(a) * 4, 4 + Math.random() * 3, Math.sin(a) * 4,
        0.5, 0.5, 0.1, _c0, _c1, 9);
    }
  }

  debrisBurst(x: number, y: number, z: number, hex: number, count: number, speed = 6, size = 0.22): void {
    for (let i = 0; i < count; i++) this.debris.emit(x, y, z, hex, speed, size);
  }

  ring(x: number, z: number, hex: number, radius: number, life = 0.45, y = 0.2): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.mesh.position.set(x, y, z);
    (r.mesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
    r.life = life;
    r.maxLife = life;
    r.maxScale = radius;
    r.mesh.visible = true;
  }

  scorch(x: number, z: number, radius: number): void {
    const s = this.scorches[this.scorchCursor];
    this.scorchCursor = (this.scorchCursor + 1) % this.scorches.length;
    s.mesh.position.set(x, 0.07 + this.scorchCursor * 0.0008, z);
    s.mesh.scale.setScalar(radius * 2);
    s.mesh.rotation.y = Math.random() * Math.PI * 2;
    s.life = 14;
    s.mesh.visible = true;
  }

  /** Big chunky toon explosion. */
  explosion(x: number, z: number, radius: number): void {
    const s = Math.max(0.6, radius / 4);
    // Core flash
    _c0.setRGB(4, 3.4, 2.2);
    _c1.setRGB(1.6, 0.35, 0.05);
    this.glow.emit(x, 0.8 * s, z, 0, 0, 0, 0.16, 7 * s, 9 * s, _c0, _c1);
    // Fireball blobs
    for (let i = 0; i < Math.round(14 * s); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (1.5 + Math.random() * 4) * s;
      _c0.setRGB(2.6, 1.5 + Math.random() * 0.6, 0.35);
      _c1.setRGB(0.7, 0.08, 0.02);
      this.glow.emit(x, 0.6, z, Math.cos(a) * v, (2 + Math.random() * 5) * s, Math.sin(a) * v,
        0.35 + Math.random() * 0.3, 2.2 * s, 0.8 * s, _c0, _c1, -1, 3);
    }
    // Hot embers
    _c0.setRGB(3, 2, 0.6);
    _c1.setRGB(0.8, 0.1, 0);
    for (let i = 0; i < Math.round(18 * s); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (5 + Math.random() * 9) * s;
      this.glow.emit(x, 0.6, z, Math.cos(a) * v, 5 + Math.random() * 10, Math.sin(a) * v,
        0.5 + Math.random() * 0.6, 0.35, 0.08, _c0, _c1, 16, 0.8);
    }
    // Dark rolling smoke
    for (let i = 0; i < Math.round(16 * s); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.5;
      this.smokePuff(x + Math.cos(a) * r, 0.8 + Math.random() * 2 * s, z + Math.sin(a) * r, i % 3 === 0 ? 0x7a7068 : 0x3a3634, 2.8 * s, 3.2);
    }
    // Dust skirt
    for (let i = 0; i < Math.round(10 * s); i++) {
      const a = (i / (10 * s)) * Math.PI * 2;
      _c0.setHex(0x9a8c74);
      _c1.setHex(0x7a6e5c);
      this.smoke.emit(x, 0.4, z, Math.cos(a) * radius * 1.6, 0.4, Math.sin(a) * radius * 1.6, 1.2, 1.5 * s, 3.5 * s, _c0, _c1, 0, 2.2);
    }
    this.debrisBurst(x, 0.5, z, 0x5b4a3a, Math.round(8 * s), 7 * s, 0.28);
    this.ring(x, z, 0x6b5a48, radius * 1.3, 0.5);
    this.scorch(x, z, radius * 0.6);
  }

  /** Dark blood mist + droplets on a bullet hit. */
  bloodHit(x: number, y: number, z: number, scale = 1): void {
    _c0.setHex(0x5a0b0b);
    _c1.setHex(0x2a0505);
    for (let i = 0; i < Math.round(3 * scale); i++) {
      this.smoke.emit(x, y, z, (Math.random() - 0.5) * 2, Math.random() * 1.2, (Math.random() - 0.5) * 2,
        0.35 + Math.random() * 0.2, 0.25 * scale, 0.7 * scale, _c0, _c1, 2, 4);
    }
    this.debrisBurst(x, y, z, 0x4a0808, Math.round(2 * scale), 3, 0.05);
  }

  /** Infected death: blood spray, dust kicked up as the body drops, ground stain. */
  deathBurst(x: number, z: number, scale = 1): void {
    _c0.setHex(0x4d0a0a);
    _c1.setHex(0x220404);
    for (let i = 0; i < Math.round(6 * scale); i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.emit(x, 1.1 * scale, z, Math.cos(a) * 2.4, 0.5 + Math.random() * 1.5, Math.sin(a) * 2.4,
        0.5 + Math.random() * 0.3, 0.4 * scale, 1.1 * scale, _c0, _c1, 3, 3);
    }
    for (let i = 0; i < Math.round(4 * scale); i++) this.smokePuff(x + (Math.random() - 0.5), 0.3, z + (Math.random() - 0.5), 0x8a7e6a, 1.1 * scale, 0.5);
    this.debrisBurst(x, 1.0 * scale, z, 0x3d0707, Math.round(5 * scale), 4, 0.07 * scale);
    this.stain(x, z, 0.9 * scale);
  }

  acidSplash(x: number, z: number): void {
    _c0.setHex(0x9fbf2a).multiplyScalar(1.3);
    _c1.setHex(0x3d4a10);
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1 + Math.random() * 3;
      this.glow.emit(x, 0.4, z, Math.cos(a) * v, 1 + Math.random() * 3, Math.sin(a) * v, 0.4, 0.25, 0.05, _c0, _c1, 10);
    }
    for (let i = 0; i < 4; i++) this.smokePuff(x, 0.4, z, 0x7a8a3a, 1.2, 1.2);
  }

  dustHit(x: number, y: number, z: number): void {
    for (let i = 0; i < 3; i++) this.smokePuff(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5), 0x9a8f7a, 0.9, 0.8);
    this.debrisBurst(x, y, z, 0x7a6e5a, 2, 3, 0.08);
  }

  waterSplash(x: number, z: number): void {
    _c0.setHex(0xe8f2f5);
    _c1.setHex(0xa8c4cc);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.emit(x, 0.3, z, Math.cos(a) * 2, 2 + Math.random() * 3, Math.sin(a) * 2, 0.6, 0.3, 0.8, _c0, _c1, 9, 1);
    }
  }

  /** Red signal smoke rising from a supply crate. */
  flare(x: number, z: number): void {
    _c0.setHex(0xc23a2a);
    _c1.setHex(0x9a7a72);
    this.smoke.emit(x + (Math.random() - 0.5) * 0.3, 1.2, z + (Math.random() - 0.5) * 0.3,
      0.6 + Math.random() * 0.4, 2.2 + Math.random(), (Math.random() - 0.5) * 0.4,
      3.5, 0.5, 3.2, _c0, _c1, -0.2, 0.3);
  }

  /** Dark ground stain (re-uses the scorch decal pool). */
  stain(x: number, z: number, radius: number): void {
    this.scorch(x, z, radius);
  }

  healPulse(x: number, z: number, radius: number): void {
    this.ring(x, z, 0x4ade80, radius, 0.8, 0.25);
    _c0.setHex(0x86efac).multiplyScalar(1.6);
    _c1.setHex(0x22c55e).multiplyScalar(0.2);
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      this.glow.emit(x + Math.cos(a) * r, 0.3, z + Math.sin(a) * r, 0, 2 + Math.random() * 3, 0,
        0.9 + Math.random() * 0.5, 0.5, 0.15, _c0, _c1, 0, 0.5);
    }
  }

  ambientMote(x: number, y: number, z: number, hex: number, size: number, life: number): void {
    _c0.setHex(hex).multiplyScalar(1.4);
    _c1.setHex(hex).multiplyScalar(0.6);
    this.glow.emit(x, y, z, (Math.random() - 0.5) * 0.6, (Math.random() - 0.2) * 0.4, (Math.random() - 0.5) * 0.6,
      life, size, size, _c0, _c1, 0, 0);
  }

  update(dt: number): void {
    this.glow.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const t = 1 - Math.max(0, r.life) / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.2 + eased * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.45;
      if (r.life <= 0) r.mesh.visible = false;
    }
    for (const s of this.scorches) {
      if (s.life <= 0) continue;
      s.life -= dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.75, s.life / 4);
      if (s.life <= 0) s.mesh.visible = false;
    }
  }

  clear(): void {
    this.glow.clear();
    this.smoke.clear();
    this.debris.clear();
    this.rings.forEach((r) => { r.life = 0; r.mesh.visible = false; });
    this.scorches.forEach((s) => { s.life = 0; s.mesh.visible = false; });
  }
}

function makeScorchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(20,14,10,0.95)');
  g.addColorStop(0.55, 'rgba(30,22,16,0.7)');
  g.addColorStop(1, 'rgba(30,22,16,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 52 + Math.sin(i * 2.7) * 9;
    const px = 64 + Math.cos(a) * r;
    const py = 64 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
