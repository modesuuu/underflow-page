import * as THREE from 'three';
import gsap from 'gsap';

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

export class FrostingPass {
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
