// The Discord Activity's menu (portal/activity.html; owner, 2026-12-08).
//
// Discord opens the Activity at the site's root with its launch values in the address
// (frame_id, instance_id, ...), which the home page passes on to this page. Here:
// - Discord's SDK (js/discord-sdk.js, @discord/embedded-app-sdk bundled as it is) says hello
//   to Discord, then signs the person in: Discord gives a code, /api/verify swaps it for the
//   site's own login pass (as the website's Discord login does), kept the same way.
// - The menu shows the sections the person can use, highest first, as tiles. Typing in the
//   search box narrows them to the matching tools (as a list, with what each is for) and lists
//   matching sections of the guides and rules below (js/main.js initSearchEngine).
// - The Capitol card says who holds the Capitol and who takes it next (tap to switch), from
//   /api/calendar's rotation, in the calendar's own words.
// - Discord's hello, pictures from other sites and links to them: js/activity-frame.js,
//   shared with the tool pages.
// Outside Discord the page shows what the site's own sign-in would see.

import { connect, hasToken, launchQuery, useToken } from '/js/activity-frame.js';

const CLIENT_ID = '1524254079235391558'; // the site's Discord app (as in js/main.js)
const LEVELS = { player: 1, officer: 2, steward: 3 };

const t = (key, vars) => (window.t ? window.t(key, vars) : key);
const params = new URLSearchParams(location.search);
const inDiscord = params.has('frame_id') || /\.discordsays\.com$/.test(location.hostname);
const status = document.getElementById('act-status');

function stored(key) {
  try {
    const v = localStorage.getItem(key);
    return v && v !== 'undefined' && v !== 'null' ? v : '';
  } catch {
    return '';
  }
}

/** Whether the saved sign-in can still be used: a guest's (no pass), or a pass not expired. */
function signedIn() {
  if (!stored('auth-username')) return false;
  if ((stored('auth-role') || 'public') === 'public') return true;
  try {
    const pass = stored('auth-session');
    const data = JSON.parse(atob(pass.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return Number(data.exp) > Date.now();
  } catch {
    return false;
  }
}

/** The highest section the saved sign-in can use. */
function level() {
  if (!signedIn()) return LEVELS.player;
  if (stored('auth-steward') === 'true' && stored('auth-session')) return LEVELS.steward;
  const role = stored('auth-role');
  return role === 'R4' || role === 'R5' ? LEVELS.officer : LEVELS.player;
}

/** A tool for one alliance (data-alliance): its members' and Stewards' only. */
function forMyAlliance(tool) {
  const only = tool.dataset.alliance;
  if (!only || !signedIn()) return !only;
  if (stored('auth-steward') === 'true' && stored('auth-session')) return true;
  // The Lantern's testers (WLO's game; api/_lantern_testers.js)
  if (
    only.toUpperCase() === 'WLO' &&
    stored('auth-lantern-tester') === 'true' &&
    stored('auth-session')
  )
    return true;
  return stored('auth-alliance').toUpperCase() === only.toUpperCase();
}

const fold = (text) => String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const search = document.getElementById('searchInput');

function render() {
  const mine = level();
  const words = fold(search?.value || '')
    .split(/\s+/)
    .filter(Boolean);
  document.getElementById('act-menu').classList.toggle('is-searching', words.length > 0);
  document.querySelectorAll('.act-sec').forEach((s) => {
    let any = false;
    s.querySelectorAll('.act-tool').forEach((tool) => {
      const text = fold(tool.textContent);
      const hit = words.every((w) => text.includes(w)) && forMyAlliance(tool);
      tool.hidden = !hit;
      any ||= hit;
    });
    s.hidden = LEVELS[s.dataset.sec] > mine || !any;
  });
  // Guides and rules: from two letters (the site search's own rule)
  document.getElementById('act-found').hidden = (search?.value || '').trim().length < 2;
  const sub = document.getElementById('ui-subtitle');
  const top = Object.keys(LEVELS).find((k) => LEVELS[k] === mine);
  if (sub) sub.textContent = t(`activity.sub_${top}`);
}
search?.addEventListener('input', render);

// ---------- The Capitol card ----------
// Two views, from the cycle's four weeks (/api/calendar status.rotation, one Capitol seat a
// week, captured on Friday): who holds the Capitol now (this week's alliance once Friday's
// capture is done, else last week's) and who takes it next (this week's before Friday, else
// next week's). A view whose alliance isn't known is left out: last cycle's last week (in
// week 1, before Friday) isn't sent, and next cycle's first is decided at its reset.
const cap = document.getElementById('act-cap');
let capViews = [];
let capShown = 0;

// A window this wide shows both views side by side (owner report, 2026-12-14: on a computer
// the card was one short line across the whole width), so there's nothing to tap
const capWide = matchMedia('(min-width: 700px)');

/** One view into the card's labels (suffix '' for the first, '-2' for the second); its words. */
function fillCap(v, suffix) {
  document.getElementById(`act-cap-label${suffix}`).textContent = t(v.label);
  const who = document.getElementById(`act-cap-who${suffix}`);
  who.textContent = v.seat.tag
    ? `[${v.seat.tag}]`
    : v.noKing
      ? t('calendar.badge_no_king')
      : t('calendar.rank', { rank: v.seat.seat });
  who.classList.toggle('ally-text', Boolean(v.seat.color));
  who.style.setProperty('--ally', v.seat.color || '');
  document.getElementById(`act-cap-when${suffix}`).textContent = t(v.when);
  return `${t(v.label)}: ${who.textContent}. ${t(v.when)}.`;
}

function drawCap() {
  const both = capWide.matches && capViews.length > 1;
  if (both) capShown = 0;
  const v = capViews[capShown];
  if (!v) return;
  const words = fillCap(v, '');
  const other = capViews[1 - capShown];
  document.getElementById('act-cap-other').hidden = !both;
  if (both) {
    cap.disabled = true;
    document.getElementById('act-cap-dots').innerHTML = '';
    cap.setAttribute('aria-label', `${words} ${fillCap(other, '-2')}`);
  } else {
    document.getElementById('act-cap-dots').innerHTML =
      capViews.length > 1
        ? capViews.map((_, i) => `<i${i === capShown ? ' class="on"' : ''}></i>`).join('')
        : '';
    cap.disabled = capViews.length < 2;
    cap.setAttribute('aria-label', words + (other ? ` ${t(other.show)}` : ''));
  }
  // The holder's banner, for this week's alliance (the one the calendar's card shows)
  import('/js/ally-pics.js')
    .then(({ showAllyPic }) => showAllyPic(cap, v.isThisWeek ? v.image : null))
    .catch(() => {});
}

async function loadCapitol() {
  try {
    const res = await fetch('/api/calendar');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const status = data.status || {};
    const weeks = status.rotation || [];
    const week = (n) => weeks.find((r) => r.week === n);
    const now = Number(status.currentWeekNumber);
    const captured = Boolean(status.capitolCaptured);
    const holder = captured ? week(now) : week(now - 1);
    const next = captured ? week(now + 1) : week(now);
    capViews = [];
    if (holder)
      capViews.push({
        seat: holder,
        label: 'calendar.current_holder',
        when: 'calendar.captured_friday',
        show: 'activity.cap_show_current',
      });
    if (next)
      capViews.push({
        seat: next,
        label: 'calendar.next_holder',
        show: 'activity.cap_show_next',
        when:
          !captured && status.isCaptureDay ? 'calendar.captures_today' : 'calendar.captures_friday',
      });
    // The Capitol frozen (a season pause, api/_season_pause.js): one view, the King (or no
    // King yet), and no capture
    const frozen = status.pause?.capitol;
    if (frozen) {
      capViews = [
        {
          seat: {
            // The King as the server spells it ([BOTS] from capitolHolder)
            tag: frozen.king
              ? String(data.capitolHolder || '').replace(/^\[|\]$/g, '') || frozen.king
              : null,
            color: data.capitolHolderColor || null,
            week: now,
          },
          noKing: !frozen.king,
          label: frozen.king ? 'calendar.king_label' : 'calendar.capitol_label',
          when: 'calendar.no_capture',
          show: 'activity.cap_show_current',
        },
      ];
    }
    capViews.forEach((v) => {
      v.isThisWeek = v.seat.week === now;
      v.image = data.capitolHolderImage || null;
    });
    capShown = 0;
    cap.hidden = capViews.length === 0;
    drawCap();
  } catch (err) {
    console.warn('Capitol card:', err.message);
    cap.hidden = true;
  }
}

capWide.addEventListener('change', drawCap);

cap.addEventListener('click', () => {
  if (capViews.length < 2) return;
  capShown = 1 - capShown;
  drawCap();
});

function say(text) {
  status.textContent = text || '';
  status.hidden = !text;
}

/** Discord's sign-in: a code from Discord, swapped by /api/verify for the site's login pass. */
async function signIn(sdk, { quiet = false } = {}) {
  if (!quiet) say(t('activity.signing_in'));
  try {
    const { code } = await sdk.commands.authorize({
      client_id: CLIENT_ID,
      response_type: 'code',
      state: '',
      prompt: 'none',
      // rpc.activities.write: the status under people's names (js/activity-frame.js)
      scope: ['identify', 'rpc.activities.write'],
    });
    const res = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, activity: true }),
    });
    if (!res.ok) throw new Error(`verify ${res.status}`);
    const data = await res.json();
    window.storeSignIn?.(data);
    say('');
    window.renderIdentityPill?.();
    render();
    // Tells Discord who this is, and sets the status (js/activity-frame.js)
    if (data.access_token) await useToken(sdk, data.access_token);
  } catch (err) {
    console.error('Activity sign-in:', err);
    if (!quiet) say(t('activity.sign_in_failed'));
  }
}

async function startInDiscord() {
  // Back from a tool page: the address no longer has Discord's launch values; put them back
  const query = launchQuery();
  if (!params.has('frame_id') && query) history.replaceState(null, '', location.pathname + query);
  say(t('activity.connecting'));
  // The account pill's Sign in / Refresh: through Discord, never the website's login page
  // (which can't open inside Discord)
  window.triggerDiscordLogin = () => connect().then((sdk) => sdk && signIn(sdk));
  // Discord's hello, pictures and links to other sites: js/activity-frame.js
  const sdk = await connect();
  if (!sdk) return say(t('activity.no_answer'));
  say('');
  if (!signedIn()) await signIn(sdk);
  // Signed in on the website before: once per Activity, quietly, for Discord's token (the
  // status; the pass gets the latest roles too)
  else if (!hasToken()) await signIn(sdk, { quiet: true });
  openFromButton(query);
}

/**
 * Opened from a turn ping's button (api/_board_pings.js; step 6c): the launch carries
 * custom_id=board-s<season>, so it goes straight to that season's planning board. Once per
 * launch: back on the menu, the menu stays.
 */
function openFromButton(query) {
  const launch = new URLSearchParams(query);
  const season = /^board-s([12])$/.exec(launch.get('custom_id') || '')?.[1];
  if (!season) return;
  const key = `activity-opened:${launch.get('instance_id') || launch.get('frame_id') || ''}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    return; // no storage: no way to open it only once, so the menu stays
  }
  const lang = document.documentElement.lang || 'en';
  location.href = `/${lang}/alliance.html?season=${season}#nap-territory`;
}

render();
loadCapitol();
window.addEventListener('storage', (e) => {
  if (e.key && e.key.startsWith('auth-')) render();
});
if (inDiscord) {
  startInDiscord().catch((err) => {
    console.error('Activity:', err);
    say(t('activity.sign_in_failed'));
  });
} else {
  say(t('activity.outside_discord'));
}
