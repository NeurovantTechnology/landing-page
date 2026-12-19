// Interactive background: a grid that warps toward the pointer and ripples on click.
// Adapted from the "kinetic grid" component; colours follow the site palette.
interface Point { x: number; y: number }
interface Ripple { x: number; y: number; radius: number; opacity: number; born: number }
type RGBA = { r: number; g: number; b: number; a: number };

const CELL_SIZE = 55;
const INFLUENCE_RADIUS = 260;
const MAX_WARP = 24;
const DOT_SPACING = 28;
const LERP_SPEED = 0.08;
const NODE_BASE_RADIUS = 1.8;
const NODE_ACTIVE_RADIUS = 3.2;

const LINE_BASE: RGBA = { r: 204, g: 179, b: 241, a: 0.12 };
const LINE_ACTIVE: RGBA = { r: 139, g: 75, b: 232, a: 0.95 };
const NODE_BASE: RGBA = { r: 204, g: 179, b: 241, a: 0.22 };
const NODE_ACTIVE: RGBA = { r: 204, g: 179, b: 241, a: 1 };
const GLOW = '139,75,232';
const RIPPLE = '204,179,241';

const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpColor = (base: RGBA, active: RGBA, t: number) =>
  `rgba(${Math.round(lerpN(base.r, active.r, t))},${Math.round(lerpN(base.g, active.g, t))},${Math.round(lerpN(base.b, active.b, t))},${lerpN(base.a, active.a, t).toFixed(3)})`;
const smooth = (x: number) => x * x * (3 - 2 * x);

function start() {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouse: Point = { x: -9999, y: -9999 };
  const target: Point = { x: -9999, y: -9999 };
  const ripples: Ripple[] = [];
  let W = 0, H = 0, raf = 0;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduce) draw(performance.now());
  };

  // Moves a grid point toward the pointer and pushes it with ripples; edges stay pinned.
  const warp = (gx: number, gy: number, col: number, row: number, cols: number, rows: number) => {
    const edge = 1.5;
    const colPin = Math.min(col / edge, (cols - 1 - col) / edge, 1);
    const rowPin = Math.min(row / edge, (rows - 1 - row) / edge, 1);
    const pin = colPin * colPin * rowPin * rowPin;
    const dx = gx - mouse.x, dy = gy - mouse.y;
    const dist = Math.hypot(dx, dy);
    const proximity = Math.max(0, 1 - dist / INFLUENCE_RADIUS) * pin;
    let rx = 0, ry = 0;
    for (const r of ripples) {
      const rdx = gx - r.x, rdy = gy - r.y;
      const diff = Math.hypot(rdx, rdy) - r.radius;
      if (Math.abs(diff) < 55) {
        const strength = (1 - Math.abs(diff) / 55) * r.opacity * 18 * pin;
        const angle = Math.atan2(rdy, rdx);
        const sign = diff < 0 ? -1 : 1;
        rx -= Math.cos(angle) * strength * sign;
        ry -= Math.sin(angle) * strength * sign;
      }
    }
    if (dist < INFLUENCE_RADIUS && dist > 0 && pin > 0) {
      const t = dist / INFLUENCE_RADIUS;
      const amt = (1 - t) * (1 - t) * Math.min(1, dist / 60) * MAX_WARP * pin;
      const angle = Math.atan2(dy, dx);
      return { x: gx - Math.cos(angle) * amt + rx, y: gy - Math.sin(angle) * amt + ry, proximity };
    }
    return { x: gx + rx, y: gy + ry, proximity };
  };

  function draw(now: number) {
    ctx!.clearRect(0, 0, W, H);

    // Static dot texture, drawn as one path.
    ctx!.fillStyle = 'rgba(204,179,241,0.06)';
    ctx!.beginPath();
    for (let x = DOT_SPACING / 2; x < W; x += DOT_SPACING)
      for (let y = DOT_SPACING / 2; y < H; y += DOT_SPACING) ctx!.rect(x - 0.7, y - 0.7, 1.4, 1.4);
    ctx!.fill();

    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i], age = (now - r.born) / 1000;
      r.radius = Math.max(0, age * 400);
      r.opacity = Math.max(0, 1 - age * 1.2);
      if (r.opacity <= 0) ripples.splice(i, 1);
    }

    const cols = Math.max(2, Math.ceil(W / CELL_SIZE)) + 1;
    const rows = Math.max(2, Math.ceil(H / CELL_SIZE)) + 1;
    const cw = W / (cols - 1), ch = H / (rows - 1);
    const pts: Array<Array<Point & { proximity: number }>> = [];
    for (let row = 0; row < rows; row++) {
      pts[row] = [];
      for (let col = 0; col < cols; col++) pts[row][col] = warp(col * cw, row * ch, col, row, cols, rows);
    }

    const seg = (a: Point & { proximity: number }, b: Point & { proximity: number }) => {
      const avg = (a.proximity + b.proximity) / 2, t = smooth(avg);
      ctx!.beginPath();
      ctx!.moveTo(a.x, a.y); ctx!.lineTo(b.x, b.y);
      ctx!.strokeStyle = lerpColor(LINE_BASE, LINE_ACTIVE, t);
      ctx!.lineWidth = lerpN(0.8, 1.5, t);
      ctx!.stroke();
    };
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols - 1; col++) seg(pts[row][col], pts[row][col + 1]);
    for (let col = 0; col < cols; col++) for (let row = 0; row < rows - 1; row++) seg(pts[row][col], pts[row + 1][col]);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const p = pts[row][col], t = smooth(p.proximity), r = lerpN(NODE_BASE_RADIUS, NODE_ACTIVE_RADIUS, t);
        if (t > 0.3) {
          const glowR = r + lerpN(0, 6, (t - 0.3) / 0.7);
          const grd = ctx!.createRadialGradient(p.x, p.y, r * 0.5, p.x, p.y, glowR);
          grd.addColorStop(0, `rgba(${GLOW},${(t * 0.45).toFixed(3)})`);
          grd.addColorStop(1, `rgba(${GLOW},0)`);
          ctx!.beginPath(); ctx!.arc(p.x, p.y, glowR, 0, Math.PI * 2); ctx!.fillStyle = grd; ctx!.fill();
        }
        ctx!.beginPath(); ctx!.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx!.fillStyle = lerpColor(NODE_BASE, NODE_ACTIVE, t); ctx!.fill();
      }
    }

    for (const r of ripples) {
      ctx!.beginPath(); ctx!.arc(r.x, r.y, Math.max(0, r.radius), 0, Math.PI * 2);
      ctx!.strokeStyle = `rgba(${RIPPLE},${(r.opacity * 0.3).toFixed(3)})`; ctx!.lineWidth = 1.5; ctx!.stroke();
    }
  }

  const frame = (now: number) => {
    mouse.x = lerpN(mouse.x, target.x, LERP_SPEED);
    mouse.y = lerpN(mouse.y, target.y, LERP_SPEED);
    draw(now);
    raf = requestAnimationFrame(frame);
  };

  resize();
  window.addEventListener('resize', resize);
  if (reduce) return; // static grid, no pointer effects
  window.addEventListener('mousemove', (e) => {
    // First move: start at the pointer so the grid doesn't sweep in from off-screen.
    if (mouse.x === -9999) { mouse.x = e.clientX; mouse.y = e.clientY; }
    target.x = e.clientX; target.y = e.clientY;
  });
  window.addEventListener('click', (e) => ripples.push({ x: e.clientX, y: e.clientY, radius: 0, opacity: 1, born: performance.now() }));
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(frame);
  });
}

start();
