/**
 * js/crash-report.js - tells the site when a page's own script breaks (owner, 2026-12-31), for the
 * Steward tools page's "Page crashes" card. On every page, before the other scripts.
 *
 * Sent: the kind of error, its message (only the browser's own messages: one the site wrote could
 * hold a player's name), where in the site's scripts, the page (no query), its language, and
 * whether it was inside the Discord Activity. No sign-in pass goes with it. The server cleans it
 * again and keeps it without saying whose it was (api/_crashes.js).
 *
 * Not sent: a lost connection, a browser extension's errors, the same crash twice in a visit (this
 * tab, until it's closed), more than MOST different ones a visit.
 */
(function () {
  const MOST = 5;
  const KEY = 'crashes-told';
  const NATIVE = /^(Type|Reference|Range|Syntax|URI|Eval|Internal)Error$/;
  const NOT_OURS =
    /failed to fetch|load failed|networkerror|network connection|connection appears|dynamically imported module|module script|resizeobserver loop|^script error/i;
  const QUIET = ['AbortError', 'NotAllowedError', 'NetworkError', 'TimeoutError'];

  let told = [];
  try {
    told = JSON.parse(sessionStorage.getItem(KEY) || '[]');
  } catch (e) {
    // no storage: remembered until the page is left
  }

  /** An address in a script's stack as { file, v } if it's the site's own, else null. */
  function own(address) {
    try {
      const u = new URL(address);
      if (u.origin !== location.origin) return null;
      const js = /\/([\w.-]+\.m?js)$/.exec(u.pathname);
      return { file: js ? js[1] : 'page', v: js ? u.searchParams.get('v') || '' : '' };
    } catch (e) {
      return null;
    }
  }

  /** The stack's places in the site's scripts, or none if it broke in someone else's. */
  function places(stack) {
    const out = [];
    for (const line of String(stack || '').split('\n')) {
      const m =
        /^\s*(?:at\s+)?(.*?)[\s(@]*([a-z][a-z-]*:\/\/[^\s()]+?):(\d+)(?::\d+)?\)?\s*$/i.exec(line);
      if (!m) continue;
      const at = own(m[2]);
      if (!at && !out.length) return [];
      if (at) out.push({ ...at, fn: m[1].replace(/^async /, ''), line: Number(m[3]) });
      if (out.length === 4) break;
    }
    return out;
  }

  function report(err, where) {
    const name = String((err && err.name) || 'Error');
    const raw = String((err && err.message) || '');
    if (QUIET.includes(name) || NOT_OURS.test(raw)) return;
    let at = places(err && err.stack);
    // (a script the browser can't read has no stack, only where it stopped)
    if (!at.length && where && !/:\/\//.test(String((err && err.stack) || ''))) {
      const file = own(where.filename);
      if (file) at = [{ ...file, fn: '', line: where.lineno }];
    }
    if (!at.length) return;
    const once = `${name}|${at[0].file}|${at[0].line}`;
    if (told.includes(once) || told.length >= MOST) return;
    told.push(once);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(told));
    } catch (e) {
      // no storage
    }
    fetch('/api/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      keepalive: true,
      body: JSON.stringify({
        action: 'crash',
        name,
        message: NATIVE.test(name) ? raw.slice(0, 400) : '',
        at,
        page: location.pathname,
        lang: document.documentElement.lang,
        activity: /\.discordsays\.com$/.test(location.hostname),
      }),
    }).catch(() => {});
  }

  const safely = (fn) => {
    try {
      fn();
    } catch (e) {
      // never a crash of its own
    }
  };
  window.addEventListener('error', (e) =>
    safely(() => report(e.error || { message: e.message }, e)),
  );
  window.addEventListener('unhandledrejection', (e) =>
    safely(() => e.reason instanceof Error && report(e.reason)),
  );
})();
