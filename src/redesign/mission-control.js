import { createClient } from '@supabase/supabase-js';
import './mission-control.css';

const env = /** @type {ImportMeta & { env: { VITE_SUPABASE_URL?: string, VITE_SUPABASE_PUBLISHABLE_KEY?: string } }} */ (import.meta).env;
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabasePublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;

const workflowOrder = [
  'marketing',
  'leads',
  'meetings',
  'support',
  'projects',
  'research',
  'administration',
  'website',
];
const staleAfterMs = 30 * 60 * 1000;
const officeHoursFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function isOfficeOpen(timestamp) {
  const parts = Object.fromEntries(
    officeHoursFormatter
      .formatToParts(new Date(timestamp))
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
  const weekday = parts.weekday;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return weekday !== 'Sat' && weekday !== 'Sun' && minutes >= 9 * 60 && minutes < 17 * 60;
}

function formatUpdatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const SVG = 'http://www.w3.org/2000/svg';
const hourLabel = new Intl.DateTimeFormat([], { hour: 'numeric' });

/** Straight-line chart of workflow runs per hour for the last 24 hours, with a hover readout. */
export function drawRunsChart(root, startTimes) {
  const figure = root.querySelector('[data-mc-chart]');
  const svg = figure?.querySelector('svg');
  const tip = figure?.querySelector('.mc-chart__tip');
  const empty = figure?.querySelector('.mc-chart__empty');
  if (!svg || !tip) return;

  const hour = 36e5;
  const end = Math.floor(Date.now() / hour) * hour;
  const counts = Array(24).fill(0);
  for (const s of startTimes) {
    const i = 23 - Math.floor((end - Math.floor(Date.parse(s) / hour) * hour) / hour);
    if (i >= 0 && i < 24) counts[i] += 1;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  if (empty) empty.hidden = total > 0;
  svg.replaceChildren();
  svg.style.display = total > 0 ? '' : 'none';
  if (total === 0) return;

  const W = 1200, H = 200, L = 34, R = 10, T = 12, B = 28;
  const max = Math.max(3, ...counts);
  const x = (i) => L + (i * (W - L - R)) / 23;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const el = (name, attrs, text) => {
    const n = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text) n.textContent = text;
    svg.append(n);
    return n;
  };

  for (const v of [0, Math.round(max / 2), max]) {
    el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'mc-grid' });
    el('text', { x: L - 6, y: y(v) + 3, class: 'mc-axis', 'text-anchor': 'end' }, String(v));
  }
  el('text', { x: L, y: H - 6, class: 'mc-axis' }, '24h ago');
  el('text', { x: W - R, y: H - 6, class: 'mc-axis', 'text-anchor': 'end' }, 'now');
  const pts = counts.map((v, i) => `${x(i)},${y(v)}`);
  el('polygon', { points: `${x(0)},${y(0)} ${pts.join(' ')} ${x(23)},${y(0)}`, class: 'mc-area' });
  el('polyline', { points: pts.join(' '), class: 'mc-line' });
  const cursor = el('line', { y1: T, y2: H - B, class: 'mc-cursor' });
  const dot = el('circle', { r: 4, class: 'mc-dot' });
  cursor.style.opacity = dot.style.opacity = '0';

  const show = (event) => {
    const box = svg.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const i = Math.min(23, Math.max(0, Math.round(((px - L) / (W - L - R)) * 23)));
    cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i));
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(counts[i]));
    cursor.style.opacity = dot.style.opacity = '1';
    tip.hidden = false;
    tip.textContent = `${hourLabel.format(end - (23 - i) * hour)} · ${counts[i]} ${counts[i] === 1 ? 'run' : 'runs'}`;
    tip.style.left = `${(x(i) / W) * 100}%`;
  };
  const hide = () => { cursor.style.opacity = dot.style.opacity = '0'; tip.hidden = true; };
  svg.onpointermove = show;
  svg.onpointerdown = show;
  svg.onpointerleave = hide;
}

export function mountMissionControlStatus(rootElement) {
  if (!(rootElement instanceof HTMLElement)) {
    throw new TypeError('mountMissionControlStatus requires an HTMLElement.');
  }

  const connection = rootElement.querySelector('[data-mc-connection]');
  const headline = rootElement.querySelector('[data-mc-headline]');
  const message = rootElement.querySelector('[data-mc-message]');
  const updated = rootElement.querySelector('[data-mc-updated]');
  const officeHours = rootElement.querySelector('[data-mc-office-hours]');
  const cards = new Map(
    [...rootElement.querySelectorAll('[data-mc-workflow]')]
      .map((card) => [card.dataset.mcWorkflow, card]),
  );

  if (!supabaseUrl || !supabasePublishableKey) {
    if (connection) connection.textContent = 'Live status unavailable';
    if (headline) headline.textContent = 'Status feed is not configured';
    if (message) message.textContent = 'The Neurovant office cannot reach its status service.';
    rootElement.dataset.state = 'disconnected';
    drawRunsChart(rootElement, []);
    return () => {};
  }

  const supabase = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  let rows = [];
  let hasSnapshot = false;
  let feedConnected = false;
  let refreshError = false;

  function setConnection(label, connected) {
    feedConnected = connected;
    if (connection) connection.textContent = label;
    rootElement.dataset.connection = connected ? 'connected' : 'disconnected';
  }

  function render() {
    const now = Date.now();
    const officeOpen = isOfficeOpen(now);
    if (officeHours) {
      officeHours.textContent = officeOpen
        ? 'Office hours · Open · weekdays 9 AM–5 PM ET'
        : 'Office hours · Closed · weekdays 9 AM–5 PM ET';
    }
    rootElement.dataset.officeHours = officeOpen ? 'open' : 'closed';

    const rowByKey = new Map(rows.map((row) => [row.workflow_key, row]));
    const missing = workflowOrder.filter((key) => !rowByKey.has(key));
    const working = rows.filter((row) => row.status === 'working' && now - Date.parse(row.updated_at) <= staleAfterMs);
    const stale = rows.filter((row) => row.status === 'working' && now - Date.parse(row.updated_at) > staleAfterMs);
    const failed = rows.filter((row) => row.status === 'failed');

    if (!hasSnapshot || refreshError) {
      rootElement.dataset.state = 'disconnected';
      if (headline) headline.textContent = hasSnapshot ? 'Status feed disconnected' : 'Connecting to the office…';
      if (message) message.textContent = hasSnapshot
        ? 'The live connection is unavailable. Reconnecting now.'
        : 'Waiting for the scheduled workflow feed.';
    } else if (!feedConnected) {
      rootElement.dataset.state = 'disconnected';
      if (headline) headline.textContent = 'Status feed disconnected';
      if (message) message.textContent = 'The live connection is unavailable. Reconnecting now.';
    } else if (missing.length > 0) {
      rootElement.dataset.state = 'disconnected';
      if (headline) headline.textContent = 'Status feed incomplete';
      if (message) message.textContent = 'Some workflow statuses are missing from the live feed.';
    } else if (stale.length > 0) {
      rootElement.dataset.state = 'delayed';
      if (headline) headline.textContent = 'Activity update delayed';
      if (message) message.textContent = 'A workflow stopped sending updates. Check the scheduled run before treating the office as idle.';
    } else if (working.length > 0) {
      rootElement.dataset.state = 'working';
      if (headline) headline.textContent = working.length === 1 ? 'The office is working' : 'The office is working';
      if (message) message.textContent = working.map((row) => row.workflow_label).join(' · ');
    } else if (failed.length > 0) {
      rootElement.dataset.state = 'attention';
      if (headline) headline.textContent = 'A workflow needs attention';
      if (message) message.textContent = failed.map((row) => row.workflow_label).join(' · ');
    } else {
      rootElement.dataset.state = 'free';
      if (headline) headline.textContent = 'We are free for any work!';
      if (message) message.textContent = officeOpen
        ? 'The team is available between live workflow runs.'
        : 'All scheduled workflows are standing by.';
    }

    for (const workflowKey of workflowOrder) {
      const card = cards.get(workflowKey);
      if (!(card instanceof HTMLElement)) continue;
      const row = rowByKey.get(workflowKey);
      const detail = card.querySelector('[data-mc-detail]');
      const state = card.querySelector('[data-mc-state]');
      const label = card.querySelector('[data-mc-label]');
      if (!hasSnapshot || refreshError || !feedConnected) {
        if (detail) detail.textContent = hasSnapshot ? 'Live status unavailable' : 'Waiting for the live status feed';
        if (state) state.textContent = hasSnapshot || refreshError ? 'Reconnecting' : 'Connecting';
        card.dataset.state = 'disconnected';
        card.dataset.presence = 'inactive';
        continue;
      }
      if (!row) {
        if (detail) detail.textContent = 'Status unavailable';
        if (state) state.textContent = 'Unavailable';
        card.dataset.state = 'disconnected';
        card.dataset.presence = 'inactive';
        continue;
      }

      if (label) label.textContent = row.workflow_label;
      const isFreshWorking = row.status === 'working' && now - Date.parse(row.updated_at) <= staleAfterMs;
      const isStaleWorking = row.status === 'working' && !isFreshWorking;
      card.dataset.state = isFreshWorking ? 'working' : isStaleWorking ? 'delayed' : row.status;

      const officeAvailable = row.status === 'idle'
        && officeOpen
        && hasSnapshot
        && feedConnected
        && !refreshError
        && missing.length === 0;
      card.dataset.presence = officeAvailable ? 'available' : 'inactive';

      if (isFreshWorking) {
        if (detail) detail.textContent = row.station + ' · ' + row.activity;
        if (state) state.textContent = 'Working';
      } else if (isStaleWorking) {
        if (detail) detail.textContent = 'Last update ' + formatUpdatedAt(row.updated_at);
        if (state) state.textContent = 'Update delayed';
      } else if (row.status === 'failed') {
        if (detail) detail.textContent = 'Last update ' + formatUpdatedAt(row.updated_at);
        if (state) state.textContent = 'Needs attention';
      } else if (officeAvailable) {
        if (detail) detail.textContent = 'Office Floor · Available for work';
        if (state) state.textContent = 'Available';
      } else {
        if (detail) detail.textContent = 'Office Floor · Standing by';
        if (state) state.textContent = 'Standing by';
      }
    }

    const latest = rows
      .map((row) => row.updated_at)
      .filter(Boolean)
      .sort((left, right) => Date.parse(right) - Date.parse(left))[0];
    if (updated) {
      updated.textContent = latest ? 'Last update ' + formatUpdatedAt(latest) : '';
      if (latest) updated.dateTime = latest;
      else updated.removeAttribute('datetime');
    }
  }

  async function refresh() {
    const { data, error } = await supabase
      .from('mission_control_activity')
      .select('workflow_key, workflow_label, status, station, activity, updated_at')
      .order('workflow_key');

    if (error) {
      refreshError = true;
      setConnection('Disconnected · reconnecting', false);
    } else {
      rows = data ?? [];
      hasSnapshot = true;
      refreshError = false;
    }
    render();
    const since = new Date(Date.now() - 24 * 36e5).toISOString();
    const runs = await supabase.from('mission_control_runs').select('started_at').gte('started_at', since).limit(2000);
    drawRunsChart(rootElement, runs.error ? [] : (runs.data ?? []).map((r) => r.started_at));
  }

  const channel = supabase
    .channel('neurovant-mission-control-status')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'mission_control_activity' },
      () => { void refresh(); },
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        refreshError = false;
        setConnection('Live status connected', true);
        void refresh();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setConnection('Disconnected · reconnecting', false);
        render();
      }
    });

  void refresh();
  const staleTimer = window.setInterval(render, 30_000);

  return () => {
    window.clearInterval(staleTimer);
    void supabase.removeChannel(channel);
  };
}
