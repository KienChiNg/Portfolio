/* =========================================================
   Nguyen Chi Kien — portfolio
   Vortex hero (SVG text rings + orbiting "project planets"),
   project cards, contact card, small UI helpers.
   ========================================================= */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVG_NS = "http://www.w3.org/2000/svg";

/* ---------- data ----------
   Projects and the CV link come from Supabase (edited live at /admin).
   If Supabase is not configured or unreachable, fall back to data/*.json.
   Fields left empty get sensible defaults in normalizeProject(). */
let PROJECTS = [];
const DEFAULT_COLORS = ["#2d2be8", "#1f1db8", "#8f8dff"];
const slug = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function normalizeProject(p, i) {
  const colors = Array.isArray(p.colors) && p.colors.length ? p.colors : DEFAULT_COLORS;
  return {
    ...p,
    id: p.id || slug(p.name) || `project-${i}`,
    icon: p.icon || "🎮",
    colors: [0, 1, 2].map((k) => colors[k] || colors[0]),
    angle: p.angle != null && p.angle !== "" && Number.isFinite(+p.angle) ? +p.angle : (i * 67) % 360,
    chips: Array.isArray(p.chips) ? p.chips : [],
  };
}

async function loadFromSupabase() {
  const cfg = window.SITE_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return null;
  // apikey alone is enough for public reads and works with both legacy anon and new publishable keys.
  const headers = { apikey: cfg.SUPABASE_ANON_KEY };
  const rest = (path) => fetch(`${cfg.SUPABASE_URL}/rest/v1/${path}`, { headers, cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  try {
    const [rows, settings] = await Promise.all([
      rest("projects?select=*&order=sort.asc,name.asc"),
      rest("settings?select=key,value"),
    ]);
    const site = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    return { projects: rows.map((r) => ({ ...r, desc: r.description })), site };
  } catch (err) {
    console.warn("Supabase unavailable, using local data:", err);
    return null;
  }
}

async function loadLocal() {
  const get = (url) => fetch(url, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const [proj, site] = await Promise.all([get("data/projects.json"), get("data/site.json")]);
  return { projects: proj.projects || [], site };
}

async function loadData() {
  const { projects, site } = (await loadFromSupabase()) || (await loadLocal());
  PROJECTS = projects.map(normalizeProject);
  if (site.cv) {
    document.querySelectorAll("[data-cv]").forEach((a) => {
      // Cross-origin files ignore the download attribute; Supabase Storage forces it via ?download.
      const forceDl = a.hasAttribute("download") && /\/storage\/v1\/object\/public\//.test(site.cv);
      a.href = forceDl ? `${site.cv}?download=` : site.cv;
    });
  }
}

/* Text rings of the vortex, inner → outer. r / size are "design units" (scaled by k). */
const RINGS = [
  { r: 92,  size: 15,  text: "unity · 3d · webgl · ", dim: true, speed: 14 },
  { r: 128, size: 22,  text: "play · puzzle · ", speed: -10 },
  { r: 186, size: 38,  text: "game dev · portfolio · ", speed: 7 },
  { r: 272, size: 58,  text: "unity developer · ", speed: -5 },
  { r: 392, size: 88,  text: "puzzle games · ", speed: 3.6 },
  { r: 560, size: 128, text: "c# · vr · ", speed: -2.6 },
  { r: 790, size: 180, text: "kien · chi · ", speed: 1.8 },
];

/* Little cream icons floating between the rings (like cursors / play buttons). */
const ICONS = [
  { r: 232, angle: 300, speed: 7,  size: 30, d: "M0 0 L0 26 L7 19 L12 30 L17 28 L12 17 L22 17 Z" },               // cursor
  { r: 330, angle: 200, speed: -5, size: 34, d: "M15 0a15 15 0 1 0 .01 0Z M11 8 L22 15 L11 22 Z", evenodd: true }, // play
  { r: 470, angle: 100, speed: 3,  size: 46, d: "M8 6h20a8 8 0 0 1 8 8v6a8 8 0 0 1-14 5h-8a8 8 0 0 1-14-5v-6a8 8 0 0 1 8-8Z M9 11v3H6v3h3v3h3v-3h3v-3h-3v-3Z M26 12a2 2 0 1 0 .01 0Z M30 17a2 2 0 1 0 .01 0Z", evenodd: true }, // gamepad
];

/* Planet face: the game's real icon when we have one, otherwise the emoji badge. */
const planetFace = (p) => p.img
  ? `<img class="planet__img" src="${p.img}" alt="" loading="lazy" decoding="async">`
  : `<span class="planet__badge">${p.icon}</span>`;

/* ---------- hero vortex ---------- */
const svg = document.getElementById("vortex");
const orbits = document.getElementById("orbits");
const hero = document.querySelector(".hero");

let W = 0, H = 0, k = 1;
let ringEls = [];   // { g, cfg }
let bodies = [];    // planets + icons: { el, R, angle, speed, size }
let mouse = { x: 0, y: 0, tx: 0, ty: 0 };
let heroVisible = true;

function circlePath(r) {
  return `M 0 ${-r} A ${r} ${r} 0 1 1 0 ${r} A ${r} ${r} 0 1 1 0 ${-r}`;
}

function buildRings() {
  W = hero.clientWidth; H = hero.clientHeight;
  k = Math.min(1.35, Math.max(0.6, Math.min(W, H) / 760));
  svg.setAttribute("viewBox", `${-W / 2} ${-H / 2} ${W} ${H}`);
  svg.innerHTML = "";

  const root = document.createElementNS(SVG_NS, "g");
  root.id = "vortex-root";
  svg.appendChild(root);

  ringEls = RINGS.map((cfg, i) => {
    const r = cfg.r * k;
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "ring" + (cfg.dim ? " ring--dim" : ""));

    const path = document.createElementNS(SVG_NS, "path");
    path.id = `ring-${i}`;
    path.setAttribute("d", circlePath(r));
    path.setAttribute("fill", "none");

    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("font-size", (cfg.size * k).toFixed(1));
    text.setAttribute("letter-spacing", (cfg.size * k * 0.04).toFixed(1));
    const tp = document.createElementNS(SVG_NS, "textPath");
    tp.setAttribute("href", `#ring-${i}`);
    tp.textContent = cfg.text;
    text.appendChild(tp);

    g.append(path, text);
    root.appendChild(g);

    // Repeat the phrase so it wraps the whole circle, then stretch spacing to close the loop.
    const circ = 2 * Math.PI * r;
    const unit = text.getComputedTextLength() || 1;
    const reps = Math.max(1, Math.round(circ / unit));
    tp.textContent = cfg.text.repeat(reps);
    tp.setAttribute("textLength", (circ - 2).toFixed(1));
    tp.setAttribute("lengthAdjust", "spacing");

    return { g, cfg, angle: i * 37 };
  });
}

function buildBodies() {
  orbits.innerHTML = "";
  bodies = [];

  // Planets = projects, spread over the tunnel.
  const radii = [150, 165, 238, 250, 335, 360, 470, 520, 640, 700, 860];
  PROJECTS.forEach((p, i) => {
    const R = radii[i % radii.length];
    const size = 16 + R * 0.2;
    const el = document.createElement("button");
    el.className = "planet";
    el.style.setProperty("--c1", p.colors[0]);
    el.style.setProperty("--c2", p.colors[1]);
    el.style.setProperty("--c3", p.colors[2]);
    el.style.setProperty("--angle", `${(i * 47) % 180}deg`);
    el.setAttribute("aria-label", p.name);
    el.innerHTML = `${planetFace(p)}<span class="planet__label">${p.name}</span>`;
    el.addEventListener("click", () => focusCard(p.id));
    orbits.appendChild(el);
    bodies.push({ el, R, angle: p.angle, speed: 900 / (R + 120) * (i % 2 ? 1 : 0.8), size });
  });

  ICONS.forEach((ic) => {
    const el = document.createElementNS(SVG_NS, "path");
    el.setAttribute("d", ic.d);
    el.setAttribute("class", "icon");
    if (ic.evenodd) el.setAttribute("fill-rule", "evenodd");
    const g = document.createElementNS(SVG_NS, "g");
    g.appendChild(el);
    document.getElementById("vortex-root").appendChild(g);
    bodies.push({ svgEl: g, R: ic.R ?? ic.r, angle: ic.angle, speed: ic.speed, size: ic.size });
  });
}

function sizePlanets() {
  for (const b of bodies) {
    if (b.el) b.el.style.setProperty("--s", `${(b.size * k).toFixed(0)}px`);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (heroVisible) {
    // Smooth mouse; idle drift when the pointer hasn't moved.
    mouse.x += (mouse.tx - mouse.x) * 0.06;
    mouse.y += (mouse.ty - mouse.y) * 0.06;

    const scroll = Math.min(1, window.scrollY / Math.max(1, H));
    const zoom = 1 + scroll * 0.7;
    const root = document.getElementById("vortex-root");
    if (root) root.setAttribute("transform", `scale(${zoom.toFixed(3)})`);
    const spin = 1 + scroll * 3;

    for (const ring of ringEls) {
      ring.angle += ring.cfg.speed * dt * spin;
      const depth = ring.cfg.r * k * 0.07;
      const ox = -mouse.x * depth, oy = -mouse.y * depth;
      ring.g.setAttribute("transform", `translate(${ox.toFixed(1)} ${oy.toFixed(1)}) rotate(${ring.angle.toFixed(2)})`);
    }

    for (const b of bodies) {
      b.angle += b.speed * dt * spin;
      const a = (b.angle * Math.PI) / 180;
      const R = b.R * k;
      const depth = R * 0.07;
      const x = Math.cos(a) * R - mouse.x * depth;
      const y = Math.sin(a) * R - mouse.y * depth;
      if (b.el) {
        const z = zoom;
        b.el.style.transform = `translate(${(x * z).toFixed(1)}px, ${(y * z).toFixed(1)}px) scale(${z.toFixed(3)})`;
      } else {
        const s = (b.size * k) / 30;
        b.svgEl.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(b.angle + 90).toFixed(1)}) scale(${s.toFixed(2)}) translate(-15 -15)`);
      }
    }
  }
  if (!reduceMotion) requestAnimationFrame(frame);
}

async function initHero() {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  buildRings();
  buildBodies();
  sizePlanets();
  requestAnimationFrame(frame);

  window.addEventListener("pointermove", (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  let t;
  window.addEventListener("resize", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      buildRings();
      buildBodies();
      sizePlanets();
      if (reduceMotion) frame(performance.now());
    }, 150);
  });

  new IntersectionObserver(([entry]) => { heroVisible = entry.isIntersecting; })
    .observe(hero);
}

/* ---------- project cards ---------- */
function renderCards() {
  const wrap = document.getElementById("cards");
  wrap.innerHTML = PROJECTS.map((p) => `
    <article class="pcard reveal" id="p-${p.id}">
      <span class="pcard__tag">${p.tag}</span>
      <div class="pcard__head">
        <span class="planet" style="--c1:${p.colors[0]};--c2:${p.colors[1]};--c3:${p.colors[2]}">
          ${planetFace(p)}
        </span>
        <div>
          <h3>${p.name}</h3>
          <div class="pcard__org">${p.org}</div>
        </div>
      </div>
      <p>${p.desc}</p>
      <div class="pcard__chips">${p.chips.map((c) => `<span>${c}</span>`).join("")}</div>
      ${p.link ? `<a class="pcard__link" href="${p.link}" target="_blank" rel="noopener">Find on Google Play ↗</a>` : ""}
    </article>`).join("");

  const pages = Math.ceil(PROJECTS.length / PER_PAGE);
  const pager = document.getElementById("pager");
  pager.innerHTML = Array.from({ length: pages }, (_, i) =>
    `<button type="button" class="pager__btn" data-page="${i}" aria-label="Page ${i + 1}">${i + 1}</button>`).join("");
  pager.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page]");
    if (btn) showPage(+btn.dataset.page);
  });
  showPage(0);
}

/* Projects are paged: PER_PAGE cards visible, numbered buttons switch pages. */
const PER_PAGE = 3;
let currentPage = 0;
function showPage(n) {
  currentPage = n;
  document.querySelectorAll("#cards .pcard").forEach((card, i) => {
    const on = Math.floor(i / PER_PAGE) === n;
    card.hidden = !on;
    if (on) card.classList.add("is-in");
  });
  document.querySelectorAll("#pager [data-page]").forEach((b) => {
    const on = +b.dataset.page === n;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-current", on ? "page" : "false");
  });
}

function focusCard(id) {
  const card = document.getElementById(`p-${id}`);
  if (!card) return;
  const page = Math.floor(PROJECTS.findIndex((p) => p.id === id) / PER_PAGE);
  if (page !== currentPage) showPage(page);
  card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  card.classList.add("is-flash");
  setTimeout(() => card.classList.remove("is-flash"), 1800);
}

/* ---------- contact card ---------- */
const modal = document.getElementById("contact");
let lastFocus = null;

function openContact() {
  lastFocus = document.activeElement;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  modal.querySelector(".card__close").focus();
}
function closeContact() {
  modal.hidden = true;
  document.body.style.overflow = "";
  if (lastFocus) lastFocus.focus();
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-open-contact]")) openContact();
  else if (e.target.closest("[data-close-contact]")) closeContact();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !modal.hidden) closeContact();
});

/* copy buttons */
const toast = document.getElementById("toast");
document.querySelectorAll("[data-copy]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const value = btn.dataset.copy;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = Object.assign(document.createElement("textarea"), { value });
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    btn.textContent = "Copied";
    btn.classList.add("is-done");
    toast.textContent = `Copied ${value}`;
    toast.classList.add("is-on");
    setTimeout(() => {
      btn.textContent = "Copy";
      btn.classList.remove("is-done");
      toast.classList.remove("is-on");
    }, 1600);
  });
});

/* ---------- reveal + counters ---------- */
function initReveal() {
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      io.unobserve(entry.target);
    }
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

}

/* ---------- boot ---------- */
document.getElementById("year").textContent = new Date().getFullYear();
loadData().then(() => {
  renderCards();
  initReveal();
  initHero();
});
