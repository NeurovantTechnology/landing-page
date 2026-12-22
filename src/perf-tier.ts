// Picks a render quality from what the device actually does, not from its screen width.
// Everything starts "high" (the full effect). The tier only drops to "low" when real frames come in slow,
// or the browser reports a very weak device. It never drops on a capable machine, and never goes back up
// in the same visit (so the page cannot flap between looks).
export type Tier = "high" | "low";

let tier: Tier = "high";
const subs = new Set<() => void>();
export const getTier = () => tier;
export const subscribeTier = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };

function setTier(next: Tier) {
  if (next === tier) return;
  tier = next;
  document.documentElement.dataset.perf = next;
  subs.forEach((fn) => fn());
}

const nav = navigator as Navigator & { deviceMemory?: number };
const veryWeak = (nav.deviceMemory !== undefined && nav.deviceMemory <= 1) || (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 2);
// ?perf=low forces the reduced look (for testing it); ?perf=high pins the full one.
const forced = new URLSearchParams(location.search).get("perf");
if (forced === "low" || (!forced && veryWeak)) setTier("low");
const pinned = forced === "high";

// Rolling window of recent frame times, fed by whichever animation loop is running.
const WINDOW = 90;
let slow = 0, seen = 0;
const ring = new Uint8Array(WINDOW);
export function reportFrame(dtMs: number) {
  if (pinned || tier === "low" || dtMs > 400) return; // ignore tab switches and stalls that are not about drawing
  const isSlow = dtMs > 34 ? 1 : 0; // slower than ~30fps
  slow += isSlow - ring[seen % WINDOW];
  ring[seen % WINDOW] = isSlow;
  seen++;
  if (seen >= WINDOW && slow / WINDOW > 0.4) setTier("low");
}
