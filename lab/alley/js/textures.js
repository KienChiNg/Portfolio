/* Procedural textures drawn on canvas at load time (no downloaded assets).
   Every material gets albedo + roughness (+ normal from a height field) so wet / dry
   surfaces can differ in micro-roughness, which is what sells the after-rain look. */
import * as THREE from "three";

/* ---------- noise ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rng = mulberry32(20261214);
export const rand = (a = 0, b = 1) => a + (b - a) * rng();

// Tileable value noise on a period grid.
function makeNoise(seed) {
  const r = mulberry32(seed);
  const P = 256, tab = new Float32Array(P * P);
  for (let i = 0; i < tab.length; i++) tab[i] = r();
  return (x, y, period) => {
    const p = Math.min(period, P);
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const m = (a) => ((a % p) + p) % p;
    const a = tab[m(yi) * P + m(xi)], b = tab[m(yi) * P + m(xi + 1)];
    const c = tab[m(yi + 1) * P + m(xi)], d = tab[m(yi + 1) * P + m(xi + 1)];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
const N1 = makeNoise(1), N2 = makeNoise(2), N3 = makeNoise(3);
// fbm over a texture of `size` px, base frequency `f` cells across (tileable).
function fbm(noise, x, y, size, f, oct = 5) {
  let s = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    const fr = f * (1 << o);
    s += amp * noise((x / size) * fr, (y / size) * fr, fr);
    norm += amp; amp *= 0.5;
  }
  return s / norm;
}

/* ---------- canvas helpers ---------- */
function canvas(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}
function toTex(c, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}
// Build albedo / roughness / normal textures from per-pixel callbacks.
function buildSet(w, h, fn, { normalStrength = 2, srgb = true } = {}) {
  const ca = canvas(w, h), cr = canvas(w, h), cn = canvas(w, h);
  const ia = ca.getContext("2d").createImageData(w, h);
  const ir = cr.getContext("2d").createImageData(w, h);
  const height = new Float32Array(w * h);
  const out = { r: 0, g: 0, b: 0, rough: 0.8, h: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      fn(x, y, out);
      const i = (y * w + x), j = i * 4;
      ia.data[j] = clamp255(out.r); ia.data[j + 1] = clamp255(out.g); ia.data[j + 2] = clamp255(out.b); ia.data[j + 3] = 255;
      const rv = clamp255(out.rough * 255);
      ir.data[j] = rv; ir.data[j + 1] = rv; ir.data[j + 2] = rv; ir.data[j + 3] = 255;
      height[i] = out.h;
    }
  }
  ca.getContext("2d").putImageData(ia, 0, 0);
  cr.getContext("2d").putImageData(ir, 0, 0);
  heightToNormal(height, w, h, cn, normalStrength);
  return {
    map: toTex(ca, { srgb }),
    roughnessMap: toTex(cr, { srgb: false }),
    normalMap: toTex(cn, { srgb: false }),
    canvas: ca,
  };
}
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function heightToNormal(hgt, w, h, c, strength) {
  const ctx = c.getContext("2d"), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = hgt[y * w + ((x - 1 + w) % w)], r = hgt[y * w + ((x + 1) % w)];
      const u = hgt[((y - 1 + h) % h) * w + x], d = hgt[((y + 1) % h) * w + x];
      let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const j = (y * w + x) * 4;
      img.data[j] = (nx / len * 0.5 + 0.5) * 255;
      img.data[j + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[j + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[j + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/* ---------- asphalt (tile = 4 m) ---------- */
export function asphalt() {
  const S = 1024;
  // crack network: random walks rasterised into a mask
  const crack = new Float32Array(S * S);
  const r = mulberry32(77);
  for (let k = 0; k < 12; k++) {
    let x = r() * S, y = r() * S, a = r() * Math.PI * 2;
    const len = 60 + r() * 300, wdt = 0.4 + r() * 1.0;
    for (let i = 0; i < len; i++) {
      a += (r() - 0.5) * 0.5; x += Math.cos(a); y += Math.sin(a);
      for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
        const d = Math.hypot(ox, oy);
        if (d > wdt + 1) continue;
        const px = ((Math.round(x) + ox) % S + S) % S, py = ((Math.round(y) + oy) % S + S) % S;
        crack[py * S + px] = Math.max(crack[py * S + px], 1 - Math.max(0, d - wdt));
      }
      if (r() < 0.004) { a += (r() < 0.5 ? 1 : -1) * 1.2; }
    }
  }
  // repair patches (darker, smoother rectangles)
  const patches = [];
  for (let k = 0; k < 4; k++) patches.push([r() * S, r() * S, 60 + r() * 160, 40 + r() * 120]);
  const inPatch = (x, y) => patches.some(([px, py, pw, ph]) => {
    const dx = ((x - px) % S + S) % S, dy = ((y - py) % S + S) % S;
    return dx < pw && dy < ph;
  });
  return buildSet(S, S, (x, y, o) => {
    const big = fbm(N1, x, y, S, 3, 4);
    const mid = fbm(N2, x, y, S, 24, 3);
    const grain = N3(x * 0.9, y * 0.9, 256 * 0.9 * 4) ; // fine aggregate
    const stone = grain > 0.78 ? (grain - 0.78) * 3.5 : 0;
    const c = crack[y * S + x];
    const patch = inPatch(x, y) ? 1 : 0;
    let v = 58 + big * 26 + mid * 18 + stone * 70 - patch * 14;
    v *= 1 - c * 0.45;
    o.r = v * 0.98; o.g = v; o.b = v * 1.04;
    // worn aggregate polishes to lower roughness; cracks hold water/grime
    o.rough = 0.72 + big * 0.18 - stone * 0.25 - patch * 0.12 + c * 0.1;
    o.h = mid * 0.6 + stone * 0.8 - c * 0.7 - patch * 0.1;
  }, { normalStrength: 3 });
}

/* ---------- mortar wall (one texture spans a whole facade height) ---------- */
export function mortar(tint = [196, 188, 172]) {
  const W = 512, H = 1024;
  const r = mulberry32(tint[0] * 7 + tint[2]);
  // rain streaks: rasterise each drip run once instead of testing every streak per pixel
  const streakMap = new Float32Array(W * H);
  for (let k = 0; k < 40; k++) {
    const sx = r() * W, sw = 1 + r() * 6, slen = 0.15 + r() * 0.55, st = r() * 0.25;
    for (let y = Math.floor(st * H); y < Math.min(H, (st + slen) * H); y++) {
      const v = y / H, wob = (N2(y * 0.02, sx, 64) - 0.5) * 6;
      for (let x = Math.floor(sx - sw - 4); x <= sx + sw + 4; x++) {
        const dx = Math.abs(x - sx + wob);
        if (dx >= sw) continue;
        const i = y * W + ((x % W) + W) % W;
        streakMap[i] = Math.max(streakMap[i], (1 - dx / sw) * (1 - (v - st) / slen));
      }
    }
  }
  return buildSet(W, H, (x, y, o) => {
    const v = y / H; // 0 top .. 1 bottom
    const n = fbm(N1, x, y, W, 6, 5);
    const fine = fbm(N3, x, y, W, 60, 2);
    const streak = streakMap[y * W + x];
    const splash = Math.max(0, (v - 0.86) / 0.14);       // splash-back grime at the base
    const moss = splash * Math.max(0, fbm(N2, x, y, W, 10, 3) - 0.45) * 2.2;
    let k = 0.86 + n * 0.22 + fine * 0.05 - streak * 0.28 - splash * 0.25;
    o.r = tint[0] * k - moss * 30; o.g = tint[1] * k - moss * 8; o.b = tint[2] * k - moss * 40;
    o.rough = 0.9 - streak * 0.08;
    o.h = fine * 0.8 + n * 0.4;
  }, { normalStrength: 1.5 });
}

/* ---------- wooden clapboard siding (dark, weathered) ---------- */
export function woodSiding(base = [62, 46, 34]) {
  const W = 512, H = 512, boards = 16;
  return buildSet(W, H, (x, y, o) => {
    const bh = H / boards, by = y % bh, bi = Math.floor(y / bh);
    const grain = fbm(N1, x * 0.15, y * 3 + bi * 37, W, 8, 4);
    const weather = fbm(N2, x, y, W, 4, 4);
    const edge = by < 2 ? 0.45 : by > bh - 3 ? 0.75 : 1;           // overlap shadow line
    const grey = Math.max(0, weather - 0.45) * 1.6;                // sun-bleached grey patches
    const k = (0.75 + grain * 0.45) * edge;
    o.r = (base[0] * (1 - grey) + 120 * grey) * k;
    o.g = (base[1] * (1 - grey) + 116 * grey) * k;
    o.b = (base[2] * (1 - grey) + 108 * grey) * k;
    o.rough = 0.82 + grain * 0.1;
    o.h = (by / bh) * 0.9 + grain * 0.2;
  }, { normalStrength: 2.5 });
}

/* ---------- vertical plank fence, weathered with moss ---------- */
export function woodFence() {
  const W = 512, H = 512, planks = 6;
  return buildSet(W, H, (x, y, o) => {
    const pw = W / planks, px = x % pw, pi = Math.floor(x / pw);
    const grain = fbm(N1, x * 3 + pi * 41, y * 0.12, W, 8, 4);
    const gap = px < 4 ? 0.15 : 1;
    const moss = Math.max(0, fbm(N2, x, y, W, 6, 4) - 0.5) * 2 * (0.3 + (y / H) * 0.9);
    const k = (0.7 + grain * 0.5) * gap;
    o.r = (128 - moss * 60) * k; o.g = (116 - moss * 10) * k; o.b = (98 - moss * 55) * k;
    o.rough = 0.88;
    o.h = gap * 0.5 + grain * 0.3;
  }, { normalStrength: 2.5 });
}

/* ---------- kawara roof tiles (tile = 1.2 m) ---------- */
export function roofTiles() {
  const S = 512, cols = 4, rows = 6;
  return buildSet(S, S, (x, y, o) => {
    const cw = S / cols, rh = S / rows;
    const cx = (x % cw) / cw, ry = (y % rh) / rh;
    const wave = Math.sin(cx * Math.PI);                 // rounded "sangawara" profile
    const overlap = ry > 0.88 ? (ry - 0.88) / 0.12 : 0;  // shadow under the tile above
    const n = fbm(N1, x, y, S, 8, 4);
    const lichen = Math.max(0, fbm(N3, x, y, S, 5, 3) - 0.58) * 2.5;
    const k = (0.55 + wave * 0.45) * (1 - overlap * 0.7) * (0.85 + n * 0.3);
    o.r = (82 + lichen * 50) * k; o.g = (88 + lichen * 40) * k; o.b = (98 - lichen * 20) * k;
    o.rough = 0.38 + n * 0.2 + lichen * 0.3;
    o.h = wave * 1.2 - overlap * 1.5;
  }, { normalStrength: 4 });
}

/* ---------- concrete block wall (tile = 1.6 x 1.6 m, 4 x 8 blocks) ---------- */
export function blockWall() {
  const S = 512;
  return buildSet(S, S, (x, y, o) => {
    const bw = S / 4, bh = S / 8;
    const row = Math.floor(y / bh);
    const xx = (x + (row % 2) * bw * 0.5) % bw, yy = y % bh;
    const joint = xx < 4 || yy < 4 ? 1 : 0;
    const n = fbm(N1, x, y, S, 10, 4), pores = N3(x * 0.8, y * 0.8, 256 * 0.8 * 2);
    const v = y / S;
    const moss = Math.max(0, fbm(N2, x, y, S, 6, 3) - 0.48) * 2.4 * (0.2 + v);
    const stain = Math.max(0, fbm(N2, x * 0.3, y, S, 8, 3) - 0.5) * (1 - v) * 1.2;
    const k = (0.78 + n * 0.28 - (pores > 0.8 ? 0.2 : 0)) * (joint ? 0.82 : 1) - stain * 0.3;
    o.r = (150 - moss * 70) * k; o.g = (150 - moss * 25) * k; o.b = (146 - moss * 80) * k;
    o.rough = 0.92;
    o.h = joint ? -1 : n * 0.3 - (pores > 0.8 ? 0.3 : 0);
  }, { normalStrength: 3 });
}

/* ---------- generic weathered concrete (poles, channels, gateposts) ---------- */
export function concrete(tone = 150) {
  const S = 512;
  return buildSet(S, S, (x, y, o) => {
    const n = fbm(N1, x, y, S, 6, 5), f = fbm(N3, x, y, S, 50, 2);
    const drip = Math.max(0, fbm(N2, x * 0.2, y * 1.5, S, 8, 3) - 0.5) * 1.5;
    const k = 0.8 + n * 0.3 + f * 0.08 - drip * 0.3;
    o.r = tone * k; o.g = tone * k; o.b = tone * 0.97 * k;
    o.rough = 0.85;
    o.h = f * 0.5;
  }, { normalStrength: 1.5 });
}

/* ---------- foliage cards (alpha) ---------- */
export function leafCard() {
  const S = 256, c = canvas(S), g = c.getContext("2d");
  const r = mulberry32(5);
  for (let i = 0; i < 140; i++) {
    const x = 16 + r() * (S - 32), y = 16 + r() * (S - 32), a = r() * Math.PI * 2, l = 10 + r() * 13;
    const shade = 40 + r() * 60;
    g.fillStyle = `rgb(${shade * 0.55},${shade + 30},${shade * 0.4})`;
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.ellipse(0, 0, l, l * 0.45, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(20,40,10,0.5)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke();
    g.restore();
  }
  const t = toTex(c, { repeat: false });
  return t;
}
export function pineCard() {
  const S = 256, c = canvas(S), g = c.getContext("2d");
  const r = mulberry32(9);
  g.lineCap = "round";
  for (let i = 0; i < 520; i++) {
    const cx = S / 2 + (r() - 0.5) * S * 0.55, cy = S / 2 + (r() - 0.5) * S * 0.4;
    const a = r() * Math.PI * 2, l = 18 + r() * 34;
    const s = 30 + r() * 50;
    g.strokeStyle = `rgb(${s * 0.5},${s + 20},${s * 0.55})`;
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.55); g.stroke();
  }
  return toTex(c, { repeat: false });
}

/* ---------- window interiors (emissive maps) ---------- */
export function windowInterior(kind) {
  const W = 128, H = 128, c = canvas(W, H), g = c.getContext("2d");
  const grad = g.createRadialGradient(W * 0.5, H * 0.25, 4, W * 0.5, H * 0.5, W * 0.9);
  if (kind === "warm") { grad.addColorStop(0, "#ffd9a0"); grad.addColorStop(1, "#a85a20"); }
  else if (kind === "cool") { grad.addColorStop(0, "#dfeaff"); grad.addColorStop(1, "#4a6a90"); }
  else { grad.addColorStop(0, "#3a3e48"); grad.addColorStop(1, "#14161c"); }
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  if (kind !== "dark") {
    // curtains / shoji grid / silhouettes of furniture
    const r = mulberry32(kind.length * 13 + Math.floor(rng() * 1000));
    if (r() < 0.5) {
      g.fillStyle = kind === "warm" ? "rgba(120,60,20,0.55)" : "rgba(40,60,90,0.5)";
      g.fillRect(0, 0, W * (0.2 + r() * 0.2), H); g.fillRect(W * (0.75 + r() * 0.1), 0, W, H);
    } else {
      g.strokeStyle = "rgba(90,50,20,0.55)"; g.lineWidth = 2;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo((W / 4) * i, 0); g.lineTo((W / 4) * i, H); g.stroke(); }
      for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (H / 6) * i); g.lineTo(W, (H / 6) * i); g.stroke(); }
    }
    g.fillStyle = "rgba(30,15,5,0.35)"; g.fillRect(W * 0.1, H * 0.7, W * 0.5, H * 0.3);
  }
  return toTex(c, { repeat: false });
}

/* ---------- small sign textures ---------- */
export function verticalPlate(text, sub) {
  // 電柱広告: vertical pole advert, text set top-to-bottom
  const w = 128, h = 420, c = canvas(w, h), g = c.getContext("2d");
  g.fillStyle = "#f3efe4"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#a31d1d"; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold 62px "Hiragino Mincho ProN","Yu Mincho","MS Mincho",serif`;
  [...text].forEach((ch, i) => g.fillText(ch, w / 2, 58 + i * 66));
  g.fillStyle = "#333"; g.font = `22px sans-serif`;
  g.fillText(sub, w / 2, h - 38);
  return toTex(c, { repeat: false });
}
export function textPlate(text, sub, { bg = "#f4efe2", fg = "#1b2a52", w = 256, h = 96 } = {}) {
  const c = canvas(w, h), g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold ${h * 0.42}px "Hiragino Mincho ProN","Yu Mincho","MS Mincho",serif`;
  g.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
  if (sub) { g.font = `${h * 0.22}px sans-serif`; g.fillText(sub, w / 2, h * 0.78); }
  g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8);
  return toTex(c, { repeat: false });
}
export function grille() {
  const S = 128, c = canvas(S), g = c.getContext("2d");
  g.fillStyle = "#c9c9c2"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#30302c";
  g.beginPath(); g.arc(S * 0.62, S * 0.5, S * 0.33, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#a8a8a0"; g.lineWidth = 2;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(S * 0.62, S * 0.5, S * 0.035 * (i + 1), 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = "rgba(80,70,50,0.25)"; g.fillRect(0, S * 0.8, S, S * 0.2);
  return toTex(c, { repeat: false });
}
export function grating() {
  const S = 128, c = canvas(S), g = c.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#fff";
  for (let i = 0; i < 8; i++) g.fillRect(i * 16, 0, 10, S);
  g.fillRect(0, 0, S, 8); g.fillRect(0, S - 8, S, 8);
  const t = toTex(c, { srgb: false });
  return t;
}
export function roadPaint() {
  // worn white edge-line: alpha map with chips and gaps
  const W = 64, H = 512, c = canvas(W, H), g = c.getContext("2d");
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = fbm(N1, x, y, H, 16, 4);
    const a = n > 0.42 ? Math.min(1, (n - 0.42) * 6) : 0;
    const j = (y * W + x) * 4;
    img.data[j] = img.data[j + 1] = img.data[j + 2] = 230; img.data[j + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  return toTex(c);
}
export function tomare() {
  // painted 止まれ (stop) road marking, worn
  const W = 512, H = 1024, c = canvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold 300px "Hiragino Kaku Gothic ProN","Yu Gothic","MS Gothic",sans-serif`;
  ["止", "ま", "れ"].forEach((ch, i) => g.fillText(ch, W / 2, H * (0.2 + i * 0.3)));
  const img = g.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = (y * W + x) * 4, n = fbm(N2, x, y, W, 12, 4);
    img.data[j + 3] *= n > 0.38 ? 1 : 0.2;
  }
  g.putImageData(img, 0, 0);
  return toTex(c, { repeat: false });
}
