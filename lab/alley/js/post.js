/* Post-processing that aims at "body-cam footage" rather than clean CG:
   auto exposure (measured from the HDR frame) -> bloom -> filmic tonemap, slight barrel
   distortion + chromatic aberration of a cheap wide lens, vignette and animated grain. */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/* Measures log-average luminance of the HDR frame on a 16x16 grid and reads it back. */
class LuminancePass extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.N = 16;
    this.rt = new THREE.WebGLRenderTarget(this.N, this.N, { type: THREE.FloatType, depthBuffer: false });
    this.buf = new Float32Array(this.N * this.N * 4);
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, cell: { value: 1 / this.N } },
      vertexShader: VS,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float cell; varying vec2 vUv;
        void main() {
          float s = 0.0;
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
            vec2 o = (vec2(float(x), float(y)) - 1.5) * cell * 0.25;
            vec3 c = texture2D(tDiffuse, vUv + o).rgb;
            s += log(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
          }
          gl_FragColor = vec4(s / 16.0, 0.0, 0.0, 1.0);
        }`,
    }));
    this.avgLog = Math.log(0.05);
    this.frame = 0;
  }
  render(renderer, writeBuffer, readBuffer) {
    if (this.frame++ % 3 !== 0) return;
    this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
    renderer.readRenderTargetPixels(this.rt, 0, 0, this.N, this.N, this.buf);
    // centre-weighted average (metering like a camera)
    let s = 0, w = 0;
    for (let y = 0; y < this.N; y++) for (let x = 0; x < this.N; x++) {
      const dx = (x + 0.5) / this.N - 0.5, dy = (y + 0.5) / this.N - 0.5;
      const k = Math.exp(-(dx * dx + dy * dy) * 6);
      s += this.buf[(y * this.N + x) * 4] * k; w += k;
    }
    if (Number.isFinite(s / w)) this.avgLog = s / w;
  }
}

const ExposureShader = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: 1 } },
  vertexShader: VS,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float exposure; varying vec2 vUv;
    void main() { vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(c.rgb * exposure, c.a); }`,
};

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1 },
    distortion: { value: 0.085 }, ca: { value: 0.0018 }, vignette: { value: 0.42 }, grain: { value: 0.045 },
  },
  vertexShader: VS,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float time, aspect, distortion, ca, vignette, grain;
    varying vec2 vUv;
    // ACES fit (Stephen Hill)
    vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c) {
      const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      return clamp(outM * RRTAndODTFit(inM * c), 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    vec2 barrel(vec2 uv, float k) {
      vec2 c = uv - 0.5; c.x *= aspect;
      float r2 = dot(c, c);
      c *= (1.0 + k * r2) / (1.0 + k * 0.32 * (aspect * aspect + 1.0) * 0.5);
      c.x /= aspect;
      return c + 0.5;
    }
    void main() {
      vec2 uv = barrel(vUv, distortion);
      vec2 dir = uv - 0.5;
      vec3 col;
      col.r = texture2D(tDiffuse, 0.5 + dir * (1.0 + ca * 2.0)).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, 0.5 + dir * (1.0 - ca * 2.0)).b;
      col = aces(col);
      // grade: cool shadows, warm-neutral highlights, a touch less saturation like phone footage
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.92);
      col += vec3(-0.008, 0.002, 0.018) * (1.0 - smoothstep(0.0, 0.35, l));
      // vignette
      vec2 v = (vUv - 0.5) * vec2(aspect, 1.0);
      col *= mix(1.0, smoothstep(1.15, 0.25, length(v)), vignette);
      col = toSRGB(max(col, 0.0));
      // luminance-dependent film grain + dither
      float n = hash(vUv * 1024.0 + fract(time * 13.7) * 91.0) - 0.5;
      col += n * grain * (1.15 - l);
      col += (hash(vUv * 2048.0 + 3.1) - 0.5) / 255.0;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const lum = new LuminancePass();
  composer.addPass(lum);
  const exposure = new ShaderPass(ExposureShader);
  composer.addPass(exposure);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.5, 1.35);
  composer.addPass(bloom);
  const final = new ShaderPass(FinalShader);
  composer.addPass(final);

  let ev = 1, fixed = null;
  return {
    composer,
    get exposure() { return ev; },
    setFixedExposure(v) { fixed = v; },
    setSize(w, h) {
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
      final.uniforms.aspect.value = w / h;
    },
    render(dt, time) {
      // eye adaptation: target middle grey, adapt in log space (~1.5 s)
      const key = 0.072;
      const target = THREE.MathUtils.clamp(key / Math.exp(lum.avgLog), 0.15, 40);
      ev = fixed ?? Math.exp(THREE.MathUtils.lerp(Math.log(ev), Math.log(target), 1 - Math.exp(-dt * 1.6)));
      exposure.uniforms.exposure.value = ev;
      final.uniforms.time.value = time;
      composer.render(dt);
    },
  };
}
