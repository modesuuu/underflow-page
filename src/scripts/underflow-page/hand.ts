import * as THREE from 'three';
import gsap from 'gsap';
import { pageState } from './shared';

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
export function findTopVertex(group: THREE.Group): THREE.Vector3 {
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

export class LoaderHand {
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
    pageState.handReady = true;
  }

  // Place the model group so the fingertip lands exactly on the pivot
  // origin. For the real model the fingertip is the GLB origin, so the
  // offset is (0,0,0); the placeholder capsule passes its top vertex.
  setFingertipOffset(v: THREE.Vector3) {
    this._group.position.copy(v).negate();
    pageState.handFingertip = [v.x, v.y, v.z];
  }

  // REA §5.1 enter(): rises from y -3 over 0.9s (power2.out), then the
  // hand is live. Called when the gate opens (after the loader timeline).
  enter() {
    if (this._entered) return;
    this._entered = true;
    pageState.handEntered = true;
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
    pageState.handPos = [this.pivot.position.x, this.pivot.position.y, this.pivot.position.z];
    pageState.handLean = this._lean;
  }
}

