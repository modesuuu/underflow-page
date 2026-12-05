// moment-hero.ts — Garcy Moment ring, adapted to Underflow.
// Vanilla rAF tick + CSS 3D (no Three.js). GSAP is used only for the
// hero-label entrance, per local-gsap.
// Ring math follows the REA'd garcy.studio moment.js verbatim in
// structure: radius, step, rise/assemble, drag yaw/tilt/pan, inertia.
import gsap from "gsap";

const stage = document.querySelector<HTMLElement>("#stage");
const scene = document.querySelector<HTMLElement>("#moment-hero");
const gallery = document.querySelector<HTMLElement>("#tornado-cards");
const headline = document.querySelector<HTMLElement>(".moment-title");
const pixels = document.querySelector<HTMLCanvasElement>(".headline-pixels");
const continueButton = document.querySelector<HTMLButtonElement>("#moment-continue");

if (!stage || !scene || !gallery || !headline || !pixels || !continueButton) {
  throw new Error("MomentHero: required hero elements missing");
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

type Item = {
  card: HTMLElement;
  index: number;
  scatter: number;
  spin: number;
};

const cards = Array.from(gallery.querySelectorAll<HTMLElement>(".tornado-card"));
const items: Item[] = cards.map((card, index) => ({
  card,
  index,
  scatter: Math.random() - 0.5,
  spin: (Math.random() - 0.5) * 110,
}));

let active = false;
let paused = reducedMotion.matches;
let formed = false;
let headlineComplete = false;
let headlineRun = 0;
let revealAnimation = 0;
let frame = 0;
let angle = 0;
let yaw = 0;
let targetYaw = 0;
let tilt = 0;
let targetTilt = 0;
let pan = 0;
let targetPan = 0;
let velocity = 0;
let flightTime = reducedMotion.matches ? 3600 : 0;
let flightSpeed = 1;
let dragging = false;
let pointer: number | null = null;
let lastPointerX = 0;
let lastPointerY = 0;
let last = 0;
let run = 0;

const canContinue = () => active && (formed || (headlineComplete && flightTime >= 3500));
function updateReady() {
  if (canContinue()) formed = true;
  continueButton.disabled = !formed;
}

function position() {
  const width = scene.clientWidth;
  const height = scene.clientHeight;
  const narrow = width < 600;
  const radius = Math.min(width * 0.38, 620);
  const step = narrow ? 48 : 65;
  const cardWidth = narrow
    ? clamp(width * 0.29, 106, 150)
    : clamp(width * 0.15, 145, 195);
  gallery.style.transform = `translate3d(0,${pan}px,0) rotateX(${tilt}deg)`;
  for (const { card, index, scatter, spin } of items) {
    const a = index * (narrow ? 52 : 30) + angle + yaw;
    const radians = (a * Math.PI) / 180;
    const depth = Math.cos(radians);
    const targetY = (index - (items.length - 1) / 2) * step;
    const time = flightTime - index * 38;
    const rise = reducedMotion.matches ? 1 : clamp(time / 1400, 0, 1);
    const assemble = reducedMotion.matches ? 1 : smooth(clamp((time - 950) / 1900, 0, 1));
    const lift = 1 - Math.pow(1 - rise, 3);
    const cloudX = scatter * width * 0.85;
    const cloudY = (index - (items.length - 1) / 2) * 27;
    const x = mix(cloudX, Math.sin(radians) * radius, assemble);
    const y = mix(height * 0.85 + index * 12, mix(cloudY, targetY, assemble), lift);
    const z = mix(-220, depth * radius, assemble);
    card.style.width = `${cardWidth}px`;
    card.style.height = `${cardWidth * 1.32}px`;
    card.style.opacity = String(clamp(rise * 3, 0, 1));
    card.style.transform = `translate(-50%,-50%) translate3d(${x}px,${y}px,${z}px) rotateY(${a * assemble}deg) rotateZ(${spin * (1 - assemble)}deg)`;
    // Depth light on the card itself (Garcy original): back-facing cards
    // show mirrored text — that is the intended look, left as-is.
    card.style.filter = `brightness(${0.4 + (depth + 1) * 0.22}) blur(${Math.max(0, -depth) * 1.2 * assemble}px)`;
  }
}

function tick(now: number) {
  if (!active || document.hidden) return;
  const delta = Math.min(now - last, 50);
  last = now;
  flightTime += delta * flightSpeed;
  if (!paused && !dragging) angle += delta * 0.006;
  if (!dragging && !paused) {
    targetYaw += (velocity * delta) / 16.67;
    velocity *= Math.pow(0.94, delta / 16.67);
  }
  const ease = 1 - Math.exp(-delta / 100);
  yaw = mix(yaw, targetYaw, ease);
  tilt = mix(tilt, targetTilt, ease);
  pan = mix(pan, targetPan, ease);
  position();
  updateReady();
  if (
    !paused ||
    flightTime < 3600 ||
    dragging ||
    Math.abs(targetYaw - yaw) > 0.02 ||
    Math.abs(targetPan - pan) > 0.1 ||
    Math.abs(targetTilt - tilt) > 0.02
  ) {
    frame = requestAnimationFrame(tick);
  }
}

function wake() {
  cancelAnimationFrame(frame);
  if (active && !document.hidden) {
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

// Headline pixel reveal: render the title lines at 2x on an offscreen
// canvas, sample alpha with getImageData, redraw as squares shrinking
// 8px -> 4px -> 2px over 1900ms, then flip the italic word in.
function revealHeadline() {
  const revealId = ++headlineRun;
  cancelAnimationFrame(revealAnimation);
  headline.classList.remove("text-ready", "for-ready");
  if (reducedMotion.matches) {
    headline.classList.add("text-ready", "for-ready");
    headlineComplete = true;
    updateReady();
    return;
  }
  const ctx = pixels.getContext("2d");
  const buffer = document.createElement("canvas");
  const box = headline.getBoundingClientRect();
  const bw = Math.max(2, Math.round(box.width * 2));
  const bh = Math.max(2, Math.round(box.height * 2));
  buffer.width = bw;
  buffer.height = bh;
  const b = buffer.getContext("2d");
  if (!ctx || !b) {
    headline.classList.add("text-ready", "for-ready");
    headlineComplete = true;
    updateReady();
    return;
  }
  b.fillStyle = "#e7e7e7";
  b.textBaseline = "alphabetic";
  headline.querySelectorAll<HTMLElement>(".moment-line").forEach((line) => {
    const rect = line.getBoundingClientRect();
    const style = getComputedStyle(line);
    b.font = `${style.fontWeight} ${parseFloat(style.fontSize) * 2}px ${style.fontFamily}`;
    const marker = document.createElement("span");
    marker.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    line.append(marker);
    const baseline = marker.getBoundingClientRect().top;
    marker.remove();
    const text = (line.textContent ?? "").toUpperCase();
    const width = b.measureText(text).width;
    b.fillText(text, (rect.left - box.left) * 2 + (rect.width * 2 - width) / 2, (baseline - box.top) * 2);
  });
  const source = b.getImageData(0, 0, bw, bh).data;
  pixels.width = bw;
  pixels.height = bh;
  const started = performance.now();
  const currentRun = run;
  function draw(now: number) {
    if (!active || currentRun !== run || revealId !== headlineRun) return;
    const p = Math.min(1, (now - started) / 1900);
    ctx!.clearRect(0, 0, bw, bh);
    const size = p < 0.3 ? 16 : p < 0.65 ? 8 : 4;
    for (let y = 0; y < bh; y += size) {
      for (let x = 0; x < bw; x += size) {
        const alpha = source[(y * bw + x) * 4 + 3];
        const noise = ((x * 17 + y * 31) % 101) / 101;
        if (alpha && noise < p) {
          ctx!.fillStyle = `rgba(231,231,231,${alpha / 255})`;
          ctx!.fillRect(x, y, size, size);
        }
      }
    }
    if (p < 1) {
      revealAnimation = requestAnimationFrame(draw);
    } else {
      headline.classList.add("text-ready");
      window.setTimeout(() => {
        if (active && currentRun === run && revealId === headlineRun) {
          headline.classList.add("for-ready");
          window.setTimeout(() => {
            if (active && currentRun === run && revealId === headlineRun) {
              headlineComplete = true;
              updateReady();
            }
          }, 850);
        }
      }, 1500);
    }
  }
  revealAnimation = requestAnimationFrame(draw);
}

function start() {
  active = true;
  formed = false;
  headlineComplete = false;
  continueButton.disabled = true;
  const currentRun = ++run;
  stage.dataset.phase = "next";
  void Promise.allSettled([
    document.fonts.load('600 28px "Restart Soft"'),
    document.fonts.load('600 italic 28px "Perfectly Nineties"'),
  ]).catch(() => undefined);
  flightTime = reducedMotion.matches ? 3600 : 0;
  last = performance.now();
  position();
  frame = requestAnimationFrame(tick);
  window.setTimeout(
    () => {
      if (active && currentRun === run) revealHeadline();
    },
    reducedMotion.matches ? 0 : 1300,
  );
}

// Drag + inertia (Garcy math, verbatim signs).
scene.addEventListener("pointerdown", (event) => {
  if (!active || event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
  dragging = true;
  pointer = event.pointerId;
  velocity = 0;
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
  scene.setPointerCapture(pointer);
  scene.classList.add("explored", "dragging");
  wake();
});
scene.addEventListener("pointermove", (event) => {
  if (!dragging || event.pointerId !== pointer) return;
  const dx = event.clientX - lastPointerX;
  const dy = event.clientY - lastPointerY;
  targetYaw += dx * 0.24;
  velocity = clamp(dx * 0.18, -4, 4);
  targetTilt = clamp(targetTilt - dy * 0.06, -16, 16);
  targetPan = clamp(targetPan + dy * 0.65, -scene.clientHeight * 0.3, scene.clientHeight * 0.3);
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
});
const release = () => {
  dragging = false;
  pointer = null;
  scene.classList.remove("dragging");
};
scene.addEventListener("pointerup", release);
scene.addEventListener("pointercancel", release);
scene.addEventListener("lostpointercapture", release);
scene.addEventListener("wheel", (event) => {
  if (!active || event.ctrlKey || Math.abs(event.deltaY) > Math.abs(event.deltaX)) return;
  event.preventDefault();
  event.stopPropagation();
  targetYaw += (event.deltaX + event.deltaY) * 0.1;
  scene.classList.add("explored");
  wake();
}, { passive: false });
scene.addEventListener("keydown", (event) => {
  if (!active) return;
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "ArrowLeft") targetYaw -= 24;
  if (event.key === "ArrowRight") targetYaw += 24;
  if (event.key === "ArrowUp") targetPan = clamp(targetPan + 70, -scene.clientHeight * 0.3, scene.clientHeight * 0.3);
  if (event.key === "ArrowDown") targetPan = clamp(targetPan - 70, -scene.clientHeight * 0.3, scene.clientHeight * 0.3);
  if (event.key === "Home") {
    targetYaw = 0;
    targetTilt = 0;
    targetPan = 0;
    velocity = 0;
  }
  scene.classList.add("explored");
  wake();
});

// Continue: hero only, no next section yet — give the ring a spin burst.
continueButton.addEventListener("click", () => {
  if (continueButton.disabled) return;
  flightSpeed = 3;
  window.setTimeout(() => {
    flightSpeed = 1;
  }, 900);
  wake();
});

reducedMotion.addEventListener("change", () => {
  paused = reducedMotion.matches;
  if (paused) cancelAnimationFrame(frame);
  else wake();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && active && !paused) wake();
});
window.addEventListener("resize", () => {
  if (active) position();
});

// GSAP entrance: hero label fades in; skipped under reduced motion.
if (!reducedMotion.matches) {
  gsap.from(".hero-label", { autoAlpha: 0, duration: 0.9, delay: 0.5, ease: "power2.out" });
}

start();
