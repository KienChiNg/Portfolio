/* =========================================================
   Nguyen Chi Kien — portfolio
   Vortex hero (SVG text rings + orbiting "project planets"),
   project cards, contact card, small UI helpers.
   ========================================================= */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVG_NS = "http://www.w3.org/2000/svg";
const play = (id) => `https://play.google.com/store/apps/details?id=${id}`;
const playSearch = (q) => `https://play.google.com/store/search?q=${encodeURIComponent(q)}&c=apps`;

/* ---------- data (from CV) ---------- */
const PROJECTS = [
  {
    id: "aqua", name: "Aqua Twist: Color Flow Puzzle", org: "Titan Studio", tag: "Live",
    icon: "💧", img: "assets/icons/aqua.webp", colors: ["#3fa9f5", "#1b6fd1", "#8fd8ff"], angle: 160,
    desc: "Built an automated level solver that verifies every level is solvable before it ships, plus the Daily feature, A/B test variants and a full UI reskin.",
    chips: ["Level Solver", "A/B Testing", "Daily Mode", "UI Reskin"],
    link: play("com.no1ornothing.water.sort.color.twist"),
  },
  {
    id: "arrow", name: "Arrow Away – Escape Puzzle", org: "CDiT", tag: "Live",
    icon: "🏹", img: "assets/icons/arrow.webp", colors: ["#ff5a6e", "#a8203a", "#ffb0ba"], angle: 70,
    desc: "Built an internal tool that lets the marketing team create ad creatives directly from gameplay.",
    chips: ["Marketing Tool", "Ad Creatives", "Gameplay"],
    link: play("com.ig.arrow.away"),
  },
  {
    id: "sorty", name: "Sorty Birds: Color Puzzle", org: "Titan Studio", tag: "Live",
    icon: "🐦", img: "assets/icons/sorty.webp", colors: ["#2bb5a0", "#127466", "#7fe3cf"], angle: 100,
    desc: "Core puzzle gameplay with data-driven levels designers can tweak without code, pooled objects and juicy feedback.",
    chips: ["Data-driven Levels", "Object Pooling", "DOTween"],
    link: play("lm.sorty.birds.color.puzzle"),
  },
  {
    id: "wooden", name: "Wooden Screw: Nuts and Bolts", org: "Titan Studio", tag: "Live",
    icon: "🔩", img: "assets/icons/wooden.webp", colors: ["#c27a3a", "#8a4b1d", "#e3a86b"], angle: 30,
    desc: "Migrated a live game from Unity 2022 to Unity 6, resolving API changes, and upgraded AppLovin, Firebase and Adjust to keep monetization & analytics stable.",
    chips: ["Unity 6 Migration", "AppLovin MAX", "Firebase", "Adjust"],
    link: play("ttg.woodscrew.puzzle.wood.nuts.bolts"),
  },
  {
    id: "yarn", name: "Yarn In: Color Jam", org: "Titan Studio", tag: "Live",
    icon: "🧶", img: "assets/icons/yarn.webp", colors: ["#ff7eb6", "#d63c86", "#ffc2dc"], angle: 250,
    desc: "Color-jam puzzle gameplay, editor tooling for level design and UI / VFX / audio polish to lift engagement.",
    chips: ["Editor Tools", "UI / VFX", "ScriptableObject"],
    link: play("lm.yarn.in.color.jam"),
  },
  {
    id: "glow", name: "Glow Diamond Color Sort", org: "Titan Studio", tag: "Live",
    icon: "💎", img: "assets/icons/glow.webp", colors: ["#ffd84d", "#e0a400", "#fff0a8"], angle: 300,
    desc: "Sorting puzzle with a clean gameplay / presentation split via Service Locator, tuned for smooth mobile performance.",
    chips: ["Service Locator", "Performance", "Mobile"],
    link: play("lm.glow.diamond.color.sort"),
  },
  {
    id: "grill", name: "Grill Puzzle: Food Sort", org: "CDiT · Sole developer", tag: "Solo",
    icon: "🍢", img: "assets/icons/grill.webp", colors: ["#ff8a3d", "#b8431b", "#ffc08a"], angle: 210,
    desc: "Owned the entire codebase from prototype to release: hundreds of data-driven levels, boosters, animation & audio feedback, ads / analytics SDKs.",
    chips: ["Solo Dev", "Boosters", "AppLovin", "Firebase"],
    link: play("grill.puzzle.food.sort"),
  },
  {
    id: "wool", name: "Wool Sort Puzzle", org: "CDiT · Sole developer", tag: "Solo",
    icon: "🐑", img: "assets/icons/wool.webp", colors: ["#8d6cff", "#4b2fbf", "#c3b1ff"], angle: 340,
    desc: "Sole developer from prototype to release. Level data organised in ScriptableObject/JSON to add and balance levels without touching code.",
    chips: ["Solo Dev", "JSON Levels", "Adjust"],
    link: play("com.ig.thread.sort"),
  },
  {
    id: "sylvans", name: "Stand With Sylvans", org: "PC · GameHub Vietnam 2025", tag: "Top 10",
    icon: "🌿", colors: ["#3e9c5a", "#1d5fa8", "#9bdc7a"], angle: 190,
    desc: "Card strategy × tower defense for PC. AI & combat with State Machines and NavMesh Agents; data-driven cards, characters, skills & upgrades.",
    chips: ["State Machine", "NavMesh", "ScriptableObject", "PC"],
  },
  {
    id: "vr", name: "VR FPS Multiplayer", org: "AVSTC Lab · Meta Quest", tag: "VR",
    icon: "🥽", colors: ["#5a4bd6", "#241a6b", "#9d93ff"], angle: 15,
    desc: "Meta XR SDK for tracking, controllers and interaction; real-time multiplayer with Photon — custom event codes, room members, state history and ownership transfer.",
    chips: ["Meta XR SDK", "Photon", "Multiplayer"],
  },
  {
    id: "labs", name: "Virtual Electronics Labs", org: "CDiT · 6 projects, 10+ labs", tag: "WebGL",
    icon: "⚡", colors: ["#25c6e8", "#106f8f", "#a5ecff"], angle: 120,
    desc: "Interactive 3D instruments and physics cables, real-time waveforms, MATLAB via DLL, MQTT & Arduino Serial, SCORM packaging with auto-grading for LMS.",
    chips: ["WebGL", "SCORM", "MQTT", "Arduino", "MATLAB DLL"],
  },
];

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
renderCards();
initReveal();
initHero();
