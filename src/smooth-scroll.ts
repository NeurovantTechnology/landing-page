// Glide the mouse wheel instead of stepping per notch. Touch and keyboard stay native.
import Lenis from "lenis";
import "lenis/dist/lenis.css";

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, anchors: true });
  const raf = (t: number) => { lenis.raf(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
}
