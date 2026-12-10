import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { $, BASE, fail, normalize, pageState } from './shared';

  // ---- gate1to2/stage2 (-75 BZ) hands + camera + shatter.
  // Bundle Lb/Kb/sx/Wb: human_hand_2.glb (HumanHandScene2, skin
  // blend cells human_hands.ktx2 frames [40,60,75,150,190,220,
  // 275,350,420,435,445], marks (f-40)/30/duration, UV cells
  // (0,1)(1,1)(2,1)(3,1)(0,2)(1,2)(2,2)(3,2)(0,3)(1,3)(2,3)
  // offset [x*.25,1-y*.25] scale [.25,-.25]), camera_2.glb,
  // stage2_glass-shatter.glb (98 meshes, Animation 300ch, scrub
  // min(s*1.2,1) in gate), glass_shards.glb (Gb, step 5).
  // Duration = max(hand 15.542, camera 16.333) = 16.333 (bundle
  // _setupMixer duration = max clip); scrub(progress) sets every
  // action time = progress*duration. Gate hand scrub 0 ->
  // 4.733s/duration; stage2 handProgress = gate + t*(1-gate)*.9
  // smoothed .15. Dedicated canvas/renderer like stage1Hands:
  // video bg z0 < this canvas z1 < headline z2 < fg z4.
  // Motion grammar: scroll/gate time own the clip (reversible);
  // camera lerp + finger idle + shard wobble are the only
  // time-based layers, so the frame lives at fixed t.
export function createStage2Hands(pointerNDC: THREE.Vector2) {
  const canvasEl = $('#zs-stage2-hands') as HTMLCanvasElement | null;
  const sceneH = new THREE.Scene();
  const cameraH = new THREE.PerspectiveCamera(
    window.innerWidth <= 768 ? 40 : 30,
    window.innerWidth / window.innerHeight, 0.1, 30,
  );
  cameraH.position.z = 0.5;
  sceneH.add(cameraH); // shards group parents to camera (Gb)
  let rendererH: THREE.WebGLRenderer | null = null;
  if (canvasEl) {
    try {
      rendererH = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: false, alpha: true });
      rendererH.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      rendererH.setSize(window.innerWidth, window.innerHeight);
      rendererH.setClearColor(0x000000, 0);
      rendererH.toneMapping = THREE.NoToneMapping;
      rendererH.outputColorSpace = THREE.SRGBColorSpace;
    } catch (e) {
      fail('stage2 hands WebGL unavailable: ' + String(e));
      canvasEl.style.display = 'none';
    }
  }
  const group = new THREE.Group();
  group.visible = false;
  sceneH.add(group);
  sceneH.add(new THREE.AmbientLight(0xffffff, 0.9));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
  keyLight.position.set(2, 3, 4);
  sceneH.add(keyLight);
  let ready = false;
  let shown = false;
  let snapCamera = true;
  let duration = 16.333;
  let gateHandProgress = 0;
  let handTarget = 0;
  let handSmoothed: number | null = null;
  let cameraLerp = 0.08;
  let rigInfluence = 1;
  let progressT = 0;
  let lastClipTime = -1;
  let idleWeight = 0;
  const mixersH: THREE.AnimationMixer[] = [];
  const actionsH: THREE.AnimationAction[] = [];
  let cameraRef: THREE.Object3D | null = null;
  let handMat: THREE.Material | null = null;
  let shatterGroup: THREE.Group | null = null;
  let shatterMat: THREE.ShaderMaterial | null = null;
  // GLASS-75 FIX: Zero shatterPass renders cells screen-space
  // with fallback camera fov35 pos(0,0,2) lookAt origin, NOT
  // through the animated stage2 camera. Separate scene keeps
  // cells static, centre clear, edges concentrated as authored.
  const shatterScene = new THREE.Scene();
  const shatterCamera = new THREE.PerspectiveCamera(
    35, window.innerWidth / window.innerHeight, 0.1, 30);
  shatterCamera.position.set(0, 0, 2);
  shatterCamera.lookAt(0, 0, 0);
  const handMeshes: THREE.Mesh[] = [];
  // Hand-mask cutout approximation: stencil-write the hand
  // silhouette, shatter cells test NotEqual (Zero composite
  // mask = shatter.a * (1 - handMask)).
  const handMaskMat = new THREE.MeshBasicMaterial({
    colorWrite: false, depthWrite: false, depthTest: false,
    side: THREE.FrontSide,
    stencilWrite: true, stencilRef: 1,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  const fgShardMeshes: THREE.Mesh[] = []; // fg panes EXCEPT Shard_06
  const shard6Meshes: THREE.Mesh[] = []; // Shard_06 (100% text) pane only
  const bgShardMeshes: THREE.Mesh[] = [];
  const overlayMeshes: THREE.Mesh[] = [];
  const behindOverlayMeshes: THREE.Mesh[] = []; // shard5 text: drawn between bg/other-fg composite and Shard_06-only composite
  // ---- GLASS REFRACTION PORT (Zero glassShardPass + fgPass
  // noise + shatterPass, code REA 2026-12-08): shard meshes
  // are hidden proxies writing a normal mask; the composite
  // refracts the live frame (video + hand in an RT) through
  // frost_normal, then asymmetric vignette, then per-pixel
  // white noise; stat overlays after composite; pure-black
  // shatter at half res last, hand-masked, no grain on cells.
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const liveRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true });
  liveRT.texture.colorSpace = THREE.SRGBColorSpace;
  // Intermediate composite target: pass 1 refracts bg + fg-except-
  // Shard_06 glass, shard5 (25 tabs) text is drawn into it, then
  // pass 2 refracts ONLY the Shard_06 (100%) pane over that text.
  const compRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true });
  compRT.texture.colorSpace = THREE.SRGBColorSpace;
  const maskRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true });
  const shatterRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  const handMaskRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  // 256x256 seeded white noise, Nearest, repeat, no mipmaps.
  const noiseData = new Uint8Array(256 * 256 * 4);
  let seed = 0x9e3779b9;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) % 256); };
  for (let i = 0; i < 256 * 256; i++) {
    const v = rnd();
    noiseData[i * 4] = v; noiseData[i * 4 + 1] = v; noiseData[i * 4 + 2] = v; noiseData[i * 4 + 3] = 255;
  }
  const noiseTex = new THREE.DataTexture(noiseData, 256, 256);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = noiseTex.minFilter = THREE.NearestFilter;
  noiseTex.generateMipmaps = false;
  noiseTex.needsUpdate = true;
  const frostFallback = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  frostFallback.needsUpdate = true;
  let frostNormalTex: THREE.Texture = frostFallback;
  let videoTex: THREE.VideoTexture | null = null;
  let bg2Tex: THREE.Texture | null = null;
  const bgUniforms = {
    tVideo: { value: null as THREE.Texture | null },
    tBg2: { value: null as THREE.Texture | null },
    uHasVideo: { value: 0 }, uBg2Mix: { value: 0 },
    uVideoCover: { value: new THREE.Vector2(1, 1) },
    uBg2Cover: { value: new THREE.Vector2(1, 1) },
  };
  const bgScene = new THREE.Scene();
  bgScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    uniforms: bgUniforms, depthTest: false, depthWrite: false,
    vertexShader: QUAD_VERT,
    fragmentShader: [
      'precision highp float; varying vec2 vUv;',
      'uniform sampler2D tVideo; uniform sampler2D tBg2;',
      'uniform float uHasVideo; uniform float uBg2Mix;',
      'uniform vec2 uVideoCover; uniform vec2 uBg2Cover;',
      'void main(){',
      '  vec3 col = mix(vec3(0.02,0.001,0.002), vec3(0.12,0.004,0.006), vUv.y);',
      '  if (uHasVideo > 0.5) col = texture2D(tVideo, (vUv - 0.5) * uVideoCover + 0.5).rgb;',
      '  if (uBg2Mix > 0.001) col = mix(col, texture2D(tBg2, (vUv - 0.5) * uBg2Cover + 0.5).rgb, uBg2Mix);',
      '  col = pow(max(col, vec3(0.0)), vec3(0.4545));', // ShaderMaterial: no auto sRGB encode into liveRT
      '  gl_FragColor = vec4(col, 1.0); }',
    ].join('\n'),
  })));
  const compUniforms = {
    tLive: { value: liveRT.texture }, tMask: { value: maskRT.texture },
    tFrost: { value: frostFallback as THREE.Texture }, tNoise: { value: noiseTex },
    uNoiseOffset: { value: new THREE.Vector2(0, 0) },
    uTexel: { value: new THREE.Vector2(1 / 1366, 1 / 768) },
    uFx: { value: 1 },
  };
  const compScene = new THREE.Scene();
  compScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    uniforms: compUniforms, depthTest: false, depthWrite: false,
    vertexShader: QUAD_VERT,
    fragmentShader: [
      'precision highp float; varying vec2 vUv;',
      'uniform sampler2D tLive; uniform sampler2D tMask;',
      'uniform sampler2D tFrost; uniform sampler2D tNoise;',
      'uniform vec2 uNoiseOffset; uniform vec2 uTexel; uniform float uFx;',
      'void main(){',
      '  vec3 col = texture2D(tLive, vUv).rgb;',
      '  vec4 m = texture2D(tMask, vUv);',
      '  if (m.r + m.g >= 0.01) {',
      '    vec2 nxy = m.rg * 2.0 - 1.0;',
      '    float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));',
      '    vec3 rm = texture2D(tFrost, m.ba * 3.0).rgb;',
      '    vec2 offset = nxy * 0.25 + (rm.rg - 0.5) * 0.3 * nxy;',
      '    vec3 glass;',
      '    glass.r = texture2D(tLive, vUv + offset * 0.85).r;',
      '    glass.g = texture2D(tLive, vUv + offset).g;',
      '    glass.b = texture2D(tLive, vUv + offset * 1.15).b;',
      '    float fres = 0.04 + 0.96 * pow(1.0 - nz, 10.0);',
      '    glass += vec3(0.92, 0.95, 1.0) * fres;',
      '    float dN = length(m.rg - texture2D(tMask, vUv + vec2(uTexel.x, 0.0)).rg)',
      '             + length(m.rg - texture2D(tMask, vUv + vec2(0.0, uTexel.y)).rg);',
      '    glass += vec3(1.0) * smoothstep(0.02, 0.15, dN) * 0.15;',
      '    col = mix(col, glass, 1.0);',
      '  }',
      // radialPull vignette approx: bottom corners 1, top .03,
      // topCenter 0, botCenter .35, centre alpha 0 sigma .25.
      '  vec2 pp = vUv * 2.0 - 1.0;',
      '  float radial = smoothstep(0.25, 1.35, length(pp * vec2(0.85, 1.0)));',
      '  float vig = clamp(radial * mix(1.0, 0.03, vUv.y) * mix(0.35, 1.0, abs(pp.x)), 0.0, 1.0) * uFx;',
      '  col = mix(col, vec3(0.0), vig);',
      '  float n = texture2D(tNoise, gl_FragCoord.xy * 0.00390625 + uNoiseOffset).r;',
      // Zero adds noise in LINEAR space before sRGB encode
      // (fgPass order: noise -> exposure -> ... -> linearToSRGB).
      // Adding +-0.02 after encode (previous) caps at +-5/255 and
      // reads invisible on the dark red curtain; in linear the
      // same 0.04 strength lands ~3-4x stronger in dark areas,
      // white dots over dark red like Zero. Pow roundtrip is
      // identity for the base colour, only noise is reshaped.
      '  vec3 lin = pow(max(col, vec3(0.0)), vec3(2.2));',
      '  lin += (n - 0.5) * 0.04 * uFx;',
      '  col = pow(max(lin, vec3(0.0)), vec3(0.4545));',
      '  gl_FragColor = vec4(col, 1.0); }',
    ].join('\n'),
  })));
  const shatterCompUniforms = {
    tShatter: { value: shatterRT.texture }, tHand: { value: handMaskRT.texture },
  };
  const shatterCompScene = new THREE.Scene();
  shatterCompScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    uniforms: shatterCompUniforms, depthTest: false, depthWrite: false,
    transparent: true,
    vertexShader: QUAD_VERT,
    fragmentShader: [
      'precision highp float; varying vec2 vUv;',
      'uniform sampler2D tShatter; uniform sampler2D tHand;',
      'void main(){',
      '  float mask = texture2D(tShatter, vUv).a * (1.0 - texture2D(tHand, vUv).r);',
      '  gl_FragColor = vec4(0.0, 0.0, 0.0, mask); }',
    ].join('\n'),
  })));
  // Normal-mask proxy: frag vec4(n.xy*.5+.5, fract(vUv)).
  const makeProxyMat = (depthTest: boolean) => new THREE.ShaderMaterial({
    depthTest, depthWrite: true, side: THREE.DoubleSide,
    vertexShader: [
      'varying vec3 vN; varying vec2 vUv;',
      'void main(){ vN = normalize(normalMatrix * normal); vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    ].join('\n'),
    fragmentShader: [
      'precision highp float; varying vec3 vN; varying vec2 vUv;',
      'void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;',
      '  gl_FragColor = vec4(n.xy * 0.5 + 0.5, fract(vUv)); }',
    ].join('\n'),
  });
  const proxyMatFg = makeProxyMat(false);
  const proxyMatBg = makeProxyMat(true);
  const occluderMat = new THREE.MeshBasicMaterial({
    colorWrite: false, depthWrite: true, depthTest: true, side: THREE.FrontSide,
  });
  const handWhiteMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, depthTest: false, depthWrite: false, side: THREE.FrontSide,
  });
  let rtW = 0; let rtH = 0;
  function ensureRTs() {
    if (!rendererH) return;
    const db = rendererH.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, Math.floor(db.x)); const h = Math.max(2, Math.floor(db.y));
    if (w === rtW && h === rtH) return;
    rtW = w; rtH = h;
    liveRT.setSize(w, h); compRT.setSize(w, h); maskRT.setSize(w, h);
    shatterRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    handMaskRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    compUniforms.uTexel.value.set(1 / w, 1 / h);
  }
  let shatterMixer: THREE.AnimationMixer | null = null;
  let shatterAction: THREE.AnimationAction | null = null;
  let shatterDuration = 8.333;
  let shardsGlbScene: THREE.Object3D | null = null;
  let spcTex: THREE.Texture | null = null;
  const skinUniforms = {
    uOffA: { value: new THREE.Vector2(0, 0.75) },
    uOffB: { value: new THREE.Vector2(0, 0.75) },
    uCellMix: { value: 0 },
  };
  // Skin blend cells (bundle Lb exact).
  const SKIN_FRAMES = [40, 60, 75, 150, 190, 220, 275, 350, 420, 435, 445];
  const SKIN_CELLS: [number, number][] = [
    [0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2],
    [2, 2], [3, 2], [0, 3], [1, 3], [2, 3],
  ];
  function applySkinBlend(p: number) {
    const marks = SKIN_FRAMES.map((f) => (f - 40) / 30 / duration);
    let a = 0; let b = 0; let mix = 0;
    if (p >= marks[marks.length - 1]) { a = b = marks.length - 1; }
    else {
      for (let i = 0; i < marks.length - 1; i++) {
        if (p >= marks[i] && p < marks[i + 1]) {
          a = i; b = i + 1;
          mix = (p - marks[i]) / (marks[i + 1] - marks[i]);
          break;
        }
      }
    }
    const off = (i: number) =>
      new THREE.Vector2(SKIN_CELLS[i][0] * 0.25, 1 - SKIN_CELLS[i][1] * 0.25);
    skinUniforms.uOffA.value.copy(off(a));
    skinUniforms.uOffB.value.copy(off(b));
    skinUniforms.uCellMix.value = mix;
  }
  const fingerBones: { bone: THREE.Object3D; amp: number; freq: number; phase: number }[] = [];
  const FINGER_ORDER = ['f_index', 'f_middle', 'f_ring', 'f_pinky', 'thumb'];
  function collectFingerBones(root: THREE.Object3D) {
    root.traverse((o: THREE.Object3D) => {
      const m = o.name.match(/DEF-(f_index|f_middle|f_ring|f_pinky|thumb)\.0([123])\.L/);
      if (!m) return;
      const finger = FINGER_ORDER.indexOf(m[1]);
      const joint = Number(m[2]) - 1;
      fingerBones.push({
        bone: o,
        amp: 0.00025 * [1, 0.6, 0.35][joint], // stage1 hands fix value
        freq: 0.5 * (1 + finger * 0.05),
        phase: finger * 1.3 + joint * 0.4,
      });
    });
  }
  const _refPos = new THREE.Vector3();
  const _refQuat = new THREE.Quaternion();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _forward = new THREE.Vector3();
  const _focal = new THREE.Vector3();
  const _savedPos = new THREE.Vector3();
  const _savedQuat = new THREE.Quaternion();
  const _lookMat = new THREE.Matrix4();
  let swayX = 0;
  let swayY = 0;
  const hv2 = (v: number, a: number, b: number) =>
    Math.min(1, Math.max(0, (v - a) / (b - a)));

  function applyHandProgress(p: number, dt: number) {
    pageState.stage2ClipProgress = p;
    const clipTime = p * duration;
    for (const action of actionsH) action.time = clipTime;
    for (const mixer of mixersH) mixer.update(0);
    applySkinBlend(p);
    const scrubbing = Math.abs(clipTime - lastClipTime) > 1e-5;
    lastClipTime = clipTime;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) idleWeight = 0;
    else {
      idleWeight = Math.min(1, Math.max(0,
        idleWeight + (scrubbing ? -3 : 3) * dt));
    }
    if (idleWeight > 0.001) {
      const now = performance.now() / 1000;
      for (const f of fingerBones) {
        f.bone.rotation.x +=
          Math.sin(now * Math.PI * 2 * f.freq + f.phase) * f.amp * idleWeight;
      }
    }
  }

  // Step 5: glass shards, bundle Gb exact config + Ub engine.
  // 7 foreground Shard_01..07 scale 1.275, start y=-.66-e*.22
  // z=-.8+dz, end y+2.64, rotation table r, xz table i, spcAtlas
  // overlays a/o (regions in 2500x? atlas px, rot flags); 9 BG
  // shards positions u, rotations d, scales f, y -+1.584/2,
  // endRotation [x+.25*c, y-.15, z+.25*c] c=+-1 alternating.
  // Ub: position lerp + quaternion slerp by scroll t, wobble
  // sin(t*f+p)*amp amp rand 4-12deg freq .15-.45, rig parallax
  // x/y -= rig*|z|*.15 (rig = mouse NDC smoothed; Zero rig
  // _currentX/Y). Group parents to camera (Kb: camera.add).
  // Shard material: Zero glassShardPass refraction (frosting
  // normal, .3) — DOM form transparent standard glass approx.
  type ShardCfg = {
    meshName: string;
    start: [number, number, number];
    end: [number, number, number];
    startRot: [number, number, number];
    endRot: [number, number, number];
    scale: number;
    overlay?: { region: { x: number; y: number; w: number; h: number; rot?: boolean };
                size: number; dx?: number; dy?: number; spin?: number; behindGlass?: boolean };
  };
  const shardsGroup = new THREE.Group();
  shardsGroup.visible = false;
  cameraH.add(shardsGroup);
  type ShardInst = {
    obj: THREE.Group;
    startPos: THREE.Vector3; endPos: THREE.Vector3;
    startQuat: THREE.Quaternion; endQuat: THREE.Quaternion;
    wobble: { ax: number; ay: number; az: number; fx: number; fy: number; fz: number;
              px: number; py: number; pz: number };
  };
  const shardInsts: ShardInst[] = [];
  let shardsScroll = 0;
  const shardsT0 = performance.now();
  const _sq1 = new THREE.Quaternion();
  const _sq2 = new THREE.Quaternion();
  const _se = new THREE.Euler();
  function buildShards() {
    if (!shardsGlbScene || shardInsts.length) return;
    const byName = new Map<string, THREE.Object3D>();
    shardsGlbScene.traverse((o) => { if (o.name) byName.set(o.name, o); });
    const cfgs: ShardCfg[] = [];
    const ROT: number[][] = [
      [.1, -.05, .15, .25, .2, -.4], [.05, .12, -.3, -.15, -.25, .5],
      [-.08, -.1, .45, .2, .15, -.6], [.12, .08, -.2, -.1, .3, .35],
      [-.05, -.15, .55, .18, -.2, -.45], [.15, .05, -.1, -.2, .1, .65],
      [-.1, .12, .35, .15, -.15, -.55],
    ];
    const XZ: number[][] = [
      [.02, .4], [-.06, -.08], [.08, -.15], [-.04, -.05],
      [.05, .2], [-.08, -.4], [.05, -.18],
    ];
    // User text +40% bigger; dx scaled 1/1.4 so the absolute
    // plane offset (dx*size*aspect) stays exactly as before.
    const OVER: { region: number; shard: number; size: number; dx?: number; dy?: number; spin?: number; behindGlass?: boolean }[] = [
      { region: 0, shard: 1, size: .04284, dx: -.10, dy: -.20, spin: 30 }, // user: 8 apps -15% smaller, down (reverse of earlier up)
      { region: 1, shard: 2, size: .1008 },
      { region: 2, shard: 3, size: .0945, dx: -.0714 },
      { region: 3, shard: 4, size: .112, spin: 20 },
      { region: 4, shard: 5, size: .0756, dx: .07, behindGlass: true }, // user: 25 tabs right slightly, text behind Shard_06 (100%) glass only
      { region: 5, shard: 6, size: .1344 },
    ];
    const REGIONS = [
      { x: 0, y: 0, w: 856, h: 381 }, { x: 881, y: 0, w: 860, h: 518 },
      { x: 1765, y: 0, w: 735, h: 283, rot: true },
      { x: 0, y: 699, w: 1024, h: 363 }, { x: 1042, y: 737, w: 952, h: 502 },
      { x: 563, y: 1073, w: 975, h: 370, rot: true },
    ];
    const overByShard = new Map(OVER.map((e) => [e.shard, e]));
    for (let e = 0; e < 7; e++) {
      const y = -0.66 - e * 0.22;
      const l = ROT[e];
      const [x, dz] = XZ[e];
      const f = overByShard.get(e + 1);
      cfgs.push({
        meshName: `Shard_0${e + 1}`,
        start: [x, y, -0.8 + dz], end: [x, y + 2.64, -0.8 + dz],
        startRot: [l[0], l[1], l[2]], endRot: [l[3], l[4], l[5]],
        scale: 1.275,
        overlay: f ? { region: REGIONS[f.region], size: f.size, dx: f.dx, dy: f.dy, spin: f.spin, behindGlass: f.behindGlass } : undefined,
      });
    }
    const BG_POS: number[][] = [
      [-.72, -.28, -1.8], [.64, -.2, -2], [-.95, -.28, -2.2],
      [.86, -.42, -1.9], [-.4, -.04, -2.45], [.36, -.62, -2.3],
      [-.6, -.56, -1.7], [.72, -.06, -2.55], [.06, -.12, -2.65],
    ];
    const BG_ROT: number[][] = [
      [.3, .4, .2], [-.25, .5, -.35], [.45, -.3, .6],
      [-.2, .35, .35], [.55, -.2, -.45], [-.4, .1, .65],
      [.35, -.5, -.55], [-.3, .45, .25], [.2, -.35, -.4],
    ];
    const BG_SCALE = [1.65, 1.4, 1.9, 1.5, 1.25, 1.75, 1.35, 1.2, 1.1];
    for (let e = 0; e < BG_POS.length; e++) {
      const [x, y, z] = BG_POS[e];
      const o = BG_ROT[e];
      const half = 1.584 / 2;
      const c = e % 2 ? 1 : -1;
      cfgs.push({
        meshName: `BG_Shard_${String(e + 1).padStart(2, '0')}`,
        start: [x, y - half, z], end: [x, y + half, z],
        startRot: [o[0], o[1], o[2]],
        endRot: [o[0] + 0.25 * c, o[1] - 0.15, o[2] + 0.25 * c],
        scale: BG_SCALE[e],
      });
    }
    // GLASS-75 FIX: Zero glassShardPass is a refraction
    // composite (tint white, fresnel .04+.96(1-nz)^10 added
    // as (.92,.95,1)*fresnel, white edge .15, frost .3,
    // dispersion .15) — NOT blue-tinted standard glass at
    // opacity .32 with pow5 emissive wash. Approx: near-clear
    // white glass, pow10 rim only, fg slightly denser than bg
    // (Zero bg shards occluded by hand, fg shards are not).
    // GLASS TEXTURE FIX (user: kaca belum ada texture-nya):
    // Zero glass is a refraction composite over a frost map
    // (uMapStrength .3, uv x3) + dispersion .15, so faces are
    // never flat clear. No RT here: procedural frost/noise in
    // shard-local space (patchy fbm + fine speckle + diagonal
    // sheen) injected into emissive, rim fresnel kept exact.
    // LAYER FIX (user: kaca di belakang hand belum di atas
    // semua): Zero fg shards are NOT occluded by the hand
    // (occluder depth only gates bg shards). Clone fg glass
    // still depth-tested against the hand's written depth, so
    // fg panes vanished where they crossed the hand. fg now
    // depthTest:false + renderOrder 3 = above hand always;
    // bg keeps depthTest (behind hand, Zero order) but denser
    // + frosted so it still reads over the red curtain.
    // Proxies only (Zero): real shard material is the
    // refraction composite; fg proxy ignores occluder depth,
    // bg proxy depth-tests against the hand occluder.
    let overlayMat: THREE.MeshBasicMaterial | null = null;
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const DEG = Math.PI / 180;
    for (let ci = 0; ci < cfgs.length; ci++) {
      const cfg = cfgs[ci];
      const isFg = ci < 7;
      const src = byName.get(cfg.meshName);
      if (!src) { fail(`glass_shards: mesh ${cfg.meshName} not found`); continue; }
      const inner = src.clone();
      inner.position.set(0, 0, 0);
      inner.rotation.set(0, 0, 0);
      inner.scale.set(1, 1, 1);
      const obj = new THREE.Group();
      obj.add(inner);
      obj.scale.setScalar(cfg.scale);
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
          mesh.material = isFg ? proxyMatFg : proxyMatBg;
          mesh.renderOrder = 1;
          (ci === 5 ? shard6Meshes : isFg ? fgShardMeshes : bgShardMeshes).push(mesh);
          mesh.frustumCulled = false;
        }
      });
      // spcAtlas overlay plane (Ub exact UV remap incl. rot).
      if (cfg.overlay && spcTex) {
        const img = spcTex.image as { width?: number; height?: number } | undefined;
        const iw = img?.width || 2500;
        const ih = img?.height || 2500;
        const s = cfg.overlay.region;
        const aspect = s.w / s.h;
        const hgt = cfg.overlay.size;
        const geo = new THREE.PlaneGeometry(hgt * aspect, hgt);
        const rot = !!s.rot;
        const tw = rot ? s.h : s.w;
        const th = rot ? s.w : s.h;
        const u0 = s.x / iw;
        const v0 = 1 - (s.y + th) / ih;
        const du = tw / iw;
        const dv = th / ih;
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          if (rot) uv.setXY(i, u0 + v * du, v0 + (1 - u) * dv);
          else uv.setXY(i, u0 + u * du, v0 + v * dv);
        }
        uv.needsUpdate = true;
        if (!overlayMat) {
          overlayMat = new THREE.MeshBasicMaterial({
            map: spcTex, transparent: true, depthWrite: false,
            depthTest: false, side: THREE.DoubleSide, toneMapped: false,
          });
        }
        const plane = new THREE.Mesh(geo, overlayMat);
        plane.scale.setScalar(1 / cfg.scale);
        // Zero Gb exact offset: [(dx||0)*size*(w/h),
        // (dy||0)*size, .02] in shard-local space (plane is
        // counter-scaled 1/1.275, position is NOT). Clone had
        // dx/scale (-.039/-.078), 10x/4.5x Zero's
        // -.0040/-.0175, pushing stat text off shard centre.
        plane.position.set(
          (cfg.overlay.dx || 0) * cfg.overlay.size * aspect,
          (cfg.overlay.dy || 0) * cfg.overlay.size, 0.02);
        // Shard5 (25 tabs) text sits behind the Shard_06 (100%)
        // pane specifically: drawn after the bg/other-fg glass
        // composite, before the Shard_06-only composite. Other
        // stat text above both composites.
        plane.renderOrder = cfg.overlay.behindGlass ? 1 : 10;
        (cfg.overlay.behindGlass ? behindOverlayMeshes : overlayMeshes).push(plane);
        if (cfg.overlay.spin) plane.rotation.z = cfg.overlay.spin * DEG;
        plane.frustumCulled = false;
        obj.add(plane);
      }
      const inst: ShardInst = {
        obj,
        startPos: new THREE.Vector3(...cfg.start),
        endPos: new THREE.Vector3(...cfg.end),
        startQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...cfg.startRot)),
        endQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...cfg.endRot)),
        wobble: {
          ax: rand(4 * DEG, 12 * DEG), ay: rand(4 * DEG, 12 * DEG),
          az: rand(4 * DEG, 12 * DEG),
          fx: rand(.15, .45), fy: rand(.15, .45), fz: rand(.15, .45),
          px: rand(0, Math.PI * 2), py: rand(0, Math.PI * 2),
          pz: rand(0, Math.PI * 2),
        },
      };
      obj.position.copy(inst.startPos);
      obj.quaternion.copy(inst.startQuat);
      shardInsts.push(inst);
      shardsGroup.add(obj);
    }
    pageState.stage2ShardsVisible = shardInsts.length > 0;
    pageState.stage2ShardTextSizes = OVER.map((e) => e.size);
    pageState.stage2ShardTextOffsets = OVER.map((e) => [e.dx || 0, e.dy || 0]);
    pageState.stage2ShardTextRenderOrder = 10;
    pageState.stage2Shard5BehindGlass = true;
    pageState.stage2Shard5BehindShard6Glass = true;
    pageState.stage2ShardLayerOrder =
      'bgGlass+fgGlassExclShard6 < shard5Text(25tabs) < shard6Glass(100%) < otherStatText';
  }
  function setShardsScroll(t: number) { shardsScroll = t; }
  function updateShards(_dt: number) {
    if (!shardInsts.length) return;
    shardsGroup.visible = shown;
    if (!shown) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const time = (performance.now() - shardsT0) * 0.001;
    for (const inst of shardInsts) {
      inst.obj.position.lerpVectors(inst.startPos, inst.endPos, shardsScroll);
      _sq1.slerpQuaternions(inst.startQuat, inst.endQuat, shardsScroll);
      if (!reduced) {
        const w = inst.wobble;
        _se.set(
          Math.sin(time * w.fx + w.px) * w.ax,
          Math.sin(time * w.fy + w.py) * w.ay,
          Math.sin(time * w.fz + w.pz) * w.az);
        _sq2.setFromEuler(_se);
        inst.obj.quaternion.multiplyQuaternions(_sq1, _sq2);
      } else {
        inst.obj.quaternion.copy(_sq1);
      }
      // Rig parallax |z|*.15 (Ub setCameraRig strength .15).
      if (!reduced) {
        const r = Math.abs(inst.obj.position.z) * 0.15;
        inst.obj.position.x += -swayX * r;
        inst.obj.position.y += -swayY * r;
      }
    }
  }

  return {
    async load(gltfLoader: GLTFLoader, manager: THREE.LoadingManager) {
      if (!rendererH || !canvasEl) return;
      const [hand, cameraGl, shatter, shards] = await Promise.all([
        gltfLoader.loadAsync(`${BASE}/models/human_hand_2.glb`),
        gltfLoader.loadAsync(`${BASE}/models/camera_2.glb`),
        gltfLoader.loadAsync(`${BASE}/models/stage2_glass-shatter.glb`),
        gltfLoader.loadAsync(`${BASE}/models/glass_shards.glb`),
      ]);
      shardsGlbScene = shards.scene;
      let handsTex: THREE.Texture | null = null;
      try {
        const ktx2 = new KTX2Loader(manager);
        ktx2.setTranscoderPath('/basis/');
        ktx2.detectSupport(rendererH);
        handsTex = await ktx2.loadAsync(`${BASE}/atlases/human_hands.ktx2`);
        handsTex.colorSpace = THREE.SRGBColorSpace;
      } catch (err) {
        pageState.stage2HandsError = 'human_hands.ktx2: ' + String(err);
        pageState.failed.push('stage2HumanHandsTex');
        fail('stage2 human_hands.ktx2 (fallback material): ' + String(err));
      }
      try {
        spcTex = await new THREE.TextureLoader(manager)
          .loadAsync(`${BASE}/atlases/shards-petals-coins.webp`);
        spcTex.flipY = false; // sample like the KTX2 (stage1 note)
        spcTex.colorSpace = THREE.SRGBColorSpace;
        // Zero Ub: texture.premultiplyAlpha=false before the
        // overlay material is built; max anisotropy keeps the
        // skewed stat glyphs crisp at grazing shard angles.
        spcTex.premultiplyAlpha = false;
        spcTex.anisotropy = rendererH.capabilities.getMaxAnisotropy();
      } catch (err) {
        pageState.failed.push('stage2SpcTex');
        fail('shards-petals-coins.webp: ' + String(err));
      }
      try {
        frostNormalTex = await new THREE.TextureLoader(manager)
          .loadAsync(`${BASE}/textures/frost_normal.webp`);
        frostNormalTex.wrapS = frostNormalTex.wrapT = THREE.RepeatWrapping;
        frostNormalTex.magFilter = frostNormalTex.minFilter = THREE.LinearFilter;
        frostNormalTex.generateMipmaps = false;
        frostNormalTex.colorSpace = THREE.NoColorSpace;
        compUniforms.tFrost.value = frostNormalTex;
      } catch (err) { fail('stage2 frost_normal.webp: ' + String(err)); }
      try {
        bg2Tex = await new THREE.TextureLoader(manager)
          .loadAsync(`${BASE}/textures/stage2_background2.webp`);
        bg2Tex.colorSpace = THREE.SRGBColorSpace;
        bgUniforms.tBg2.value = bg2Tex;
      } catch (err) { fail('stage2 background2: ' + String(err)); }
      // Human hand: same blend-shader form as stage1 (unlit,
      // premultiplied atlas unpremultiplied by mask cell
      // (.75,.25)), cell offsets driven by SKIN_CELLS.
      handMat = handsTex
        ? new THREE.MeshBasicMaterial({
            map: handsTex, transparent: true,
            depthWrite: true, depthTest: true,
            side: THREE.FrontSide, toneMapped: false,
          })
        : new THREE.MeshStandardMaterial({
            color: 0xe0aa84, roughness: 0.65, metalness: 0,
            transparent: true, side: THREE.DoubleSide,
          });
      handMat.onBeforeCompile = (shader: any) => {
        if (!handsTex) return;
        shader.uniforms.uOffA = skinUniforms.uOffA;
        shader.uniforms.uOffB = skinUniforms.uOffB;
        shader.uniforms.uCellMix = skinUniforms.uCellMix;
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <map_pars_fragment>',
            '#include <map_pars_fragment>\nuniform vec2 uOffA;\nuniform vec2 uOffB;\nuniform float uCellMix;',
          )
          .replace(
            '#include <map_fragment>',
            [
              'vec2 huv = vMapUv;',
              'vec4 cellA = texture2D(map, uOffA + vec2(0.25 * huv.x, -0.25 * huv.y));',
              'vec4 cellB = texture2D(map, uOffB + vec2(0.25 * huv.x, -0.25 * huv.y));',
              'vec4 sampledDiffuseColor = mix(cellA, cellB, uCellMix);',
              'float handMask = texture2D(map, vec2(0.75 + 0.25 * huv.x, 0.25 - 0.25 * huv.y)).g;',
              'vec3 skinRgb = clamp(sampledDiffuseColor.rgb / max(handMask, 0.18), 0.0, 1.0);',
              'diffuseColor *= vec4(skinRgb, sampledDiffuseColor.a * handMask);',
            ].join('\n'),
          );
      };
      hand.scene.traverse((o: THREE.Object3D) => {
        o.frustumCulled = false;
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
          mesh.material = handMat as THREE.Material;
          mesh.renderOrder = 2;
          handMeshes.push(mesh);
        }
      });
      cameraGl.scene.traverse((o: THREE.Object3D) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.visible = false;
        if ((o as THREE.Camera).isCamera || o.name === 'Camera') cameraRef = o;
      });
      if (!cameraRef) cameraRef = cameraGl.scene;
      group.add(hand.scene, cameraGl.scene);
      collectFingerBones(hand.scene);
      for (const gl of [hand, cameraGl]) {
        if (!gl.animations.length) continue;
        duration = Math.max(duration, gl.animations[0].duration);
        const mixer = new THREE.AnimationMixer(gl.scene);
        const action = mixer.clipAction(gl.animations[0]);
        action.play();
        action.paused = true;
        mixersH.push(mixer);
        actionsH.push(action);
      }
      // Shatter: Zero shatterPass renders the GLB with a fresnel
      // blend shader over the frame + hand mask; DOM form is
      // the same GLB in this canvas, glass material, opacity =
      // blend, scrubbed min(s*1.2,1) (approximation noted).
      // TAP HOLD FIX shatter visible: Zero shard fragment
      // outputs OPAQUE BLACK cells (REA 2.3/4.4) over the red
      // video. Clone pale glass standard material was
      // invisible against red/white. Dark basic cells crack
      // across the frame; opacity = blend.
      // GLASS TEXTURE FIX: Zero cells are opaque black in code,
      // but on screen they sit under fgPass noise .04 + grain
      // and read as textured broken glass, not flat silhouettes
      // (user: belum ada texture-nya). Same opaque black base +
      // procedural frost/noise texture: fbm cloud variation,
      // fine speckle, fresnel edge light (white-blue rim where
      // the pane turns), faint red-curtain reflection tint, and
      // animated micro-grain (uTime) so cells never look flat.
      // Pure black cells vec4(0,0,0,1), half-res RT composite
      // last (no grain/texture on cells, Zero shatterPass).
      shatterMat = new THREE.MeshBasicMaterial({
        color: 0x000000, transparent: false, depthWrite: true,
        side: THREE.DoubleSide,
      }) as unknown as THREE.ShaderMaterial;
      shatterGroup = new THREE.Group();
      shatterGroup.visible = false;
      shatter.scene.traverse((o: THREE.Object3D) => {
        o.frustumCulled = false;
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
          mesh.material = shatterMat as THREE.Material; mesh.renderOrder = 5;
        }
      });
      shatterGroup.add(shatter.scene);
      shatterScene.add(shatterGroup);
      if (shatter.animations.length) {
        shatterDuration = shatter.animations[0].duration;
        shatterMixer = new THREE.AnimationMixer(shatter.scene);
        shatterAction = shatterMixer.clipAction(shatter.animations[0]);
        shatterAction.play();
        shatterAction.paused = true;
      }
      buildShards();
      ready = true;
      pageState.stage2HandsReady = true;
      pageState.loaded.push('stage2Hands');
      applyHandProgress(0, 0);
    },
    // Gate shatter phase (bundle sx.update): hand scrub
    // 0 -> 4.733s/duration with a=min(1,elapsed/3/.85),
    // o=a<.3?a:.3+.7*(1-(1-(a-.3)/.7)^2); camera lerp factor
    // .08+.92*smoothstep(hv(o,.3,.85)); shatter scrub/blend.
    // HANDS FIX (2026-12-08, user: tangan ga bener): Zero's
    // gate runs 3s, so elapsed/3 IS its gate progress o. This
    // clone compresses the gate to .95s but kept elapsed/3,
    // so at gate complete a only reached .37 and the hand
    // landed at clip .127 instead of 4.733s/duration (.29):
    // the raised -75 hand sank behind the bottom bar and the
    // headline played over an empty curtain. Drive a from o
    // (same Zero ease shape, compressed clock): o=1 -> a=1 ->
    // hand fully raised; reverse o->0 scrubs it back to 0.
    setGate(o: number, _elapsed: number) {
      const a = Math.min(1, Math.max(0, o) / 0.85);
      const oo = a < 0.3 ? a : 0.3 + 0.7 * (1 - Math.pow(1 - (a - 0.3) / 0.7, 2));
      gateHandProgress = oo * (4.733333333333333 / duration);
      handTarget = gateHandProgress;
      handSmoothed = gateHandProgress;
      const t = hv2(o, 0.3, 0.85);
      cameraLerp = 0.08 + 0.92 * (t * t * (3 - 2 * t));
      const s = Math.max(0, (o - 0.15) / 0.85);
      const scrub = Math.min(s * 1.2, 1);
      const blend = Math.min(s * 5, 1);
      if (shatterGroup && shatterMat) {
        shatterGroup.visible = o > 0.001 && o < 0.999;
        // opaque textured overlay, not section fade
        void blend;
        if (shatterAction && shatterMixer) {
          shatterAction.time = scrub * shatterDuration;
          shatterMixer.update(0);
        }
      }
      if (ready) applyHandProgress(gateHandProgress, 0);
    },
    // Stage2 scrub (bundle Wb.scrub): handProgress = gate +
    // t*(1-gate)*.9, smoothed += (target-smoothed)*.15;
    // t>=.85 hands opacity 1-r, rig influence 1-r (r=hv(t,.85,1)).
    setProgress(t: number) {
      progressT = t;
      cameraLerp = 0.08; // bundle CAMERA_LERP in stage2 update
      handTarget = gateHandProgress + t * (1 - gateHandProgress) * 0.9;
      if (handSmoothed === null) handSmoothed = handTarget;
      const r = hv2(t, 0.85, 1);
      rigInfluence = 1 - r;
      if (handMat) {
        handMat.transparent = true;
        handMat.opacity = 1 - r;
      }
      setShardsScroll(t);
    },
    show() {
      shown = true;
      snapCamera = true;
      group.visible = ready;
    },
    hide() {
      shown = false;
      group.visible = false;
      shardsGroup.visible = false;
      if (shatterGroup) shatterGroup.visible = false;
    },
    resize() {
      cameraH.fov = window.innerWidth <= 768 ? 40 : 30;
      cameraH.aspect = window.innerWidth / window.innerHeight;
      cameraH.updateProjectionMatrix();
      shatterCamera.aspect = window.innerWidth / window.innerHeight;
      shatterCamera.updateProjectionMatrix();
      rendererH?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      rendererH?.setSize(window.innerWidth, window.innerHeight);
    },
    update(dt: number) {
      if (!ready || !shown || !rendererH) return;
      group.visible = ready;
      // Smoothing per frame (Zero: per scrub call from its
      // scroll manager, ~per frame while scrolling).
      if (handSmoothed === null) handSmoothed = handTarget;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      handSmoothed = reduced
        ? handTarget
        : handSmoothed + (handTarget - handSmoothed) * 0.15;
      applyHandProgress(handSmoothed, dt);
      if (cameraRef) {
        cameraRef.updateWorldMatrix(true, false);
        cameraRef.getWorldPosition(_refPos);
        cameraRef.getWorldQuaternion(_refQuat);
        if (snapCamera) {
          cameraH.position.copy(_refPos);
          cameraH.quaternion.copy(_refQuat);
          snapCamera = false;
        } else {
          cameraH.position.lerp(_refPos, cameraLerp);
          cameraH.quaternion.slerp(_refQuat, cameraLerp);
        }
      }
      // Rig sway: save/offset/restore, local-up lookAt (stage1
      // rotation fix), amplitude x rigInfluence (t>=.85 fade).
      _savedPos.copy(cameraH.position);
      _savedQuat.copy(cameraH.quaternion);
      if (!reduced && rigInfluence > 0.001) {
        const k = 1 - Math.exp(-dt / 0.12);
        swayX += (pointerNDC.x - swayX) * k;
        swayY += (pointerNDC.y - swayY) * k;
        _forward.set(0, 0, -1).applyQuaternion(_savedQuat);
        _focal.copy(_savedPos).add(_forward);
        _right.set(1, 0, 0).applyQuaternion(_savedQuat);
        _up.set(0, 1, 0).applyQuaternion(_savedQuat);
        cameraH.position
          .addScaledVector(_right, swayX * 0.18 * rigInfluence)
          .addScaledVector(_up, swayY * 0.18 * rigInfluence);
        _lookMat.lookAt(cameraH.position, _focal, _up);
        cameraH.quaternion.setFromRotationMatrix(_lookMat);
      } else { swayX = 0; swayY = 0; }
      updateShards(dt);
      ensureRTs();
      // Video/bg2 into live frame (cover-fit uniforms).
      const videoEl = document.querySelector('#zs-stage2-video') as HTMLVideoElement | null;
      if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        if (!videoTex) {
          videoTex = new THREE.VideoTexture(videoEl);
          videoTex.colorSpace = THREE.SRGBColorSpace;
          bgUniforms.tVideo.value = videoTex;
        }
        const va = videoEl.videoWidth / videoEl.videoHeight;
        const sa = window.innerWidth / window.innerHeight;
        if (va > sa) bgUniforms.uVideoCover.value.set(sa / va, 1);
        else bgUniforms.uVideoCover.value.set(1, va / sa);
        bgUniforms.uHasVideo.value = (!videoEl.paused || videoEl.currentTime > 0) ? 1 : 0;
      }
      const bg2El = document.querySelector('#zs-stage2-bg2') as HTMLImageElement | null;
      if (bg2Tex && bg2El) {
        bgUniforms.uBg2Mix.value = parseFloat(bg2El.style.opacity || '0') || 0;
        const img = bg2Tex.image as { width?: number; height?: number };
        if (img?.width && img?.height) {
          const va = img.width / img.height;
          const sa = window.innerWidth / window.innerHeight;
          if (va > sa) bgUniforms.uBg2Cover.value.set(sa / va, 1);
          else bgUniforms.uBg2Cover.value.set(1, va / sa);
        }
      }
      const setShardVis = (fg: boolean, bg: boolean, over: boolean, behind = false, six = false) => {
        for (const m of fgShardMeshes) m.visible = fg;
        for (const m of shard6Meshes) m.visible = six;
        for (const m of bgShardMeshes) m.visible = bg;
        for (const m of overlayMeshes) m.visible = over;
        for (const m of behindOverlayMeshes) m.visible = behind;
      };
      // 1. Live frame: curtain video/bg2 + hand (shards hidden).
      shardsGroup.visible = false;
      group.visible = ready;
      rendererH.setRenderTarget(liveRT);
      rendererH.autoClear = true;
      rendererH.setClearColor(0x000000, 1);
      rendererH.render(bgScene, quadCam);
      rendererH.autoClear = false;
      rendererH.clearDepth();
      rendererH.render(sceneH, cameraH);
      // 2. Normal mask A: hand occluder depth, bg proxies, fg
      // proxies EXCEPT Shard_06. Shard5 text is NOT in liveRT:
      // user clarified it must sit behind the Shard_06 (100%)
      // pane, not behind the bg glass.
      rendererH.setRenderTarget(maskRT);
      rendererH.autoClear = true;
      rendererH.setClearColor(0x000000, 0);
      rendererH.render(new THREE.Scene(), quadCam);
      rendererH.autoClear = false;
      for (const m of handMeshes) m.material = occluderMat;
      rendererH.render(sceneH, cameraH);
      for (const m of handMeshes) m.material = handMat as THREE.Material;
      group.visible = false;
      shardsGroup.visible = true;
      setShardVis(false, true, false);
      rendererH.render(sceneH, cameraH);
      setShardVis(true, false, false);
      rendererH.clearDepth();
      rendererH.render(sceneH, cameraH);
      // 3a. Composite pass 1 (bg + fg-except-Shard_06 glass, no
      // vignette/noise yet) into compRT.
      compUniforms.tLive.value = liveRT.texture;
      compUniforms.uFx.value = 0;
      rendererH.setRenderTarget(compRT);
      rendererH.autoClear = true;
      rendererH.setClearColor(0x000000, 0);
      rendererH.render(compScene, quadCam);
      // 3b. Shard5 (25 tabs) text into compRT: above bg/other-fg
      // glass, still under the Shard_06 pane.
      rendererH.autoClear = false;
      group.visible = false;
      shardsGroup.visible = true;
      setShardVis(false, false, false, true, false);
      rendererH.render(sceneH, cameraH);
      // 3c. Normal mask B: Shard_06 pane only.
      rendererH.setRenderTarget(maskRT);
      rendererH.autoClear = true;
      rendererH.setClearColor(0x000000, 0);
      rendererH.render(new THREE.Scene(), quadCam);
      rendererH.autoClear = false;
      setShardVis(false, false, false, false, true);
      rendererH.render(sceneH, cameraH);
      shardsGroup.visible = false;
      // 3d. Composite pass 2: Shard_06 glass refraction over the
      // 25 tabs text, then vignette -> noise (uFx 1, once only).
      if (!reduced) {
        const frame = Math.floor(performance.now() / 1000 * 60);
        compUniforms.uNoiseOffset.value.set(
          (frame * 0.7548776662) % 1, (frame * 0.5698402909) % 1);
        pageState.stage2NoiseOffset = [
          compUniforms.uNoiseOffset.value.x,
          compUniforms.uNoiseOffset.value.y];
      }
      compUniforms.tLive.value = compRT.texture;
      compUniforms.uFx.value = 1;
      rendererH.setRenderTarget(null);
      rendererH.autoClear = true;
      rendererH.setClearColor(0x000000, 0);
      rendererH.render(compScene, quadCam);
      compUniforms.tLive.value = liveRT.texture;
      // 4. Other stat overlays after both composites (depth off).
      // shardsGroup was hidden for composite pass 2; without
      // re-showing it the parent culls all five overlay planes
      // (only shard5 text, baked into compRT, survived).
      rendererH.autoClear = false;
      rendererH.clearDepth();
      shardsGroup.visible = true;
      setShardVis(false, false, true);
      rendererH.render(sceneH, cameraH);
      setShardVis(true, true, true, true, true);
      group.visible = ready;
      shardsGroup.visible = shown;
      // 5. Shatter last: half-res black cells, hand-masked.
      if (shatterGroup && shatterGroup.visible) {
        rendererH.setRenderTarget(shatterRT);
        rendererH.autoClear = true;
        rendererH.setClearColor(0x000000, 0);
        rendererH.render(shatterScene, shatterCamera);
        rendererH.setRenderTarget(handMaskRT);
        rendererH.setClearColor(0x000000, 0);
        shardsGroup.visible = false;
        for (const m of handMeshes) m.material = handWhiteMat;
        rendererH.render(sceneH, cameraH);
        for (const m of handMeshes) m.material = handMat as THREE.Material;
        shardsGroup.visible = shown;
        rendererH.setRenderTarget(null);
        rendererH.autoClear = false;
        rendererH.render(shatterCompScene, quadCam);
      }
      rendererH.autoClear = true;
      rendererH.setRenderTarget(null);
      cameraH.position.copy(_savedPos);
      cameraH.quaternion.copy(_savedQuat);
    },
  };
}

