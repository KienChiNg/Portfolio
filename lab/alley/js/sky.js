/* Dusk sky: HDR gradient dome (golden -> blue hour), 3D towering cumulus lit by the
   low sun, and a PMREM environment captured from that sky for image-based lighting. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rand } from "./textures.js";

export const SKY_LAYER = 2;
// Sun just above the horizon, a little left of the far end of the alley.
export const SUN_DIR = new THREE.Vector3(-0.42, 0.035, -1).normalize();

const SKY_GLSL = /* glsl */ `
  uniform vec3 sunDir;
  vec3 skyColor(vec3 d) {
    float h = d.y;
    float hp = max(h, 0.0);
    vec2 dh = normalize(d.xz + 1e-5), sh = normalize(sunDir.xz);
    float side = dot(dh, sh) * 0.5 + 0.5;            // 1 = towards the sun
    float sunDot = max(dot(d, sunDir), 0.0);

    vec3 zenith  = vec3(0.020, 0.040, 0.120);
    vec3 upper   = vec3(0.075, 0.070, 0.210);         // violet band
    vec3 anti    = vec3(0.230, 0.230, 0.400);         // horizon opposite the sun
    vec3 belt    = vec3(0.520, 0.260, 0.380);         // pink "belt of Venus"
    vec3 pink    = vec3(1.050, 0.420, 0.420);
    vec3 orange  = vec3(2.600, 0.950, 0.300);

    vec3 col = mix(zenith, upper, pow(1.0 - hp, 2.5));
    vec3 antiCol = mix(anti, belt, smoothstep(0.02, 0.12, hp) * (1.0 - smoothstep(0.12, 0.30, hp)));
    vec3 sunCol  = mix(pink, orange, pow(side, 4.0));
    vec3 horizon = mix(antiCol, sunCol, pow(side, 2.2));
    col = mix(col, horizon, pow(1.0 - hp, mix(7.0, 4.0, side)));

    col += vec3(1.6, 0.75, 0.30) * pow(sunDot, 7.0) * pow(1.0 - hp, 2.0);   // broad glow
    col += vec3(6.0, 3.2, 1.4) * pow(sunDot, 180.0);                         // sun disc halo
    if (h < 0.0) col = mix(col, vec3(0.06, 0.05, 0.08), smoothstep(0.0, -0.08, h)); // ground haze
    return col;
  }
`;

function makeDome() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        // Regular depth (dome radius < camera far) so it also survives the oblique
        // near plane of the planar-reflection camera; drawn first with depthWrite off.
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: SKY_GLSL + /* glsl */ `
      varying vec3 vDir;
      void main() { gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0); }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}

/* ---------- 3D cumulus / cumulonimbus ---------- */
const NOISE_GLSL = /* glsl */ `
  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }
  float gnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dot(hash3(i), f), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
  }
  float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * gnoise(p); p *= 2.03; a *= 0.5; } return s; }
`;

function makeCloudMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: SUN_DIR }, time: { value: 0 } },
    vertexShader: NOISE_GLSL + /* glsl */ `
      uniform float time;
      attribute float blobR;
      attribute vec3 cdir;
      varying vec3 vN, vW, vC; varying float vR, vCav;
      void main() {
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        // cauliflower bumps scaled to each blob: big lumps + smaller billows
        vec3 q = wp / blobR;
        float n1 = fbm3(q * 1.3 + vec3(0.0, time * 0.003, 0.0));
        float n2 = fbm3(q * 3.7 + 5.1);
        float d = (abs(n1) * 1.4 - 0.25) * 0.55 + n2 * 0.18;
        vec4 w = modelMatrix * vec4(position + normal * d * blobR, 1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vR = blobR; vC = cdir;
        vCav = d;   // negative = crevice, used as cheap self-occlusion
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: SKY_GLSL + NOISE_GLSL + /* glsl */ `
      varying vec3 vN, vW, vC; varying float vR, vCav;
      void main() {
        vec3 V = normalize(vW - cameraPosition);
        vec3 q = vW / vR;
        vec3 g = vec3(fbm3(q * 4.0), fbm3(q * 4.0 + 17.0), fbm3(q * 4.0 + 31.0));
        vec3 N = normalize(mix(vN, normalize(vC), 0.62) + g * 0.55);
        float ndl = dot(N, sunDir);
        float occ = mix(0.72, 1.0, smoothstep(-0.25, 0.3, vCav));
        // low sun: the upper towers catch light, bases sit in the earth's shadow
        float h = vW.y + g.x * 160.0;
        float lit = smoothstep(220.0, 800.0, h);
        float wrap = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
        vec3 litCol = mix(vec3(1.25, 0.42, 0.42), vec3(2.3, 1.05, 0.5), smoothstep(500.0, 1300.0, h));
        vec3 shade = mix(vec3(0.05, 0.05, 0.11), vec3(0.16, 0.10, 0.20), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 col = mix(shade, litCol, lit * wrap * occ);
        col *= occ;
        // silver lining towards the sun on thin edges
        float ndv = abs(dot(N, V));
        col += vec3(2.4, 1.1, 0.5) * pow(max(dot(V, sunDir), 0.0), 5.0) * pow(1.0 - ndv, 3.0) * lit;
        // aerial perspective near the horizon
        float hv = V.y;
        col = mix(skyColor(V), col, smoothstep(-0.005, 0.07, hv) * 0.8 + 0.2);
        float alpha = smoothstep(0.0, 0.18, abs(dot(normalize(vN), V))) * smoothstep(-0.02, 0.02, hv);
        gl_FragColor = vec4(col, alpha);
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

function cloudCluster(center, height, width, anvil) {
  const geos = [];
  const mid = new THREE.Vector3(center.x, center.y + height * 0.45, center.z);
  const add = (x, y, z, r) => {
    const g = new THREE.IcosahedronGeometry(r, 5);
    g.translate(x, y, z);
    const p = g.attributes.position, n = p.count;
    const cd = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // direction from the tower's axis, squashed so tall towers shade like columns
      const v = new THREE.Vector3((p.getX(i) - mid.x) / width, (p.getY(i) - mid.y) / (height * 0.9), (p.getZ(i) - mid.z) / (width * 0.6)).normalize();
      cd.set([v.x, v.y, v.z], i * 3);
    }
    g.setAttribute("cdir", new THREE.BufferAttribute(cd, 3));
    g.setAttribute("blobR", new THREE.BufferAttribute(new Float32Array(n).fill(r), 1));
    geos.push(g);
  };
  const towers = 1 + Math.floor(rand() * 3);
  for (let tw = 0; tw < towers; tw++) {
    const ox = (rand() - 0.5) * width * 0.7, oz = (rand() - 0.5) * width * 0.25;
    const th = height * (tw === 0 ? 1 : rand(0.5, 0.8));
    const steps = Math.max(3, Math.round(th / 120));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const w = width * (0.62 - t * 0.3) * rand(0.85, 1.15);
      const n = 3 + Math.round(rand() * 2);
      for (let k = 0; k < n; k++) {
        const a = rand() * Math.PI * 2, d = rand() * w * 0.45;
        add(center.x + ox + Math.cos(a) * d, center.y + t * th, center.z + oz + Math.sin(a) * d * 0.5, w * rand(0.42, 0.6));
      }
    }
  }
  for (let k = 0; k < 6; k++) add(center.x + (rand() - 0.5) * width * 1.2, center.y, center.z + (rand() - 0.5) * width * 0.35, width * rand(0.3, 0.42));
  if (anvil) {
    for (let k = 0; k < 10; k++) {
      const a = rand() * Math.PI * 2, d = width * rand(0.2, 0.95);
      add(center.x + Math.cos(a) * d, center.y + height * rand(0.9, 1.0), center.z + Math.sin(a) * d * 0.4, width * rand(0.22, 0.32));
    }
  }
  return mergeGeometries(geos);
}

export function createSky(scene) {
  const group = new THREE.Group();
  group.name = "sky";
  const dome = makeDome();
  group.add(dome);

  const mat = makeCloudMaterial();
  // [azimuth (deg, 0 = down the alley / -z, + = right), distance, base, height, width, anvil]
  // [azimuth (deg, 0 = down the alley / -z, + = right), distance, base, height, width, anvil]
  const layout = [
    [-52, 2600, 150, 1500, 620, true],   // near the sun: backlit, rimmed
    [-22, 2900, 200, 1000, 480, false],
    [16, 2500, 180, 1250, 560, true],
    [55, 2300, 150, 850, 440, false],
    [100, 2400, 170, 1450, 680, true],   // opposite side: fully lit pink / gold
    [150, 2600, 190, 1100, 560, false],
    [-115, 2550, 170, 1300, 600, true],
    [-80, 2800, 220, 700, 400, false],
  ];
  for (const [az, dist, base, h, w, anvil] of layout) {
    const a = THREE.MathUtils.degToRad(az);
    const c = new THREE.Vector3(Math.sin(a) * dist, base, -Math.cos(a) * dist);
    const m = new THREE.Mesh(cloudCluster(c, h, w, anvil), mat);
    m.frustumCulled = false;
    m.renderOrder = -5;
    group.add(m);
  }
  // The sky only lives on its own layer: it is baked once into a cubemap that becomes
  // both the visible background and the IBL environment (sharp, cheap, and identical in
  // the main view and the planar reflection).
  group.traverse((o) => o.layers.set(SKY_LAYER));
  scene.add(group);
  return { group };
}

/* Capture the sky into cubemaps: a sharp one for scene.background and a small one that
   is prefiltered (PMREM) for image-based lighting. Feeding PMREM the mipmapped 1k cube
   produced NaNs on some GPUs (they then bloom across the whole frame), so IBL gets its own. */
function captureCube(renderer, scene, size, mips) {
  const rt = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType,
    generateMipmaps: mips,
    minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
  });
  const cubeCam = new THREE.CubeCamera(1, 9000, rt);
  cubeCam.layers.set(SKY_LAYER);
  cubeCam.children.forEach((c) => c.layers.set(SKY_LAYER));
  cubeCam.position.set(0, 20, 0);
  scene.add(cubeCam);
  cubeCam.update(renderer, scene);
  scene.remove(cubeCam);
  return rt;
}

export function bakeSky(renderer, scene, size = 1024) {
  const bg = captureCube(renderer, scene, size, true);
  const small = captureCube(renderer, scene, 256, false);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromCubemap(small.texture).texture;
  pmrem.dispose();
  small.dispose();
  return { background: bg.texture, environment: env };
}
