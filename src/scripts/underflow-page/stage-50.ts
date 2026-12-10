import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { $, BASE, fail, normalize, pageState, reducedMotion } from './shared';

export function createStage3Scene(pointerNDC: THREE.Vector2) {
  // ---- -50 BZ stage3 scene (STAGE_MINUS50_REA.md): bills burn
  // t0-.35, cert/leather shreds cruise .35-.85, tunnel reveal
  // .85, TAP HOLD zoom .95, gate3to4 spin+whiteout. One canvas,
  // procedural camera, no hand GLB. Motion grammar: burn is the
  // seam (paper world ignites), shreds converge into tunnel,
  // hold zoom lands decelerating into whiteout.

  // ---- -50 BZ fg effects (Zero fgPass carry-over, REA
  // 2026-12-08): stage2 black radialPull vignette + per-pixel
  // noise .04 LINEAR carry into stage3 unchanged (no fg change
  // in stage3 enter). Clone gap: global .zs-grain/.zs-vignette
  // are z15 UNDER the stage3 section (z20) and stage2 noise
  // lives in the stage2 composite, so -50 had NO noise and
  // only a soft symmetric CSS vignette. This overlay canvas
  // sits inside stage3: canvas z1 < fx z2 < sprites z3
  // (Zero order glass/scene -> vignette -> noise -> text).
  // Vignette radialPull exact params: black, topLeft/topRight
  // .03, topCenter 0, botLeft/botRight 1, botCenter .35,
  // centerAlpha 0, centerSigma .25 (bottom-heavy black edge).
  // REA 2026-12-09: Zero's radialPull texture itself is static
  // (stage2Foreground carry-over, no stage3 fg change); the
  // bright pool shrinking + rising the user sees is bg B sage
  // crossfade .175-.35 + bg opacity out .55-.7 + camera dolly,
  // and gate3to4 uOverlayCenterReveal n*7 at gate t>=.85.
  // Clone fx was fully static, so the black edge never moved.
  // Fix per user: animate the vignette clear centre with
  // stage3 scroll t — bright pool starts low + wide (centreY
  // .42, sigma .30), shrinks and rises (centreY .64, sigma
  // .15) by t=.85, bottom darkens (botCenter .35->.65) as the
  // pool leaves it, top edge alpha .03->.3. Reversible scrub.
  // Noise: 256 white noise Nearest, 1 texel = 1 screen px,
  // offset jumps per 60fps frame (golden constants), DOM
  // alpha form of linear (n-.5)*.04 (white/black speckle).
  const stage3Fx = (() => {
    const canvasEl = $('#zs-stage3-fx') as HTMLCanvasElement | null;
    let rendererFx: THREE.WebGLRenderer | null = null;
    try {
      if (canvasEl) rendererFx = new THREE.WebGLRenderer({ canvas: canvasEl, alpha: true, antialias: false });
    } catch (e) { fail('stage3 fx WebGL unavailable: ' + String(e)); }
    const sceneFx = new THREE.Scene();
    const camFx = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    let shownFx = false;
    let matFx: THREE.ShaderMaterial | null = null;
    if (rendererFx) {
      const noiseData = new Uint8Array(256 * 256 * 4);
      let seed = 305419896;
      for (let i = 0; i < 256 * 256; i++) {
        seed |= 0; seed = seed + 1831565813 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        const v = ((t ^ t >>> 14) >>> 0) >> 24;
        noiseData[i * 4] = v; noiseData[i * 4 + 1] = v;
        noiseData[i * 4 + 2] = v; noiseData[i * 4 + 3] = 255;
      }
      const noiseTex = new THREE.DataTexture(noiseData, 256, 256);
      noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
      noiseTex.magFilter = noiseTex.minFilter = THREE.NearestFilter;
      noiseTex.generateMipmaps = false;
      noiseTex.needsUpdate = true;
      matFx = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false,
        uniforms: {
          tNoise: { value: noiseTex },
          uNoiseOffset: { value: new THREE.Vector2(0, 0) },
          uResolution: { value: new THREE.Vector2(1, 1) },
          uVigProgress: { value: 0 },
        },
        vertexShader: `varying vec2 vUv;
          void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv;
          uniform sampler2D tNoise;
          uniform vec2 uNoiseOffset;
          uniform vec2 uResolution;
          uniform float uVigProgress;
          void main(){
            // radialPull exact Zero form (pg(): quadratic row
            // interp top->bot, centre gaussian pull to 0),
            // params animated stronger/earlier per user
            // 2026-12-09 (previous p 0->.85 + top alpha .03
            // read as NO vignette on top / no motion early).
            // Bright clear pool shrinks + rises: centreY
            // .40->.68, sigma .32->.14, p smoothstep t 0->.55
            // (money->Paper beat, not tunnel). Black frame
            // visible all around from t0: top corners
            // .35->.65, bot corners 1, bot centre .45->.85.
            float p = smoothstep(0.0, 0.55, uVigProgress);
            // Late green->black (user 2026-12-09): vignette
            // keeps closing t .55-.95, pool shrinks + rises
            // further, frame corners go near-black so bg
            // sage dissolves into black around tunnel glow.
            float q = smoothstep(0.55, 0.95, uVigProgress);
            // Tunnel beat (user 2026-12-09): vignette had
            // closed too hard by reveal (sigma .08, corners
            // .92-1) and dimmed the rings. From t .82 the
            // clear pool reopens toward screen centre and
            // widens, and overall vignette alpha scales down
            // so the tunnel reads bright on black. Money /
            // papers beats (t<.82) are untouched.
            float r = smoothstep(0.82, 0.97, uVigProgress);
            float centreY = mix(mix(mix(0.40, 0.68, p), 0.78, q),
              0.56, r);
            float sigma = mix(mix(mix(0.32, 0.14, p), 0.08, q),
              0.26, r);
            float g = vUv.x;
            float wL = 2.0 * g * g - 3.0 * g + 1.0;
            float wC = -4.0 * g * g + 4.0 * g;
            float wR = 2.0 * g * g - g;
            float topCorner = mix(mix(0.35, 0.65, p), 0.92, q);
            float topRow = topCorner * (wL + wR)
              + mix(mix(0.05, 0.35, p), 0.68, q) * wC;
            float botRow = 1.0 * (wL + wR)
              + mix(mix(0.45, 0.85, p), 1.0, q) * wC;
            float vig = mix(botRow, topRow, vUv.y);
            vec2 c = vec2(g - 0.5, vUv.y - centreY);
            float centre = exp(-dot(c, c) / (2.0 * sigma * sigma));
            vig += (0.0 - vig) * centre;
            vig = clamp(vig, 0.0, 1.0);
            float vigRaw = vig;
            vig *= mix(1.0, 0.36, r);
            // Per-pixel white noise, linear .04 in Zero; DOM
            // alpha speckle form, stronger in dark vignette.
            float n = texture2D(tNoise,
              gl_FragCoord.xy / 256.0 + uNoiseOffset).r;
            float d = n - 0.5;
            // Paper section (user 2026-12-09): grain read as
            // coarse sand over midtone green at full strength.
            // Cut ~62% t .42-.82, finer/softer, ramp back to
            // moderate .72 in late black around tunnel glow.
            float paperSec = smoothstep(0.32, 0.42, uVigProgress)
              * (1.0 - smoothstep(0.82, 0.92, uVigProgress));
            float nStrength = mix(1.0, 0.38, paperSec);
            nStrength = mix(nStrength,
              0.72, smoothstep(0.85, 0.95, uVigProgress));
            float nAlpha = abs(d) * (0.42 + vigRaw * 0.35) * nStrength;
            vec3 nCol = d > 0.0 ? vec3(1.0) : vec3(0.0);
            float alpha = vig + nAlpha * (1.0 - vig);
            vec3 col = mix(nCol, vec3(0.0), vig / max(alpha, 0.001));
            gl_FragColor = vec4(col, alpha);
          }`,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matFx);
      quad.frustumCulled = false;
      sceneFx.add(quad);
      pageState.stage3FxReady = true;
    }
    function resizeFx() {
      if (!rendererFx || !canvasEl) return;
      const w = window.innerWidth; const h = window.innerHeight;
      rendererFx.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      rendererFx.setSize(w, h, false);
      if (matFx) matFx.uniforms.uResolution.value.set(w, h);
    }
    resizeFx();
    return {
      resize: resizeFx,
      show: () => { shownFx = true; resizeFx(); },
      hide: () => { shownFx = false; },
      update: () => {
        if (!shownFx || !rendererFx) return;
        const m = matFx;
        if (m) {
          const t = pageState.stage3Progress || 0;
          m.uniforms.uVigProgress.value = t;
          const ss = (a: number, b: number, v: number) => {
            const x = Math.min(1, Math.max(0, (v - a) / (b - a)));
            return x * x * (3 - 2 * x);
          };
          const sp = ss(0, 0.55, t);
          const sq = ss(0.55, 0.95, t);
          const sr = ss(0.82, 0.97, t);
          const mix = (a: number, b: number, x: number) =>
            a + (b - a) * x;
          pageState.stage3Vig = {
            t, p: sp, q: sq, r: sr,
            centreY: mix(mix(mix(0.40, 0.68, sp), 0.78, sq),
              0.56, sr),
            sigma: mix(mix(mix(0.32, 0.14, sp), 0.08, sq),
              0.26, sr),
            alphaScale: mix(1, 0.36, sr),
          };
          const paperSec = ss(0.32, 0.42, t) * (1 - ss(0.82, 0.92, t));
          pageState.stage3NoiseStrength =
            (1 - 0.62 * paperSec) * (1 - ss(0.85, 0.95, t))
            + 0.72 * ss(0.85, 0.95, t);
        }
        if (m && !reducedMotion()) {
          const frame = Math.floor(performance.now() / 1000 * 60);
          m.uniforms.uNoiseOffset.value.set(
            (frame * 0.7548776662) % 1, (frame * 0.5698402909) % 1);
          pageState.stage3NoiseOffset = [
            m.uniforms.uNoiseOffset.value.x,
            m.uniforms.uNoiseOffset.value.y];
        }
        rendererFx.setClearColor(0x000000, 0);
        rendererFx.render(sceneFx, camFx);
      },
    };
  })();

  const stage3Scene = (() => {
    const canvasEl = $('#zs-stage3-canvas') as HTMLCanvasElement | null;
    const hv3 = (v: number, a: number, b: number) =>
      Math.min(1, Math.max(0, (v - a) / (b - a)));
    const easeIO = (v: number) => v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
    let renderer3: THREE.WebGLRenderer | null = null;
    try {
      if (canvasEl) renderer3 = new THREE.WebGLRenderer({ canvas: canvasEl, alpha: true, antialias: true });
    } catch (e) { fail('stage3 WebGL unavailable: ' + String(e)); }
    const scene3 = new THREE.Scene();
    const camera3 = new THREE.PerspectiveCamera(30, 1, 0.02, 120); // tighter near/far: bill planes intersect, depth precision matters
    camera3.position.set(0, 0, 0.19);
    let shown = false;
    let progress = 0;
    let holdZoom = 0;
    let gateT = 0; // gate3to4 0..1
    let elapsed = 0;
    const bills: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; pos: THREE.Vector3; rot: THREE.Euler; burn: [number, number]; seed: number; rotSeed: number }[] = [];
    let portal: THREE.Mesh | null = null;
    let embers: THREE.Points | null = null;
    let emberMat: THREE.ShaderMaterial | null = null;
    type Shred = { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; spread: THREE.Vector3; tunnel: THREE.Vector3; rot: THREE.Euler; seed: number };
    const certs: Shred[] = [];
    const shreds: Shred[] = [];
    let dust: THREE.Points | null = null;
    let dustMat: THREE.ShaderMaterial | null = null;
    let sway3X = 0; let sway3Y = 0;
    const cruiseGroup = new THREE.Group();
    scene3.add(cruiseGroup);
    const tunnelGroup = new THREE.Group();
    cruiseGroup.add(tunnelGroup);
    let tunnelMats: THREE.MeshStandardMaterial[] = [];
    let tunnelLight: THREE.PointLight | null = null;
    let tunnelCap: THREE.Mesh | null = null;
    let tunnelPlane: THREE.Mesh | null = null;
    let tunnelPlaneBaseScale = 1;
    // Zero tunnelPulseUniforms (shared object, cS/lS exact).
    const tunnelUniforms = {
      uPulseTime: { value: 0 }, uPulseFreq: { value: 1 / 10 },
      uPulseWidth: { value: 0.05 }, uPulseGain: { value: 3 },
      uPlaneGlowZ: { value: 0 }, uPlaneGlowStrength: { value: 0 },
      uPlaneGlowWidth: { value: 2 },
      uPlaneGlowColor: { value: new THREE.Color(0x9db7ff) },
      uBandFreq: { value: 1 / 0.67 }, uBandWidth: { value: 0.445 },
      uBandStrength: { value: 1 }, uBandPhase: { value: 0 },
      uBandTransparent: { value: 0 }, uBandOrigin: { value: 0 },
    };
    let tunnelLastElapsed = 0;
    let tunnelRadius = 0.105;
    let tunnelEntranceOffset = -2.72;
    let loaded3 = false;

    const NOISE_GLSL = `
      float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x),u.y); }
      float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<4;i++){ v+=a*vnoise(p); p*=2.03; a*=0.5; } return v; }`;

    async function load() {
      if (!renderer3 || loaded3) return;
      loaded3 = true;
      const manager = new THREE.LoadingManager();
      const ktx2 = new KTX2Loader(manager);
      ktx2.setTranscoderPath('/basis/');
      ktx2.detectSupport(renderer3);
      const texLoader3 = new THREE.TextureLoader(manager);
      const [moneyTex, certTex, leatherTex, origCertTex, matcapTex, handTex] = await Promise.all([
        ktx2.loadAsync(`${BASE}/atlases/leather-money-shreds.ktx2`).catch((e) => { fail('stage3 money atlas: ' + String(e)); return null; }),
        texLoader3.loadAsync(`${BASE}/atlases/board-certificates-invoice.webp`).catch((e) => { fail('stage3 cert invoice atlas: ' + String(e)); return null; }),
        texLoader3.loadAsync(`${BASE}/atlases/leather-invoice-shreds.webp`).catch((e) => { fail('stage3 leather invoice atlas: ' + String(e)); return null; }),
        ktx2.loadAsync(`${BASE}/atlases/board-certificates.ktx2`).catch((e) => { fail('stage3 orig cert atlas: ' + String(e)); return null; }),
        texLoader3.loadAsync(`${BASE}/textures/matcap-certificate.webp`).catch(() => null),
        texLoader3.loadAsync(`${BASE}/textures/stage3_money-hand.webp`).catch(() => null),
      ]);
      // Invoice atlases use the same top-origin region table as the
      // original KTX2 atlases; TextureLoader must not flip them.
      for (const tex of [certTex, leatherTex]) {
        if (tex) { tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; }
      }
      // Six landscape Gemini invoices at original 2302x1792 resolution,
      // loaded as individual JPEG textures: no atlas downscale, no recompression.
      const invoiceTex = await Promise.all([0,1,2,3,4,5].map((n) =>
        texLoader3.loadAsync(`${BASE}/atlases/invoice-landscape-${n}.jpeg`).catch((e) => { fail('stage3 invoice ' + n + ': ' + String(e)); return null; })));
      for (const tex of invoiceTex) {
        if (tex) { tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; }
      }
      // Six centre quote papers with U logo, individual PNG textures at
      // original 2x portrait resolution: no downscale, no recompression.
      const centreTex = await Promise.all([1,2,3,4,5,6].map((n) =>
        texLoader3.loadAsync(`${BASE}/atlases/centre-quote-${n}.png`).catch((e) => { fail('stage3 centre quote ' + n + ': ' + String(e)); return null; })));
      for (const tex of centreTex) {
        if (tex) { tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; }
      }
      if (matcapTex) matcapTex.colorSpace = THREE.SRGBColorSpace;
      if (handTex) handTex.colorSpace = THREE.SRGBColorSpace;
      // Bills: 10 planes .345x.15, table verbatim REA section 3.
      const BILL_TABLE: [number[], number[], number, number, number][] = [
        [[.022,0,0],[0,0,0],1,.30,1.5], [[.2,.05,-.3],[15,-25,35],.8,.15,.9],
        [[-.2,-.15,-.15],[-20,45,-60],.9,.25,1.25], [[.1,.1,.15],[25,-45,-40],1,.10,1.3],
        [[.05,-.07,.6],[-15,20,30],.85,.20,1.5], [[-.05,.3,-.3],[-15,20,30],.85,.20,1.5],
        [[.4,-.2,-.1],[30,-40,20],.75,.35,1.2], [[-.35,.25,-.15],[-25,35,-45],.7,.40,1.3],
        [[.15,-.3,-.2],[40,-20,55],.65,.45,1.4], [[-.25,.15,-.25],[-35,50,-30],.72,.38,1.25],
      ];
      const billGeo = new THREE.PlaneGeometry(0.345, 0.15, 16, 8);
      BILL_TABLE.forEach(([pos, rot, scale, bs, be], i) => {
        const mat = new THREE.ShaderMaterial({
          // Opaque (not transparent): intersecting centre/right bill
          // planes must resolve per-pixel by depth. Transparent sorting
          // is per-object-origin, so overlapping planes showed through
          // each other (user: nembus-nembus). Burn holes use discard.
          transparent: false, depthWrite: true, depthTest: true, side: THREE.DoubleSide,
          uniforms: {
            uMap: { value: moneyTex }, uBurn: { value: 0 }, uSeed: { value: i * 0.33 },
            uWaveAmp: { value: i === 0 ? 0 : 0.015 }, uTime: { value: 0 },
          },
          vertexShader: `
            uniform float uTime; uniform float uSeed; uniform float uWaveAmp;
            varying vec2 vUv;
            void main(){ vUv=uv; vec3 pos=position;
              float wave = sin(uv.x*8.0 + uTime*2.0 + uSeed*6.283) * uWaveAmp;
              wave += sin(uv.y*8.0*0.7 + uTime*1.5 + uSeed*3.7) * uWaveAmp * 0.5;
              pos.z += wave;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(pos,1.0); }`,
          fragmentShader: `
            varying vec2 vUv; uniform sampler2D uMap; uniform float uBurn; uniform float uSeed; uniform float uTime;
            ${NOISE_GLSL}
            void main(){
              // Zero bb verbatim form: mUv=vec2(vUv.y,1.0-vUv.x)
              // (clone had 1.0-vUv.y: bill face mirrored/inverted).
              vec2 mUv = vec2(vUv.y, 1.0-vUv.x);
              vec2 auv = mUv * vec2(574.0/2048.0, 1284.0/2048.0)
                + vec2(1474.0/2048.0, 1.0-1284.0/2048.0);
              vec4 texColor = texture2D(uMap, auv);
              vec2 centeredUv = vUv - 0.5; centeredUv.x *= 2.3;
              float edgeDist = 1.0 - clamp(length(centeredUv)*2.0/2.3, 0.0, 1.0);
              float distField = edgeDist; // out2in
              float threshold = clamp(uBurn,0.0,1.0) * 1.5;
              if (distField*0.5 + 0.5 < threshold) discard;
              vec2 noiseUv = vec2(vUv.x*2.3, vUv.y) * 4.0;
              float combinedNoise = fbm(noiseUv + uSeed*73.156)*0.65
                + fbm(noiseUv*0.8 + uSeed*73.156 + 50.0)*0.35;
              float edge = distField*0.5 + combinedNoise*0.5 - threshold;
              if (edge < 0.0) discard;
              float charFactor = 1.0 - smoothstep(0.0, 0.18, edge);
              float emberFactor = 1.0 - smoothstep(0.0, 0.025, edge);
              vec3 emberColor = mix(vec3(4.0,0.75,0.05), vec3(6.0,1.5,0.25), emberFactor);
              emberColor *= vnoise(noiseUv*0.8 + uTime*2.5)*10.0 + 0.5;
              float edgeFade = smoothstep(0.0, 0.025, edge);
              if (edgeFade < 0.35) discard; // alphaTest-style crisp burn edge (opaque pass)
              vec3 finalRGB = mix(texColor.rgb, vec3(0.02,0.01,0.01), charFactor);
              finalRGB += emberColor * emberFactor;
              gl_FragColor = vec4(finalRGB, texColor.a * edgeFade);
              #include <colorspace_fragment>
            }`,
        });
        const mesh = new THREE.Mesh(billGeo, mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.rotation.set(rot[0] * Math.PI / 180, rot[1] * Math.PI / 180, rot[2] * Math.PI / 180);
        mesh.scale.setScalar(scale * 1.32); // larger: quote text readable (user 2026-12-09)
        mesh.frustumCulled = false;
        mesh.renderOrder = i; // deterministic draw order, depth resolves overlap
        scene3.add(mesh);
        bills.push({ mesh, mat, pos: mesh.position.clone(), rot: mesh.rotation.clone(), burn: [bs, be], seed: i * 0.33, rotSeed: Math.random() });
      });
      // Portal money-hand circle behind bill0, fades t0-.056.
      if (handTex) {
        const portalGeo = new THREE.CircleGeometry(0.06, 64);
        const puv = portalGeo.attributes.uv;
        for (let e = 0; e < puv.count; e++) puv.setY(e, (puv.getY(e) - 0.5) * 1.2 + 0.5);
        puv.needsUpdate = true;
        portal = new THREE.Mesh(
          portalGeo,
          new THREE.MeshBasicMaterial({ map: handTex, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
        );
        portal.position.set(0.022 - 0.022, 0, 0.01);
        portal.scale.set(0.88, 1.05, 1);
        portal.frustumCulled = false;
        portal.renderOrder = 20;
        scene3.add(portal);
      }
      // Embers 150 additive points.
      {
        const n = 150; const arr = new Float32Array(n * 3);
        const sizes = new Float32Array(n); const seeds = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          arr[i * 3] = (Math.random() - 0.5) * 0.8;
          arr[i * 3 + 1] = (Math.random() - 0.5) * 0.6;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
          sizes[i] = 5 + Math.random() * 7; seeds[i] = Math.random();
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
        g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
        g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
        emberMat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          uniforms: { uPixelRatio: { value: renderer3.getPixelRatio() }, uTime: { value: 0 }, uOpacity: { value: 0 } },
          vertexShader: `
            attribute float aSize; attribute float aSeed;
            uniform float uPixelRatio; uniform float uTime; uniform float uOpacity;
            varying float vAlpha; varying float vSeed;
            void main(){ vec3 pos = position; float t = uTime + aSeed*20.0;
              pos.x += sin(t*0.5 + aSeed*6.283)*0.08;
              pos.y += sin(t*0.7 + aSeed*4.1)*0.06;
              pos.z += sin(t*0.3 + aSeed*3.7)*0.06;
              vec4 mvPos = modelViewMatrix * vec4(pos,1.0);
              gl_PointSize = aSize * uPixelRatio * (1.0 / -mvPos.z);
              gl_Position = projectionMatrix * mvPos;
              float depth = -mvPos.z;
              vAlpha = smoothstep(3.0,0.5,depth) * smoothstep(0.05,0.2,depth) * uOpacity;
              vSeed = aSeed; }`,
          fragmentShader: `
            varying float vAlpha; varying float vSeed;
            void main(){ float d = length(gl_PointCoord - 0.5);
              if (d > 0.5) discard;
              float alpha = smoothstep(0.5,0.1,d) * vAlpha;
              vec3 col = mix(vec3(1.0,0.3,0.05), vec3(1.0,0.5,0.08), vSeed);
              gl_FragColor = vec4(col, alpha); }`,
        });
        embers = new THREE.Points(g, emberMat);
        embers.frustumCulled = false;
        scene3.add(embers);
      }
      // Certificates 16 strip-shred + leather shreds 6. REA exact
      // (bundle eS/nS/Ex/kx/Cx): strip geometry is 10 HORIZONTAL
      // strips (aStripIndex per row), shaders wx/Tx (cert) and
      // Dx/Ox (leather) verbatim, depthWrite ON, backface is plain
      // backBase (no mirrored text), matcap lighting mix. Clone
      // previously used PlaneGeometry(1.4,1,10,32) + invented
      // vertical-strip tear + depthWrite off + random placement.
      const CERT_VERT = `
  
  
  
  
  
    precision highp float;
    attribute float aStripIndex;

    uniform float uShredProgress;
    uniform float uNumStrips;
    uniform float uWaviness;
    uniform float uTime;
    uniform float uSeed;

    varying vec2 vUv;
    varying float vStripBelowAmount;
    varying float vStripId;
    varying vec2 vMatcapUv;

  
  
  
  
    float stripHash(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
    }

    void main() {
        vUv = uv;

      
        float stripId = aStripIndex + uSeed * 137.0;
        vStripId = stripId;

      
        float pastAmount = clamp((uShredProgress - uv.x) / 0.4, 0.0, 1.0);
        vStripBelowAmount = pastAmount;

      
        float s = uSeed * 6.283;
        float p1 = uTime * 1.2 + uv.x * 5.0 + uv.y * 3.0 + s;
        float p2 = uTime * 1.8 + uv.x * 3.0 - uv.y * 4.0 + s * 1.7;
        float p3 = uTime * 0.7 + uv.y * 6.0 + s * 2.3;
        float idleWave = uWaviness * (
            sin(p1) * 3.0 + sin(p2) * 2.0 + sin(p3) * 1.5
        );

      
        float shredWave = 0.0;
        float fall = 0.0;
        if (pastAmount > 0.0) {
            float h1 = stripHash(stripId);
            float h2 = stripHash(stripId + 10.0);
            float h3 = stripHash(stripId + 20.0);
            shredWave = pastAmount * uWaviness * (
                sin(uTime * (1.5 + h1 * 3.0) + uv.x * (5.0 + h2 * 8.0)) * (3.0 + h3 * 3.0)
              + sin(uTime * (2.2 + h2 * 2.0) + uv.y * (4.0 + h1 * 6.0)) * (2.0 + h1 * 2.0)
              + sin(uTime * (3.1 + h3 * 1.5) + uv.x * (9.0 + h3 * 5.0)) * (1.5 + h2 * 1.5)
            );
            float easedPast = pastAmount * pastAmount;
            fall = easedPast * (0.25 + stripHash(stripId + 3.3) * 0.25);

          
            float center = (uNumStrips - 1.0) * 0.5;
            float distFromCenter = (aStripIndex - center) / max(center, 1.0);
            fall -= easedPast * distFromCenter * 0.3;
        }

        float waveZ = idleWave + shredWave;
        vec3 displaced = vec3(position.x, position.y - fall, position.z + waveZ);

      
        if (pastAmount > 0.0) {
            float h4 = stripHash(stripId + 30.0);
            float h5 = stripHash(stripId + 40.0);
            float angle = pastAmount * pastAmount * (h4 * 2.0 - 1.0) * 3.0; 
            float stripCenterY = (aStripIndex + 0.5) / uNumStrips - 0.5;
            float localY = displaced.y - stripCenterY;
            float localZ = displaced.z;
            float cosA = cos(angle);
            float sinA = sin(angle);
            displaced.y = stripCenterY + localY * cosA - localZ * sinA;
            displaced.z = localY * sinA + localZ * cosA;

          
            float angleX = pastAmount * pastAmount * (h5 * 2.0 - 1.0) * 2.0;
            float localX = displaced.x;
            float localZ2 = displaced.z;
            float cosB = cos(angleX);
            float sinB = sin(angleX);
            displaced.x = localX * cosB - localZ2 * sinB;
            displaced.z = localX * sinB + localZ2 * cosB;
        }

      
        float dzdx = uWaviness * (cos(p1) * 5.0 * 3.0 + cos(p2) * 3.0 * 2.0);
        float dzdy = uWaviness * (cos(p1) * 3.0 * 3.0 - cos(p2) * 4.0 * 2.0 + cos(p3) * 6.0 * 1.5);
        float normalScale = 1.0;
        vec3 surfNormal = normalize(vec3(-dzdx * normalScale, -dzdy * normalScale, 1.0));

        vec3 viewNormal = normalize(normalMatrix * surfNormal);
        vMatcapUv = viewNormal.xy * 0.5 + 0.5;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
    }
  `;
      const CERT_FRAG = `
  
  
  
    precision highp float;

    uniform sampler2D uTexture;
    uniform sampler2D uMatcap;
    uniform float uOpacity;
    uniform float uNumStrips;
    uniform float uMatcapStrength;
    uniform float uBrightness;
  
  
    uniform vec2 uTexOffset;
    uniform vec2 uTexScale;

    varying vec2 vUv;
    varying float vStripBelowAmount;
    varying float vStripId;
    varying vec2 vMatcapUv;

  
    float tearHash(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
    }

    float tearNoise(float p) {
        float i = floor(p);
        float f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(tearHash(i), tearHash(i + 1.0), f);
    }

    float tearFbm(float p) {
        return tearNoise(p) * 0.5
             + tearNoise(p * 2.0 + 5.7) * 0.3
             + tearNoise(p * 4.0 + 11.3) * 0.2;
    }

    void main() {
      
        if (vStripBelowAmount > 0.01) {
            float localV = fract(vUv.y * uNumStrips);
            float tearDepth = 0.15 * smoothstep(0.0, 0.3, vStripBelowAmount);
            float seed = vStripId * 13.7;

            float tearBottom = tearFbm(vUv.x * 35.0 + seed) * tearDepth;
            float tearTop = tearFbm(vUv.x * 35.0 + seed + 100.0) * tearDepth;

            if (localV < tearBottom || localV > 1.0 - tearTop) {
                discard;
            }
        }

      
        vec2 mcUv = gl_FrontFacing ? vMatcapUv : vec2(1.0 - vMatcapUv.x, 1.0 - vMatcapUv.y);
        vec3 matcapColor = texture2D(uMatcap, mcUv).rgb;
        vec3 lighting = mix(vec3(1.0), matcapColor, uMatcapStrength) * uBrightness;

      
        if (!gl_FrontFacing) {
            vec3 backBase = vec3(0.341, 0.333, 0.286);
            gl_FragColor = vec4(backBase * lighting, uOpacity);
            #include <colorspace_fragment>
            return;
        }

        vec2 atlasUv = vUv * uTexScale + uTexOffset;
        vec4 texColor = texture2D(uTexture, atlasUv);
        gl_FragColor = vec4(texColor.rgb * lighting, texColor.a * uOpacity);
        #include <colorspace_fragment>
    }
  `;
      const LEATHER_VERT = `
  
  
  
    precision highp float;

    uniform float uWaviness;
    uniform float uTime;
    uniform float uSeed;

    varying vec2 vUv;
    varying vec2 vMatcapUv;

    void main() {
        vUv = uv;

      
        float s = uSeed * 6.283;
        float p1 = uTime * 1.2 + uv.x * 5.0 + uv.y * 3.0 + s;
        float p2 = uTime * 1.8 + uv.x * 3.0 - uv.y * 4.0 + s * 1.7;
        float p3 = uTime * 0.7 + uv.y * 6.0 + s * 2.3;
        float waveZ = uWaviness * (
            sin(p1) * 3.0 + sin(p2) * 2.0 + sin(p3) * 1.5
        );

        vec3 displaced = vec3(position.x, position.y, position.z + waveZ);

      
        float dzdx = uWaviness * (cos(p1) * 5.0 * 3.0 + cos(p2) * 3.0 * 2.0);
        float dzdy = uWaviness * (cos(p1) * 3.0 * 3.0 - cos(p2) * 4.0 * 2.0 + cos(p3) * 6.0 * 1.5);
        vec3 surfNormal = normalize(vec3(-dzdx, -dzdy, 1.0));

        vec3 viewNormal = normalize(normalMatrix * surfNormal);
        vMatcapUv = viewNormal.xy * 0.5 + 0.5;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
    }
  `;
      const LEATHER_FRAG = `
  
  
  
    precision highp float;

    uniform sampler2D uTexture;
    uniform sampler2D uMatcap;
    uniform float uOpacity;
    uniform float uMatcapStrength;
    uniform float uBrightness;
    uniform float uSeed;
  
  
    uniform vec2 uTexOffset;
    uniform vec2 uTexScale;

    varying vec2 vUv;
    varying vec2 vMatcapUv;

  
  
  
    float tearHash(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
    }

    float tearNoise(float p) {
        float i = floor(p);
        float f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(tearHash(i), tearHash(i + 1.0), f);
    }

    float tearFbm(float p) {
        return tearNoise(p) * 0.5
             + tearNoise(p * 2.0 + 5.7) * 0.3
             + tearNoise(p * 4.0 + 11.3) * 0.2;
    }

    void main() {
      
        float tearDepth = 0.12;
        float seed = uSeed * 13.7;

        float tearBottom = tearFbm(vUv.x * 35.0 + seed) * tearDepth;
        float tearTop = tearFbm(vUv.x * 35.0 + seed + 100.0) * tearDepth;

        if (vUv.y < tearBottom || vUv.y > 1.0 - tearTop) {
            discard;
        }

      
        vec2 mcUv = gl_FrontFacing ? vMatcapUv : vec2(1.0 - vMatcapUv.x, 1.0 - vMatcapUv.y);
        vec3 matcapColor = texture2D(uMatcap, mcUv).rgb;
        vec3 lighting = mix(vec3(1.0), matcapColor, uMatcapStrength) * uBrightness;

      
        if (!gl_FrontFacing) {
            vec3 backBase = vec3(0.341, 0.333, 0.286);
            gl_FragColor = vec4(backBase * lighting, uOpacity);
            #include <colorspace_fragment>
            return;
        }

        vec2 atlasUv = vUv * uTexScale + uTexOffset;
        vec4 texColor = texture2D(uTexture, atlasUv);
        gl_FragColor = vec4(texColor.rgb * lighting, texColor.a * uOpacity);
        #include <colorspace_fragment>
    }
  `;
      const stripGeo = (w: number, h: number, strips: number, segs: number) => {
        // Cx(1.4,1,10,32) verbatim construction.
        const g = new THREE.BufferGeometry();
        const stripH = h / strips; const cols = segs + 1; const per = cols * 2;
        const pos = new Float32Array(strips * per * 3);
        const uv = new Float32Array(strips * per * 2);
        const nor = new Float32Array(strips * per * 3);
        const idxStrip = new Float32Array(strips * per);
        const index: number[] = [];
        for (let i = 0; i < strips; i++) {
          const y0 = i * stripH - h * 0.5; const y1 = (i + 1) * stripH - h * 0.5;
          const base = i * per;
          for (let t = 0; t < cols; t++) {
            const a = t / segs; const x = a * w - w * 0.5; const v = base + t * 2;
            pos[v * 3] = x; pos[v * 3 + 1] = y0; pos[v * 3 + 2] = 0;
            uv[v * 2] = a; uv[v * 2 + 1] = i / strips; nor[v * 3 + 2] = 1; idxStrip[v] = i;
            pos[(v + 1) * 3] = x; pos[(v + 1) * 3 + 1] = y1; pos[(v + 1) * 3 + 2] = 0;
            uv[(v + 1) * 2] = a; uv[(v + 1) * 2 + 1] = (i + 1) / strips; nor[(v + 1) * 3 + 2] = 1; idxStrip[v + 1] = i;
          }
          for (let e = 0; e < segs; e++) {
            const t = base + e * 2; const n = t + 2;
            index.push(t, n, t + 1, t + 1, n, n + 1);
          }
        }
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        g.setAttribute('aStripIndex', new THREE.BufferAttribute(idxStrip, 1));
        g.setIndex(index);
        return g;
      };
      const shredMat = (tex: THREE.Texture | null, region: number[], strips: number, waviness: number, seed: number) =>
        new THREE.ShaderMaterial({
          transparent: true, side: THREE.DoubleSide, depthWrite: true, depthTest: true,
          vertexShader: strips > 0 ? CERT_VERT : LEATHER_VERT,
          fragmentShader: strips > 0 ? CERT_FRAG : LEATHER_FRAG,
          uniforms: {
            uTexture: { value: tex }, uMatcap: { value: matcapTex },
            uShredProgress: { value: 0 }, uNumStrips: { value: strips },
            uWaviness: { value: waviness }, uTime: { value: 0 }, uSeed: { value: seed },
            uOpacity: { value: 0 }, uMatcapStrength: { value: 0.5 }, uBrightness: { value: 1.35 },
            uTexOffset: { value: new THREE.Vector2(region[0] / 2048, 1 - (region[1] + region[3]) / 2048) },
            uTexScale: { value: new THREE.Vector2(region[2] / 2048, region[3] / 2048) },
          },
        });
      const CERT_REGIONS = [[0,0],[658,0],[1316,0],[0,512],[0,1024],[0,1536],[658,1536],[1316,1536]];
      // Zx table verbatim: position / rotation(rad) / scale.
      const CERT_TABLE: [number[], number[], number][] = [
        [[.6,-.4,6],[3.44,-.2,.1],.85], [[.7,.85,9.5],[2.64,.4,-.3],.8],
        [[-.6,-.7,13.5],[3.74,-.7,.5],.82], [[1,-.35,8],[2.84,.8,-.6],.88],
        [[-.85,.55,15.5],[3.84,-.5,.4],.78], [[.4,-1.05,11],[2.34,.3,-.2],.83],
        [[-.35,.75,18],[3.54,.6,-.5],.8], [[.75,.3,12.5],[2.54,-.4,.7],.86],
        [[-1.05,-.3,7.5],[3.2,.6,-.4],.76], [[.3,1.1,14.5],[2.9,-.8,.3],.84],
        [[-.4,-1.2,9],[3.6,.3,.6],.79], [[1.1,.6,17],[2.5,-.6,-.5],.87],
        [[.07,-.55,20],[3.3,.9,.2],.81], [[-1.2,.2,10.5],[2.7,-.3,.8],.75],
        [[.55,.7,21.5],[3.5,-.4,-.7],.83], [[-.75,-.9,18.5],[2.8,.7,.4],.77],
      ];
      const certGeo = stripGeo(1.4, 1, 10, 32);
      CERT_TABLE.forEach(([pos, rot, scale], i) => {
        const seed = Math.random();
        // Outer cert papers all carry the landscape invoices. Camera
        // looks along +z at rotation.x ~ PI cert faces, so a plain UV
        // map reads horizontally mirrored, layout top-to-bottom
        // correct (pixel-verified). Negative region width flips UV x
        // only: offset (1,0), scale (-1,1), invoices read upright
        // and unmirrored.
        const mat = shredMat(invoiceTex[i % 6], [2048, 0, -2048, 2048], 10, 0.015 + Math.random() * 0.01, seed);
        const mesh = new THREE.Mesh(certGeo, mat);
        // Spread = pos x/y * .95 (Qx), tunnel = pos x/y * .85 ($x).
        const spread = new THREE.Vector3(pos[0] * 0.95, pos[1] * 0.95, pos[2]);
        const tunnel = new THREE.Vector3(pos[0] * 0.7, pos[1] * 0.7, pos[2]);
        mesh.position.copy(spread);
        mesh.rotation.set(rot[0], rot[1], rot[2]);
        mesh.scale.setScalar(scale);
        mesh.frustumCulled = false;
        cruiseGroup.add(mesh);
        certs.push({ mesh, mat, spread, tunnel, rot: mesh.rotation.clone(), seed });
      });
      const LEATHER_REGIONS = [[0,0,492,912],[492,0,492,912],[982,0,492,912],[0,911,491,1137],[492,913,490,1135],[983,912,491,911]];
      // tS table verbatim.
      const LEATHER_TABLE: [number[], number[], number][] = [
        [[.25,-.15,12],[3.3,.1,3.19],.3], [[-.2,.25,13.5],[3,-.3,3.34],.28],
        [[.3,-.2,15],[3.5,.4,2.99],.25], [[-.3,.35,16.5],[2.9,-.2,3.44],.3],
        [[.2,-.25,18],[3.4,.3,3.04],.26], [[-.2,.1,19.5],[3.1,-.5,3.39],.28],
      ];
      const leatherGeo = new THREE.PlaneGeometry(1, 1.8, 16, 16);
      LEATHER_TABLE.forEach(([pos, rot, scale], i) => {
        const region = LEATHER_REGIONS[i];
        const seed = Math.random();
        // ALL centre papers carry the U-logo quote images: the six
        // leather shreds sit on the centre axis (|x| <= .3). Leather
        // rotation.x/z ~ PI with camera looking along +z needs UV
        // tex=(u,1-v) for upright readable text: region
        // [0,2048,2048,-2048] gives offset (0,1), scale (1,-1).
        // LEATHER_REGIONS still supplies each paper's aspect below.
        const mat = shredMat(centreTex[i], [0, 2048, 2048, -2048], 0, 0.012 + Math.random() * 0.008, seed);
        const mesh = new THREE.Mesh(leatherGeo, mat);
        const spread = new THREE.Vector3(pos[0], pos[1], pos[2]);
        mesh.position.copy(spread);
        mesh.rotation.set(rot[0], rot[1], rot[2]);
        const aspect = region[2] / region[3];
        mesh.scale.set(scale * 1.22, scale * 1.22 * 0.5555555555555556 / aspect, scale * 1.22);
        mesh.frustumCulled = false;
        cruiseGroup.add(mesh);
        shreds.push({ mesh, mat, spread, tunnel: new THREE.Vector3(pos[0] * 0.7, pos[1] * 0.7, pos[2]), rot: mesh.rotation.clone(), seed });
      });
      // Dust 250: Mx/Ax/jx shader verbatim (aSize 15-35, uZOffset
      // cruise, drift, depth alpha). In scene3 (not cruiseGroup)
      // because shader adds uZOffset itself.
      {
        const n = 250; const arr = new Float32Array(n * 3);
        const sizes = new Float32Array(n); const seeds = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          arr[i * 3] = (Math.random() - 0.5) * 3; arr[i * 3 + 1] = (Math.random() - 0.5) * 3;
          arr[i * 3 + 2] = 10 + Math.random() * 15;
          sizes[i] = 15 + Math.random() * 20; seeds[i] = Math.random();
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
        g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
        g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
        dustMat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          vertexShader: `
  attribute float aSize;
  attribute float aSeed;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uZOffset;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec3 pos = position;
    pos.z += uZOffset;
    pos.x += sin(uTime * 0.3 + aSeed * 6.283) * 0.15;
    pos.y += sin(uTime * 0.2 + aSeed * 4.1) * 0.1;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = aSize * uPixelRatio * (1.0 / -mvPos.z);
    gl_Position = projectionMatrix * mvPos;
    float depth = -mvPos.z;
    vAlpha = smoothstep(12.0, 4.0, depth) * smoothstep(0.3, 1.0, depth) * uOpacity;
  }
  `,
          fragmentShader: `
  precision mediump float;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float alpha = smoothstep(0.5, 0.15, d) * vAlpha;
    gl_FragColor = vec4(0.5,0.5,0.5, alpha);
  }
  `,
          uniforms: {
            uPixelRatio: { value: renderer3.getPixelRatio() },
            uTime: { value: 0 }, uZOffset: { value: 0 }, uOpacity: { value: 0 },
          },
        });
        dust = new THREE.Points(g, dustMat);
        dust.frustumCulled = false;
        scene3.add(dust);
      }
      // Tunnel chain 8x, pulse bands shader injection.
      try {
        const draco3 = new DRACOLoader(manager);
        draco3.setDecoderPath('/draco/');
        const gltf3 = new GLTFLoader(manager);
        gltf3.setDRACOLoader(draco3);
        const gl = await gltf3.loadAsync(`${BASE}/models/tunnel_new_new.glb`);
        // Zero uS exact: model clone scale .05 (GLB node already
        // scale 48.24, world radius ~2.09 -> tunnel radius ~.105,
        // length ~5.44), group z=27, chain spaced by scaled bbox
        // length. Clone normalized radius to 1.85 (17.7x too big):
        // mouth filled ~79% frame height at t=1 instead of the
        // small centred ring (~9%) under TAP HOLD.
        gl.scene.scale.setScalar(0.05);
        gl.scene.updateWorldMatrix(true, true);
        const bbox = new THREE.Box3().setFromObject(gl.scene);
        const size = bbox.getSize(new THREE.Vector3());
        const centre = bbox.getCenter(new THREE.Vector3());
        const len = size.z;
        tunnelRadius = Math.max(0.001, Math.min(size.x, size.y) / 2);
        // Zero uS exact: clones sit at i*len with NO -bbox.min.z
        // shift, so the first segment spans group z 27-len/2 ..
        // 27+len/2 (entrance 24.28+o). Clone added -bbox.min.z
        // (+2.72): entrance 27+o, dist at t=1 was 2.5 (mouth
        // 15% frame) and the camera never entered -- no zoom
        // feel. Zero dist: t.85 5.0 (8%), t.95 1.5 (26%),
        // t=1 -0.22 (camera inside the mouth, walls fill frame).
        tunnelEntranceOffset = bbox.min.z;
        tunnelGroup.position.z = 27;
        // Zero uS/cS exact (bundle verified): dark bands kill
        // 89% of each .67 cycle (bmask=1 where bdist<=.445 of
        // max .5) AFTER lighting, leaving narrow green ring
        // stripes on black -- the segmented flower rings in
        // Zero. Clone invented band/dark: emissive floor .35
        // everywhere + ambient/dir diffuse on #42ffb7 = green
        // wash radial rays full frame. Pulse multiplies
        // emissive (1+3*band), plane glow adds 0x9db7ff near
        // cam+7, entrance fade alpha by model Y (first copy).
        let modelYMin = Infinity; let modelYMax = -Infinity;
        gl.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const pos = mesh.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i);
            if (y < modelYMin) modelYMin = y;
            if (y > modelYMax) modelYMax = y;
          }
        });
        const fadeEnd = modelYMin + (modelYMax - modelYMin) * 0.2;
        const injectTunnel = (mat: THREE.MeshStandardMaterial, fade: boolean) => {
          mat.onBeforeCompile = (sh) => {
            Object.assign(sh.uniforms, tunnelUniforms);
            sh.vertexShader = sh.vertexShader
              .replace('#include <common>', '#include <common>\nvarying float vTunnelZ;' + (fade ? '\nvarying float vModelZ;' : ''))
              .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTunnelZ = (modelMatrix * vec4(transformed, 1.0)).z;' + (fade ? '\nvModelZ = position.y;' : ''));
            sh.fragmentShader = sh.fragmentShader
              .replace('#include <common>', `#include <common>
                varying float vTunnelZ;
                uniform float uPulseTime; uniform float uPulseFreq;
                uniform float uPulseWidth; uniform float uPulseGain;
                uniform float uPlaneGlowZ; uniform float uPlaneGlowStrength;
                uniform float uPlaneGlowWidth; uniform vec3 uPlaneGlowColor;
                uniform float uBandFreq; uniform float uBandWidth;
                uniform float uBandStrength; uniform float uBandPhase;
                uniform float uBandTransparent; uniform float uBandOrigin;` +
                (fade ? '\nvarying float vModelZ;\nuniform float uFadeZMin;\nuniform float uFadeZEnd;' : ''))
              .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                {
                  float q = fract(vTunnelZ * uPulseFreq + uPulseTime);
                  float bd = min(q, 1.0 - q);
                  float band = 1.0 - smoothstep(0.0, uPulseWidth, bd);
                  totalEmissiveRadiance *= 1.0 + uPulseGain * band;
                }
                {
                  float gd = abs(vTunnelZ - uPlaneGlowZ);
                  float gband = 1.0 - smoothstep(0.0, uPlaneGlowWidth, gd);
                  totalEmissiveRadiance += uPlaneGlowColor * (uPlaneGlowStrength * gband);
                }`)
              .replace('#include <dithering_fragment>', `#include <dithering_fragment>
                {
                  float bq = fract((vTunnelZ - uBandOrigin) * uBandFreq + uBandPhase);
                  float bdist = min(bq, 1.0 - bq);
                  float bmask = (1.0 - step(uBandWidth, bdist)) * uBandStrength;
                  if (uBandTransparent > 0.5 && bmask > 0.995) discard;
                  gl_FragColor.rgb *= 1.0 - bmask * (1.0 - uBandTransparent);
                  gl_FragColor.a *= 1.0 - bmask * uBandTransparent;
                }` + (fade ? '\ngl_FragColor.a *= smoothstep(uFadeZMin, uFadeZEnd, vModelZ);' : ''));
            if (fade) {
              sh.uniforms.uFadeZMin = { value: modelYMin };
              sh.uniforms.uFadeZEnd = { value: fadeEnd };
            }
          };
          mat.customProgramCacheKey = () => fade ? 'tunnel-entrance-fade' : 'tunnel-pulse';
        };
        const makeTunnelMat = (fade: boolean) => {
          const mat = new THREE.MeshStandardMaterial({
            color: 0x42ffb7, emissive: 0x00a34d, emissiveIntensity: 0.95, // user tune: rings brighter (was 0x004216/.5, read dim vs Zero)
            metalness: 0.29, roughness: 0.34, side: THREE.DoubleSide,
            transparent: true, opacity: 0, depthWrite: true, depthTest: true,
          });
          injectTunnel(mat, fade);
          tunnelMats.push(mat);
          return mat;
        };
        // First copy: per-mesh fade material; plane mesh (if the
        // GLB has one -- current tunnel_new_new.glb has none,
        // single Curve mesh) extracted like Zero uS.
        const first = gl.scene.clone(true);
        first.position.set(-centre.x, -centre.y, 0);
        let planeMesh: THREE.Mesh | null = null;
        first.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (mesh.name && mesh.name.toLowerCase().includes('plane')) { planeMesh = mesh; return; }
          mesh.frustumCulled = false;
          mesh.material = makeTunnelMat(true);
        });
        tunnelGroup.add(first);
        if (planeMesh) {
          tunnelGroup.updateWorldMatrix(true, true);
          tunnelGroup.attach(planeMesh);
          (planeMesh as THREE.Mesh).material = new THREE.MeshStandardMaterial({
            color: 0x000000, emissive: 0x9db7ff, emissiveIntensity: 1,
            transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
          });
          (planeMesh as THREE.Mesh).frustumCulled = false;
          tunnelPlane = planeMesh;
          tunnelPlaneBaseScale = (planeMesh as THREE.Mesh).scale.x;
        }
        // Chain copies 1..7 share one no-fade material (Zero).
        const chainMat = makeTunnelMat(false);
        for (let i = 1; i < 8; i++) {
          const clone = gl.scene.clone(true);
          clone.position.set(-centre.x, -centre.y, i * len);
          clone.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.frustumCulled = false;
            mesh.material = chainMat;
          });
          tunnelGroup.add(clone);
        }
        // Zero circle: geometry radius = tunnel radius, scale 1.85
        // (circleRadiusScale), positioned by Ix at camera+4+7,
        // opacity = reveal (white centre), visible at reveal.
        tunnelCap = new THREE.Mesh(
          new THREE.CircleGeometry(tunnelRadius, 64),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
        );
        tunnelCap.scale.setScalar(2.3); // user tune: white centre glow bigger/brighter (Zero 1.85)
        tunnelCap.frustumCulled = false;
        tunnelGroup.add(tunnelCap);
        tunnelLight = new THREE.PointLight(0x9b8f9c, 0, 120, 1.5);
        scene3.add(tunnelLight);
      } catch (e) { fail('stage3 tunnel: ' + String(e)); }
      scene3.add(new THREE.AmbientLight(0xffffff, 0.85));
      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(2, 3, 4);
      scene3.add(key);
      pageState.stage3Ready = true;
      pageState.loaded.push('stage3');
      applyProgress();
    }

    function applyProgress() {
      const t = progress;
      const r = Math.min(t / 0.35, 1);
      // Camera (bundle Xx.scrub exact): act a dolly .19->2 +
      // euler roll 0->90deg (Jx). Flip .35-.385 slerp QuatA
      // (0,0,90) -> QuatB (180,0,180) [Jx+Yx, Yx z=90; clone had
      // 270, papers read rotated 90deg], easeInOutQuad. Cruise:
      // camera baseZ = 2 + a*90 (Bx) while papers/tunnel offset
      // o = a*67.5, so camera GAINS 22.5 on the field: papers
      // pass the camera, tunnel approaches. Clone moved camera
      // and group both by o: relative field frozen, no fly-through.
      const flipRaw = hv3(t, 0.35, 0.385);
      const flip = flipRaw < 0.5 ? 2 * flipRaw * flipRaw : 1 - Math.pow(-2 * flipRaw + 2, 2) / 2;
      const a = t > 0.35 ? hv3(t, 0.35, 1) : 0;
      const o = a * 90 * 0.75;
      const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
      const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, Math.PI));
      if (t <= 0.35) {
        camera3.rotation.set(0, 0, (Math.PI / 2) * r);
        camera3.position.set(0, 0, 0.19 + (2 - 0.19) * r + gateT * 10);
        pageState.stage3CamBaseZ = 0;
      } else {
        camera3.quaternion.copy(qA).slerp(qB, flip);
        const baseZ = 2 + a * 90;
        pageState.stage3CamBaseZ = baseZ;
        camera3.position.set(0, 0, baseZ - holdZoom * 1.5 + gateT * 10);
      }
      pageState.stage3CruiseO = o;
      cruiseGroup.position.z = o;
      tunnelGroup.rotation.z = gateT * gateT * 2.5;
      // Bills.
      for (const b of bills) {
        b.mesh.visible = t < 0.4;
        b.mat.uniforms.uBurn.value = hv3(r, b.burn[0], b.burn[1]);
        b.mat.uniforms.uTime.value = elapsed;
        if (b === bills[0]) b.mat.uniforms.uWaveAmp.value = hv3(r, 0.2, 0.4) * 0.015;
        b.mesh.position.set(b.pos.x, b.pos.y, b.pos.z + r * (0.3 + b.rotSeed * 0.7));
        const p3 = r * 1.5;
        b.mesh.rotation.set(
          b.rot.x + Math.sin(b.rotSeed * 6.283 + r * 3) * p3,
          b.rot.y + Math.cos(b.rotSeed * 4.1 + r * 2.5) * p3,
          b.rot.z + Math.sin(b.rotSeed * 3.7 + r * 4) * p3 * 0.5,
        );
      }
      if (portal) {
        const m = portal.material as THREE.MeshBasicMaterial;
        m.opacity = 1 - hv3(t, 0, 0.056);
        portal.visible = m.opacity > 0.01 && t < 0.4;
        if (bills[0]) {
          portal.position.set(bills[0].mesh.position.x - 0.022, bills[0].mesh.position.y, bills[0].mesh.position.z + 0.01);
          portal.rotation.copy(bills[0].mesh.rotation);
        }
      }
      if (emberMat && embers) {
        emberMat.uniforms.uOpacity.value = Math.min(hv3(t, 0, 0.05), 1 - hv3(t, 0.2, 0.35));
        emberMat.uniforms.uTime.value = elapsed;
        embers.visible = t < 0.35;
      }
      // Certs/shreds converge + shred (bundle scrub+update exact):
      // converge s=hv(t,.2,.95) easeInOutCubic, pos spread->tunnel
      // (+o via cruiseGroup), converge rot offsets sin/cos*c*2,
      // idle rotation base + elapsed*seedRates + sin wobble.
      const fade = hv3(t, 0.385, 0.435);
      const convS = hv3(t, 0.2, 0.95);
      const conv = easeIO(convS);
      const shredP = hv3(t, 0.45, 0.9) * 2.5;
      pageState.stage3CertOpacity = fade;
      pageState.stage3ShredProgress = shredP;
      for (const c of certs) {
        c.mesh.visible = fade > 0.01;
        c.mat.uniforms.uOpacity.value = fade;
        c.mat.uniforms.uShredProgress.value = shredP;
        c.mat.uniforms.uTime.value = elapsed;
        c.mesh.position.set(
          c.spread.x + (c.tunnel.x - c.spread.x) * conv,
          c.spread.y + (c.tunnel.y - c.spread.y) * conv,
          c.spread.z + (c.tunnel.z - c.spread.z) * conv);
        const sd = c.seed; const cs = conv * 2;
        c.mesh.rotation.set(
          c.rot.x + elapsed * ((sd * 2 - 1) * 0.15) + Math.sin(elapsed * 0.4 + sd * 6.283) * 0.08 + Math.sin(sd * 6.283 + conv * 4) * cs,
          c.rot.y + elapsed * (((sd * 3.7) % 1 * 2 - 1) * 0.15) + Math.sin(elapsed * 0.3 + sd * 4.1) * 0.1 + Math.cos(sd * 4.1 + conv * 3.5) * cs,
          c.rot.z + elapsed * (((sd * 7.3) % 1 * 2 - 1) * 0.1) + Math.sin(elapsed * 0.25 + sd * 3.7) * 0.05 + Math.sin(sd * 3.7 + conv * 5) * cs * 0.6);
      }
      for (const c of shreds) {
        c.mesh.visible = fade > 0.01;
        c.mat.uniforms.uOpacity.value = fade;
        c.mat.uniforms.uTime.value = elapsed;
        c.mesh.position.set(
          c.spread.x + (c.tunnel.x - c.spread.x) * conv,
          c.spread.y + (c.tunnel.y - c.spread.y) * conv,
          c.spread.z + (c.tunnel.z - c.spread.z) * conv);
        const sd = c.seed;
        c.mesh.rotation.set(
          c.rot.x + Math.sin(elapsed * 0.3 + sd * 6.283) * 0.12,
          c.rot.y + Math.sin(elapsed * 0.25 + sd * 4.1) * 0.15,
          c.rot.z + Math.sin(elapsed * 0.2 + sd * 3.7) * 0.08);
      }
      if (dustMat && dust) {
        dustMat.uniforms.uOpacity.value = fade;
        dustMat.uniforms.uZOffset.value = o;
        dustMat.uniforms.uTime.value = elapsed;
        dust.visible = fade > 0.01;
      }
      // Tunnel reveal .85 binary (Zero scrub exact): opacity
      // binary, emissiveIntensity stays .5 (gate glow is plane
      // + planeGlow band, not tunnel emissive), light .1.
      const reveal = t >= 0.85 || gateT > 0 ? 1 : 0;
      pageState.stage3TunnelReveal = reveal;
      for (const m of tunnelMats) m.opacity = reveal;
      tunnelGroup.visible = reveal > 0;
      // lS exact: pulse time accumulates dt*speed/spacing,
      // hold compresses spacing / speeds / gains; gate calls
      // lS(dt, hold=1, bandStrength=1-gateT).
      const dt3 = Math.max(0, Math.min(0.1, elapsed - tunnelLastElapsed));
      tunnelLastElapsed = elapsed;
      const holdEff = gateT > 0 ? 1 : holdZoom;
      const spacing = 10 / (1 + holdEff * 0.3);
      tunnelUniforms.uPulseTime.value += (6 * (1 + holdEff * 2)) / spacing * dt3;
      tunnelUniforms.uPulseFreq.value = 1 / spacing;
      tunnelUniforms.uPulseWidth.value = 0.05;
      tunnelUniforms.uPulseGain.value = 4.5 * (1 + holdEff * 3); // user tune: pulse blink brighter (Zero 3)
      tunnelUniforms.uBandFreq.value = 1 / 0.67;
      tunnelUniforms.uBandWidth.value = 0.445;
      tunnelUniforms.uBandStrength.value = 1 - gateT;
      tunnelUniforms.uBandOrigin.value = o + tunnelGroup.position.z;
      tunnelUniforms.uPlaneGlowZ.value = camera3.position.z + 7;
      tunnelUniforms.uPlaneGlowStrength.value = gateT > 0 ? 1.6 + 9 * gateT : reveal * 1.6; // user tune: white blink brighter (Zero .9)
      tunnelUniforms.uPlaneGlowWidth.value = 2.6 * (1 + 3 * gateT); // user tune: wider blink band (Zero 2)
      tunnelUniforms.uPlaneGlowColor.value.set(0x9db7ff).lerp(new THREE.Color(0xffffff), gateT);
      // Ix exact: plane world z = camera + holdZoom*1.5 + 4,
      // circle +7 behind plane; light 1.4 ahead of camera.
      const groupWorldZ = o + tunnelGroup.position.z;
      if (tunnelPlane) {
        const pm = tunnelPlane.material as THREE.MeshStandardMaterial;
        pm.opacity = gateT > 0 ? 0.99 : reveal * 0.99;
        pm.emissiveIntensity = 1 + 9 * gateT;
        pm.emissive.set(0x9db7ff).lerp(new THREE.Color(0xffffff), gateT);
        tunnelPlane.visible = reveal > 0;
        tunnelPlane.position.set(0, 0, camera3.position.z + holdZoom * 1.5 + 4 - groupWorldZ);
        tunnelPlane.scale.setScalar(tunnelPlaneBaseScale);
      }
      if (tunnelCap) {
        (tunnelCap.material as THREE.MeshBasicMaterial).opacity = reveal;
        tunnelCap.visible = reveal > 0;
        tunnelCap.position.set(0, 0, camera3.position.z + holdZoom * 1.5 + 11 - groupWorldZ);
      }
      if (tunnelLight) {
        tunnelLight.intensity = reveal * 0.35; // user tune: centre glow brighter (Zero .1)
        tunnelLight.position.set(0, 0, camera3.position.z + 1.4);
      }
      // Projection check: entrance centre must project to NDC 0,0
      // (screen centre, TAP HOLD ring alignment).
      const entranceZ = groupWorldZ + tunnelEntranceOffset;
      const proj = new THREE.Vector3(0, 0, entranceZ).project(camera3);
      pageState.stage3Tunnel = {
        radius: tunnelRadius, entranceZ, camZ: camera3.position.z,
        dist: entranceZ - camera3.position.z,
        capWorldZ: camera3.position.z + holdZoom * 1.5 + 11,
        ndcX: proj.x, ndcY: proj.y,
        diamFracH: entranceZ - camera3.position.z > 0.05
          ? (2 * tunnelRadius) / (2 * (entranceZ - camera3.position.z) * Math.tan(THREE.MathUtils.degToRad(camera3.fov / 2)))
          : 1.5, // camera inside the mouth: walls fill the frame
      };
      pageState.stage3CameraZ = camera3.position.z;
      pageState.stage3Burn = bills[0] ? (bills[0].mat.uniforms.uBurn.value as number) : 0;
    }

    function resize() {
      if (!renderer3 || !canvasEl) return;
      const w = window.innerWidth; const h = window.innerHeight;
      renderer3.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer3.setSize(w, h, false);
      camera3.aspect = w / h;
      camera3.fov = w <= 768 ? 40 : 30;
      camera3.updateProjectionMatrix();
      stage3Fx.resize();
    }
    resize();
    return {
      load,
      resize,
      show: () => { shown = true; resize(); stage3Fx.show(); applyProgress(); },
      hide: () => { shown = false; stage3Fx.hide(); },
      setProgress: (t: number) => { progress = t; applyProgress(); },
      setHoldZoom: (z: number) => { holdZoom = z; applyProgress(); },
      setGate: (g: number) => { gateT = g; applyProgress(); },
      update: (dt: number) => {
        if (!shown || !renderer3) return;
        elapsed += dt;
        applyProgress();
        // Camera rig sway (Zero cameraRig, influence hv(t,0,.05)*.3
        // in stage3 scrub): save pos/quat, offset right/up by
        // sway*.18*influence, lookAt focal 1 unit ahead with LOCAL
        // up (keeps flip roll), render, restore. Clone had no rig
        // in stage3: papers/camera felt locked vs Zero parallax.
        const reduced3 = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const savedPos3 = camera3.position.clone();
        const savedQuat3 = camera3.quaternion.clone();
        if (!reduced3) {
          const k = 1 - Math.exp(-dt / 0.12);
          sway3X += (pointerNDC.x - sway3X) * k;
          sway3Y += (pointerNDC.y - sway3Y) * k;
          // Focal 1 unit ahead swung the distant vanishing
          // point ~85px with cursor at edge (live frame
          // 2026-12-09: tunnel convergence offset right).
          // Focal 10 units + influence damped 80% through
          // paper section keeps centre axis locked, parallax
          // stays subtle on near papers.
          const influence = hv3(progress, 0, 0.05) * 0.3
            * (1 - hv3(progress, 0.35, 0.55) * 0.8);
          const fwd3 = new THREE.Vector3(0, 0, -1).applyQuaternion(savedQuat3);
          const focal3 = savedPos3.clone().addScaledVector(fwd3, 10);
          const right3 = new THREE.Vector3(1, 0, 0).applyQuaternion(savedQuat3);
          const up3 = new THREE.Vector3(0, 1, 0).applyQuaternion(savedQuat3);
          camera3.position
            .addScaledVector(right3, sway3X * 0.18 * influence)
            .addScaledVector(up3, sway3Y * 0.18 * influence);
          const look3 = new THREE.Matrix4().lookAt(camera3.position, focal3, up3);
          camera3.quaternion.setFromRotationMatrix(look3);
        } else { sway3X = 0; sway3Y = 0; }
        renderer3.render(scene3, camera3);
        camera3.position.copy(savedPos3);
        camera3.quaternion.copy(savedQuat3);
        stage3Fx.update();
      },
    };
  })();

  return stage3Scene;
}
