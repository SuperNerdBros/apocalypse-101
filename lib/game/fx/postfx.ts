import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Stylised "toy diorama" grade: tilt-shift blur at the screen edges,
 * gentle saturation lift, warm/cool split toning, vignette and a red
 * damage pulse. Runs in linear HDR before the OutputPass tone-maps.
 */
const DioramaGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uTiltAmount: { value: 1.0 },
    uFocusY: { value: 0.5 },
    uSaturation: { value: 1.02 },
    uVignette: { value: 0.32 },
    uNight: { value: 0.0 },
    uDamage: { value: 0.0 },
    uFlash: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTiltAmount;
    uniform float uFocusY;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uNight;
    uniform float uDamage;
    uniform float uFlash;
    uniform float uTime;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      // Tilt-shift: blur grows away from the horizontal focus band
      float band = abs(vUv.y - uFocusY);
      float blur = smoothstep(0.28, 0.7, band) * uTiltAmount;
      vec2 px = 1.0 / uResolution;
      vec3 col = vec3(0.0);
      float total = 0.0;
      // 13-tap golden-angle disc (skipped when tilt-shift is off)
      for (int i = 0; i < 13; i++) {
        if (blur <= 0.0 && i > 0) break;
        float fi = float(i);
        float r = sqrt(fi / 13.0) * blur * 4.0;
        float a = fi * 2.39996;
        vec2 o = vec2(cos(a), sin(a)) * r * px;
        float w = 1.0 - fi / 16.0;
        col += texture2D(tDiffuse, vUv + o).rgb * w;
        total += w;
      }
      col /= total;

      // Saturation lift (stronger in day, softer at night)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float sat = mix(uSaturation, 0.85, uNight * 0.7);
      col = mix(vec3(luma), col, sat);

      // Split toning: warm highlights, cool shadows
      vec3 warm = vec3(1.04, 1.0, 0.94);
      vec3 cool = mix(vec3(0.94, 0.98, 1.06), vec3(0.82, 0.92, 1.18), uNight);
      col *= mix(cool, warm, smoothstep(0.05, 0.6, luma));

      // Vignette
      vec2 vc = vUv - 0.5;
      vc.x *= uResolution.x / uResolution.y;
      float vig = smoothstep(0.95, 0.25, length(vc));
      col *= mix(1.0 - uVignette, 1.0, vig);

      // Damage pulse: red edge glow
      float edge = smoothstep(0.35, 0.95, length(vUv - 0.5) * 1.6);
      col = mix(col, vec3(0.9, 0.05, 0.08), edge * uDamage * 0.75);

      // Screen flash for huge explosions
      col += vec3(1.0, 0.85, 0.6) * uFlash;

      // Fine film grain (very subtle) to break up banding at night
      col += (hash(vUv * uResolution + uTime) - 0.5) * 0.018 * (0.5 + uNight);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFxPipeline {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly grade: ShaderPass;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) {
    this.renderer = renderer;
    const pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.4, 0.5, 2.2);
    this.composer.addPass(this.bloom);

    this.grade = new ShaderPass(DioramaGradeShader);
    this.composer.addPass(this.grade);

    this.composer.addPass(new OutputPass());
    this.setSize(w, h);
  }

  setSize(w: number, h: number): void {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    this.grade.uniforms.uResolution.value.set(w * pr, h * pr);
  }

  update(params: {
    night: number;
    damage: number;
    flash: number;
    time: number;
    tilt: number;
  }): void {
    const u = this.grade.uniforms;
    u.uNight.value = params.night;
    u.uDamage.value = params.damage;
    u.uFlash.value = params.flash;
    u.uTime.value = params.time % 100;
    u.uTiltAmount.value = params.tilt;
    // Night: glows (muzzle flashes, eyes, lamps) bloom harder
    this.bloom.strength = THREE.MathUtils.lerp(0.4, 0.85, params.night);
    this.bloom.threshold = THREE.MathUtils.lerp(2.2, 1.1, params.night);
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
