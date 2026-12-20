import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/orbit-hero.css";
import { useHeroWaitlist, WaitlistPanel } from "./hero-waitlist";

// Layout and motion adapted from the "orbit cards" hero. The photo and avatars are left out; every
// image slot is a placeholder gradient until real art exists.
const CHAT = '<svg viewBox="0 0 12 12"><path d="M6 1.3C3.2 1.3 1.2 3.1 1.2 5.4c0 1.2.6 2.3 1.6 3l-.4 2 2.1-1.1c.5.1 1 .2 1.5.2 2.8 0 4.8-1.8 4.8-4.1S8.8 1.3 6 1.3z" fill="#fff"/></svg>';

type Panel = [number, number, number, number, string, any?];
// [angle, arc, y, height, kind, extra]
const P: Panel[] = [
  [-18.1, 33.5, -34.3, 84.2, "card", ["ic-g", "Focus", "Deep work, bigger results."]],
  [-4.9, 29.2, 102, 74.5, "card", ["ic-p", "Email", "Triage in seconds."]],
  [47.3, 38.9, 43.6, 74.1, "card", ["ic-o", "Calendar", "See your week."]],
  [-41.5, 29.6, 86.4, 89.7, "tile", 1],
  [44.3, 29, 157.6, 75.6, "tile", 2],
  [-103.8, 24, -30, 92, "card", ["ic-b", "Messages", "Catch up fast."]],
  [112.6, 20.8, -22, 90, "drk"],
  [-105.2, 21, 90.9, 73, "tile", 3],
  [-127.3, 16, 72.5, 78, "glass"],
  [115.5, 25, 120, 70, "card", ["ic-k", "Goals", "Track progress."]],
  [150, 22, -30, 92, "card", ["ic-t", "Calm", "Breathe, reset."]],
  [178, 26, 70, 84, "tile", 1],
  [-150, 22, -25, 100, "glass"],
  [-175, 18, 150, 50, "glass"],
];

const ICONS: { x: number; y: number; s: number; r: number; d: number; t: number; light?: boolean; path: ReactNode }[] = [
  { x: 1236, y: 186, s: 76, r: 12, d: 0, t: 6.2, path: <><rect x="3" y="5" width="18" height="16" rx="3.5" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
  { x: 1112, y: 118, s: 56, r: -10, d: -2.1, t: 7.1, light: true, path: <><rect x="3" y="5" width="18" height="14" rx="3.5" /><path d="m4 8 8 6 8-6" /></> },
  { x: 140, y: 150, s: 70, r: -12, d: -1.2, t: 6.8, path: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 3 3 5-6" /></> },
  { x: 300, y: 104, s: 52, r: 9, d: -3.4, t: 5.8, light: true, path: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
  { x: 1298, y: 640, s: 60, r: 10, d: -0.8, t: 7.4, path: <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /> },
  { x: 118, y: 596, s: 58, r: -9, d: -2.6, t: 6.4, light: true, path: <path d="M12 3c.7 4.7 2.3 6.3 7 7-4.7.7-6.3 2.3-7 7-.7-4.7-2.3-6.3-7-7 4.7-.7 6.3-2.3 7-7zM19 16v4M17 18h4" /> },
  { x: 232, y: 728, s: 50, r: 8, d: -4.2, t: 7.8, path: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></> },
];

function inner(k: string, x: any, W: string, H: number) {
  const size = "width:" + W + "px;height:" + H + "px;";
  if (k === "card")
    return (
      '<div class="pn glass" style="' + size + '"><div class="ct"><i class="' + x[0] + '">' + CHAT + '</i><b style="top:' +
      (H / 2 - 21) + 'px">' + x[1] + '</b><small style="top:' + (H / 2 + 4) + 'px">' + x[2] + "</small></div></div>"
    );
  if (k === "tile") return '<div class="pn tile ph' + x + '" style="' + size + "background-image:linear-gradient(135deg,rgba(139,75,232,.5),rgba(53,29,89,.62)),url(/images/orbit/orbit-" + x + 't.jpg)"></div>';
  return '<div class="pn ' + k + '" style="' + size + '"></div>';
}

const Arrow = ({ d }: { d: string }) => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export function OrbitHero({ ringSeconds = 46 }: { ringSeconds?: number }) {
  const root = useRef<HTMLElement>(null);
  const spinRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const wl = useHeroWaitlist();

  // Fit the 1440x900 stage to the screen: scale by width or height (whichever is smaller), then push the
  // left/right decorations outward so wide screens are filled edge to edge.
  useLayoutEffect(() => {
    const el = root.current!;
    const fit = () => {
      const w = el.getBoundingClientRect().width;
      const availH = Math.max(560, window.innerHeight - 104);
      const sc = Math.max(0.35, Math.min(w / 1440, availH / 900));
      el.style.setProperty("--oh-s", String(sc));
      el.style.setProperty("--mv", String(Math.min(1.2, w / 760))); // phone/tablet: the ring + logo window is 760 stage-px wide
      el.style.setProperty("--ex", Math.max(0, (w / sc - 1440) / 2).toFixed(1) + "px");
      el.style.height = Math.round(900 * sc) + "px";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, []);

  // The logo turns toward the pointer; with no pointer it sways gently on its own.
  useLayoutEffect(() => {
    const logo = logoRef.current!;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let nx = 0, ny = 0, active = false, ry = 0, rx = 0, raf = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      nx = (e.clientX / window.innerWidth) * 2 - 1;
      ny = (e.clientY / window.innerHeight) * 2 - 1;
      active = true;
    };
    const leave = () => { active = false; };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("mouseleave", leave);
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      const tx = active ? nx * 32 : Math.sin(t * 0.7) * 18;
      const ty = active ? -ny * 20 : Math.cos(t * 0.5) * 4;
      ry += (tx - ry) * 0.07;
      rx += (ty - rx) * 0.07;
      logo.style.transform = "rotateY(" + ry.toFixed(2) + "deg) rotateX(" + rx.toFixed(2) + "deg)";
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", move); document.removeEventListener("mouseleave", leave); };
  }, []);

  // A ring of curved glass panels. Each panel is cut into thin vertical strips placed on a cylinder (R).
  useLayoutEffect(() => {
    const rootEl = root.current!, spin = spinRef.current!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) rootEl.classList.add("still");
    const R = 339, MAXSTEP = 5, SPEED = 360 / ringSeconds;
    spin.innerHTML = "";
    const panels = P.map((p) => {
      const phi = p[0], arc = p[1], y = p[2], H = p[3], k = p[4], n = Math.ceil(arc / MAXSTEP), d = arc / n, rad = Math.PI / 180,
        W = R * arc * rad, slice = W / n, chord = 2 * R * Math.sin((d * rad) / 2) + 1.2, el = document.createElement("div");
      let html = "";
      el.className = "pnl";
      for (let i = 0; i < n; i++) {
        const a = phi - arc / 2 + d * (i + 0.5);
        html += '<div class="st" style="width:' + chord.toFixed(2) + "px;height:" + H + "px;left:" + (-chord / 2).toFixed(2) + "px;top:" + (y - H / 2) +
          "px;transform:rotateY(" + a.toFixed(3) + "deg) translateZ(" + (R * Math.cos((d * rad) / 2)).toFixed(2) + 'px)"><div style="position:absolute;top:0;left:' +
          (-(i * slice) - (chord - slice) / 2).toFixed(2) + 'px">' + inner(k, p[5], W.toFixed(1), H) + "</div></div>";
      }
      el.innerHTML = html;
      spin.appendChild(el);
      return { el, phi };
    });
    const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    // Panels never vanish: as one swings behind the ring it dims smoothly. (Blur is avoided: it shows seams between the strips.)
    const place = (a: number) => {
      spin.style.transform = "rotateY(" + a.toFixed(2) + "deg)";
      panels.forEach((p) => {
        const f = ss(-0.7, 0.55, Math.cos(((p.phi + a) * Math.PI) / 180));
        p.el.style.setProperty("--o", (0.42 + 0.58 * f).toFixed(3));
        p.el.style.setProperty("--br", (0.5 + 0.5 * f).toFixed(3));
      });
    };
    place(0);
    if (reduce) return;
    let raf = 0;
    const t0 = performance.now();
    const f = (now: number) => { place(((now - t0) / 1000) * SPEED); raf = requestAnimationFrame(f); };
    f(t0);
    return () => cancelAnimationFrame(raf);
  }, [ringSeconds]);

  return (
    <section ref={root} className="oh" aria-labelledby="oh-title">
      <div className="oh-stage" aria-hidden="false">
        <div className="fx">
        <h1 className="abs h1" id="oh-title"><span className="l1">A clearer view</span><span className="l2">of your digital day.</span></h1>
        <div className="abs cta"><WaitlistPanel s={wl} hostIndex={0} /></div>
        <div className="card cardL side-l"><div className="float card" style={{ position: "absolute", inset: 0, boxShadow: "none", background: "transparent" }}>
          <span className="wave"><b /><b /><b /><b /><b /></span>
          <h4>One recap,<br />every morning.</h4>
          <p>Email, messages and<br />calendar together.</p>
        </div></div>
        <a className="card cardR side-r" href="waitlist.html" aria-label="Be first to try it: join the waitlist"><div className="float card" style={{ position: "absolute", inset: 0, boxShadow: "none", background: "transparent" }}>
          <span className="stack"><i /><i /><i /><i className="plus">+</i></span>
          <h4>Be first<br />to try it.</h4>
          <p>Join the waitlist and<br />get early updates.</p>
        </div></a>
        </div>

        <div className="abs scene" aria-hidden="true"><div className="world">
          <div className="logo3d" ref={logoRef} aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => <img key={i} src={i < 13 ? `/neurovant-logo-d${i < 5 ? 1 : i < 9 ? 2 : 3}.png` : "/neurovant-logo.png"} alt="" style={{ transform: `translateZ(${-56 + i * 4}px)` }} />)}
          </div>
          <div className="ringwrap"><div className="orb"><div className="spin" ref={spinRef} /></div></div>
        </div></div>

        <div className="ico-layer" aria-hidden="true">
          {ICONS.map((ic, i) => (
            <span key={i} className={"ico" + (ic.light ? " light" : "") + (ic.x < 720 ? " side-l" : " side-r")} style={{ left: ic.x, top: ic.y, width: ic.s, height: ic.s, "--dx": 720 - (ic.x + ic.s / 2) + "px", "--dy": 640 - (ic.y + ic.s / 2) + "px", "--r": ic.r + "deg", "--d": ic.d + "s", "--t": ic.t + "s" } as CSSProperties}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ic.path}</svg>
            </span>
          ))}
        </div>
      </div>

      <div className="oh-mobile">
        <h1><span className="l1">A clearer view</span> <span className="l2">of your digital day.</span></h1>
        <div className="cta"><WaitlistPanel s={wl} hostIndex={1} /></div>
      </div>
    </section>
  );
}

const mount = document.querySelector("[data-orbit-hero]");
if (mount instanceof HTMLElement) createRoot(mount).render(<OrbitHero />);
