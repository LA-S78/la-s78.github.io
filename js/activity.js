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
// - Links to other sites open through Discord (an Activity can't open them itself).
// Outside Discord the page shows what the site's own sign-in would see.

const CLIENT_ID = '1524254079235391558'; // the site's Discord app (as in js/main.js)
const LAUNCH_KEY = 'activity-launch'; // Discord's launch values, for coming back from a tool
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
      const hit = words.every((w) => text.includes(w));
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

function say(text) {
  status.textContent = text || '';
  status.hidden = !text;
}

/** Discord's sign-in: a code from Discord, swapped by /api/verify for the site's login pass. */
async function signIn(sdk) {
  say(t('activity.signing_in'));
  try {
    const { code } = await sdk.commands.authorize({
      client_id: CLIENT_ID,
      response_type: 'code',
      state: '',
      prompt: 'none',
      scope: ['identify'],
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
    // Tells Discord who this is, for what the Activity asks of it later (not needed for the menu)
    if (data.access_token)
      await sdk.commands.authenticate({ access_token: data.access_token }).catch(() => {});
  } catch (err) {
    console.error('Activity sign-in:', err);
    say(t('activity.sign_in_failed'));
  }
}

async function startInDiscord() {
  // Back from a tool page: the address no longer has Discord's launch values; put them back.
  try {
    if (params.has('frame_id')) sessionStorage.setItem(LAUNCH_KEY, location.search);
    else if (sessionStorage.getItem(LAUNCH_KEY))
      history.replaceState(null, '', location.pathname + sessionStorage.getItem(LAUNCH_KEY));
  } catch {
    // no session storage: only a fresh launch works
  }
  say(t('activity.connecting'));
  // Discord's SDK says hello to the page that opened this one (document.referrer), or to
  // anyone if there was none. Here that page is our own (the site's root sending Discord's
  // launch on, or a tool page's Portal button), so the hello never reached Discord: the
  // Activity sat unsigned-in with no error (owner report, 2026-12-08). Our own address
  // doesn't count as the opener.
  try {
    if (document.referrer && new URL(document.referrer).origin === location.origin)
      Object.defineProperty(document, 'referrer', { value: '', configurable: true });
  } catch {
    // an unreadable referrer: left as it is
  }
  const { DiscordSDK } = await import('/js/discord-sdk.js');
  const sdk = new DiscordSDK(CLIENT_ID);
  // The account pill's Sign in / Refresh: through Discord, never the website's login page
  // (which can't open inside Discord)
  window.triggerDiscordLogin = () => signIn(sdk);
  const answered = await Promise.race([
    sdk.ready().then(() => true),
    new Promise((done) => setTimeout(() => done(false), 15000)),
  ]);
  if (!answered) return say(t('activity.no_answer'));
  say('');

  // Links to other sites go through Discord (it asks the person first)
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest('a[href]');
      if (!a) return;
      const url = new URL(a.href, location.href);
      if (url.origin === location.origin || !/^https?:$/.test(url.protocol)) return;
      e.preventDefault();
      sdk.commands.openExternalLink({ url: url.href }).catch(() => {});
    },
    true,
  );
  if (!signedIn()) await signIn(sdk);
}

render();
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
