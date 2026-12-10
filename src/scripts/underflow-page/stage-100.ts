import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { $, BASE, fail, normalize, pageState } from './shared';

  // ---- -100 BZ STEP 2: hands + camera (STAGE_MINUS100_REA.md §2/§2.1/§2.6).
  // Three GLBs, one shared 18.567s timeline: fancy_hand_2.glb (green,
  // matcap), human_hand_1.glb (skin, human_hands.ktx2 blend cells),
  // camera_1.glb (animated camera node; its GLB yfov is NOT used).
  // Stage1 scroll scrubs clip 0 -> 70% (scrub(hv(t,.01,1) x .7)); the
  // remaining 30% is TAP HOLD territory (step 7, built).
  // Dedicated renderer/canvas inside the believed section: mint bg
  // (CSS, step 3 replaces it) < hands canvas z0 < sprite wrap z1 <
  // fg vignette z2 < Hover Lens z20 < XP pill z22 — text over 3D like
  // Zero's textPass, lens dodges hands+text, HUD undodged. Renderer
  // per REA: antialias false, alpha true, clear alpha 0, no tone
  // mapping, sRGB out, NO lights/fog/scene background (matcap/unlit).
  // Motion grammar (motionmaxxing): the scroll IS the animation —
  // clip time is a pure function of t (reversible, no autoplay);
  // camera lerp .08 and finger idle are the only time-based layers,
  // so the hands never sit perfectly still at fixed scroll.
export function createStage1Hands(pointerNDC: THREE.Vector2) {
  const canvasEl = $('#zs-stage1-hands') as HTMLCanvasElement | null;
  const sceneH = new THREE.Scene();
  const cameraH = new THREE.PerspectiveCamera(
    window.innerWidth <= 768 ? 40 : 30,
    window.innerWidth / window.innerHeight, 0.1, 30,
  );
  cameraH.position.z = 0.5; // REA initial z, then cameraRef drives
  pageState.stage1CameraFov = cameraH.fov;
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
      fail('stage1 hands WebGL unavailable: ' + String(e));
      canvasEl.style.display = 'none';
    }
  }
  const group = new THREE.Group();
  group.visible = false;
  sceneH.add(group);
  const CLIP_DURATION = 18.567; // REA; real clip duration read on load
  let clipDuration = CLIP_DURATION;
  let ready = false;
  let shown = false;
  let snapCamera = true;
  let progressT = 0;
  // Step 7: TAP HOLD progress 0->1 drives clip .7->1 + ripple.
  let holdProgress = 0;
  const rippleUniforms = {
    uRippleIntensity: { value: 0 },
    uRippleTime: { value: 0 },
  };
  let lastClipTime = -1;
  let idleWeight = 0;
  const mixersH: THREE.AnimationMixer[] = [];
  const actionsH: THREE.AnimationAction[] = [];
  let cameraRef: THREE.Object3D | null = null;
  const humanUniforms = {
    uCellA: { value: 0 },
    uCellB: { value: 0 },
    uCellMix: { value: 0 },
  };
  // Finger idle (REA §2.1): sine X wobble amp .0007 x joint weight
  // (1/.6/.35 proximal->distal), freq .5Hz x (1+finger*.05), phase
  // finger*1.3 + joint*.4; weight fades in rate 3/s when scrub
  // stops, out rate 3/s while scrubbing.
  const fingerBones: { bone: THREE.Object3D; amp: number; freq: number; phase: number }[] = [];
  const FINGER_ORDER = ['f_index', 'f_middle', 'f_ring', 'f_pinky', 'thumb'];
  function collectFingerBones(root: THREE.Object3D) {
    root.traverse((o: THREE.Object3D) => {
      const m = o.name.match(/DEF-(f_index|f_middle|f_ring|f_pinky|thumb)\.0([123])\.L/);
      if (!m) return;
      const finger = FINGER_ORDER.indexOf(m[1]);
      const joint = Number(m[2]) - 1; // 0 proximal .. 2 distal
      fingerBones.push({
        bone: o,
        amp: 0.00025 * [1, 0.6, 0.35][joint], // HANDS FIX: .0007 read as droop/merge at rest
        freq: 0.5 * (1 + finger * 0.05),
        phase: finger * 1.3 + joint * 0.4,
      });
    });
  }
  // Human skin cells (REA §2.1): human_hands.ktx2 row 0, four cells
  // offset (0/.25/.5/.75, 1) scale (.25,-.25), crossfaded at clip
  // frames [216,340,405,435] @30fps = clip progress
  // [.388,.611,.727,.781]. Blend runs BETWEEN keyframes: cell 0
  // pure before .388, 0->1 across .388-.611, 1->2 across
  // .611-.727, 2->3 across .727-.781 (gate territory), 3 after.
  // Stage1 reaches clip .7, so late stage1 sits in the 1->2 blend.
  function applyCellBlend(clipProgress: number) {
    const marks = [0.388, 0.611, 0.727, 0.781];
    let a = 0; let b = 0; let mix = 0;
    if (clipProgress >= marks[3]) { a = 3; b = 3; }
    else {
      for (let i = 0; i < 3; i++) {
        if (clipProgress >= marks[i] && clipProgress < marks[i + 1]) {
          a = i; b = i + 1;
          mix = (clipProgress - marks[i]) / (marks[i + 1] - marks[i]);
          break;
        }
      }
    }
    humanUniforms.uCellA.value = a;
    humanUniforms.uCellB.value = b;
    humanUniforms.uCellMix.value = mix;
  }
  const _refPos = new THREE.Vector3();
  const _refQuat = new THREE.Quaternion();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _forward = new THREE.Vector3();
  const _focal = new THREE.Vector3();
  let swayX = 0;
  let swayY = 0;
  const _savedPos = new THREE.Vector3();
  const _savedQuat = new THREE.Quaternion();
  const _lookMat = new THREE.Matrix4();

  // ---- -100 BZ STEP 5: portal + coins + petals
  // (STAGE_MINUS100_REA.md §2.2/§2.3/§2.4). Same scene/camera as
  // hands (z1 canvas) so camera scrub, lens dodge and layering
  // stay correct: bg z0 < hands+portal+coins+petals z1 < sprites
  // z2 < fg z4/z5 < Hover Lens z20 < XP z22.
  // Motion grammar (motionmaxxing): scroll t owns entry/exit
  // windows (reversible, interrupt-safe); idle orbit/tumble/drift
  // is the only time-based layer, so the frame lives at fixed t.
  let greenMesh: THREE.Object3D | null = null;
  let portalMat: THREE.ShaderMaterial | null = null;
  let portalMesh: THREE.Mesh | null = null;
  const coinRing = new THREE.Group();
  coinRing.visible = false;
  sceneH.add(coinRing);
  const COIN_RIM = [0xe9e9b5,0xe9e9a6,0xefefbd,0xefefae,0xe8e3a6,0xece0a3,0xede6a5,0xf0e9b8];
  const COIN_RECT_X = [0,171,986,1157,1327,1498,1669,1840];
  const coins: { mesh: THREE.Mesh; frac: number; from: number; to: number; start: number; spin: number }[] = [];
  let petalMat: THREE.ShaderMaterial | null = null;
  let petalMesh: THREE.Mesh | null = null;
  let petalSwirlTime = 0;
  let step5Time = 0;
  let prevT5 = 0;
  let scrollVel5 = 0;
  const _handPos = new THREE.Vector3();
  const _fwd5 = new THREE.Vector3();
  const hv5 = (v: number, a: number, b: number) =>
    Math.min(1, Math.max(0, (v - a) / (b - a)));
  // Elastic-out LUT verbatim Zero bundle (Ey/Ty): 129-entry
  // table, wy[0]=0 / wy[128]=1 pinned, interior
  // 2^(-8n)*sin((n-.9/4)*2pi/.9)+1, linear interp. The raw
  // formula alone is .293 at n=0 — an entry pop the LUT avoids.
  // Used for BOTH entry and exit (Zero animates fraction with
  // Ty either direction).
  const elasticLut5 = new Float32Array(129);
  elasticLut5[0] = 0; elasticLut5[128] = 1;
  for (let i = 1; i < 128; i++) {
    const n = i / 128;
    elasticLut5[i] = Math.pow(2, -8 * n) *
      Math.sin((n - 0.9 / 4) * (Math.PI * 2) / 0.9) + 1;
  }
  const elasticOut5 = (n: number) => {
    if (n <= 0) return 0;
    if (n >= 1) return 1;
    const x = n * 128, i = x | 0, f = x - i;
    return elasticLut5[i] + (elasticLut5[i + 1] - elasticLut5[i]) * f;
  };

  function buildStep5(atlas: THREE.Texture, fancyScene: THREE.Object3D) {
    fancyScene.traverse((o: THREE.Object3D) => {
      if (!greenMesh && (o as THREE.Mesh).isMesh) greenMesh = o;
    });
    atlas.colorSpace = THREE.SRGBColorSpace;
    // Portal (§2.4): circle r=.5/64seg at (.5643,.947,.4),
    // rotation.y=pi/2, scale 1.5, burn-dissolve in2out, ember
    // #A6FFD5 tip white, char #86FFB4, burnScale 4 fbm,
    // charWidth .18, vertex wave amp .008 freq 8. Texture is
    // procedural white (REA 1x1 whiteTex) — colour is shader.
    // TRANSITION FIX: portal shader ported VERBATIM from Zero
    // bundle xb()/bb/yb (offset ~892,947). Previous clone shader
    // was invented: additive blending, alpha .10-.52, front=
    // burn*1.25 — a weak transparent glow the hand showed
    // through. Zero: NORMAL blending, depthWrite+depthTest,
    // 1x1 white texture, opaque disc (alpha=edgeFade~1) that
    // OCCLUDES the hand behind it; burn eats centre->out,
    // threshold=burn*1.5, burnMap=dist*.5+fbm*.5, char/ember
    // band at the front, ember flicker vnoise*10+.5. That
    // opaque white disc IS the "portal glow alone" beat.
    const whiteTex = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]), 1, 1);
    whiteTex.needsUpdate = true;
    portalMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: true, depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTexture: { value: whiteTex },
        uBurnProgress: { value: 0 },
        uBurnScale: { value: 4 },
        uEmberWidth: { value: 0.025 },
        uCharWidth: { value: 0.18 },
        uBurnDirection: { value: 0 }, // in2out
        uAspect: { value: 1 },
        uEmberColor: { value: new THREE.Vector3(0.651, 1, 0.835) },
        uEmberTip: { value: new THREE.Vector3(1, 1, 1) },
        uCharColor: { value: new THREE.Vector3(0.525, 1, 0.706) },
        uSeed: { value: 0 },
        uBurnDelay: { value: 0 },
        uBurnSpeed: { value: 1 },
        uTime: { value: 0 },
        uWaveAmp: { value: 0.008 },
        uWaveFreq: { value: 8 },
        uTexOffset: { value: new THREE.Vector2(0, 0) },
        uTexScale: { value: new THREE.Vector2(1, 1) },
        uTexRotate: { value: 0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uSeed;
        uniform float uWaveAmp;
        uniform float uWaveFreq;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float wave = sin(uv.x * uWaveFreq + uTime * 2.0 + uSeed * 6.283) * uWaveAmp;
          wave += sin(uv.y * uWaveFreq * 0.7 + uTime * 1.5 + uSeed * 3.7) * uWaveAmp * 0.5;
          pos.z += wave;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uTexture;
        uniform float uBurnProgress;
        uniform float uBurnScale;
        uniform float uEmberWidth;
        uniform float uCharWidth;
        uniform float uBurnDirection;
        uniform float uAspect;
        uniform vec3 uEmberColor;
        uniform vec3 uEmberTip;
        uniform vec3 uCharColor;
        uniform float uSeed;
        uniform float uBurnDelay;
        uniform float uBurnSpeed;
        uniform float uTime;
        uniform vec2 uTexOffset;
        uniform vec2 uTexScale;
        uniform float uTexRotate;
        varying vec2 vUv;
        float hash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.zyx + 31.32);
          return fract((p3.x + p3.y) * p3.z);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }
        float fbm(vec2 p) {
          float value = 0.0;
          float amplitude = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 3; i++) {
            value += amplitude * vnoise(p);
            p = rot * p * 2.0;
            amplitude *= 0.5;
          }
          return value;
        }
        void main() {
          vec2 centeredUv = vUv - 0.5;
          centeredUv.x *= uAspect;
          float edgeDist = 1.0 - clamp(length(centeredUv) * 2.0 / uAspect, 0.0, 1.0);
          float distField = mix(1.0 - edgeDist, edgeDist, uBurnDirection);
          float localProgress = clamp((uBurnProgress - uBurnDelay) / (1.0 - uBurnDelay) * uBurnSpeed, 0.0, 1.0);
          float threshold = localProgress * 1.5;
          if (distField * 0.5 + 0.5 < threshold) discard;
          vec2 mUv = (uTexRotate > 0.5) ? vec2(vUv.y, 1.0 - vUv.x) : vUv;
          mUv = mUv * uTexScale + uTexOffset;
          vec4 texColor = texture2D(uTexture, mUv);
          vec3 baseRGB = texColor.rgb;
          float baseAlpha = texColor.a;
          vec2 noiseUv = vec2(vUv.x * uAspect, vUv.y) * uBurnScale;
          float noise = fbm(noiseUv + uSeed * 73.156);
          float noiseDetail = fbm(noiseUv * 0.8 + uSeed * 73.156 + 50.0);
          float combinedNoise = noise * 0.65 + noiseDetail * 0.35;
          float burnMap = distField * 0.5 + combinedNoise * 0.5;
          float edge = burnMap - threshold;
          if (edge < 0.0) discard;
          float charFactor = 1.0 - smoothstep(0.0, uCharWidth, edge);
          float emberFactor = 1.0 - smoothstep(0.0, uEmberWidth, edge);
          vec3 emberColor = mix(uEmberColor, uEmberTip, emberFactor);
          float flicker = vnoise(noiseUv * 0.8 + uTime * 2.5) * 10.0 + 0.5;
          emberColor *= flicker;
          float edgeFade = smoothstep(0.0, uEmberWidth, edge);
          vec3 finalRGB = mix(baseRGB, uCharColor, charFactor);
          finalRGB += emberColor * emberFactor;
          gl_FragColor = vec4(finalRGB, baseAlpha * edgeFade);
          #include <colorspace_fragment>
        }`,
    });
    portalMesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), portalMat);
    portalMesh.position.set(0.5643, 0.947, 0.4);
    portalMesh.rotation.y = Math.PI / 2;
    portalMesh.scale.setScalar(1.5);
    portalMesh.frustumCulled = false;
    portalMesh.renderOrder = -1; // behind hands, hand emerges through it
    sceneH.add(portalMesh);

    // Coins (§2.2): 8, cylinder r=.03 h=.005 24seg, face = logo
    // cell 171x171 at y=1877 in shards-petals-coins.ktx2, rim
    // pale golds, toneMapped false, transparent faces.
    const coinGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.005, 24);
    for (let i = 0; i < 8; i++) {
      const faceTex = atlas.clone();
      faceTex.repeat.set(171 / 2048, 171 / 2048);
      faceTex.offset.set(COIN_RECT_X[i] / 2048, 1 - (1877 + 171) / 2048);
      faceTex.wrapS = THREE.ClampToEdgeWrapping;
      faceTex.wrapT = THREE.ClampToEdgeWrapping;
      faceTex.needsUpdate = true;
      // Zero face material: FrontSide (default). DoubleSide let
      // the back cap ghost mirrored through the transparent
      // front cap. Both caps share this material like Zero
      // [rim, face, face]; cylinder cap UVs present the logo
      // upright on the cap facing camera.
      const face = new THREE.MeshBasicMaterial({
        map: faceTex, transparent: true, toneMapped: false,
      });
      const rim = new THREE.MeshBasicMaterial({
        color: COIN_RIM[i], toneMapped: false,
      });
      const mesh = new THREE.Mesh(coinGeo, [rim, face, face]);
      mesh.frustumCulled = false;
      mesh.visible = false;
      // Zero coin orientation (bundle Ey._buildRing):
      // rotation.z = pi/2, selfSpinAngle random, position in
      // XZ ring plane. Clone had rotation.x=pi/2 + XY ring:
      // cylinder axis stayed locked to camera Z under spin.y,
      // so coins pinwheeled flat facing camera, logos rotating
      // in-plane, never flipping edge-on like Zero.
      mesh.rotation.z = Math.PI / 2;
      mesh.scale.setScalar(0.1);
      coinRing.add(mesh);
      coins.push({ mesh, frac: 0, from: 0, to: 0, start: -10,
        spin: Math.random() * Math.PI * 2 });
    }
    coinRing.rotation.z = Math.PI / 2;

    // Petals (§2.3) — VERBATIM port of Zero bundle class tb
    // (offset ~874,354; constants Dy..Yy, shaders $y/eb).
    // Previous clone guessed the atlas crop as an 8x2 grid of
    // 256x311 cells at y=1243: rects 0-7 sampled x=0..1792
    // across shard/logo areas, so petals showed wrong crops
    // and neighbour bleed. Exact Zero rects (x,y,w,h) below:
    // two 256-wide columns at x=0/256 (y 1249/1483/1560, one
    // 256x234) plus a 4x2 block at x=986..1754, y=1243/1560.
    // Also fixed vs clone: scale was x0.7 (30% too small),
    // entry stagger denominator, swirl used uTime*ease (angle
    // sensitivity grows with idle time — Zero CPU-integrates
    // uSwirlTime), fake fresnel abs(sin(tumble)), entry opacity
    // fade (Zero slides in only), fade on x/y only (Zero all
    // axes), no velocity jitter/z drift, no vertex wave,
    // brightness/saturation phase factors, and the group
    // copied camera quaternion (Zero pins position only,
    // identity rotation).
    const PETAL_RECTS: [number, number, number, number][] = [
      [0, 1249, 256, 234], [256, 1249, 256, 311],
      [0, 1483, 256, 311], [256, 1560, 256, 311],
      [986, 1243, 256, 311], [1242, 1243, 256, 311],
      [1498, 1243, 256, 311], [1754, 1243, 256, 311],
      [986, 1560, 256, 311], [1242, 1560, 256, 311],
      [1498, 1560, 256, 311], [1754, 1560, 256, 311],
    ].map(([x, y, w, h]) => [x / 2048, 1 - (y + h) / 2048, w / 2048, h / 2048]);
    const base = new THREE.PlaneGeometry(1, 1, 6, 3);
    const basePos = base.getAttribute('position');
    for (let vi = 0; vi < basePos.count; vi++) {
      const vx = basePos.getX(vi), vy = basePos.getY(vi);
      basePos.setZ(vi, (vx * vx + vy * vy) * 0.6);
    }
    basePos.needsUpdate = true;
    base.computeVertexNormals();
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('normal', base.getAttribute('normal'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const COUNT = 450;
    const offsets = new Float32Array(COUNT * 3);
    const velocities = new Float32Array(COUNT * 3);
    const phases = new Float32Array(COUNT);
    const rects = new Float32Array(COUNT * 4);
    const scales = new Float32Array(COUNT);
    const rotSpeeds = new Float32Array(COUNT * 2);
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let pi = 0; pi < COUNT; pi++) {
      offsets[pi * 3] = -0.5 + (rnd() * 2 - 1) * 1.7;
      offsets[pi * 3 + 1] = (rnd() * 2 - 1) * 0.7;
      offsets[pi * 3 + 2] = (rnd() * 2 - 1) * 1.1;
      const speed = 0.07 + rnd() * (0.18 - 0.07);
      velocities[pi * 3] = -speed * 1.732 + (rnd() - 0.5) * 0.08;
      velocities[pi * 3 + 1] = -speed;
      velocities[pi * 3 + 2] = (rnd() - 0.5) * 0.08;
      phases[pi] = rnd() * Math.PI * 2;
      const rect = PETAL_RECTS[Math.floor(rnd() * PETAL_RECTS.length)];
      rects[pi * 4] = rect[0];
      rects[pi * 4 + 1] = rect[1];
      rects[pi * 4 + 2] = rect[2];
      rects[pi * 4 + 3] = rect[3];
      scales[pi] = 0.0084 + rnd() * (0.06 - 0.0084);
      rotSpeeds[pi * 2] = 0.3 + rnd() * (1.2 - 0.3);
      rotSpeeds[pi * 2 + 1] = 0.3 + rnd() * (1.2 - 0.3);
    }
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    geo.setAttribute('aVelocity', new THREE.InstancedBufferAttribute(velocities, 3));
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    geo.setAttribute('aPetalRect', new THREE.InstancedBufferAttribute(rects, 4));
    geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 1));
    geo.setAttribute('aRotSpeed', new THREE.InstancedBufferAttribute(rotSpeeds, 2));
    geo.instanceCount = COUNT;
    petalMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSwirlTime: { value: 0 },
        uAtlas: { value: atlas },
        uBounds: { value: new THREE.Vector3(1.7, 0.7, 1.1) },
        uBoundsCenter: { value: new THREE.Vector3(-0.5, 0, 0) },
        uOpacity: { value: 1 },
        uEntry: { value: 0 },
      },
      // Vertex shader verbatim Zero $y (template constants
      // inlined: Hy=.15 Uy=.08 Gy=8 Ky=6 qy=7 Jy=1.3 Wy=.02
      // zy=6 By=3 Vy=.12).
      vertexShader: `
        attribute vec3 aOffset;
        attribute vec3 aVelocity;
        attribute float aPhase;
        attribute vec4 aPetalRect;
        attribute float aScale;
        attribute vec2 aRotSpeed;
        uniform float uTime;
        uniform float uSwirlTime;
        uniform vec3 uBounds;
        uniform vec3 uBoundsCenter;
        uniform float uEntry;
        varying vec2 vUv;
        varying vec4 vPetalRect;
        varying float vOpacity;
        varying float vBrightness;
        varying float vSaturation;
        varying float vFresnel;
        vec3 wrapPos(vec3 p, vec3 b) {
          return mod(p + b, 2.0 * b) - b;
        }
        void main() {
          vec3 cp = wrapPos(aOffset + aVelocity * uTime - uBoundsCenter, uBounds);
          float entryStagger = aPhase / 6.283;
          float entryT = clamp((uEntry - entryStagger * 0.3) / 0.7, 0.0, 1.0);
          float entryEase = entryT * entryT * (3.0 - 2.0 * entryT);
          cp.x += (1.0 - entryEase) * uBounds.x * 3.0;
          float swirlAngle = uSwirlTime * (0.1 + aPhase * 0.1);
          float cs = cos(swirlAngle), ss = sin(swirlAngle);
          cp.xz = mat2(cs, -ss, ss, cs) * cp.xz;
          cp.x += sin(cp.y * 8.0 + uTime * 1.3 + aPhase) * 0.020 * entryEase;
          cp.z += sin(cp.y * 6.0 + uTime * 1.3 * 0.9 + aPhase * 1.7) * 0.020 * entryEase;
          cp.y += sin(cp.x * 7.0 + uTime * 1.3 * 0.7 + aPhase * 0.5) * 0.020 * 0.5 * entryEase;
          float fadeX = smoothstep(0.0, 0.3, (uBounds.x - abs(cp.x)) / uBounds.x);
          float fadeY = smoothstep(0.0, 0.3, (uBounds.y - abs(cp.y)) / uBounds.y);
          float fadeZ = smoothstep(0.0, 0.3, (uBounds.z - abs(cp.z)) / uBounds.z);
          vOpacity = fadeX * fadeY * fadeZ;
          vec3 worldOffset = cp + uBoundsCenter;
          if (vOpacity < 0.001) {
            gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
            return;
          }
          vec3 pos = position * aScale;
          float waveArg = position.x * 6.0 + uTime * 3.0 + aPhase;
          pos.z += sin(waveArg) * 0.12 * aScale;
          float ax = aPhase + uTime * aRotSpeed.x;
          float ay = aPhase * 1.3 + uTime * aRotSpeed.y;
          float cx = cos(ax), sx = sin(ax);
          float cy = cos(ay), sy = sin(ay);
          mat3 rot = mat3(
             cy,     sy * sx,  sy * cx,
             0.0,    cx,      -sx,
            -sy,     cy * sx,  cy * cx
          );
          pos = rot * pos;
          float dzdx = cos(waveArg) * 6.0 * 0.12 * aScale;
          vec3 worldNormal = normalize(rot * vec3(-dzdx, 0.0, 1.0));
          vec3 worldPos = (modelMatrix * vec4(pos + worldOffset, 1.0)).xyz;
          vec3 viewDir = normalize(cameraPosition - worldPos);
          float f = 1.0 - abs(dot(worldNormal, viewDir));
          vFresnel = f * f;
          pos += worldOffset;
          vUv = uv;
          vPetalRect = aPetalRect;
          vBrightness = 0.7 + fract(aPhase * 3.17) * 0.6;
          vSaturation = 0.6 + fract(aPhase * 5.43) * 0.8;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }`,
      // Fragment shader verbatim Zero eb.
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec4 vPetalRect;
        varying float vOpacity;
        varying float vBrightness;
        varying float vSaturation;
        varying float vFresnel;
        void main() {
          vec2 atlasUV = vPetalRect.xy + vPetalRect.zw * (0.01 + vUv * 0.98);
          vec4 texel = texture2D(uAtlas, atlasUV);
          float outA = texel.a * uOpacity * vOpacity;
          if (outA < 0.005) discard;
          float lum = dot(texel.rgb, vec3(0.299, 0.587, 0.114));
          vec3 color = mix(vec3(lum), texel.rgb, vSaturation) * vBrightness;
          float fresnelFactor = 0.65 + 1.15 * vFresnel;
          float baseLum = lum * vBrightness;
          float newLum = baseLum * fresnelFactor;
          vec3 chroma = color - baseLum;
          color = newLum + chroma * (newLum / max(baseLum, 0.001));
          gl_FragColor = vec4(color, outA);
        }`,
    });
    petalMesh = new THREE.Mesh(geo, petalMat);
    petalMesh.frustumCulled = false;
    petalMesh.visible = false;
    petalMesh.renderOrder = 2;
    sceneH.add(petalMesh);
    pageState.stage1Step5Ready = true;
  }

  function updateStep5(dt: number) {
    const t = progressT;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) step5Time += dt;
    const vel = dt > 0 ? (t - prevT5) / dt : 0;
    prevT5 = t;
    scrollVel5 += (vel - scrollVel5) * 0.1; // REA smoothing .1
    // Portal burn: pure function of t, hv(t,0,.43).
    if (portalMat && portalMesh) {
      const r = hv5(t, 0, 0.43);
      portalMat.uniforms.uBurnProgress.value = r;
      portalMat.uniforms.uEmberWidth.value = 0.001 + r * 0.499;
      portalMat.uniforms.uTime.value = step5Time;
      portalMesh.visible = r < 1; // Zero: disc present from stage build; opaque white on off-white bg, revealed when sprite exits .02
      pageState.stage1PortalBurn = r;
    }
    // Coins: window t .11+i*.00625 in, .43+i*.00625 out
    // (ALIGN 2-4 visual REA: coins AFTER hand fully materializes
    // ~t.09, first 2 edge-on ~.11, peak .16-.20, thin from .33,
    // gone by ~.49; code REA .10/.40), fraction over .45s
    // elastic BOTH ways (Zero Ty; clone exit was smoothstep),
    // ring radius fraction*.12 exact (clone .15 spread coins
    // 25% too wide), scale .1+.9*fraction uncapped, ring
    // tracks green hand + offset lerping t .11->.45
    // x -.5->-.25 y .1 z -.02->0 exact (clone -.55->-.35),
    // idle ring rot.x .524 rad/s x max(.3,1+|vel|*3),
    // coin spin.y 2 rad/s from random phase, only while
    // fraction>.001 (Zero). Ring plane XZ + coin rotation.z
    // pi/2: spin.y tumbles cylinder axis through XZ so faces
    // flip edge-on/face-on like Zero visual REA.
    let anyCoin = false;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      const inWindow = t >= 0.11 + i * 0.00625 && t < 0.43 + i * 0.00625;
      const target = inWindow ? 1 : 0;
      if (target !== c.to) {
        c.from = c.frac; c.to = target; c.start = step5Time;
        if (reduced) { c.frac = target; c.from = target; }
      }
      if (!reduced && c.frac !== c.to) {
        const n = Math.min(1, (step5Time - c.start) / 0.45);
        const e = elasticOut5(n);
        c.frac = c.from + (c.to - c.from) * e;
        if (n >= 1) c.frac = c.to;
      }
      const f = c.frac;
      c.mesh.visible = f > 0.001;
      if (c.mesh.visible) anyCoin = true;
      const ang = (i / 8) * Math.PI * 2;
      const a = f * 0.12;
      c.mesh.position.set(Math.cos(ang) * a, 0, Math.sin(ang) * a);
      c.mesh.scale.setScalar(0.1 + 0.9 * f);
      if (!reduced && f > 0.001) c.spin += dt * 2;
      c.mesh.rotation.set(0, c.spin, Math.PI / 2);
    }
    coinRing.visible = anyCoin;
    if (anyCoin) {
      if (greenMesh) greenMesh.getWorldPosition(_handPos);
      const k = hv5(t, 0.11, 0.45);
      coinRing.position.set(
        _handPos.x - 0.5 + 0.25 * k,
        _handPos.y + 0.1,
        _handPos.z - 0.02 + 0.02 * k,
      );
      if (!reduced) {
        coinRing.rotation.x +=
          dt * 0.524 * Math.max(0.3, 1 + Math.abs(scrollVel5) * 3);
      }
      coinRing.rotation.z = Math.PI / 2;
    }
    pageState.stage1CoinsVisible = anyCoin;
    // Petals: entry hv(t,.25,.85), visible t>.25 (Zero).
    // Group pinned to camera position + 0.7 forward, identity
    // rotation (Zero copies position only, no quaternion).
    // uSwirlTime CPU-integrated dt*smoothstep(entry) so scroll
    // steps never spin the swirl (Zero tb.update).
    if (petalMat && petalMesh) {
      const entry = hv5(t, 0.25, 0.85);
      petalMat.uniforms.uEntry.value = entry;
      petalMesh.visible = t > 0.25;
      if (petalMesh.visible) {
        if (!reduced) {
          petalSwirlTime += dt * (entry * entry * (3 - 2 * entry));
        }
        petalMat.uniforms.uTime.value = step5Time;
        petalMat.uniforms.uSwirlTime.value = petalSwirlTime;
        _fwd5.set(0, 0, -1).applyQuaternion(cameraH.quaternion);
        petalMesh.position.copy(cameraH.position).addScaledVector(_fwd5, 0.7);
        petalMesh.quaternion.identity();
      }
      pageState.stage1PetalEntry = entry;
    }
  }
  return {
    async load(
      gltfLoader: GLTFLoader,
      manager: THREE.LoadingManager,
      matcap: THREE.Texture | null,
    ) {
      if (!rendererH || !canvasEl) return;
      // REVISE 2-4 (2026-12-07, user: step 2 hands missing = BUG):
      // root cause proven offline — human_hands.ktx2 on disk is
      // TRUNCATED (155,648 B; KTX2 level index promises
      // offset 10,280 + 958,882 B = 969,162 B), so Basis
      // startTranscoding() returns 0 on every GPU and the old
      // Promise.all rejected, leaving the whole hands scene
      // empty. Fix: GLBs load independently of textures; each
      // texture failure falls back instead of killing the hands.
      // Shards atlas is now a plain WebP decoded offline from
      // the (valid) KTX2, so coins/petals have no runtime
      // transcode risk. If a complete human_hands.ktx2 is
      // dropped in later, the real skin texture path below
      // activates automatically.
      const [fancy, human, cameraGl] = await Promise.all([
        gltfLoader.loadAsync(`${BASE}/models/fancy_hand_2.glb`),
        gltfLoader.loadAsync(`${BASE}/models/human_hand_1.glb`),
        gltfLoader.loadAsync(`${BASE}/models/camera_1.glb`),
      ]);
      let handsTex: THREE.Texture | null = null;
      try {
        const ktx2 = new KTX2Loader(manager);
        ktx2.setTranscoderPath('/basis/');
        ktx2.detectSupport(rendererH);
        handsTex = await ktx2.loadAsync(`${BASE}/atlases/human_hands.ktx2`);
        handsTex.colorSpace = THREE.SRGBColorSpace;
      } catch (err) {
        pageState.stage1HandsError = 'human_hands.ktx2: ' + String(err);
        pageState.failed.push('humanHandsTex');
        fail('human_hands.ktx2 (fallback materials): ' + String(err));
      }
      let shardsTex: THREE.Texture;
      try {
        shardsTex = await new THREE.TextureLoader(manager)
          .loadAsync(`${BASE}/atlases/shards-petals-coins.webp`);
        // Plain texture must sample like the CompressedTexture
        // did (flipY false) or coin/petal rects mirror.
        shardsTex.flipY = false;
      } catch (err) {
        pageState.failed.push('shardsTex');
        fail('shards-petals-coins.webp: ' + String(err));
        shardsTex = new THREE.DataTexture(
          new Uint8Array([255, 255, 255, 255]), 1, 1);
        shardsTex.needsUpdate = true;
      }
      // Green hand: MeshMatcapMaterial, alphaMap = human_hands.ktx2
      // sub-rect offset (.75,.25) repeat (.25,-.25), transparent,
      // depthWrite+depthTest, toneMapped false (REA §2.1). The GLB
      // carries no material/normalMap (verified: materials null,
      // NORMAL attribute present) — matcap shades from geometry
      // normals, same as the gate hand. FrontSide, no alphaTest,
      // raw alphaMap (bundle _setupEthHand exact): the mask cell
      // is a grayscale soft ramp (interior 255, wide mid-grey
      // falloff at the forearm cut end) — transparent blending
      // fades the wrist stump into the bg. Thresholding it
      // (smoothstep + alphaTest .45) binarised the ramp into the
      // jagged sawtooth stump seen at the College beat.
      const alphaTex = handsTex ? handsTex.clone() : null;
      if (alphaTex) {
        alphaTex.colorSpace = THREE.NoColorSpace;
        alphaTex.offset.set(0.75, 0.25);
        alphaTex.repeat.set(0.25, -0.25);
        alphaTex.wrapS = THREE.ClampToEdgeWrapping;
        alphaTex.wrapT = THREE.ClampToEdgeWrapping;
        alphaTex.needsUpdate = true;
      }
      // No alphaMap when the mask texture is unavailable: the
      // matcap hand renders solid (gate-hand look) instead of
      // vanishing with the truncated atlas.
      const greenMat = matcap
        ? new THREE.MeshMatcapMaterial({
            matcap,
            ...(alphaTex ? { alphaMap: alphaTex } : {}),
            transparent: true,
            depthWrite: true, depthTest: true,
            side: THREE.FrontSide, toneMapped: false,
          })
        : new THREE.MeshBasicMaterial({ color: 0x2fbf71, transparent: true, toneMapped: false });
      // Step 7 ripple (REA section 2.1): mint screen-space wave
      // injected on the green hand, intensity 0 in stage1 scroll,
      // driven only during TAP HOLD. Same injection for the
      // no-matcap fallback so the beat never silently vanishes.
      greenMat.onBeforeCompile = (shader: any) => {
        shader.uniforms.uRippleIntensity = rippleUniforms.uRippleIntensity;
        shader.uniforms.uRippleTime = rippleUniforms.uRippleTime;
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nuniform float uRippleIntensity;\nuniform float uRippleTime;',
          )
          .replace(
            '#include <color_fragment>',
            [
              '#include <color_fragment>',
              'float rippleWave = sin((gl_FragCoord.x + gl_FragCoord.y) * 0.035 - uRippleTime * 9.0);',
              'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.773, 1.0, 0.796), uRippleIntensity * (0.38 + 0.34 * rippleWave));',
            ].join('\n'),
          );
      };
      fancy.scene.traverse((o: THREE.Object3D) => {
        o.frustumCulled = false;
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
          mesh.material = greenMat;
        }
      });
      // Human hand: unlit blend shader (REA Lv, premultiplied in
      // Zero; here normal transparent blending over the CSS bg —
      // same colours, compositor does the alpha). MeshBasicMaterial
      // + onBeforeCompile keeps three's skinning chunks; only the
      // map sampling is replaced with the two-cell crossfade plus
      // the (.75,.25) alpha-mask cell.
      // Skin fallback when human_hands.ktx2 cannot transcode
      // (truncated file, see above): lit skin-tone standard
      // material so the hand form reads; lights added below
      // affect only this material (matcap/basic ignore them).
      const humanMat: THREE.Material = handsTex
        ? new THREE.MeshBasicMaterial({
            map: handsTex, transparent: true,
            depthWrite: true, depthTest: true,
            side: THREE.FrontSide, toneMapped: false,
          })
        : new THREE.MeshStandardMaterial({
            color: 0xe0aa84, roughness: 0.65, metalness: 0,
            side: THREE.DoubleSide,
          });
      if (!handsTex) {
        sceneH.add(new THREE.AmbientLight(0xffffff, 0.9));
        const skinDir = new THREE.DirectionalLight(0xffffff, 1.6);
        skinDir.position.set(2, 3, 4);
        sceneH.add(skinDir);
      }
      humanMat.onBeforeCompile = (shader: any) => {
        if (!handsTex) return;
        shader.uniforms.uCellA = humanUniforms.uCellA;
        shader.uniforms.uCellB = humanUniforms.uCellB;
        shader.uniforms.uCellMix = humanUniforms.uCellMix;
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <map_pars_fragment>',
            '#include <map_pars_fragment>\nuniform float uCellA;\nuniform float uCellB;\nuniform float uCellMix;',
          )
          .replace(
            '#include <map_fragment>',
            [
              'vec2 huv = vMapUv;',
              'vec4 cellA = texture2D(map, vec2((huv.x + uCellA) * 0.25, 1.0 - 0.25 * huv.y));',
              'vec4 cellB = texture2D(map, vec2((huv.x + uCellB) * 0.25, 1.0 - 0.25 * huv.y));',
              'vec4 sampledDiffuseColor = mix(cellA, cellB, uCellMix);',
              'float handMask = texture2D(map, vec2(0.75 + 0.25 * huv.x, 0.25 - 0.25 * huv.y)).g;',
              // Atlas RGB is premultiplied by the mask on black;
              // unpremultiplying + alpha = raw mask reproduces
              // Zero's premultiplied composite (outRGB = rgb*mask,
              // outA = tex.a*mask, no alphaTest/threshold) under
              // normal blending, keeping the soft wrist fade.
              'vec3 skinRgb = clamp(sampledDiffuseColor.rgb / max(handMask, 0.18), 0.0, 1.0);',
              'float skinAlpha = handMask;',
              'diffuseColor *= vec4(skinRgb, sampledDiffuseColor.a * skinAlpha);',
            ].join('\n'),
          );
      };
      human.scene.traverse((o: THREE.Object3D) => {
        o.frustumCulled = false;
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.material = humanMat;
      });
      // Camera GLB: animated node only, meshes hidden (REA §2.1).
      cameraGl.scene.traverse((o: THREE.Object3D) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.visible = false;
        if ((o as THREE.Camera).isCamera || o.name === 'Camera') cameraRef = o;
      });
      if (!cameraRef) cameraRef = cameraGl.scene;
      group.add(fancy.scene, human.scene, cameraGl.scene);
      buildStep5(shardsTex, fancy.scene);
      collectFingerBones(fancy.scene);
      collectFingerBones(human.scene);
      for (const gl of [fancy, human, cameraGl]) {
        if (!gl.animations.length) continue;
        clipDuration = Math.max(clipDuration, gl.animations[0].duration);
        const mixer = new THREE.AnimationMixer(gl.scene);
        const action = mixer.clipAction(gl.animations[0]);
        action.play();
        action.paused = true; // scrubbed from t, never autoplay
        mixersH.push(mixer);
        actionsH.push(action);
      }
      ready = true;
      pageState.stage1HandsReady = true;
      pageState.loaded.push('stage1Hands');
      this.applyScrub(0, 0);
    },
    // Clip: scroll hv(t,.04,1) x .7 (ALIGN visual: portal glow
    // alone ~t.05, fingertips ~.07, full hand ~.09 — hand clip
    // starts after portal beat), plus TAP HOLD remaining
    // 30%: easeInOutCubic(holdProgress) x .3 (REA section 4).
    // At t=1 + hold complete the clip reaches exactly 1.
    applyScrub(t: number, dt: number) {
      progressT = t;
      if (!ready) return;
      const hp = Math.min(1, Math.max(0, holdProgress));
      const holdEase = hp < 0.5 ? 4 * hp * hp * hp : 1 - Math.pow(-2 * hp + 2, 3) / 2;
      // TRANSITION FIX: clip mapping EXACT Zero stage1 scrub
      // (bundle ~916,025): handsModel.scrub(hv(t,.01,1)*.7),
      // linear. Previous piecewise t.02-.12 -> clip 0-.035 ran
      // emergence ~2.3x slower than Zero (t.09: clip .0245 vs
      // Zero .057), so hand arrived late/small after sprite exit.
      // Beats come from clip+portal burn, not remapping:
      // t.05 clip .028 portal alone, t.07 clip .042 fingertips,
      // t.09 clip .057 full hand (visual REA).
      const scrollClip = Math.min(1, Math.max(0, (t - 0.01) / 0.99)) * 0.7;
      // JOB/HOLD FIX: Zero _driveGateRipple sets
      // _gateHandProgress=.7+.3*easeInOutCubic and stage update
      // overrides scroll scrub with it, regardless of t at hold
      // start (button shows t=.95, scroll clip only .665). Clone
      // added holdEase*.3 to scrollClip, so holding at .95 ended
      // clip .965 -- hands never reached final framing. Override:
      const clipProgress = hp > 0 ? 0.7 + holdEase * 0.3 : scrollClip;
      pageState.stage1ClipProgress = clipProgress;
      const clipTime = clipProgress * clipDuration;
      for (const action of actionsH) action.time = clipTime;
      for (const mixer of mixersH) mixer.update(0);
      applyCellBlend(clipProgress);
      // Finger idle weight: in when scrub stops, out while moving.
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
    },
    setProgress(t: number) { progressT = t; },
    setHold(p: number) {
      holdProgress = Math.min(1, Math.max(0, p));
      rippleUniforms.uRippleIntensity.value = holdProgress * (0.4 + 0.6 * holdProgress); // Zero ripple intensity .4+.6p
    },
    show() {
      shown = true;
      snapCamera = true; // REA entry: camera snapped to frame 0
      group.visible = ready;
    },
    hide() { shown = false; group.visible = false; },
    resize() {
      cameraH.fov = window.innerWidth <= 768 ? 40 : 30;
      cameraH.aspect = window.innerWidth / window.innerHeight;
      cameraH.updateProjectionMatrix();
      pageState.stage1CameraFov = cameraH.fov;
      rendererH?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      rendererH?.setSize(window.innerWidth, window.innerHeight);
    },
    update(dt: number) {
      if (!ready || !shown || !rendererH) return;
      // TRANSITION FIX: Zero keeps hands+portal in scene from
      // stage build; opaque portal disc occludes clip-frame-0
      // hand behind it. Previous t>.02 visibility gate popped
      // the whole group in after sprite exit.
      group.visible = ready;
      if (!group.visible) return;
      this.applyScrub(progressT, dt);
      // Camera: lerp .08 / slerp .08 per frame toward cameraRef
      // (REA CAMERA_LERP .08, not dt-corrected), then rig sway.
      if (cameraRef) {
        cameraRef.updateWorldMatrix(true, false);
        cameraRef.getWorldPosition(_refPos);
        cameraRef.getWorldQuaternion(_refQuat);
        if (snapCamera) {
          cameraH.position.copy(_refPos);
          cameraH.quaternion.copy(_refQuat);
          snapCamera = false;
        } else {
          cameraH.position.lerp(_refPos, 0.08);
          cameraH.quaternion.slerp(_refQuat, 0.08);
        }
      }
      // Step 7 gate zoom: camera +.03 forward with hold progress
      // (Zero ex=.03, added per frame before rig, lerp .08 to
      // cameraRef counteracts — same as bundle stage update).
      if (holdProgress > 0) {
        _forward.set(0, 0, -1).applyQuaternion(cameraH.quaternion);
        cameraH.position.addScaledVector(_forward, 0.03 * holdProgress);
      }
      // Rig parallax (Zero Wg class, bundle ~778,700): focal 1,
      // max offset .18, smoothing tau .12s, input = mouse NDC.
      // CRITICAL: Zero SAVES camera pos/quat, offsets, renders,
      // then RESTORES (main loop Yk.restore()). Clone previously
      // added sway*.18 to cameraH.position EVERY FRAME with no
      // restore; lerp .08 only removed 8%/frame, so offset
      // accumulated to equilibrium sway*.18*.92/.08 = sway*2.07
      // world units — hand flew everywhere with cursor. Now the
      // offset is temporary per render, max .18, lookAt focal
      // point 1 unit ahead of the SAVED position.
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      _savedPos.copy(cameraH.position);
      _savedQuat.copy(cameraH.quaternion);
      if (!reduced) {
        const k = 1 - Math.exp(-dt / 0.12);
        swayX += (pointerNDC.x - swayX) * k;
        swayY += (pointerNDC.y - swayY) * k;
        _forward.set(0, 0, -1).applyQuaternion(_savedQuat);
        _focal.copy(_savedPos).add(_forward); // 1 unit ahead
        _right.set(1, 0, 0).applyQuaternion(_savedQuat);
        _up.set(0, 1, 0).applyQuaternion(_savedQuat);
        cameraH.position
          .addScaledVector(_right, swayX * 0.18)
          .addScaledVector(_up, swayY * 0.18);
        // ROTATION FIX (bundle Wg.update exact): Zero builds the
        // sway orientation with Matrix4.lookAt(pos, focal, Vg)
        // where Vg is the camera's LOCAL up (0,1,0 applied by the
        // saved quaternion), then setFromRotationMatrix. Clone
        // used cameraH.lookAt(_focal), which reads cameraH.up --
        // the default WORLD up (0,1,0) -- so every frame (even at
        // sway 0) it re-levelled the horizon and erased the roll
        // baked into camera_1.glb. That roll is the JOB->hold
        // rotation: camera up tilts 8.3deg at JOB entry (clip
        // .445), 13.4deg at TAP approach (.665), 18.8deg at clip
        // .7, 24deg at hold complete (clip 1) -- offline GLB
        // joint projection, 980x569. World-up lookAt flattened
        // all of it: forearm screen angles were off by the full
        // roll (green -26.8 vs -18.5deg at JOB, -34.5 vs -10.5
        // at hold; skin 138.9 vs 147.3, 131.9 vs 155.9) and the
        // hands sat ~30-90px too high. Local-up lookAt keeps
        // the GLB roll and only adds the sway look-around.
        _lookMat.lookAt(cameraH.position, _focal, _up);
        cameraH.quaternion.setFromRotationMatrix(_lookMat);
      } else { swayX = 0; swayY = 0; }
      // Verification: saved camera roll vs world up, degrees.
      _up.set(0, 1, 0).applyQuaternion(_savedQuat);
      _forward.set(0, 0, -1).applyQuaternion(_savedQuat);
      pageState.stage1CameraRollDeg = THREE.MathUtils.radToDeg(Math.atan2(
        _forward.x * _up.z - _forward.z * _up.x, _up.y));
      pageState.stage1SwayX = swayX;
      pageState.stage1SwayY = swayY;
      rippleUniforms.uRippleTime.value += dt;
      updateStep5(dt);
      rendererH.render(sceneH, cameraH);
      // Restore pre-sway camera (Zero Yk.restore()).
      cameraH.position.copy(_savedPos);
      cameraH.quaternion.copy(_savedQuat);
    },
  };
}



  // ---- -100 BZ STEP 3: background + foreground passes
  // (STAGE_MINUS100_REA.md section 2.5). Zero composites bg behind
  // scene alpha (bgPass) and vignette/god-rays/noise over everything
  // (fgPass over tDiffuse); this clone is DOM-layered, so the same
  // order is three fullscreen shader canvases inside the believed
  // section: bg z0 < hands z1 < sprite z2 < lens-blur z3 < fg
  // vignette z4 < god rays z5 (plus-lighter = true additive)
  // < Hover Lens z20 < XP z22. HUD undodged/unblurred.
  // Motion grammar (motionmaxxing): bg is a pure function of scroll
  // t (reversible, no autoplay); the only time-based layers are
  // god-ray frame cycling and pointer parallax smoothing, so the
  // frame never sits dead at fixed scroll.
  // Beats: t0 entry mint/off-white (reconciled, see below) ->
  // dualRadial sky #6EC8E6/#AAEBD7 (t .02-.10, hand emerges) ->
  // white hv(t,.1,.5) -> garden parallax hv(t,.5,.7), holds to 1.
  // Fg: mint vignette #96BFAE radialPull + noise .04; god rays
  // hv(t,.3,1) x12, 3 frames cycling speed .15 (~6.7s cycle).
export function createStage1BgFg(pointerNDC: THREE.Vector2) {
  const bgCanvas = $('#zs-stage1-bg') as HTMLCanvasElement | null;
  const fgCanvas = $('#zs-believed-fg') as HTMLCanvasElement | null;
  const raysCanvas = $('#zs-stage1-godrays') as HTMLCanvasElement | null;
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2, 2);
  function makeRenderer(cv: HTMLCanvasElement | null, alpha: boolean) {
    if (!cv) return null;
    try {
      const r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      r.setSize(window.innerWidth, window.innerHeight);
      r.setClearColor(0x000000, 0);
      r.toneMapping = THREE.NoToneMapping;
      r.outputColorSpace = THREE.SRGBColorSpace;
      return r;
    } catch (e) {
      fail('stage1 bg/fg WebGL unavailable: ' + String(e));
      cv.style.display = 'none';
      return null;
    }
  }
  const bgRenderer = makeRenderer(bgCanvas, false);
  const fgRenderer = makeRenderer(fgCanvas, true);
  const raysRenderer = makeRenderer(raysCanvas, true);
  const shared = {
    uT: { value: 0 },
    uRes: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uParallax: { value: new THREE.Vector2(0, 0) },
    uGarden: { value: null as THREE.Texture | null },
    uHasGarden: { value: 0 },
    uTime: { value: 0 },
  };
  const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // Garden atlas 4096x2661. BG JOB FIX (bundle bgPass shader +
  // layer config px() re-verified): layers are SORTED depth
  // DESCENDING before upload, centre pos is BOTTOM-origin vUv
  // space, half-size = rect*(1/1751)*scale/2 with hs.x/aspect,
  // p=(vUv-centre-shift)/(2hs)+.5, shift=uParallax*(.07*depth).
  // Clone before: unsorted order, top-origin centres (landscape
  // composition vertically inverted), size=scale*minDim (pillar
  // layers 325/269px wide stretched ~5x), vertical parallax
  // inverted. Layer0 (depth 1) is clamped acc base, rest alpha-mix.
  const bgFrag = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform float uT; uniform vec2 uRes; uniform vec2 uParallax;',
    'uniform sampler2D uGarden; uniform float uHasGarden;',
    'float hv(float e,float a,float b){ return clamp((e-a)/(b-a),0.0,1.0); }',
    'vec4 gardenLayer(vec4 rect, vec2 centre, float scale, float depth){',
    '  float aspect = uRes.x/uRes.y;',
    '  vec2 hs = vec2(rect.z/1751.0*scale*0.5/aspect, rect.w/1751.0*scale*0.5);',
    '  vec2 shift = uParallax*(0.07*depth);',
    '  vec2 p = (vUv-centre-shift)/(2.0*hs)+0.5;',
    '  if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0) return vec4(0.0);',
    '  vec2 auv = (rect.xy + vec2(p.x,1.0-p.y)*rect.zw)/vec2(4096.0,2661.0);',
    '  return texture2D(uGarden, vec2(auv.x, 1.0-auv.y));',
    '}',
    'vec3 gardenBase(vec4 rect, vec2 centre, float scale, float depth){',
    '  float aspect = uRes.x/uRes.y;',
    '  vec2 hs = vec2(rect.z/1751.0*scale*0.5/aspect, rect.w/1751.0*scale*0.5);',
    '  vec2 shift = uParallax*(0.07*depth);',
    '  vec2 p = clamp((vUv-centre-shift)/(2.0*hs)+0.5, 0.0, 1.0);',
    '  vec2 auv = (rect.xy + vec2(p.x,1.0-p.y)*rect.zw)/vec2(4096.0,2661.0);',
    '  return texture2D(uGarden, vec2(auv.x, 1.0-auv.y)).rgb;',
    '}',
    'void main(){',
    '  vec2 uv = vUv; float aspect = uRes.x/uRes.y;',
    // Entry ground: current clone mint (f4f8f3 centre, a9c8b8
    // corners) — reconciles REA visual warm off-white at believed
    // with code sky colours; no pop at believed enter, sky takes
    // over as the hand emerges t .02-.10 (visual cyan wash).
    '  float ed = length((uv-vec2(0.5,0.65))*vec2(aspect*0.8,1.0));',
    '  vec3 col = mix(vec3(0.976,0.973,0.953), vec3(0.663,0.784,0.722), smoothstep(0.0,1.05,ed));',
    // dualRadial sky: base 6EC8E6, glow AAEBD7, centres top/bottom
    // (.5,0)/(.5,1) top-origin = uv y 1/0, radii .85/.7.
    '  vec3 base = vec3(110.0,200.0,230.0)/255.0;',
    '  vec3 glow = vec3(170.0,235.0,215.0)/255.0;',
    '  float dTop = length((uv-vec2(0.5,1.0))*vec2(aspect,1.0));',
    '  float dBot = length((uv-vec2(0.5,0.0))*vec2(aspect,1.0));',
    '  float gAmt = max(1.0-smoothstep(0.0,0.85,dTop), 1.0-smoothstep(0.0,0.7,dBot));',
    '  vec3 sky = mix(base, glow, gAmt*0.85);',
    '  col = mix(col, sky, hv(uT,0.02,0.10));',
    '  col = mix(col, vec3(1.0), hv(uT,0.33,0.52));', // ALIGN: cyan holds 11-33%, lighten 40-49%, white 49-55%,
    '  if(uHasGarden>0.5 && uT>0.52){',
    // Sorted depth descending (bundle px()): 1, .4, .34, .28, .2, 0.
    '    vec3 garden = gardenBase(vec4(2382.,19.,1714.,1714.),vec2(.5,.555),2.01,1.0);',
    '    vec4 l;',
    '    l=gardenLayer(vec4(0.,1354.,1751.,547.),vec2(.5,.28),1.75,0.4); garden=mix(garden,l.rgb,l.a);',
    '    l=gardenLayer(vec4(1760.,0.,269.,538.),vec2(.305,.54),1.10,0.34); garden=mix(garden,l.rgb,l.a);',
    '    l=gardenLayer(vec4(2048.,0.,325.,629.),vec2(.685,.54),1.03,0.28); garden=mix(garden,l.rgb,l.a);',
    '    l=gardenLayer(vec4(0.,819.,1751.,531.),vec2(.5,.23),1.82,0.2); garden=mix(garden,l.rgb,l.a);',
    '    l=gardenLayer(vec4(0.,2.,1751.,815.),vec2(.5,0.),1.94,0.0); garden=mix(garden,l.rgb,l.a);',
    // Grade in LINEAR space (Zero atlas sRGB-decoded, fg encodes):
    // brightness 1, whitewash .05, bloom .15. Clone before graded
    // in sRGB, wash/bloom ~stronger, landscape paler at JOB.
    '    garden = pow(max(garden,0.0), vec3(2.2));',
    '    garden = mix(garden, vec3(1.0), 0.05);',
    '    float lum = dot(garden, vec3(0.299,0.587,0.114));',
    '    garden += pow(smoothstep(0.42,1.0,lum),2.0)*0.15;',
    '    garden = pow(max(garden,0.0), vec3(1.0/2.2));',
    '    col = mix(col, garden, hv(uT,0.55,0.65));', // ALIGN: landscape ghost ~58%, clear ~61%,
    '  }',
    // fgPass saturation 1.08 applied to bg here; hands + text
    // sprites get CSS saturate(1.08) (LIGHT FIX) so the whole
    // frame matches Zero fgPass, chrome excluded.
    '  float luma = dot(col, vec3(0.299,0.587,0.114));',
    '  col = mix(vec3(luma), col, 1.08);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n');
  const fgFrag = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform vec2 uRes; uniform float uTime;',
    'float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
    'void main(){',
    '  vec2 uv = vUv; float aspect = uRes.x/uRes.y;',
    // radialPull vignette 96BFAE: centre alpha 0 sigma .25, top
    // corners .03, bottom centre .35, bottom corners 1.
    '  float d = length((uv-0.5)*vec2(aspect,1.0));',
    '  float edge = smoothstep(0.25,0.95,d);',
    '  float vert = mix(1.0,0.03,uv.y);',
    '  float horiz = mix(0.35,1.0,smoothstep(0.0,0.5,abs(uv.x-0.5)));',
    '  float alpha = clamp(edge*vert*horiz,0.0,1.0);',
    '  vec3 col = vec3(150.0,191.0,174.0)/255.0;',
    // Foreground noise .04 (REA, all tiers).
    '  float n = hash(floor(uv*uRes)+floor(uTime*24.0)) - 0.5;',
    '  col += n*0.04; alpha = clamp(alpha + abs(n)*0.04, 0.0, 1.0);',
    '  gl_FragColor = vec4(col, alpha);',
    '}',
  ].join('\n');
  const raysFrag = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform float uT; uniform vec2 uRes; uniform float uTime;',
    'uniform sampler2D uGarden; uniform float uHasGarden;',
    'float hv(float e,float a,float b){ return clamp((e-a)/(b-a),0.0,1.0); }',
    'vec3 rayFrame(vec2 uv, float idx){',
    // 3 frames 1320x743 at y1918, x 0/1320/2642, cover-fit.
    '  float fa = 1320.0/743.0; float sa = uRes.x/uRes.y;',
    '  vec2 cuv = uv;',
    '  if(sa>fa) cuv.y = (uv.y-0.5)*(fa/sa)+0.5; else cuv.x = (uv.x-0.5)*(sa/fa)+0.5;',
    '  cuv = clamp(cuv, 0.0, 1.0);', // BLOWOUT FIX: cover-fit on wider screens sampled outside the ray rect into garden atlas rows above y1918 (bright bleed, rectangular edge)
    '  vec2 rectXY = vec2(idx<0.5?0.0:(idx<1.5?1320.0:2642.0), 1918.0);',
    '  vec2 auv = (rectXY + vec2(cuv.x,1.0-cuv.y)*vec2(1320.0,743.0))/vec2(4096.0,2661.0);',
    '  return texture2D(uGarden, vec2(auv.x,1.0-auv.y)).rgb;',
    '}',
    'void main(){',
    '  float opacity = hv(uT,0.3,1.0)*12.0;', // LIGHT FIX: Zero fgPass exact finalRGB += rays*hv(t,.3,1)*12; x0.6 screen was 20x too weak, white light around hands missing
    '  if(uHasGarden<0.5 || opacity<=0.001){ gl_FragColor=vec4(0.0); return; }',
    // Cycling blend speed .15, full cycle ~6.7s, smoothstep frames.
    '  float pos = fract(uTime*0.15)*3.0;',
    '  float i = floor(pos); float f = smoothstep(0.0,1.0,fract(pos));',
    '  vec3 rays = mix(rayFrame(vUv,i), rayFrame(vUv,mod(i+1.0,3.0)), f);',
    // BLOWOUT FIX: Zero fgPass adds rays*hv*12 in LINEAR space
    // (texture sRGB-decoded first). DOM plus-lighter adds in sRGB
    // space, so raw x12 was ~10x too strong: ray texture median
    // 22/255, mean 30/255 (decoded atlas probe) -> median add
    // 0.74, mean 1.0 at full ramp, clipping JOB/TAP HOLD white
    // over the already-bright garden bg. Linearize first
    // (pow 2.2 approx sRGB decode): median add 0.08, p90 0.46,
    // shaft cores still reach white. Soft knee rolls highlights
    // off instead of hard-clipping: add/(1+add*0.55).
    '  vec3 add = pow(rays, vec3(2.2)) * opacity;',
    '  add = add / (1.0 + add * 0.55);',
    '  gl_FragColor = vec4(add, 1.0);',
    '}',
  ].join('\n');
  function pass(frag: string) {
    const mat = new THREE.ShaderMaterial({
      uniforms: shared, vertexShader: vert, fragmentShader: frag,
      depthTest: false, depthWrite: false, transparent: true,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(quad, mat));
    return scene;
  }
  const bgScene3 = pass(bgFrag);
  const fgScene3 = pass(fgFrag);
  const raysScene3 = pass(raysFrag);
  let shown = false;
  let progressT = 0;
  const parallax = new THREE.Vector2(0, 0);
  // Garden texture: initial-bundle asset in Zero, preload now.
  // One CompressedTexture shared by bg + god-rays renderers.
  if (bgRenderer) {
    const ktx2 = new KTX2Loader();
    ktx2.setTranscoderPath('/basis/');
    ktx2.detectSupport(bgRenderer);
    ktx2.loadAsync(`${BASE}/atlases/garden-godrays.ktx2`).then((tex: THREE.Texture) => {
      tex.colorSpace = THREE.NoColorSpace; // sampled raw, shader outputs sRGB
      shared.uGarden.value = tex;
      shared.uHasGarden.value = 1;
      pageState.stage1GardenReady = true;
      pageState.loaded.push('gardenGodrays');
    }).catch((e: unknown) => {
      pageState.failed.push('gardenGodrays');
      fail('garden-godrays.ktx2: ' + String(e));
    });
  }
  return {
    show() { shown = true; },
    hide() { shown = false; },
    setProgress(t: number) {
      progressT = t;
      shared.uT.value = t;
      pageState.stage1GardenProgress = Math.min(1, Math.max(0, (t - 0.55) / 0.1));
      pageState.stage1GodRaysOpacity = Math.min(1, Math.max(0, (t - 0.3) / 0.7)) * 12; // LIGHT FIX: Zero x12
    },
    resize() {
      shared.uRes.value.set(window.innerWidth, window.innerHeight);
      for (const r of [bgRenderer, fgRenderer, raysRenderer]) {
        r?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        r?.setSize(window.innerWidth, window.innerHeight);
      }
    },
    update(dt: number) {
      if (!shown) return;
      shared.uTime.value += dt;
      // Garden parallax REA: tx=-(x/w*2-1), ty=y/h*2-1, smoothed
      // 1-exp(-6dt). pointerNDC is (x/w*2-1, -(y/h*2-1)), so
      // target = (-pointerNDC.x, -pointerNDC.y). Reduced motion off.
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const tx = reduced ? 0 : -pointerNDC.x;
      const ty = reduced ? 0 : -pointerNDC.y;
      const k = reduced ? 1 : 1 - Math.exp(-6 * dt);
      parallax.x += (tx - parallax.x) * k;
      parallax.y += (ty - parallax.y) * k;
      shared.uParallax.value.copy(parallax);
      bgRenderer?.render(bgScene3, ortho);
      fgRenderer?.render(fgScene3, ortho);
      raysRenderer?.render(raysScene3, ortho);
    },
  };
}


