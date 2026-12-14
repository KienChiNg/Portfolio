/* After-rain alley at dusk — real-time Three.js scene.
   Boot: build textures / geometry in steps (with a loading bar), bake the sky into an IBL
   environment, render static shadow maps once, then run the walk loop. */
import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { createSky, bakeSky, SUN_DIR } from "./sky.js";
import { makeMaterials, buildAlley, frameAt, nearestS, RH, LEN } from "./alley.js";
import { buildProps } from "./props.js";
import { PlanarReflection, NO_REFLECT_LAYER } from "./reflect.js";
import { createPost } from "./post.js";

const params = new URLSearchParams(location.search);
const SHOT = params.get("shot");                 // "s,lat,yawDeg,pitchDeg" fixed camera for screenshots
const LOW = params.get("q") === "low";
const $ = (id) => document.getElementById(id);
const progress = (t, label) => { $("bar").style.width = `${Math.round(t * 100)}%`; $("status").textContent = label; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const EYE = 1.58;
if (params.has("debug")) {
  const box = document.createElement("pre");
  box.style.cssText = "position:fixed;left:8px;top:60px;z-index:99;color:#f66;background:#000d;font:12px monospace;white-space:pre-wrap;max-width:95vw";
  document.body.appendChild(box);
  addEventListener("error", (e) => { box.textContent += `ERR ${e.message} @${e.filename?.split("/").pop()}:${e.lineno}\n`; });
  addEventListener("unhandledrejection", (e) => { box.textContent += `REJ ${e.reason?.message || e.reason}\n${e.reason?.stack || ""}\n`; });
  const ce = console.error.bind(console), cw = console.warn.bind(console);
  console.error = (...a) => { box.textContent += "console.error " + a.join(" ").slice(0, 400) + "\n"; ce(...a); };
  console.warn = (...a) => { box.textContent += "console.warn " + a.join(" ").slice(0, 300) + "\n"; cw(...a); };
}

async function boot() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: !!SHOT });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.NoToneMapping;      // tonemapping happens in the final post pass
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;           // static scene: bake shadow maps once
  $("app").appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(new THREE.Color(0.065, 0.06, 0.1), 0.0065);
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.08, 6000);
  camera.layers.enable(NO_REFLECT_LAYER);

  progress(0.05, "Sky & clouds"); await nextFrame();
  const sky = createSky(scene);

  progress(0.15, "Weathered textures (asphalt, mortar, cedar, kawara)…"); await nextFrame();
  const mats = makeMaterials();

  progress(0.45, "Houses, walls and drainage channels…"); await nextFrame();
  const reflection = new PlanarReflection(renderer, { scale: LOW ? 0.35 : 0.5 });
  const alley = buildAlley(scene, mats, reflection);

  progress(0.65, "Poles, power lines, trees, the car…"); await nextFrame();
  const props = buildProps(scene, mats, alley);

  progress(0.8, "Lighting: sky IBL, sun, lamps"); await nextFrame();
  const baked = bakeSky(renderer, scene, LOW ? 512 : 1024);
  scene.background = params.has("nobg") ? null : baked.background;
  scene.environment = params.has("noenv") ? null : baked.environment;
  scene.environmentIntensity = 1.0;

  // low golden sun: only roofs, tree tops and clouds still catch it
  const sun = new THREE.DirectionalLight(0xffa860, 2.2);
  const mid = frameAt(LEN / 2).p;
  sun.position.copy(mid).addScaledVector(SUN_DIR, 150);
  sun.target.position.copy(mid);
  sun.castShadow = true;
  sun.shadow.mapSize.set(LOW ? 2048 : 4096, LOW ? 2048 : 4096);
  const sc = sun.shadow.camera;
  sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // warm entrance lights spilling onto the lane (a handful, spread along it)
  const spots = alley.lightSpots.map((p) => ({ p, s: nearestS(p, LEN / 2) })).sort((a, b) => a.s - b.s);
  const want = LOW ? 3 : 6;
  for (let i = 0; i < want; i++) {
    const sp = spots[Math.floor(((i + 0.5) / want) * spots.length)];
    const l = new THREE.PointLight(0xffbe7a, 4.5, 0, 2);
    l.position.copy(sp.p);
    scene.add(l);
  }

  // ?hide=sky,props,alley — isolate groups while doing lookdev
  for (const h of (params.get("hide") || "").split(",")) {
    const g = { sky: sky.group, props: props.group, alley: alley.group }[h];
    if (g) g.visible = false;
  }

  progress(0.9, "Compiling shaders…"); await nextFrame();
  const post = createPost(renderer, scene, camera);
  post.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.needsUpdate = true;
  renderer.compile(scene, camera);

  /* ---------- walker ---------- */
  const controls = new PointerLockControls(camera, renderer.domElement);
  const keys = new Set();
  addEventListener("keydown", (e) => keys.add(e.code));
  addEventListener("keyup", (e) => keys.delete(e.code));
  const overlay = $("overlay");
  overlay.addEventListener("click", () => controls.lock());
  controls.addEventListener("lock", () => { overlay.classList.add("hidden"); manual = true; });
  controls.addEventListener("unlock", () => overlay.classList.remove("hidden"));

  let manual = false, s = 3, lat = 0.35, yaw = 0, pitch = 0;
  let phase = 0, bobAmp = 0, time = 0;
  const pos = new THREE.Vector3();
  const base = frameAt(s);
  pos.copy(base.p).addScaledVector(base.r, lat);
  yaw = Math.atan2(-base.t.x, -base.t.z);
  camera.rotation.order = "YXZ";
  camera.position.set(pos.x, EYE, pos.z);
  camera.rotation.set(0, yaw, 0);

  // touch: drag to look, hold to walk
  let touch = null, touchWalk = false;
  renderer.domElement.addEventListener("touchstart", (e) => { manual = true; overlay.classList.add("hidden"); touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() }; touchWalk = false; setTimeout(() => { if (touch) touchWalk = true; }, 280); }, { passive: true });
  renderer.domElement.addEventListener("touchmove", (e) => { if (!touch) return; const t = e.touches[0]; camera.rotation.y -= (t.clientX - touch.x) * 0.004; camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - (t.clientY - touch.y) * 0.004, -1.2, 1.2); touch.x = t.clientX; touch.y = t.clientY; touchWalk = false; }, { passive: true });
  renderer.domElement.addEventListener("touchend", () => { touch = null; touchWalk = false; }, { passive: true });

  const shot = SHOT ? SHOT.split(",").map(Number) : null;
  if (shot) {
    const f = frameAt(shot[0]);
    const p = f.p.clone().addScaledVector(f.r, shot[1]);
    const headingYaw = Math.atan2(-f.t.x, -f.t.z);
    camera.position.set(p.x, EYE, p.z);
    camera.rotation.set(THREE.MathUtils.degToRad(shot[3] || 0), headingYaw + THREE.MathUtils.degToRad(shot[2] || 0), 0);
    overlay.classList.add("hidden");
  }

  const fwd = new THREE.Vector3(), right = new THREE.Vector3();
  function walk(dt) {
    let speed = 0;
    const mv = new THREE.Vector3();
    fwd.set(-Math.sin(camera.rotation.y), 0, -Math.cos(camera.rotation.y));
    right.set(-fwd.z, 0, fwd.x);
    if (manual) {
      const run = keys.has("ShiftLeft") || keys.has("ShiftRight");
      if (keys.has("KeyW") || keys.has("ArrowUp") || touchWalk) mv.add(fwd);
      if (keys.has("KeyS") || keys.has("ArrowDown")) mv.sub(fwd);
      if (keys.has("KeyD") || keys.has("ArrowRight")) mv.add(right);
      if (keys.has("KeyA") || keys.has("ArrowLeft")) mv.sub(right);
      if (mv.lengthSq() > 0) { speed = run ? 2.7 : 1.35; mv.normalize().multiplyScalar(speed * dt); }
    } else {
      // cinematic auto-walk behind the start overlay
      speed = 1.05;
      const sNext = s + speed * dt;
      const f = frameAt(sNext);
      const latT = 0.35 + Math.sin(time * 0.11) * 0.55;
      const target = f.p.clone().addScaledVector(f.r, latT);
      mv.set(target.x - pos.x, 0, target.z - pos.z);
      const look = frameAt(sNext + 9).p;
      const wantYaw = Math.atan2(-(look.x - pos.x), -(look.z - pos.z)) + Math.sin(time * 0.23) * 0.38;
      camera.rotation.y += Math.atan2(Math.sin(wantYaw - camera.rotation.y), Math.cos(wantYaw - camera.rotation.y)) * (1 - Math.exp(-dt * 0.8));
      camera.rotation.x += (0.06 + Math.sin(time * 0.17) * 0.1 - camera.rotation.x) * (1 - Math.exp(-dt * 0.8));
      if (s > LEN - 16) { s = 3; const b = frameAt(s); pos.copy(b.p); mv.set(0, 0, 0); }
    }
    pos.add(mv);
    // keep inside the lane (curb + channel lids are walkable) and out of poles / the car
    s = nearestS(pos, s);
    s = THREE.MathUtils.clamp(s, -4, LEN - 11);
    const f = frameAt(s);
    lat = THREE.MathUtils.clamp(pos.clone().sub(f.p).dot(f.r), -(RH + 0.22), RH + 0.22);
    pos.copy(f.p).addScaledVector(f.r, lat);
    for (const o of props.obstacles) {
      const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz);
      if (d < o.r && d > 1e-4) { pos.x = o.x + (dx / d) * o.r; pos.z = o.z + (dz / d) * o.r; }
    }
    // head bob: one bounce per step (~0.72 m stride), sway per stride; plus breathing / hand shake
    const moved = mv.length();
    phase += (moved / 0.72) * Math.PI;
    bobAmp += ((moved > 1e-5 ? (speed > 2 ? 1.6 : 1) : 0) - bobAmp) * (1 - Math.exp(-dt * 6));
    const bobY = Math.abs(Math.sin(phase)) * 0.034 * bobAmp - 0.017 * bobAmp;
    const sway = Math.sin(phase * 0.5) * 0.022 * bobAmp;
    const shakeX = (Math.sin(time * 1.7) + Math.sin(time * 3.1 + 1) * 0.5) * 0.0018;
    const shakeY = (Math.sin(time * 1.3 + 2) + Math.sin(time * 2.7) * 0.5) * 0.0018;
    camera.position.set(pos.x + right.x * sway, EYE + bobY + Math.sin(time * 1.5) * 0.004, pos.z + right.z * sway);
    camera.rotation.z = Math.sin(phase * 0.5) * 0.006 * bobAmp + shakeX * 0.5;
    camera.userData.shake = [shakeX, shakeY];
  }

  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    post.setSize(innerWidth, innerHeight);
    const d = renderer.getDrawingBufferSize(new THREE.Vector2());
    reflection.setSize(d.x, d.y);
  });

  progress(1, "Ready"); await nextFrame();
  $("loading").classList.add("done");

  const clock = new THREE.Clock();
  let frames = 0;
  const flick = props.lights.find((l) => l.flicker);
  function loop() {
    const dt = Math.min(clock.getDelta(), 0.05);
    time += dt;
    if (!shot) walk(dt);
    if (flick) flick.light.intensity = flick.base * (Math.random() < 0.03 ? 0.25 : 1);
    camera.updateMatrixWorld();
    if (!params.has("norefl")) reflection.update(renderer, scene, camera);
    post.render(shot ? 1 / 30 : dt, time);
    frames++;
    if (shot && frames === (Number(params.get("frames")) || 90)) {
      document.title = "READY";
      window.__ready = true;
      if (params.has("debug")) {
        // report what sits under a few screen points (for lookdev / debugging)
        const rc = new THREE.Raycaster(); rc.layers.mask = camera.layers.mask;
        const out = [];
        for (const [x, y] of [[-0.5, 0.3], [0, 0], [0.5, 0.3], [-0.5, -0.2]]) {
          rc.setFromCamera(new THREE.Vector2(x, y), camera);
          const h = rc.intersectObjects(scene.children, true)[0];
          if (h) { const m = Array.isArray(h.object.material) ? h.object.material[0] : h.object.material;
            out.push(`${x},${y}: d=${h.distance.toFixed(1)} ${h.object.type} ${m.type} color=${m.color?.getHexString()} map=${!!m.map} p=${h.point.toArray().map((v) => v.toFixed(1))}`); }
        }
        const d = document.createElement("pre");
        d.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9;color:#0f0;background:#000c;font:12px monospace;white-space:pre-wrap;max-width:98vw";
        d.textContent = out.join("\n");
        document.body.appendChild(d);
      }
    }
    requestAnimationFrame(loop);
  }
  loop();
}

boot().catch((err) => {
  console.error(err);
  $("status").textContent = "WebGL error: " + err.message;
});
