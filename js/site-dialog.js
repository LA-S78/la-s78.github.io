/**
 * js/site-dialog.js - the site's pop-up (owner decision, 2026-11-30).
 *
 * Replaces the browser's own confirm(), alert() and prompt(): those ignore the site's theme,
 * name their buttons in the browser's language ("OK" / "Cancel") and, on iPhones, print the
 * site's address above the message. These match the sign-in pop-up (`.auth-modal`), and
 * their buttons say what they do ("Delete chart" / "Keep it").
 *
 *   await siteDialog.confirm(text, { ok: 'Delete', danger: true })  -> true / false
 *   await siteDialog.notice(text, { tone: 'warn' })                 -> when closed
 *   await siteDialog.copy(text, { title })                          -> a box to copy by hand
 *   await siteDialog.ask(text, { choices: [{ value, label }], placeholder })
 *                                     -> what was picked or typed, or null if cancelled
 *   await siteCopy(text, button)      -> copies; the button says "Copied" for a moment, and
 *                                        where copying isn't allowed, siteDialog.copy opens
 *
 * Options for every kind: title (a heading; none by default), icon (a uiIcon name), ok and
 * cancel (button labels). Escape, the ×, or a tap outside cancel. Texts are plain text.
 * One pop-up at a time: a second waits for the first to close.
 */
(function () {
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const ENGLISH = {
    ok: 'OK',
    cancel: 'Cancel',
    close: 'Close',
    copy: 'Copy',
    copied: '✓ Copied',
    copy_title: 'Copy this',
    copy_hint: "Copying isn't allowed here: select the text and copy it yourself.",
  };
  /** The site's text (common.*), or English on a page without the tool strings. */
  const L = (key) => {
    const text = window.t ? window.t(`common.${key}`) : '';
    return text && text !== `common.${key}` ? text : ENGLISH[key];
  };
  const icon = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const TONES = { info: ['sparkles', ''], warn: ['warning', 'warn'], bad: ['cross', 'bad'], good: ['check', 'ok'] };

  let queue = Promise.resolve();

  /**
   * Opens one pop-up. `body` is extra markup under the message (already safe), `ready` gets
   * the dialog once it's open, and `value` reads the answer when OK is pressed.
   */
  function open(message, o = {}, extra = {}) {
    const run = () =>
      new Promise((resolve) => {
        const d = document.createElement('dialog');
        d.className = `auth-modal site-dialog${o.danger ? ' is-danger' : ''}`;
        d.setAttribute('aria-label', o.title || String(message).slice(0, 80));
        const [toneIcon, tone] = TONES[o.tone] || [];
        const ic = o.icon ? icon(o.icon, tone) : toneIcon ? icon(toneIcon, tone) : '';
        const buttons = [
          extra.cancel !== false
            ? `<button type="button" class="btn-modal-cancel" data-sd="cancel">${esc(o.cancel || L(extra.okOnly ? 'close' : 'cancel'))}</button>`
            : '',
          extra.okOnly
            ? ''
            : `<button type="button" class="btn-modal-action" data-sd="ok">${esc(o.ok || L('ok'))}</button>`,
        ].join('');
        d.innerHTML = `
          ${o.title ? `<div class="auth-modal-header"><div class="auth-modal-title-wrap"><h3 class="auth-modal-title">${esc(o.title)}</h3></div>
            <button type="button" class="auth-modal-close" data-sd="cancel" aria-label="${esc(L('close'))}">&times;</button></div>` : ''}
          <div class="auth-modal-body site-dialog-body">
            ${message ? `<p class="site-dialog-text">${ic}<span>${esc(message).replace(/\n/g, '<br>')}</span></p>` : ''}
            ${extra.body || ''}
          </div>
          <div class="auth-modal-footer">${buttons}</div>`;
        document.body.appendChild(d);
        let done = false;
        const finish = (answer) => {
          if (done) return;
          done = true;
          d.classList.add('is-closing');
          setTimeout(() => {
            d.close();
            d.remove();
            resolve(answer);
          }, 160);
        };
        const ok = () => {
          const v = extra.value ? extra.value(d) : true;
          if (v === undefined) return; // not ready yet (e.g. nothing typed)
          finish(v);
        };
        d.addEventListener('click', (e) => {
          const b = e.target.closest('[data-sd]');
          if (b) return b.dataset.sd === 'ok' ? ok() : finish(extra.cancelValue ?? false);
          if (e.target === d) {
            // A tap on the shaded area around the box (the dialog itself, outside its frame)
            const r = d.getBoundingClientRect();
            const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
            if (!inside) finish(extra.cancelValue ?? false);
          }
        });
        d.addEventListener('cancel', (e) => {
          e.preventDefault();
          finish(extra.cancelValue ?? false);
        });
        d.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && e.target.matches('input')) {
            e.preventDefault();
            ok();
          }
        });
        d.showModal();
        // The safe button has the focus for a danger question, so Enter doesn't delete
        const first =
          extra.focus?.(d) ||
          d.querySelector(o.danger || extra.okOnly ? '[data-sd="cancel"].btn-modal-cancel' : '[data-sd="ok"]');
        first?.focus();
        extra.ready?.(d, ok);
      });
    const p = queue.then(run);
    queue = p.catch(() => {});
    return p;
  }

  const siteDialog = {
    confirm: (message, o = {}) => open(message, o),
    notice: (message, o = {}) => open(message, o, { okOnly: true, cancelValue: undefined }),
    copy(text, o = {}) {
      return open(o.message || L('copy_hint'), { title: o.title || L('copy_title'), ...o, cancel: o.cancel || L('close') }, {
        okOnly: true,
        cancelValue: undefined,
        body: `<textarea class="site-dialog-copy" readonly rows="${Math.min(8, String(text).split('\n').length + 1)}">${esc(text)}</textarea>`,
        focus: (d) => d.querySelector('textarea'),
        ready: (d) => {
          const box = d.querySelector('textarea');
          box.select();
          box.addEventListener('focus', () => box.select());
        },
      });
    },
    /** A pick from `choices` (the site's dropdown, with search for long lists), or a typed
     * answer: with choices, the last option is "Type another" when `placeholder` is given. */
    ask(message, o = {}) {
      const choices = o.choices || [];
      const typed = o.placeholder !== undefined;
      const other = '\u0001other';
      const select = choices.length
        ? `<select class="site-dialog-select" data-site-select${choices.length > 8 ? ` data-search="${esc(o.search || '')}"` : ''}>
            ${choices.map((c) => `<option value="${esc(c.value)}">${esc(c.label ?? c.value)}</option>`).join('')}
            ${typed ? `<option value="${other}">${esc(o.other || '…')}</option>` : ''}
          </select>`
        : '';
      const input = typed
        ? `<input type="text" class="site-dialog-input" placeholder="${esc(o.placeholder)}"${choices.length ? ' hidden' : ''} autocomplete="off" spellcheck="false" maxlength="${o.maxLength || 60}">`
        : '';
      return open(message, o, {
        cancelValue: null,
        body: `<div class="site-dialog-ask">${select}${input}</div>`,
        focus: (d) => (choices.length ? null : d.querySelector('input')),
        ready: (d) => {
          const sel = d.querySelector('select');
          const box = d.querySelector('input');
          window.SiteSelect?.enhanceAll?.(d);
          sel?.addEventListener('change', () => {
            if (!box) return;
            box.hidden = sel.value !== other;
            if (!box.hidden) box.focus();
          });
        },
        value: (d) => {
          const sel = d.querySelector('select');
          const box = d.querySelector('input');
          if (sel && sel.value !== other) return sel.value;
          const v = box ? box.value.trim() : '';
          if (!v) {
            box?.focus();
            return undefined;
          }
          return v;
        },
      });
    },
  };

  /**
   * Copies `text`. With a button, it says "Copied" for a moment, then shows what it showed.
   * Where the browser doesn't allow copying, the text opens in a pop-up to copy by hand.
   * Returns true when it was copied.
   */
  async function siteCopy(text, button, o = {}) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      siteDialog.copy(text, o);
      return false;
    }
    if (button && !button._sdCopied) {
      const was = button.innerHTML;
      button._sdCopied = true;
      button.textContent = o.copied || L('copied');
      button.classList.add('copied');
      setTimeout(() => {
        button._sdCopied = false;
        if (!button.isConnected) return;
        button.innerHTML = was;
        button.classList.remove('copied');
      }, o.for || 1200);
    }
    return true;
  }

  window.siteDialog = siteDialog;
  window.siteCopy = siteCopy;
})();
