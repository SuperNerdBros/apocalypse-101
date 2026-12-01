import * as THREE from 'three';

/**
 * Painted gradient sky dome with sun disc, moon, twinkling stars and an
 * aurora-ish horizon glow at night. Rendered without fog behind everything.
 */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopDay: { value: new THREE.Color(0x3d8fe0) },
        uHorizonDay: { value: new THREE.Color(0xbfe6ff) },
        uTopNight: { value: new THREE.Color(0x060a1c) },
        uHorizonNight: { value: new THREE.Color(0x24305a) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.4, 0.55, -0.5).normalize() },
        uNight: { value: 0 },
        uDusk: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopDay;
        uniform vec3 uHorizonDay;
        uniform vec3 uTopNight;
        uniform vec3 uHorizonNight;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform float uNight;
        uniform float uDusk;
        uniform float uTime;
        varying vec3 vDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -1.0, 1.0);
          float t = pow(clamp(h, 0.0, 1.0), 0.42);

          vec3 day = mix(uHorizonDay, uTopDay, t);
          vec3 night = mix(uHorizonNight, uTopNight, t);
          vec3 col = mix(day, night, uNight);

          // Dusk band glow on the horizon (peaks mid-transition)
          float duskBand = exp(-abs(h) * 7.0);
          col += vec3(1.0, 0.45, 0.25) * duskBand * uDusk * 0.9;

          // Sun disc + halo
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.93, 0.8) * (smoothstep(0.9993, 0.9997, sd) * 18.0 + pow(sd, 8.0) * 0.25 + pow(sd, 120.0) * 1.2) * (1.0 - uNight);

          // Moon disc + soft halo
          float md = max(dot(d, normalize(uMoonDir)), 0.0);
          col += vec3(0.85, 0.92, 1.0) * (smoothstep(0.9982, 0.9992, md) * 3.5 + pow(md, 60.0) * 0.25) * uNight;

          // Stars: quantised direction grid -> sparse twinkling points
          if (uNight > 0.01 && h > 0.0) {
            vec3 cell = floor(d * 180.0);
            float r = hash(cell);
            if (r > 0.985) {
              vec3 center = (cell + 0.5) / 180.0;
              float dist = length(d - normalize(center)) * 180.0;
              float tw = 0.6 + 0.4 * sin(uTime * (1.5 + r * 4.0) + r * 50.0);
              col += vec3(0.9, 0.95, 1.0) * smoothstep(0.55, 0.0, dist) * tw * uNight * smoothstep(0.0, 0.25, h) * 1.6;
            }
          }

          // Ground side fades to horizon colour so no seam is visible
          if (h < 0.0) col = mix(uHorizonDay, uHorizonNight, uNight) * (1.0 + h * 0.3);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  setPalette(topDay: number, horizonDay: number, topNight: number, horizonNight: number): void {
    const u = this.material.uniforms;
    u.uTopDay.value.setHex(topDay);
    u.uHorizonDay.value.setHex(horizonDay);
    u.uTopNight.value.setHex(topNight);
    u.uHorizonNight.value.setHex(horizonNight);
  }

  update(camera: THREE.Camera, night: number, time: number, sunDir: THREE.Vector3): void {
    this.mesh.position.copy(camera.position);
    const u = this.material.uniforms;
    u.uNight.value = night;
    u.uDusk.value = Math.sin(Math.PI * THREE.MathUtils.clamp(night, 0, 1)) * 0.9;
    u.uTime.value = time;
    u.uSunDir.value.copy(sunDir);
  }
}

/** High-altitude procedural cumulus / stratocumulus deck that drifts with the wind. */
export class CloudLayer {
  readonly group = new THREE.Group();
  private material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uNight: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3) },
        uCover: { value: 0.46 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uNight;
        uniform vec3 uSunDir;
        uniform float uCover;
        varying vec3 vWorld;
        float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
          return v;
        }
        void main() {
          vec2 p = vWorld.xz * 0.0028 + vec2(uTime * 0.004, uTime * 0.0015);
          float d = fbm(p);
          float density = smoothstep(uCover, uCover + 0.28, d);
          // Self-shadowing: sample toward the sun
          float d2 = fbm(p + normalize(uSunDir.xz) * 0.04);
          float shade = clamp(1.0 - (d2 - d) * 4.0, 0.55, 1.15);
          vec3 day = mix(vec3(0.62, 0.66, 0.72), vec3(1.0, 0.98, 0.95), shade * 0.8);
          vec3 night = vec3(0.07, 0.08, 0.12) * shade;
          vec3 col = mix(day, night, uNight);
          // Fade toward the horizon
          float dist = length(vWorld.xz - cameraPosition.xz);
          float fade = 1.0 - smoothstep(900.0, 1700.0, dist);
          gl_FragColor = vec4(col, density * fade * 0.92);
        }
      `,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), this.material);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 260;
    plane.renderOrder = -5;
    plane.frustumCulled = false;
    this.group.add(plane);
  }

  update(dt: number, night: number, sunDir?: THREE.Vector3, cameraPos?: THREE.Vector3): void {
    const u = this.material.uniforms;
    u.uTime.value += dt * 10;
    u.uNight.value = night;
    if (sunDir) u.uSunDir.value.copy(sunDir);
    if (cameraPos) {
      this.group.position.x = cameraPos.x;
      this.group.position.z = cameraPos.z;
    }
  }
}
