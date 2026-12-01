import * as THREE from 'three';

/**
 * Realistic ocean: layered swell waves, procedural micro-ripple normals,
 * Fresnel sky reflection, sun glitter, depth absorption from the shoreline
 * and a breaking shore line of foam.
 */
export function createToonOcean(shoreZ: number): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const geo = new THREE.PlaneGeometry(1800, 700, 260, 120);
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uShoreZ: { value: shoreZ },
        uShallow: { value: new THREE.Color(0x2f8f95) },
        uDeep: { value: new THREE.Color(0x0b2f4a) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
        uSunColor: { value: new THREE.Color(0xfff1d0) },
        uSkyColor: { value: new THREE.Color(0x9ec4e0) },
        uNight: { value: 0 },
        uAmbient: { value: new THREE.Color(0xffffff) },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uShoreZ;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      #include <fog_pars_vertex>

      vec3 gerstner(vec2 p, vec2 dir, float wl, float steep, float speed) {
        float k = 6.28318 / wl;
        float f = k * (dot(dir, p) - speed * uTime);
        float a = steep / k;
        return vec3(dir.x * a * cos(f), a * sin(f), dir.y * a * cos(f));
      }
      vec3 waves(vec2 p) {
        // Swell rolls in toward the shore (negative z)
        vec3 d = vec3(0.0);
        d += gerstner(p, normalize(vec2(0.1, -1.0)), 38.0, 0.18, 4.5);
        d += gerstner(p, normalize(vec2(-0.5, -0.8)), 21.0, 0.14, 3.2);
        d += gerstner(p, normalize(vec2(0.7, -0.6)), 12.0, 0.1, 2.6);
        d += gerstner(p, normalize(vec2(-0.2, -0.9)), 6.5, 0.07, 1.9);
        return d;
      }

      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec2 p = world.xz;
        // Waves calm down right at the beach
        float shore = smoothstep(0.0, 18.0, world.z - uShoreZ);
        vec3 d = waves(p) * mix(0.35, 1.0, shore);
        world.xyz += d;
        float e = 0.8;
        vec3 dx = waves(p + vec2(e, 0.0)) * mix(0.35, 1.0, shore);
        vec3 dz = waves(p + vec2(0.0, e)) * mix(0.35, 1.0, shore);
        vec3 px = vec3(e, 0.0, 0.0) + dx - d;
        vec3 pz = vec3(0.0, 0.0, e) + dz - d;
        vNormalW = normalize(cross(pz, px));
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uShoreZ;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform float uNight;
      uniform vec3 uAmbient;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      #include <fog_pars_fragment>

      float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float ripples(vec2 p) {
        return noise(p * 0.9 + vec2(uTime * 0.6, uTime * 0.3)) * 0.5
             + noise(p * 2.1 - vec2(uTime * 0.4, -uTime * 0.7)) * 0.3
             + noise(p * 4.7 + vec2(-uTime * 1.1, uTime * 0.5)) * 0.2;
      }

      void main() {
        // Micro-ripple normal perturbation
        float e = 0.12;
        float r0 = ripples(vWorld.xz);
        float rx = ripples(vWorld.xz + vec2(e, 0.0));
        float rz = ripples(vWorld.xz + vec2(0.0, e));
        vec3 n = normalize(vNormalW + vec3(r0 - rx, 0.0, r0 - rz) * 2.2);

        vec3 v = normalize(cameraPosition - vWorld);
        float dist = vWorld.z - uShoreZ;
        float depth = smoothstep(0.0, 60.0, dist);

        // Water body colour with depth absorption
        vec3 body = mix(uShallow, uDeep, depth);
        float diffuse = max(dot(n, normalize(uSunDir)), 0.0) * 0.3 + 0.7;
        vec3 col = body * diffuse * uAmbient;

        // Fresnel reflection of the sky
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 sky = mix(uSkyColor, vec3(0.03, 0.05, 0.09), uNight);
        col = mix(col, sky, clamp(fres, 0.0, 0.85));

        // Sun glitter (smooth GGX-ish lobe + sparkle)
        vec3 h = normalize(normalize(uSunDir) + v);
        float nh = max(dot(n, h), 0.0);
        float spec = pow(nh, 600.0) * 18.0 + pow(nh, 60.0) * 0.4;
        col += uSunColor * spec * (1.0 - uNight * 0.85);

        // Shore break foam
        float lap = sin(uTime * 0.7) * 1.2;
        float fn = noise(mat2(0.8, -0.6, 0.6, 0.8) * vWorld.xz * 0.35 + uTime * 0.1);
        float f1 = smoothstep(2.2, 0.0, abs(dist - 0.8 - lap)) * (0.55 + fn * 0.6);
        float f2 = smoothstep(0.8, 0.0, abs(dist - 4.5 - lap * 0.6 + fn * 2.0)) * 0.45;
        float crest = smoothstep(0.55, 0.85, vWorld.y + fn * 0.4) * 0.35 * depth;
        vec2 fp = mat2(0.8, -0.6, 0.6, 0.8) * vWorld.xz;
        float fm = noise(fp * 0.7 + uTime * 0.15) * 0.5 + noise(mat2(0.6, 0.8, -0.8, 0.6) * fp * 1.9 - uTime * 0.2) * 0.3 + noise(fp * 4.1) * 0.2;
        float foam = clamp(max(f1, f2) * smoothstep(0.32, 0.62, fm) + crest, 0.0, 1.0);
        col = mix(col, vec3(0.92, 0.95, 0.96) * mix(1.0, 0.18, uNight), foam);

        // Transparent-looking shallows near the sand
        col = mix(col, uShallow * 1.25 * uAmbient, (1.0 - smoothstep(0.0, 6.0, dist)) * 0.35);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = false;
  return { mesh, material };
}
