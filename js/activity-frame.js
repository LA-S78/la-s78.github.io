// Every page inside the Discord Activity (owner, 2026-12-08): the link to Discord, shared by
// the menu (js/activity.js) and the tool pages (loaded by js/main.js when the page is on
// <app id>.discordsays.com).
//
// - Pictures from other sites go through Discord's proxy: an Activity may only load from its
//   own address, so a Discord profile picture or a player's picture from the game's server
//   would be blocked. Their addresses are rewritten to the URL mappings set in the Discord
//   Developer Portal (docs/HOWTO.md, "Set up the Discord Activity"): MAPPINGS below.
// - Links to other sites open through Discord, which asks the person first (an Activity can't
//   open them itself; clicked as they are, they'd do nothing).
// - connect() says hello to Discord once per page and gives the SDK for sign-in.
// - The status under people's names says "Watching" rather than Discord's usual "Playing"
//   (owner, 2026-12-08: the site isn't a game); set on every page, as each page's link to
//   Discord is its own (useToken).

/** Discord's URL mappings for other sites (the root mapping, /, is the site itself). */
export const MAPPINGS = [
  { prefix: '/discord-cdn', target: 'cdn.discordapp.com' },
  { prefix: '/game-images', target: 'phs-image.globallap.com' },
  // Ably, the planning board's live updates (js/map-session.js, step 6b): its connection
  { prefix: '/ably', target: 'main.realtime.ably.net' },
];
const CLIENT_ID = '1524254079235391558'; // the site's Discord app (as in js/main.js)
const LAUNCH_KEY = 'activity-launch'; // Discord's launch values, kept by the menu for the tab
const WAIT_MS = 15000;
const TOKEN_KEY = 'activity-token'; // Discord's token for this tab, from the sign-in

/** Discord's launch values: in the address on the menu, else as kept for this tab. */
export function launchQuery() {
  const here = new URLSearchParams(location.search);
  try {
    if (here.has('frame_id')) sessionStorage.setItem(LAUNCH_KEY, location.search);
    return here.has('frame_id') ? location.search : sessionStorage.getItem(LAUNCH_KEY) || '';
  } catch {
    return here.has('frame_id') ? location.search : '';
  }
}

/** Whether this tab has Discord's token from a sign-in (else the menu asks for one). */
export function hasToken() {
  try {
    return Boolean(sessionStorage.getItem(TOKEN_KEY));
  } catch {
    return false;
  }
}

/**
 * Tells Discord who this is (its token from the sign-in, kept for the tab when given) and
 * sets the status: "Watching" (type 3). Discord's wording around it is its own.
 */
export async function useToken(sdk, token) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else token = sessionStorage.getItem(TOKEN_KEY);
  } catch {
    // storage refused: this page only
  }
  if (!sdk || !token) return;
  try {
    await sdk.commands.authenticate({ access_token: token });
  } catch {
    try {
      sessionStorage.removeItem(TOKEN_KEY); // expired: the menu signs in again next time
    } catch {
      // nothing kept
    }
    return;
  }
  await sdk.commands.setActivity({ activity: { type: 3 } }).catch((err) => {
    console.warn('Activity status:', err?.message || err);
  });
}

let sdkPromise = null;

/**
 * The page's link to Discord: the SDK once Discord has answered, or null (no launch values,
 * or no answer within 15 seconds). Pictures and links are taken care of from the first call.
 */
export function connect() {
  sdkPromise ||= start();
  return sdkPromise;
}

async function start() {
  const query = launchQuery();
  if (!new URLSearchParams(query).has('frame_id')) return null;
  // Discord's SDK says hello to the page that opened this one (document.referrer), or to
  // anyone if there was none. Here that page is our own (the site's root sending Discord's
  // launch on, or the previous page in the Activity), so the hello never reached Discord: no
  // sign-in and no error (owner report, 2026-12-08). Our own address doesn't count.
  try {
    if (document.referrer && new URL(document.referrer).origin === location.origin)
      Object.defineProperty(document, 'referrer', { value: '', configurable: true });
  } catch {
    // an unreadable referrer: left as it is
  }
  // Links to other sites: caught from the start, opened once Discord has answered
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a) return;
      const url = new URL(a.href, location.href);
      if (url.origin === location.origin || !/^https?:$/.test(url.protocol)) return;
      e.preventDefault();
      connect().then((sdk) => sdk?.commands.openExternalLink({ url: url.href }).catch(() => {}));
    },
    true,
  );
  const { DiscordSDK, patchUrlMappings } = await import('/js/discord-sdk.js');
  // Pictures: every src on the page, now and as scripts add them; and sockets, for the planning
  // board's live updates (Ably). Fetch and XHR stay: the pages only call the site's own /api
  patchUrlMappings(MAPPINGS, {
    patchFetch: false,
    patchWebSocket: true,
    patchXhr: false,
    patchSrcAttributes: true,
  });
  // The SDK reads the launch values from the address; a tool page's address doesn't have them
  class PageSDK extends DiscordSDK {
    _getSearch() {
      return query;
    }
  }
  const sdk = new PageSDK(CLIENT_ID);
  const answered = await Promise.race([
    sdk.ready().then(() => true),
    new Promise((done) => setTimeout(() => done(false), WAIT_MS)),
  ]);
  if (!answered) return null;
  useToken(sdk); // a token from an earlier page of this Activity: the status again
  return sdk;
}
