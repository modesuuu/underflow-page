// Zero clone study - PER FLOW (user order, 2026-12-06): for now ONLY the
// loader -> ice -> gate/draw flow exists in this file, ending at the blank
// after the gate exits, then the gate0to1 auto-scroll (50vh, 3.5s) and the
// "You Believed" sprite entry (placeholder sprite re-cropped from
// texts.ktx2 — the user makes his own sprite later). In Zero there is NO
// dummy text section between the gate and the sprite, so there is none
// here either: the flow is gate -> blank/whiteout -> gate0to1 -> believed.
// No ruler, navbar, SCROLL prompt, Join Beta bar or stages yet — those
// come later, as their own steps. The full multi-stage build (all six stage
// scenes, camera flight, ScrollTrigger scrub, TAP HOLD, stage headlines)
// is backed up at ~/workspace/zero-study-build/backup-full-stages-2026-12-06/
// and gets re-added flow by flow later. Do NOT restore stages here.
// Now the MAIN root route (/) on branch page2/3d-test. The Garcy hero lives
// on main; this branch is the Zero study branch. Local study, not a showcase.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import gsap from 'gsap';

// STEP 1 audio constraint (user order, 2026-12-05): NO music/audio yet.
// Every HTMLAudio playback goes through playAudio() and is gated behind
// AUDIO_ENABLED = false — the files and the code paths stay, nothing plays.
// The user will add music later; flip this one flag to re-enable.
const AUDIO_ENABLED = false;
function playAudio(a: HTMLAudioElement | null | undefined) {
  if (!AUDIO_ENABLED || !a) return;
  void a.play().catch(() => undefined);
}

// ---------------------------------------------------------------------------
// STEP 1 — loader + ice (Zero REA: ~/workspace/zero-study/LOADER_GATE_REA.md)
// Values below are quoted verbatim from the REA; the one place the REA prose
// disagrees with its own quoted formula is the freeze direction — the formula
// (freezeMask = 1 - smoothstep(prog-.35, prog, freezeVal), prog = progress*1.5)
// means frost GROWS top-down as progress rises (fully frosted at load
// complete), not "thaws". The formula wins; the prose was inverted.
// ---------------------------------------------------------------------------

// Loader gradient stops (REA §3.2): centre (50%, 130%), ellipse 126.7vw x 143.4vh.
const LOADER_GRADIENT_STOPS: [number, string][] = [
  [0.15855, '#D4F6EB'],
  [0.26169, '#B3DED1'],
  [0.36483, '#91C7B7'],
  [0.46797, '#70AF9C'],
  [0.57111, '#4E9782'],
  [0.78555, '#356F5E'],
  [1, '#1C4839'],
];

function makeLoaderGradientTexture(): THREE.CanvasTexture {
  const w = 384;
  const h = 216;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable for loader gradient');
  // Elliptical radial gradient: canvas gradients are circular, so draw in a
  // scaled space where radius 1 == the ellipse (rx = 1.267*w, ry = 1.434*h).
  const cx = 0.5 * w;
  const cy = 1.3 * h;
  const rx = 1.267 * w;
  const ry = 1.434 * h;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [offset, color] of LOADER_GRADIENT_STOPS) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(-cx / rx, -cy / ry, w / rx, h / ry);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Loader number canvas (REA §3.3, class `xO`): a 960x540 2D canvas used as a
// texture on a fullscreen plane at z=-2.5, fitted to the camera FOV. The
// number counts DOWN 99 -> 0 (steps of 3) and morphs into the white logo.
class LoaderNumber {
  mesh: THREE.Mesh;
  _loaderOpacity = 1;
  _transitionT = 0;
  _loaderOffsetX = 0;

  private _canvas: HTMLCanvasElement;
  private _ctx: CanvasRenderingContext2D;
  private _texture: THREE.CanvasTexture;
  private _camera: THREE.PerspectiveCamera;
  private _number: number | null = null;
  private _loaderText: string | null = null;
  private _logoImage: HTMLImageElement | null = null;

  constructor(camera: THREE.PerspectiveCamera) {
    this._camera = camera;
    this._canvas = document.createElement('canvas');
    this._canvas.width = 960;
    this._canvas.height = 540;
    const ctx = this._canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable for loader number');
    this._ctx = ctx;
    this._texture = new THREE.CanvasTexture(this._canvas);
    this._texture.colorSpace = THREE.SRGBColorSpace;
    this._texture.minFilter = THREE.LinearFilter;
    this._texture.magFilter = THREE.LinearFilter;
    this._texture.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({
      map: this._texture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    this.mesh.frustumCulled = false;
    camera.add(this.mesh);
    this._fitToFOV();
    this._draw();
    // Supply Sans (OTF) may arrive after the first frames; repaint once it is in.
    document.fonts?.ready.then(() => this._draw()).catch(() => undefined);
  }

  loadLogo(src = '/underflow-study/brand/nav_logo_white.svg') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this._logoImage = img;
      this._draw();
    };
    img.onerror = () => {};
    img.src = src;
  }

  _fitToFOV() {
    const fov = THREE.MathUtils.degToRad(this._camera.fov);
    const h = 2 * 2.5 * Math.tan(fov / 2);
    const w = h * this._camera.aspect;
    this.mesh.position.set(0, 0, -2.5);
    this.mesh.scale.set(w, h, 1);
  }

  setNumber(n: number) {
    if (n !== this._number) {
      this._number = n;
      this._draw();
    }
  }

  setLoaderText(t: string) {
    if (t !== this._loaderText) {
      this._loaderText = t;
      this._draw();
    }
  }

  redraw() {
    this._draw();
  }

  // Canvas size follows the viewport, capped at 1280 on the long side (REA).
  resize(w: number, h: number) {
    const n = Math.max(w, h);
    const r = n > 1280 ? 1280 / n : 1;
    this._canvas.width = Math.max(1, Math.floor(w * r));
    this._canvas.height = Math.max(1, Math.floor(h * r));
    this._texture.needsUpdate = true;
    this._fitToFOV();
    this._draw();
  }

  // Verbatim from REA §3.3: during the transition the number slides UP by its
  // own font size and fades out while the logo slides up from below and fades
  // in at the same anchor.
  _draw() {
    const e = this._ctx;
    const t = this._canvas.width;
    const n = this._canvas.height;
    e.clearRect(0, 0, t, n);
    if (this._loaderOpacity <= 0.001) {
      this.mesh.visible = false;
      this._texture.needsUpdate = true;
      return;
    }
    this.mesh.visible = true;
    const mobile = window.innerWidth < 768;
    const i = Math.round(((mobile ? 110 : 180) / 1080) * n); // font size
    const a = Math.round(((mobile ? 80 : 40) / 1920) * t) + this._loaderOffsetX; // left margin
    const o = n - Math.round((40 / 1080) * n); // baseline: 40/1080 up from bottom
    const s = i;
    const c = this._transitionT;
    const l = -s * c;
    const u = s * (1 - c);
    const d = this._loaderOpacity * (1 - c);
    const f = this._loaderText === null
      ? this._number === null ? null : String(this._number).padStart(2, '0')
      : this._loaderText;
    if (f !== null && d > 0.001) {
      e.globalAlpha = d;
      e.fillStyle = '#ffffff';
      e.font = `700 ${i}px 'Supply Sans', monospace`;
      e.textAlign = 'left';
      e.textBaseline = 'alphabetic';
      e.fillText(f, a, o + l);
    }
    const p = this._loaderOpacity * c;
    if (this._logoImage && p > 0.001) {
      e.globalAlpha = p;
      // Wordmark scale x2 (user-approved 2026-12-06): the SVG font-size does
      // NOT change the on-screen size — the logo is drawn at a fixed height
      // derived from the countdown font size, so scale it here instead.
      const logoH = i * 2;
      const logoW = logoH * (this._logoImage.width / this._logoImage.height);
      e.drawImage(this._logoImage, a, o - logoH + u, logoW, logoH);
    }
    e.globalAlpha = 1;
    this._texture.needsUpdate = true;
  }
}

// Ice / frosting pass (REA §4, class `I_` / instance `Tk`): two shaders.
// D_ — trail shader, writes the cursor-cleared path into quarter-res
// ping-pong RTs (.r = cleared, .g = head). A_ — composite shader, samples the
// scene, the trail, the frost texture and the ice normal map.
// Both shaders are quoted verbatim from the REA; three r187 supplies the
// texture2D / gl_FragColor compatibility defines for WebGL2.
const FROST_QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FROST_TRAIL_FRAG = /* glsl */ `
uniform sampler2D uPrevTrail;
uniform sampler2D uFrostTexture;
uniform float     uHasFrostTexture;
uniform vec2      uFrostCoverScale;
uniform vec2      uCursorUV;
uniform float     uCursorRadius;
uniform float     uFade;
uniform float     uHeadFade;
uniform float     uAspect;
uniform float     uCursorActive;
uniform float     uCursorIntensity;
uniform float     uSpread;
uniform float     uSpreadStep;
uniform vec2      uSpreadAxis;
uniform vec2      uFrostShift;
varying vec2 vUv;

void main() {
  vec2 prev2 = texture2D(uPrevTrail, vUv).rg;
  float prev     = prev2.r;
  float prevHead = prev2.g;

  // --- SPREAD mode: cleared area grows along the frost texture's bright veins ---
  if (uSpread > 0.5) {
    vec2 fUv = (vUv - 0.5) * uFrostCoverScale + 0.5;
    float iceLuma = uHasFrostTexture > 0.5
      ? dot(texture2D(uFrostTexture, fUv).rgb, vec3(0.299, 0.587, 0.114)) : 1.0;
    float md = 0.4 + iceLuma * 1.2;
    float s = uSpreadStep * md;
    vec2 dir = uSpreadAxis;
    dir.x *= s; dir.y *= s * uAspect;
    float d = 0.92;
    float m = prev;
    m = max(m, texture2D(uPrevTrail, vUv + dir).r * d);
    m = max(m, texture2D(uPrevTrail, vUv + dir * 2.0).r * d * d);
    m = max(m, texture2D(uPrevTrail, vUv - dir).r * d);
    m = max(m, texture2D(uPrevTrail, vUv - dir * 2.0).r * d * d);
    gl_FragColor = vec4(m, prevHead * uHeadFade, 0.0, 1.0);
    return;
  }

  float faded     = prev     * uFade;
  float headFaded = prevHead * uHeadFade;

  vec2  delta = vUv - uCursorUV;
  delta.x    *= uAspect;
  float dist  = length(delta);

  float discBase = 1.0 - smoothstep(0.0, uCursorRadius, dist);

  // the disc's strength follows the frost texture's perceived brightness
  vec2  frostUv = (vUv - 0.5) * uFrostCoverScale + 0.5;
  float iceLuma = uHasFrostTexture > 0.5
    ? dot(texture2D(uFrostTexture, frostUv).rgb, vec3(0.299, 0.587, 0.114)) : 1.0;
  float perceivedLuma = pow(max(iceLuma, 0.0), 1.0 / 2.2);
  float texContrast = clamp(0.0001 + (perceivedLuma - 0.5) * 5.0, 0.0, 5.0);
  float disc = discBase * texContrast;

  float contrib = disc * uCursorActive * uCursorIntensity;
  float trail = max(faded, contrib);

  float headContrib = discBase * uCursorActive * uCursorIntensity;
  float headTrail = max(headFaded, headContrib);

  gl_FragColor = vec4(trail, headTrail, 0.0, 1.0);
}
`;

const FROST_COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D uTrailTexture;
uniform sampler2D uFrostTexture;
uniform sampler2D uIceNormalTxt;
uniform float     uOpacity;
uniform float     uWhiteout;
uniform float     uTrailWhite;
uniform float     uMelt;
uniform float     uCenterWhite;
uniform float     uLightIntensity;
uniform vec2      uFrostCoverScale;
uniform float     uHasFrostTexture;
uniform float     uHasIceNormal;
uniform float     uLoadProgress;
uniform float     uDisplacement;
uniform float     uAspect;
uniform vec2      uNormalBias;
uniform vec2      uFrostShift;
varying vec2 vUv;

float rand(vec2 n) {
  vec3 p = fract(vec3(n.xyx) * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec2 trailData = texture2D(uTrailTexture, vUv + uFrostShift).rg;
  float cleared  = trailData.r;
  float headRaw  = trailData.g;

  vec2 ratioUv = (vUv - 0.5) * uFrostCoverScale + 0.5 + uFrostShift;

  vec4 frostTex = uHasFrostTexture > 0.5
    ? texture2D(uFrostTexture, ratioUv)
    : vec4(1.0);
  float iceDensity = frostTex.r;
  float iceLuma    = iceDensity;
  float noise      = rand(vUv * 20.0);

  // --- FREEZE FRONT, driven by load progress ---
  float freezeVal  = (1.0 - vUv.y) * 0.6 + iceLuma * 0.4;
  float prog       = uLoadProgress * 1.5;
  float freezeMask = 1.0 - smoothstep(prog - 0.35, prog, freezeVal);

  // --- MELT (radial, from centre outward) ---
  vec2 meltDelta = vUv - 0.5;
  meltDelta.x *= uAspect;
  float meltDist = length(meltDelta);
  float meltEdge = uMelt - 0.2 + (iceLuma - 0.5) * 0.2;
  float meltMask = smoothstep(meltEdge - 0.05, meltEdge + 0.05, meltDist);

  float clearMask = clamp(1.0 - cleared, 0.0, 1.0);

  // --- ICE REFRACTION (normal map displaces the scene sample) ---
  vec2 iceNorm = uHasIceNormal > 0.5
    ? texture2D(uIceNormalTxt, ratioUv).rg * 2.0 - 1.0 - uNormalBias
    : vec2(0.0);
  vec2 disp = iceNorm * uDisplacement * iceDensity * clearMask * freezeMask * meltMask;
  vec4 scene = texture2D(tDiffuse, vUv + disp);

  // centre white (melts to white in the middle)
  float centerWhite = 1.0 - smoothstep(uCenterWhite - 0.7, uCenterWhite, meltDist);
  scene.rgb = mix(scene.rgb, vec3(1.0), centerWhite);

  vec3 frostBase  = frostTex.rgb * uLightIntensity;
  vec3 frostColor = mix(scene.rgb, frostBase, 0.3);

  float frostAlpha = uOpacity * (1.0 - cleared);

  // rough, noisy edge where the trail meets the frost
  float edgeZone  = smoothstep(0.5, 0.7, cleared) * (1.0 - smoothstep(0.7, 0.95, cleared));
  float roughEdge = clamp(0.5 + (iceLuma - 0.5) * 2.5, 0.0, 1.0);
  frostAlpha = mix(frostAlpha, frostAlpha * roughEdge, edgeZone);
  frostAlpha *= (0.8 + 0.2 * noise);
  frostAlpha  = clamp(frostAlpha, 0.0, 1.0);

  // freeze front edge tint: pale mint (0.773, 1.0, 0.796) = #C5FFCB-ish
  float freezeEdge = smoothstep(0.0, 0.5, freezeMask) * (1.0 - smoothstep(0.5, 1.0, freezeMask));
  freezeEdge += (noise - 0.5) * 0.06;
  freezeEdge = clamp(freezeEdge, 0.0, 1.0);
  frostColor = mix(frostColor, vec3(0.773, 1.0, 0.796), freezeEdge);
  frostAlpha *= freezeMask;
  frostAlpha = max(frostAlpha, freezeEdge);

  // glowing trail (freshly cleared path + cursor head)
  float cappedCleared = min(cleared, 2.0);
  float trailGlow = smoothstep(0.05, 0.5, cappedCleared)
                  * (1.0 - smoothstep(0.5, 1.2, cappedCleared));
  float trailHead = smoothstep(0.15, 0.5, headRaw);
  float combinedGlow = max(trailGlow, trailHead);
  frostColor = mix(frostColor, vec3(1.0), combinedGlow);
  frostAlpha = max(frostAlpha, combinedGlow * uOpacity);

  frostColor = mix(frostColor, vec3(1.0), uWhiteout);
  frostAlpha = mix(frostAlpha, 1.0, uWhiteout);

  float trailWhite = cleared * uTrailWhite;
  frostColor = mix(frostColor, vec3(1.0), trailWhite);
  frostAlpha = max(frostAlpha, trailWhite * uOpacity);

  frostAlpha *= meltMask;

  float meltRim = 4.0 * meltMask * (1.0 - meltMask);
  frostColor = mix(frostColor, vec3(1.0), meltRim);
  frostAlpha = max(frostAlpha, meltRim * uOpacity);

  vec3 finalRGB = scene.rgb * (1.0 - frostAlpha) + frostColor * frostAlpha;
  gl_FragColor  = vec4(finalRGB, scene.a);
}
`;

const FROST_SPREAD_AXES: [number, number][] = [
  [1, 0],
  [0, 1],
  [0.7071, 0.7071],
  [0.7071, -0.7071],
];

class FrostingPass {
  // Active from boot until the gate0to1 scroll tears it down (later step);
  // while active, the render loop routes the scene through this pass.
  active = true;
  readonly material: THREE.ShaderMaterial;

  private readonly _trailMaterial: THREE.ShaderMaterial;
  private readonly _trailRTs: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private _trailIdx = 0;
  private _firstRender = true;
  private readonly _cursorUV = new THREE.Vector2(0.5, 0.5);
  private readonly _trailScene = new THREE.Scene();
  private readonly _trailCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly _compositeScene = new THREE.Scene();
  private readonly _compositeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private _frostTex: THREE.Texture | null = null;
  private _screenAspect = 16 / 9;
  private _meltTween: gsap.core.Tween | null = null;
  private _centerWhiteTween: gsap.core.Tween | null = null;

  constructor() {
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this._trailMaterial = new THREE.ShaderMaterial({
      vertexShader: FROST_QUAD_VERT,
      fragmentShader: FROST_TRAIL_FRAG,
      uniforms: {
        uPrevTrail: { value: null },
        uFrostTexture: { value: null },
        uHasFrostTexture: { value: 0 },
        uFrostTexAspect: { value: 1 },
        uFrostCoverScale: { value: new THREE.Vector2(1, 1) },
        uCursorUV: { value: this._cursorUV },
        uCursorRadius: { value: 0.07 },
        uCursorIntensity: { value: 0 },
        uFade: { value: 0.97 },
        uHeadFade: { value: 0.95 },
        uAspect: { value: this._screenAspect },
        uCursorActive: { value: 0 },
        uSpread: { value: 0 },
        uSpreadStep: { value: 0 },
        uSpreadAxis: { value: new THREE.Vector2(1, 0) },
        uFrostShift: { value: new THREE.Vector2(0, 0) },
      },
      depthWrite: false,
      depthTest: false,
    });
    this.material = new THREE.ShaderMaterial({
      vertexShader: FROST_QUAD_VERT,
      fragmentShader: FROST_COMPOSITE_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uTrailTexture: { value: null },
        uFrostTexture: { value: null },
        uOpacity: { value: 1 },
        uWhiteout: { value: 0 },
        uTrailWhite: { value: 0 },
        uMelt: { value: 0 },
        uCenterWhite: { value: 0 },
        uLightIntensity: { value: 1 },
        uAspect: { value: this._screenAspect },
        uFrostTexAspect: { value: 1 },
        uFrostCoverScale: { value: new THREE.Vector2(1, 1) },
        uHasFrostTexture: { value: 0 },
        uLoadProgress: { value: 0 },
        uIceNormalTxt: { value: null },
        uHasIceNormal: { value: 0 },
        uDisplacement: { value: 0.018 }, // HANDS FIX: .05 UV = ~49px at 980w, mottled/terrain gate hand; .018 keeps torn-ice read, fingers survive
        uNormalBias: { value: new THREE.Vector2(0, 0) },
        uFrostShift: { value: new THREE.Vector2(0, 0) },
      },
      depthWrite: false,
      depthTest: false,
    });
    const trailRT = () =>
      new THREE.WebGLRenderTarget(1, 1, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
      });
    this._trailRTs = [trailRT(), trailRT()];
    this._trailScene.add(this._trailCamera);
    this._trailScene.add(new THREE.Mesh(quadGeo, this._trailMaterial));
    this._compositeScene.add(this._compositeCamera);
    this._compositeScene.add(new THREE.Mesh(quadGeo, this.material));
  }

  setFrostTexture(tex: THREE.Texture | null) {
    this._frostTex = tex;
    const tu = this._trailMaterial.uniforms;
    const cu = this.material.uniforms;
    tu.uFrostTexture.value = tex;
    tu.uHasFrostTexture.value = tex ? 1 : 0;
    cu.uFrostTexture.value = tex;
    cu.uHasFrostTexture.value = tex ? 1 : 0;
    if (tex) {
      const aspect = (tex.image as HTMLImageElement).width / (tex.image as HTMLImageElement).height;
      tu.uFrostTexAspect.value = aspect;
      cu.uFrostTexAspect.value = aspect;
    }
    this._updateCoverScale();
  }

  // Without frost_normal.webp the original bakes a normal map from frost.webp
  // at runtime (Sobel, strength 3, stride 8). The asset is present locally,
  // so the bake is skipped; a missing file simply disables refraction.
  setIceNormalTexture(tex: THREE.Texture | null) {
    this.material.uniforms.uIceNormalTxt.value = tex;
    this.material.uniforms.uHasIceNormal.value = tex ? 1 : 0;
  }

  private _updateCoverScale() {
    if (!this._frostTex) return;
    const img = this._frostTex.image as HTMLImageElement;
    const fa = img.width / img.height;
    const sa = this._screenAspect;
    // Cover: crop the dimension where the screen is relatively narrower.
    const cover = sa > fa
      ? new THREE.Vector2(1, fa / sa)
      : new THREE.Vector2(sa / fa, 1);
    (this._trailMaterial.uniforms.uFrostCoverScale.value as THREE.Vector2).copy(cover);
    (this.material.uniforms.uFrostCoverScale.value as THREE.Vector2).copy(cover);
  }

  setSize(width: number, height: number, dbW: number, dbH: number) {
    this._screenAspect = width / Math.max(1, height);
    this._trailMaterial.uniforms.uAspect.value = this._screenAspect;
    this.material.uniforms.uAspect.value = this._screenAspect;
    for (const rt of this._trailRTs) {
      rt.setSize(Math.max(1, dbW >> 2), Math.max(1, dbH >> 2));
    }
    this._updateCoverScale();
  }

  // Pointer in NDC (-1..1, y up) + whether the pointer is down. Intensity 2
  // while dragging, 0 when idle (REA constants P_=2, F_=0). The intensity
  // is passed in (already smoothed by the caller) so the disc ramps in
  // instead of stamping at full strength on the press frame — FIX 2, the
  // stray white blob at the very start of the drag.
  setInput(ndcX: number, ndcY: number, down: boolean, intensity = down ? 2 : 0) {
    this._cursorUV.set((ndcX + 1) / 2, (ndcY + 1) / 2);
    const tu = this._trailMaterial.uniforms;
    tu.uCursorActive.value = down ? 1 : 0;
    tu.uCursorIntensity.value = intensity;
  }

  // Frost texture drifts toward the pointer, max +/-0.012 UV (REA §5.2).
  setShift(x: number, y: number) {
    (this._trailMaterial.uniforms.uFrostShift.value as THREE.Vector2).set(x, y);
    (this.material.uniforms.uFrostShift.value as THREE.Vector2).set(x, y);
  }

  // Melt on circle completion (REA §4.3): uMelt 0->1.2 in 3.5s,
  // uCenterWhite 0->1.8 in 1.4s, both power2.inOut.
  onCircleComplete() {
    const melt = this.material.uniforms.uMelt;
    const white = this.material.uniforms.uCenterWhite;
    this._meltTween?.kill();
    this._centerWhiteTween?.kill();
    melt.value = 0;
    white.value = 0;
    this._meltTween = gsap.to(melt, {
      value: 1.2, duration: 3.5, ease: 'power2.inOut',
      onComplete: () => { this._meltTween = null; },
    });
    this._centerWhiteTween = gsap.to(white, {
      value: 1.8, duration: 1.4, ease: 'power2.inOut',
      onComplete: () => { this._centerWhiteTween = null; },
    });
  }

  // Crack-spread at the start of the gate->stage-1 scroll (REA §4.3).
  // Not triggered in step 1 (that scroll is a later step); present so the
  // trail shader's spread branch is wired.
  startSpread(seconds = 3) {
    const tu = this._trailMaterial.uniforms;
    tu.uSpread.value = 1;
    tu.uSpreadStep.value = 0.002;
    gsap.to(tu.uSpreadStep, { value: 0.04, duration: seconds, ease: 'none' });
  }

  stopSpread() {
    const tu = this._trailMaterial.uniforms;
    gsap.killTweensOf(tu.uSpreadStep);
    tu.uSpread.value = 0;
    tu.uSpreadStep.value = 0;
    this._meltTween?.kill();
    this._centerWhiteTween?.kill();
    this._meltTween = null;
    this._centerWhiteTween = null;
  }

  render(renderer: THREE.WebGLRenderer, sceneTexture: THREE.Texture, dt: number) {
    const tu = this._trailMaterial.uniforms;
    tu.uFade.value = Math.exp(-dt * 0.2);
    tu.uHeadFade.value = Math.exp(-dt * 6);
    if (this._firstRender) {
      this._firstRender = false;
      const clearColor = new THREE.Color();
      renderer.getClearColor(clearColor);
      const clearAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      for (const rt of this._trailRTs) {
        renderer.setRenderTarget(rt);
        renderer.clear();
      }
      renderer.setClearColor(clearColor, clearAlpha);
    }
    if (tu.uSpread.value > 0.5) {
      // 4 spread taps: horizontal, vertical, both diagonals, in that order.
      for (const axis of FROST_SPREAD_AXES) {
        (tu.uSpreadAxis.value as THREE.Vector2).set(axis[0], axis[1]);
        const src = this._trailRTs[this._trailIdx];
        const dst = this._trailRTs[1 - this._trailIdx];
        tu.uPrevTrail.value = src.texture;
        renderer.setRenderTarget(dst);
        renderer.render(this._trailScene, this._trailCamera);
        this._trailIdx = 1 - this._trailIdx;
      }
    } else {
      const src = this._trailRTs[this._trailIdx];
      const dst = this._trailRTs[1 - this._trailIdx];
      tu.uPrevTrail.value = src.texture;
      renderer.setRenderTarget(dst);
      renderer.render(this._trailScene, this._trailCamera);
      this._trailIdx = 1 - this._trailIdx;
    }
    const cu = this.material.uniforms;
    cu.tDiffuse.value = sceneTexture;
    cu.uTrailTexture.value = this._trailRTs[this._trailIdx].texture;
    renderer.setRenderTarget(null);
    renderer.render(this._compositeScene, this._compositeCamera);
  }
}

// PER FLOW: only the gate hand loads. All other stage models, the camera
// keyframes and the per-stage light rigs live in the backup (see header).
const BASE = '/underflow-study';

const GATE_CAM_POS: [number, number, number] = [0.6, 0.1, 6.6];
const GATE_CAM_LOOK: [number, number, number] = [0, 0.9, 0];
const GATE_BG = 0xcfeee2; // -100 hand stage, pale mint
const GATE_LIGHT = {
  hemiSky: 0xeafaf0, hemiGround: 0x9fd8b4, hemiInt: 1.0,
  key: 0xffffff, keyInt: 1.8, keyPos: [2, 4, 5] as [number, number, number],
  fill: 0xbfffd9, fillInt: 0.6, exposure: 1.15, fogNear: 10, fogFar: 20,
};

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
  // Step 1 loader state (headless verification reads these).
  loaderNumber: 99,
  loaderProgress: 0,
  loaderPhase: 'loading' as 'loading' | 'transition' | 'gate' | 'blank' | 'believed',
  gateReady: false,
  // Gate-exit state (headless verification reads these).
  blankShown: false,
  // XP pill state (headless verification reads these).
  xpShown: false,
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
(window as unknown as { __underflowStudy: typeof study }).__underflowStudy = study;

// ---------------------------------------------------------------------------
// STEP 2 — loader hand follows the cursor (REA §5, class `vO`).
// Values are verbatim from the REA. The anchor is the GLB origin, PROVEN
// by projecting the real (Draco-decoded) vertices through both cameras:
// in the ORIGINAL setup (fov 30, scale 6, group at the cursor ray point)
// the topmost vertex on screen is local (0.008, 0.001, 0.003) and the
// vertex nearest the cursor is local (0.002, -0.001, 0.000) — the
// fingertip IS the model origin, so the original code places the origin
// at the cursor point and needs no offset. Screen bbox there is
// 462x694 px (fingertip 41 px above the cursor, wrist cropped off the
// bottom), matching the browser REA's "500-700 px tall". With OUR gate
// camera (fov 45, pos 0.6/0.1/6.6) and REA scale 6 + distance 2, the
// same projection gives 314x544 px, fingertip 25 px above the cursor,
// wrist just cropped. (The earlier normalize-to-1.4 build rendered only
// 222x433 px: too small, which is why the hand read as a blob in the
// user's screenshot.) USER FIX 2026-12-06: scale 6 still read too small
// on his screen, so the scale is now 8 — measured 398x627 px at
// 1920x1000 (tried 7 = 357x588, 7.2 = 365x597, 7.5 = 377x608, 8 =
// 398x627; fov 36 at scale 6 = 400x693 was rejected to keep the camera
// unchanged). Fingertip stays exactly on the cursor; wrist still cropped
// (bbox y1 1095). The loader hand uses scale 8, NOT normalize(), and the
// pivot sits exactly on the GLB origin.
// ---------------------------------------------------------------------------

// Topmost vertex of a group, in gateHand-local coords. Only used for the
// placeholder capsule (load failure): for the real model the fingertip is
// the GLB origin (see the proof above), so no vertex search is needed.
function findTopVertex(group: THREE.Group): THREE.Vector3 {
  const best = new THREE.Vector3(0, -Infinity, 0);
  const v = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = (mesh.geometry as THREE.BufferGeometry).attributes.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y > best.y) best.copy(v);
    }
  });
  return Number.isFinite(best.y) ? best : new THREE.Vector3(0, 1.3, 0);
}

class LoaderHand {
  // Pivot origin = the fingertip. The model group hangs below it, so the
  // fingertip stays pinned to the cursor even while the hand leans.
  readonly pivot = new THREE.Group();
  private readonly _camera: THREE.PerspectiveCamera;
  private readonly _group: THREE.Group;
  // REA §5.1: 8-slot ring buffer of cursor NDC; only the latest sample is
  // used (the buffer exists so the newest value survives across frames).
  private readonly _historyX = new Float32Array(8);
  private readonly _historyY = new Float32Array(8);
  private _historyHead = 0;
  private _historySize = 0;
  private readonly _current = new THREE.Vector3();
  private readonly _target = new THREE.Vector3();
  private _initialized = false;
  private _entered = false;
  private _exited = false;
  private _ready = false;
  private _entryYOffset = -3; // REA gO = -3
  private _entryTween: gsap.core.Tween | null = null;
  private _lean = 0;

  constructor(camera: THREE.PerspectiveCamera, group: THREE.Group) {
    this._camera = camera;
    this._group = group;
    this.pivot.add(group);
    this.pivot.visible = false;
  }

  markReady() {
    this._ready = true;
    study.handReady = true;
  }

  // Place the model group so the fingertip lands exactly on the pivot
  // origin. For the real model the fingertip is the GLB origin, so the
  // offset is (0,0,0); the placeholder capsule passes its top vertex.
  setFingertipOffset(v: THREE.Vector3) {
    this._group.position.copy(v).negate();
    study.handFingertip = [v.x, v.y, v.z];
  }

  // REA §5.1 enter(): rises from y -3 over 0.9s (power2.out), then the
  // hand is live. Called when the gate opens (after the loader timeline).
  enter() {
    if (this._entered) return;
    this._entered = true;
    study.handEntered = true;
    this.pivot.visible = true;
    this._entryTween?.kill();
    this._entryTween = gsap.to(this, {
      _entryYOffset: 0, duration: 0.9, ease: 'power2.out', overwrite: true,
    });
  }

  // REA §5.1 exit(): sinks back over 0.9s (power2.in), then hides.
  // Called on circle completion, while the melt plays.
  exit() {
    if (this._exited) return;
    this._exited = true;
    this._entryTween?.kill();
    this._entryTween = gsap.to(this, {
      _entryYOffset: -3, duration: 0.9, ease: 'power2.in', overwrite: true,
      onComplete: () => { this.pivot.visible = false; },
    });
  }

  setCursor(ndcX: number, ndcY: number) {
    this._historyX[this._historyHead] = ndcX;
    this._historyY[this._historyHead] = ndcY;
    this._historyHead = (this._historyHead + 1) % 8;
    if (this._historySize < 8) this._historySize++;
  }

  update() {
    if (!this._entered || !this._ready || this._historySize === 0) return;
    const i = (this._historyHead - 1 + 8) % 8;
    const nx = this._historyX[i];
    const ny = this._historyY[i];
    // REA §5.1: unproject the NDC point at z=.5, turn it into a ray from
    // the camera, place the hand 2 units along that ray. Lerp .2/frame;
    // the first frame snaps.
    this._target.set(nx, ny, 0.5).unproject(this._camera);
    this._target.sub(this._camera.position).normalize().multiplyScalar(2).add(this._camera.position);
    if (!this._initialized) {
      this._current.copy(this._target);
      this._initialized = true;
    } else {
      this._current.lerp(this._target, 0.2);
    }
    this.pivot.position.copy(this._current);
    this.pivot.position.y += this._entryYOffset;
    // Lean: the browser REA saw the hand lean ~20-30° toward the cursor
    // side. The REA code applies no rotation (there the lean is the
    // perspective of the big hand off-axis); a small rotation around the
    // pivot (the fingertip) makes the lean read at our framing while the
    // fingertip stays pinned. Max ~20° (0.35 rad), lerped like the position.
    const leanTarget = -nx * 0.35;
    this._lean += (leanTarget - this._lean) * 0.2;
    this.pivot.rotation.z = this._lean;
    study.handPos = [this.pivot.position.x, this.pivot.position.y, this.pivot.position.z];
    study.handLean = this._lean;
  }
}

function fail(msg: string) {
  study.errors.push(msg);
  // eslint-disable-next-line no-console
  console.error('[underflow-study]', msg);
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

// Crop a sub-rectangle out of a loaded atlas texture (u/v in 0..1, v measured
// from the BOTTOM of the texture as displayed — matches the headless atlas
// screenshots). Returns a cloned texture so each crop is independent.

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
  study.webgl = true;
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
  study.frostActive = true;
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
    study.loaderProgress = v;
    if (n > 0) {
      loaderNumber.setNumber(n);
      study.loaderNumber = n;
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
  const stage1Hands = (() => {
    const canvasEl = $('#zs-stage1-hands') as HTMLCanvasElement | null;
    const sceneH = new THREE.Scene();
    const cameraH = new THREE.PerspectiveCamera(
      window.innerWidth <= 768 ? 40 : 30,
      window.innerWidth / window.innerHeight, 0.1, 30,
    );
    cameraH.position.z = 0.5; // REA initial z, then cameraRef drives
    study.stage1CameraFov = cameraH.fov;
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
      study.stage1Step5Ready = true;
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
        study.stage1PortalBurn = r;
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
      study.stage1CoinsVisible = anyCoin;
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
        study.stage1PetalEntry = entry;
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
          study.stage1HandsError = 'human_hands.ktx2: ' + String(err);
          study.failed.push('humanHandsTex');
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
          study.failed.push('shardsTex');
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
        study.stage1HandsReady = true;
        study.loaded.push('stage1Hands');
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
        study.stage1ClipProgress = clipProgress;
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
        study.stage1CameraFov = cameraH.fov;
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
        study.stage1CameraRollDeg = THREE.MathUtils.radToDeg(Math.atan2(
          _forward.x * _up.z - _forward.z * _up.x, _up.y));
        study.stage1SwayX = swayX;
        study.stage1SwayY = swayY;
        rippleUniforms.uRippleTime.value += dt;
        updateStep5(dt);
        rendererH.render(sceneH, cameraH);
        // Restore pre-sway camera (Zero Yk.restore()).
        cameraH.position.copy(_savedPos);
        cameraH.quaternion.copy(_savedQuat);
      },
    };
  })();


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
  const stage1BgFg = (() => {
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
        study.stage1GardenReady = true;
        study.loaded.push('gardenGodrays');
      }).catch((e: unknown) => {
        study.failed.push('gardenGodrays');
        fail('garden-godrays.ktx2: ' + String(e));
      });
    }
    return {
      show() { shown = true; },
      hide() { shown = false; },
      setProgress(t: number) {
        progressT = t;
        shared.uT.value = t;
        study.stage1GardenProgress = Math.min(1, Math.max(0, (t - 0.55) / 0.1));
        study.stage1GodRaysOpacity = Math.min(1, Math.max(0, (t - 0.3) / 0.7)) * 12; // LIGHT FIX: Zero x12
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
  })();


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
  const stage2Hands = (() => {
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
    const fgShardMeshes: THREE.Mesh[] = [];
    const bgShardMeshes: THREE.Mesh[] = [];
    const overlayMeshes: THREE.Mesh[] = [];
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
    };
    const compScene = new THREE.Scene();
    compScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      uniforms: compUniforms, depthTest: false, depthWrite: false,
      vertexShader: QUAD_VERT,
      fragmentShader: [
        'precision highp float; varying vec2 vUv;',
        'uniform sampler2D tLive; uniform sampler2D tMask;',
        'uniform sampler2D tFrost; uniform sampler2D tNoise;',
        'uniform vec2 uNoiseOffset; uniform vec2 uTexel;',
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
        '  float vig = clamp(radial * mix(1.0, 0.03, vUv.y) * mix(0.35, 1.0, abs(pp.x)), 0.0, 1.0);',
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
        '  lin += (n - 0.5) * 0.04;',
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
      liveRT.setSize(w, h); maskRT.setSize(w, h);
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
      study.stage2ClipProgress = p;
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
                  size: number; dx?: number; spin?: number };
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
      const OVER: { region: number; shard: number; size: number; dx?: number; spin?: number }[] = [
        { region: 0, shard: 1, size: .036, dx: -.05, spin: 30 },
        { region: 1, shard: 2, size: .072 },
        { region: 2, shard: 3, size: .0675, dx: -.1 },
        { region: 3, shard: 4, size: .08, spin: 20 },
        { region: 4, shard: 5, size: .054 },
        { region: 5, shard: 6, size: .096 },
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
          overlay: f ? { region: REGIONS[f.region], size: f.size, dx: f.dx, spin: f.spin } : undefined,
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
            (isFg ? fgShardMeshes : bgShardMeshes).push(mesh);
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
            (cfg.overlay.dx || 0) * cfg.overlay.size * aspect, 0, 0.02);
          plane.renderOrder = 4;
          overlayMeshes.push(plane);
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
      study.stage2ShardsVisible = shardInsts.length > 0;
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
          study.stage2HandsError = 'human_hands.ktx2: ' + String(err);
          study.failed.push('stage2HumanHandsTex');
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
          study.failed.push('stage2SpcTex');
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
        study.stage2HandsReady = true;
        study.loaded.push('stage2Hands');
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
        const setShardVis = (fg: boolean, bg: boolean, over: boolean) => {
          for (const m of fgShardMeshes) m.visible = fg;
          for (const m of bgShardMeshes) m.visible = bg;
          for (const m of overlayMeshes) m.visible = over;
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
        // 2. Normal mask: hand occluder depth, bg proxies, fg proxies.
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
        // 3. Composite: glass refraction -> vignette -> noise.
        if (!reduced) {
          const frame = Math.floor(performance.now() / 1000 * 60);
          compUniforms.uNoiseOffset.value.set(
            (frame * 0.7548776662) % 1, (frame * 0.5698402909) % 1);
          study.stage2NoiseOffset = [
            compUniforms.uNoiseOffset.value.x,
            compUniforms.uNoiseOffset.value.y];
        }
        rendererH.setRenderTarget(null);
        rendererH.autoClear = true;
        rendererH.setClearColor(0x000000, 0);
        rendererH.render(compScene, quadCam);
        // 4. Stat overlays after composite (depth off).
        rendererH.autoClear = false;
        rendererH.clearDepth();
        setShardVis(false, false, true);
        rendererH.render(sceneH, cameraH);
        setShardVis(true, true, true);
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
  })();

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
            float centreY = mix(mix(0.40, 0.68, p), 0.78, q);
            float sigma = mix(mix(0.32, 0.14, p), 0.08, q);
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
            float nAlpha = abs(d) * (0.42 + vig * 0.35) * nStrength;
            vec3 nCol = d > 0.0 ? vec3(1.0) : vec3(0.0);
            float alpha = vig + nAlpha * (1.0 - vig);
            vec3 col = mix(nCol, vec3(0.0), vig / max(alpha, 0.001));
            gl_FragColor = vec4(col, alpha);
          }`,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matFx);
      quad.frustumCulled = false;
      sceneFx.add(quad);
      study.stage3FxReady = true;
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
          const t = study.stage3Progress || 0;
          m.uniforms.uVigProgress.value = t;
          const p = Math.min(1, Math.max(0, t / 0.55));
          const sp = p * p * (3 - 2 * p);
          study.stage3Vig = {
            t, p: sp,
            centreY: 0.40 + 0.28 * sp,
            sigma: 0.32 - 0.18 * sp,
          };
          const ss = (a: number, b: number, v: number) => {
            const x = Math.min(1, Math.max(0, (v - a) / (b - a)));
            return x * x * (3 - 2 * x);
          };
          const paperSec = ss(0.32, 0.42, t) * (1 - ss(0.82, 0.92, t));
          study.stage3NoiseStrength =
            (1 - 0.62 * paperSec) * (1 - ss(0.85, 0.95, t))
            + 0.72 * ss(0.85, 0.95, t);
        }
        if (m && !stage1Reduced()) {
          const frame = Math.floor(performance.now() / 1000 * 60);
          m.uniforms.uNoiseOffset.value.set(
            (frame * 0.7548776662) % 1, (frame * 0.5698402909) % 1);
          study.stage3NoiseOffset = [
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
      const [moneyTex, certTex, matcapTex, handTex] = await Promise.all([
        ktx2.loadAsync(`${BASE}/atlases/leather-money-shreds.ktx2`).catch((e) => { fail('stage3 money atlas: ' + String(e)); return null; }),
        ktx2.loadAsync(`${BASE}/atlases/board-certificates.ktx2`).catch((e) => { fail('stage3 cert atlas: ' + String(e)); return null; }),
        texLoader3.loadAsync(`${BASE}/textures/matcap-certificate.webp`).catch(() => null),
        texLoader3.loadAsync(`${BASE}/textures/stage3_money-hand.webp`).catch(() => null),
      ]);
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
        const region = [...CERT_REGIONS[i % 8], 658, 512];
        const seed = Math.random();
        const mat = shredMat(certTex, region, 10, 0.015 + Math.random() * 0.01, seed);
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
        const mat = shredMat(moneyTex, region, 0, 0.012 + Math.random() * 0.008, seed);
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
      study.stage3Ready = true;
      study.loaded.push('stage3');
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
        study.stage3CamBaseZ = 0;
      } else {
        camera3.quaternion.copy(qA).slerp(qB, flip);
        const baseZ = 2 + a * 90;
        study.stage3CamBaseZ = baseZ;
        camera3.position.set(0, 0, baseZ - holdZoom * 1.5 + gateT * 10);
      }
      study.stage3CruiseO = o;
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
      study.stage3CertOpacity = fade;
      study.stage3ShredProgress = shredP;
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
      study.stage3TunnelReveal = reveal;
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
      study.stage3Tunnel = {
        radius: tunnelRadius, entranceZ, camZ: camera3.position.z,
        dist: entranceZ - camera3.position.z,
        capWorldZ: camera3.position.z + holdZoom * 1.5 + 11,
        ndcX: proj.x, ndcY: proj.y,
        diamFracH: entranceZ - camera3.position.z > 0.05
          ? (2 * tunnelRadius) / (2 * (entranceZ - camera3.position.z) * Math.tan(THREE.MathUtils.degToRad(camera3.fov / 2)))
          : 1.5, // camera inside the mouth: walls fill the frame
      };
      study.stage3CameraZ = camera3.position.z;
      study.stage3Burn = bills[0] ? (bills[0].mat.uniforms.uBurn.value as number) : 0;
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
  // frost.webp was already in the study set; frost_normal.webp was missing
  // until step 1 (see study/zero-assets/INVENTORY.md).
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
        study.loaded.push('loaderHand');
        // STEP 2: the fingertip IS the GLB origin (projection proof in the
        // header comment), so the anchor offset is zero — the pivot sits
        // exactly on the model origin, like the original vO code.
        loaderHand.setFingertipOffset(new THREE.Vector3(0, 0, 0));
        loaderHand.markReady();
      } catch (err) {
        study.failed.push('loaderHand');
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
      study.failed.push('stage1Hands');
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
      study.failed.push('stage2Hands');
      study.stage2HandsError = String(err);
      fail('model stage2Hands: ' + String(err));
    }
  })();
  void (async () => {
    try { await stage3Scene.load(); }
    catch (err) { study.failed.push('stage3'); fail('model stage3: ' + String(err)); }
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
  // 2026-12-07, ~/workspace/zero-study/CURSOR_REA.md). Two NO-LAG layers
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
        study.hoverLensIntensity = v;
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
    if (!cursorEl || study.cursorState === name) return;
    const cell = CURSOR_CELLS[name] ?? CURSOR_CELLS.arrow;
    cursorEl.style.backgroundPosition = `${-cell[0] * 56}px ${-cell[1] * 56}px`;
    study.cursorState = name;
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
    study.gate0to1 = t;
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
    if (study.scrollHeld || gate0to1Active) e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    if (study.scrollHeld || gate0to1Active) e.preventDefault();
  }, { passive: false });
  function resetIceUniforms() {
    const u = frost.material.uniforms;
    u.uWhiteout.value = 0;
    u.uTrailWhite.value = 0;
    u.uMelt.value = 0;
    u.uCenterWhite.value = 0;
    study.frostActive = false;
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
      '    gl_FragColor = vec4(c.rgb * c.a, c.a);',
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
      '  float luma = dot(rgb, vec3(0.299, 0.587, 0.114));',
      '  rgb = mix(vec3(luma), rgb, 1.0 + 3.0 * flare) * (1.0 + 0.25 * flare);',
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
    // Sprite aspect from the atlas rect; random noise seed per run.
    gl.uniform1f(uAspect, aspect);
    gl.uniform2f(uNoiseSeed, Math.random() * 100, Math.random() * 100);
    // LOW tier in Zero skips the blur only; reduced motion is instant
    // (progress 1, plain texture) so it never sees the blur either.
    gl.uniform1f(uMaxBlur, 6);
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
    '/underflow-study/atlases/you-believed.png',
  );

  function applyBelievedProgress(p: number) {
    study.believedProgress = p;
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
      baseScale: 0.231, aspect: 837 / 512, anchor: 'top-left',
      wrap: collegeWrap,
      img: $('#zs-sprite-college-img') as HTMLImageElement | null,
      sprite: null, progress: 0, state: 'hidden', tween: null,
    },
    {
      key: 'landYou', appearAt: 0.33, disappearAt: 0.63,
      baseScale: 0.139, aspect: 386 / 279, anchor: 'bottom-right',
      wrap: landYouWrap,
      img: $('#zs-sprite-land-you-img') as HTMLImageElement | null,
      sprite: null, progress: 0, state: 'hidden', tween: null,
    },
    {
      key: 'aJob', appearAt: 0.64, disappearAt: 0.95,
      baseScale: 0.133, aspect: 837 / 471, anchor: 'centre',
      wrap: aJobWrap,
      img: $('#zs-sprite-a-job-img') as HTMLImageElement | null,
      sprite: null, progress: 0, state: 'hidden', tween: null,
    },
  ];
  for (const sp of stage1TextSprites) {
    const canvas = sp.wrap?.querySelector('canvas') as HTMLCanvasElement | null;
    sp.sprite = makeTextSprite(canvas, sp.img, sp.wrap, sp.aspect, sp.img?.src ?? '');
  }
  function applyStage1SpriteProgress(sp: Stage1TextSprite, p: number) {
    sp.progress = p;
    if (sp.key === 'college') study.collegeProgress = p;
    else if (sp.key === 'landYou') study.landYouProgress = p;
    else study.aJobProgress = p;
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
    (p) => { study.butProgress = p; });
  const bullshitSprite = makeGateSprite(
    '#zs-sprite-bullshit', '#zs-sprite-bullshit-img', 0.4, 1418 / 557,
    (p) => { study.bullshitProgress = p; });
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
    const from = study.believedProgress;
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
    study.stage1Progress = t;
    if (t >= 0.02 && (believedState === 'in' || believedState === 'entering')) {
      tweenBelieved(0, 0.3, smoothstepEase);
    } else if (t < 0.02 && (believedState === 'out' || believedState === 'exiting')) {
      // Re-appear: 4s expo.out from 0 (REA); from a partial exit,
      // scale the duration so it does not drag through the tail.
      tweenBelieved(1, Math.max(0.3, 4 * (1 - study.believedProgress)), 'expo.out');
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
    if (study.segment === 'stage3') { stage3AddDelta(units); return; }
    if (study.segment === 'stage2') { stage2AddDelta(units); return; }
    if (!study.stage1Active || study.scrollHeld) return;
    // Step 7: no scroll input while holding; at the completed
    // boundary scroll down does nothing, scroll up resets the
    // hold (animated reverse) and then reverses the stage.
    if (study.tapHoldHolding) return;
    if (study.tapHoldComplete) {
      if (units >= 0) return;
      resetTapHold(false);
    }
    noteChromeScrollInput(); // step 6: SCROLL prompt idle reset
    const len = stage1Length();
    stage1TargetPos = Math.min(len, Math.max(0, stage1TargetPos + units));
    study.stage1Target = stage1TargetPos / len;
    if (stage1Reduced()) {
      stage1Pos = stage1TargetPos;
      updateStage1(stage1Pos / len);
    }
  }
  function stage1Tick(ts: number) {
    if (!study.stage1Active) { stage1Raf = 0; return; }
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
    if (Math.abs(t - study.stage1Progress) > 1e-6) updateStage1(t);
  }
  function activateStage1Scroll() {
    if (study.stage1Active) return;
    study.segment = 'stage1';
    study.stage1Active = true;
    stage1Pos = 0;
    stage1TargetPos = 0;
    study.stage1Progress = 0;
    study.stage1Target = 0;
    stage1LastTs = 0;
    if (!stage1Raf) stage1Raf = requestAnimationFrame(stage1Tick);
  }
  // Wheel: delta normalized (line/page modes), clamped +-500, x35.
  // preventDefault while active: virtual scroll, no native page move,
  // no overscroll bounce. Inactive before believed enter / during
  // the 1s hold, where the existing hold handlers already swallow.
  window.addEventListener('wheel', (e) => {
    if (!study.stage1Active && !study.stage2Active && !study.stage3Active) return;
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
    if ((study.stage1Active || study.stage2Active || study.stage3Active) && e.touches.length === 1) {
      stage1TouchY = e.touches[0].clientY;
    }
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if ((!study.stage1Active && !study.stage2Active && !study.stage3Active) || stage1TouchY === null || e.touches.length !== 1) return;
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
    if ((!study.stage1Active && !study.stage2Active && !study.stage3Active) || study.scrollHeld) return;
    const len = study.segment === 'stage3' ? stage3Length() : study.segment === 'stage2' ? stage2Length() : stage1Length();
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


  // ---- -100 BZ STEP 6: chrome (ruler / navbar / Join Beta /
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
  const bottomEl = $('#zs-bottom');
  const betaBarEl = $('#zs-beta-bar');
  const betaBtnEl = $('#zs-beta');
  const betaFormEl = $('#zs-beta-form') as HTMLFormElement | null;
  const betaBackEl = $('#zs-beta-back');
  const betaNoteTextEl = $('#zs-beta-note-text');
  const menuBtnEl = $('#zs-menu-btn');
  const menuPanelEl = $('#zs-menu');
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
    study.rulerBz = bz;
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
    if (t >= 0.02 && study.scrollPromptShown) hideScrollPrompt();
  }
  // SCROLL idle controller (REA KO): show after 3s with no scroll
  // input, only while still at the You Believed beat (t < .02);
  // any scroll input hides it and resets the timer.
  let scrollPromptTimer: ReturnType<typeof setTimeout> | null = null;
  function hideScrollPrompt() {
    if (!scrollPromptEl || !study.scrollPromptShown) return;
    study.scrollPromptShown = false;
    gsap.to(scrollPromptEl, {
      autoAlpha: 0, duration: 0.25, ease: 'power2.in',
    });
  }
  function scheduleScrollPrompt() {
    if (scrollPromptTimer) clearTimeout(scrollPromptTimer);
    scrollPromptTimer = setTimeout(() => {
      if (!study.chromeShown || study.stage1Progress >= 0.02) return;
      study.scrollPromptShown = true;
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
    if (!chromeEl || study.chromeShown) return;
    study.chromeShown = true;
    chromeEl.classList.add('show');
    chromeEl.setAttribute('aria-hidden', 'false');
    updateChrome(study.stage1Progress);
    const reduced = instant || stage1Reduced();
    if (reduced) {
      gsap.set([hudLeftEl, bottomEl], { autoAlpha: 1, y: 0 });
      gsap.set([rulerEl, rulerMobileEl], { autoAlpha: 1 });
    } else {
      // Navbar slide y -28 -> 0, .6s back.out(1.5), stagger .1
      // (left group; XP pill is the right group, its own fade +
      // count stagger +0.55s in showBelieved). Bottom bar rises
      // y 40 -> 0, .35s power2.out (REA waitlist show). Ruler
      // fades .6s delay .5s power2.out (REA verbatim).
      gsap.fromTo(hudLeftEl, { y: -28, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.6, ease: 'back.out(1.5)', clearProps: 'transform' });
      gsap.fromTo(bottomEl, { y: 40, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.35, delay: 0.1, ease: 'power2.out' });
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
          if (study.segment === 'stage2') { reverseGate1to2(0); return; }
          if (!study.stage1Active) return;
          stage1TargetPos = 0;
          study.stage1Target = 0;
          noteChromeScrollInput();
        } else if (btn.dataset.stage === 'stage2' && study.stage2Active) {
          stage2TargetPos = 0;
          study.stage2Target = 0;
        } else if (btn.dataset.stage === 'stage3' && study.stage3Active) {
          window.dispatchEvent(new CustomEvent('zs-stage3-home'));
        } else if (btn.dataset.stage === 'stage2' && study.stage3Active) {
          window.dispatchEvent(new CustomEvent('zs-stage3-reverse'));
        }
      });
    });
  // Join Beta expand/collapse (collapsed code form <-> expanded
  // email form, visual REA). Non-functional: submit sends nothing.
  betaBtnEl?.addEventListener('click', () => {
    betaBarEl?.classList.add('expanded');
    if (betaBtnEl) betaBtnEl.style.display = 'none';
    if (betaFormEl) {
      betaFormEl.hidden = false;
      betaFormEl.querySelector('input')?.focus();
    }
  });
  betaBackEl?.addEventListener('click', () => {
    betaBarEl?.classList.remove('expanded');
    if (betaFormEl) betaFormEl.hidden = true;
    if (betaBtnEl) betaBtnEl.style.display = '';
  });
  betaFormEl?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (betaNoteTextEl) betaNoteTextEl.textContent = 'Study only — nothing was sent anywhere.';
  });
  $('#zs-beta-start')?.addEventListener('click', () => {
    betaBtnEl?.click();
  });
  $('#zs-beta-logo')?.addEventListener('click', () => {
    // Study clone: logo navigates nowhere (Zero: learnwithzero.com).
  });
  menuBtnEl?.addEventListener('click', () => {
    if (!menuPanelEl) return;
    const open = menuPanelEl.hidden;
    menuPanelEl.hidden = !open;
    menuBtnEl.setAttribute('aria-expanded', String(open));
  });
  menuPanelEl?.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (menuPanelEl) menuPanelEl.hidden = true;
      menuBtnEl?.setAttribute('aria-expanded', 'false');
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
    study.tapHoldProgress = v;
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
    if (tapHoldBtn) tapHoldBtn.setAttribute('aria-pressed', String(study.tapHoldHolding || v >= 1));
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
    if (!study.tapHoldShown || study.tapHoldComplete || study.tapHoldHolding) return;
    study.tapHoldHolding = true;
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
      study.tapHoldHolding = false;
      study.tapHoldComplete = true;
      tapHoldBtn?.classList.add('complete');
      // Ripple phase done (clip 1): shatter phase / gate1to2.
      startGate1to2();
    });
  }
  function endTapHold() {
    if (!study.tapHoldHolding || study.tapHoldComplete) return;
    study.tapHoldHolding = false;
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
    study.tapHoldHolding = false;
    study.tapHoldComplete = false;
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
    study.tapHoldShown = false;
    study.tapHoldHolding = false;
    study.tapHoldComplete = false;
    tapHoldObj.p = 0;
    tapHoldRingObj.r = 0;
    study.tapHoldProgress = 0;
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
    if (t >= 0.95 && !study.tapHoldShown) {
      study.tapHoldShown = true;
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
    } else if (t < 0.90 && study.tapHoldShown) {
      study.tapHoldShown = false;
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
    study.gate1to2 = v;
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
    study.stage2ShatterProgress = Math.min(s * 1.2, 1);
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
      study.stage2Intro = 3;
      stage2IntroActive = false;
      study.scrollHeld = false;
      updateStage2(0);
      return;
    }
    // -75 is established (red curtain, raised hand, ruler -75,
    // XP counting) BEFORE any text: But dissolves in, holds,
    // dissolves out, headline replaces it. Scroll held for the
    // intro so the beat cannot be scrolled past mid-sentence.
    stage2IntroActive = true;
    study.scrollHeld = true;
    study.stage2Intro = 0;
    stage2IntroTl = gsap.timeline({
      onComplete: () => {
        stage2IntroActive = false;
        study.stage2Intro = 3;
        study.scrollHeld = false;
        updateStage2(study.stage2Progress);
      },
    });
    stage2IntroTl
      .call(() => { study.stage2Intro = 1; setGateSpriteWindow(butSprite, true, 0.55); }, undefined, 0.12)
      .call(() => { setGateSpriteWindow(butSprite, false, 0.3); }, undefined, 1.25)
      .call(() => { study.stage2Intro = 2; setGateSpriteWindow(bullshitSprite, true, 0.85); }, undefined, 1.35)
      .to({}, { duration: 0.01 }, 2.2);
  }
  function enterStage2() {
    study.segment = 'stage2';
    study.stage1Active = false;
    study.stage2Active = true;
    study.stage2Progress = 0;
    study.stage2Target = 0;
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
    study.stage2Intro = 3;
    stage2IntroActive = false;
    study.scrollHeld = false;
    updateStage2(0); // headline t0 window, scroll live
    if (!stage2Raf) stage2Raf = requestAnimationFrame(stage2Tick);
  }
  function startGate1to2() {
    if (study.segment === 'gate1to2' || study.segment === 'stage2') return;
    study.segment = 'gate1to2';
    study.scrollHeld = true;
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
      study.scrollHeld = false;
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
        study.scrollHeld = false;
        enterStage2();
      },
    });
  }
  // Reverse: stage2 t=0 scroll up -> gate runs backwards
  // (shatter scrub + crossfade reverse, hand scrub back to 0),
  // landing on stage1 t=1 with TAP HOLD reset for re-hold.
  function reverseGate1to2(thenTarget?: number) {
    if (study.segment !== 'stage2') return;
    study.segment = 'gate1to2';
    gateForward = false;
    study.stage2Active = false;
    study.scrollHeld = true;
    stage2IntroTl?.kill();
    stage2IntroActive = false;
    study.stage2Intro = 0;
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
      study.gate1to2 = 0;
      gateObj.o = 0;
      gateHandElapsed = 0;
      study.segment = 'stage1';
      study.stage1Active = true;
      study.scrollHeld = false;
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
      updateStage1(study.stage1Progress);
      if (thenTarget !== undefined) {
        stage1TargetPos = thenTarget;
        study.stage1Target = thenTarget / stage1Length();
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
    study.stage2Progress = t;
    stage2Hooks.setProgress(t);
    // Headline window t in [0,.2) (bundle disappearAt .2).
    if (!stage2IntroActive) setGateSpriteWindow(bullshitSprite, t < 0.2, t < 0.2 ? 0.85 : 0.3);
    // Bg end crossfade hv(t,.93,1) to stage2Background2.
    if (stage2Bg2) {
      stage2Bg2.style.opacity = String(hv(t, 0.93, 1));
    }
    updateChrome(t, 1);
    // advanceAtEnd .99: straight into stage3, no gate2to3.
    if (t >= 0.99 && study.segment === 'stage2') enterStage3();
  }
  function stage2AddDelta(units: number) {
    if (!study.stage2Active || study.scrollHeld) return;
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
    study.stage2Target = stage2TargetPos / len;
    if (stage1Reduced()) {
      stage2Pos = stage2TargetPos;
      updateStage2(stage2Pos / len);
    }
  }
  function stage2Tick(ts: number) {
    if (!study.stage2Active) { stage2Raf = 0; return; }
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
    if (Math.abs(t - study.stage2Progress) > 1e-6) updateStage2(t);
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
          study.stage3SpriteProgress[i] = p;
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
    if (study.segment === 'stage3' || study.segment === 'gate3to4') return;
    study.segment = 'stage3';
    study.stage2Active = false;
    study.stage3Active = true;
    study.stage3Progress = 0;
    study.stage3Target = 0;
    stage3Pos = 0; stage3TargetPos = 0; stage3LastTs = 0;
    stage3HoldComplete = false; stage3GateDone = false;
    study.gate3to4 = 0;
    stage3Scene.setGate(0);
    stage3Scene.setHoldZoom(0);
    if (stage3WhiteoutEl) stage3WhiteoutEl.style.opacity = '0';
    // Deferred stage2 teardown (Zero deferPreviousTeardown).
    hideStage2Section();
    resetGateSprite(butSprite);
    resetGateSprite(bullshitSprite);
    showStage3Section();
    if (stage3El) stage3El.style.opacity = '1';
    animateXpTo(300); // XP +100 stage3 enter (total 300)
    updateStage3(0);
    if (!stage3Raf) stage3Raf = requestAnimationFrame(stage3Tick);
  }
  function reverseToStage2() {
    if (study.segment !== 'stage3') return;
    study.segment = 'stage2';
    study.stage3Active = false;
    study.stage2Active = true;
    hideStage3Section();
    showStage2Section();
    if (stage2El) stage2El.style.opacity = '1';
    // Land just before advance threshold so scroll down re-enters.
    const len = stage2Length();
    stage2Pos = len * 0.97; stage2TargetPos = len * 0.97;
    study.stage2Target = 0.97;
    updateStage2(0.97);
    if (!stage2Raf) stage2Raf = requestAnimationFrame(stage2Tick);
  }
  window.addEventListener('zs-stage3-home', () => {
    stage3TargetPos = 0; study.stage3Target = 0;
  });
  window.addEventListener('zs-stage3-reverse', () => reverseToStage2());
  function updateStage3(t: number) {
    study.stage3Progress = t;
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
      study.stage3BgMix = mix;
      study.stage3BgDark = dark;
    }
    updateChrome(t, 2);
    updateStage3Hold(t);
  }
  function stage3AddDelta(units: number) {
    if (!study.stage3Active || study.scrollHeld) return;
    if (stage3HoldHolding) return;
    if (stage3HoldComplete || stage3GateDone) {
      if (units >= 0) return;
      // Scroll up from gate end state reverses cleanly.
      stage3GateDone = false;
      stage3HoldComplete = false;
      study.gate3to4 = 0;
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
    study.stage3Target = stage3TargetPos / len;
    if (stage1Reduced()) {
      stage3Pos = stage3TargetPos;
      updateStage3(stage3Pos / len);
    }
  }
  function stage3Tick(ts: number) {
    if (!study.stage3Active) { stage3Raf = 0; return; }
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
    if (Math.abs(t - study.stage3Progress) > 1e-6) updateStage3(t);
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
    study.stage3HoldProgress = v;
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
    study.stage3HoldShown = false;
    if (tapHold3El) {
      tapHold3El.setAttribute('aria-hidden', 'true');
      gsap.set(tapHold3El, { autoAlpha: 0, xPercent: -50, yPercent: -50 });
    }
    if (tapHold3Btn) tapHold3Btn.tabIndex = -1;
  }
  function updateStage3Hold(t: number) {
    if (stage3GateDone) return;
    if (t >= 0.95 && !study.stage3HoldShown) {
      study.stage3HoldShown = true;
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
    } else if (t < 0.90 && study.stage3HoldShown) {
      study.stage3HoldShown = false;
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
    if (!study.stage3HoldShown || stage3HoldComplete || stage3HoldHolding) return;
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
  function startGate3to4() {
    if (study.segment === 'gate3to4') return;
    study.segment = 'gate3to4';
    study.scrollHeld = true;
    resetStage3Sprites();
    if (tapHold3El) gsap.to(tapHold3El, { autoAlpha: 0, duration: 0.3, ease: 'power2.in' });
    const apply = (g: number) => {
      study.gate3to4 = g;
      stage3Scene.setGate(g);
      if (stage3WhiteoutEl) stage3WhiteoutEl.style.opacity = String(hv(g, 0.85, 1));
    };
    if (stage1Reduced()) {
      apply(1);
      study.scrollHeld = false;
      study.segment = 'stage3';
      stage3GateDone = true;
      return;
    }
    const obj = { g: 0 };
    gsap.to(obj, {
      g: 1, duration: 3, ease: 'none',
      onUpdate: () => apply(obj.g),
      onComplete: () => {
        apply(1);
        study.scrollHeld = false;
        study.segment = 'stage3';
        stage3GateDone = true;
      },
    });
  }

  function showBelieved(instant: boolean) {
    if (!believedEl) return;
    believedEl.classList.add('show');
    believedEl.setAttribute('aria-hidden', 'false');
    study.believedShown = true;
    study.loaderPhase = 'believed';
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
    study.scrollHeld = true;
    gsap.delayedCall(1, () => {
      study.scrollHeld = false;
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
    study.gate0to1 = 1;
    study.gate0to1Done = true;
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
      study.gate0to1 = 1;
      study.gate0to1Done = true;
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

  // ---- XP + audio (study assets, local only). AUDIO stays disabled
  // (AUDIO_ENABLED=false); nothing plays.
  const xpSfx = new Audio(`${BASE}/audio/fx_xp-topup.mp3`);
  let ambAudio: HTMLAudioElement | null = null;
  let audioOn = false;
  function awardXp(value: number, sfx = true) {
    if (value <= study.xp) return;
    study.xp = value;
    if (sfx) playAudio(xpSfx);
  }
  // XP ANIMATION: count-up 0 -> 100 over 2s, power2.out, ending exactly
  // at 100 (REA §9.1 — the REA value; the earlier 1s build was wrong).
  // Zero's browser REA saw the pill counting 96 -> 100 in successive
  // frames because power2.out decelerates hard at the end, so the count
  // spends most of the 2s in the 90s — it is a 0 -> 100 count over 2s,
  // not a 96 -> 100 count. study.xp tracks the displayed value during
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
    if (!xpPillEl || value <= study.xp && xpAnimated) return;
    const first = !xpAnimated;
    xpAnimated = true;
    study.xpShown = true;
    xpPillEl.classList.add('show');
    xpPillEl.setAttribute('aria-hidden', 'false');
    playAudio(xpSfx);
    const render = (n: number) => {
      const v = Math.round(n);
      if (xpPillValue) xpPillValue.textContent = String(v);
      study.xp = v;
    };
    xpTween?.kill();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(xpPillEl, { autoAlpha: 1 });
      render(value);
      return;
    }
    const counter = { v: first ? 0 : study.xp };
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
        study.gateDone = true;
        study.loaderPhase = 'transition';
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
        study.blankShown = false;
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
  study.loaderPhase = 'transition';
  hudLoading?.classList.add('zs-off');
  const transitionTl = gsap.timeline();
  transitionTl.to(loaderNumber, {
    _transitionT: 1, duration: 1, ease: 'power2.inOut',
    onUpdate: () => loaderNumber.redraw(),
    onComplete: () => {
      if (!study.gateDone) {
        showGate();
        // STEP 2: the hand rises in as the gate opens (y -3 -> 0, .9s).
        loaderHand.enter();
        study.gateReady = true;
        study.loaderPhase = 'gate';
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
  if (el) el.textContent = 'Failed to start the study scene: ' + String(e);
});
