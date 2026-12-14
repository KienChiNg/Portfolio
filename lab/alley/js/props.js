/* Props: concrete utility poles with a web of power lines and service drops, retro street
   lamps, garden trees (pines + broadleaf) leaning over the lane, shrubs and potted plants,
   a vending machine, a curve mirror and a car with its headlights on at the far end. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as TX from "./textures.js";
import { rand, rng } from "./textures.js";
import { RH, CH, WALL, LEN, frameAt, lotMatrix, Batcher, box, T, TR } from "./alley.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- foliage: instanced alpha cards ---------- */
class Foliage {
  constructor() { this.sets = { leaf: [], pine: [] }; }
  // scatter `n` cards in an ellipsoid (rx, ry, rz) around `c` (world), biased to the shell
  cluster(kind, c, rx, ry, rz, n, size, tint) {
    const list = this.sets[kind];
    for (let i = 0; i < n; i++) {
      const u = rng(), v = rng(), w = Math.pow(rng(), 0.35);
      const th = u * Math.PI * 2, ph = Math.acos(2 * v - 1);
      const p = V(Math.sin(ph) * Math.cos(th) * rx * w, Math.cos(ph) * ry * w, Math.sin(ph) * Math.sin(th) * rz * w).add(c);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.9, 0.9), rand(0, Math.PI * 2), rand(-0.9, 0.9)));
      const s = size * rand(0.75, 1.25);
      const k = rand(0.75, 1.15);
      list.push({ m: new THREE.Matrix4().compose(p, q, V(s, s, s)), c: new THREE.Color(tint[0] * k, tint[1] * k, tint[2] * k) });
    }
  }
  build(scene) {
    const mats = {
      leaf: new THREE.MeshStandardMaterial({ map: TX.leafCard(), alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.42, envMapIntensity: 0.8 }),
      pine: new THREE.MeshStandardMaterial({ map: TX.pineCard(), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.5, envMapIntensity: 0.7 }),
    };
    const geo = new THREE.PlaneGeometry(1, 1);
    for (const kind of Object.keys(this.sets)) {
      const list = this.sets[kind];
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geo, mats[kind], list.length);
      list.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, it.c); });
      im.castShadow = true;
      im.receiveShadow = true;
      scene.add(im);
    }
  }
}

function tube(points, r0, r1, seg = 16) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, seg, 1, 7, false);
  // taper: scale each ring towards the curve point
  const pos = g.attributes.position, ring = 8;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, r = THREE.MathUtils.lerp(r0, r1, t), c = curve.getPointAt(t);
    for (let k = 0; k < ring; k++) {
      const j = i * ring + k;
      if (j >= pos.count) continue;
      const p = V(pos.getX(j), pos.getY(j), pos.getZ(j)).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(j, p.x, p.y, p.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function broadleafTree(batch, fol, bark, base, lean, h) {
  const top = base.clone().add(V(lean.x * h * 0.35, h * 0.62, lean.z * h * 0.35));
  const mid = base.clone().lerp(top, 0.5).add(V(rand(-0.3, 0.3), 0, rand(-0.3, 0.3)));
  batch.add(tube([base, mid, top], 0.22, 0.12), bark, new THREE.Matrix4());
  const crown = top.clone().add(V(lean.x * 1.2, h * 0.12, lean.z * 1.2));
  const tint = [0.75 + rand(-0.1, 0.1), 0.95, 0.7];
  for (let i = 0; i < 6; i++) {
    const a = rand(0, Math.PI * 2), d = rand(0.8, 2.4);
    const end = crown.clone().add(V(Math.cos(a) * d + lean.x * 0.8, rand(-0.6, 1.4), Math.sin(a) * d + lean.z * 0.8));
    batch.add(tube([top, top.clone().lerp(end, 0.5).add(V(0, 0.4, 0)), end], 0.08, 0.03, 8), bark, new THREE.Matrix4());
    fol.cluster("leaf", end, rand(1.2, 1.8), rand(0.9, 1.3), rand(1.2, 1.8), 90, 0.75, tint);
  }
  fol.cluster("leaf", crown, 2.4, 1.6, 2.4, 160, 0.8, tint);
}

function pineTree(batch, fol, bark, base, lean, h) {
  // garden pine: twisting trunk with flat, cloud-pruned pads on horizontal branches
  const pts = [base.clone()];
  for (let i = 1; i <= 4; i++) {
    const t = i / 4;
    pts.push(base.clone().add(V(lean.x * h * 0.45 * t + Math.sin(t * 5) * 0.35, h * 0.85 * t, lean.z * h * 0.45 * t + Math.cos(t * 4) * 0.3)));
  }
  batch.add(tube(pts, 0.2, 0.09, 20), bark, new THREE.Matrix4());
  const curve = new THREE.CatmullRomCurve3(pts);
  const tint = [0.7, 0.9, 0.72];
  const pads = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < pads; i++) {
    const t = 0.35 + (i / pads) * 0.65;
    const from = curve.getPointAt(t);
    const a = rand(0, Math.PI * 2), d = rand(0.9, 2.0) * (1.2 - t * 0.5);
    const to = from.clone().add(V(Math.cos(a) * d + lean.x * 0.6, rand(-0.1, 0.3), Math.sin(a) * d + lean.z * 0.6));
    batch.add(tube([from, from.clone().lerp(to, 0.5).add(V(0, -0.1, 0)), to], 0.06, 0.025, 6), bark, new THREE.Matrix4());
    fol.cluster("pine", to.clone().add(V(0, 0.2, 0)), rand(0.9, 1.4), 0.38, rand(0.9, 1.4), 70, 0.75, tint);
  }
  fol.cluster("pine", curve.getPointAt(1).add(V(0, 0.3, 0)), 1.0, 0.5, 1.0, 60, 0.7, tint);
}

/* ---------- wires ---------- */
function catenary(a, b, sag, r, out, seg = 20) {
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 4, false));
}

function tigerStripe() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#c9a51c"; g.fillRect(0, 0, 64, 256);
  g.fillStyle = "#151515";
  for (let i = -4; i < 12; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(64, i * 32 + 32); g.lineTo(64, i * 32 + 48); g.lineTo(0, i * 32 + 16); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function vendingFront() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#e9eef3"; g.fillRect(0, 0, 256, 512);
  g.fillStyle = "#1d5fae"; g.fillRect(0, 0, 256, 70);
  g.fillStyle = "#fff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.fillText("つめた〜い", 128, 48);
  const cols = ["#d62d2d", "#f2b630", "#2b8a3e", "#1f4fa0", "#f5f5f5", "#7a3e1d", "#e86a1a", "#3aa0d8"];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
    const x = 18 + i * 38, y = 92 + row * 92;
    g.fillStyle = cols[(row * 3 + i) % cols.length]; g.fillRect(x, y, 30, 62);
    g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(x + 4, y + 4, 6, 54);
    g.fillStyle = row === 1 ? "#d22" : "#25a"; g.fillRect(x, y + 70, 30, 10);
  }
  g.fillStyle = "#2a2d33"; g.fillRect(20, 380, 216, 110);
  g.fillStyle = "#11141a"; g.fillRect(40, 440, 176, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowSprite(color, size) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.15, "rgba(255,255,255,0.45)"); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.set(size, size, 1);
  return s;
}

export function buildProps(scene, mats, alley) {
  const group = new THREE.Group();
  group.name = "props";
  const batch = new Batcher(), fol = new Foliage();
  const obstacles = [];   // {x, z, r} for the walker
  const lights = [];      // dynamic lights (for flicker etc.)
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const poleMat = mats.concrete, bark = std({ color: 0x4a3c30, roughness: 0.9 });
  const insul = std({ color: 0xe8e6dc, roughness: 0.25 });
  const wireMat = std({ color: 0x0b0b0c, roughness: 0.5, metalness: 0.2 });
  const tiger = std({ map: tigerStripe(), roughness: 0.6 });
  const shade = std({ color: 0x23352c, roughness: 0.45, metalness: 0.6 });
  const bulb = std({ color: 0x000000, emissive: 0xffc27a, emissiveIntensity: 16 });
  const transformer = std({ color: 0x8e9496, roughness: 0.4, metalness: 0.5 });
  const adPlate = std({ map: TX.verticalPlate("佐藤歯科", "この先50m"), roughness: 0.5 });
  const blueSign = std({ map: TX.textPlate("本町三丁目", "12", { bg: "#1f3f8c", fg: "#ffffff", w: 256, h: 96 }), roughness: 0.4 });

  /* poles, crossarms, lamps */
  const poles = [];
  const poleS = [5, 27, 50, 73, 95, 116];
  poleS.forEach((s, i) => {
    const side = i % 2 ? -1 : 1;
    const { p, t, r } = frameAt(s);
    const base = p.clone().addScaledVector(r, side * (RH - 0.16));
    // local +x points to the lane centre; basis kept right-handed (no mirroring)
    const M = new THREE.Matrix4().makeBasis(r.clone().multiplyScalar(-side), V(0, 1, 0), t.clone().multiplyScalar(side)).setPosition(base);
    const faceBack = TR(0, 0, 0, 0, side > 0 ? Math.PI : 0, 0); // turn plates towards someone walking up the lane
    const at = (m) => M.clone().multiply(m);
    const H = 11;
    batch.add(new THREE.CylinderGeometry(0.15, 0.2, H, 14), poleMat, at(T(0, H / 2, 0)));
    batch.add(new THREE.CylinderGeometry(0.205, 0.205, 1.8, 14, 1, true), tiger, at(T(0, 0.9, 0)));
    // crossarm across the lane + insulators
    batch.add(box(1.8, 0.1, 0.1), mats.darkMetal, at(T(0.1, H - 0.6, 0)));
    const ins = [-0.7, 0.1, 0.9].map((x) => V(x, H - 0.42, 0));
    ins.forEach((v) => batch.add(new THREE.CylinderGeometry(0.05, 0.07, 0.16, 8), insul, at(T(v.x, v.y, v.z))));
    batch.add(box(1.2, 0.08, 0.08), mats.darkMetal, at(T(-0.2, H - 1.6, 0)));
    // step bolts
    for (let y = 2.2; y < H - 1; y += 0.45) batch.add(new THREE.CylinderGeometry(0.015, 0.015, 0.36, 5), mats.darkMetal, at(TR(0, y, 0, 0, (y * 7) % 2 < 1 ? 0 : Math.PI / 2, Math.PI / 2)));
    if (i % 2 === 0) { // pole-mounted transformer
      batch.add(new THREE.CylinderGeometry(0.28, 0.28, 0.95, 14), transformer, at(T(0, H - 3.2, -0.42)));
      batch.add(box(0.12, 1.2, 0.12), mats.darkMetal, at(T(0, H - 3.2, -0.2)));
    }
    // ad plate + blue address sign facing the lane
    batch.add(new THREE.PlaneGeometry(0.33, 1.1), adPlate, at(faceBack.clone().multiply(T(0, 2.4, 0.21))));
    if (i === 2) batch.add(new THREE.PlaneGeometry(0.5, 0.19), blueSign, at(faceBack.clone().multiply(T(0, 3.4, 0.205))));
    // retro lamp on an arm reaching over the lane
    const lampH = 5.4;
    batch.add(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6), mats.darkMetal, at(TR(0.65, lampH + 0.25, 0, 0, 0, Math.PI / 2 - 0.25)));
    const head = V(1.3, lampH + 0.05, 0).applyMatrix4(M);
    const headM = new THREE.Matrix4().makeTranslation(head.x, head.y, head.z);
    batch.add(new THREE.ConeGeometry(0.32, 0.2, 16, 1, true), shade, headM.clone().multiply(T(0, 0.12, 0)));
    batch.add(new THREE.SphereGeometry(0.1, 12, 8), bulb, headM.clone().multiply(T(0, -0.02, 0)));
    const light = new THREE.PointLight(0xffb46b, 28, 0, 2);
    light.position.copy(head).add(V(0, -0.15, 0));
    if (i === 1 || i === 3) { light.castShadow = true; light.shadow.mapSize.set(512, 512); light.shadow.bias = -0.002; light.shadow.radius = 4; }
    group.add(light);
    lights.push({ light, base: light.intensity, flicker: i === 4 });
    const glow = glowSprite(0xffc890, 0.9);
    glow.position.copy(head);
    group.add(glow);
    poles.push({ s, side, base, top: ins.map((v) => v.clone().applyMatrix4(M)), tel: [V(-0.2, H - 1.55, 0).applyMatrix4(M), V(0.4, H - 1.55, 0).applyMatrix4(M)], low: V(0, 6.2, 0.18).applyMatrix4(M) });
    obstacles.push({ x: base.x, z: base.z, r: 0.45 });
  });

  /* power lines: pole to pole (crossing the lane diagonally), telecom cables, service drops */
  const wires = [];
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1];
    for (let k = 0; k < 3; k++) catenary(a.top[k], b.top[(k + (a.side !== b.side ? 2 - 2 * k : 0)) % 3], 0.45 + k * 0.05, 0.011, wires);
    for (let k = 0; k < 2; k++) catenary(a.tel[k], b.tel[k], 0.7 + k * 0.15, k ? 0.03 : 0.022, wires);
    catenary(a.low, b.low, 0.9, 0.018, wires);
  }
  // service drops to nearby houses' eaves
  for (const lot of alley.lots) {
    if (!lot.floors) continue;
    const pole = poles.reduce((best, p) => (Math.abs(p.s - lot.s) < Math.abs(best.s - lot.s) ? p : best), poles[0]);
    if (Math.abs(pole.s - lot.s) > 16) continue;
    const eave = V(lot.gx + (rng() - 0.5) * 2, lot.floors * 2.85 + 0.1, -lot.setback + 0.05).applyMatrix4(lot.M);
    catenary(pole.tel[rng() < 0.5 ? 0 : 1].clone().add(V(0, -0.2, 0)), eave, 0.35, 0.008, wires);
    if (rng() < 0.6) catenary(pole.top[1], eave.clone().add(V(0.3, 0.3, 0)), 0.3, 0.007, wires);
  }
  // a couple of cables that cross the lane overhead with no pole in view (to houses opposite)
  for (let k = 0; k < 6; k++) {
    const s = rand(8, LEN - 10);
    const a = V(0.3, rand(6.2, 7.4), -rand(1.5, 2.5)).applyMatrix4(lotMatrix(s, -1));
    const b = V(-0.4, rand(6.0, 7.2), -rand(1.5, 2.5)).applyMatrix4(lotMatrix(s + rand(-4, 4), 1));
    catenary(a, b, 0.4, 0.008, wires);
  }
  const wireMesh = new THREE.Mesh(mergeGeometries(wires), wireMat);
  wireMesh.castShadow = true;
  group.add(wireMesh);

  /* garden trees, shrubs, hedges, potted plants */
  for (const lot of alley.lots) {
    const M = lot.M;
    const lean = V(0, 0, 1).transformDirection(M).setY(0).normalize(); // towards the lane
    if (lot.floors && rng() < 0.42) {
      const x = (lot.gx > 0 ? -1 : 1) * rand(1.2, lot.len / 2 - 1);
      const base = V(x, 0, -rand(0.6, 1.0)).applyMatrix4(M);
      const leanV = lean.clone().multiplyScalar(rand(0.5, 0.9));
      if (rng() < 0.45) pineTree(batch, fol, bark, base, leanV, rand(4.5, 6.5));
      else broadleafTree(batch, fol, bark, base, leanV, rand(6, 9));
    }
    if (lot.floors) {
      // shrubs peeking over the wall
      for (let k = 0; k < 2; k++) if (rng() < 0.7) {
        const c = V(rand(-lot.len / 2 + 1, lot.len / 2 - 1), rand(1.0, 1.5), -rand(0.5, 1.0)).applyMatrix4(M);
        fol.cluster("leaf", c, rand(0.6, 1.0), rand(0.5, 0.8), rand(0.5, 0.8), 45, 0.5, [0.7, 0.9, 0.62]);
      }
      if (lot.type === "low") { // clipped hedge on a low wall
        for (let x = -lot.len / 2 + 0.5; x < lot.len / 2 - 0.4; x += 0.8) {
          if (Math.abs(x - lot.gx) < 0.9) continue;
          fol.cluster("leaf", V(x, 1.05, -0.05).applyMatrix4(M), 0.5, 0.5, 0.3, 26, 0.42, [0.62, 0.85, 0.55]);
        }
      }
      // potted plants on the lane side of the gate
      const nPots = Math.floor(rng() * 4);
      for (let k = 0; k < nPots; k++) {
        const x = lot.gx + (k % 2 ? 1 : -1) * (0.95 + Math.floor(k / 2) * 0.38), r = rand(0.13, 0.2);
        const pm = M.clone().multiply(T(x, r * 0.9, 0.32));
        batch.add(new THREE.CylinderGeometry(r, r * 0.75, r * 1.8, 12), rng() < 0.6 ? mats.pot : mats.potBlue, pm);
        fol.cluster("leaf", V(x, r * 1.8 + 0.25, 0.32).applyMatrix4(M), r * 2, 0.3, r * 2, 14, 0.32, [0.75, 0.95, 0.6]);
      }
    } else {
      // the gravel parking space: a glowing vending machine facing the lane
      const vm = M.clone().multiply(TR(0.8, 0, -0.55, 0, 0, 0));
      const body = std({ color: 0xdfe3e8, roughness: 0.4, metalness: 0.2 });
      const front = std({ color: 0x000000, emissive: 0xffffff, emissiveMap: vendingFront(), emissiveIntensity: 3.2, roughness: 0.1 });
      batch.add(box(1.0, 1.83, 0.75), body, vm.clone().multiply(T(0, 0.915, -0.38)));
      batch.add(new THREE.PlaneGeometry(0.92, 1.75), front, vm.clone().multiply(T(0, 0.93, 0.005)));
      const vl = new THREE.PointLight(0xdfe9ff, 6, 0, 2);
      vl.position.copy(V(0.8, 1.2, 0.2).applyMatrix4(M));
      group.add(vl);
      lights.push({ light: vl, base: vl.intensity });
      for (let k = 0; k < 2; k++) batch.add(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 8), mats.alu, M.clone().multiply(T(-1.2 + k * 0.6, 0.35, -0.3)));
    }
  }

  /* curve mirror (カーブミラー) where the lane bends */
  {
    const s = 66, side = 1;
    const { p, r } = frameAt(s);
    const base = p.clone().addScaledVector(r, side * (RH + CH + 0.02));
    const orange = std({ color: 0xe0661c, roughness: 0.45 });
    const mirror = std({ color: 0xffffff, roughness: 0.03, metalness: 1.0 });
    const look = frameAt(s - 8).p;
    const yaw = Math.atan2(look.x - base.x, look.z - base.z);
    const M = new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), V(1, 1, 1));
    batch.add(new THREE.CylinderGeometry(0.04, 0.04, 2.9, 8), orange, M.clone().multiply(T(0, 1.45, 0)));
    batch.add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 28), orange, M.clone().multiply(TR(0, 3.0, 0.05, Math.PI / 2, 0, 0)));
    const cap = new THREE.SphereGeometry(1.2, 24, 12, 0, Math.PI * 2, 0, 0.36);
    batch.add(cap, mirror, M.clone().multiply(TR(0, 3.0, -1.06, Math.PI / 2, 0, 0)));
    obstacles.push({ x: base.x, z: base.z, r: 0.3 });
  }

  /* the car at the far end, headlights on, facing us (driving on the left) */
  let car;
  {
    const s = LEN - 6;
    const { p, t, r } = frameAt(s);
    const pos = p.clone().addScaledVector(r, 0.55);
    const yaw = Math.atan2(-t.x, -t.z);
    car = new THREE.Group();
    car.position.copy(pos);
    car.rotation.y = yaw;
    const paint = std({ color: 0x8b9298, roughness: 0.18, metalness: 0.6, envMapIntensity: 1.4 });
    const dark = std({ color: 0x08090b, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.5 });
    const tyre = std({ color: 0x111111, roughness: 0.8 });
    const hl = std({ color: 0x000000, emissive: 0xfff3dd, emissiveIntensity: 22 });
    const add = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; car.add(o); };
    add(new RoundedBoxGeometry(1.7, 0.72, 4.3, 4, 0.18), paint, 0, 0.62, 0);
    add(new RoundedBoxGeometry(1.52, 0.6, 2.3, 4, 0.2), paint, 0, 1.2, -0.25);
    add(new RoundedBoxGeometry(1.54, 0.46, 2.1, 2, 0.12), dark, 0, 1.22, -0.25);
    add(box(1.4, 0.16, 0.05), dark, 0, 0.6, 2.15);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.CylinderGeometry(0.31, 0.31, 0.22, 18), tyre, sx * 0.76, 0.31, sz * 1.35, 0, 0, Math.PI / 2);
    const plate = std({ map: TX.textPlate("品川 500", "さ 12-34", { bg: "#f4f4ee", fg: "#1a5a2a", w: 256, h: 128 }), roughness: 0.4 });
    add(new THREE.PlaneGeometry(0.34, 0.17), plate, 0, 0.45, 2.16);
    for (const sx of [-1, 1]) {
      add(new RoundedBoxGeometry(0.34, 0.14, 0.06, 2, 0.03), hl, sx * 0.6, 0.78, 2.13);
      const spot = new THREE.SpotLight(0xfff1d6, 380, 0, 0.42, 0.55, 2);
      spot.position.set(sx * 0.6, 0.8, 2.2);
      spot.target.position.set(sx * 0.9, 0.1, 18);
      if (sx > 0) { spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0015; }
      car.add(spot, spot.target);
      const g = glowSprite(0xfff4e0, 0.5);
      g.position.set(sx * 0.6, 0.8, 2.25);
      car.add(g);
    }
    group.add(car);
    obstacles.push({ x: pos.x, z: pos.z, r: 2.6 });
  }

  batch.build(group);
  fol.build(group);
  scene.add(group);
  return { group, obstacles, lights, car };
}
