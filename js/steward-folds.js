/**
 * js/steward-folds.js - every card on the Steward tools page folds under its title, and each
 * Steward's choices are kept (owner, 2026-12-28: "make most/all steward tools collapsable, and
 * remember their state per user? It takes a long time to scroll through on mobile").
 *
 *   const folds = StewardFolds.mount(root, { saved, save })
 *     saved   { <card>: true (open) | false } from the overview, or null when it couldn't be read
 *     save    (changes) -> Promise: sends { <card>: true | false } to the account; null: not kept there
 *   folds.isOpen(id, byDefault), folds.set(id, open)   for folds inside a card (js/migration.js)
 *   StewardFolds.reveal(card)   opens a card for now, not remembered (an edit sent to it)
 *
 * A card is a .st-card with data-fold="<card>"; its title is the h3 it starts with, which
 * becomes the button. Cards draw themselves again (innerHTML), so the title is made a button
 * again each time. A card with no title (an error in its place) is never hidden.
 *
 * Kept on the account (api/_steward_folds.js), so it's the same on a Steward's every device,
 * with a copy here ('steward-folds': { u: whose, f: choices, p: not sent yet }) for when the
 * account can't be reached. A card never touched starts folded on a phone and open elsewhere.
 */
(function () {
  const KEY = 'steward-folds';
  const SAVE_MS = 800;
  const PHONE = '(max-width: 560px)'; // as the tabs (_css/portal/73-steward-tools.css)

  /** Whose pass this is, so Stewards sharing a browser don't get each other's. */
  function whose() {
    try {
      const pass = localStorage.getItem('auth-session') || '';
      const data = JSON.parse(atob(pass.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
      return String(data.uid || '');
    } catch {
      return '';
    }
  }
  function readHere(u) {
    try {
      const rec = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (rec && rec.u === u) return { f: rec.f || {}, p: rec.p || {} };
    } catch {
      // unreadable: starts afresh
    }
    return { f: {}, p: {} };
  }

  function draw(card, open) {
    card.classList.toggle('is-shut', !open);
    card.querySelector(':scope > h3 > .st-fold')?.setAttribute('aria-expanded', String(open));
  }

  function mount(root, { saved = null, save = null } = {}) {
    const u = whose();
    const here = readHere(u);
    // The account's choices, then any made here that haven't reached it
    const choices = { ...(saved || here.f), ...here.p };
    let unsent = here.p;
    let timer = null;
    const byDefault = !window.matchMedia(PHONE).matches;

    const keepHere = () => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ u, f: choices, p: unsent }));
      } catch {
        // private windows: the account's copy still holds
      }
    };
    async function send() {
      clearTimeout(timer);
      timer = null;
      const now = { ...unsent };
      if (!save || !Object.keys(now).length) return;
      try {
        await save(now);
      } catch {
        return; // still in `unsent`: sent with the next change or visit
      }
      // (one changed again meanwhile stays to be sent)
      unsent = Object.fromEntries(Object.entries(unsent).filter(([k, v]) => now[k] !== v));
      keepHere();
    }
    const isOpen = (id, otherwise = byDefault) => choices[id] ?? otherwise;
    function set(id, open) {
      if (choices[id] === open) return;
      choices[id] = open;
      unsent[id] = open;
      keepHere();
      clearTimeout(timer);
      timer = setTimeout(send, SAVE_MS);
    }

    /** The card's title as a button (again, if the card has drawn itself anew). */
    function dress(card) {
      const h3 = card.querySelector(':scope > h3');
      if (!h3 || h3.querySelector(':scope > .st-fold')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'st-fold';
      btn.append(...h3.childNodes);
      const chev = document.createElement('span');
      chev.className = 'st-fold-chev';
      chev.setAttribute('aria-hidden', 'true');
      chev.innerHTML = window.uiIcon ? window.uiIcon('chevron') : '';
      btn.append(chev);
      btn.setAttribute('aria-expanded', String(!card.classList.contains('is-shut')));
      h3.append(btn);
    }
    for (const card of root.querySelectorAll('.st-card[data-fold]')) {
      draw(card, isOpen(card.dataset.fold));
      dress(card);
      new MutationObserver(() => dress(card)).observe(card, { childList: true });
      card.addEventListener('click', (e) => {
        const btn = e.target.closest('.st-fold');
        if (!btn || btn.parentElement.parentElement !== card) return;
        const open = card.classList.contains('is-shut');
        draw(card, open);
        set(card.dataset.fold, open);
      });
    }
    // Left within the moment before a save
    window.addEventListener('pagehide', () => timer && send());
    keepHere();
    send(); // what an earlier visit couldn't send
    return { isOpen, set };
  }

  const reveal = (card) => draw(card, true);

  window.StewardFolds = { mount, reveal };
})();
