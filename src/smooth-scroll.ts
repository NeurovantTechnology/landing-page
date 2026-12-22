// Glide the mouse wheel instead of stepping per notch. Touch, trackpad-less phones and keyboard stay native,
// and the frame loop only runs while the page is actually moving.
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

if (fine && !reduce) {
  Promise.all([import("lenis"), import("lenis/dist/lenis.css")]).then(([{ default: Lenis }]) => {
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, anchors: true });
    let running = false;
    const loop = (t: number) => {
      lenis.raf(t);
      if (lenis.isScrolling && !document.hidden) requestAnimationFrame(loop);
      else running = false;
    };
    const wake = () => { if (!running) { running = true; requestAnimationFrame(loop); } };
    // Capture phase so the frame is already queued by the time Lenis handles the same event.
    for (const type of ["wheel", "keydown", "pointerdown", "click"]) window.addEventListener(type, wake, { passive: true, capture: true });
    lenis.on("scroll", wake);
  });
}
