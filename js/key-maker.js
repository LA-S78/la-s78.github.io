/**
 * js/key-maker.js - the Steward tools page's "Key maker" card (owner, 2026-12-20: phone
 * alerts' keys made without a command line, and reusable for later keys). Everything is made
 * here in the browser (Web Crypto) and never sent anywhere: the page shows the values to copy
 * into Vercel, and forgets them when it's left.
 *
 *   KeyMaker.mount(el)
 *
 * Kinds:
 *   vapid   phone alerts' key pair (api/_web_push.js): VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY
 *   secret  a random secret (32 bytes, base64url), for any password-like variable
 *
 * Strings: the page's `key_maker` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`key_maker.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const b64u = (buf) =>
    btoa(String.fromCharCode(...new Uint8Array(buf)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  const KINDS = {
    /** A P-256 key pair: the public key raw (65 bytes), the private key's 32 bytes. */
    async vapid() {
      const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
        'deriveBits',
      ]);
      const pub = await crypto.subtle.exportKey('raw', pair.publicKey);
      const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
      return [
        { name: 'VAPID_PUBLIC_KEY', value: b64u(pub), secret: false },
        { name: 'VAPID_PRIVATE_KEY', value: jwk.d, secret: true },
      ];
    },
    async secret() {
      return [{ name: '', value: b64u(crypto.getRandomValues(new Uint8Array(32))), secret: true }];
    },
  };

  function mount(el) {
    let kind = 'vapid';
    let made = null;
    let copied = -1;

    function render() {
      el.innerHTML = `
        <h3>${ic('lock')}${esc(L('title'))}</h3>
        <p class="st-small">${esc(L('help'))}</p>
        <div class="km-row">
          <select class="km-kind" data-site-select aria-label="${esc(L('kind'))}">
            ${Object.keys(KINDS)
              .map(
                (k) =>
                  `<option value="${k}"${k === kind ? ' selected' : ''}>${esc(L(`kind_${k}`))}</option>`,
              )
              .join('')}
          </select>
          <button type="button" class="btn btn-primary km-make">${esc(L('make'))}</button>
        </div>
        <p class="st-small">${esc(L(`about_${kind}`))}</p>
        ${
          made
            ? `<ul class="km-out">${made
                .map(
                  (v, i) => `<li>
                <span class="km-name">${esc(v.name || L('value'))}${v.secret ? ` <strong class="km-secret">${esc(L('secret'))}</strong>` : ''}</span>
                <span class="km-value-row"><input class="km-value" type="text" readonly value="${esc(v.value)}" aria-label="${esc(v.name || L('value'))}" spellcheck="false">
                <button type="button" class="btn btn-secondary km-copy" data-i="${i}">${esc(L(copied === i ? 'copied' : 'copy'))}</button></span>
              </li>`,
                )
                .join('')}</ul>
              <p class="st-small km-next" role="status">${ic('warning', 'warn')}${esc(L(`next_${kind}`))}</p>`
            : ''
        }`;
      el.querySelector('.km-kind').addEventListener('change', (e) => {
        kind = e.target.value;
        made = null;
        render();
      });
      el.querySelector('.km-make').addEventListener('click', async () => {
        made = await KINDS[kind]();
        copied = -1;
        render();
      });
      el.querySelectorAll('.km-copy').forEach((b) =>
        b.addEventListener('click', async () => {
          const i = Number(b.dataset.i);
          const input = el.querySelectorAll('.km-value')[i];
          try {
            await navigator.clipboard.writeText(made[i].value);
          } catch {
            input.select(); // copy by hand
            return;
          }
          copied = i;
          render();
        }),
      );
      el.querySelectorAll('.km-value').forEach((i) =>
        i.addEventListener('focus', () => i.select()),
      );
    }

    render();
    // Left behind on another tab: gone when the page is left (nothing is kept)
    window.addEventListener('pagehide', () => {
      made = null;
    });
    return {};
  }

  window.KeyMaker = { mount };
})();
