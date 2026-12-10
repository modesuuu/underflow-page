import * as THREE from 'three';
import { pageState } from './shared';

// ---------------------------------------------------------------------------
// STEP 1 — loader + ice (Zero REA: ~/workspace/zero-pageState/LOADER_GATE_REA.md)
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

export function makeLoaderGradientTexture(): THREE.CanvasTexture {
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
export class LoaderNumber {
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

  loadLogo(src = '/underflow-page/brand/nav_logo_white.svg') {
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
