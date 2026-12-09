// Zero clone study — scroll-driven WebGL flight, up to the tunnel only.
// Local study, not a showcase. Camera paths are APPROXIMATED by observation
// from the REA report; the original bundle is minified and its exact camera
// keyframes were not recovered. Do not claim 1:1 timing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

type StageId = 'hand' | 'curtain' | 'glass' | 'money' | 'planet' | 'tunnel';

const BASE = '/zero-study';
const STAGE_ORDER: StageId[] = ['hand', 'curtain', 'glass', 'money', 'planet', 'tunnel'];

const MODELS: { key: string; file: string; stage: StageId; target: number }[] = [
  { key: 'loaderHand', file: 'models/loader_hand.glb', stage: 'hand', target: 1.4 },
  { key: 'fancyHand', file: 'models/fancy_hand_2.glb', stage: 'hand', target: 2.4 },
  { key: 'humanHand1', file: 'models/human_hand_1.glb', stage: 'hand', target: 1.9 },
  { key: 'camera1', file: 'models/camera_1.glb', stage: 'hand', target: 0.9 },
  { key: 'humanHand2', file: 'models/human_hand_2.glb', stage: 'curtain', target: 1.9 },
  { key: 'camera2', file: 'models/camera_2.glb', stage: 'curtain', target: 0.9 },
  { key: 'glassShatter', file: 'models/stage2_glass-shatter.glb', stage: 'glass', target: 2.1 },
  { key: 'glassShards', file: 'models/glass_shards.glb', stage: 'glass', target: 1.7 },
  { key: 'tunnel', file: 'models/tunnel_new_new.glb', stage: 'tunnel', target: 3.4 },
];

// Camera keyframes per stage (APPROXIMATE — observed, not extracted).
const CAM_KEYS: { pos: [number, number, number]; look: [number, number, number]; bg: number }[] = [
  { pos: [0, 0.8, 8.0], look: [0, 0.6, 0], bg: 0xcfeee2 }, // -100 hand, pale mint
  { pos: [0, 0.4, 7.0], look: [0, 0.0, 0], bg: 0x3d0a0a }, // -75 curtain, deep red
  { pos: [0, 0.6, 7.5], look: [0, 0.3, 0], bg: 0x1c0505 }, // -50 glass, maroon
  { pos: [0, 0.2, 7.0], look: [0, 0.0, 0], bg: 0x0a1f14 }, // -50 money, dark green
  { pos: [0, 1.0, 7.5], look: [0, 0.4, 0], bg: 0x06110c }, // -25 planet, near-black green
  { pos: [0, 0.0, 4.5], look: [0, 0.0, -6], bg: 0x020604 }, // tunnel, into the dark
];

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);

export const study = {
  loaded: [] as string[],
  failed: [] as string[],
  errors: [] as string[],
  ktx2: [] as string[],
  xp: 0,
  stage: 0,
  gateDone: false,
  progress: 0,
  webgl: false,
};
// Exposed for headless verification.
(window as unknown as { __zeroStudy: typeof study }).__zeroStudy = study;

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fail(msg: string) {
  study.errors.push(msg);
  // eslint-disable-next-line no-console
  console.error('[zero-study]', msg);
}

function normalize(group: THREE.Group, targetRadius: number) {
  const box = new THREE.Box3().setFromObject(group);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  if (!sphere.radius || !Number.isFinite(sphere.radius)) return;
  const s = targetRadius / sphere.radius;
  group.scale.setScalar(s);
  const c = sphere.center.clone().multiplyScalar(s);
  group.position.sub(c);
}

async function main() {
  const canvas = $('#zs-canvas') as HTMLCanvasElement | null;
  const loaderEl = $('#zs-loader');
  const loaderPct = $('#zs-loader-pct');
  if (!canvas || !loaderEl) return;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch (e) {
    fail('WebGL unavailable: ' + String(e));
    loaderEl.textContent = 'WebGL is not available in this browser.';
    return;
  }
  study.webgl = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CAM_KEYS[0].bg);
  scene.fog = new THREE.Fog(CAM_KEYS[0].bg, 9, 18);
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0.8, 8);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x223322, 1.1));
  const dir = new THREE.DirectionalLight(0xffffff, 1.6);
  dir.position.set(3, 5, 4);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(0xbfffd9, 0.5);
  fill.position.set(-4, -2, 3);
  scene.add(fill);

  // One group per stage; only the current (and neighbours) are visible.
  const stageGroups = new Map<StageId, THREE.Group>();
  for (const id of STAGE_ORDER) {
    const g = new THREE.Group();
    g.visible = false;
    scene.add(g);
    stageGroups.set(id, g);
  }

  const manager = new THREE.LoadingManager();
  const mixers: THREE.AnimationMixer[] = [];
  // THREE.Clock is deprecated in r187; Timer is the replacement.
  const timer = new THREE.Timer();

  const draco = new DRACOLoader(manager);
  draco.setDecoderPath('/draco/');
  const gltf = new GLTFLoader(manager);
  gltf.setDRACOLoader(draco);
  const ktx2 = new KTX2Loader(manager);
  ktx2.setTranscoderPath('/basis/');
  ktx2.detectSupport(renderer);

  let itemsTotal = 1;
  let itemsLoaded = 0;
  manager.onProgress = (_url, loaded, total) => {
    itemsLoaded = loaded;
    itemsTotal = Math.max(total, 1);
    if (loaderPct) loaderPct.textContent = String(Math.round((loaded / total) * 100));
  };

  // ---- KTX2 atlases: loaded to prove the loader path works. The original
  // maps sub-rects of these atlases onto sprites; those UV rects were not
  // recovered, so garden-godrays is used whole as a stage-1 backdrop (an
  // approximation) and texts.ktx2 is loaded + logged only.
  const ktx2Jobs: Promise<THREE.CompressedTexture | null>[] = [
    ktx2.loadAsync(`${BASE}/atlases/garden-godrays.ktx2`).catch((e) => { fail('ktx2 garden-godrays: ' + String(e)); return null; }),
    ktx2.loadAsync(`${BASE}/atlases/texts.ktx2`).catch((e) => { fail('ktx2 texts: ' + String(e)); return null; }),
  ];

  // ---- GLB models, one at a time so a single failure cannot kill the rest.
  const modelJobs = MODELS.map(async (m) => {
    try {
      const gl = await gltf.loadAsync(`${BASE}/${m.file}`);
      const holder = new THREE.Group();
      holder.add(gl.scene);
      normalize(holder, m.target);
      if (gl.animations.length) {
        const mixer = new THREE.AnimationMixer(gl.scene);
        for (const clip of gl.animations) mixer.clipAction(clip).play();
        mixers.push(mixer);
      }
      stageGroups.get(m.stage)?.add(holder);
      study.loaded.push(m.key);
    } catch (e) {
      study.failed.push(m.key);
      fail(`model ${m.key}: ` + String(e));
      // Placeholder so the stage is never empty/black: a simple green form.
      const ph = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.35, 1.1, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0x2fbf71, roughness: 0.6 }),
      );
      ph.position.y = 0.4;
      stageGroups.get(m.stage)?.add(ph);
    }
  });

  // ---- Simple built geometry that stands in for the original's particles.
  // Floating white coins around the hand stage (no employer logos — those
  // live inside the original's sprite atlas and were not replicated).
  const coins = new THREE.Group();
  const coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.05, 24);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1 });
  for (let i = 0; i < 10; i++) {
    const c = new THREE.Mesh(coinGeo, coinMat);
    const a = (i / 10) * Math.PI * 2;
    c.position.set(Math.cos(a) * 2.6, Math.sin(a * 1.7) * 1.4 + 0.4, Math.sin(a) * 1.2 - 0.5);
    c.rotation.set(Math.PI / 2.4, 0, a);
    coins.add(c);
  }
  stageGroups.get('hand')?.add(coins);

  // Planet for the -25 stage: green sphere + contour rings (approximates
  // Zero's topographic planet; the original is a textured sphere).
  const planet = new THREE.Group();
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 48, 32),
    new THREE.MeshStandardMaterial({ color: 0x0e3d24, roughness: 0.7, wireframe: false }),
  );
  planet.add(globe);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.25 + i * 0.18, 0.012, 8, 80),
      new THREE.MeshBasicMaterial({ color: 0x7dffb0 }),
    );
    ring.rotation.x = Math.PI / 2 + (i - 1) * 0.22;
    planet.add(ring);
  }
  planet.position.y = 0.2;
  stageGroups.get('planet')?.add(planet);

  // Money stage: floating planes textured with the money-hand texture.
  const moneyTex = new THREE.TextureLoader(manager).load(
    `${BASE}/textures/stage3_money-hand.webp`,
    undefined,
    undefined,
    () => fail('texture stage3_money-hand failed'),
  );
  moneyTex.colorSpace = THREE.SRGBColorSpace;
  const moneyGroup = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.9),
      new THREE.MeshBasicMaterial({ map: moneyTex, transparent: true, side: THREE.DoubleSide }),
    );
    p.position.set((i - 2) * 1.1, Math.sin(i * 1.3) * 0.8 + 0.3, -i * 0.35);
    p.rotation.set(0, (i - 2) * 0.25, (i - 2) * 0.06);
    moneyGroup.add(p);
  }
  stageGroups.get('money')?.add(moneyGroup);

  // NOTE: the await block that finishes loading lives at the end of main(),
  // after all stage/audio/gate definitions, so showGate()/setStage() never
  // run while those consts are still in the temporal dead zone.

  // ---- Stage switching + camera flight (approximate keyframes).
  const stageTexts = Array.from(document.querySelectorAll<HTMLElement>('.zs-stage-text'));
  const rulerMarker = $('#zs-ruler-marker');
  const xpValue = $('#zs-xp-value');
  let currentStage = -1;
  let progress = 0;
  const camPos = new THREE.Vector3(...CAM_KEYS[0].pos);
  const camLook = new THREE.Vector3(...CAM_KEYS[0].look);
  const bgColor = new THREE.Color(CAM_KEYS[0].bg);
  const tmpColor = new THREE.Color();

  function lerpKey(p: number) {
    const scaled = p * (CAM_KEYS.length - 1);
    const i = Math.min(CAM_KEYS.length - 2, Math.floor(scaled));
    const f = scaled - i;
    const a = CAM_KEYS[i];
    const b = CAM_KEYS[i + 1];
    camPos.set(
      a.pos[0] + (b.pos[0] - a.pos[0]) * f,
      a.pos[1] + (b.pos[1] - a.pos[1]) * f,
      a.pos[2] + (b.pos[2] - a.pos[2]) * f,
    );
    camLook.set(
      a.look[0] + (b.look[0] - a.look[0]) * f,
      a.look[1] + (b.look[1] - a.look[1]) * f,
      a.look[2] + (b.look[2] - a.look[2]) * f,
    );
    tmpColor.setHex(a.bg).lerp(new THREE.Color(b.bg), f);
    bgColor.copy(tmpColor);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    (scene.background as THREE.Color).copy(bgColor);
    (scene.fog as THREE.Fog).color.copy(bgColor);
  }

  function setStage(index: number, force = false) {
    const idx = Math.max(0, Math.min(STAGE_ORDER.length - 1, index));
    if (idx === currentStage && !force) return;
    currentStage = idx;
    study.stage = idx;
    for (const [id, g] of stageGroups) {
      const gi = STAGE_ORDER.indexOf(id);
      // Current stage only: showing neighbours stacked two scenes on top of
      // each other (planet behind the tunnel) instead of crossfading.
      g.visible = gi === idx;
    }
    stageTexts.forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.stage) === idx);
    });
    if (rulerMarker) rulerMarker.style.left = `${(idx / (STAGE_ORDER.length - 1)) * 100}%`;
    if (idx === 3 && study.xp < 300) awardXp(300, false);
    setAmbient(idx);
  }

  ScrollTrigger.create({
    trigger: '#zs-scroll',
    start: 'top top',
    end: 'bottom bottom',
    scrub: 0.8,
    onUpdate: (self) => {
      progress = self.progress;
      study.progress = progress;
      lerpKey(progress);
      setStage(Math.min(STAGE_ORDER.length - 1, Math.floor(progress * STAGE_ORDER.length)));
    },
  });
  lerpKey(0);

  // ---- XP + audio (study assets, local only).
  const xpSfx = new Audio(`${BASE}/audio/fx_xp-topup.mp3`);
  const ambFiles = ['amb_stage1.mp3', 'amb_stage2-3.mp3', 'amb_stage2-3.mp3', 'amb_stage4-5.mp3', 'amb_stage4-5.mp3', 'amb_stage4-5.mp3'];
  let ambAudio: HTMLAudioElement | null = null;
  let audioOn = false;
  function setAmbient(idx: number) {
    const file = ambFiles[idx];
    if (!ambAudio || ambAudio.dataset.file !== file) {
      ambAudio?.pause();
      ambAudio = new Audio(`${BASE}/audio/${file}`);
      ambAudio.loop = true;
      ambAudio.volume = 0.4;
      ambAudio.dataset.file = file;
      if (audioOn) void ambAudio.play().catch(() => undefined);
    }
  }
  function awardXp(value: number, sfx = true) {
    if (value <= study.xp) return;
    study.xp = value;
    if (xpValue) xpValue.textContent = String(value);
    if (sfx) void xpSfx.play().catch(() => undefined);
  }
  const audioBtn = $('#zs-audio');
  audioBtn?.addEventListener('click', () => {
    audioOn = !audioOn;
    audioBtn.classList.toggle('on', audioOn);
    audioBtn.textContent = audioOn ? 'Sound on' : 'Sound off';
    if (ambAudio) {
      ambAudio.muted = false;
      if (audioOn) void ambAudio.play().catch(() => undefined);
      else ambAudio.pause();
    }
  });

  // ---- Draw-a-zero gate (canvas 2D ribbon + angle accumulation).
  const gateEl = $('#zs-gate');
  const drawCanvas = $('#zs-draw') as HTMLCanvasElement | null;
  function showGate() {
    gateEl?.classList.add('show');
    document.body.classList.add('zs-locked');
  }
  if (drawCanvas && gateEl) {
    const dctx = drawCanvas.getContext('2d');
    let drawing = false;
    let angleSum = 0;
    let lastAngle = 0;
    let pathLen = 0;
    let lastX = 0;
    let lastY = 0;
    let done = false;
    const size = () => {
      drawCanvas.width = window.innerWidth;
      drawCanvas.height = window.innerHeight;
    };
    size();
    window.addEventListener('resize', size);
    const center = () => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 - 40 });
    const radius = () => Math.min(window.innerWidth, window.innerHeight) * 0.28;
    const drawGuide = () => {
      if (!dctx) return;
      dctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
      const c = center();
      dctx.beginPath();
      dctx.arc(c.x, c.y, radius(), 0, Math.PI * 2);
      dctx.strokeStyle = 'rgba(255,255,255,0.35)';
      dctx.setLineDash([6, 10]);
      dctx.lineWidth = 2;
      dctx.stroke();
      dctx.setLineDash([]);
    };
    drawGuide();
    const onDown = (e: PointerEvent) => {
      if (done) return;
      drawing = true;
      const c = center();
      lastAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      lastX = e.clientX;
      lastY = e.clientY;
      drawCanvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!drawing || done || !dctx) return;
      const c = center();
      const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      let d = a - lastAngle;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      angleSum += d;
      lastAngle = a;
      pathLen += Math.hypot(e.clientX - lastX, e.clientY - lastY);
      dctx.beginPath();
      dctx.moveTo(lastX, lastY);
      dctx.lineTo(e.clientX, e.clientY);
      dctx.strokeStyle = 'rgba(255,255,255,0.95)';
      dctx.lineWidth = 5;
      dctx.lineCap = 'round';
      dctx.shadowColor = 'rgba(255,255,255,0.9)';
      dctx.shadowBlur = 14;
      dctx.stroke();
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.abs(angleSum) >= Math.PI * 2 * 0.9 && pathLen > radius() * 4) {
        done = true;
        drawing = false;
        gateEl.classList.remove('show');
        document.body.classList.remove('zs-locked');
        study.gateDone = true;
        awardXp(100);
        document.querySelector('.zs-chrome')?.classList.add('show');
        const drag = new Audio(`${BASE}/audio/fx_loader-drag.mp3`);
        void drag.play().catch(() => undefined);
      }
    };
    const onUp = () => { drawing = false; };
    drawCanvas.addEventListener('pointerdown', onDown);
    drawCanvas.addEventListener('pointermove', onMove);
    drawCanvas.addEventListener('pointerup', onUp);
    drawCanvas.addEventListener('pointercancel', onUp);
  }

  // ---- TAP HOLD buttons (hold ~3s, progress ring, awards XP, scrolls on).
  function setupHold(btn: HTMLElement, xp: number, nextStage: number) {
    const ring = btn.querySelector<SVGCircleElement>('.zs-hold-ring');
    const label = btn.querySelector<HTMLElement>('.zs-hold-label');
    const CIRC = 2 * Math.PI * 34;
    if (ring) {
      ring.style.strokeDasharray = String(CIRC);
      ring.style.strokeDashoffset = String(CIRC);
    }
    let raf = 0;
    let start = 0;
    let held = false;
    const tick = (t: number) => {
      if (held) return;
      const p = Math.min(1, (t - start) / 3000);
      if (ring) ring.style.strokeDashoffset = String(CIRC * (1 - p));
      if (p >= 1) {
        held = true;
        btn.classList.add('done');
        if (label) label.textContent = 'Done';
        awardXp(xp);
        const sfx = new Audio(`${BASE}/audio/fx_hold-button.mp3`);
        void sfx.play().catch(() => undefined);
        const sections = document.querySelectorAll<HTMLElement>('.zs-section');
        const next = sections[nextStage];
        if (next) window.scrollTo({ top: next.offsetTop + 1, behavior: 'smooth' });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    btn.addEventListener('pointerdown', (e) => {
      if (held) return;
      e.preventDefault();
      start = performance.now();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    });
    const cancel = () => {
      if (held) return;
      cancelAnimationFrame(raf);
      if (ring) ring.style.strokeDashoffset = String(CIRC);
    };
    btn.addEventListener('pointerup', cancel);
    btn.addEventListener('pointerleave', cancel);
    btn.addEventListener('pointercancel', cancel);
  }
  document.querySelectorAll<HTMLElement>('[data-hold]').forEach((btn) => {
    setupHold(btn, Number(btn.dataset.xp || '200'), Number(btn.dataset.next || '2'));
  });

  // ---- Join Beta + menu (study chrome; the form never submits anywhere).
  const betaBtn = $('#zs-beta');
  const betaForm = $('#zs-beta-form');
  betaBtn?.addEventListener('click', () => {
    betaForm?.classList.toggle('open');
    betaBtn.classList.toggle('open');
  });
  betaForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const note = $('#zs-beta-note');
    if (note) note.textContent = 'Study only — nothing was sent anywhere.';
  });
  const menuBtn = $('#zs-menu-btn');
  const menuPanel = $('#zs-menu');
  menuBtn?.addEventListener('click', () => menuPanel?.classList.toggle('open'));

  // ---- Finish loading (moved here deliberately: everything above must be
  // defined before showGate()/setStage() run).
  const [godrays, textsAtlas] = await Promise.all(ktx2Jobs);
  // garden-godrays is an atlas of sub-images (garden, sky, flowers); using
  // it whole as a backdrop plane showed a photo collage, so it is loaded
  // and logged only — no backdrop plane. Same for texts.ktx2 (atlas UV
  // rects were not recovered).
  if (godrays) study.ktx2.push('garden-godrays');
  if (textsAtlas) study.ktx2.push('texts');

  await Promise.allSettled(modelJobs);
  if (loaderPct) loaderPct.textContent = '100';
  // Let the loader sit briefly so the percentage is actually readable.
  await new Promise((r) => setTimeout(r, 500));
  loaderEl.classList.add('zs-done');
  showGate();
  setStage(0, true);
  ScrollTrigger.refresh();

  // ---- Render loop: gentle float, coins, planet, mixers. No dead frame.
  const floaters: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
  for (const g of stageGroups.values()) {
    for (const child of g.children) floaters.push({ obj: child, baseY: child.position.y, phase: Math.random() * 6 });
  }
  function animate() {
    requestAnimationFrame(animate);
    timer.update();
    const dt = timer.getDelta();
    const t = timer.getElapsed();
    for (const m of mixers) m.update(dt);
    if (!reduced) {
      coins.rotation.y = t * 0.15;
      planet.rotation.y = t * 0.12;
      for (const f of floaters) f.obj.position.y = f.baseY + Math.sin(t * 0.7 + f.phase) * 0.06;
    }
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    ScrollTrigger.refresh();
  });
}

main().catch((e) => {
  fail('init: ' + String(e));
  const el = $('#zs-loader');
  if (el) el.textContent = 'Failed to start the study scene: ' + String(e);
});
