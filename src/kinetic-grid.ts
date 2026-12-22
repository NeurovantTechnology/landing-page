// Interactive background: a grid that warps toward the pointer and ripples on click.
// Adapted from the "kinetic grid" component; colours follow the site palette.
// Performance: the dot texture is painted once on its own canvas, the grid is only redrawn while the pointer
// is moving or a ripple is alive (then the loop stops), and lines/nodes are batched into a few paths.
import { getTier, reportFrame, subscribeTier } from "./perf-tier";

interface Ripple { x: number; y: number; radius: number; opacity: number; born: number }
type RGBA = { r: number; g: number; b: number; a: number };

const CELL_SIZE = 55;
const INFLUENCE_RADIUS = 260;
const MAX_WARP = 24;
const DOT_SPACING = 28;
const LERP_SPEED = 0.08;
const NODE_BASE_RADIUS = 1.8;
const NODE_ACTIVE_RADIUS = 3.2;
const LEVELS = 24; // colour/width steps between "calm" and "near the pointer"

const LINE_BASE: RGBA = { r: 204, g: 179, b: 241, a: 0.12 };
const LINE_ACTIVE: RGBA = { r: 139, g: 75, b: 232, a: 0.95 };
const NODE_BASE: RGBA = { r: 204, g: 179, b: 241, a: 0.22 };
const NODE_ACTIVE: RGBA = { r: 204, g: 179, b: 241, a: 1 };
const GLOW = "139,75,232";
const RIPPLE = "204,179,241";

const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpColor = (base: RGBA, active: RGBA, t: number) =>
  `rgba(${Math.round(lerpN(base.r, active.r, t))},${Math.round(lerpN(base.g, active.g, t))},${Math.round(lerpN(base.b, active.b, t))},${lerpN(base.a, active.a, t).toFixed(3)})`;
const smooth = (x: number) => x * x * (3 - 2 * x);

const LINE_STYLE = Array.from({ length: LEVELS + 1 }, (_, i) => lerpColor(LINE_BASE, LINE_ACTIVE, i / LEVELS));
const LINE_WIDTH = Array.from({ length: LEVELS + 1 }, (_, i) => lerpN(0.8, 1.5, i / LEVELS));
const NODE_STYLE = Array.from({ length: LEVELS + 1 }, (_, i) => lerpColor(NODE_BASE, NODE_ACTIVE, i / LEVELS));

function start() {
  const css = "position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none";
  const dotsCanvas = document.createElement("canvas");
  const canvas = document.createElement("canvas");
  for (const c of [dotsCanvas, canvas]) { c.setAttribute("aria-hidden", "true"); c.style.cssText = css; }
  document.body.prepend(canvas);
  document.body.prepend(dotsCanvas);
  const ctx = canvas.getContext("2d");
  const dctx = dotsCanvas.getContext("2d");
  if (!ctx || !dctx) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let mx = -9999, my = -9999, tx = -9999, ty = -9999;
  const ripples: Ripple[] = [];
  let W = 0, H = 0, raf = 0, last = 0, dirty = true;
  let cols = 0, rows = 0, bx = new Float32Array(0), by = new Float32Array(0), pin = new Float32Array(0);
  let px = new Float32Array(0), py = new Float32Array(0), prox = new Float32Array(0);

  const layout = () => {
    const low = getTier() === "low";
    const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 2);
    W = window.innerWidth; H = window.innerHeight;
    for (const [c, x] of [[canvas, ctx], [dotsCanvas, dctx]] as const) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // Static dot texture: painted once per size, never again.
    dctx.fillStyle = "rgba(204,179,241,0.06)";
    dctx.beginPath();
    for (let x = DOT_SPACING / 2; x < W; x += DOT_SPACING)
      for (let y = DOT_SPACING / 2; y < H; y += DOT_SPACING) dctx.rect(x - 0.7, y - 0.7, 1.4, 1.4);
    dctx.fill();

    const cell = low ? CELL_SIZE * 1.3 : CELL_SIZE;
    cols = Math.max(2, Math.ceil(W / cell)) + 1;
    rows = Math.max(2, Math.ceil(H / cell)) + 1;
    const n = cols * rows, cw = W / (cols - 1), ch = H / (rows - 1), edge = 1.5;
    bx = new Float32Array(n); by = new Float32Array(n); pin = new Float32Array(n);
    px = new Float32Array(n); py = new Float32Array(n); prox = new Float32Array(n);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        bx[i] = col * cw; by[i] = row * ch;
        const colPin = Math.min(col / edge, (cols - 1 - col) / edge, 1);
        const rowPin = Math.min(row / edge, (rows - 1 - row) / edge, 1);
        pin[i] = colPin * colPin * rowPin * rowPin;
      }
    }
    dirty = true;
  };

  // Moves every grid point toward the pointer and pushes it with ripples; edges stay pinned.
  const warpAll = () => {
    const R2 = INFLUENCE_RADIUS * INFLUENCE_RADIUS;
    for (let i = 0; i < cols * rows; i++) {
      const gx = bx[i], gy = by[i], p = pin[i];
      const dx = gx - mx, dy = gy - my, d2 = dx * dx + dy * dy;
      let rx = 0, ry = 0;
      for (const r of ripples) {
        const rdx = gx - r.x, rdy = gy - r.y;
        const diff = Math.hypot(rdx, rdy) - r.radius;
        if (Math.abs(diff) < 55) {
          const strength = (1 - Math.abs(diff) / 55) * r.opacity * 18 * p;
          const angle = Math.atan2(rdy, rdx), sign = diff < 0 ? -1 : 1;
          rx -= Math.cos(angle) * strength * sign;
          ry -= Math.sin(angle) * strength * sign;
        }
      }
      if (d2 < R2 && d2 > 0 && p > 0) {
        const dist = Math.sqrt(d2), t = dist / INFLUENCE_RADIUS;
        const amt = (1 - t) * (1 - t) * Math.min(1, dist / 60) * MAX_WARP * p;
        const angle = Math.atan2(dy, dx);
        px[i] = gx - Math.cos(angle) * amt + rx; py[i] = gy - Math.sin(angle) * amt + ry;
        prox[i] = Math.max(0, 1 - dist / INFLUENCE_RADIUS) * p;
      } else {
        px[i] = gx + rx; py[i] = gy + ry;
        prox[i] = d2 < R2 ? Math.max(0, 1 - Math.sqrt(d2) / INFLUENCE_RADIUS) * p : 0;
      }
    }
  };

  const level = (avgProx: number) => Math.round(smooth(avgProx) * LEVELS);

  function draw(now: number) {
    ctx!.clearRect(0, 0, W, H);

    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i], age = (now - r.born) / 1000;
      r.radius = Math.max(0, age * 400);
      r.opacity = Math.max(0, 1 - age * 1.2);
      if (r.opacity <= 0) ripples.splice(i, 1);
    }
    warpAll();

    // Lines: one path + one stroke per colour level instead of one per segment.
    const buckets: number[][] = Array.from({ length: LEVELS + 1 }, () => []);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const a = row * cols + col;
        if (col < cols - 1) buckets[level((prox[a] + prox[a + 1]) / 2)].push(a, a + 1);
        if (row < rows - 1) buckets[level((prox[a] + prox[a + cols]) / 2)].push(a, a + cols);
      }
    }
    for (let l = 0; l <= LEVELS; l++) {
      const b = buckets[l];
      if (!b.length) continue;
      ctx!.beginPath();
      for (let k = 0; k < b.length; k += 2) { ctx!.moveTo(px[b[k]], py[b[k]]); ctx!.lineTo(px[b[k + 1]], py[b[k + 1]]); }
      ctx!.strokeStyle = LINE_STYLE[l]; ctx!.lineWidth = LINE_WIDTH[l]; ctx!.stroke();
    }

    // Nodes: one path + one fill per colour level; glows only for the few nodes near the pointer.
    const glow = getTier() === "high";
    const nodeBuckets: number[][] = Array.from({ length: LEVELS + 1 }, () => []);
    for (let i = 0; i < cols * rows; i++) {
      const t = smooth(prox[i]);
      nodeBuckets[Math.round(t * LEVELS)].push(i);
      if (glow && t > 0.3) {
        const r = lerpN(NODE_BASE_RADIUS, NODE_ACTIVE_RADIUS, t), glowR = r + lerpN(0, 6, (t - 0.3) / 0.7);
        const grd = ctx!.createRadialGradient(px[i], py[i], r * 0.5, px[i], py[i], glowR);
        grd.addColorStop(0, `rgba(${GLOW},${(t * 0.45).toFixed(3)})`);
        grd.addColorStop(1, `rgba(${GLOW},0)`);
        ctx!.beginPath(); ctx!.arc(px[i], py[i], glowR, 0, Math.PI * 2); ctx!.fillStyle = grd; ctx!.fill();
      }
    }
    for (let l = 0; l <= LEVELS; l++) {
      const b = nodeBuckets[l];
      if (!b.length) continue;
      const r = lerpN(NODE_BASE_RADIUS, NODE_ACTIVE_RADIUS, l / LEVELS);
      ctx!.beginPath();
      for (const i of b) { ctx!.moveTo(px[i] + r, py[i]); ctx!.arc(px[i], py[i], r, 0, Math.PI * 2); }
      ctx!.fillStyle = NODE_STYLE[l]; ctx!.fill();
    }

    for (const r of ripples) {
      ctx!.beginPath(); ctx!.arc(r.x, r.y, Math.max(0, r.radius), 0, Math.PI * 2);
      ctx!.strokeStyle = `rgba(${RIPPLE},${(r.opacity * 0.3).toFixed(3)})`; ctx!.lineWidth = 1.5; ctx!.stroke();
    }
  }

  // The loop only exists while something is moving: pointer still easing, ripple alive, or a redraw owed.
  const frame = (now: number) => {
    raf = 0;
    if (last) reportFrame(now - last);
    last = now;
    mx = lerpN(mx, tx, LERP_SPEED); my = lerpN(my, ty, LERP_SPEED);
    const settling = Math.abs(tx - mx) > 0.15 || Math.abs(ty - my) > 0.15;
    if (!settling) { mx = tx; my = ty; }
    draw(now);
    dirty = false;
    if (settling || ripples.length) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const wake = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };

  layout();
  let resizeRaf = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { layout(); wake(); });
  });
  subscribeTier(() => { layout(); wake(); });
  draw(performance.now()); // calm grid, drawn once
  dirty = false;
  if (reduce) return; // static grid, no pointer effects

  window.addEventListener("mousemove", (e) => {
    // First move: start at the pointer so the grid doesn't sweep in from off-screen.
    if (mx === -9999) { mx = e.clientX; my = e.clientY; }
    tx = e.clientX; ty = e.clientY;
    wake();
  }, { passive: true });
  window.addEventListener("click", (e) => { ripples.push({ x: e.clientX, y: e.clientY, radius: 0, opacity: 1, born: performance.now() }); wake(); }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; }
    else if (dirty || ripples.length || Math.abs(tx - mx) > 0.15 || Math.abs(ty - my) > 0.15) wake();
  });
}

start();
