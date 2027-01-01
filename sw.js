---
permalink: /sw.js
---
/*
   NOTE: This file is a Jekyll-processed template (the front matter above and the Liquid
   tag below). The build puts `const precacheList = [...]` at the top
   (_scripts/precache_list.rb): every file of the app shell with a short fingerprint
   (revision) of its contents.

   The site's own service worker: no outside library. (Until November 2026 it used
   Google's Workbox, downloaded from storage.googleapis.com every time the worker started,
   which a browser cannot check; owner decision to replace it.) It does five jobs:
     1. keeps the app shell for offline use: the shared styles, scripts and small images, the
        pages of the reader's language, every page of any other language the reader switches
        to (owner, 2026-12-20), and any other page the reader opens; on an update it
        downloads only the files whose fingerprint changed;
     2. keeps up to 100 other images for 30 days;
     3. live data (/api/state, /api/calendar): always fresh when online, last good copy offline;
     4. offline, a page that was never saved opens the Home page in the reader's language;
     5/6. the update toast, and the rescue for pages too old to show it (unchanged).
*/
// --- CACHE BUSTER ---
// This Liquid tag changes on every build, forcing the file bytes to change.
// This guarantees iOS detects the update and triggers your PWA Toast.
const SW_VERSION = '{{ site.time | date: "%s" }}';

const SHELL_CACHE = `asylum-shell-${SW_VERSION}`;
// (v2, 2026-12-23: the first store kept a picture for 30 days without ever looking again, so
// repainted pictures, the game's black flames among them, stayed old; it's removed)
const IMAGE_CACHE = 'asylum-image-cache-v2';
const LIVE_CACHE = 'asylum-live-data';
const LIVE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // older offline copies aren't used
const IMAGE_MAX_ENTRIES = 100;
const IMAGE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const IMAGE_FRESH_MS = 24 * 60 * 60 * 1000; // older than this: shown, and fetched again behind
const LANGS = /^\/(en|de|es|fr|it|ru|tr|uk)\//;

const shellList = typeof precacheList !== 'undefined' ? precacheList : [];
// Saved under its plain address (no ?__WB_REVISION__=… as Workbox did, which could end up in
// the address bar); the fingerprint rides along in a header.
const SHELL_URLS = new Set(shellList.map((e) => e.url));
const REVISIONS = new Map(shellList.map((e) => [e.url, e.revision]));
// Which languages this phone reads, kept in the shell copy (for an update with no page open)
const LANGUAGES_KEY = '/__asylum/languages';

/** The language folder of a path ('de' for /de/rules.html), or null for shared files. */
const langOf = (path) => (path.match(LANGS) || [])[1] || null;

// ---------- 1. The app shell ----------

/** A copy of `url` with this fingerprint, already on the device (this worker's earlier
 *  versions, or what Workbox saved before November 2026), or null. */
async function savedShellCopy(url, revision) {
  for (const name of await caches.keys()) {
    if (name === SHELL_CACHE) continue;
    const cache = await caches.open(name);
    if (name.startsWith('asylum-shell-')) {
      const hit = await cache.match(url);
      if (hit && hit.headers.get('X-Revision') === revision) return hit;
    } else if (name.startsWith('workbox-precache')) {
      const hit = await cache.match(`${url}?__WB_REVISION__=${revision}`);
      if (hit) return hit;
    }
  }
  return null;
}

/** Stores `response` under the plain address, with its fingerprint. */
async function putShell(cache, url, revision, response) {
  const headers = new Headers(response.headers);
  headers.set('X-Revision', revision);
  await cache.put(url, new Response(await response.blob(), { status: 200, headers }));
}

/**
 * What this version saves on install. The list has every file in all eight languages, but a
 * phone only needs:
 *   - the shared files (styles, scripts, images, files outside the language folders);
 *   - every page of the reader's languages: those of the open page(s) and those remembered
 *     from last time (any language the reader switched to stays kept: keepLanguage), else
 *     English;
 *   - any other page this phone already saved (a page of another language it visited), so
 *     an update refreshes it too and it never goes stale.
 * Workbox (before November 2026) saved all languages: its copy is only used to avoid
 * downloading files again, not to decide what to keep.
 */
async function installList() {
  const langs = new Set();
  for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
    const lang = langOf(new URL(page.url).pathname);
    if (lang) langs.add(lang);
  }
  const alreadySaved = new Set();
  for (const name of await caches.keys()) {
    if (!name.startsWith('asylum-shell-') || name === SHELL_CACHE) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) alreadySaved.add(new URL(request.url).pathname);
    const remembered = await cache.match(LANGUAGES_KEY);
    if (remembered) (await remembered.json().catch(() => [])).forEach((lang) => langs.add(lang));
  }
  if (!langs.size) langs.add('en');
  const list = shellList.filter(({ url }) => {
    const lang = langOf(url);
    return !lang || langs.has(lang) || alreadySaved.has(url);
  });
  return { list, langs: [...langs] };
}

/** Fills the new shell copy: unchanged files are copied from the device, changed ones are
 *  downloaded (bypassing the browser's own cache). Six at a time. Any failure fails the
 *  install, so a half-saved version never takes over (the browser retries later). */
async function fillShell() {
  const cache = await caches.open(SHELL_CACHE);
  const { list, langs } = await installList();
  await cache.put(LANGUAGES_KEY, new Response(JSON.stringify(langs), { headers: { 'content-type': 'application/json' } }));
  const queue = [...list];
  const worker = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const { url, revision } = entry;
      if (await cache.match(url)) continue; // already done (an install that was retried)
      const saved = await savedShellCopy(url, revision);
      if (saved) {
        await putShell(cache, url, revision, saved);
        continue;
      }
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      await putShell(cache, url, revision, response);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

self.addEventListener('install', (event) => {
  event.waitUntil(fillShell());
});

/**
 * A page opened in a language this phone doesn't keep yet (the reader switched language):
 * that language is kept from now on, and all its pages are saved in the background, three at
 * a time. Best effort: a file that fails is simply fetched when opened, and the next update
 * fills the rest (installList reads the kept languages).
 */
const keeping = new Set();
async function keepLanguage(lang) {
  if (!lang || keeping.has(lang)) return;
  keeping.add(lang);
  try {
    const cache = await caches.open(SHELL_CACHE);
    const saved = await cache.match(LANGUAGES_KEY);
    const langs = saved ? await saved.json().catch(() => []) : [];
    if (langs.includes(lang)) return;
    const queue = shellList.filter(({ url }) => langOf(url) === lang);
    let reached = false; // the network answered (or nothing was missing): not an offline visit
    let missing = false;
    const worker = async () => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        try {
          if (await cache.match(entry.url)) continue;
          missing = true;
          const response = await fetch(entry.url, { cache: 'no-cache' });
          reached = true;
          if (response.ok) await putShell(cache, entry.url, entry.revision, response);
        } catch {
          // offline or a failed file: left for when it's opened, or the next update
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    // Kept from now on (the next update saves it all again). Not when the visit was offline:
    // the page shown then was the Home page, not that language.
    if (reached || !missing) {
      const now = await cache.match(LANGUAGES_KEY);
      const latest = now ? await now.json().catch(() => []) : [];
      if (!latest.includes(lang))
        await cache.put(
          LANGUAGES_KEY,
          new Response(JSON.stringify([...latest, lang]), { headers: { 'content-type': 'application/json' } }),
        );
    }
  } finally {
    keeping.delete(lang);
  }
}

// Once this version is in charge: remove older shell copies and Workbox's old caches.
// (The image and live-data stores are kept: they don't depend on the version.)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        const old =
          (name.startsWith('asylum-shell-') && name !== SHELL_CACHE) ||
          name.startsWith('workbox-') ||
          name === 'asylum-image-cache';
        if (old) await caches.delete(name);
      }
    })(),
  );
});

/** The shell file a request asks for, or null: the exact address, or with index.html / .html
 *  added (as /en/ or /en/rules), ignoring utm_ tracking parameters. Other query strings are
 *  not in the shell (a page that reads them is fetched from the network). */
function shellUrlFor(url) {
  // ?v= is a file's fingerprint (_scripts/asset_stamp.rb): the saved copy is that version.
  // ?app= says the Android app opened the page (js/main.js): the same page.
  const params = [...url.searchParams.keys()].filter((k) => !k.startsWith('utm_') && k !== 'v' && k !== 'app');
  if (params.length) return null;
  const path = url.pathname;
  for (const candidate of [path, path.endsWith('/') ? `${path}index.html` : `${path}.html`]) {
    if (SHELL_URLS.has(candidate)) return candidate;
  }
  return null;
}

// ---------- 2. Other images ----------

async function imageFromCacheOrNetwork(request, event) {
  const cache = await caches.open(IMAGE_CACHE);
  const saved = await cache.match(request);
  const savedAt = Number(saved?.headers.get('X-Saved-At') || 0);
  const fromNetwork = async () => {
    const response = await fetch(request);
    if (response.ok) {
      // A copy that can't be kept (the device's storage is full) is no reason to lose the
      // picture just fetched (2026-12-24: the failed save counted as being offline, so an
      // old copy was shown, or none)
      try {
        const headers = new Headers(response.headers);
        headers.set('X-Saved-At', String(Date.now()));
        await cache.put(request, new Response(await response.clone().blob(), { status: 200, headers }));
        // Keep the newest IMAGE_MAX_ENTRIES (the store lists entries oldest first)
        const keys = await cache.keys();
        for (const key of keys.slice(0, Math.max(0, keys.length - IMAGE_MAX_ENTRIES))) await cache.delete(key);
      } catch (err) {
        console.warn('Picture not kept for offline:', err);
      }
    }
    return response;
  };
  if (saved && Date.now() - savedAt < IMAGE_MAX_AGE_MS) {
    // A day old: shown at once, and fetched again behind it, so a repainted picture is at
    // most a day and one visit late
    if (Date.now() - savedAt >= IMAGE_FRESH_MS) event?.waitUntil(fromNetwork().catch(() => {}));
    return saved;
  }
  try {
    return await fromNetwork();
  } catch (err) {
    if (saved) return saved; // offline: an expired copy beats none
    throw err;
  }
}

// ---------- 3. Live data ----------
// Always fetched fresh when online; the last good answer is kept, so offline the pages show
// the most recent live data seen (marked with an X-Offline-Copy header holding when it was
// saved). Requests add a changing ?t=... to avoid stale copies, so answers are stored
// without it.

async function liveData(request) {
  const key = new URL(request.url);
  key.searchParams.delete('t');
  const cache = await caches.open(LIVE_CACHE);
  let response;
  try {
    response = await fetch(request);
  } catch (err) {
    const saved = await cache.match(key.href);
    // Not a copy more than 7 days old (js/live-data-notice.js has the same limit)
    const savedAt = Date.parse(saved?.headers.get('X-Offline-Copy') || '');
    if (saved && Date.now() - savedAt < LIVE_MAX_AGE_MS) return saved;
    if (saved) await cache.delete(key.href);
    throw err;
  }
  // Kept for offline; a copy that can't be kept (storage full) doesn't cost the fresh answer
  // (2026-12-24: the failed save counted as being offline, so the page got an old answer
  // marked as an offline copy, or an error)
  try {
    // Only what anyone may see is kept (2026-12-23): not an answer to a signed-in request,
    // nor one the server marked private (a Steward's player lookup stayed here after
    // sign-out), nor a search (one copy per thing typed, never removed)
    const open =
      !request.headers.get('Authorization') &&
      !/no-store|private/.test(response.headers.get('Cache-Control') || '') &&
      !key.searchParams.has('q');
    // (a copy kept before that rule, or before an alliance's events needed sign-in, goes)
    if (response.ok && !open && key.pathname === '/api/calendar' && key.searchParams.has('alliance'))
      await cache.delete(key.href);
    if (response.ok && open) {
      const headers = new Headers(response.headers);
      headers.set('X-Offline-Copy', new Date().toISOString());
      const saved = new Response(await response.clone().blob(), { status: response.status, headers });
      await cache.put(key.href, saved);
      // (an answer asked for by version, the stats: the copies of earlier versions go)
      if (key.searchParams.has('v')) {
        const same = (u) => {
          const other = new URL(u);
          other.searchParams.delete('v');
          const mine = new URL(key.href);
          mine.searchParams.delete('v');
          return other.href === mine.href;
        };
        for (const kept of await cache.keys())
          if (kept.url !== key.href && same(kept.url)) await cache.delete(kept);
      }
    }
  } catch (err) {
    console.warn('Live data not kept for offline:', err);
  }
  return response;
}

// ---------- 4. Pages that weren't saved ----------
// Straight from the network; offline, the Home page in the reader's language (always saved).

async function homeFallback(request, err) {
  const path = new URL(request.url).pathname;
  const lang = (path.match(LANGS) || [])[1] || 'en';
  const shell = await caches.open(SHELL_CACHE);
  for (const url of [`/${lang}/index.html`, '/en/index.html', '/index.html']) {
    const saved = await shell.match(url);
    if (saved) return saved;
  }
  throw err;
}

async function pageOrHomeFallback(request) {
  try {
    return await fetch(request);
  } catch (err) {
    return homeFallback(request, err);
  }
}

// ---------- Routing ----------

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // other sites: the browser handles them

  if (url.pathname === '/api/state' || url.pathname === '/api/calendar') {
    event.respondWith(liveData(request));
    return;
  }

  const shellUrl = shellUrlFor(url);
  // A page opened in another language: that whole language is kept too (keepLanguage)
  // (a page visit: a navigation, or Turbo's fetch of a page, which asks for HTML)
  const pageVisit =
    request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');
  if (shellUrl && pageVisit) event.waitUntil(keepLanguage(langOf(shellUrl)));
  if (shellUrl) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const saved = await cache.match(shellUrl);
        // A file asked for by a fingerprint (?v=) that isn't this version's: a newer page is
        // asking (one that came from the network while an update waits for its toast: a
        // link with a ?token=, Steward Tools, the Activity). It gets the newer file from the
        // network, not this version's older one (2026-12-23: new pages ran old scripts).
        // Offline, the saved one.
        const asked = url.searchParams.get('v');
        if (saved && asked && !(REVISIONS.get(shellUrl) || '').startsWith(asked)) {
          return fetch(request).catch(() => saved);
        }
        if (saved) return saved;
        // Not saved yet (a page of another language, or the first visit while installing):
        // from the network, and saved with its fingerprint, so it works offline next time
        // and the next update refreshes it
        // (offline, a page of a language not kept: the Home page, as for pages never saved)
        const response = await fetch(request).catch((err) =>
          pageVisit ? homeFallback(request, err) : Promise.reject(err),
        );
        if (response.ok && REVISIONS.has(shellUrl) && !response.headers.get('X-Revision')) {
          event.waitUntil(putShell(cache, shellUrl, REVISIONS.get(shellUrl), response.clone()));
        }
        return response;
      })(),
    );
    return;
  }

  if (/\.(?:png|gif|jpg|jpeg|svg|webp)$/i.test(url.pathname)) {
    event.respondWith(imageFromCacheOrNetwork(request, event));
    return;
  }

  const isPage =
    request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');
  if (isPage) event.respondWith(pageOrHomeFallback(request));
  // Everything else: the browser fetches it as if there were no worker.
});

// 5. Listen for the update command from the UI
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 5b. A notification tapped (the Lantern's alerts, js/lantern.js): back to its page, the open
//     tab if there is one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url;
  if (!url || new URL(url).origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const tab = tabs.find((c) => c.url.split('#')[0] === url.split('#')[0]);
      if (tab) return tab.focus();
      return self.clients.openWindow(url);
    })(),
  );
});

// 5c. Phone alerts (api/_lantern_alerts.js): a message from the push service, shown as a
//     notification (tag ln-<kind>, one a kind; the page closes them when opened, js/lantern.js). Not while the
//     game's page is open and in front, where the news shows anyway; except on iPhone and iPad,
//     where every message must show one.
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  if (!d.title) return;
  event.waitUntil(
    (async () => {
      // (Macintosh: an iPad says so too, and Safari on a Mac has the same rule. Chrome, Edge
      // and Firefox on a Mac say Macintosh as well and don't: they showed an alert for
      // everything while the game was open, until 2026-12-23)
      const ua = self.navigator.userAgent;
      const apple =
        /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua));
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const watching = tabs.some(
        (c) => c.visibilityState === 'visible' && c.focused && /lantern\.html/.test(c.url),
      );
      if (watching && !apple) return;
      const url = new URL(
        /^\/(?:[a-z]{2}\/)?lantern\.html$/.test(d.url || '') ? d.url : '/lantern.html',
        self.location.origin,
      ).href;
      await self.registration.showNotification(d.title, {
        body: String(d.body || ''),
        // One per kind (the server's tag: ln-round, ln-low, …), so a sticker's alert
        // doesn't take the place of an unread "the fire is nearly out"
        tag: /^ln-[a-z]{1,12}$/.test(d.tag || '') ? d.tag : 'ln-alert',
        renotify: true,
        icon: '/images/favicon.png',
        timestamp: Number(d.at) || Date.now(),
        data: { url },
      });
    })(),
  );
});

// 6. Rescue for pages too old to show the update toast (before November 2026): without it
//    nothing ever tells a new version to take over, so it would wait forever. A new version
//    asks the open pages first; current pages answer (js/main.js) and show the toast as
//    usual. If none answers within 2 s, the new version takes over by itself and reloads
//    those pages, so they get the new files. (The first install, with nothing to replace,
//    is untouched.)
let tookOverAlone = false;
self.addEventListener('install', (event) => {
  if (!self.registration.active) return;
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (pages.length === 0) return; // nothing open: it takes over on the next visit anyway
      const answered = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 2000);
        self.addEventListener('message', function onAnswer(e) {
          if (e.data && e.data.type === 'SW_TOAST_SHOWN') {
            clearTimeout(timer);
            self.removeEventListener('message', onAnswer);
            resolve(true);
          }
        });
        pages.forEach((page) => page.postMessage({ type: 'SW_UPDATE_AVAILABLE' }));
      });
      if (!answered) {
        tookOverAlone = true;
        await self.skipWaiting();
      }
    })(),
  );
});
self.addEventListener('activate', (event) => {
  if (!tookOverAlone) return;
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const pages = await self.clients.matchAll({ type: 'window' });
      await Promise.all(pages.map((page) => page.navigate(page.url).catch(() => {})));
    })(),
  );
});