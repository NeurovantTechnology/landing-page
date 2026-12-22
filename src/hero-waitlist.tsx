import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

// Hero waitlist flow. It reuses the same Supabase signup as waitlist.html (email link + Turnstile), so nothing
// here is simulated: the referral link only exists after the person verifies their email.
const env = import.meta.env as Record<string, string | undefined>;
// The Supabase library (about 55 KB gzipped) is only downloaded when it is needed: a returning verified visitor, or a signup.
const hasConfig = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY);
let clientPromise: Promise<SupabaseClient | null> | null = null;
const getSupabase = () => (clientPromise ??= hasConfig
  ? import("@supabase/supabase-js").then((m) => m.createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!))
  : Promise.resolve(null));
const hasStoredSession = () => {
  try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; }
};
const siteKey = env.VITE_TURNSTILE_SITE_KEY?.trim() || "";
const redirectBase = env.VITE_WAITLIST_REDIRECT_URL || "https://neurovant-technology.com/";

type Stage = "email" | "name" | "done" | "link";
type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void };
const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

let turnstileLoading: Promise<void> | null = null;
function loadTurnstile() {
  if (turnstile()) return Promise.resolve();
  turnstileLoading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { turnstileLoading = null; reject(new Error("turnstile")); };
    document.head.append(s);
  });
  return turnstileLoading;
}

export function useHeroWaitlist() {
  const [stage, setStage] = useState<Stage>("email");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<{ text: string; kind: "error" | "pending" | "" }>({ text: "", kind: "" });
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const token = useRef("");
  const widget = useRef("");
  const hosts = useRef<HTMLElement[]>([]);

  // Someone who already verified their email gets their real referral link straight away.
  useEffect(() => {
    if (!hasConfig || !hasStoredSession()) return;
    let alive = true;
    getSupabase().then(async (supabase) => {
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!alive || !user || user.user_metadata?.signup_context !== "waitlist" || !user.email_confirmed_at) return;
      const { data: row } = await supabase.from("waitlist_members").select("referral_code").eq("user_id", user.id).maybeSingle();
      if (!alive || !row?.referral_code) return;
      setLink(new URL("/waitlist.html?ref=" + encodeURIComponent(row.referral_code), window.location.origin).toString());
      setStage("link");
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // The security check only loads once it is needed (second step); it stays hidden unless Cloudflare asks.
  useEffect(() => {
    if (stage !== "name" || !siteKey) return;
    const host = hosts.current.find((h) => h.offsetParent !== null);
    if (!host) return;
    let cancelled = false;
    loadTurnstile().then(() => {
      if (cancelled || widget.current) return;
      widget.current = turnstile()!.render(host, {
        sitekey: siteKey,
        theme: "dark",
        appearance: "interaction-only",
        callback: (t: string) => { token.current = t; },
        "expired-callback": () => { token.current = ""; },
        "error-callback": () => { token.current = ""; },
      });
    }).catch(() => setStatus({ text: "The security check could not load. Refresh and try again.", kind: "error" }));
    return () => { cancelled = true; };
  }, [stage]);

  const submitEmail = useCallback((e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = email.trim();
    const input = e.currentTarget.elements.namedItem("email") as HTMLInputElement;
    if (!value || !input.checkValidity()) {
      setStatus({ text: "Enter a valid email, like name@example.com.", kind: "error" });
      input.focus();
      return;
    }
    setEmail(value);
    setStatus({ text: "", kind: "" });
    setStage("name");
  }, [email]);

  const submitName = useCallback(async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const display = name.trim();
    if (!display || display.length > 40) { setStatus({ text: "Pick a username of 1 to 40 characters.", kind: "error" }); return; }
    if (!hasConfig || !siteKey) { setStatus({ text: "The waitlist is not available right now. Please try again soon.", kind: "error" }); return; }
    if (!token.current) { setStatus({ text: "Finishing the security check… try again in a moment.", kind: "error" }); return; }
    setBusy(true);
    setStatus({ text: "Joining…", kind: "pending" });
    try {
      const supabase = await getSupabase();
      if (!supabase) throw new Error("no client");
      const ref = new URLSearchParams(window.location.search).get("ref")?.trim().slice(0, 16) ?? "";
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          captchaToken: token.current,
          emailRedirectTo: new URL("/waitlist.html", redirectBase).toString(),
          data: { signup_context: "waitlist", display_name: display, referral_code: ref },
        },
      });
      if (error) throw error;
      setStatus({ text: "", kind: "" });
      setStage("done");
    } catch {
      setStatus({ text: "We could not save your signup. Please try again.", kind: "error" });
    } finally {
      token.current = "";
      if (widget.current) turnstile()?.reset(widget.current);
      setBusy(false);
    }
  }, [email, name]);

  const copy = useCallback(async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2400); } catch { /* user can select the field */ }
  }, [link]);

  return { stage, setStage, email, name, setName, setEmail, status, busy, link, copied, submitEmail, submitName, copy, hosts };
}

type S = ReturnType<typeof useHeroWaitlist>;
const Arrow = () => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 6h9M7 2.5L10.5 6 7 9.5" /></svg>
);

export function WaitlistPanel({ s, hostIndex }: { s: S; hostIndex: number }) {
  const pane = (name: Stage) => ({ className: "pane" + (s.stage === name ? " on" : ""), inert: s.stage !== name, "aria-hidden": s.stage !== name });
  return (
    <div className="wl">
      <div {...pane("email")}>
        <p className="wl-sub">NeuroPortal turns email, messages and calendars<br />into one short daily recap. Early development.</p>
        <form className="wl-form" onSubmit={s.submitEmail} noValidate>
          <input name="email" type="email" inputMode="email" autoComplete="email" placeholder="Enter your email" aria-label="Email address" value={s.email} onChange={(e) => s.setEmail(e.target.value)} />
          <button className="btn go" type="submit">Join the waitlist <Arrow /></button>
        </form>
      </div>

      <div {...pane("name")}>
        <h2 className="wl-title">Almost there.</h2>
        <p className="wl-sub">Pick a username. It shows on the referral leaderboard when friends join through you.</p>
        <form className="wl-form" onSubmit={s.submitName} noValidate>
          <input type="text" name="username" maxLength={40} autoComplete="nickname" placeholder="Enter your username" aria-label="Username" value={s.name} onChange={(e) => s.setName(e.target.value)} />
          <button className="btn go" type="submit" disabled={s.busy}>{s.busy ? "Joining…" : "Finish joining"} <Arrow /></button>
        </form>
        <div className="wl-check" ref={(el) => { if (el) s.hosts.current[hostIndex] = el; }} />
      </div>

      <div {...pane("done")}>
        <h2 className="wl-title">Thank you.</h2>
        <p className="wl-sub">Open the email we sent and click Verify to activate your spot. Your referral link will be waiting for you.</p>
        <div className="wl-row">
          <a className="btn go" href="waitlist.html">Get my referral link <Arrow /></a>
          <a className="btn watch" href="projects.html">Explore projects</a>
        </div>
      </div>

      <div {...pane("link")}>
        <h2 className="wl-title">You&rsquo;re in.</h2>
        <p className="wl-sub">Share your link to move up the referral leaderboard.</p>
        <div className="wl-row">
          <input className="wl-link" readOnly value={s.link} aria-label="Your referral link" onFocus={(e) => e.currentTarget.select()} />
          <button className="btn go" type="button" onClick={s.copy}>{s.copied ? "Copied" : "Copy link"}</button>
          <a className="btn watch" href="projects.html">Explore projects</a>
        </div>
      </div>

      <p className="wl-status" role="status" aria-live="polite" data-kind={s.status.kind}>{s.status.text}</p>
    </div>
  );
}
