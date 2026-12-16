import { createClient } from '@supabase/supabase-js';
import './styles/referral-card.css';

/** @typedef {{sitekey: string, theme?: 'light' | 'dark' | 'auto', action?: string, callback?: (token: string) => void, 'expired-callback'?: () => void, 'error-callback'?: () => void}} TurnstileOptions */
/** @typedef {{render: (container: HTMLElement, options: TurnstileOptions) => string, reset: (widgetId?: string) => void}} TurnstileApi */

const viteEnv = /** @type {ImportMeta & {env: {VITE_SUPABASE_URL?: string, VITE_SUPABASE_PUBLISHABLE_KEY?: string, VITE_WAITLIST_REDIRECT_URL?: string, VITE_TURNSTILE_SITE_KEY?: string}}} */ (import.meta).env;
const supabaseUrl = viteEnv.VITE_SUPABASE_URL;
const supabasePublishableKey = viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
const waitlistRedirectBase = viteEnv.VITE_WAITLIST_REDIRECT_URL || 'https://neurovant-technology.com/';
const turnstileSiteKey = viteEnv.VITE_TURNSTILE_SITE_KEY?.trim() || '';
const supabase = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey)
  : null;

const header = document.querySelector('[data-header]');
const menuToggle = document.querySelector('[data-menu-toggle]');
const nav = document.querySelector('[data-nav]');
const menuLabel = menuToggle?.querySelector('.sr-only');
const projectDropdown = document.querySelector('[data-project-dropdown]');
const projectToggle = projectDropdown?.querySelector('[data-project-toggle]');
const navLinks = [...document.querySelectorAll('.nav-links a[href^="#"]')];
const anchorLinks = [...document.querySelectorAll('a[href^="#"]')];
const contentLinks = navLinks;
const sections = [...document.querySelectorAll('main section[id]')];
const logoScrollTrack = document.querySelector('[data-logo-scroll-track]');
const logoIntro = document.querySelector('[data-logo-intro]');
const logoFill = document.querySelector('[data-logo-fill]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileNavigation = window.matchMedia('(max-width: 50rem)');
const revealItems = [...document.querySelectorAll('[data-reveal]')];
const contactForm = document.querySelector('[data-contact-form]');
const formStatus = document.querySelector('#form-status');
const resendConfirmationButton = document.querySelector('[data-resend-confirmation]');
const referralRecoveryButton = document.querySelector('[data-repair-waitlist]');
const turnstileContainer = document.querySelector('[data-turnstile-container]');
let turnstileToken = '';
let turnstileWidgetId = '';
let turnstileLoadFailed = false;
const authCallbackParams = new URLSearchParams(window.location.hash.slice(1));
const authCallbackError = authCallbackParams.has('error') || authCallbackParams.has('error_code');
let authCallbackPending = authCallbackError || authCallbackParams.has('access_token');
const leaderboard = document.querySelector('[data-leaderboard]');
const referralCodeInput = document.querySelector('[data-referral-code]');
const referralPanel = document.querySelector('[data-referral-panel]');
const referralLinkInput = document.querySelector('[data-referral-link]');
const referralUrlDisplay = document.querySelector('[data-referral-url]');
const referralFeedback = document.querySelector('[data-referral-feedback]');
const referralCopyButton = document.querySelector('[data-copy-referral]');
let referralCopyResetTimer = 0;
let referralLinkLookupFailedUserId = null;

if (referralCodeInput instanceof HTMLInputElement) {
  referralCodeInput.value = new URLSearchParams(window.location.search).get('ref')?.trim().slice(0, 16) ?? '';
}

async function loadLeaderboard() {
  if (!(leaderboard instanceof HTMLOListElement)) return;
  if (!supabase) {
    leaderboard.innerHTML = '<li class="nv-leaderboard__empty">The waitlist is getting ready.</li>';
    return;
  }
  const { data, error } = await supabase.functions.invoke('waitlist-leaderboard', { method: 'GET' });
  leaderboard.replaceChildren();
  if (error || !Array.isArray(data)) {
    const item = document.createElement('li');
    item.className = 'nv-leaderboard__empty';
    item.textContent = 'Leaderboard temporarily unavailable.';
    leaderboard.append(item);
    return;
  }
  if (!data.length) {
    const item = document.createElement('li');
    item.className = 'nv-leaderboard__empty';
    item.textContent = 'Be the first to join the list.';
    leaderboard.append(item);
    return;
  }
  data.slice(0, 50).forEach((entry) => {
    const item = document.createElement('li');
    item.className = 'nv-leaderboard__row';
    const rank = document.createElement('span');
    rank.className = 'nv-leaderboard__rank';
    rank.textContent = String(entry.rank).padStart(2, '0');
    const name = document.createElement('span');
    name.className = 'nv-leaderboard__name';
    name.textContent = entry.display_name;
    const count = document.createElement('span');
    count.className = 'nv-leaderboard__count';
    count.textContent = String(entry.referral_count);
    item.append(rank, name, count);
    leaderboard.append(item);
  });
}

async function showReferralLink(user, { reveal = false } = {}) {
  if (!supabase || !(referralPanel instanceof HTMLElement) || !(referralLinkInput instanceof HTMLInputElement) || !user?.id) return;

  const isWaitlistUser = user.user_metadata?.signup_context === 'waitlist';
  const isVerifiedWaitlistUser = isWaitlistUser && Boolean(user.email_confirmed_at);
  try {
    const { data, error } = await supabase.from('waitlist_members')
      .select('referral_code')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !data?.referral_code) {
      if (isWaitlistUser) {
        referralLinkLookupFailedUserId = user.id;
        if (referralRecoveryButton instanceof HTMLButtonElement) referralRecoveryButton.hidden = !isVerifiedWaitlistUser;
        if (isVerifiedWaitlistUser && resendConfirmationButton instanceof HTMLButtonElement) resendConfirmationButton.hidden = true;
        setFormMessage(isVerifiedWaitlistUser
          ? 'Your email is verified, but this account has no referral link yet. Select Restore referral link to repair it.'
          : 'Verify your email to activate your waitlist signup and referral link.', 'error');
      }
      return;
    }

    referralLinkLookupFailedUserId = null;
    if (referralRecoveryButton instanceof HTMLButtonElement) referralRecoveryButton.hidden = true;
    referralLinkInput.value = new URL('/waitlist.html?ref=' + encodeURIComponent(data.referral_code), window.location.origin).toString();
    if (referralUrlDisplay instanceof HTMLAnchorElement) {
      referralUrlDisplay.href = referralLinkInput.value;
      referralUrlDisplay.textContent = referralLinkInput.value;
    }
    referralPanel.hidden = false;
    setFormMessage('Your referral link is ready below. Copy it to invite friends.', 'success');

    if (reveal) {
      requestAnimationFrame(() => referralPanel.scrollIntoView({
        behavior: reducedMotion.matches ? 'auto' : 'smooth',
        block: 'nearest',
      }));
    }
  } catch {
    if (isWaitlistUser) {
      referralLinkLookupFailedUserId = user.id;
      if (referralRecoveryButton instanceof HTMLButtonElement) referralRecoveryButton.hidden = !isVerifiedWaitlistUser;
      if (isVerifiedWaitlistUser && resendConfirmationButton instanceof HTMLButtonElement) resendConfirmationButton.hidden = true;
      setFormMessage(isVerifiedWaitlistUser
        ? 'We could not check your referral link. Select Restore referral link to retry the lookup.'
        : 'Verify your email to activate your waitlist signup and referral link.', 'error');
    }
  }
}

loadLeaderboard();

function getWaitlistEmailRedirectUrl() {
  return new URL('/waitlist.html', waitlistRedirectBase).toString();
}

function setProjectMenu(open, { focusFirst = false, returnFocus = false } = {}) {
  if (!(projectToggle instanceof HTMLButtonElement) || !(projectDropdown instanceof HTMLElement)) return;

  projectToggle.setAttribute('aria-expanded', String(open));
  projectDropdown.classList.toggle('is-open', open);

  if (open && focusFirst) {
    const firstItem = projectDropdown.querySelector('a');
    if (firstItem instanceof HTMLElement) firstItem.focus();
  }

  if (!open && returnFocus) projectToggle.focus();
}

function setMenu(open, { focusFirst = false, returnFocus = false } = {}) {
  if (!menuToggle || !nav) return;
  setProjectMenu(false);
  menuToggle.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('is-open', open);
  if (mobileNavigation.matches) {
    nav.setAttribute('aria-hidden', String(!open));
  } else {
    nav.removeAttribute('aria-hidden');
  }
  document.body.classList.toggle('menu-open', open);
  if (menuLabel) menuLabel.textContent = open ? 'Close navigation' : 'Open navigation';

  if (open && focusFirst && navLinks[0] instanceof HTMLElement) navLinks[0].focus();
  if (!open && returnFocus && menuToggle instanceof HTMLElement) menuToggle.focus();
}

if (nav && mobileNavigation.matches) nav.setAttribute('aria-hidden', 'true');
mobileNavigation.addEventListener?.('change', (event) => {
  if (event.matches) {
    nav?.setAttribute('aria-hidden', 'true');
  } else {
    setMenu(false);
  }
});

function updateHeader() {
  const trackRect = logoScrollTrack instanceof HTMLElement ? logoScrollTrack.getBoundingClientRect() : null;
  const logoFramePinned = trackRect && logoIntro instanceof HTMLElement
    && trackRect.top <= 0
    && trackRect.bottom > logoIntro.offsetHeight;

  header?.classList.toggle('is-scrolled', window.scrollY > 24 && !logoFramePinned);
}

function updateActiveSection() {
  const threshold = window.innerHeight * 0.42;
  let activeId = sections[0]?.id;

  sections.forEach((section) => {
    if (section.getBoundingClientRect().top <= threshold) activeId = section.id;
  });

  contentLinks.forEach((link) => {
    const isActive = link.getAttribute('href') === `#${activeId}`;
    link.classList.toggle('is-active', isActive && !link.classList.contains('button'));
    if (isActive) {
      link.setAttribute('aria-current', 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

function updateScrollState() {
  updateHeader();
  updateActiveSection();
  updateLogoFill();
}

function updateLogoFill() {
  if (!(logoScrollTrack instanceof HTMLElement) || !(logoIntro instanceof HTMLElement) || !(logoFill instanceof HTMLElement)) return;

  const scrollDistance = logoScrollTrack.offsetHeight - logoIntro.offsetHeight;
  const progress = reducedMotion.matches || scrollDistance <= 0
    ? 1
    : Math.min(1, Math.max(0, -logoScrollTrack.getBoundingClientRect().top / scrollDistance));

  logoFill.style.setProperty('--logo-fill-progress', `${progress * 100}%`);
}

menuToggle?.addEventListener('click', () => {
  const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
  setMenu(!isOpen, { focusFirst: !isOpen });
});

projectToggle?.addEventListener('click', () => {
  const isOpen = projectToggle.getAttribute('aria-expanded') === 'true';
  setProjectMenu(!isOpen);
});

projectToggle?.addEventListener('keydown', (event) => {
  if (!(event instanceof KeyboardEvent)) return;

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    setProjectMenu(true, { focusFirst: true });
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    setProjectMenu(true, { focusFirst: true });
  }
});

projectDropdown?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => setProjectMenu(false));
});

document.addEventListener('pointerdown', (event) => {
  if (!(projectDropdown instanceof HTMLElement) || !(event.target instanceof Node)) return;
  if (!projectDropdown.contains(event.target)) setProjectMenu(false);
});

anchorLinks.forEach((link) => link.addEventListener('click', () => setMenu(false)));
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;

  if (menuToggle?.getAttribute('aria-expanded') === 'true') {
    setMenu(false, { returnFocus: true });
    return;
  }

  if (projectToggle?.getAttribute('aria-expanded') === 'true') setProjectMenu(false, { returnFocus: true });
});

if (reducedMotion.matches) {
  revealItems.forEach((item) => item.classList.add('is-visible'));
} else {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

  revealItems.forEach((item) => revealObserver.observe(item));
}

function setFormMessage(message, state = '', emphasize = false) {
  if (!(formStatus instanceof HTMLElement)) return;
  formStatus.textContent = message;
  formStatus.toggleAttribute('data-check-email', emphasize);
  if (state) {
    formStatus.dataset.state = state;
  } else {
    formStatus.removeAttribute('data-state');
  }
}

function renderTurnstileWidget() {
  if (!(turnstileContainer instanceof HTMLElement) || !turnstileSiteKey) return;
  const turnstileWindow = /** @type {Window & {turnstile?: TurnstileApi}} */ (window);
  if (!turnstileWindow.turnstile) {
    turnstileLoadFailed = true;
    turnstileContainer.dataset.state = 'error';
    turnstileContainer.textContent = 'Security verification could not load. Refresh the page to try again.';
    return;
  }

  try {
    turnstileWidgetId = turnstileWindow.turnstile.render(turnstileContainer, {
      sitekey: turnstileSiteKey,
      theme: 'dark',
      action: 'waitlist_signup',
      callback: (token) => {
        turnstileToken = String(token || '');
        turnstileLoadFailed = false;
        turnstileContainer.dataset.state = turnstileToken ? 'verified' : 'pending';
      },
      'expired-callback': () => {
        turnstileToken = '';
        turnstileContainer.dataset.state = 'expired';
      },
      'error-callback': () => {
        turnstileToken = '';
        turnstileLoadFailed = true;
        turnstileContainer.dataset.state = 'error';
        turnstileContainer.textContent = 'Security verification failed. Refresh the page to try again.';
      },
    });
  } catch {
    turnstileLoadFailed = true;
    turnstileContainer.dataset.state = 'error';
    turnstileContainer.textContent = 'Security verification could not start. Refresh the page to try again.';
  }
}

function initializeTurnstile() {
  if (!(turnstileContainer instanceof HTMLElement)) return;
  if (!turnstileSiteKey) {
    turnstileContainer.textContent = 'Security verification is not configured yet.';
    turnstileContainer.dataset.state = 'unavailable';
    return;
  }

  const turnstileWindow = /** @type {Window & {turnstile?: TurnstileApi}} */ (window);
  if (turnstileWindow.turnstile) {
    renderTurnstileWidget();
    return;
  }

  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.defer = true;
  script.addEventListener('load', renderTurnstileWidget, { once: true });
  script.addEventListener('error', () => {
    turnstileLoadFailed = true;
    turnstileContainer.dataset.state = 'error';
    turnstileContainer.textContent = 'Security verification could not load. Refresh the page to try again.';
  }, { once: true });
  document.head.append(script);
}

initializeTurnstile();

async function handleAuthCallback(session) {
  if (!authCallbackPending) return;

  if (!authCallbackError && !session?.user) return;

  authCallbackPending = false;
  let isWaitlistUser = session?.user?.user_metadata?.signup_context === 'waitlist';
  if (!authCallbackError && session?.user && supabase) {
    try {
      const { data, error } = await supabase.from('waitlist_members')
        .select('user_id')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (!error) isWaitlistUser = Boolean(data);
    } catch {
      // Keep the Auth metadata fallback if the membership lookup is temporarily unavailable.
    }
  }

  if (authCallbackError) {
    if (contactForm instanceof HTMLFormElement) contactForm.dataset.formState = 'error';
    setFormMessage('That verification link could not be used. Request a new sign-in link from the waitlist form.', 'error');
  } else if (isWaitlistUser) {
    if (contactForm instanceof HTMLFormElement) contactForm.dataset.formState = 'success';
    const referralLinkIsVisible = referralPanel instanceof HTMLElement
      && !referralPanel.hidden
      && referralLinkInput instanceof HTMLInputElement
      && Boolean(referralLinkInput.value);
    if (referralLinkLookupFailedUserId !== session.user.id && !referralLinkIsVisible) {
      setFormMessage('Thank you for signing up on the waitlist! Your email is verified.', 'success');
    }
  }

  const shouldShowWaitlistForm = authCallbackError || isWaitlistUser;
  const cleanUrl = `${window.location.pathname}${window.location.search}${shouldShowWaitlistForm ? '#waitlist-form' : ''}`;
  window.history.replaceState(window.history.state, '', cleanUrl);

  if (shouldShowWaitlistForm && contactForm instanceof HTMLElement) {
    contactForm.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
  }
}

if (supabase) {
  supabase.auth.getSession().then(({ data }) => {
    const revealReferral = authCallbackPending && !authCallbackError;
    handleAuthCallback(data.session);
    if (data.session?.user) showReferralLink(data.session.user, { reveal: revealReferral });
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    const revealReferral = authCallbackPending && !authCallbackError;
    handleAuthCallback(session);
    if (session?.user) queueMicrotask(() => showReferralLink(session.user, { reveal: revealReferral }));
  });
}
if (authCallbackError) handleAuthCallback(null);

function clearFormError() {
  if (!(contactForm instanceof HTMLFormElement)) return;
  contactForm.removeAttribute('data-form-state');
  setFormMessage('');
}

contactForm?.addEventListener('input', () => {
  const email = contactForm.querySelector('input[type="email"]');
  if (!(email instanceof HTMLInputElement)) return;
  const hasFormMessage = formStatus instanceof HTMLElement && Boolean(formStatus.dataset.state);
  if (email.getAttribute('aria-invalid') === 'true' || hasFormMessage) {
    email.setAttribute('aria-invalid', 'false');
    clearFormError();
  }
  if (resendConfirmationButton instanceof HTMLButtonElement) {
    resendConfirmationButton.hidden = true;
    resendConfirmationButton.disabled = false;
    resendConfirmationButton.textContent = 'Resend verification email';
  }
});

contactForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!(contactForm instanceof HTMLFormElement)) return;
  const email = contactForm.querySelector('input[type="email"]');
  const displayName = contactForm.querySelector('input[name="display_name"]');
  if (!(email instanceof HTMLInputElement) || !(displayName instanceof HTMLInputElement)) return;
  const submitButton = contactForm.querySelector('button[type="submit"]');
  if (resendConfirmationButton instanceof HTMLButtonElement) {
    resendConfirmationButton.hidden = true;
    resendConfirmationButton.disabled = false;
    resendConfirmationButton.textContent = 'Resend verification email';
  }

  const value = email.value.trim();
  if (!value) {
    email.setAttribute('aria-invalid', 'true');
    contactForm.dataset.formState = 'error';
    setFormMessage('Please enter your email address.', 'error');
    email.focus();
    return;
  }

  if (!email.checkValidity()) {
    email.setAttribute('aria-invalid', 'true');
    contactForm.dataset.formState = 'error';
    setFormMessage('That email address looks incomplete. Try name@example.com.', 'error');
    email.focus();
    return;
  }

  const name = displayName.value.trim();
  if (!name || name.length > 40) {
    displayName.setAttribute('aria-invalid', 'true');
    contactForm.dataset.formState = 'error';
    setFormMessage('Enter a display name of 1–40 characters.', 'error');
    displayName.focus();
    return;
  }

  if (!supabase) {
    contactForm.dataset.formState = 'error';
    setFormMessage('The waitlist is not configured yet. Please try again soon.', 'error');
    return;
  }

  if (!turnstileSiteKey) {
    contactForm.dataset.formState = 'error';
    setFormMessage('Secure signup is temporarily unavailable. Please try again later.', 'error');
    return;
  }

  if (turnstileLoadFailed || !turnstileToken) {
    contactForm.dataset.formState = 'error';
    setFormMessage(turnstileLoadFailed
      ? 'The security check could not be completed. Refresh the page and try again.'
      : 'Complete the security check before joining the waitlist.', 'error');
    return;
  }

  email.value = value;
  email.setAttribute('aria-invalid', 'false');
  contactForm.dataset.formState = 'pending';
  contactForm.setAttribute('aria-busy', 'true');
  setFormMessage('Joining the list…', 'pending');

  let originalButtonLabel = 'Join the list';
  if (submitButton instanceof HTMLButtonElement) {
    originalButtonLabel = submitButton.textContent?.trim() || originalButtonLabel;
    submitButton.disabled = true;
    submitButton.textContent = 'Joining…';
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: value,
      options: {
        shouldCreateUser: true,
        captchaToken: turnstileToken,
        emailRedirectTo: getWaitlistEmailRedirectUrl(),
        data: {
          signup_context: 'waitlist',
          display_name: name,
          referral_code: referralCodeInput instanceof HTMLInputElement ? referralCodeInput.value : '',
        },
      },
    });
    if (error) throw error;
    contactForm.dataset.formState = 'success';
    setFormMessage('Almost done. Open the verification email and click Verify to join the waitlist. Referrals count toward rewards only after verification. Check Spam, Junk, or Outlook’s Other folder if needed.', 'success', true);
    if (resendConfirmationButton instanceof HTMLButtonElement) resendConfirmationButton.hidden = false;
  } catch {
    contactForm.dataset.formState = 'error';
    setFormMessage('We could not save your email. Please try again.', 'error');
  } finally {
    turnstileToken = '';
    const turnstileWindow = /** @type {Window & {turnstile?: TurnstileApi}} */ (window);
    if (turnstileWidgetId) turnstileWindow.turnstile?.reset(turnstileWidgetId);
    contactForm.removeAttribute('aria-busy');
    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = false;
      submitButton.textContent = originalButtonLabel;
    }
  }
});



referralRecoveryButton?.addEventListener('click', async () => {
  if (!(referralRecoveryButton instanceof HTMLButtonElement) || !supabase) return;
  referralRecoveryButton.disabled = true;
  referralRecoveryButton.textContent = 'Restoring…';
  setFormMessage('Restoring your referral link…', 'pending');

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const user = sessionData.session?.user;
    if (sessionError || !user || user.user_metadata?.signup_context !== 'waitlist' || !user.email_confirmed_at) {
      throw new Error('A verified waitlist session is required.');
    }

    const nameInput = contactForm?.querySelector('input[name="display_name"]');
    const displayName = String(user.user_metadata.display_name || (nameInput instanceof HTMLInputElement ? nameInput.value : '')).trim();
    const referralCode = String(user.user_metadata.referral_code || '').trim().toLowerCase();
    const { data, error } = await supabase.auth.updateUser({
      data: {
        signup_context: 'waitlist',
        display_name: displayName || 'Neurovant member',
        referral_code: referralCode,
        waitlist_recovery_requested_at: new Date().toISOString(),
      },
    });
    if (error) throw error;

    const updatedUser = data.user || user;
    await showReferralLink(updatedUser, { reveal: true });
    if (!(referralLinkInput instanceof HTMLInputElement) || !referralLinkInput.value) {
      throw new Error('Referral link is still unavailable.');
    }
  } catch {
    setFormMessage('We could not restore the referral link yet. Please wait a moment and try again.', 'error');
  } finally {
    referralRecoveryButton.disabled = false;
    referralRecoveryButton.textContent = 'Restore referral link';
  }
});

resendConfirmationButton?.addEventListener('click', async () => {
  if (!(resendConfirmationButton instanceof HTMLButtonElement) || !(contactForm instanceof HTMLFormElement)) return;
  const email = contactForm.querySelector('input[type="email"]');
  if (!(email instanceof HTMLInputElement)) return;

  const value = email.value.trim();
  if (!value || !email.checkValidity()) {
    email.setAttribute('aria-invalid', 'true');
    setFormMessage('Enter a valid email address before requesting another verification email.', 'error');
    email.focus();
    return;
  }

  if (!supabase || !turnstileSiteKey) {
    setFormMessage('Secure email resend is temporarily unavailable. Please try again later.', 'error', true);
    return;
  }
  if (turnstileLoadFailed || !turnstileToken) {
    setFormMessage(turnstileLoadFailed
      ? 'The security check could not be completed. Refresh the page and try again.'
      : 'Complete the security check before requesting another email.', 'error', true);
    return;
  }

  contactForm.dataset.formState = 'pending';
  contactForm.setAttribute('aria-busy', 'true');
  resendConfirmationButton.disabled = true;
  resendConfirmationButton.textContent = 'Sending…';
  setFormMessage('Sending a fresh verification email…', 'pending', true);

  try {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: value,
      options: {
        captchaToken: turnstileToken,
        emailRedirectTo: getWaitlistEmailRedirectUrl(),
      },
    });
    if (error) throw error;
    contactForm.dataset.formState = 'success';
    setFormMessage('If this address has a pending signup, a fresh verification email is on its way. Check Spam, Junk, or Outlook’s Other folder.', 'success', true);
    resendConfirmationButton.textContent = 'Sent · wait 60 seconds to resend';
    window.setTimeout(() => {
      resendConfirmationButton.disabled = false;
      resendConfirmationButton.textContent = 'Resend verification email';
    }, 60_000);
  } catch {
    contactForm.dataset.formState = 'error';
    setFormMessage('We could not resend right now. Check the email address or wait a minute before trying again.', 'error', true);
    resendConfirmationButton.disabled = false;
    resendConfirmationButton.textContent = 'Resend verification email';
  } finally {
    turnstileToken = '';
    const turnstileWindow = /** @type {Window & {turnstile?: TurnstileApi}} */ (window);
    if (turnstileWidgetId) turnstileWindow.turnstile?.reset(turnstileWidgetId);
    contactForm.removeAttribute('aria-busy');
  }
});

referralCopyButton?.addEventListener('click', async () => {
  if (!(referralLinkInput instanceof HTMLInputElement) || !referralLinkInput.value) return;
  const label = referralCopyButton.querySelector('[data-copy-label]');
  window.clearTimeout(referralCopyResetTimer);
  try {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(referralLinkInput.value);
    referralCopyButton.setAttribute('data-copied', 'true');
    if (label) label.textContent = 'Copied';
    if (referralFeedback) referralFeedback.textContent = 'Link copied to clipboard.';
    referralCopyResetTimer = window.setTimeout(() => {
      referralCopyButton.removeAttribute('data-copied');
      if (label) label.textContent = 'Copy link';
      if (referralFeedback) referralFeedback.textContent = 'Copy the link to share it.';
    }, 2600);
  } catch {
    referralCopyButton.removeAttribute('data-copied');
    if (label) label.textContent = 'Copy link';
    if (referralUrlDisplay instanceof HTMLAnchorElement) {
      const range = document.createRange();
      range.selectNodeContents(referralUrlDisplay);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    if (referralFeedback) referralFeedback.textContent = 'Link selected. Press Ctrl+C or ⌘C to copy.';
  }
});

document.querySelectorAll('[data-year]').forEach((year) => {
  year.textContent = String(new Date().getFullYear());
});

window.addEventListener('scroll', updateScrollState, { passive: true });
window.addEventListener('resize', updateScrollState);
reducedMotion.addEventListener?.('change', () => window.location.reload());
updateScrollState();
