import * as THREE from 'three';

// Every HTMLAudio playback goes through playAudio() and is gated behind
// AUDIO_ENABLED = false — the files and the code paths stay, nothing plays.
// The user will add music later; flip this one flag to re-enable.
export const AUDIO_ENABLED = false;
export function playAudio(a: HTMLAudioElement | null | undefined) {
  if (!AUDIO_ENABLED || !a) return;
  void a.play().catch(() => undefined);
}


export const BASE = '/underflow-page';

export const GATE_CAM_POS: [number, number, number] = [0.6, 0.1, 6.6];
export const GATE_CAM_LOOK: [number, number, number] = [0, 0.9, 0];
export const GATE_BG = 0xcfeee2; // -100 hand stage, pale mint
export const GATE_LIGHT = {
  hemiSky: 0xeafaf0, hemiGround: 0x9fd8b4, hemiInt: 1.0,
  key: 0xffffff, keyInt: 1.8, keyPos: [2, 4, 5] as [number, number, number],
  fill: 0xbfffd9, fillInt: 0.6, exposure: 1.15, fogNear: 10, fogFar: 20,
};

export const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);

// Shared reduced-motion check. Was stage1Reduced() local to index.ts in
// the monolith; stage-50 fx update kept calling it after the modular
// split, throwing ReferenceError every frame before the fx render —
// -50 noise/vignette never drew (user report 2026-12-09).
export const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const pageState = {
  loaded: [] as string[],
  failed: [] as string[],
  errors: [] as string[],
  ktx2: [] as string[],
  stage: 0,
  gateDone: false,
  progress: 0,
  webgl: false,
  // Step 1 loader state (headless verification reads these).
  loaderNumber: 99,
  loaderProgress: 0,
  loaderPhase: 'loading' as 'loading' | 'transition' | 'gate' | 'blank' | 'believed',
  gateReady: false,
  // Gate-exit state (headless verification reads these).
  blankShown: false,
  // SaaS shortcut button state (headless verification reads this).
  saasButtonShown: false,
  // gate0to1 auto-scroll + "You Believed" state (headless verification
  // reads these). gate0to1 is the scroll progress t (0→1) across the 50vh
  // auto-scroll; believedProgress is the sprite dissolve progress (0→1).
  gate0to1: 0,
  gate0to1Done: false,
  believedShown: false,
  believedProgress: 0,
  // Cursor state (cursor REA 2026-12-07; headless verification reads these).
  hoverLensIntensity: 0,
  cursorState: 'arrow',
  scrollHeld: false,
  // -100 BZ step 1: virtual scroll engine (STAGE_MINUS100_REA.md §1).
  // stage1Progress is t 0->1 over the 175vh segment (122.5vh mobile);
  // stage1Target is where the input wants t; stage1Active turns true
  // when the 1s entry hold releases. Later steps subscribe to t in
  // updateStage1() — single progress source.
  stage1Progress: 0,
  stage1Target: 0,
  stage1Active: false,
  // -100 BZ step 2: hands + camera state (headless verification).
  stage1HandsReady: false,
  stage1HandsError: '',
  // -100 BZ step 3: bg/fg state (headless verification).
  // -100 BZ step 4: sprite texts 2-4 dissolve progress (verification).
  collegeProgress: 0,
  landYouProgress: 0,
  aJobProgress: 0,
  stage1GardenReady: false,
  stage1GardenProgress: 0,
  stage1GodRaysOpacity: 0,
  stage1ClipProgress: 0,
  stage1CameraFov: 0,
  // -100 BZ step 5: portal/coins/petals state (verification).
  stage1Step5Ready: false,
  stage1PortalBurn: 0,
  stage1SwayX: 0,
  stage1SwayY: 0,
  stage1CameraRollDeg: 0,
  stage1CoinsVisible: false,
  stage1PetalEntry: 0,
  // -100 BZ step 6: chrome state (verification).
  chromeShown: false,
  rulerBz: 100,
  scrollPromptShown: false,
  // -100 BZ step 7: TAP HOLD boundary state (verification).
  tapHoldShown: false,
  tapHoldProgress: 0,
  tapHoldHolding: false,
  tapHoldComplete: false,
  // gate1to2 + stage2 (-75 BZ) state (verification). segment is
  // the active Zero segment id; gate1to2 is the shatter-phase
  // progress o 0->1 (the 3s ripple/hold before it is TAP HOLD);
  // stage2Progress/Target mirror stage1 over 250vh (175vh mobile).
  segment: 'gate0to1' as string,
  gate1to2: 0,
  stage2Progress: 0,
  stage2Target: 0,
  stage2Active: false,
  butProgress: 0,
  bullshitProgress: 0,
  stage2Intro: 0, // 0 idle, 1 But, 2 headline, 3 done
  stage2HandsReady: false,
  stage2HandsError: '',
  stage2ClipProgress: 0,
  stage2ShatterProgress: 0,
  stage2ShardsVisible: false,
  stage2ShardTextSizes: [] as number[],
  stage2ShardTextOffsets: [] as number[][],
  stage2ShardTextRenderOrder: 0,
  stage2Shard5BehindGlass: false,
  stage2Shard5BehindShard6Glass: false,
  stage2ShardLayerOrder: '',
  stage2NoiseOffset: [0, 0] as [number, number],
  // -50 BZ stage3 state (verification).
  gate3to4: 0,
  stage3Progress: 0,
  stage3Target: 0,
  stage3Active: false,
  stage3Ready: false,
  stage3Burn: 0,
  stage3TunnelReveal: 0,
  stage3CameraZ: 0,
  stage3CamBaseZ: 0,
  stage3CruiseO: 0,
  stage3CertOpacity: 0,
  stage3ShredProgress: 0,
  stage3HoldShown: false,
  stage3HoldProgress: 0,
  stage3SpriteProgress: [0,0,0,0,0,0,0,0,0] as number[],
  stage3FxReady: false,
  stage3NoiseOffset: [0, 0] as [number, number],
  stage3NoiseStrength: 1,
  stage3BgMix: 0,
  stage3BgDark: 0,
  stage3Vig: { t: 0, p: 0, centreY: 0.40, sigma: 0.32 },
  frostActive: false,
  // Step 2 hand state (headless verification reads these).
  handEntered: false,
  handReady: false,
  handPos: [0, 0, 0] as [number, number, number],
  handLean: 0,
  handFingertip: [0, 0, 0] as [number, number, number],
};
// Exposed for headless verification.
(window as unknown as { __underflowPage: typeof pageState }).__underflowPage = pageState;


export function fail(msg: string) {
  pageState.errors.push(msg);
  // eslint-disable-next-line no-console
  console.error('[underflow-page]', msg);
}

export function normalize(group: THREE.Group, targetRadius: number) {
  const box = new THREE.Box3().setFromObject(group);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  if (!sphere.radius || !Number.isFinite(sphere.radius)) return;
  const s = targetRadius / sphere.radius;
  group.scale.setScalar(s);
  const c = sphere.center.clone().multiplyScalar(s);
  group.position.sub(c);
}

// Crop a sub-rectangle out of a loaded atlas texture (u/v in 0..1, v measured
// from the BOTTOM of the texture as displayed — matches the headless atlas
// screenshots). Returns a cloned texture so each crop is independent.

