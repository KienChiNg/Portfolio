/* The alley itself: a gently curving lane, wet asphalt with puddles, U-shaped drainage
   channels, block walls / wooden fences with gates, and densely packed two-storey houses.
   Static geometry is merged per material (Batcher) to keep draw calls low. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as TX from "./textures.js";
import { rand, rng } from "./textures.js";
import { NO_REFLECT_LAYER } from "./reflect.js";

export const RH = 2.05;              // road half width (4.1 m lane)
export const CH = 0.3;               // drainage channel width
export const WALL = RH + CH + 0.1;   // front wall line (lateral offset of its centre)

export const path = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 10),
  new THREE.Vector3(0.4, 0, -14),
  new THREE.Vector3(-1.2, 0, -38),
  new THREE.Vector3(0.8, 0, -62),
  new THREE.Vector3(5.0, 0, -85),
  new THREE.Vector3(11.5, 0, -106),
], false, "centripetal");
export const LEN = path.getLength();

const UP = new THREE.Vector3(0, 1, 0);
export function frameAt(s) {
  const u = THREE.MathUtils.clamp(s / LEN, 0, 1);
  const p = path.getPointAt(u);
  const t = path.getTangentAt(u).setY(0).normalize();
  if (s < 0) p.addScaledVector(t, s);
  if (s > LEN) p.addScaledVector(t, s - LEN);
  const r = new THREE.Vector3(-t.z, 0, t.x);
  return { p, t, r };
}
// Arc position of the point on the path closest to `pos` (local search around a guess).
export function nearestS(pos, guess = 0) {
  let best = guess, bestD = Infinity;
  for (let k = 0; k < 2; k++) {
    const span = k === 0 ? 6 : 0.4, step = k === 0 ? 0.25 : 0.02;
    const from = best - span, to = best + span;
    for (let s = from; s <= to; s += step) {
      const { p } = frameAt(s);
      const d = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
      if (d < bestD) { bestD = d; best = s; }
    }
  }
  return best;
}
// Local frame for a lot: +z points at the road, y up, origin on the front wall line.
export function lotMatrix(s, side, offset = WALL) {
  const { p, t, r } = frameAt(s);
  const X = t.clone().multiplyScalar(-side), Z = r.clone().multiplyScalar(-side);
  const o = p.clone().addScaledVector(r, side * offset);
  return new THREE.Matrix4().makeBasis(X, UP, Z).setPosition(o);
}

/* ---------- geometry helpers ---------- */
export class Batcher {
  constructor() { this.buckets = new Map(); }
  add(geo, mat, m) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.clearGroups();
    g.applyMatrix4(m);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
  }
  build(parent, { cast = true, receive = true } = {}) {
    for (const [mat, list] of this.buckets) {
      const geo = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast && !mat.userData.noShadow;
      mesh.receiveShadow = receive;
      parent.add(mesh);
    }
    this.buckets.clear();
  }
}
// Box with world-scale UVs (tile = metres per texture repeat). fitV: v spans 0..1 on vertical faces.
export function box(w, h, d, { tile = 1, fitV = false } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i, vertical = f !== 2 && f !== 3;
    uv.setXY(k, (uv.getX(k) * dims[f][0]) / tile, fitV && vertical ? uv.getY(k) : (uv.getY(k) * dims[f][1]) / tile);
  }
  return g;
}
const M4 = () => new THREE.Matrix4();
export const T = (x, y, z) => M4().makeTranslation(x, y, z);
export const TR = (x, y, z, rx = 0, ry = 0, rz = 0) =>
  M4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

/* ---------- materials ---------- */
export function makeMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const asphalt = TX.asphalt();
  const mortars = [[202, 194, 178], [214, 210, 198], [188, 178, 160], [176, 180, 176]].map((c) => TX.mortar(c));
  const wood = [TX.woodSiding([58, 42, 30]), TX.woodSiding([40, 34, 30])];
  const fence = TX.woodFence(), tiles = TX.roofTiles(), block = TX.blockWall(), conc = TX.concrete(150), concD = TX.concrete(120);
  const fromSet = (set, extra = {}) => std({ map: set.map, roughnessMap: set.roughnessMap, normalMap: set.normalMap, roughness: 1, ...extra });

  const m = {
    road: fromSet(asphalt, { normalScale: new THREE.Vector2(0.7, 0.7) }),
    mortar: mortars.map((s) => fromSet(s, { normalScale: new THREE.Vector2(0.5, 0.5) })),
    wood: wood.map((s) => fromSet(s)),
    fence: fromSet(fence),
    tile: fromSet(tiles, { normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.75, envMapIntensity: 1.3 }),
    block: fromSet(block),
    concrete: fromSet(conc),
    concreteDark: fromSet(concD),
    ground: fromSet(concD, { color: 0x8a8580 }),
    trim: std({ color: 0x2a2420, roughness: 0.7 }),
    fascia: std({ color: 0x1d1a18, roughness: 0.6 }),
    alu: std({ color: 0xa9aca8, roughness: 0.35, metalness: 0.8 }),
    aluDark: std({ color: 0x3a3c3e, roughness: 0.45, metalness: 0.7 }),
    darkMetal: std({ color: 0x23272a, roughness: 0.5, metalness: 0.6 }),
    gutter: std({ color: 0x8b8a84, roughness: 0.45 }),
    pvc: std({ color: 0xd8d2c2, roughness: 0.55 }),
    glass: std({ color: 0x090b10, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.4 }),
    door: std({ color: 0x3b2d22, roughness: 0.55 }),
    acBody: std({ color: 0xd9d8d0, roughness: 0.5 }),
    acFront: std({ map: TX.grille(), roughness: 0.6 }),
    water: std({ color: 0x050607, roughness: 0.04, metalness: 0.0, envMapIntensity: 1.2 }),
    grating: std({ color: 0x2c2b29, roughness: 0.55, metalness: 0.7, alphaMap: TX.grating(), alphaTest: 0.5, side: THREE.DoubleSide }),
    paint: std({ color: 0xd8d8d0, roughness: 0.55, map: TX.roadPaint(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    pot: std({ color: 0x8a4a2e, roughness: 0.8 }),
    potBlue: std({ color: 0x2c4a6a, roughness: 0.4 }),
    mailbox: std({ color: 0x7a2420, roughness: 0.5, metalness: 0.3 }),
    lampWarm: std({ color: 0x000000, emissive: 0xffc47a, emissiveIntensity: 14 }),
  };
  m.paint.userData.noShadow = true;
  // lit windows: a few interior variants, warm dominant, the odd cool fluorescent room
  const lit = (kind, k) => std({ color: 0x111111, roughness: 0.08, emissive: 0xffffff, emissiveMap: TX.windowInterior(kind), emissiveIntensity: k });
  m.winWarm = [lit("warm", 3.2), lit("warm", 2.4), lit("warm", 4.0)];
  m.winCool = [lit("cool", 2.2)];
  m.doorLit = std({ color: 0x151210, roughness: 0.2, emissive: 0xffd8a8, emissiveMap: TX.windowInterior("warm"), emissiveIntensity: 1.8 });
  return m;
}

/* ---------- road with wet / puddle shader + planar reflection ---------- */
const PUDDLE_GLSL = /* glsl */ `
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm2(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + vec2(3.1, 1.7); a *= 0.5; } return s; }
`;

function roadGeometry(s0, s1, segS, latA, latB, segL, yFn) {
  const pos = [], uv = [], ls = [], idx = [];
  for (let i = 0; i <= segS; i++) {
    const s = s0 + ((s1 - s0) * i) / segS;
    const { p, r } = frameAt(s);
    for (let j = 0; j <= segL; j++) {
      const lat = latA + ((latB - latA) * j) / segL;
      pos.push(p.x + r.x * lat, yFn(lat), p.z + r.z * lat);
      uv.push(lat / 5, s / 5);
      ls.push(lat, s);
    }
  }
  for (let i = 0; i < segS; i++) for (let j = 0; j < segL; j++) {
    const a = i * (segL + 1) + j, b = a + segL + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("latS", new THREE.Float32BufferAttribute(ls, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildRoad(group, mats, reflection) {
  const geo = roadGeometry(-12, LEN + 25, 700, -RH, RH, 10, (lat) => 0.03 * (1 - (lat / RH) ** 2));
  const mat = mats.road;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.reflMap = { value: reflection.target.texture };
    sh.uniforms.reflMatrix = { value: reflection.textureMatrix };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 latS;\nuniform mat4 reflMatrix;\nvarying vec4 vRefl;\nvarying vec2 vLatS;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRefl = reflMatrix * (modelMatrix * vec4(transformed, 1.0));\nvLatS = latS;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D reflMap;\nvarying vec4 vRefl;\nvarying vec2 vLatS;\n" + PUDDLE_GLSL)
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
        float al = abs(vLatS.x);
        vec2 pp = vec2(vLatS.x, vLatS.y);
        // water collects at the gutters and in the two wheel ruts; the crown dries first
        float bias = 0.12 * smoothstep(1.25, 2.0, al) + 0.07 * exp(-pow((al - 0.95) / 0.22, 2.0)) - 0.06 * smoothstep(0.6, 0.0, al);
        float n = fbm2(pp * vec2(0.55, 0.32)) + 0.22 * fbm2(pp * 2.3 + 11.0);
        float pud = smoothstep(0.665, 0.69, n + bias);
        float damp = smoothstep(0.60, 0.67, n + bias);
        float wet = clamp(smoothstep(0.30, 0.58, fbm2(pp * 0.13 + 7.3) + bias * 2.2) + damp, 0.0, 1.0);
        diffuseColor.rgb *= mix(1.0, 0.5, wet);
        diffuseColor.rgb *= mix(1.0, 0.25, pud);`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.38, wet);
        roughnessFactor = mix(roughnessFactor, 0.025, pud);`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, pud * 0.97));`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        vec2 ruv = vRefl.xy / vRefl.w;
        vec2 distort = (normal.xy - nonPerturbedNormal.xy);
        float NdV = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
        vec3 rSharp = texture2D(reflMap, ruv + distort * 0.015).rgb;
        // wet film: reflections smeared vertically like real wet asphalt (anisotropic streaks)
        vec3 rBlur = vec3(0.0);
        float spread = mix(0.012, 0.004, wet);
        for (int i = -5; i <= 5; i++) rBlur += texture2D(reflMap, ruv + distort * 0.12 + vec2(0.0, float(i) * spread)).rgb;
        rBlur /= 11.0;
        outgoingLight = mix(outgoingLight, rSharp, clamp(F * 1.1, 0.0, 1.0) * pud);
        outgoingLight += rBlur * F * wet * (1.0 - pud) * 0.7;
        #include <opaque_fragment>`);
  };
  const road = new THREE.Mesh(geo, mat);
  road.receiveShadow = true;
  road.layers.set(NO_REFLECT_LAYER);
  group.add(road);

  // worn white edge lines
  for (const side of [-1, 1]) {
    const g = roadGeometry(-12, LEN + 25, 500, side * (RH - 0.28), side * (RH - 0.17), 1, () => 0.012);
    const line = new THREE.Mesh(g, mats.paint);
    line.renderOrder = 1;
    line.receiveShadow = true;
    line.layers.set(NO_REFLECT_LAYER);
    group.add(line);
  }
}

/* ---------- U-shaped drainage channels with lids and gratings ---------- */
function sweep(profile, s0, s1, seg, side) {
  const pos = [], uv = [], idx = [];
  const n = profile.length;
  let lens = [0];
  for (let k = 1; k < n; k++) lens.push(lens[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  for (let i = 0; i <= seg; i++) {
    const s = s0 + ((s1 - s0) * i) / seg;
    const { p, r } = frameAt(s);
    for (let k = 0; k < n; k++) {
      const lat = side * profile[k][0];
      pos.push(p.x + r.x * lat, profile[k][1], p.z + r.z * lat);
      uv.push(lens[k], s / 1.5);
    }
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < n - 1; k++) {
    const a = i * n + k, b = a + n;
    // profile runs left->right in its own (lat, y) plane; mirrored on the left side
    if (side > 0) idx.push(a, a + 1, b, a + 1, b + 1, b);
    else idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildChannels(group, batch, mats) {
  const a = RH, b = RH + CH;
  const profile = [[a, 0.0], [a + 0.05, 0.0], [a + 0.05, -0.24], [b - 0.05, -0.24], [b - 0.05, 0.0], [b, 0.0], [b, 0.02]];
  for (const side of [-1, 1]) {
    const g = sweep(profile, -12, LEN + 25, 500, side);
    const ch = new THREE.Mesh(g, mats.concreteDark);
    ch.receiveShadow = true;
    group.add(ch);
    // trickle of water in the bottom
    const w = sweep([[a + 0.05, -0.2], [b - 0.05, -0.2]], -12, LEN + 25, 300, side);
    const water = new THREE.Mesh(w, mats.water);
    group.add(water);
    // concrete lids (most of the run) and the odd steel grating
    for (let s = -10; s < LEN + 22; s += 0.62) {
      const roll = rng();
      if (roll < 0.12) continue; // open section
      const M = lotMatrix(s, side, RH + CH / 2);
      if (roll < 0.2) {
        batch.add(box(0.6, 0.03, CH - 0.02), mats.grating, M.clone().multiply(T(0, -0.015, 0)));
      } else {
        const tilt = (rng() - 0.5) * 0.02;
        batch.add(box(0.6, 0.065, CH, { tile: 1 }), mats.concrete, M.clone().multiply(TR(0, -0.03 + rng() * 0.006, 0, tilt, 0, tilt)));
      }
    }
  }
}

/* ---------- ground outside the lane ---------- */
function buildGround(group, mats) {
  for (const side of [-1, 1]) {
    const g = roadGeometry(-12, LEN + 25, 300, side * (RH + CH), side * 40, 8, () => 0.02);
    g.deleteAttribute("latS");
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
    if (side < 0) { const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; } g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, mats.ground);
    m.receiveShadow = true;
    group.add(m);
  }
  const far = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x1a1918, roughness: 1 }));
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.05;
  group.add(far);
}

/* ---------- houses ---------- */
const NAMES = ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺", "山本", "中村", "小林", "加藤", "吉田", "山田", "松本", "井上", "木村", "清水"];
const plateCache = new Map();
function plateMat(i) {
  if (!plateCache.has(i)) {
    const text = NAMES[i % NAMES.length], sub = `${2 + (i % 3)}-${10 + i}-${1 + (i * 7) % 9}`;
    plateCache.set(i, new THREE.MeshStandardMaterial({ map: TX.textPlate(text, sub), roughness: 0.4 }));
  }
  return plateCache.get(i);
}

function gableRoof(add, M, w, d, H, opt) {
  const { pitch = 0.5, ov = 0.55, thick = 0.12 } = opt;
  const half = d / 2 + ov, rise = (d / 2) * pitch, ang = Math.atan(pitch);
  const slope = half / Math.cos(ang), ridgeY = H + rise;
  for (const dir of [1, -1]) {
    const cz = (dir * half) / 2, cy = ridgeY - (half / 2) * pitch + thick / 2;
    add(box(w + ov * 2, thick, slope, { tile: 1.2 }), "tile", M.clone().multiply(TR(0, cy, cz, dir * ang, 0, 0)));
    // fascia board along the eave
    add(box(w + ov * 2, 0.2, 0.04), "fascia", M.clone().multiply(T(0, ridgeY - half * pitch - 0.02, dir * (half + 0.01))));
  }
  add(box(w + ov * 2 + 0.05, 0.2, 0.3, { tile: 1.2 }), "tile", M.clone().multiply(TR(0, ridgeY + 0.1, 0, 0, 0, 0)));
  // gable infill triangles
  const shape = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]);
  const tri = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  const uv = tri.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 6);
  // extrusion (0.12 m) runs along +x after the 90° turn, so the right one starts 0.12 m inside
  for (const sx of [-1, 1]) add(tri, "gable", M.clone().multiply(TR(sx > 0 ? w / 2 - 0.12 : -w / 2, H, 0, 0, Math.PI / 2, 0)));
  return { eaveY: ridgeY - half * pitch, half };
}

function windowUnit(add, M, x, y, w, h, kind, { grill = false, z = 0 } = {}) {
  const f = 0.05, D = 0.09;
  add(box(w + f * 2, f, D), "alu", M.clone().multiply(T(x, y + h + f / 2, z + D / 2)));
  add(box(w + f * 2, f, D), "alu", M.clone().multiply(T(x, y - f / 2, z + D / 2)));
  add(box(f, h, D), "alu", M.clone().multiply(T(x - w / 2 - f / 2, y + h / 2, z + D / 2)));
  add(box(f, h, D), "alu", M.clone().multiply(T(x + w / 2 + f / 2, y + h / 2, z + D / 2)));
  add(box(0.035, h, 0.05), "alu", M.clone().multiply(T(x, y + h / 2, z + 0.04)));
  add(box(w, h, 0.02), kind, M.clone().multiply(T(x, y + h / 2, z + 0.015)));
  add(box(w + 0.16, 0.035, 0.12), "alu", M.clone().multiply(T(x, y - f - 0.02, z + 0.07)));
  if (grill) {
    // 面格子: aluminium security lattice in front of ground-floor windows
    const n = Math.max(4, Math.round(w / 0.11));
    for (let i = 0; i <= n; i++) add(box(0.022, h + 0.14, 0.022), "alu", M.clone().multiply(T(x - w / 2 + (w * i) / n, y + h / 2, z + 0.16)));
    for (const yy of [y - 0.05, y + h + 0.05]) add(box(w + 0.06, 0.03, 0.04), "alu", M.clone().multiply(T(x, yy, z + 0.16)));
  }
}

function litKind(p = 0.5) {
  const r = rng();
  if (r < p * 0.85) return "winWarm";
  if (r < p) return "winCool";
  return "glass";
}

export function buildHouse(add, M, o) {
  const { w, d, floors, cx, zf, lower, upper, detail = true, lightSpots } = o;
  const fh = 2.85, H = floors * fh, zc = zf - d / 2;
  const at = (m) => M.clone().multiply(m);
  add(box(w + 0.06, 0.4, d + 0.06, { tile: 2 }), "concrete", at(T(cx, 0.12, zc)));
  add(box(w, fh, d, { tile: 3, fitV: true }), lower, at(T(cx, 0.32 + fh / 2 - 0.01, zc)));
  if (floors === 2) {
    add(box(w + 0.05, 0.14, d + 0.05), "trim", at(T(cx, fh + 0.32, zc)));
    add(box(w, fh - 0.1, d, { tile: 3, fitV: true }), upper, at(T(cx, fh * 1.5 + 0.32, zc)));
  }
  const top = H + 0.32;
  const ridgeAlong = rng() < 0.75;
  const RM = ridgeAlong ? at(T(cx, 0, zc)) : at(TR(cx, 0, zc, 0, Math.PI / 2, 0));
  const roof = gableRoof((g, m, mm) => add(g, m === "gable" ? upper : m, mm), RM, ridgeAlong ? w : d, ridgeAlong ? d : w, top, { pitch: 0.42 + rng() * 0.16 });
  if (!detail) {
    for (let i = 0; i < floors * 2; i++) if (rng() < 0.5) {
      const kind = litKind(0.55);
      const fy = 0.32 + (i % floors) * fh + 0.9;
      const xx = cx + (rng() - 0.5) * (w - 1.6);
      add(box(1.3, 1.1, 0.03), kind, at(T(xx, fy + 0.55, zf + 0.02)));
    }
    return;
  }

  // gutter + downpipe on the front eave
  if (ridgeAlong) {
    const gz = zc + roof.half + 0.05;
    const gut = new THREE.CylinderGeometry(0.065, 0.065, w + 1.1, 10, 1, true, 0, Math.PI);
    add(gut, "gutter", at(TR(cx, roof.eaveY - 0.08, gz, 0, 0, Math.PI / 2)));
    const px = cx + (w / 2 - 0.15) * (rng() < 0.5 ? 1 : -1);
    add(new THREE.CylinderGeometry(0.04, 0.04, roof.eaveY, 8), "gutter", at(T(px, roof.eaveY / 2, zf + 0.12)));
  }

  // ground floor: sliding entrance door, window(s), small pent roof (hisashi)
  const doorX = cx + (rng() < 0.5 ? -1 : 1) * (w / 2 - 1.3);
  add(box(1.75, 2.15, 0.1), "alu", at(T(doorX, 0.32 + 1.075, zf + 0.04)));
  add(box(0.78, 2.0, 0.04), rng() < 0.55 ? "doorLit" : "door", at(T(doorX - 0.4, 0.32 + 1.03, zf + 0.09)));
  add(box(0.78, 2.0, 0.04), "door", at(T(doorX + 0.4, 0.32 + 1.03, zf + 0.06)));
  add(box(2.1, 0.16, 0.6), "concrete", at(T(doorX, 0.24, zf + 0.3)));
  add(box(0.16, 0.22, 0.1), "lampWarm", at(T(doorX + 1.05, 2.75, zf + 0.06)));
  lightSpots.push(new THREE.Vector3(doorX + 1.05, 2.6, zf + 0.6).applyMatrix4(M));
  add(box(w + 0.3, 0.06, 0.95, { tile: 1.2 }), "tile", at(TR(cx, 0.32 + fh - 0.05, zf + 0.45, 0.33, 0, 0)));
  const winX = doorX > cx ? cx - w / 4 : cx + w / 4;
  windowUnit(add, M, winX, 1.25, Math.min(1.7, w / 2 - 0.4), 1.05, litKind(0.5), { grill: rng() < 0.6, z: zf });

  if (floors === 2) {
    const y2 = fh + 0.32;
    if (rng() < 0.45) {
      // balcony with railing, full-height sash and a laundry pole
      const bw = Math.min(w - 0.6, 4.2), bx = cx + (rng() - 0.5) * (w - bw - 0.4);
      add(box(bw, 0.12, 0.95), "concreteDark", at(T(bx, y2 + 0.06, zf + 0.47)));
      add(box(bw, 0.05, 0.05), "alu", at(T(bx, y2 + 1.1, zf + 0.92)));
      for (let i = 0, n = Math.round(bw / 0.12); i <= n; i++) add(box(0.025, 1.0, 0.025), "alu", at(T(bx - bw / 2 + (bw * i) / n, y2 + 0.6, zf + 0.92)));
      windowUnit(add, M, bx, y2 + 0.15, Math.min(2.6, bw - 0.4), 1.85, litKind(0.6), { z: zf });
      add(new THREE.CylinderGeometry(0.018, 0.018, bw, 6), "alu", at(TR(bx, y2 + 1.95, zf + 0.7, 0, 0, Math.PI / 2)));
    } else {
      const n = w > 6.5 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const xx = cx - w / 2 + (w * (i + 0.5)) / n;
        windowUnit(add, M, xx, y2 + 0.85, Math.min(1.6, w / n - 0.6), 1.1, litKind(0.5), { z: zf });
      }
    }
    // a side window, visible when looking down the lane at an angle
    for (const sx of [-1, 1]) if (rng() < 0.5) {
      const MM = M.clone().multiply(TR(cx + (sx * w) / 2, 0, zc + d * 0.2, 0, (sx * Math.PI) / 2, 0));
      windowUnit(add, MM, 0, y2 + 0.9, 0.9, 0.9, litKind(0.4), { z: 0 });
    }
  }

  // outdoor AC unit: on the ground by the house, or bracketed on the upper wall
  if (rng() < 0.85) {
    const onWall = floors === 2 && rng() < 0.4;
    const ax = cx + (rng() < 0.5 ? -1 : 1) * (w / 2 - 0.7);
    const ay = onWall ? fh + 0.6 : 0.33, az = zf + 0.2;
    add(box(0.8, 0.56, 0.29), "acBody", at(T(ax, ay + 0.28, az)));
    add(new THREE.PlaneGeometry(0.76, 0.52), "acFront", at(T(ax, ay + 0.28, az + 0.146)));
    if (onWall) add(box(0.9, 0.04, 0.35), "alu", at(T(ax, ay - 0.02, az)));
    add(box(0.075, onWall ? 0.5 : fh - 0.6, 0.075), "pvc", at(T(ax + 0.5, onWall ? ay + 0.5 : 1.5, zf + 0.04)));
  }
}

/* ---------- lots: front wall / fence + gate + house ---------- */
function frontage(add, M, len, gx, type) {
  const gateW = 1.1;
  const segs = [[-len / 2, gx - gateW / 2 - 0.16], [gx + gateW / 2 + 0.16, len / 2]];
  for (const [a, b] of segs) {
    const L = b - a, mx = (a + b) / 2;
    if (L <= 0.05) continue;
    if (type === "block") {
      add(box(L, 1.2, 0.15, { tile: 1.6 }), "block", M.clone().multiply(T(mx, 0.6, 0)));
      add(box(L, 0.05, 0.19, { tile: 1 }), "concrete", M.clone().multiply(T(mx, 1.225, 0)));
    } else if (type === "fence") {
      add(box(L, 0.4, 0.15, { tile: 1.6 }), "block", M.clone().multiply(T(mx, 0.2, 0)));
      add(box(L, 1.35, 0.04, { tile: 1.6 }), "fence", M.clone().multiply(T(mx, 1.07, 0)));
      for (let x = a; x <= b; x += 1.8) add(box(0.09, 1.5, 0.09), "fence", M.clone().multiply(T(x, 1.0, -0.05)));
    } else {
      add(box(L, 0.5, 0.15, { tile: 1.6 }), "block", M.clone().multiply(T(mx, 0.25, 0)));
    }
  }
  for (const sx of [-1, 1]) {
    const px = gx + sx * (gateW / 2 + 0.16);
    add(box(0.32, 1.5, 0.32, { tile: 1 }), "concrete", M.clone().multiply(T(px, 0.75, 0)));
    add(box(0.38, 0.06, 0.38), "concreteDark", M.clone().multiply(T(px, 1.53, 0)));
  }
}

export function buildAlley(scene, mats, reflection) {
  const group = new THREE.Group();
  group.name = "alley";
  const batch = new Batcher();
  const named = (key) => {
    if (typeof key !== "string") return key;
    const v = mats[key];
    return Array.isArray(v) ? pick(v) : v;
  };
  const add = (g, key, m) => batch.add(g, named(key), m);

  buildRoad(group, mats, reflection);
  buildChannels(group, batch, mats);
  buildGround(group, mats);

  const lots = [], lightSpots = [], plates = [];
  let plateId = 0;
  for (const side of [-1, 1]) {
    let s = side < 0 ? -6 : -3;
    while (s < LEN + 14) {
      const len = 7 + rng() * 4;
      const sc = s + len / 2;
      const M = lotMatrix(sc, side);
      const empty = Math.abs(sc - 50) < 4 && side < 0; // one small gravel parking space breaks the rhythm
      const type = empty ? "low" : pick(["block", "block", "fence", "block", "fence", "low"]);
      const gx = (rng() - 0.5) * (len - 3);
      if (!empty) {
        frontage(add, M, len, gx, type);
        const setback = 1.3 + rng() * 1.4;
        const floors = rng() < 0.85 ? 2 : 1;
        const lowerKey = rng() < 0.6 ? mats.mortar[Math.floor(rng() * mats.mortar.length)] : mats.wood[Math.floor(rng() * 2)];
        const upperKey = rng() < 0.55 ? lowerKey : (rng() < 0.5 ? mats.wood[Math.floor(rng() * 2)] : mats.mortar[Math.floor(rng() * mats.mortar.length)]);
        buildHouse(add, M, { w: len - 1.0 - rng() * 0.8, d: 7 + rng() * 2.5, floors, cx: (rng() - 0.5) * 0.6, zf: -setback, lower: lowerKey, upper: upperKey, lightSpots });
        // address plate on the gatepost (road side)
        const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.09), plateMat(plateId++));
        pm.applyMatrix4(M.clone().multiply(T(gx - 0.71, 1.2, 0.165)));
        plates.push(pm);
        if (rng() < 0.6) add(box(0.32, 0.36, 0.14), "mailbox", M.clone().multiply(T(gx + 0.71, 1.05, 0.23)));
        lots.push({ s: sc, side, len, M, gx, setback, floors, type });
      } else {
        lots.push({ s: sc, side, len, M, gx: 0, setback: 0, floors: 0, type: "parking" });
      }
      // second and third rows: rooftops that build the skyline behind the lane
      for (const [off, prob] of [[13, 0.9], [24, 0.7]]) if (rng() < prob) {
        const M2 = lotMatrix(sc + (rng() - 0.5) * 3, side, WALL + off);
        buildHouse(add, M2, { w: len - 1.2, d: 8, floors: rng() < 0.8 ? 2 : 1, cx: 0, zf: 0, lower: pick(mats.mortar), upper: pick([...mats.mortar, ...mats.wood]), detail: false, lightSpots: [] });
      }
      s += len;
    }
  }
  batch.build(group);
  plates.forEach((p) => group.add(p));
  scene.add(group);
  return { group, lots, lightSpots };
}
