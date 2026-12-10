// Underflow pageState - PER FLOW (user order, 2026-12-06): for now ONLY the
// loader -> ice -> gate/draw flow exists in this file, ending at the blank
// after the gate exits, then the gate0to1 auto-scroll (50vh, 3.5s) and the
// "You Believed" sprite entry (placeholder sprite re-cropped from
// texts.ktx2 — the user makes his own sprite later). In Zero there is NO
// dummy text section between the gate and the sprite, so there is none
// here either: the flow is gate -> blank/whiteout -> gate0to1 -> believed.
// No ruler, navbar, SCROLL prompt or stages yet — those
// come later, as their own steps. The full multi-stage build (all six stage
// scenes, camera flight, ScrollTrigger scrub, TAP HOLD, stage headlines)
// is backed up at ~/workspace/zero-pageState-build/backup-full-stages-2026-12-06/
// and gets re-added flow by flow later. Do NOT restore stages here.
// Now the MAIN root route (/) on branch page2/3d-test. The Garcy hero lives
// on main; this branch is the Underflow pageState branch. Local pageState, not a showcase.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import gsap from 'gsap';
import { $, BASE, GATE_BG, GATE_CAM_LOOK, GATE_CAM_POS, GATE_LIGHT, fail, pageState, playAudio } from './shared';
import { LoaderNumber, makeLoaderGradientTexture } from './loader';
import { FrostingPass } from './frost';
import { LoaderHand, findTopVertex } from './hand';
import { createStage1BgFg, createStage1Hands } from './stage-100';
import { createStage2Hands } from './stage-75';
import { createStage3Scene } from './stage-50';

async function main() {
  const canvas = $('#zs-canvas') as HTMLCanvasElement | null;
  const loaderEl = $('#zs-loader');
  const hudLoading = $('#zs-hud-loading');
  const preCanvas99 = $('#pre-canvas-99');
  if (!canvas || !loaderEl) return;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch (e) {
    fail('WebGL unavailable: ' + String(e));
    loaderEl.textContent = 'WebGL is not available in this browser.';
    return;
  }
  pageState.webgl = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = GATE_LIGHT.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // ---- STEP 1: loader scene + ice pass (see the classes above).
  document.body.classList.add('webgl-loader-overlay');
  // Procedural loader gradient, drawn as a fullscreen quad behind everything
  // while the loader/gate is up (Zero's bg pass, slot A).
  const bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgScene = new THREE.Scene();
  bgScene.add(bgCamera);
  const bgQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: makeLoaderGradientTexture(), toneMapped: false, depthWrite: false, depthTest: false }),
  );
  bgScene.add(bgQuad);
  // Loader camera: fov 30 desktop / 40 mobile (width <= 768), z = .5 (REA §1.3).
  const loaderCamera = new THREE.PerspectiveCamera(
    window.innerWidth <= 768 ? 40 : 30,
    window.innerWidth / window.innerHeight, 0.1, 30,
  );
  loaderCamera.position.z = 0.5;
  const loaderScene = new THREE.Scene();
  loaderScene.add(loaderCamera);
  const loaderNumber = new LoaderNumber(loaderCamera);
  loaderNumber.resize(window.innerWidth, window.innerHeight);
  loaderNumber.setNumber(99);
  loaderNumber.loadLogo();
  // The scene itself is rendered into an RT first, then the frost composite
  // samples it (tDiffuse) and draws to the screen.
  const dbSize = renderer.getDrawingBufferSize(new THREE.Vector2());
  const sceneRT = new THREE.WebGLRenderTarget(dbSize.x, dbSize.y, { samples: 4, depthBuffer: true });
  sceneRT.texture.colorSpace = THREE.SRGBColorSpace;
  const frost = new FrostingPass();
  frost.setSize(window.innerWidth, window.innerHeight, dbSize.x, dbSize.y);
  pageState.frostActive = true;
  // While the loader/gate is up, the gradient quad is the backdrop; after
  // the gate completes, the stage background colour takes over (see animate).
  let useGradientBg = true;

  // Pointer state in NDC, shared by the frost pass (ice clearing + parallax).
  // The loader hand (step 2) will reuse the same state.
  const pointerNDC = new THREE.Vector2(0, 0);
  let pointerDown = false;
  // FIX 2: smoothed frost-trail cursor intensity. It ramps 0 -> 2 over
  // ~0.2s after press (and back to 0 on release) so the trail disc never
  // stamps at full strength on the very first frame of a drag.
  let trailIntensity = 0;
  let frostShiftX = 0;
  let frostShiftY = 0;
  const trackPointer = (e: PointerEvent) => {
    pointerNDC.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    // STEP 2: feed the same NDC point to the hand (REA §5.2: every
    // pointermove + every frame via update()).
    loaderHand.setCursor(pointerNDC.x, pointerNDC.y);
  };
  window.addEventListener('pointermove', trackPointer);
  window.addEventListener('pointerdown', (e) => { pointerDown = true; trackPointer(e); });
  const releasePointer = () => { pointerDown = false; };
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);

  // ---- Loader progress (REA §3.4): target `i`, displayed `a` chases it with
  // duration max((1-a)*1.8, .6)s, power1.out. Phases: 0 -> .15 in .5s, then
  // .15 -> .80 while assets load, .80 -> .90 on ready (8s timeout), .95, 1.0.
  const loadTarget = { value: 0 };
  const loadShown = { value: 0 };
  let chaseTween: gsap.core.Tween | null = null;
  let lastShownPct = -1;
  function updateLoader(v: number) {
    // Displayed number counts DOWN: max(99 - floor(progress*33)*3, 0).
    const n = Math.max(99 - Math.floor(v * 33) * 3, 0);
    pageState.loaderProgress = v;
    if (n > 0) {
      loaderNumber.setNumber(n);
      pageState.loaderNumber = n;
    }
  }
  function chase() {
    const dur = Math.max((1 - loadShown.value) * 1.8, 0.6);
    chaseTween?.kill();
    chaseTween = gsap.to(loadShown, {
      value: loadTarget.value, duration: dur, ease: 'power1.out', overwrite: true,
      onUpdate: () => {
        const pct = Math.floor(loadShown.value * 100);
        if (pct !== lastShownPct) {
          lastShownPct = pct;
          updateLoader(loadShown.value);
        }
        frost.material.uniforms.uLoadProgress.value = loadShown.value;
      },
    });
  }
  // ---- Stage scene + camera + lights (moved up: the render loop below
  // needs them before phase 1 so the loader renders while assets load).
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(GATE_BG);
  scene.fog = new THREE.Fog(GATE_BG, GATE_LIGHT.fogNear, GATE_LIGHT.fogFar);
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(...GATE_CAM_POS);
  camera.lookAt(...GATE_CAM_LOOK);

  // Static gate light rig (mint, from the -100 stage palette).
  const hemi = new THREE.HemisphereLight(GATE_LIGHT.hemiSky, GATE_LIGHT.hemiGround, GATE_LIGHT.hemiInt);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(GATE_LIGHT.key, GATE_LIGHT.keyInt);
  dir.position.set(...GATE_LIGHT.keyPos);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(GATE_LIGHT.fill, GATE_LIGHT.fillInt);
  fill.position.set(-4, -2, 3);
  scene.add(fill);

  // PER FLOW: a single group for the gate hand (loader_hand.glb). The six
  // stage groups live in the backup (see header). The hand hangs under the
  // LoaderHand pivot (step 2): the pivot sits at the fingertip, so the
  // fingertip — not the model centre — tracks the cursor.
  const gateHand = new THREE.Group();
  const loaderHand = new LoaderHand(camera, gateHand);
  // HAND BEHIND THE ICE (corrected 2026-12-06, user diagnosis): the hand
  // lives IN the main scene, so it is rendered into sceneRT and the frost
  // composite renders OVER it — seen through the ice, distorted by the
  // verbatim frost shader (up to 0.05 UV displacement through the
  // crack-scale ice normal map, frost_normal.webp), like frosted glass:
  // jagged torn edges, glitched, fingertip still tracking the cursor.
  // The earlier foreground fix (separate handScene rendered AFTER the
  // composite) was WRONG — it left the hand crisp and floating in front
  // of the ice, reading as a clean green blob with no depth. Reverted:
  // the hand goes through the frost like everything else in Zero.
  scene.add(loaderHand.pivot);

  // Mixers + Timer (moved up with the scene; models push mixers later).
  const mixers: THREE.AnimationMixer[] = [];
  // THREE.Clock is deprecated in r187; Timer is the replacement.
  const timer = new THREE.Timer();



  const stage1Hands = createStage1Hands(pointerNDC);
  const stage1BgFg = createStage1BgFg(pointerNDC);
  const stage2Hands = createStage2Hands(pointerNDC);
  const stage3Scene = createStage3Scene(pointerNDC);
  // ---- Render loop (moved up: it must run DURING loading, so the
  // countdown number visibly ticks and the frost freeze front visibly
  // grows top->bottom while assets load. The scene holds only the gate
  // hand until its model arrives.
  function animate() {
    requestAnimationFrame(animate);
    timer.update();
    const dt = timer.getDelta();
    for (const m of mixers) m.update(dt);
    // STEP 2: the loader hand follows the cursor (lerp .2/frame, entry
    // rise, lean) — every frame, once entered and the model is ready.
    loaderHand.update();
    // -100 step 2: hands scrub/camera/idle + render (no-op until shown).
    stage1Hands.update(dt);
    // -100 step 3: bg/fg/god-rays passes (no-op until shown).
    stage1BgFg.update(dt);
    // -75: stage2 hands/shatter/shards (no-op until shown).
    stage2Hands.update(dt);
    stage3Scene.update(dt);
    if (frost.active) {
      // Frost parallax: the ice texture drifts toward the pointer, max
      // +/-0.012 UV, lerped with t = 1-exp(-4*dt) (REA §5.2).
      const ft = 1 - Math.exp(-4 * dt);
      frostShiftX += (pointerNDC.x * 0.012 - frostShiftX) * ft;
      frostShiftY += (pointerNDC.y * 0.012 - frostShiftY) * ft;
      frost.setShift(frostShiftX, frostShiftY);
      // FIX 2: ramp the trail disc in (1-exp(-14*dt) ≈ 0.2s to full) instead
      // of stamping intensity 2 on the press frame.
      const targetIntensity = pointerDown ? 2 : 0;
      trailIntensity += (targetIntensity - trailIntensity) * (1 - Math.exp(-14 * dt));
      frost.setInput(pointerNDC.x, pointerNDC.y, pointerDown, trailIntensity);
      // 1. Scene (gradient bg + loader plane + stage scene) into sceneRT.
      renderer.setRenderTarget(sceneRT);
      if (useGradientBg) {
        renderer.render(bgScene, bgCamera);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(loaderScene, loaderCamera);
        // The stage scene's background colour must not wipe the gradient
        // quad, so render it with background temporarily unset.
        const savedBg = scene.background;
        scene.background = null;
        renderer.render(scene, camera);
        scene.background = savedBg;
        renderer.autoClear = true;
      } else {
        renderer.render(scene, camera);
      }
      // 2. Trail update + frost composite to the screen. The composite
      // renders OVER the whole sceneRT — background, loader plane, gate
      // hand included — so the hand is seen through the ice, distorted
      // by the frost, like frosted glass. That is the Zero layering.
      frost.render(renderer, sceneRT.texture, dt);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      // Frost off (after gate0to1 teardown): the hand is already exited
      // and invisible by then, so nothing extra renders here.
    }
  }
  animate();

  // Phase 1: 0 -> .15 in .5s, power2.inOut, before any asset load starts.
  await new Promise<void>((resolve) => {
    gsap.to(loadTarget, {
      value: 0.15, duration: 0.5, ease: 'power2.inOut',
      onUpdate: chase, onComplete: () => resolve(),
    });
  });


  // LOADER-HANG FIX (2026-12-07, user stuck at loading, number 21 /
  // progress 0.8 forever): stage1 assets shared this LoadingManager, so
  // subresources (draco/basis decoders, GLB buffers) kept registering
  // items AFTER the finish block set loadTarget=1. Each late onProgress
  // reset loadTarget to <=0.8 and chase() killed the final tween whose
  // onComplete the finish block awaited — that await never resolved and
  // the gate never opened. Reproduced headlessly: onProgress 17/17 fired
  // after "race done, target=1", resetting target to 0.8. Guards below:
  // (a) onProgress is a no-op once finishing starts, (b) stage1 loads on
  // its OWN manager/loaders in the background, never in the gate's
  // readyPromise, (c) the final chase await races a timeout and forces
  // shown=1, (d) gate texture awaits time out to null instead of hanging.
  let loadFinishing = false;
  const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([p, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

  const manager = new THREE.LoadingManager();

  const draco = new DRACOLoader(manager);
  draco.setDecoderPath('/draco/');
  const gltf = new GLTFLoader(manager);
  gltf.setDRACOLoader(draco);
  const texLoader = new THREE.TextureLoader(manager);

  let itemsTotal = 1;
  let itemsLoaded = 0;
  manager.onProgress = (_url, loaded, total) => {
    if (loadFinishing) return; // late subresource: never reset target/kill final tween
    itemsLoaded = loaded;
    itemsTotal = Math.max(total, 1);
    // Phase 2: .15 -> .80 while assets load.
    loadTarget.value = 0.15 + (loaded / Math.max(total, 1)) * 0.65;
    chase();
  };

  // ---- Matcap for the hands. The GLB hand materials render flat grey under
  // standard lights; the original shades them with matcap-hand.webp (bright
  // green sphere gradient). MeshMatcapMaterial reproduces Zero's look.
  const handMatcap = await withTimeout<THREE.Texture | null>(texLoader.loadAsync(`${BASE}/textures/matcap-hand.webp`), 8000, null).catch((e) => {
    fail('texture matcap-hand failed: ' + String(e));
    return null;
  });
  if (handMatcap) handMatcap.colorSpace = THREE.SRGBColorSpace;
  const handMat = handMatcap
    ? new THREE.MeshMatcapMaterial({ matcap: handMatcap, side: THREE.DoubleSide, toneMapped: false })
    : new THREE.MeshStandardMaterial({ color: 0x2fbf71, roughness: 0.55 });

  // ---- Ice textures for the frosting pass (REA §2.1, mandatory assets).
  // frost.webp was already in the pageState set; frost_normal.webp was missing
  // until step 1 (see pageState/zero-assets/INVENTORY.md).
  const frostTex = await withTimeout<THREE.Texture | null>(texLoader.loadAsync(`${BASE}/textures/frost.webp`), 8000, null).catch((e) => {
    fail('texture frost failed: ' + String(e));
    return null;
  });
  if (frostTex) frost.setFrostTexture(frostTex);
  const iceNormalTex = await withTimeout<THREE.Texture | null>(texLoader.loadAsync(`${BASE}/textures/frost_normal.webp`), 8000, null).catch((e) => {
    fail('texture frost_normal failed: ' + String(e));
    return null;
  });
  if (iceNormalTex) frost.setIceNormalTexture(iceNormalTex);
  // ---- The gate hand only (PER FLOW). loader_hand.glb is the green hand
  // behind the gate (REA section 5: scale 8 after the 2026-12-06 size fix,
  // distance 2, matcap-hand.webp).
  // All other stage models live in the backup.
  const modelJobs = [
    (async () => {
      try {
        const gl = await gltf.loadAsync(`${BASE}/models/loader_hand.glb`);
        const holder = new THREE.Group();
        holder.add(gl.scene);
        // Scale 8 (user order 2026-12-06: scale 6 still read too small on
        // his screen). Measured with the Draco-decoded vertices projected
        // through three r187 at 1920x1000, gate camera fov 45: scale 6 =
        // 314x544 px, 7.2 = 365x597, 7.5 = 377x608, 8 = 398x627 px, fov 36
        // scale 6 = 400x693. Scale-only was chosen over narrowing the fov:
        // one variable, camera/perspective unchanged, fingertip (the GLB
        // origin) stays exactly on the cursor at centre and all corners,
        // wrist still cropped at rest (bbox y1 1095 at 1920x1000).
        holder.scale.setScalar(7.2); // HANDS FIX: 8 read huge/mottled at 980x569 drag; 7.2 keeps wrist crop, fingers readable
        gl.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          // REA §5.1: frustum culling off on all hand children.
          o.frustumCulled = false;
          if (mesh.isMesh) {
            // A matcap material samples one constant texel if the geometry
            // has no normals - rebuild them from the triangles first.
            if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
            mesh.material = handMat;
          }
        });
        if (gl.animations.length) {
          const mixer = new THREE.AnimationMixer(gl.scene);
          for (const clip of gl.animations) mixer.clipAction(clip).play();
          mixers.push(mixer);
        }
        gateHand.add(holder);
        pageState.loaded.push('loaderHand');
        // STEP 2: the fingertip IS the GLB origin (projection proof in the
        // header comment), so the anchor offset is zero — the pivot sits
        // exactly on the model origin, like the original vO code.
        loaderHand.setFingertipOffset(new THREE.Vector3(0, 0, 0));
        loaderHand.markReady();
      } catch (err) {
        pageState.failed.push('loaderHand');
        fail('model loaderHand: ' + String(err));
        // Placeholder so the gate is never empty/black: a simple green form.
        const ph = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.35, 1.1, 6, 12),
          new THREE.MeshStandardMaterial({ color: 0x2fbf71, roughness: 0.6 }),
        );
        ph.position.y = 0.4;
        gateHand.add(ph);
        loaderHand.setFingertipOffset(findTopVertex(gateHand));
        loaderHand.markReady();
      }
    })(),
  ];
  // -100 step 2: hands + camera GLBs pre-warm during the loader (Zero
  // REA §2), but on their OWN manager/loaders and fire-and-forget: the
  // gate must never wait on stage1 assets, and their subresources must
  // never touch the gate LoadingManager (loader-hang fix above). A
  // stage1 failure (e.g. KTX2 transcode RangeError on some GPUs) leaves
  // the hands scene empty, gate/believed flow unaffected.
  void (async () => {
    try {
      const stage1Manager = new THREE.LoadingManager();
      const stage1Draco = new DRACOLoader(stage1Manager);
      stage1Draco.setDecoderPath('/draco/');
      const stage1Gltf = new GLTFLoader(stage1Manager);
      stage1Gltf.setDRACOLoader(stage1Draco);
      await stage1Hands.load(stage1Gltf, stage1Manager, handMatcap);
    } catch (err) {
      pageState.failed.push('stage1Hands');
      fail('model stage1Hands: ' + String(err));
    }
  })();
  // -75: stage2 assets pre-warm the same way (Zero loads stage2
  // during gate1to2 enter; preloading here means the shatter
  // never waits on GLBs — gate must never hang on them either).
  void (async () => {
    try {
      const stage2Manager = new THREE.LoadingManager();
      const stage2Draco = new DRACOLoader(stage2Manager);
      stage2Draco.setDecoderPath('/draco/');
      const stage2Gltf = new GLTFLoader(stage2Manager);
      stage2Gltf.setDRACOLoader(stage2Draco);
      await stage2Hands.load(stage2Gltf, stage2Manager);
    } catch (err) {
      pageState.failed.push('stage2Hands');
      pageState.stage2HandsError = String(err);
      fail('model stage2Hands: ' + String(err));
    }
  })();
  void (async () => {
    try { await stage3Scene.load(); }
    catch (err) { pageState.failed.push('stage3'); fail('model stage3: ' + String(err)); }
  })();
  // NOTE: the await block that finishes loading lives at the end of main().
  // The render loop already runs (started before phase 1).

  // ---- XP + chrome refs (PER FLOW: no stages, no ScrollTrigger, no
  // camera flight - the camera stays on the gate framing).
  const chromeEl = document.querySelector<HTMLElement>('.zs-chrome');
  // Standalone XP pill (this step) — top-right, dummy-styled, hidden
  // until the text section enters.
  const xpPillEl = $('#zs-xp-pill');
  const xpPillValue = $('#zs-xp-pill-value');
  // PER FLOW (user correction 2026-12-06): no reward screen in this step,
  // so no reward element. The flow lands on a clean blank state instead.
  // Step 6: chromeEl is the real -100 chrome (ruler/navbar/bottom
  // bar/SCROLL), shown by showChrome() on believed enter. The XP
  // pill (#zs-xp-pill) is the navbar right group; XP is awarded on
  // believed enter (stage-1 enter, REA section 9) via animateXpTo().
  // blank beat removed 2026-12-07 (continuity fix) — element kept in DOM, unused.

  // REMOVED 2026-12-06 (fix pass): the dummy text section + orb are gone.
  // In Zero there is no text section between the circle gate and
  // "You Believed" — the flow goes gate -> melt/whiteout -> sprite — so
  // the dummy headline, paragraph and light orb were removed with the
  // text phase. The XP award moved to the believed enter (see
  // animateXpTo, called from showBelieved).

  // ---- gate0to1 auto-scroll + "You Believed" entry (this step,
  // REWARD_XP_REA.md §5, §7, §8). Flow: after the gate exits to the blank,
  // the 50vh auto-scroll runs 3.5s with smoothstep easing (n^2(3-2n),
  // REA §4), driving a REAL
  // window scroll (scrollY 0 -> 50vh via the .zs-scroll-space spacer) and
  // the scrub: bg crossfade 0 -> 67% of the scroll, screen whiteout over
  // the last 17% (t=.83 -> 1). Teardown then deactivates the frosting
  // pass, resets every ice uniform to 0, and the "You Believed" sprite
  // noise-dissolves in over 4s, outExpo (entrance REA 2026-12-07).
  // Scroll is HELD
  // until the sprite is fully visible OR 1s elapses — the 1s cap wins in
  // practice. Motion grammar (motionmaxxing): the auto-scroll is the
  // transition itself (no pop), the sprite lands decelerating (expo.out),
  // the fg vignette fades in 1s after a 1s delay (power2.inOut).
  const whiteoutEl = $('#zs-whiteout');
  const spacerEl = $('#zs-scroll-space');
  const believedEl = $('#zs-believed');
  const believedWrap = $('#zs-believed-img-wrap');
  const believedCanvas = $('#zs-believed-canvas') as HTMLCanvasElement | null;
  // Fallback only: shown fully revealed if WebGL is unavailable.
  const believedImg = $('#zs-believed-img') as HTMLImageElement | null;
  // -100 BZ step 4: sprite texts 2-4 wraps (college / land / a JOB).
  const collegeWrap = $('#zs-sprite-college');
  const landYouWrap = $('#zs-sprite-land-you');
  const aJobWrap = $('#zs-sprite-a-job');
  const believedFg = $('#zs-believed-fg');
  // ---- Cursor: Hover Lens + custom pixel cursor (cursor REA
  // 2026-12-07, ~/workspace/zero-pageState/CURSOR_REA.md). Two NO-LAG layers
  // stack around the cursor in Zero from -100 BZ to 0, and the clone
  // previously had neither right: it used the OS arrow plus a DOM orb
  // behind the sprite following via gsap.quickTo 0.8s (deliberate lag,
  // bg-only, additive white). That orb is DELETED. Motion grammar
  // (motionmaxxing): the lens/cursor are rigidly attached to the hand,
  // so any easing on position reads as detachment — position is set
  // synchronously on pointermove; only the lens intensity fades in
  // (0.6s power2.out, Zero sA()) so the stage entry does not pop.
  const hoverLensCanvas = $('#zs-hover-lens') as HTMLCanvasElement | null;
  const cursorEl = $('#zs-cursor');
  // Desktop only (Zero: rA = !isMobile; touch/coarse never inits).
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const lensReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastPointerX = window.innerWidth / 2;
  let lastPointerY = window.innerHeight / 2;
  // Multi-touch freeze (REA): while >1 pointer is down the lens holds
  // its last position instead of jumping between touches.
  let activePointers = 0;
  window.addEventListener('pointerdown', () => { activePointers++; }, { passive: true });
  const releaseActivePointer = () => { activePointers = Math.max(0, activePointers - 1); };
  window.addEventListener('pointerup', releaseActivePointer, { passive: true });
  window.addEventListener('pointercancel', releaseActivePointer, { passive: true });

  // Hover Lens: fullscreen WebGL overlay ABOVE the believed sprite,
  // BELOW the whiteout (z 21) and XP pill (z 22), so HUD stays
  // undodged. The fragment shader is Zero's fgPass lens verbatim
  // (uHoverGlow .75, warm (1,.86,.62),
  // glow = pow(1-smoothstep(0,r,dist),1.8), discMask cut .95r->r),
  // EXCEPT the radius: Zero hard-codes uHoverRadius .26 (disc
  // diameter .52 x viewport height, ~296px at 980x569, ~520px at
  // 1920x1000), which the user found way too big ("gede banget").
  // User follow-up 2026-12-07: make it flexible. Radius is now
  // computed in JS from the viewport on every render/resize:
  // diameter = clamp(160px, 32vh, 340px), uHoverRadius =
  // diameter / (2 x height). That is ~182px at 980x569, ~320px at
  // 1920x1000, ~270px at 390x844, floored at 160px on short
  // viewports and capped at 340px on tall ones, so the disc stays
  // proportionate instead of scaling without bound. This deviates
  // from the Zero REA radius on user feedback; the formula below
  // (HOVER_LENS_* constants) is the one place to tune it. The
  // shader writes the dodge factor b = clamp(glowCol*glow*discMask*.75,0,.9)
  // as source colour with alpha 1. CSS mix-blend-mode: color-dodge
  // then computes backdrop/(1-b) — exactly Zero's
  // finalRGB = finalRGB/(1-b) over tDiffuse — so bg AND sprite
  // lettering dodge together without re-compositing the DOM section
  // into a texture. Outside the disc b=0 and the dodge is identity.
  // Centre multipliers x4.0/x2.8/x1.87 fall out of b=(.75,.645,.465).
  const hoverLens = (() => {
    if (!hoverLensCanvas || !finePointer) {
      if (hoverLensCanvas) hoverLensCanvas.style.display = 'none';
      return null;
    }
    const gl = hoverLensCanvas.getContext('webgl', {
      alpha: true, premultipliedAlpha: false, antialias: false,
    }) as WebGLRenderingContext | null;
    if (!gl) { hoverLensCanvas.style.display = 'none'; return null; }
    const glc: WebGLRenderingContext = gl;
    const vertSrc = [
      'attribute vec2 aPos;',
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = aPos * 0.5 + 0.5;',
      '  gl_Position = vec4(aPos, 0.0, 1.0);',
      '}',
    ].join('\n');
    const fragSrc = [
      'precision highp float;',
      'varying vec2 vUv;',
      'uniform vec2 uHoverPos;',
      'uniform float uHoverRadius;',
      'uniform float uHoverIntensity;',
      'uniform float uHoverGlow;',
      'uniform float uViewportAspect;',
      'void main() {',
      '  vec3 b = vec3(0.0);',
      '  if (uHoverIntensity > 0.001) {',
      '    vec2 cm = vUv - uHoverPos;',
      '    cm.x *= uViewportAspect;',
      '    float dist = length(cm);',
      '    float discMask = (1.0 - smoothstep(uHoverRadius * 0.95, uHoverRadius, dist)) * uHoverIntensity;',
      '    if (discMask > 0.001) {',
      '      float glow = pow(1.0 - smoothstep(0.0, uHoverRadius, dist), 1.8);',
      '      vec3 glowCol = vec3(1.0, 0.86, 0.62);',
      '      b = clamp(glowCol * glow * discMask * uHoverGlow, 0.0, 0.9);',
      '    }',
      '  }',
      '  gl_FragColor = vec4(b, 1.0);',
      '}',
    ].join('\n');
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) { hoverLensCanvas.style.display = 'none'; return null; }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { hoverLensCanvas.style.display = 'none'; return null; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const uHoverPos = gl.getUniformLocation(prog, 'uHoverPos');
    const uHoverIntensity = gl.getUniformLocation(prog, 'uHoverIntensity');
    const uHoverRadius = gl.getUniformLocation(prog, 'uHoverRadius');
    const uViewportAspect = gl.getUniformLocation(prog, 'uViewportAspect');
    gl.uniform1f(gl.getUniformLocation(prog, 'uHoverGlow'), 0.75);
    // Flexible lens size (user 2026-12-07): disc diameter in CSS px
    // is clamp(160px, 32vh, 340px) instead of Zero's fixed
    // .52 x height. Shader radius is in aspect-corrected UV where
    // diameter_px = 2 x uHoverRadius x viewport height, so
    // uHoverRadius = diameter_px / (2 x height), recomputed in
    // render() so resize updates it live.
    const HOVER_LENS_MIN_DIAMETER_PX = 160;
    const HOVER_LENS_DIAMETER_VH = 0.32;
    const HOVER_LENS_MAX_DIAMETER_PX = 340;
    function hoverLensRadius() {
      const vh = Math.max(1, window.innerHeight);
      const diameterPx = Math.min(
        HOVER_LENS_MAX_DIAMETER_PX,
        Math.max(HOVER_LENS_MIN_DIAMETER_PX, HOVER_LENS_DIAMETER_VH * vh),
      );
      return diameterPx / (2 * vh);
    }
    gl.disable(gl.BLEND);
    let intensity = 0;
    let posX = 0.5;
    let posY = 0.5;
    function render() {
      if (!hoverLensCanvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(window.innerWidth * dpr));
      const h = Math.max(1, Math.round(window.innerHeight * dpr));
      if (hoverLensCanvas.width !== w || hoverLensCanvas.height !== h) {
        hoverLensCanvas.width = w;
        hoverLensCanvas.height = h;
      }
      glc.viewport(0, 0, hoverLensCanvas.width, hoverLensCanvas.height);
      glc.uniform2f(uHoverPos, posX, posY);
      glc.uniform1f(uHoverIntensity, intensity);
      glc.uniform1f(uHoverRadius, hoverLensRadius());
      glc.uniform1f(uViewportAspect, window.innerWidth / window.innerHeight);
      glc.drawArrays(glc.TRIANGLE_STRIP, 0, 4);
    }
    render();
    window.addEventListener('resize', render, { passive: true });
    return {
      // Direct set, no lerp/quickTo/spring (REA proof: Zero sets
      // uHoverPos in the pointermove handler itself).
      setPos(clientX: number, clientY: number) {
        posX = clientX / window.innerWidth;
        posY = 1 - clientY / window.innerHeight;
        if (intensity > 0.001) render();
      },
      setIntensity(v: number) {
        intensity = v;
        pageState.hoverLensIntensity = v;
        render();
      },
      get intensity() { return intensity; },
    };
  })();
  const lensState = { v: 0 };
  function showHoverLens(instant: boolean) {
    if (!hoverLens) return;
    hoverLens.setPos(lastPointerX, lastPointerY);
    gsap.killTweensOf(lensState);
    if (instant || lensReduced) {
      lensState.v = 1;
      hoverLens.setIntensity(1);
      return;
    }
    // Zero sA(): intensity 0->1, 0.6s power2.out at stage-1 enter.
    gsap.to(lensState, {
      v: 1, duration: 0.6, ease: 'power2.out',
      onUpdate: () => hoverLens.setIntensity(lensState.v),
      onComplete: () => hoverLens.setIntensity(1),
    });
  }

  // Custom pixel cursor: 56px div, atlas grid arrow/pointer/grab on
  // row 0, grabbed/text/move on row 1, background-size 168x112,
  // hotspot (0,0), translate3d synchronously on pointermove/down/up.
  // State selection mirrors Zero xC(): data-cursor attr -> inline
  // style cursor (grabbing/grab/pointer/move/text) -> text inputs ->
  // buttons/links/HUD -> arrow. Canvas defaults to arrow unless its
  // inline cursor says grab (the gate canvas sets grab/grabbing).
  const CURSOR_CELLS: Record<string, [number, number]> = {
    arrow: [0, 0], pointer: [1, 0], grab: [2, 0],
    grabbed: [0, 1], text: [1, 1], move: [2, 1],
  };
  let cursorShown = false;
  function setCursorState(name: string) {
    if (!cursorEl || pageState.cursorState === name) return;
    const cell = CURSOR_CELLS[name] ?? CURSOR_CELLS.arrow;
    cursorEl.style.backgroundPosition = `${-cell[0] * 56}px ${-cell[1] * 56}px`;
    pageState.cursorState = name;
  }
  function pickCursorState(x: number, y: number): string {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) return 'arrow';
    const chrome = el.closest('.zs-chrome');
    if (chrome && !chrome.classList.contains('show')) return 'arrow';
    const tagged = el.closest('[data-cursor]') as HTMLElement | null;
    const taggedState = tagged?.dataset.cursor;
    if (taggedState && CURSOR_CELLS[taggedState]) return taggedState;
    for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
      const c = n.style?.cursor;
      if (c === 'grabbing') return 'grabbed';
      if (c === 'grab' || c === 'pointer' || c === 'move' || c === 'text') return c;
    }
    if (el.closest('input, textarea, select, [contenteditable="true"]')) return 'text';
    if (el.closest('button, a, [role="button"]')) return 'pointer';
    return 'arrow';
  }
  function moveCustomCursor(e: PointerEvent) {
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (activePointers <= 1) hoverLens?.setPos(e.clientX, e.clientY);
    if (!finePointer || !cursorEl || e.pointerType === 'touch') return;
    cursorEl.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    setCursorState(pickCursorState(e.clientX, e.clientY));
    if (!cursorShown) {
      cursorShown = true;
      cursorEl.style.opacity = '1';
    }
  }
  window.addEventListener('pointermove', moveCustomCursor, { passive: true });
  window.addEventListener('pointerdown', moveCustomCursor, { passive: true });
  window.addEventListener('pointerup', moveCustomCursor, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    cursorShown = false;
    if (cursorEl) cursorEl.style.opacity = '0';
  });
  // First touch hides the div (REA); coarse pointers never init it
  // because finePointer is false and cursor:none is media-scoped.
  window.addEventListener('touchstart', () => {
    cursorShown = false;
    if (cursorEl) cursorEl.style.opacity = '0';
  }, { passive: true });

  let gate0to1Started = false;
  let gate0to1Active = false;
  let stage0ListenersOff = false;
  const GATE0TO1_VH = 50; // 50vh of scrollable distance (REA §5)
  const maxGateScroll = () => Math.round((window.innerHeight * GATE0TO1_VH) / 100);
  const hv = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  // The scrub, driven by the scroll progress t (0 -> 1). CONTINUITY FIX
  // 2026-12-07 (user: transition felt tiba-tiba / sudden): the bg
  // crossfade (hv(t,0,.67), REA §5) IS the believed mint section fading
  // in over the frost — not a DOM white wash. The old mirror
  // (opacity = max(bgProgress*0.9, whiteout)) washed the screen to 0.9
  // white by t=.67, hiding melt/crack-spread, then teardown cut that
  // white to 0 in one frame. Now the DOM white is ONLY the REA
  // whiteout hv(t,.83,1): it peaks at t=1 and eases back in teardown,
  // revealing the already-crossfaded mint section. One motion.
  function applyGate0to1Scrub(t: number) {
    const bgProgress = hv(t, 0, 0.67);
    const whiteout = hv(t, 0.83, 1);
    frost.material.uniforms.uWhiteout.value = whiteout;
    if (believedEl) gsap.set(believedEl, { opacity: bgProgress, visibility: 'visible' });
    if (whiteoutEl) {
      whiteoutEl.classList.add('show');
      gsap.set(whiteoutEl, { opacity: whiteout });
    }
    pageState.gate0to1 = t;
  }
  // Prepare the believed section BEFORE the scroll so the scrub can
  // crossfade it in: visible at opacity 0, sprite wrap hidden (the
  // dissolve at progress 0 still has faint low-mask specks, and Zero
  // only reveals the text at stage-1 enter, under the whiteout peak),
  // lens intensity 0. believedShown stays false until showBelieved.
  function prepareBelieved() {
    if (!believedEl) return;
    believedEl.classList.add('show');
    believedEl.setAttribute('aria-hidden', 'false');
    gsap.set(believedEl, { opacity: 0, visibility: 'visible' });
    stage1BgFg.show(); // bg entry ground crossfades in with section
    if (believedWrap) believedWrap.style.visibility = 'hidden';
    applyBelievedProgress(0);
    resetStage1Sprites(); // step 4: sprites 2-4 hidden, progress 0
  }
  // The scroll event is the single scrub driver: the auto-scroll tween
  // below only moves window.scrollY, and this listener turns the scroll
  // position into the scrub values — so the transition is scroll-driven
  // even if the scroll comes from elsewhere.
  window.addEventListener('scroll', () => {
    if (!gate0to1Active) return;
    const max = maxGateScroll();
    if (max <= 0) return;
    applyGate0to1Scrub(Math.min(1, window.scrollY / max));
  }, { passive: true });
  // Scroll hold (REA §8): while held, wheel/touchmove are swallowed.
  // The flag is only ever true during the auto-scroll and the 1s
  // sprite-entry hold, so normal scrolling is never blocked afterwards.
  window.addEventListener('wheel', (e) => {
    if (pageState.scrollHeld || gate0to1Active) e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    if (pageState.scrollHeld || gate0to1Active) e.preventDefault();
  }, { passive: false });
  function resetIceUniforms() {
    const u = frost.material.uniforms;
    u.uWhiteout.value = 0;
    u.uTrailWhite.value = 0;
    u.uMelt.value = 0;
    u.uCenterWhite.value = 0;
    pageState.frostActive = false;
  }
  // The sprite entrance (YOU_BELIEVED_ENTRANCE_REA.md, correction
  // 2026-12-07): NOT a wipe. Zero's shader (rb/ib in the bundle) is a
  // noise dissolve + focus pull: mask = suv.x*0.5 + vnoise*0.5, so the
  // reveal is patchy/organic with a left bias, soft alpha band, blur
  // only on not-yet-resolved pixels, and the "flare" is a saturation
  // boost on unresolved pixels — no hard edge, no leading bar. The
  // fragment logic below is ported verbatim; uProgress runs 0->1 over
  // 4s expo.out with no delay (perceived reveal ~1s, the rest is tail).
  // A dedicated WebGL canvas inside the sprite wrap renders it; the
  // <img> remains only as a fully-revealed fallback if WebGL fails.
  // Step 4: the dissolve shader is a factory — sprites 2-4 reuse the
  // exact rb/ib fragment, only texture/aspect/seed differ per sprite.
  function makeTextSprite(
    canvas: HTMLCanvasElement | null,
    imgEl: HTMLImageElement | null,
    wrap: HTMLElement | null,
    aspect: number,
    src: string,
    mintOnly = false,
  ) {
    const fallback = () => {
      if (canvas) canvas.style.display = 'none';
      if (imgEl) imgEl.style.display = 'block';
      return false;
    };
    if (!canvas) { fallback(); return null; }
    const gl = canvas.getContext('webgl', {
      alpha: true, premultipliedAlpha: true, antialias: true,
    }) as WebGLRenderingContext | null;
    if (!gl) { fallback(); return null; }
    const glc: WebGLRenderingContext = gl; // non-null alias for hoisted closures

    const vertSrc = [
      'attribute vec2 aPos;',
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = aPos * 0.5 + 0.5;',
      '  gl_Position = vec4(aPos, 0.0, 1.0);',
      '}',
    ].join('\n');
    // sstep instead of smoothstep: the alpha term has reversed edges
    // (smoothstep with edge0 > edge1 is undefined in GLSL ES); this is
    // the same clamp((x-a)/(b-a)) formula Zero's shader relies on.
    const fragSrc = [
      'precision highp float;',
      'varying vec2 vUv;',
      'uniform sampler2D uTex;',
      'uniform float uProgress;',
      'uniform float uAspect;',
      'uniform vec2 uNoiseSeed;',
      'uniform float uMaxBlur;',
      'uniform float uMintOnly;',
      'float sstep(float a, float b, float x) {',
      '  float t = clamp((x - a) / (b - a), 0.0, 1.0);',
      '  return t * t * (3.0 - 2.0 * t);',
      '}',
      'float hash(vec2 p) {',
      '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);',
      '}',
      'float vnoise(vec2 p) {',
      '  vec2 i = floor(p);',
      '  vec2 f = fract(p);',
      '  vec2 u = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),',
      '             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);',
      '}',
      '// Premultiplied tap so the blur does not drag black in from the',
      '// transparent surround (PNG corners are 0,0,0,0).',
      'vec4 tap(vec2 uv) {',
      '  vec4 c = texture2D(uTex, uv);',
      '  return vec4(c.rgb * c.a, c.a);',
      '}',
      'void main() {',
      '  vec2 suv = vUv;',
      '  if (uProgress >= 0.999) {',
      '    vec4 c = texture2D(uTex, suv);',
      '    vec3 rgb = c.rgb; // dark-green core + mint glow baked in PNG',
      '    gl_FragColor = vec4(rgb * c.a, c.a);',
      '    return;',
      '  }',
      '  float effectiveProgress = uProgress * 1.3;',
      '  float n = vnoise(vec2(suv.x * uAspect, suv.y) * 4.0 + uNoiseSeed);',
      '  float mask = suv.x * 0.5 + n * 0.5;',
      '  float flare = sstep(effectiveProgress - 0.85, effectiveProgress + 0.1, mask);',
      '  flare *= 1.0 - sstep(0.8, 1.0, uProgress);',
      '  float alpha = sstep(effectiveProgress + 0.3, effectiveProgress - 0.1, mask);',
      '  float blurFactor = sstep(effectiveProgress - 0.5, effectiveProgress + 0.3, mask);',
      '  float r = blurFactor * uMaxBlur * 0.003;',
      '  vec4 acc = tap(suv);',
      '  for (int i = 0; i < 6; i++) {',
      '    float ang = float(i) * 1.0471975512;',
      '    vec2 off = vec2(cos(ang) * r / uAspect, sin(ang) * r);',
      '    acc += tap(suv + off);',
      '  }',
      '  acc /= 7.0;',
      '  float texA = acc.a;',
      '  vec3 rgb = texA > 0.001 ? acc.rgb / texA : vec3(0.0);',
      '  if (uMintOnly > 0.5) {',
      '    // keep baked dark-green core + mint glow, no flare recolor',
      '  } else {',
      '    float luma = dot(rgb, vec3(0.299, 0.587, 0.114));',
      '    rgb = mix(vec3(luma), rgb, 1.0 + 3.0 * flare) * (1.0 + 0.25 * flare);',
      '  }',
      '  float a = texA * alpha;',
      '  if (a < 0.005) discard;',
      '  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * a, a);',
      '}',
    ].join('\n');

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) { fallback(); return null; }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fallback(); return null; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uProgress = gl.getUniformLocation(prog, 'uProgress');
    const uAspect = gl.getUniformLocation(prog, 'uAspect');
    const uNoiseSeed = gl.getUniformLocation(prog, 'uNoiseSeed');
    const uMaxBlur = gl.getUniformLocation(prog, 'uMaxBlur');
    const uMintOnly = gl.getUniformLocation(prog, 'uMintOnly');
    // Sprite aspect from the atlas rect; random noise seed per run.
    gl.uniform1f(uAspect, aspect);
    gl.uniform2f(uNoiseSeed, Math.random() * 100, Math.random() * 100);
    // LOW tier in Zero skips the blur only; reduced motion is instant
    // (progress 1, plain texture) so it never sees the blur either.
    gl.uniform1f(uMaxBlur, 6);
    gl.uniform1f(uMintOnly, mintOnly ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let texReady = false;
    let current = 0;
    const tex = gl.createTexture();
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      texReady = true;
      render(current);
    };
    img.onerror = () => { fallback(); };
    img.src = imgEl?.src ?? src;

    function resize() {
      if (!canvas || !wrap) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(wrap.clientWidth * dpr));
      const h = Math.max(1, Math.round(wrap.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      glc.viewport(0, 0, canvas.width, canvas.height);
    }
    function render(p: number) {
      current = p;
      resize();
      glc.clearColor(0, 0, 0, 0);
      glc.clear(glc.COLOR_BUFFER_BIT);
      if (!texReady) return;
      glc.uniform1f(uProgress, p);
      glc.drawArrays(glc.TRIANGLE_STRIP, 0, 4);
    }
    window.addEventListener('resize', () => render(current), { passive: true });
    return { render };
  }
  const believedSprite = makeTextSprite(
    believedCanvas, believedImg, believedWrap, 1105 / 498,
    '/underflow-page/atlases/you-believed.png',
  );

  function applyBelievedProgress(p: number) {
    pageState.believedProgress = p;
    if (believedSprite) {
      believedSprite.render(p);
    } else if (believedImg) {
      // No WebGL fallback: plain opacity follows the same progress
      // (entrance, and the t=.02 exit / re-enter in step 1).
      believedImg.style.opacity = String(Math.min(1, Math.max(0, p)));
    }
  }

  // ---- -100 BZ STEP 4: sprite texts 2-4 (STAGE_MINUS100_REA.md
  // section 2.7). Same vb engine as You Believed: scroll only flips
  // states at appearAt/disappearAt, appear is TIME-based 4s expo.out
  // (perceived ~1s, effectiveProgress x1.3), disappear 0.3s
  // smoothstep reverse dissolve. Reversible both directions,
  // interrupt-safe (tween restarts from current progress). Sprite 4
  // "a JOB" script-a fading first late is NOT a separate sprite:
  // REA notes it is the noise mask in reverse dissolve (high-mask
  // pixels vanish first) at disappearAt .95.
  // Layout (REA resize): o = clamp(min(vw,vh),1728,3686) desktop,
  // clamp(min,1000,1536) x .85 mobile; width = baseScale x o;
  // margins .1 x min desktop / .15 x min mobile; centre sprite
  // 25px above centre (12px mobile, same as believed wrap).
  // Anchors: college top-left, land-you bottom-right (bottom
  // offset 130px desktop = REA centre (+286,-49) at 980x569,
  // chrome clearance; 96px mobile), a-job centre.
  type Stage1TextSprite = {
    key: 'college' | 'landYou' | 'aJob';
    appearAt: number;
    disappearAt: number;
    baseScale: number;
    aspect: number;
    anchor: 'top-left' | 'bottom-right' | 'centre';
    wrap: HTMLElement | null;
    img: HTMLImageElement | null;
    sprite: { render: (p: number) => void } | null;
    progress: number;
    state: 'hidden' | 'entering' | 'in' | 'exiting' | 'out';
    tween: gsap.core.Tween | null;
  };
  const stage1TextSprites: Stage1TextSprite[] = [
    {
      key: 'college', appearAt: 0.22, disappearAt: 0.63,
      baseScale: 0.255, aspect: 837 / 512, anchor: 'top-left',
      wrap: collegeWrap,
      img: $('#zs-sprite-college-img') as HTMLImageElement | null,
      sprite: null, progress: 0, state: 'hidden', tween: null,
    },
    {
      key: 'landYou', appearAt: 0.33, disappearAt: 0.63,
      baseScale: 0.185, aspect: 386 / 279, anchor: 'bottom-right',
      wrap: landYouWrap,
      img: $('#zs-sprite-land-you-img') as HTMLImageElement | null,
      sprite: null, progress: 0, state: 'hidden', tween: null,
    },
    {
      key: 'aJob', appearAt: 0.64, disappearAt: 0.95,
      baseScale: 0.175, aspect: 837 / 471, anchor: 'centre',
      wrap: aJobWrap,
      img: $('#zs-sprite-a-job-img') as HTMLImageElement | null,
      sprite: null, progress: 0, state: 'hidden', tween: null,
    },
  ];
  for (const sp of stage1TextSprites) {
    const canvas = sp.wrap?.querySelector('canvas') as HTMLCanvasElement | null;
    sp.sprite = makeTextSprite(canvas, sp.img, sp.wrap, sp.aspect, sp.img?.src ?? '', true);
  }
  function applyStage1SpriteProgress(sp: Stage1TextSprite, p: number) {
    sp.progress = p;
    if (sp.key === 'college') pageState.collegeProgress = p;
    else if (sp.key === 'landYou') pageState.landYouProgress = p;
    else pageState.aJobProgress = p;
    if (sp.sprite) sp.sprite.render(p);
    else if (sp.img) sp.img.style.opacity = String(Math.min(1, Math.max(0, p)));
  }
  function layoutStage1Sprites() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw <= 768;
    const minDim = Math.min(vw, vh);
    const o = mobile
      ? Math.min(1536, Math.max(1000, minDim)) * 0.85
      : Math.min(3686, Math.max(1728, minDim));
    const margin = (mobile ? 0.15 : 0.1) * minDim;
    for (const sp of stage1TextSprites) {
      if (!sp.wrap) continue;
      const w = sp.baseScale * o;
      const h = w / sp.aspect;
      sp.wrap.style.width = `${w}px`;
      sp.wrap.style.height = `${h}px`;
      if (sp.anchor === 'top-left') {
        sp.wrap.style.left = `${margin}px`;
        sp.wrap.style.top = `${margin}px`;
      } else if (sp.anchor === 'bottom-right') {
        sp.wrap.style.left = `${vw - margin - w}px`;
        sp.wrap.style.top = `${vh - (mobile ? 96 : 130) - h}px`;
      } else {
        sp.wrap.style.left = `${(vw - w) / 2}px`;
        sp.wrap.style.top = `${(vh - h) / 2 - (mobile ? 12 : 25)}px`;
      }
      // Re-render at the new box size (canvas backing store follows).
      if (sp.progress > 0) applyStage1SpriteProgress(sp, sp.progress);
    }
  }
  window.addEventListener('resize', layoutStage1Sprites, { passive: true });
  layoutStage1Sprites();
  function tweenStage1Sprite(sp: Stage1TextSprite, to: number) {
    sp.tween?.kill();
    const from = sp.progress;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      applyStage1SpriteProgress(sp, to);
      sp.state = to >= 1 ? 'in' : 'out';
      if (sp.wrap) sp.wrap.style.visibility = to > 0 ? 'visible' : 'hidden';
      return;
    }
    if (sp.wrap) sp.wrap.style.visibility = 'visible';
    sp.state = to > from ? 'entering' : 'exiting';
    // Appear 4s expo.out (scaled from partial), disappear 0.3s
    // smoothstep — verbatim vb timing, same as sprite 1.
    // NOTE: no durationOverride here — that parameter belongs to
    // tweenGateSprite below. A first-match patch once put it in
    // this identical duration line; the undefined reference threw
    // at College entry (t=.22) inside stage1Tick and froze scroll.
    const duration = to > from ? Math.max(0.3, 4 * (1 - from)) : 0.3;
    const ease: string | ((n: number) => number) =
      to > from ? 'expo.out' : (n: number) => n * n * (3 - 2 * n);
    const obj = { p: from };
    sp.tween = gsap.to(obj, {
      p: to, duration, ease,
      onUpdate: () => applyStage1SpriteProgress(sp, obj.p),
      onComplete: () => {
        applyStage1SpriteProgress(sp, to);
        sp.state = to >= 1 ? 'in' : 'out';
        if (to <= 0 && sp.wrap) sp.wrap.style.visibility = 'hidden';
      },
    });
  }
  function updateStage1Sprites(t: number) {
    for (const sp of stage1TextSprites) {
      const inWindow = t >= sp.appearAt && t < sp.disappearAt;
      if (inWindow && (sp.state === 'hidden' || sp.state === 'out' || sp.state === 'exiting')) {
        tweenStage1Sprite(sp, 1);
      } else if (!inWindow && (sp.state === 'in' || sp.state === 'entering')) {
        tweenStage1Sprite(sp, 0);
      }
    }
  }
  // ---- gate1to2 "But," + stage2 headline sprites (bundle vb
  // configs: But Nv(257.75,558.45,247.06,165.84) baseScale .15
  // centre appearAt 1s disappearAt 2s of gate elapsed; headline
  // Nv(1092.93,558.45,945.23,371.64) baseScale .4 centre
  // appearAt 0 disappearAt .2 of stage2 t). Same dissolve engine
  // and vb timing (appear 4s expo.out, disappear .3s smoothstep)
  // as stage1 sprites; layout o formula identical.
  type GateSprite = {
    wrap: HTMLElement | null;
    img: HTMLImageElement | null;
    sprite: { render: (p: number) => void } | null;
    baseScale: number;
    aspect: number;
    progress: number;
    state: 'hidden' | 'entering' | 'in' | 'exiting' | 'out';
    tween: gsap.core.Tween | null;
    apply: (p: number) => void;
  };
  function makeGateSprite(
    wrapSel: string, imgSel: string, baseScale: number,
    aspect: number, apply: (p: number) => void,
  ): GateSprite {
    const wrap = $(wrapSel);
    const img = $(imgSel) as HTMLImageElement | null;
    const canvas = wrap?.querySelector('canvas') as HTMLCanvasElement | null;
    return {
      wrap, img, baseScale, aspect, apply,
      sprite: makeTextSprite(canvas, img, wrap, aspect, img?.src ?? ''),
      progress: 0, state: 'hidden', tween: null,
    };
  }
  const butSprite = makeGateSprite(
    '#zs-sprite-but', '#zs-sprite-but-img', 0.15, 371 / 249,
    (p) => { pageState.butProgress = p; });
  const bullshitSprite = makeGateSprite(
    '#zs-sprite-bullshit', '#zs-sprite-bullshit-img', 0.4, 1418 / 557,
    (p) => { pageState.bullshitProgress = p; });
  function applyGateSprite(sp: GateSprite, p: number) {
    sp.progress = p;
    sp.apply(p);
    if (sp.sprite) sp.sprite.render(p);
    else if (sp.img) sp.img.style.opacity = String(Math.min(1, Math.max(0, p)));
  }
  function layoutGateSprites() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw <= 768;
    const minDim = Math.min(vw, vh);
    const o = mobile
      ? Math.min(1536, Math.max(1000, minDim)) * 0.85
      : Math.min(3686, Math.max(1728, minDim));
    for (const sp of [butSprite, bullshitSprite]) {
      if (!sp.wrap) continue;
      const w = sp.baseScale * o;
      const h = w / sp.aspect;
      sp.wrap.style.width = `${w}px`;
      sp.wrap.style.height = `${h}px`;
      // VISUAL: "But," centre-left, headline dead centre.
      sp.wrap.style.left = `${(vw - w) / 2 - (sp === butSprite ? vw * 0.08 : 0)}px`;
      sp.wrap.style.top = `${(vh - h) / 2 - (mobile ? 12 : 25)}px`;
      if (sp.progress > 0) applyGateSprite(sp, sp.progress);
    }
  }
  window.addEventListener('resize', layoutGateSprites, { passive: true });
  layoutGateSprites();
  function tweenGateSprite(sp: GateSprite, to: number, durationOverride?: number) {
    sp.tween?.kill();
    const from = sp.progress;
    if (stage1Reduced()) {
      applyGateSprite(sp, to);
      sp.state = to >= 1 ? 'in' : 'out';
      if (sp.wrap) sp.wrap.style.visibility = to > 0 ? 'visible' : 'hidden';
      return;
    }
    if (sp.wrap) sp.wrap.style.visibility = 'visible';
    sp.state = to > from ? 'entering' : 'exiting';
    // Intro beats pass explicit durations (But in .55 / out .3,
    // headline in .85); default is the vb 4s/.3s dissolve.
    const duration = durationOverride ?? (to > from ? Math.max(0.3, 4 * (1 - from)) : 0.3);
    const ease: string | ((n: number) => number) =
      to > from ? 'expo.out' : (n: number) => n * n * (3 - 2 * n);
    const obj = { p: from };
    sp.tween = gsap.to(obj, {
      p: to, duration, ease,
      onUpdate: () => applyGateSprite(sp, obj.p),
      onComplete: () => {
        applyGateSprite(sp, to);
        sp.state = to >= 1 ? 'in' : 'out';
        if (to <= 0 && sp.wrap) sp.wrap.style.visibility = 'hidden';
      },
    });
  }
  function setGateSpriteWindow(sp: GateSprite, inWindow: boolean, duration?: number) {
    if (inWindow && (sp.state === 'hidden' || sp.state === 'out' || sp.state === 'exiting')) {
      tweenGateSprite(sp, 1, duration);
    } else if (!inWindow && (sp.state === 'in' || sp.state === 'entering')) {
      tweenGateSprite(sp, 0, duration);
    }
  }
  function resetGateSprite(sp: GateSprite) {
    sp.tween?.kill();
    sp.state = 'hidden';
    applyGateSprite(sp, 0);
    if (sp.wrap) sp.wrap.style.visibility = 'hidden';
  }

  function resetStage1Sprites() {
    for (const sp of stage1TextSprites) {
      sp.tween?.kill();
      sp.state = 'hidden';
      applyStage1SpriteProgress(sp, 0);
      if (sp.wrap) sp.wrap.style.visibility = 'hidden';
    }
    layoutStage1Sprites();
  }

  // ---- -100 BZ STEP 1: virtual scroll engine + 175vh shell
  // (STAGE_MINUS100_REA.md §1/§4). Zero has no Lenis and no native
  // page scroll: wheel delta clamped +-500, x35 into targetScrollPos;
  // touch delta x80; scrollPos lerps toward target, SCROLL_LERP .075
  // frame-rate corrected (smoothSpeed = -ln(1-.075)*60). Internal
  // unit here is centi-vh: segment length 175vh = 17500 units
  // (122.5vh = 12250 mobile, segment list x0.7; breakpoint <=768px,
  // same as the REA camera rule), so one 100-delta wheel notch moves
  // the target 3500 units = t +0.20 desktop, ~5 notches per stage —
  // matching the REA "4-5 physical wheel turns cover the stage".
  // t is clamped inside the segment both ways: scroll up at t=0 and
  // down at t=1 do nothing (TAP HOLD at t=.95, step 7).
  // ALIGN 2-4 (2026-12-07, fresh visual REA live in user Chrome):
  // Zero travel to TAP HOLD = 4.8 viewport heights, ~23-27 wheel
  // notches, slow/readable. Wheel x35 (code REA) -> x17 (revise)
  // -> x7: one notch (delta 100) = 700 units = t +0.04 desktop,
  // ~25 notches per stage. Visual travel wins over code x35.
  // Single tuning point. Lerp .075 unchanged.
  const SCROLL_WHEEL_SCALE = 7;
  const SCROLL_TOUCH_SCALE = 16; // proportional to wheel x7
  const STAGE1_VH = 175;
  const STAGE1_MOBILE_VH = 122.5;
  const stage1Length = () =>
    (window.innerWidth <= 768 ? STAGE1_MOBILE_VH : STAGE1_VH) * 100;
  let stage1Pos = 0; // lerped scrollPos, centi-vh units
  let stage1TargetPos = 0; // targetScrollPos, centi-vh units
  let stage1Raf = 0;
  let stage1LastTs = 0;
  const stage1Reduced = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // "You Believed" is sprite 1 of stage1: visible t in [0,.02),
  // dissolves OUT at t=.02 (0.3s smoothstep reverse dissolve,
  // uProgress -> 0) and back IN when scrolling back under .02
  // (4s expo.out appear, perceived ~1s). This is the one existing
  // element wired to t in step 1, proving engine + reversibility
  // with real flow; hands/bg/sprites/coins/chrome subscribe to t
  // in updateStage1() in steps 2-6.
  let believedState: 'hidden' | 'entering' | 'in' | 'exiting' | 'out' = 'hidden';
  let believedTween: gsap.core.Tween | null = null;
  const smoothstepEase = (n: number) => n * n * (3 - 2 * n);
  function tweenBelieved(to: number, duration: number, ease: string | ((n: number) => number)) {
    believedTween?.kill();
    const from = pageState.believedProgress;
    if (stage1Reduced() || duration <= 0) {
      applyBelievedProgress(to);
      believedState = to >= 1 ? 'in' : 'out';
      if (believedWrap) believedWrap.style.visibility = to > 0 ? 'visible' : 'hidden';
      return;
    }
    if (believedWrap) believedWrap.style.visibility = 'visible';
    believedState = to > from ? 'entering' : 'exiting';
    const obj = { p: from };
    believedTween = gsap.to(obj, {
      p: to, duration, ease,
      onUpdate: () => applyBelievedProgress(obj.p),
      onComplete: () => {
        applyBelievedProgress(to);
        believedState = to >= 1 ? 'in' : 'out';
        // Progress 0 still has faint low-mask specks in the shader;
        // hide the wrap once fully out (Zero reveals only in-range).
        if (to <= 0 && believedWrap) believedWrap.style.visibility = 'hidden';
      },
    });
  }
  function updateStage1(t: number) {
    pageState.stage1Progress = t;
    if (t >= 0.02 && (believedState === 'in' || believedState === 'entering')) {
      tweenBelieved(0, 0.3, smoothstepEase);
    } else if (t < 0.02 && (believedState === 'out' || believedState === 'exiting')) {
      // Re-appear: 4s expo.out from 0 (REA); from a partial exit,
      // scale the duration so it does not drag through the tail.
      tweenBelieved(1, Math.max(0.3, 4 * (1 - pageState.believedProgress)), 'expo.out');
    }
    // Step 2: hands/camera scrub from t (clip hv(t,.01,1) x .7).
    stage1Hands.setProgress(t);
    // Step 3: bg sky->white->garden + fg vignette/god rays from t.
    stage1BgFg.setProgress(t);
    // Step 4: sprite texts 2-4 flip state at their t thresholds.
    updateStage1Sprites(t);
    // Step 5 portal/coins/petals run inside stage1Hands.update
    // (same scene/camera).
    // Step 6: ruler indicator + mobile count from t.
    updateChrome(t);
    // Step 7: TAP HOLD appears t>=.95, hides t<.90.
    updateTapHold(t);
  }
  function stage1AddDelta(units: number) {
    if (pageState.segment === 'stage3') { stage3AddDelta(units); return; }
    if (pageState.segment === 'stage2') { stage2AddDelta(units); return; }
    if (!pageState.stage1Active || pageState.scrollHeld) return;
    // Step 7: no scroll input while holding; at the completed
    // boundary scroll down does nothing, scroll up resets the
    // hold (animated reverse) and then reverses the stage.
    if (pageState.tapHoldHolding) return;
    if (pageState.tapHoldComplete) {
      if (units >= 0) return;
      resetTapHold(false);
    }
    noteChromeScrollInput(); // step 6: SCROLL prompt idle reset
    const len = stage1Length();
    stage1TargetPos = Math.min(len, Math.max(0, stage1TargetPos + units));
    pageState.stage1Target = stage1TargetPos / len;
    if (stage1Reduced()) {
      stage1Pos = stage1TargetPos;
      updateStage1(stage1Pos / len);
    }
  }
  function stage1Tick(ts: number) {
    if (!pageState.stage1Active) { stage1Raf = 0; return; }
    const dt = Math.min(0.05, stage1LastTs ? (ts - stage1LastTs) / 1000 : 1 / 60);
    stage1LastTs = ts;
    const len = stage1Length();
    if (stage1Reduced()) {
      stage1Pos = stage1TargetPos;
    } else {
      // SCROLL_LERP .075 at 60fps, frame-rate corrected (REA §1).
      const smoothSpeed = -Math.log(1 - 0.075) * 60;
      const alpha = 1 - Math.exp(-smoothSpeed * dt);
      stage1Pos += (stage1TargetPos - stage1Pos) * alpha;
      if (Math.abs(stage1TargetPos - stage1Pos) < 0.5) stage1Pos = stage1TargetPos;
    }
    const t = Math.min(1, Math.max(0, stage1Pos / len));
    // Reschedule BEFORE update: one throw inside updateStage1 must
    // never kill the scroll loop (2026-12-08 coin-peak freeze).
    stage1Raf = requestAnimationFrame(stage1Tick);
    if (Math.abs(t - pageState.stage1Progress) > 1e-6) updateStage1(t);
  }
  function activateStage1Scroll() {
    if (pageState.stage1Active) return;
    pageState.segment = 'stage1';
    pageState.stage1Active = true;
    stage1Pos = 0;
    stage1TargetPos = 0;
    pageState.stage1Progress = 0;
    pageState.stage1Target = 0;
    stage1LastTs = 0;
    if (!stage1Raf) stage1Raf = requestAnimationFrame(stage1Tick);
  }
  // Wheel: delta normalized (line/page modes), clamped +-500, x35.
  // preventDefault while active: virtual scroll, no native page move,
  // no overscroll bounce. Inactive before believed enter / during
  // the 1s hold, where the existing hold handlers already swallow.
  window.addEventListener('wheel', (e) => {
    if (!pageState.stage1Active && !pageState.stage2Active && !pageState.stage3Active) return;
    e.preventDefault();
    let d = e.deltaY;
    if (e.deltaMode === 1) d *= 33; // lines -> px-ish
    else if (e.deltaMode === 2) d *= window.innerHeight; // pages
    d = Math.min(500, Math.max(-500, d));
    stage1AddDelta(d * SCROLL_WHEEL_SCALE);
  }, { passive: false });
  // Touch: drag delta x80 (REA Lg). Swipe up = scroll down (t up).
  let stage1TouchY: number | null = null;
  window.addEventListener('touchstart', (e) => {
    // Step 7: touches starting on the TAP HOLD pill hold, not scroll.
    if ((e.target as HTMLElement | null)?.closest?.('#zs-taphold-btn, #zs-taphold3-btn')) {
      stage1TouchY = null;
      return;
    }
    if ((pageState.stage1Active || pageState.stage2Active || pageState.stage3Active) && e.touches.length === 1) {
      stage1TouchY = e.touches[0].clientY;
    }
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if ((!pageState.stage1Active && !pageState.stage2Active && !pageState.stage3Active) || stage1TouchY === null || e.touches.length !== 1) return;
    e.preventDefault();
    const y = e.touches[0].clientY;
    stage1AddDelta((stage1TouchY - y) * SCROLL_TOUCH_SCALE);
    stage1TouchY = y;
  }, { passive: false });
  window.addEventListener('touchend', () => { stage1TouchY = null; }, { passive: true });
  window.addEventListener('touchcancel', () => { stage1TouchY = null; }, { passive: true });
  // Keyboard (REA silent; basic): arrows = one wheel notch (100),
  // space/page = 300, home/end = segment ends. Same x35 mapping.
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement | null)?.closest?.('#zs-taphold-btn, #zs-taphold3-btn')) return;
    if ((!pageState.stage1Active && !pageState.stage2Active && !pageState.stage3Active) || pageState.scrollHeld) return;
    const len = pageState.segment === 'stage3' ? stage3Length() : pageState.segment === 'stage2' ? stage2Length() : stage1Length();
    let units: number | null = null;
    if (e.key === 'ArrowDown') units = 100 * SCROLL_WHEEL_SCALE;
    else if (e.key === 'ArrowUp') units = -100 * SCROLL_WHEEL_SCALE;
    else if (e.key === 'PageDown' || e.key === ' ') units = 300 * SCROLL_WHEEL_SCALE;
    else if (e.key === 'PageUp') units = -300 * SCROLL_WHEEL_SCALE;
    else if (e.key === 'Home') units = -len;
    else if (e.key === 'End') units = len;
    if (units === null) return;
    e.preventDefault();
    stage1AddDelta(units);
  });
  // Resize: preserve t across the mobile/desktop length change.
  let stage1PrevLen = stage1Length();
  window.addEventListener('resize', () => {
    const len = stage1Length();
    if (len !== stage1PrevLen && stage1PrevLen > 0) {
      const k = len / stage1PrevLen;
      stage1Pos *= k;
      stage1TargetPos *= k;
    }
    stage1PrevLen = len;
  }, { passive: true });


  // ---- -100 BZ STEP 6: chrome (ruler / navbar /
  // SCROLL). Values from STAGE_MINUS100_REA.md section 2.8 +
  // REWARD_XP_REA.md sections 8/10/11. Motion grammar
  // (motionmaxxing): chrome arrives by moving (navbar slide with
  // back.out overshoot, bottom bar rise), the ruler is the one
  // fade (REA verbatim), nothing pops at full opacity. Chrome is
  // pinned; only the ruler indicator, mobile count and SCROLL
  // visibility react to t / idle. HUD z 30 > Hover Lens z 20, so
  // chrome is never color-dodged.
  const hudLeftEl = $('#zs-hud-left');
  const rulerEl = $('#zs-ruler');
  const rulerTrackEl = $('#zs-ruler-track');
  const rulerMobileEl = $('#zs-ruler-mobile');
  const mtlFill0 = $('#zs-mtl-fill-0');
  const mtlCountEl = $('#zs-mtl-count');
  const scrollPromptEl = $('#zs-scroll-prompt');
  // Desktop ruler geometry (REA lv): tick spacing 12px, minor
  // every ~10vh -> stage1 175vh = 17 minors between majors, so
  // major spacing = 18 x 12 = 216px. Later stages are not built
  // yet; their majors use the same 216px spacing on the track
  // (ruler-only approximation, -100 -> -75 travel is exact).
  const RULER_TICK_PX = 12;
  const RULER_MAJOR_PX = 216;
  const RULER_FIRST_MAJOR_PX = 17 * RULER_TICK_PX; // leading minors
  const RULER_LABELS = ['-100 BZ', '-75 BZ', '-50 BZ', '-25 BZ', '0 BZ'];
  type RulerTick = { el: HTMLElement; line: HTMLElement; x: number; minor: boolean };
  const rulerTicks: RulerTick[] = [];
  if (rulerTrackEl) {
    const totalTicks = 17 + 4 * 18 + 17 + 1;
    for (let i = 0; i < totalTicks; i++) {
      const x = i * RULER_TICK_PX;
      const majorIndex = (x - RULER_FIRST_MAJOR_PX) / RULER_MAJOR_PX;
      const isMajor = Number.isInteger(majorIndex) && majorIndex >= 0 && majorIndex < 5;
      const tick = document.createElement('div');
      tick.className = `zs-ruler-tick ${isMajor ? 'major' : 'minor'}${majorIndex === 0 ? ' is-active' : ''}`;
      tick.style.left = `${x - 6}px`;
      const line = document.createElement('i');
      line.className = 'zs-ruler-line';
      tick.appendChild(line);
      if (isMajor) {
        const label = document.createElement('span');
        label.className = 'zs-ruler-label';
        label.textContent = RULER_LABELS[majorIndex];
        tick.appendChild(label);
      }
      rulerTrackEl.appendChild(tick);
      rulerTicks.push({ el: tick, line, x, minor: !isMajor });
    }
  }
  const mtlFill1 = $('#zs-mtl-fill-1');
  const mtlFill2 = $('#zs-mtl-fill-2');
  function updateChrome(t: number, segOffset = 0) {
    // Desktop: track translates so the progress point stays under
    // the fixed centre indicator; minors swell to 2x within a
    // 36px radius (3x tick spacing, smoothstep falloff, REA lv).
    // segOffset: 0 = stage1 (-100), 1 = stage2 (-75); ruler travel
    // per segment is the same 216px major spacing (approximation
    // already noted above; -100 -> -75 -> -50 travel is exact).
    const progressPx = RULER_FIRST_MAJOR_PX + (segOffset + t) * RULER_MAJOR_PX;
    if (rulerTrackEl) {
      rulerTrackEl.style.transform = `translateX(${150 - progressPx}px)`;
      for (const tick of rulerTicks) {
        if (!tick.minor) continue;
        const dist = Math.abs(tick.x - progressPx);
        const s = Math.min(1, Math.max(0, 1 - dist / 36));
        const swell = 1 + s * s * (3 - 2 * s);
        tick.line.style.transform = `scaleY(${swell.toFixed(3)})`;
      }
    }
    // JOB/HOLD FIX: ruler active label flips -100 -> -75 at
    // t>=.92 (visual REA: already -75 during late JOB hold).
    for (const tick of rulerTicks) {
      if (tick.minor) continue;
      const majorIndex = (tick.x - RULER_FIRST_MAJOR_PX) / RULER_MAJOR_PX;
      tick.el.classList.toggle('is-active',
        majorIndex === segOffset + (t >= 0.92 ? 1 : 0));
    }
    // Mobile: numeric 100 -> 75 across -100, 75 -> 50 across -75;
    // bar segOffset fills, earlier bars full.
    const bz = Math.round(100 - 25 * (segOffset + t));
    pageState.rulerBz = bz;
    if (mtlCountEl && mtlCountEl.textContent !== `${bz} BZ`) {
      mtlCountEl.textContent = `${bz} BZ`;
    }
    if (mtlFill0) {
      mtlFill0.style.transform =
        `scaleX(${(segOffset >= 1 ? 1 : t).toFixed(4)})`;
    }
    if (mtlFill1) {
      mtlFill1.style.transform =
        `scaleX(${segOffset >= 2 ? 1 : segOffset >= 1 ? t : 0})`;
    }
    if (mtlFill2) {
      mtlFill2.style.transform =
        `scaleX(${segOffset >= 2 ? t : 0})`;
    }
    // Ruler nav active button follows segment.
    rulerEl?.querySelectorAll<HTMLButtonElement>('.zs-ruler-nav button')
      .forEach((btn, i) => btn.classList.toggle('is-active', i === segOffset));
    // SCROLL prompt leaves once You Believed has exited (t >= .02).
    if (t >= 0.02 && pageState.scrollPromptShown) hideScrollPrompt();
  }
  // SCROLL idle controller (REA KO): show after 3s with no scroll
  // input, only while still at the You Believed beat (t < .02);
  // any scroll input hides it and resets the timer.
  let scrollPromptTimer: ReturnType<typeof setTimeout> | null = null;
  function hideScrollPrompt() {
    if (!scrollPromptEl || !pageState.scrollPromptShown) return;
    pageState.scrollPromptShown = false;
    gsap.to(scrollPromptEl, {
      autoAlpha: 0, duration: 0.25, ease: 'power2.in',
    });
  }
  function scheduleScrollPrompt() {
    if (scrollPromptTimer) clearTimeout(scrollPromptTimer);
    scrollPromptTimer = setTimeout(() => {
      if (!pageState.chromeShown || pageState.stage1Progress >= 0.02) return;
      pageState.scrollPromptShown = true;
      if (scrollPromptEl) {
        gsap.to(scrollPromptEl, {
          autoAlpha: 1, duration: 0.6, delay: 0.3, ease: 'power2.out',
        });
      }
    }, 3000);
  }
  function noteChromeScrollInput() {
    hideScrollPrompt();
    scheduleScrollPrompt();
  }
  function showChrome(instant: boolean) {
    if (!chromeEl || pageState.chromeShown) return;
    pageState.chromeShown = true;
    chromeEl.classList.add('show');
    chromeEl.setAttribute('aria-hidden', 'false');
    updateChrome(pageState.stage1Progress);
    const reduced = instant || stage1Reduced();
    if (reduced) {
      gsap.set(hudLeftEl, { autoAlpha: 1, y: 0 });
      gsap.set([rulerEl, rulerMobileEl], { autoAlpha: 1 });
    } else {
      // Navbar slide y -28 -> 0, .6s back.out(1.5), stagger .1
      // (left group; XP pill is the right group, its own fade +
      // count stagger +0.55s in showBelieved). Bottom bar rises
      // y 40 -> 0, .35s power2.out (REA waitlist show). Ruler
      // fades .6s delay .5s power2.out (REA verbatim).
      gsap.fromTo(hudLeftEl, { y: -28, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.6, ease: 'back.out(1.5)', clearProps: 'transform' });
      gsap.fromTo([rulerEl, rulerMobileEl], { autoAlpha: 0 },
        { autoAlpha: 1, duration: 0.6, delay: 0.5, ease: 'power2.out' });
    }
    scheduleScrollPrompt();
  }
  // Ruler nav: only -100 exists in the clone so far; clicking it
  // scrolls back to the stage start. Later stages are step 7+
  // territory -- their buttons are present (Zero chrome) but
  // navigate nowhere yet.
  rulerEl?.querySelectorAll<HTMLButtonElement>('.zs-ruler-nav button')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.stage === 'stage1') {
          if (pageState.segment === 'stage2') { reverseGate1to2(0); return; }
          if (!pageState.stage1Active) return;
          stage1TargetPos = 0;
          pageState.stage1Target = 0;
          noteChromeScrollInput();
        } else if (btn.dataset.stage === 'stage2' && pageState.stage2Active) {
          stage2TargetPos = 0;
          pageState.stage2Target = 0;
        } else if (btn.dataset.stage === 'stage3' && pageState.stage3Active) {
          window.dispatchEvent(new CustomEvent('zs-stage3-home'));
        } else if (btn.dataset.stage === 'stage2' && pageState.stage3Active) {
          window.dispatchEvent(new CustomEvent('zs-stage3-reverse'));
        }
      });
    });
  // ---- -100 BZ STEP 7: TAP HOLD boundary
  // (STAGE_MINUS100_REA.md section 4). Pill appears t=.95 centre
  // ~170x48 + "and continue scrolling", hides t<.90 (REA hide
  // threshold, hysteresis so it does not flicker at .95). Hold
  // 3s: ripple wave over hands (green-material injection + DOM
  // rings from the pill), gate zoom (camera +.03 forward in
  // stage1Hands, bg layer scale, contrast + red-tint overlay),
  // hands clip scrub .7->1 easeInOutCubic of hold progress.
  // Release early: progress/clip/zoom/ripple reverse smoothly.
  // Complete: boundary end state HELD (clip 1, zoom full) --
  // gate1to2 auto-scroll, "But," sprite and -75 are the next
  // segment and are NOT built; scroll up resets and reverses.
  // Motion grammar (motionmaxxing): the hold IS the beat -- one
  // continuous cause (press) -> effect (clip+zoom+ripple), land
  // decelerates on release, no dead frame while holding.
  const tapHoldEl = $('#zs-taphold');
  const tapHoldBtn = $('#zs-taphold-btn') as HTMLButtonElement | null;
  const tapHoldFill = $('#zs-taphold-fill');
  const tapHoldLabel = tapHoldEl?.querySelector<HTMLElement>('.zs-taphold-label') ?? null;
  const tapHoldRings = tapHoldEl
    ? Array.from(tapHoldEl.querySelectorAll<HTMLElement>('.zs-taphold-ring'))
    : [];
  const gateZoomEl = $('#zs-gate-zoom');
  const holdBloomEl = $('#zs-hold-bloom');
  const holdRedEl = $('#zs-hold-red');
  const holdBlackoutEl = $('#zs-hold-blackout');
  // Scene layers graded by the hold; TAP HOLD ring/label are
  // excluded so they stay white/readable through the blackout.
  const holdSceneLayers = believedEl
    ? Array.from(believedEl.querySelectorAll<HTMLElement>(
        ':scope > *:not(.zs-taphold):not(.zs-gate-zoom):not(.zs-hold-bloom):not(.zs-hold-red):not(.zs-hold-blackout)'))
    : [];
  function clearHoldGrade() {
    holdSceneLayers.forEach((el) => { el.style.filter = ''; });
    if (gateZoomEl) gateZoomEl.style.opacity = '0';
    if (holdBloomEl) { holdBloomEl.style.opacity = '0'; holdBloomEl.style.filter = ''; }
    if (holdRedEl) holdRedEl.style.opacity = '0';
    if (holdBlackoutEl) holdBlackoutEl.style.opacity = '0';
  }
  let tapHoldTween: gsap.core.Tween | null = null;
  let tapHoldRingTween: gsap.core.Tween | null = null;
  const tapHoldObj = { p: 0 };
  const tapHoldRingObj = { r: 0 };
  // Zero cancel/resume (bundle _attachHoldMode): release stores
  // progress + time; re-press within 500ms resumes from
  // u*(1-elapsed/500), after that from 0.
  let tapHoldReleaseP = 0;
  let tapHoldReleaseAt = 0;
  function applyTapHoldProgress(p: number) {
    const v = Math.min(1, Math.max(0, p));
    tapHoldObj.p = v;
    pageState.tapHoldProgress = v;
    // VISUAL REA 2026-12-08: press-to-complete ~1.1s. Arc is
    // front-loaded ease-out, grade/hands/camera back-loaded
    // ease-in: first 40% almost nothing, last 30% violent.
    // Split curves (visual beats): hands/camera stay near-idle
    // through ~40% then converge violently in the last third;
    // grade is even more back-loaded (nothing, then red crush).
    // TRANSITION-75 FIX: hold ~2.9s code+visual. Hands clip
    // easeInOutCubic in stage1Hands gives calm->violent; grade
    // a=v linear (contrast1+.9a exposure1-a red.85a); white
    // bloom ramp back-loaded, peak masks the cut at complete.
    const handsG = v;
    // RED HOLD, user-tuned softer than Zero (2026-12-08):
    // hold 1.7s, moderate red wash only, NO blackout crush.
    // Hands converge/rotate readable first; green hand stays
    // green (red overlay capped, no sepia kill); only late
    // mild darkening in the last ~.55s before the cut.
    const sec = v * 1.7;
    // RED TIMING (user 2026-12-08: red too early): no red for
    // the first ~0.5s while the green hand converges/rotates
    // readable; smoothstep ramp 0.5s -> peak ~1.28s, same
    // moderate caps. Bloom stays white first, pink/red tint
    // only from ~0.85s, full ~1.3s.
    const redX = Math.min(1, Math.max(0, (sec - 0.5) / 0.78));
    const red = redX * redX * (3 - 2 * redX);
    const crushX = Math.min(1, Math.max(0, (sec - 1.15) / 0.55));
    const crush = crushX * crushX * (3 - 2 * crushX);
    const bloomRamp = Math.min(1, sec / 0.6);
    const pink = Math.min(1, Math.max(0, (sec - 0.85) / 0.45));
    const bloom = bloomRamp * (1 - crush * 0.85);
    stage1Hands.setHold(handsG);
    // "But," comes AFTER completion (gate), never during hold.
    setGateSpriteWindow(butSprite, false);
    // Progress ring is its own value (Zero setProgress during
    // hold, resetProgress .3s power2.out on cancel) so the ring
    // can reset faster than the 500ms ripple/hand fade.
    tapHoldRingObj.r = v; // arc linear over 1.7s hold
    if (tapHoldFill) tapHoldFill.style.strokeDashoffset = String(289.026 * (1 - tapHoldRingObj.r));
    // Label fades out as "But," enters (v*3 >= 1s) so the two
    // texts never stack; back in when progress reverses below it.
    // Label stays fully opaque whole hold (visual REA); CSS
    // breathing dims it only while idle.
    if (tapHoldLabel) tapHoldLabel.style.opacity = '';
    if (tapHoldEl) tapHoldEl.classList.toggle('holding', v > 0.001 && v < 1);
    // DOM ripple rings: two expanding mint rings from the pill,
    // phase-offset, pure function of hold progress (reversible).
    tapHoldRings.forEach((ring, i) => {
      const phase = Math.min(1, Math.max(0, v * 1.35 - i * 0.35));
      ring.style.transform = `scale(${1 + phase * 2.4})`;
      ring.style.opacity = String(v > 0 && v < 1 ? (1 - phase) * 0.85 : 0);
    });
    // Gate zoom grade (DOM form of REA post grade): layer scale
    // 1 -> 1.08 (bg zoom), section contrast 1 -> 1.45 (REA 1.9
    // post-pass value softened so the held end state stays
    // readable/reversible), red vignette opacity 0 -> .85.
    const reduced = stage1Reduced();
    if (believedEl) {
      believedEl.style.setProperty('--gate-zoom-scale', reduced ? '1' : String(1 / (1 - handsG * 0.14))); // BG JOB FIX: Zero bgPass uZoom=1-.08a (sample shrink = image scale 1/.92), bg canvas only in CSS
      // TAP HOLD FIX grade direction: Zero fgPass contrast
      // 1+.9a, exposure 1-a, redTint .85a -- frame DARKENS and
      // reddens gradually. Clone had contrast/saturate only (no
      // brightness down) = milky wash rising. DOM form closer:
      // brightness 1->.6, contrast 1->1.55, saturate 1->1.15.
      believedEl.style.filter = '';
      const sceneFilter = reduced || v <= 0 ? ''
        : `brightness(${1 + 0.07 * red * (1 - crush) - 0.28 * crush}) contrast(${1 + 0.25 * red}) saturate(${1 + 0.28 * red}) sepia(${0.08 * red * (1 - crush)}) hue-rotate(${-4 * red}deg)`;
      holdSceneLayers.forEach((el) => { el.style.filter = sceneFilter; });
    }
    // RED INTENSITY (user: too bright): caps lowered ~40%.
    if (gateZoomEl) gateZoomEl.style.opacity = reduced ? '0' : String(red * 0.35);
    if (holdRedEl) holdRedEl.style.opacity = reduced ? '0' : String(red * 0.28);
    if (holdBlackoutEl) {
      holdBlackoutEl.style.opacity = reduced ? '0' : String(crush * 0.35);
      holdBlackoutEl.style.transform = `scale(${1.25 - crush * 0.25})`;
    }
    if (holdBloomEl) {
      holdBloomEl.style.opacity = reduced ? '0' : String(bloom * 0.6);
      holdBloomEl.style.filter = reduced || pink <= 0 ? ''
        : `sepia(${pink * 0.45}) saturate(${1 + pink * 1.6}) hue-rotate(${-28 * pink}deg)`;
    }
    if (tapHoldBtn) tapHoldBtn.setAttribute('aria-pressed', String(pageState.tapHoldHolding || v >= 1));
  }
  function tweenTapHold(to: number, duration: number, ease: string, done?: () => void) {
    tapHoldTween?.kill();
    tapHoldTween = gsap.to(tapHoldObj, {
      p: to, duration, ease,
      onUpdate: () => applyTapHoldProgress(tapHoldObj.p),
      onComplete: () => { applyTapHoldProgress(to); done?.(); },
    });
  }
  function startTapHold() {
    if (!pageState.tapHoldShown || pageState.tapHoldComplete || pageState.tapHoldHolding) return;
    pageState.tapHoldHolding = true;
    tapHoldRingTween?.kill();
    // Resume decay (Zero): re-press within 500ms of release
    // resumes from releaseP*(1-elapsed/500); the cancel tween
    // may still be running -- its current p IS that decayed
    // value (500ms linear to 0), so just keep it. After the
    // window p is already 0.
    // VISUAL: torus swaps to thin arc ring via .holding class;
    // button/label stay opaque until completion.
    tapHoldObj.p = 0; applyTapHoldProgress(0);
    // Reduced motion: press completes in .3s, no zoom/ripple
    // scale (applyTapHoldProgress gates those); clip still lands.
    const duration = stage1Reduced() ? 0.3 : 1.7; // user-tuned shorter than Zero ~2.9s
    tweenTapHold(1, Math.max(0.05, duration), 'none', () => {
      pageState.tapHoldHolding = false;
      pageState.tapHoldComplete = true;
      tapHoldBtn?.classList.add('complete');
      // Ripple phase done (clip 1): shatter phase / gate1to2.
      startGate1to2();
    });
  }
  function endTapHold() {
    if (!pageState.tapHoldHolding || pageState.tapHoldComplete) return;
    pageState.tapHoldHolding = false;
    tapHoldReleaseP = tapHoldObj.p;
    tapHoldReleaseAt = performance.now();
    if (tapHoldBtn) gsap.set(tapHoldBtn, { opacity: 1 });
    // Cancel exact Zero (_fadeOutGateRipple): ripple intensity,
    // gateZoomT and handProgress (.7 target) fade LINEARLY over
    // 500ms; progress ring resets separately .3s power2.out
    // (resetProgress). Clone reversed in .25-.6s power2 = snap.
    tweenTapHold(0, 0.14, 'power2.out'); // VISUAL snap-back <150ms, pale, no residual
  }
  function resetTapHold(instant: boolean) {
    tapHoldTween?.kill();
    tapHoldRingTween?.kill();
    pageState.tapHoldHolding = false;
    pageState.tapHoldComplete = false;
    tapHoldBtn?.classList.remove('complete');
    tapHoldBtn?.setAttribute('aria-pressed', 'false');
    if (instant || tapHoldObj.p <= 0) {
      tapHoldRingObj.r = 0;
      applyTapHoldProgress(0);
      if (tapHoldBtn) gsap.set(tapHoldBtn, { opacity: 1 });
      if (tapHoldLabel) tapHoldLabel.style.opacity = '1';
    } else tweenTapHold(0, 0.14, 'power2.out');
  }
  // Ghost-overlay cleanup (Zero hideNextStageButton + show
  // resets wrapper/btn opacity + progress 0): kill every hold
  // tween, hide wrapper, restore btn/label, clear pressed.
  function hideTapHoldGhost() {
    tapHoldTween?.kill();
    tapHoldRingTween?.kill();
    if (tapHoldEl) gsap.killTweensOf(tapHoldEl);
    if (tapHoldBtn) gsap.killTweensOf(tapHoldBtn);
    pageState.tapHoldShown = false;
    pageState.tapHoldHolding = false;
    pageState.tapHoldComplete = false;
    tapHoldObj.p = 0;
    tapHoldRingObj.r = 0;
    pageState.tapHoldProgress = 0;
    stage1Hands.setHold(0);
    setGateSpriteWindow(butSprite, false);
    if (tapHoldFill) tapHoldFill.style.strokeDashoffset = '289.026';
    tapHoldBtn?.classList.remove('complete');
    tapHoldBtn?.setAttribute('aria-pressed', 'false');
    if (tapHoldBtn) { gsap.set(tapHoldBtn, { opacity: 1 }); tapHoldBtn.tabIndex = -1; }
    if (tapHoldLabel) tapHoldLabel.style.opacity = '1';
    if (tapHoldEl) {
      tapHoldEl.setAttribute('aria-hidden', 'true');
      gsap.set(tapHoldEl, { autoAlpha: 0, xPercent: -50, yPercent: -50 });
    }
    clearHoldGrade();
  }
  function updateTapHold(t: number) {
    if (t >= 0.95 && !pageState.tapHoldShown) {
      pageState.tapHoldShown = true;
      hideScrollPrompt(); // REA: SCROLL suppressed while TAP HOLD shown
      if (tapHoldEl) {
        tapHoldEl.setAttribute('aria-hidden', 'false');
        gsap.killTweensOf(tapHoldEl);
        gsap.fromTo(tapHoldEl,
          { autoAlpha: 0, xPercent: -50, yPercent: -50 },
          { autoAlpha: 1, xPercent: -50, yPercent: -50,
            duration: stage1Reduced() ? 0 : 0.4, ease: 'power2.out' });
        // Label fades in on its own beat (Zero wrapper opacity 1
        // instantly, btn .4s; label readable against sun glow).
        if (tapHoldLabel) {
          tapHoldLabel.style.opacity = '0';
          gsap.to(tapHoldLabel, {
            opacity: 1, duration: stage1Reduced() ? 0 : 0.45,
            delay: stage1Reduced() ? 0 : 0.12, ease: 'power2.out',

          });
        }
      }
      if (tapHoldBtn) tapHoldBtn.tabIndex = 0;
    } else if (t < 0.90 && pageState.tapHoldShown) {
      pageState.tapHoldShown = false;
      resetTapHold(false);
      if (tapHoldEl) {
        tapHoldEl.setAttribute('aria-hidden', 'true');
        gsap.killTweensOf(tapHoldEl);
        gsap.to(tapHoldEl, {
          autoAlpha: 0, xPercent: -50, yPercent: -50,
          duration: stage1Reduced() ? 0 : 0.3, ease: 'power2.in',
        });
      }
      if (tapHoldBtn) tapHoldBtn.tabIndex = -1;
    }
  }
  if (tapHoldBtn) {
    gsap.set(tapHoldEl, { xPercent: -50, yPercent: -50 });
    tapHoldBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { tapHoldBtn.setPointerCapture(e.pointerId); } catch { /* noop */ }
      startTapHold();
    });
    tapHoldBtn.addEventListener('pointerup', endTapHold);
    tapHoldBtn.addEventListener('pointercancel', endTapHold);
    tapHoldBtn.addEventListener('lostpointercapture', endTapHold);
    tapHoldBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    tapHoldBtn.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) startTapHold();
    });
    tapHoldBtn.addEventListener('keyup', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      endTapHold();
    });
  }


  // ---- gate1to2 + stage2 (-75 BZ) segment machinery.
  // Bundle sx/Wb: gate1to2 scrollVh 50 autoScroll 3s (the 3s
  // ripple phase is the clone TAP HOLD, clip .7->1; this gate
  // field is the 3s shatter phase o), stage2 scrollVh 250
  // (mobile x.7 = 175, bundle _recomputeBounds width<768),
  // advanceAtEnd threshold .99 (stage3 NOT built: t=1 end state
  // held, scroll down does nothing, scroll up reverses).
  // Motion grammar (motionmaxxing): the shatter is the seam —
  // stage1 frame breaks, stage2 hand is already moving behind
  // it (scrub 0 -> 4.733s/duration during the gate), headline
  // lands after; no cut, every layer caused by the hold.
  const stage2El = $('#zs-stage2');
  const stage2Video = $('#zs-stage2-video') as HTMLVideoElement | null;
  const stage2Bg2 = $('#zs-stage2-bg2') as HTMLImageElement | null;
  const stage2GradeEl = $('#zs-stage2-grade');
  if (stage2Video && !stage2Video.src) {
    // Bundle Tv: coarse pointer gets the mobile encode.
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    stage2Video.src = `${BASE}/videos/stage2_background_video-${coarse ? 'mobile' : 'desktop'}.mp4`;
  }
  // Filled by the stage2 hands IIFE below (load/scrub/shards);
  // hooks keep segment logic independent of GLB readiness.
  const stage2Hooks = {
    setGate: (o: number, elapsed: number) => stage2Hands.setGate(o, elapsed),
    setProgress: (t: number) => stage2Hands.setProgress(t),
    show: () => stage2Hands.show(),
    hide: () => stage2Hands.hide(),
  };
  let gateTween: gsap.core.Tween | null = null;
  const gateObj = { o: 0 };
  let gateHandElapsed = 0;
  let gateForward = true;
  function applyGate1to2(o: number) {
    const v = Math.min(1, Math.max(0, o));
    gateObj.o = v;
    pageState.gate1to2 = v;
    // Bundle shatter phase: s = max(0,(o-.15)/.85), shatter scrub
    // min(s*1.2,1), blend min(s*5,1), fg grade c = max(0,1-o*15)
    // exposure 1-c / contrast 1+.9c / red .85c, bg zoom 1-.08c.
    // DOM form: section crossfade = blend, grade softened like
    // the TAP HOLD DOM grade (full post values erase the frame),
    // video scale = 1/(1-.08c) (sample shrink = image grow).
    const s = Math.max(0, (v - 0.15) / 0.85);
    // VISUAL: no visible cell shatter; But holds ~1s over red
    // curtain, then crossfade/zoom to headline (gate 2s total).
    // SEQUENCE FIX (user 2026-12-08): "But," was appearing during
    // the gate, before -75 existed. Now the gate only crossfades
    // into the established -75 red-curtain scene; But is a stage2
    // intro beat after enterStage2, never during hold/gate.
    // TRANSITION-75 FIX: no section crossfade. White bloom peak
    // masks hard cut in first 3% of gate; -75 live behind black
    // shatter overlay for the full 3s. But gate elapsed 1-2s
    // (o 1/3-2/3), headline at stage2 t0 after gate.
    const blend = hv(v, 0, 0.03);
    setGateSpriteWindow(butSprite, v >= 1 / 3 && v < 2 / 3, v >= 1 / 3 && v < 2 / 3 ? 0.55 : 0.3);
    const c = Math.max(0, 1 - v * 15); // Zero grade decay ~0.2s
    pageState.stage2ShatterProgress = Math.min(s * 1.2, 1);
    if (believedEl) believedEl.style.opacity = String(1 - blend);
    if (stage2El) {
      stage2El.style.opacity = String(blend);
      stage2El.style.filter = stage1Reduced() || c <= 0.001
        ? '' : `contrast(${1 + 0.9 * c}) brightness(${1 - 0.55 * c}) saturate(${1 + 0.25 * c})`;
    }
    if (stage2GradeEl) stage2GradeEl.style.opacity = String(c * 0.85);
    const gateFade = 1 - hv(v, 0, 0.06);
    if (holdBloomEl) holdBloomEl.style.opacity = String(gateFade * 0.6);
    if (holdRedEl) holdRedEl.style.opacity = String(gateFade * 0.28);
    if (holdBlackoutEl) holdBlackoutEl.style.opacity = String(gateFade * 0.35);
    if (gateFade <= 0.001) clearHoldGrade();
    if (stage2Video) {
      stage2Video.style.transform =
        stage1Reduced() ? '' : `scale(${1 / (1 - 0.08 * c)})`; // bgZoom 1-.08c
    }
    stage2Hooks.setGate(v, gateHandElapsed);
  }
  function showStage2Section() {
    if (!stage2El) return;
    stage2El.classList.add('show');
    stage2El.setAttribute('aria-hidden', 'false');
    stage2Hooks.show();
    if (stage2Video && !stage1Reduced()) {
      void stage2Video.play().catch(() => undefined);
    }
  }
  function hideStage2Section() {
    if (!stage2El) return;
    stage2El.classList.remove('show');
    stage2El.setAttribute('aria-hidden', 'true');
    stage2El.style.opacity = '0';
    stage2El.style.filter = '';
    stage2Hooks.hide();
    stage2Video?.pause();
  }
  let stage2IntroTl: gsap.core.Timeline | null = null;
  let stage2IntroActive = false;
  function startStage2Intro() {
    stage2IntroTl?.kill();
    resetGateSprite(butSprite);
    resetGateSprite(bullshitSprite);
    if (stage1Reduced()) {
      pageState.stage2Intro = 3;
      stage2IntroActive = false;
      pageState.scrollHeld = false;
      updateStage2(0);
      return;
    }
    // -75 is established (red curtain, raised hand, ruler -75,
    // XP counting) BEFORE any text: But dissolves in, holds,
    // dissolves out, headline replaces it. Scroll held for the
    // intro so the beat cannot be scrolled past mid-sentence.
    stage2IntroActive = true;
    pageState.scrollHeld = true;
    pageState.stage2Intro = 0;
    stage2IntroTl = gsap.timeline({
      onComplete: () => {
        stage2IntroActive = false;
        pageState.stage2Intro = 3;
        pageState.scrollHeld = false;
        updateStage2(pageState.stage2Progress);
      },
    });
    stage2IntroTl
      .call(() => { pageState.stage2Intro = 1; setGateSpriteWindow(butSprite, true, 0.55); }, undefined, 0.12)
      .call(() => { setGateSpriteWindow(butSprite, false, 0.3); }, undefined, 1.25)
      .call(() => { pageState.stage2Intro = 2; setGateSpriteWindow(bullshitSprite, true, 0.85); }, undefined, 1.35)
      .to({}, { duration: 0.01 }, 2.2);
  }
  function enterStage2() {
    pageState.segment = 'stage2';
    pageState.stage1Active = false;
    pageState.stage2Active = true;
    pageState.stage2Progress = 0;
    pageState.stage2Target = 0;
    stage2Pos = 0;
    stage2TargetPos = 0;
    stage2LastTs = 0;
    // Stage1 section out (its canvases stop via hide hooks in
    // stage1 IIFEs' shown flags — section visibility is the DOM
    // gate; render loops check shown).
    if (believedEl) {
      believedEl.style.opacity = '0';
      believedEl.style.visibility = 'hidden';
      believedEl.style.filter = '';
      clearHoldGrade();
      believedEl.style.removeProperty('--gate-zoom-scale');
    }
    hideTapHoldGhost();
    stage1Hands.hide();
    stage1BgFg.hide();
    showStage2Section();
    if (stage2El) stage2El.style.opacity = '1';
    // Bundle Wb.enter: page theme white (section bg), XP +100
    // (total 200), ruler -75 active, Hover Lens stays on.
    resetGateSprite(butSprite);
    resetGateSprite(bullshitSprite);
    animateXpTo(200); // XP +100 stage2 enter (total 200)
    pageState.stage2Intro = 3;
    stage2IntroActive = false;
    pageState.scrollHeld = false;
    updateStage2(0); // headline t0 window, scroll live
    if (!stage2Raf) stage2Raf = requestAnimationFrame(stage2Tick);
  }
  function startGate1to2() {
    if (pageState.segment === 'gate1to2' || pageState.segment === 'stage2') return;
    pageState.segment = 'gate1to2';
    pageState.scrollHeld = true;
    gateForward = true;
    gateHandElapsed = 0;
    // Button/label out for the shatter (Zero hideNextStageButton
    // on advance); ghost cleanup restores state for re-hold.
    if (tapHoldEl) gsap.to(tapHoldEl, { autoAlpha: 0, duration: 0.3, ease: 'power2.in' });
    showStage2Section();
    if (stage2El) stage2El.style.opacity = '0';
    if (stage1Reduced()) {
      // Reduced motion: instant gate, no lerp/crossfade.
      applyGate1to2(1);
      pageState.scrollHeld = false;
      enterStage2();
      return;
    }
    gateTween?.kill();
    const started = performance.now();
    gateTween = gsap.to(gateObj, {
      o: 1, duration: 3, ease: 'none', // Zero gate Jb=3 linear
      onUpdate: () => {
        gateHandElapsed = (performance.now() - started) / 1000;
        applyGate1to2(gateObj.o);
      },
      onComplete: () => {
        gateHandElapsed = 3;
        applyGate1to2(1);
        pageState.scrollHeld = false;
        enterStage2();
      },
    });
  }
  // Reverse: stage2 t=0 scroll up -> gate runs backwards
  // (shatter scrub + crossfade reverse, hand scrub back to 0),
  // landing on stage1 t=1 with TAP HOLD reset for re-hold.
  function reverseGate1to2(thenTarget?: number) {
    if (pageState.segment !== 'stage2') return;
    pageState.segment = 'gate1to2';
    gateForward = false;
    pageState.stage2Active = false;
    pageState.scrollHeld = true;
    stage2IntroTl?.kill();
    stage2IntroActive = false;
    pageState.stage2Intro = 0;
    resetGateSprite(butSprite);
    resetGateSprite(bullshitSprite);
    hideTapHoldGhost();
    // Reverse bg fix: stage1 hands/bg were hidden at stage2
    // enter, so the reverse crossfade showed flat mint/cyan.
    // Show them for the whole reverse gate.
    stage1Hands.show();
    stage1BgFg.show();
    if (believedEl) {
      believedEl.style.visibility = 'visible';
      believedEl.style.opacity = '0';
    }
    const finish = () => {
      hideStage2Section();
      pageState.gate1to2 = 0;
      gateObj.o = 0;
      gateHandElapsed = 0;
      pageState.segment = 'stage1';
      pageState.stage1Active = true;
      pageState.scrollHeld = false;
      if (believedEl) {
        believedEl.style.opacity = '1';
        believedEl.style.visibility = 'visible';
        believedEl.style.filter = '';
      }
      clearHoldGrade();
      // TAP HOLD fresh for re-hold; updateStage1(1) re-shows it.
      hideTapHoldGhost();
      stage1Hands.show();
      stage1BgFg.show();
      updateStage1(pageState.stage1Progress);
      if (thenTarget !== undefined) {
        stage1TargetPos = thenTarget;
        pageState.stage1Target = thenTarget / stage1Length();
      }
      if (!stage1Raf) stage1Raf = requestAnimationFrame(stage1Tick);
    };
    if (stage1Reduced()) {
      applyGate1to2(0);
      finish();
      return;
    }
    gateTween?.kill();
    const started = performance.now();
    const fromElapsed = gateHandElapsed;
    gateTween = gsap.to(gateObj, {
      o: 0, duration: 1.5, ease: 'power2.inOut',
      onUpdate: () => {
        const k = gateObj.o;
        gateHandElapsed = fromElapsed * k;
        void started;
        applyGate1to2(k);
      },
      onComplete: () => { applyGate1to2(0); finish(); },
    });
  }
  // ---- stage2 virtual scroll (250vh / 175vh mobile), same
  // engine grammar as stage1: wheel x7, touch x16, lerp .075.
  const STAGE2_VH = 250;
  const STAGE2_MOBILE_VH = 175; // 250 x .7 bundle mobile factor
  const stage2Length = () =>
    (window.innerWidth <= 768 ? STAGE2_MOBILE_VH : STAGE2_VH) * 100;
  let stage2Pos = 0;
  let stage2TargetPos = 0;
  let stage2Raf = 0;
  let stage2LastTs = 0;
  function updateStage2(t: number) {
    pageState.stage2Progress = t;
    stage2Hooks.setProgress(t);
    // Headline window t in [0,.2) (bundle disappearAt .2).
    if (!stage2IntroActive) setGateSpriteWindow(bullshitSprite, t < 0.2, t < 0.2 ? 0.85 : 0.3);
    // Bg end crossfade hv(t,.93,1) to stage2Background2.
    if (stage2Bg2) {
      stage2Bg2.style.opacity = String(hv(t, 0.93, 1));
    }
    updateChrome(t, 1);
    // advanceAtEnd .99: straight into stage3, no gate2to3.
    if (t >= 0.99 && pageState.segment === 'stage2') enterStage3();
  }
  function stage2AddDelta(units: number) {
    if (!pageState.stage2Active || pageState.scrollHeld) return;
    const len = stage2Length();
    // Scroll up at the segment start reverses the gate.
    if (units < 0 && stage2TargetPos <= 0 && stage2Pos <= 1) {
      reverseGate1to2();
      return;
    }
    const next = Math.min(len, Math.max(0, stage2TargetPos + units));
    // End state: advanceAtEnd .99 with no stage3 built — t=1
    // held, further scroll down does nothing (clamp above).
    stage2TargetPos = next;
    pageState.stage2Target = stage2TargetPos / len;
    if (stage1Reduced()) {
      stage2Pos = stage2TargetPos;
      updateStage2(stage2Pos / len);
    }
  }
  function stage2Tick(ts: number) {
    if (!pageState.stage2Active) { stage2Raf = 0; return; }
    const dt = Math.min(0.05, stage2LastTs ? (ts - stage2LastTs) / 1000 : 1 / 60);
    stage2LastTs = ts;
    const len = stage2Length();
    if (stage1Reduced()) {
      stage2Pos = stage2TargetPos;
    } else {
      const smoothSpeed = -Math.log(1 - 0.075) * 60;
      const alpha = 1 - Math.exp(-smoothSpeed * dt);
      stage2Pos += (stage2TargetPos - stage2Pos) * alpha;
      if (Math.abs(stage2TargetPos - stage2Pos) < 0.5) stage2Pos = stage2TargetPos;
    }
    const t = Math.min(1, Math.max(0, stage2Pos / len));
    // Reschedule BEFORE update, same throw-safety as stage1Tick.
    stage2Raf = requestAnimationFrame(stage2Tick);
    if (Math.abs(t - pageState.stage2Progress) > 1e-6) updateStage2(t);
  }
  let stage2PrevLen = stage2Length();
  window.addEventListener('resize', () => {
    const len = stage2Length();
    if (len !== stage2PrevLen && stage2PrevLen > 0) {
      const k = len / stage2PrevLen;
      stage2Pos *= k;
      stage2TargetPos *= k;
    }
    stage2PrevLen = len;
  }, { passive: true });

  // ---- stage3 (-50 BZ) sprites: 9 vb sprites, windows/anchors
  // verbatim STAGE_MINUS50_REA.md section 6. PNGs decoded from
  // texts.ktx2 Basis RGBA32, bottom-origin rect + flip, alpha
  // unpremultiplied, corners alpha 0.
  type Stage3Sprite = GateSprite & {
    key: string; appearAt: number; disappearAt: number;
    anchor: 'bottom-left' | 'centre' | 'top-left' | 'bottom-right';
  };
  const STAGE3_SPRITE_DEFS: [string, number, number, number, number, Stage3Sprite['anchor']][] = [
    // key, appear, disappear, baseScale, aspect, anchor
    ['university-sells', 0.05, 0.30, 0.25, 548 / 280, 'bottom-left'],
    ['paper', 0.30, 0.40, 0.40, 892 / 533, 'centre'],
    ['but-companies', 0.40, 0.60, 0.25, 507 / 280, 'top-left'],
    ['want-someone', 0.50, 0.60, 0.25, 724 / 253, 'bottom-right'],
    ['who-can-do', 0.60, 0.70, 0.25, 709 / 418, 'centre'],
    ['job', 0.70, 0.80, 0.38, 783 / 489, 'centre'],
    ['see-disconnect', 0.80, 0.87, 0.38, 1001 / 332, 'centre'],
    ['and-thats-why', 0.87, 0.99, 0.25, 497 / 349, 'top-left'],
    ['we-had-to-exist', 0.93, 0.99, 0.25, 502 / 349, 'bottom-right'],
  ];
  // No per-sprite WebGL canvas here: 9 more contexts exceed the
  // browser limit and kill the oldest (stage1) context. DOM img
  // dissolve approximation: opacity + focus-pull blur + flare
  // saturate, same vb timing via tweenGateSprite.
  const stage3Sprites: Stage3Sprite[] = STAGE3_SPRITE_DEFS.map(
    ([key, appearAt, disappearAt, baseScale, aspect, anchor], i) => {
      const wrap = $(`#zs-sprite3-${key}`);
      const img = $(`#zs-sprite3-${key}-img`) as HTMLImageElement | null;
      return {
        wrap, img, baseScale, aspect, sprite: null,
        progress: 0, state: 'hidden' as const, tween: null,
        apply: (p: number) => {
          pageState.stage3SpriteProgress[i] = p;
          // vb shader effectiveProgress = p*1.3 (perceived ~1s of
          // the 4s outExpo); DOM opacity must map the same or the
          // text reads absent while scrolling.
          const eff = Math.min(1, Math.max(0, p * 1.3));
          if (wrap) wrap.style.visibility = p > 0.001 ? 'visible' : 'hidden';
          if (img) {
            img.style.opacity = String(eff);
            img.style.filter = eff >= 0.999 ? 'saturate(1.08)'
              : `blur(${((1 - eff) * 3).toFixed(2)}px) saturate(${1.08 + (1 - eff) * 0.7})`;
          }
        },
        key, appearAt, disappearAt, anchor,
      };
    });
  function layoutStage3Sprites() {
    const vw = window.innerWidth; const vh = window.innerHeight;
    const mobile = vw <= 768; const minDim = Math.min(vw, vh);
    const o = mobile
      ? Math.min(1536, Math.max(1000, minDim)) * 0.85
      : Math.min(3686, Math.max(1728, minDim));
    const margin = (mobile ? 0.075 : 0.1) * minDim; // vb c: mobile s*.5, desktop s=.1a
    for (const sp of stage3Sprites) {
      if (!sp.wrap) continue;
      const w = sp.baseScale * o; const h = w / sp.aspect;
      sp.wrap.style.width = `${w}px`; sp.wrap.style.height = `${h}px`;
      if (sp.anchor === 'top-left') {
        sp.wrap.style.left = `${margin}px`; sp.wrap.style.top = `${margin}px`;
      } else if (sp.anchor === 'bottom-left') {
        sp.wrap.style.left = `${margin}px`;
        sp.wrap.style.top = `${vh - margin - h - 0.025 * minDim}px`;
      } else if (sp.anchor === 'bottom-right') {
        sp.wrap.style.left = `${vw - margin - w}px`;
        sp.wrap.style.top = `${vh - margin - h - 0.025 * minDim}px`;
      } else {
        sp.wrap.style.left = `${(vw - w) / 2}px`;
        sp.wrap.style.top = `${(vh - h) / 2 - 0.025 * minDim}px`;
      }
      if (sp.progress > 0) applyGateSprite(sp, sp.progress);
    }
  }
  window.addEventListener('resize', layoutStage3Sprites, { passive: true });
  layoutStage3Sprites();
  function updateStage3Sprites(t: number) {
    for (const sp of stage3Sprites) {
      setGateSpriteWindow(sp, t >= sp.appearAt && t < sp.disappearAt);
    }
  }
  function resetStage3Sprites() {
    for (const sp of stage3Sprites) resetGateSprite(sp);
  }

  // ---- stage3 segment machinery: 325vh (227.5 mobile), advance
  // from stage2 at .99 (no gate2to3), XP 300, ruler -50.
  const stage3El = $('#zs-stage3');
  const stage3BgEl = $('#zs-stage3-bg');
  const stage3BgBEl = $('#zs-stage3-bg-b');
  const stage3WhiteoutEl = $('#zs-stage3-whiteout');
  const STAGE3_VH = 325;
  const STAGE3_MOBILE_VH = 227.5;
  const stage3Length = () =>
    (window.innerWidth <= 768 ? STAGE3_MOBILE_VH : STAGE3_VH) * 100;
  let stage3Pos = 0;
  let stage3TargetPos = 0;
  let stage3Raf = 0;
  let stage3LastTs = 0;
  let stage3HoldComplete = false;
  let stage3GateDone = false;
  function showStage3Section() {
    if (!stage3El) return;
    stage3El.classList.add('show');
    stage3El.setAttribute('aria-hidden', 'false');
    stage3Scene.show();
  }
  function hideStage3Section() {
    if (!stage3El) return;
    stage3El.classList.remove('show');
    stage3El.setAttribute('aria-hidden', 'true');
    stage3El.style.opacity = '0';
    stage3Scene.hide();
    resetStage3Sprites();
    hideStage3Hold();
  }
  function enterStage3() {
    if (pageState.segment === 'stage3' || pageState.segment === 'gate3to4') return;
    pageState.segment = 'stage3';
    pageState.stage2Active = false;
    pageState.stage3Active = true;
    pageState.stage3Progress = 0;
    pageState.stage3Target = 0;
    stage3Pos = 0; stage3TargetPos = 0; stage3LastTs = 0;
    stage3HoldComplete = false; stage3GateDone = false;
    pageState.gate3to4 = 0;
    stage3Scene.setGate(0);
    stage3Scene.setHoldZoom(0);
    if (stage3WhiteoutEl) stage3WhiteoutEl.style.opacity = '0';
    // Deferred stage2 teardown (Zero deferPreviousTeardown).
    hideStage2Section();
    resetGateSprite(butSprite);
    resetGateSprite(bullshitSprite);
    showStage3Section();
    if (stage3El) stage3El.style.opacity = '1';
    // Preload the SaaS body during -50 so the tunnel whiteout
    // hands off with no loading gap.
    if (!document.querySelector('link[data-uf-preload-saas]')) {
      const l = document.createElement('link');
      l.rel = 'prefetch'; l.href = '/landingpage-saas';
      l.dataset.ufPreloadSaas = '1';
      document.head.appendChild(l);
    }
    animateXpTo(300); // XP +100 stage3 enter (total 300)
    updateStage3(0);
    if (!stage3Raf) stage3Raf = requestAnimationFrame(stage3Tick);
  }
  function reverseToStage2() {
    if (pageState.segment !== 'stage3') return;
    pageState.segment = 'stage2';
    pageState.stage3Active = false;
    pageState.stage2Active = true;
    hideStage3Section();
    showStage2Section();
    if (stage2El) stage2El.style.opacity = '1';
    // Land just before advance threshold so scroll down re-enters.
    const len = stage2Length();
    stage2Pos = len * 0.97; stage2TargetPos = len * 0.97;
    pageState.stage2Target = 0.97;
    updateStage2(0.97);
    if (!stage2Raf) stage2Raf = requestAnimationFrame(stage2Tick);
  }
  window.addEventListener('zs-stage3-home', () => {
    stage3TargetPos = 0; pageState.stage3Target = 0;
  });
  window.addEventListener('zs-stage3-reverse', () => reverseToStage2());
  function updateStage3(t: number) {
    pageState.stage3Progress = t;
    stage3Scene.setProgress(t);
    updateStage3Sprites(t);
    // bg A->B crossfade (Zero bgPass uProgress hv .175-.35;
    // clone starts .15 so motion reads during money beat).
    // REA bundle 2026-12-09 exact B generation: row o=e/255-1,
    // bright TOP-centre [134,163,144] -> mid [68,102,82] at
    // l=.5 -> edge [34,52,42], dark bottom/corners. Previous
    // clone had it INVERTED (bright bottom-centre, pool mostly
    // offscreen at 118%) = user "bg ga sama kaya zero / mana".
    // Animated per user: bright pool shrinks + rises upward
    // through money->Paper: ellipse 130x95% at 50%/-10% ->
    // 82x58% at 50%/-24% by t=.45, then bg opacity out .55-.7.
    {
      const raw = hv(t, 0.15, 0.35);
      const mix = raw * raw * (3 - 2 * raw);
      // Green->black animation (user 2026-12-09): Zero bg
      // opacity out .55-.7 over black theme; clone binary
      // section switch read as a jump. Stretch fade to .92
      // and darken sage stops + section ground smoothly
      // t .55-.95 so green -> dark green -> black scrubbed.
      const darkRaw = hv(t, 0.55, 0.95);
      const dark = darkRaw * darkRaw * (3 - 2 * darkRaw);
      const bgFade = 1 - hv(t, 0.55, 0.92);
      if (stage3BgEl) {
        stage3BgEl.style.opacity = String((1 - mix) * bgFade);
        const aScale = 1.08 - 0.08 * mix;
        stage3BgEl.style.transform = `scale(${aScale}) translateY(${-2.5 * mix}%)`;
      }
      if (stage3BgBEl) {
        stage3BgBEl.style.opacity = String(mix * bgFade);
        const rise = hv(t, 0.15, 0.45);
        const e = rise * rise * (3 - 2 * rise);
        // Pool keeps shrinking + rising through dark phase.
        const shrink = hv(t, 0.45, 0.95);
        const es = shrink * shrink * (3 - 2 * shrink);
        const lerp3 = (a: number[], b: number[]) =>
          a.map((v, i) => Math.round(v + (b[i] - v) * dark)).join(',');
        stage3BgBEl.style.background =
          `radial-gradient(ellipse ${130 - 48 * e - 36 * es}% ${95 - 37 * e - 28 * es}% at 50% ${-10 - 14 * e - 14 * es}%, rgb(${lerp3([134,163,144],[16,26,20])}) 0%, rgb(${lerp3([68,102,82],[7,13,10])}) 50%, rgb(${lerp3([34,52,42],[0,0,0])}) 100%)`;
        stage3BgBEl.style.transform = `scale(${1.04 - 0.04 * e})`;
      }
      if (stage3El) {
        const g = [34, 52, 42].map((v) => Math.round(v * (1 - dark)));
        stage3El.style.background = `rgb(${g.join(',')})`;
      }
      pageState.stage3BgMix = mix;
      pageState.stage3BgDark = dark;
    }
    updateChrome(t, 2);
    updateStage3Hold(t);
  }
  function stage3AddDelta(units: number) {
    if (!pageState.stage3Active || pageState.scrollHeld) return;
    if (stage3HoldHolding) return;
    if (stage3HoldComplete || stage3GateDone) {
      if (units >= 0) return;
      // Scroll up from gate end state reverses cleanly.
      stage3GateDone = false;
      stage3HoldComplete = false;
      pageState.gate3to4 = 0;
      stage3Scene.setGate(0);
      stage3Scene.setHoldZoom(0);
      if (stage3WhiteoutEl) stage3WhiteoutEl.style.opacity = '0';
      resetStage3Hold();
    }
    noteChromeScrollInput();
    const len = stage3Length();
    if (units < 0 && stage3TargetPos <= 0 && stage3Pos <= 1) {
      reverseToStage2();
      return;
    }
    stage3TargetPos = Math.min(len, Math.max(0, stage3TargetPos + units));
    pageState.stage3Target = stage3TargetPos / len;
    if (stage1Reduced()) {
      stage3Pos = stage3TargetPos;
      updateStage3(stage3Pos / len);
    }
  }
  function stage3Tick(ts: number) {
    if (!pageState.stage3Active) { stage3Raf = 0; return; }
    const dt = Math.min(0.05, stage3LastTs ? (ts - stage3LastTs) / 1000 : 1 / 60);
    stage3LastTs = ts;
    const len = stage3Length();
    if (stage1Reduced()) {
      stage3Pos = stage3TargetPos;
    } else {
      const smoothSpeed = -Math.log(1 - 0.075) * 60;
      const alpha = 1 - Math.exp(-smoothSpeed * dt);
      stage3Pos += (stage3TargetPos - stage3Pos) * alpha;
      if (Math.abs(stage3TargetPos - stage3Pos) < 0.5) stage3Pos = stage3TargetPos;
    }
    const t = Math.min(1, Math.max(0, stage3Pos / len));
    stage3Raf = requestAnimationFrame(stage3Tick);
    if (Math.abs(t - pageState.stage3Progress) > 1e-6) updateStage3(t);
  }
  let stage3PrevLen = stage3Length();
  window.addEventListener('resize', () => {
    const len = stage3Length();
    if (len !== stage3PrevLen && stage3PrevLen > 0) {
      const k = len / stage3PrevLen;
      stage3Pos *= k; stage3TargetPos *= k;
    }
    stage3PrevLen = len;
  }, { passive: true });

  // ---- stage3 TAP HOLD: show .95 hide .90, hold 1.5s zoom
  // only (ripple false, no red), cancel zoom->0 .3s.
  const tapHold3El = $('#zs-taphold3');
  const tapHold3Btn = $('#zs-taphold3-btn') as HTMLButtonElement | null;
  const tapHold3Fill = $('#zs-taphold3-fill');
  let stage3HoldHolding = false;
  let stage3HoldTween: gsap.core.Tween | null = null;
  const stage3HoldObj = { p: 0 };
  function applyStage3Hold(p: number) {
    const v = Math.min(1, Math.max(0, p));
    stage3HoldObj.p = v;
    pageState.stage3HoldProgress = v;
    const zoom = v * v * (3 - 2 * v); // smoothstep(p)
    stage3Scene.setHoldZoom(zoom);
    if (tapHold3Fill) tapHold3Fill.style.strokeDashoffset = String(289.026 * (1 - v));
    if (tapHold3El) tapHold3El.classList.toggle('holding', v > 0.001 && v < 1);
    if (tapHold3Btn) tapHold3Btn.setAttribute('aria-pressed', String(stage3HoldHolding || v >= 1));
  }
  function resetStage3Hold() {
    stage3HoldTween?.kill();
    stage3HoldHolding = false;
    applyStage3Hold(0);
    if (tapHold3Btn) tapHold3Btn.classList.remove('complete');
  }
  function hideStage3Hold() {
    resetStage3Hold();
    pageState.stage3HoldShown = false;
    if (tapHold3El) {
      tapHold3El.setAttribute('aria-hidden', 'true');
      gsap.set(tapHold3El, { autoAlpha: 0, xPercent: -50, yPercent: -50 });
    }
    if (tapHold3Btn) tapHold3Btn.tabIndex = -1;
  }
  function updateStage3Hold(t: number) {
    if (stage3GateDone) return;
    if (t >= 0.95 && !pageState.stage3HoldShown) {
      pageState.stage3HoldShown = true;
      hideScrollPrompt();
      if (tapHold3El) {
        tapHold3El.setAttribute('aria-hidden', 'false');
        gsap.killTweensOf(tapHold3El);
        gsap.fromTo(tapHold3El,
          { autoAlpha: 0, xPercent: -50, yPercent: -50 },
          { autoAlpha: 1, xPercent: -50, yPercent: -50,
            duration: stage1Reduced() ? 0 : 0.4, ease: 'power2.out' });
      }
      if (tapHold3Btn) tapHold3Btn.tabIndex = 0;
    } else if (t < 0.90 && pageState.stage3HoldShown) {
      pageState.stage3HoldShown = false;
      resetStage3Hold();
      if (tapHold3El) {
        tapHold3El.setAttribute('aria-hidden', 'true');
        gsap.killTweensOf(tapHold3El);
        gsap.to(tapHold3El, {
          autoAlpha: 0, xPercent: -50, yPercent: -50,
          duration: stage1Reduced() ? 0 : 0.3, ease: 'power2.in',
        });
      }
      if (tapHold3Btn) tapHold3Btn.tabIndex = -1;
    }
  }
  function startStage3Hold() {
    if (!pageState.stage3HoldShown || stage3HoldComplete || stage3HoldHolding) return;
    stage3HoldHolding = true;
    stage3HoldTween?.kill();
    stage3HoldObj.p = 0; applyStage3Hold(0);
    const duration = stage1Reduced() ? 0.3 : 1.5;
    stage3HoldTween = gsap.to(stage3HoldObj, {
      p: 1, duration, ease: 'none',
      onUpdate: () => applyStage3Hold(stage3HoldObj.p),
      onComplete: () => {
        applyStage3Hold(1);
        stage3HoldHolding = false;
        stage3HoldComplete = true;
        tapHold3Btn?.classList.add('complete');
        startGate3to4();
      },
    });
  }
  function endStage3Hold() {
    if (!stage3HoldHolding || stage3HoldComplete) return;
    stage3HoldHolding = false;
    stage3HoldTween?.kill();
    stage3HoldTween = gsap.to(stage3HoldObj, {
      p: 0, duration: 0.3, ease: 'power2.out',
      onUpdate: () => applyStage3Hold(stage3HoldObj.p),
      onComplete: () => applyStage3Hold(0),
    });
  }
  if (tapHold3Btn) {
    gsap.set(tapHold3El, { xPercent: -50, yPercent: -50 });
    tapHold3Btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { tapHold3Btn.setPointerCapture(e.pointerId); } catch { /* noop */ }
      startStage3Hold();
    });
    tapHold3Btn.addEventListener('pointerup', endStage3Hold);
    tapHold3Btn.addEventListener('pointercancel', endStage3Hold);
    tapHold3Btn.addEventListener('lostpointercapture', endStage3Hold);
    tapHold3Btn.addEventListener('contextmenu', (e) => e.preventDefault());
    tapHold3Btn.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) startStage3Hold();
    });
    tapHold3Btn.addEventListener('keyup', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      endStage3Hold();
    });
  }
  // gate3to4: 50vh auto 3s, camera +10z, tunnel spin, plane
  // glow white x10, whiteout hv(t,.85,1). Stop before stage4:
  // end state held whiteout, scroll up reverses clean.
  // Tunnel exit: whiteout full -> /landingpage-saas, which
  // fades in from the same white (sessionStorage flag).
  function exitToSaas() {
    try { sessionStorage.setItem('uf-from-tunnel', '1'); } catch { /* noop */ }
    window.location.href = '/landingpage-saas';
  }
  function startGate3to4() {
    if (pageState.segment === 'gate3to4') return;
    pageState.segment = 'gate3to4';
    pageState.scrollHeld = true;
    resetStage3Sprites();
    if (tapHold3El) gsap.to(tapHold3El, { autoAlpha: 0, duration: 0.3, ease: 'power2.in' });
    const apply = (g: number) => {
      pageState.gate3to4 = g;
      stage3Scene.setGate(g);
      if (stage3WhiteoutEl) stage3WhiteoutEl.style.opacity = String(hv(g, 0.85, 1));
    };
    if (stage1Reduced()) {
      apply(1);
      exitToSaas();
      return;
    }
    const obj = { g: 0 };
    gsap.to(obj, {
      g: 1, duration: 3, ease: 'none',
      onUpdate: () => apply(obj.g),
      onComplete: () => {
        apply(1);
        // Hold full white a beat, then hand off under it.
        gsap.delayedCall(0.35, exitToSaas);
      },
    });
  }

  function showBelieved(instant: boolean) {
    if (!believedEl) return;
    believedEl.classList.add('show');
    believedEl.setAttribute('aria-hidden', 'false');
    pageState.believedShown = true;
    pageState.loaderPhase = 'believed';
    // -100 step 2: hands scene live from stage-1 enter (clip frame 0
    // pose under the whiteout; materializes as scroll scrubs).
    stage1Hands.show();
    stage1BgFg.show();
    // Step 6: chrome in at stage-1 enter (navbar slide, ruler
    // fade delay .5s, bottom bar rise) -- never during loader/gate.
    showChrome(instant);
    // XP lands HERE, on stage-1 enter (REA §9.1) — ~4.5s after the circle,
    // never on the circle itself and never on the (removed) text section.
    // The pill fades in and counts 0 -> 100 over 2s, power2.out (gold
    // ripple removed 2026-12-07 on user order) — see animateXpTo().
    if (instant) {
      animateXpTo(100);
      showHoverLens(true);
    } else {
      // Hover Lens intensity fades in 0.6s power2.out at stage-1
      // enter (Zero sA()); XP staggers +0.55s into the whiteout
      // ease-back so nothing pops simultaneously (continuity fix).
      showHoverLens(false);
      gsap.delayedCall(0.55, () => animateXpTo(100));
    }
    // Scroll HOLD (REA §8): released when the sprite is fully visible OR
    // after 1s — the 1s cap wins in practice (the dissolve needs 4s).
    pageState.scrollHeld = true;
    gsap.delayedCall(1, () => {
      pageState.scrollHeld = false;
      // The spacer's job is done; removing it collapses the document
      // back to no-scroll, so scroll back to the top with it.
      spacerEl?.classList.remove('show');
      window.scrollTo(0, 0);
      // -100 step 1: hold released -> virtual scroll engine live.
      // From here wheel/touch/keyboard drive stage1 t (clamped).
      activateStage1Scroll();
    });
    if (believedWrap) believedWrap.style.visibility = 'visible';
    if (instant) {
      if (believedFg) gsap.set(believedFg, { opacity: 1 });
      gsap.set(believedEl, { autoAlpha: 1 });
      believedState = 'in';
      applyBelievedProgress(1);
      return;
    }
    // Section already crossfaded to opacity 1 by the scrub (t=.67);
    // this only guarantees the end state, it is not a fade-in pop.
    gsap.to(believedEl, { opacity: 1, duration: 0.4, ease: 'power2.out' });
    // Noise dissolve, 4s expo.out, NO delay (Zero trigger is stage-1
    // enter itself); perceived reveal ~1s under the whiteout ease-back.
    // Via tweenBelieved so the t=.02 scroll exit can interrupt it.
    applyBelievedProgress(0);
    tweenBelieved(1, 4, 'expo.out');
  }
  // gate0to1 teardown (REA §5): stop the crack-spread, deactivate the
  // frosting pass entirely (the ice is gone for the rest of the
  // experience), reset every ice uniform to 0, remove the stage-0
  // listeners, drop the DOM white (the whiteout lived in the frost
  // composite, which is now off), then the fg intro: the vignette fades
  // in 1s after a 1s delay, power2.inOut. NOTE: Zero disposes the loader
  // hand here too — this clone's LoaderHand has no dispose(), and the
  // hand is already exited and invisible, so nothing is disposed.
  function teardownGate0to1() {
    frost.stopSpread();
    frost.active = false;
    resetIceUniforms();
    stage0ListenersOff = true;
    pageState.gate0to1 = 1;
    pageState.gate0to1Done = true;
    // Gradient->scene bg swap happens HERE, under the white peak —
    // it used to swap instantly on circle completion, popping behind
    // the frost melt hole.
    useGradientBg = false;
    // Whiteout eases back 1 -> 0 over 1.4s (was: gsap.set opacity 0,
    // a one-frame white flash cut). The mint section + sprite wipe
    // reveal through it.
    if (whiteoutEl) {
      gsap.to(whiteoutEl, {
        opacity: 0, duration: 1.4, ease: 'power2.inOut',
        onComplete: () => whiteoutEl.classList.remove('show'),
      });
    }
    if (believedFg) gsap.fromTo(believedFg, { opacity: 0 }, { opacity: 1, duration: 1, delay: 0.6, ease: 'power2.inOut' });
    showBelieved(false);
  }
  function startGate0to1() {
    if (gate0to1Started) return;
    gate0to1Started = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frost.stopSpread();
      frost.active = false;
      resetIceUniforms();
      stage0ListenersOff = true;
      pageState.gate0to1 = 1;
      pageState.gate0to1Done = true;
      document.body.classList.remove('zs-locked');
      useGradientBg = false;
      if (whiteoutEl) gsap.set(whiteoutEl, { opacity: 0 });
      showBelieved(true);
      return;
    }
    // enter(): crack-spread runs for the 3.5s scroll (REA §5).
    document.body.classList.remove('zs-locked');
    prepareBelieved();
    applyGate0to1Scrub(0);
    frost.startSpread(3.5);
    spacerEl?.classList.add('show');
    gate0to1Active = true;
    const max = maxGateScroll();
    const prog = { p: 0 };
    gsap.to(prog, {
      p: 1, duration: 3.5, ease: 'none',
      onUpdate: () => {
        // smoothstep easing, verbatim from Zero's scroll manager (REA §4):
        // s = n^2(3-2n). The tween itself is linear; the easing lives here.
        const s = prog.p * prog.p * (3 - 2 * prog.p);
        window.scrollTo(0, s * max);
        applyGate0to1Scrub(s);
      },
      onComplete: () => {
        gate0to1Active = false;
        teardownGate0to1();
      },
    });
  }

  // ---- XP + audio (pageState assets, local only). AUDIO stays disabled
  // (AUDIO_ENABLED=false); nothing plays.
  const xpSfx = new Audio(`${BASE}/audio/fx_xp-topup.mp3`);
  let ambAudio: HTMLAudioElement | null = null;
  let audioOn = false;
  function awardXp(value: number, sfx = true) {
    if (value <= pageState.xp) return;
    pageState.xp = value;
    if (sfx) playAudio(xpSfx);
  }
  // XP ANIMATION: count-up 0 -> 100 over 2s, power2.out, ending exactly
  // at 100 (REA §9.1 — the REA value; the earlier 1s build was wrong).
  // Zero's browser REA saw the pill counting 96 -> 100 in successive
  // frames because power2.out decelerates hard at the end, so the count
  // spends most of the 2s in the 90s — it is a 0 -> 100 count over 2s,
  // not a 96 -> 100 count. pageState.xp tracks the displayed value during
  // the count and lands at 100. Awarded on the believed enter (stage-1
  // enter, REA §9.1), NOT on circle completion. The pill fades in (0.4s,
  // power2.out) as the count starts; reduced motion shows 100 immediately.
  // Gold ripple REMOVED 2026-12-07 on user order ("bagian Ripple-nya
  // hapus aja"): no rings, no border glow, no background flash — pill
  // fade-in + count-up only.
  let xpAnimated = false;
  let xpTween: gsap.core.Tween | null = null;
  // Generalized for stage2 enter (bundle Cv: +100 per stage, total
  // 200, count 100 -> 200 over 2s). First call fades the pill in
  // and counts 0 -> 100 exactly as before; later calls count from
  // the displayed value. Scrolling back never un-awards (Zero bv
  // set), so callers only ever raise the target.
  function animateXpTo(value: number) {
    if (!xpPillEl || value <= pageState.xp && xpAnimated) return;
    const first = !xpAnimated;
    xpAnimated = true;
    pageState.xpShown = true;
    xpPillEl.classList.add('show');
    xpPillEl.setAttribute('aria-hidden', 'false');
    playAudio(xpSfx);
    const render = (n: number) => {
      const v = Math.round(n);
      if (xpPillValue) xpPillValue.textContent = String(v);
      pageState.xp = v;
    };
    xpTween?.kill();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(xpPillEl, { autoAlpha: 1 });
      render(value);
      return;
    }
    const counter = { v: first ? 0 : pageState.xp };
    if (first) {
      gsap.set(xpPillEl, { autoAlpha: 0 });
      gsap.to(xpPillEl, { autoAlpha: 1, duration: 0.4, ease: 'power2.out' });
    }
    xpTween = gsap.to(counter, {
      v: value, duration: 2, ease: 'power2.out',
      onUpdate: () => render(counter.v),
      onComplete: () => render(value),
    });
  }
  // Step 6: audio button is visual only in the clone -- AUDIO is
  // disabled on user order, so it stays "Sound off" and clicking
  // toggles nothing (no ambience, no state flip).
  const audioBtn = $('#zs-audio');
  audioBtn?.addEventListener('click', () => {
    audioBtn.setAttribute('aria-pressed', 'false');
  });


  // ---- Draw-a-zero gate (canvas 2D ribbon + angle accumulation).
  const gateEl = $('#zs-gate');
  const drawCanvas = $('#zs-draw') as HTMLCanvasElement | null;
  const gateTextEl = gateEl?.querySelector('.zs-gate-text') as HTMLElement | null;
  const gateSubEl = gateEl?.querySelector('.zs-gate-sub') as HTMLElement | null;
  // CENTRING OWNERSHIP (user fix 2026-12-06): GSAP owns the gate text
  // centring entirely (xPercent/yPercent). The CSS used to centre these
  // with translate(-50%,-50%) / translateX(-50%), but GSAP's parser tries
  // to infer a CSS -50% via a rounding heuristic (offsetWidth/2 === -tx);
  // on fractional widths the rounding misses and it keeps the parsed px
  // offset AND adds xPercent, shifting the title left by half its width
  // (measured -66px in the user's screenshot; the hint's width rounded
  // cleanly, so only the title moved). With no CSS transform to parse,
  // xPercent applies exactly once. Set here at init so the transform is
  // established before showGate() ever runs.
  if (gateTextEl) gsap.set(gateTextEl, { xPercent: -50, yPercent: -50 });
  if (gateSubEl) gsap.set(gateSubEl, { xPercent: -50 });
  // Ring drawing lives at this scope (not inside the `if (drawCanvas)`
  // block below) because showGate() — defined here — calls drawGuide()
  // during the entrance; a block-scoped drawGuide would be invisible to
  // it and throw "drawGuide is not defined" at gate time.
  const dctx = drawCanvas?.getContext('2d') ?? null;
  // CENTRED: the guide ring sits at the exact viewport centre (was
  // innerHeight/2 - 40, which read off-centre in the user's screenshots).
  const center = () => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const radius = () => Math.min(window.innerWidth, window.innerHeight) * 0.28;
  // Ring alpha/radius follow the gate-intro progress: fades in from
  // invisible and scales from 0.94x while gateIntro goes 0 -> 1.
  const drawGuide = () => {
    if (!dctx || !drawCanvas) return;
    dctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    const c = center();
    dctx.beginPath();
    dctx.arc(c.x, c.y, radius() * (0.94 + 0.06 * gateIntro), 0, Math.PI * 2);
    dctx.strokeStyle = `rgba(255,255,255,${(0.35 * gateIntro).toFixed(3)})`;
    dctx.setLineDash([6, 10]);
    dctx.lineWidth = 2;
    dctx.stroke();
    dctx.setLineDash([]);
  };
  // GATE ENTRANCE (user request 2026-12-06): the ring and text must not pop
  // in instantly. Order follows Zero (REA §4.4): the ring shows, then
  // "DRAW A ZERO" pins, then gesture detection arms. Ring: fades + scales
  // from slightly smaller (radius factor .94 -> 1, alpha 0 -> .35) over
  // 0.6s. Text: fades up 16px over 0.5s at 0.15s. Hint: fades up 12px over
  // 0.45s at 0.35s. Total ~0.9s, power2.out throughout. showGate() is the
  // single entry point, so the intro runs every time the gate becomes
  // ready (including a fresh load); it resets first, so a re-show replays.
  let gateIntro = 0;
  let gateIntroDone = false;
  let gateIntroTl: gsap.core.Timeline | null = null;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function showGate() {
    gateEl?.classList.add('show');
    document.body.classList.add('zs-locked');
    // PER FLOW: there is no stage text in the build at all, so the gate
    // can only ever show the ring, "DRAW A ZERO", the drag hint and the
    // hand. body.zs-gating is kept as a guard in case stage text returns
    // with a later flow.
    document.body.classList.add('zs-gating');
    gateIntroDone = false;
    gateIntroTl?.kill();
    gateIntroTl = null;
    if (reduceMotion) {
      // No animation: everything in its final state immediately.
      gateIntro = 1;
      drawGuide();
      if (gateTextEl) gsap.set(gateTextEl, { autoAlpha: 1, xPercent: -50, yPercent: -50, y: 0 });
      if (gateSubEl) gsap.set(gateSubEl, { autoAlpha: 0.85, xPercent: -50, y: 0 });
      gateIntroDone = true;
      return;
    }
    // Start state: ring invisible + slightly small, text/hint transparent
    // and shifted down. xPercent/yPercent here ARE the centring (there is
    // no CSS translate on these elements any more — see the ownership note
    // above; mixing the two double-applies the -50%).
    gateIntro = 0;
    drawGuide();
    if (gateTextEl) gsap.set(gateTextEl, { autoAlpha: 0, xPercent: -50, yPercent: -50, y: 16 });
    if (gateSubEl) gsap.set(gateSubEl, { autoAlpha: 0, xPercent: -50, y: 12 });
    const intro = { v: 0 };
    gateIntroTl = gsap.timeline({
      onComplete: () => { gateIntroDone = true; },
    });
    gateIntroTl
      .to(intro, {
        v: 1, duration: 0.6, ease: 'power2.out',
        onUpdate: () => { gateIntro = intro.v; drawGuide(); },
      }, 0)
      .to(gateTextEl, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 0.15)
      .to(gateSubEl, { autoAlpha: 0.85, y: 0, duration: 0.45, ease: 'power2.out' }, 0.35);
  }
  if (drawCanvas && gateEl) {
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
    window.addEventListener('resize', () => { size(); drawGuide(); });
    drawGuide();
    const onDown = (e: PointerEvent) => {
      // Gesture detection arms only once the entrance has finished
      // (Zero: DRAW A ZERO pins, then the ring shows, then detection arms).
      // After gate0to1 teardown the stage-0 listeners are removed (REA §5).
      if (done || !gateIntroDone || stage0ListenersOff) return;
      drawing = true;
      const c = center();
      lastAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      lastX = e.clientX;
      lastY = e.clientY;
      // Record the press point only - the 2D canvas draws NOTHING while
      // dragging (see onMove): the trail is the frost shader's glow band.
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
      const segLen = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      pathLen += segLen;
      // THIN-LINE FIX (user screenshot 2026-12-06): no 2D stroke is drawn
      // here any more. The old code stroked a 5px solid white line (plus
      // shadowBlur) down the middle of the drag path; that line sat on top
      // of the much wider frost-shader glow band and read as a thin
      // straight line inside the scalloped white band. Per REA §6 the
      // trail IS the frost pass: the shader's cleared path (cursor disc
      // .07 UV, combinedGlow) renders the glowing band, fed every frame
      // by frost.setInput() in animate(). The 2D canvas now draws only
      // the dashed guide ring (drawGuide). Gesture detection
      // (angleSum/pathLen) still counts every move below.
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.abs(angleSum) >= Math.PI * 2 * 0.9 && pathLen > radius() * 4) {
        done = true;
        drawing = false;
        gateIntroTl?.kill();
        gateIntroTl = null;
        pageState.gateDone = true;
        pageState.loaderPhase = 'transition';
        document.body.classList.remove('zs-gating');
        // STEP 1: ice melt on completion (uMelt 0->1.2 in 3.5s,
        // uCenterWhite 0->1.8 in 1.4s) + the loader sound, vol .8
        // (REA §4.3, §6.3). The frost pass stays active while the melt
        // plays; the gradient backdrop gives way to the pale-mint
        // scene background.
        frost.onCircleComplete();
        // STEP 2: the hand sinks away as the circle completes (y -> -3,
        // .9s, then hidden) — REA §5.1 exit().
        loaderHand.exit();
        const loaderSfx = new Audio(`${BASE}/audio/fx_loader.mp3`);
        loaderSfx.volume = 0.8;
        playAudio(loaderSfx);
        const drag = new Audio(`${BASE}/audio/fx_loader-drag.mp3`);
        playAudio(drag);
        // GATE-EXIT, ONE CONTINUOUS MOTION (continuity fix 2026-12-07,
        // user: "pas transisi scroll otomatis ke teks section kok kaya
        // tiba-tiba"). Before: gate exit 0.45s -> blank #eefaf3 fades
        // in at 0.8s covering the melt -> 0.6s dead hold on flat blank
        // -> scroll only at 2.2s. The melt played behind an opaque
        // blank and every beat started after the last one stopped.
        // Now (Zero REA: gate0to1 activates immediately): ring/text
        // exit 0.45s power2.in, hand sinks 0.9s, melt 3.5s — and the
        // 50vh auto-scroll starts at 0.15s, overlapping all of it.
        // The scrub crossfades the mint believed section in over the
        // frost (t 0->.67), whiteout peaks last (t .83->1) and eases
        // back in teardown as the sprite wipes in. No blank, no hold.
        pageState.blankShown = false;
        if (reduceMotion) {
          gateEl.classList.remove('show');
          startGate0to1();
        } else {
          const ringOut = { v: gateIntro };
          const exitTl = gsap.timeline();
          exitTl
            .to(ringOut, { v: 0, duration: 0.45, ease: 'power2.in', onUpdate: () => { gateIntro = ringOut.v; drawGuide(); } }, 0)
            .to(gateTextEl, { autoAlpha: 0, y: -12, duration: 0.45, ease: 'power2.in' }, 0)
            .to(gateSubEl, { autoAlpha: 0, y: -8, duration: 0.45, ease: 'power2.in' }, 0)
            .add(() => { gateEl.classList.remove('show'); }, 0.45)
            .add(startGate0to1, 0.15);
        }
      }
    };
    const onUp = () => { drawing = false; };
    drawCanvas.addEventListener('pointerdown', onDown);
    drawCanvas.addEventListener('pointermove', onMove);
    drawCanvas.addEventListener('pointerup', onUp);
    drawCanvas.addEventListener('pointercancel', onUp);
  }


  // ---- Gate cursor state (cursor REA 2026-12-07): Zero's gate hint
  // sets the canvas inline cursor to grab/grabbed strings and the
  // custom-cursor system (xC) reads that inline value to pick the
  // 56px div glyph — the visible cursor is always the div, hotspot
  // (0,0), in every stage. The clone's old 32px canvas cursor images
  // (hotspot 16,2) are deleted; here the inline values are plain
  // grab/grabbing, which pickCursorState maps to grab/grabbed.
  // Native display stays hidden by the scoped cursor:none CSS.
  if (drawCanvas) {
    drawCanvas.style.cursor = 'grab';
    drawCanvas.addEventListener('pointerdown', () => {
      drawCanvas.style.cursor = 'grabbing';
    });
    const restoreGrab = () => { drawCanvas.style.cursor = 'grab'; };
    drawCanvas.addEventListener('pointerup', restoreGrab);
    drawCanvas.addEventListener('pointercancel', restoreGrab);
  }


  // ---- Finish loading (moved here deliberately: everything above must be
  // defined before showGate() runs).
  // Phase 3: .80 -> .90 once everything is ready, or after the 8s timeout
  // (REA §3.4). On timeout the jobs keep running in the background and the
  // dressing below simply gets nulls.
  const readyPromise = Promise.allSettled(modelJobs);
  // Phase 3: .80 -> .90 once the gate hand is ready, or after the 8s
  // timeout (REA section 3.4). On timeout the job keeps running in the
  // background and the gate still opens with nulls handled above.
  await Promise.race([
    readyPromise,
    new Promise((resolve) => setTimeout(() => resolve('timeout'), 8000)),
  ]);

  // Finishing: late manager.onProgress must not reset the target or kill
  // the final chase tween (loader-hang fix, see manager declaration).
  loadFinishing = true;
  // Phases .90 -> .95 -> 1.0, then wait for the displayed value to catch up.
  loadTarget.value = 0.9;
  chase();
  loadTarget.value = 0.95;
  chase();
  loadTarget.value = 1;
  chase();
  await Promise.race([
    new Promise<void>((resolve) => {
      if (chaseTween) chaseTween.eventCallback('onComplete', resolve);
      else resolve();
    }),
    // Hard cap: a killed/replaced tween must never hang the gate.
    new Promise<void>((resolve) => setTimeout(resolve, 2500)),
  ]);
  loadShown.value = 1;
  updateLoader(1);
  frost.material.uniforms.uLoadProgress.value = 1;
  // The pre-paint dummy "99" has done its job — the canvas plane now draws
  // the number every frame.
  preCanvas99?.remove();

  // ---- Load -> gate timeline (REA §4.4). 1s number -> logo morph, then
  // after a 1.2s delay the whole loader canvas slides 750px left and fades
  // out over .8s (power3.in). Only after the first 1s does DRAW A ZERO pin,
  // the ring show, and gesture detection arm.
  pageState.loaderPhase = 'transition';
  hudLoading?.classList.add('zs-off');
  const transitionTl = gsap.timeline();
  transitionTl.to(loaderNumber, {
    _transitionT: 1, duration: 1, ease: 'power2.inOut',
    onUpdate: () => loaderNumber.redraw(),
    onComplete: () => {
      if (!pageState.gateDone) {
        showGate();
        // STEP 2: the hand rises in as the gate opens (y -3 -> 0, .9s).
        loaderHand.enter();
        pageState.gateReady = true;
        pageState.loaderPhase = 'gate';
      }
    },
  });
  transitionTl.to(loaderNumber, {
    _loaderOffsetX: -750, _loaderOpacity: 0, duration: 0.8, delay: 1.2, ease: 'power3.in',
    onUpdate: () => loaderNumber.redraw(),
    onComplete: () => {
      loaderEl.classList.add('zs-done');
      document.body.classList.remove('webgl-loader-overlay');
    },
  });



  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    sceneRT.setSize(db.x, db.y);
    frost.setSize(window.innerWidth, window.innerHeight, db.x, db.y);
    loaderCamera.fov = window.innerWidth <= 768 ? 40 : 30;
    loaderCamera.aspect = window.innerWidth / window.innerHeight;
    loaderCamera.updateProjectionMatrix();
    loaderNumber.resize(window.innerWidth, window.innerHeight);
    stage1Hands.resize();
    stage1BgFg.resize();
    stage2Hands.resize();
    stage3Scene.resize();
    });
}

main().catch((e) => {
  fail('init: ' + String(e));
  const el = $('#zs-loader');
  if (el) el.textContent = 'Failed to start the pageState scene: ' + String(e);
});
