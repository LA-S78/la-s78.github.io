/**
 * js/sticker-new.js - the Steward tools page's "Sticker editor" card (named "New stickers" until
 * 2026-12-19, when it learnt to edit stickers in the game) (owner, 2026-12-18: the sticker-creator tool; Stewards only, from the raw picture only, approved stickers wait for
 * the next update).
 *
 * A Steward picks a player's raw picture and says who it is; the card makes the sticker from
 * it here, with a preview: a flat background taken away (from the picture's edges inwards, the
 * colour of its corners), a white outline if it has none, the see-through edges trimmed. The
 * raw and the sticker go to the server (api/_lantern_new.js, through /api/proposal), which
 * re-saves both as webp and keeps them until a Steward approves or rejects. Approved ones wait
 * for the next site update (`_scripts/add_stickers.py` adds them to the game), then show as
 * added. Alt art for a sticker in the game (Sticker art's "Alt art" button, 2026-12-23) is made
 * the same way, with the sticker's own details shown locked.
 *
 *   StickerNew.mount(el, { pass })   pass() -> the signed-in Steward's pass
 *
 * Strings: the page's `sticker_new` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`sticker_new.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'relic'];
  const RANKS = ['R1', 'R2', 'R3', 'R4', 'R5'];

  /**
   * Odds & ends start Rare, players Common (owner, 2026-12-20: "Rare is the usual rarity"),
   * heroes Epic (owner, 2026-12-23), until the rarity is picked by hand.
   */
  // (the eras Rare, the fire game's own Epic: owner, 2026-12-26)
  const START_RARITY = { extra: 'rare', hero: 'epic', era1: 'rare', era2: 'rare', fire: 'epic' };
  function defaultRarity(kindSelect, raritySelect) {
    if (raritySelect.dataset.touched) return;
    raritySelect.value = START_RARITY[kindSelect.value] || 'common';
  }
  /** Not a player (Odds & ends, a hero): no player's name, ID, alliance or rank to give. */
  const noPlayer = (kind) => ['extra', 'hero', 'era1', 'era2', 'fire'].includes(kind);
  const KINDS = ['member', 'guest', 'hero', 'era1', 'era2', 'fire', 'extra'];
  const WORK_SIDE = 1200; // the sticker is made at most this size, then fitted to 480 by the server
  const MAX_SEND = 3_000_000; // each picture, as the server takes it
  // A whole request (both pictures, as text): Vercel refuses anything over 4.5 MB before the
  // server sees it, and the page could only say "Something went wrong" (owner, 2026-12-21)
  const MAX_BODY = 4_000_000;
  const SEND_SIDE = 960; // the sticker as sent: the server fits it in 480, so twice that is plenty

  /** An id from a name, as the server makes it. */
  const idOf = (name) =>
    String(name || '')
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 24);

  // --- Making the sticker -----------------------------------------------------------------

  /** Are the picture's four corners solid (a background to take away)? */
  function solidCorners(data, w, h) {
    const at = (x, y) => data[(y * w + x) * 4 + 3];
    return [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].every((a) => a >= 250);
  }

  /**
   * Takes away the background: from every edge inwards, the pixels close to the corners'
   * colour (`tolerance`, 0–100) become see-through, with a soft edge one pixel wide.
   */
  function removeBackground(img, tolerance) {
    const { data, width: w, height: h } = img;
    const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => [
      data[i * 4],
      data[i * 4 + 1],
      data[i * 4 + 2],
    ]);
    const bg = [0, 1, 2].map((c) => corners.reduce((s, k) => s + k[c], 0) / 4);
    const limit = (tolerance / 100) * 160;
    const dist = (i) =>
      Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2]);
    const gone = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    const visit = (i) => {
      if (!gone[i] && data[i * 4 + 3] > 0 && dist(i) <= limit) {
        gone[i] = 1;
        queue[tail++] = i;
      } else if (data[i * 4 + 3] === 0 && !gone[i]) {
        gone[i] = 1;
        queue[tail++] = i;
      }
    };
    for (let x = 0; x < w; x++) visit(x), visit((h - 1) * w + x);
    for (let y = 0; y < h; y++) visit(y * w), visit(y * w + w - 1);
    while (head < tail) {
      const i = queue[head++];
      const x = i % w;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < (h - 1) * w) visit(i + w);
    }
    for (let i = 0; i < w * h; i++) {
      if (gone[i]) {
        data[i * 4 + 3] = 0;
        continue;
      }
      // The edge: a pixel next to the background, close to its colour, partly see-through
      const x = i % w;
      const near =
        (x > 0 && gone[i - 1]) ||
        (x < w - 1 && gone[i + 1]) ||
        (i >= w && gone[i - w]) ||
        (i < (h - 1) * w && gone[i + w]);
      if (near) {
        const soft = Math.min(1, Math.max(0.25, (dist(i) - limit) / (limit * 0.8 + 1)));
        data[i * 4 + 3] = Math.round(data[i * 4 + 3] * soft);
      }
    }
  }

  /** The box around what isn't see-through, or null for an empty picture. */
  function solidBox({ data, width: w, height: h }) {
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  const canvasOf = (w, h) =>
    Object.assign(document.createElement('canvas'), { width: w, height: h });

  /**
   * The sticker from the raw picture: { canvas, solid } (solid: the corners were solid, so a
   * background was there to take away), or null when nothing is left.
   */
  function makeSticker(img, { removeBg, tolerance, outline }) {
    const scale = Math.min(1, WORK_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const work = canvasOf(w, h);
    const ctx = work.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    const solid = solidCorners(pixels.data, w, h);
    if (removeBg && solid) {
      removeBackground(pixels, tolerance);
      ctx.putImageData(pixels, 0, 0);
    }
    const box = solidBox(pixels);
    if (!box) return null;
    // The outline: the shape in white, drawn round it, about 2% of its size
    const r = outline ? Math.max(3, Math.round(Math.max(box.w, box.h) * 0.022)) : 0;
    const out = canvasOf(box.w + 2 * r + 2, box.h + 2 * r + 2);
    const octx = out.getContext('2d');
    if (r) {
      const white = canvasOf(box.w, box.h);
      const wctx = white.getContext('2d');
      wctx.drawImage(work, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      wctx.globalCompositeOperation = 'source-in';
      wctx.fillStyle = '#fff';
      wctx.fillRect(0, 0, box.w, box.h);
      for (let a = 0; a < 360; a += 12) {
        const rad = (a * Math.PI) / 180;
        octx.drawImage(white, r + 1 + Math.cos(rad) * r, r + 1 + Math.sin(rad) * r);
      }
      octx.drawImage(white, r + 1, r + 1);
    }
    octx.drawImage(work, box.x, box.y, box.w, box.h, r + 1, r + 1, box.w, box.h);
    return { canvas: out, solid };
  }

  /** A file as a data: URL. */
  const dataUrlOf = (file) =>
    new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.onerror = fail;
      reader.readAsDataURL(file);
    });
  /** Roughly how many bytes a data: URL's picture is. */
  const bytesOf = (url) => Math.round(((url.length - url.indexOf(',') - 1) * 3) / 4);

  /** A picture drawn again, its longest side at most `side`, as webp (png where unsupported). */
  function smaller(img, side, quality) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const s = Math.min(1, side / Math.max(w, h));
    const c = canvasOf(Math.round(w * s), Math.round(h * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/webp', quality);
    return url.startsWith('data:image/webp') ? url : c.toDataURL('image/png');
  }

  /** The made sticker as sent: lossless, its longest side at most SEND_SIDE. */
  function stickerData(canvas) {
    const s = Math.min(1, SEND_SIDE / Math.max(canvas.width, canvas.height));
    if (s === 1) return canvas.toDataURL('image/png');
    const c = canvasOf(Math.round(canvas.width * s), Math.round(canvas.height * s));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }

  // --- The card ---------------------------------------------------------------------------

  function mount(el, { pass }) {
    // `edit`: { id, name } while a sticker in the game is being remade (owner, 2026-12-19);
    // `alt`: { id, name } while alt art is being added to one (owner, 2026-12-23)
    const state = {
      img: null,
      file: null,
      made: null,
      idTouched: false,
      busy: false,
      list: [],
      edit: null,
      alt: null,
      details: null, // the request whose details are being changed (its key)
      reviewed: null, // the picture Claude found faults in (or couldn't check): sent anyway next
      heroFor: null, // the picture Claude was asked about for its hero
      heroSeen: null, // 'looking', or its answer ({ hero, tier, rarity }; {} for none)
    };
    const urls = new Map(); // picture urls fetched (object URLs), by "id:file"
    const opt = (v, label, on) =>
      `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;

    el.innerHTML = `
      <h3>${ic('image')}${esc(L('title_editor'))}</h3>
      <p class="st-help">${esc(L('help_editor_pic'))}</p>
      <form class="sn-form" id="sn-form" novalidate>
        <div class="sn-editing sn-wide" id="sn-editing" hidden>
          <p id="sn-editing-text"></p>
          <button type="button" class="btn btn-secondary sn-btn" id="sn-edit-cancel">${ic('cross')}<span>${esc(L('edit_cancel'))}</span></button>
        </div>
        <label class="sn-field sn-wide sn-meta"><span>${esc(L('raw'))}</span>
          <input type="file" id="sn-file" accept="image/png,image/webp,image/jpeg"></label>
        <div class="sn-make" id="sn-make" hidden>
          <div class="sn-previews">
            <figure><div class="sn-pic is-light" id="sn-prev-light"></div><figcaption>${esc(L('preview_light'))}</figcaption></figure>
            <figure><div class="sn-pic is-dark" id="sn-prev-dark"></div><figcaption>${esc(L('preview_dark'))}</figcaption></figure>
          </div>
          <div class="sn-tools">
            <label class="site-switch sn-check"><input type="checkbox" role="switch" id="sn-bg"> ${esc(L('remove_bg'))}</label>
            <label class="sn-field" id="sn-tol-row"><span>${esc(L('tolerance'))}</span>
              <input type="range" id="sn-tol" min="2" max="60" value="18"></label>
            <label class="site-switch sn-check"><input type="checkbox" role="switch" id="sn-outline"> ${esc(L('outline'))}</label>
            <p class="sn-note" id="sn-size"></p>
          </div>
        </div>
        <label class="sn-field"><span>${esc(L('name'))}</span><input type="text" id="sn-name" maxlength="40" autocomplete="off"></label>
        <label class="sn-field"><span>${esc(L('id'))}</span><input type="text" id="sn-id" maxlength="24" autocomplete="off" pattern="[a-z0-9]{2,24}"></label>
        <label class="sn-field"><span>${esc(L('kind'))}</span><select id="sn-kind" data-site-select>
          ${opt('member', L('kind_member'), true)}${opt('guest', L('kind_guest'))}${opt('hero', L('kind_hero'))}${opt('era1', L('kind_era1'))}${opt('era2', L('kind_era2'))}${opt('fire', L('kind_fire'))}${opt('extra', L('kind_extra'))}</select></label>
        <label class="sn-field sn-player"><span>${esc(L('player_either'))}</span><input type="text" id="sn-player" maxlength="40" autocomplete="off"></label>
        <label class="sn-field sn-player"><span>${esc(L('rank'))}</span><select id="sn-rank" data-site-select>${RANKS.map((r) => opt(r, r, r === 'R3')).join('')}</select></label>
        <label class="sn-field sn-guest"><span>${esc(L('alliance'))}</span><input type="text" id="sn-alliance" maxlength="8" autocomplete="off"></label>
        <label class="sn-field sn-guest"><span>${esc(L('server'))}</span><input type="number" id="sn-server" min="1" max="9999" inputmode="numeric"></label>
        <label class="sn-field"><span>${esc(L('rarity'))}</span><select id="sn-rarity" data-site-select>${RARITIES.map((r) => opt(r, t(`sticker_check.rarity_${r}`))).join('')}</select></label>
        <label class="sn-field sn-player"><span>${esc(L('pid_either'))}</span><input type="text" id="sn-pid" maxlength="20" inputmode="numeric" autocomplete="off"></label>
        <p class="sn-note sn-wide" id="sn-kind-note"></p>
        <p class="sn-note sn-wide sn-hero-note" id="sn-hero-note" role="status" aria-live="polite" hidden></p>
        <div class="sn-review sn-wide" id="sn-review" role="status" aria-live="polite" hidden></div>
        <div class="sn-actions sn-wide">
          <label class="site-switch sn-check"><input type="checkbox" role="switch" id="sn-ai"> ${esc(L('check_ai'))}</label>
          <button type="submit" class="btn btn-primary" id="sn-send" disabled>${ic('plus')}<span>${esc(L('send'))}</span></button>
          <span class="sn-status" id="sn-status" role="status" aria-live="polite"></span>
        </div>
      </form>
      <div class="sn-list-head">
        <h4 class="sn-list-title">${esc(L('list_title'))}</h4>
        <button type="button" class="btn btn-secondary sn-btn" id="sn-download" disabled>${ic('download')}<span>${esc(L('download_approved', { n: 0 }))}</span></button>
      </div>
      <p class="sn-note" id="sn-download-note" role="status" aria-live="polite"></p>
      <div class="sn-list" id="sn-list"><p class="st-help">${esc(L('loading'))}</p></div>`;

    const $ = (id) => el.querySelector(`#${id}`);
    // What an edit leaves as it is (the sticker's details, and its raw: remade from the one kept)
    for (const id of ['sn-name', 'sn-id', 'sn-kind', 'sn-player', 'sn-rank', 'sn-alliance'])
      $(id).closest('label').classList.add('sn-meta');
    for (const id of ['sn-server', 'sn-rarity', 'sn-pid'])
      $(id).closest('label').classList.add('sn-meta');
    $('sn-kind-note').classList.add('sn-meta');
    // Alt art: the sticker's own details, shown locked; what the page doesn't know is hidden
    const FILE_LABEL = $('sn-file').closest('label');
    const ALT_LOCKED = ['sn-name', 'sn-id', 'sn-kind', 'sn-rank', 'sn-rarity'];
    for (const id of ['sn-player', 'sn-alliance', 'sn-server', 'sn-pid'])
      $(id).closest('label').classList.add('sn-alt-hide');
    $('sn-kind-note').classList.add('sn-alt-hide');
    const say = (text, tone = '') => {
      const s = $('sn-status');
      s.textContent = text || '';
      s.className = `sn-status${tone ? ` is-${tone}` : ''}`;
    };
    const kind = () => $('sn-kind').value;

    function showKind() {
      const k = kind();
      el.querySelectorAll('.sn-player').forEach((x) => (x.hidden = noPlayer(k)));
      el.querySelectorAll('.sn-guest').forEach((x) => (x.hidden = k !== 'guest'));
      $('sn-kind-note').textContent = L(k === 'hero' ? 'kind_hero_about' : `kind_${k}_note`);
      suggestHero();
      ready();
    }

    // A hero's rarity (owner, 2026-12-24): its tier in the game (js/lantern-heroes.js: SR
    // Uncommon, SSR Rare, UR Epic), told from the sticker's name ("Fiery Marlena" is Marlena);
    // when the name matches no hero, Claude is asked once what that picture shows
    // (api/_sticker_hero.js). Only a suggestion, said under the form: a rarity picked by hand
    // is left alone, and so are edits, alt art and changed details (the sticker's own rarity).
    let heroes = null;
    import('/js/lantern-heroes.js')
      .then((m) => {
        heroes = m;
        suggestHero();
      })
      .catch(() => {});
    const rarityName = (r) => t(`sticker_check.rarity_${r}`);
    function suggestHero({ ask = false } = {}) {
      const note = $('sn-hero-note');
      const rarity = $('sn-rarity');
      const on =
        kind() === 'hero' && !state.alt && !state.edit && !state.details && !rarity.dataset.touched;
      note.hidden = !on;
      if (!on) return;
      const set = (value, text) => {
        note.textContent = text;
        // (not while it's being sent: an answer landing then changed what was sent)
        if (state.busy) return;
        rarity.value = value;
        window.SiteSelect?.sync(rarity);
      };
      const byName = heroes?.matchHero($('sn-name').value);
      if (byName) {
        return set(
          byName.rarity,
          L('hero_by_name', {
            hero: byName.name,
            tier: byName.tier,
            rarity: rarityName(byName.rarity),
          }),
        );
      }
      const seen = state.heroFor === state.img ? state.heroSeen : null;
      if (seen === 'looking') return set('epic', L('hero_looking'));
      if (seen?.rarity) {
        return set(
          seen.rarity,
          L(seen.hero ? 'hero_by_picture' : 'hero_by_tier', {
            hero: seen.hero,
            tier: seen.tier,
            rarity: rarityName(seen.rarity),
          }),
        );
      }
      set('epic', L(seen ? 'hero_not_seen' : 'hero_no_match'));
      if (ask && heroes && state.img && state.heroFor !== state.img) lookForHero();
    }
    /** Asks what the picture shows, once for each picture. */
    async function lookForHero() {
      const img = state.img;
      state.heroFor = img;
      state.heroSeen = 'looking';
      suggestHero();
      const { ok, json } = await post({ type: 'lantern_sticker_hero', raw: smallRaw(img) }).catch(
        () => ({ ok: false, json: {} }),
      );
      if (state.heroFor !== img) return; // another picture since
      state.heroSeen = ok ? json : {};
      suggestHero();
    }
    /** The raw picture as Claude gets it: at most 768 px, a JPEG. */
    function smallRaw(img) {
      const s = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = canvasOf(Math.round(img.naturalWidth * s), Math.round(img.naturalHeight * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.85);
    }

    function ready() {
      if (state.edit) {
        $('sn-send').disabled = !state.made || state.busy;
        return;
      }
      if (state.alt) {
        $('sn-send').disabled = !state.made || !state.file || state.busy;
        return;
      }
      const id = $('sn-id').value.trim();
      const ok =
        state.made &&
        $('sn-name').value.trim() &&
        /^[a-z0-9]{2,24}$/.test(id) &&
        (noPlayer(kind()) || $('sn-player').value.trim() || $('sn-pid').value.trim()) &&
        (kind() !== 'guest' || $('sn-alliance').value.trim());
      $('sn-send').disabled = !ok || state.busy;
    }

    // Claude's check (owner, 2026-12-21): optional, off every time the card opens and after each
    // send (the form's reset); a picture it found faults in can be sent anyway, a changed one is
    // checked again
    function sendLabel() {
      $('sn-send').querySelector('span').textContent = state.reviewed
        ? L('send_anyway')
        : L(
            state.edit
              ? 'send_edit'
              : state.alt
                ? state.alt.shiny
                  ? 'send_shiny'
                  : 'send_alt'
                : 'send',
          );
    }
    function clearReview() {
      state.reviewed = null;
      $('sn-review').hidden = true;
      $('sn-review').innerHTML = '';
      sendLabel();
    }
    /** Asks Claude about the sticker: true when it may be sent now. */
    async function review(sticker) {
      say(L('checking'));
      const { ok, json } = await post({
        type: 'lantern_sticker_check',
        raw: smallRaw(state.img),
        sticker,
        lang: document.documentElement.lang || 'en',
      }).catch(() => ({ ok: false, json: {} }));
      const box = $('sn-review');
      box.hidden = false;
      say('');
      if (ok && json.ok) {
        box.className = 'sn-review sn-wide is-ok';
        box.innerHTML = `<p>${esc(L('check_ok'))}</p>`;
        return true;
      }
      box.className = 'sn-review sn-wide is-bad';
      if (!ok) {
        const code = ['not_set_up', 'resting', 'picture'].includes(json.error)
          ? json.error
          : 'failed';
        // A failed check can be tried again; the others won't change, so it's sent anyway next
        state.reviewed = code === 'failed' ? null : sticker;
        box.innerHTML = `<p>${esc(L(`check_error_${code}`))}</p>`;
      } else {
        state.reviewed = sticker;
        box.innerHTML = `<p>${esc(L('check_found'))}</p><ul>${(json.issues || [])
          .map(
            (i) =>
              `<li><strong>${esc(L(`check_kind_${i.kind}`))}</strong>${i.where ? ` · ${esc(i.where)}` : ''}: ${esc(i.detail)}</li>`,
          )
          .join('')}</ul><p class="sn-note">${esc(L('check_note'))}</p>`;
      }
      sendLabel();
      return false;
    }

    /** Makes the sticker again from the raw with the choices now, and shows it. */
    function remake() {
      if (!state.img) return;
      if (state.reviewed) {
        // The faults listed were the old picture's: kept to read, but checked again on send
        state.reviewed = null;
        $('sn-review').classList.add('is-old');
        sendLabel();
      }
      const made = makeSticker(state.img, {
        removeBg: $('sn-bg').checked,
        tolerance: Number($('sn-tol').value),
        outline: $('sn-outline').checked,
      });
      state.made = made;
      $('sn-tol-row').hidden = !$('sn-bg').checked;
      for (const id of ['sn-prev-light', 'sn-prev-dark']) {
        const box = $(id);
        box.innerHTML = '';
        if (made) {
          const img = new Image();
          img.alt = '';
          img.src = made.canvas.toDataURL('image/png');
          box.append(img);
        }
      }
      $('sn-size').textContent = made
        ? L('made_size', { w: made.canvas.width, h: made.canvas.height }) +
          (made.solid && !$('sn-bg').checked ? ` ${L('solid_warning')}` : '')
        : L('empty');
      ready();
    }

    $('sn-file').addEventListener('change', async () => {
      const file = $('sn-file').files?.[0];
      state.img = null;
      state.made = null;
      $('sn-make').hidden = true;
      say('');
      if (!file) return ready();
      if (!/^image\/(png|webp|jpeg)$/.test(file.type)) return say(L('bad_type'), 'bad');
      const img = new Image();
      img.src = URL.createObjectURL(file);
      try {
        await img.decode();
      } catch {
        return say(L('bad_type'), 'bad');
      }
      state.file = file;
      useImage(img);
      // A name from the file, if none yet
      if (!state.alt && !state.edit && !$('sn-name').value.trim()) {
        $('sn-name').value = file.name
          .replace(/\.[a-z]+$/i, '')
          .replace(/[_-]+/g, ' ')
          .slice(0, 40);
        if (!state.idTouched) $('sn-id').value = idOf($('sn-name').value);
      }
      suggestHero({ ask: true });
      remake();
    });

    /** A picture to make the sticker from: a background taken away and outlined if it has one. */
    function useImage(img) {
      state.img = img;
      // A background to take away? Then take it away and outline the sticker by default
      const probe = canvasOf(img.naturalWidth, img.naturalHeight).getContext('2d');
      probe.drawImage(img, 0, 0);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const solid = solidCorners(probe.getImageData(0, 0, w, h).data, w, h);
      $('sn-bg').checked = solid;
      $('sn-outline').checked = solid;
      $('sn-make').hidden = false;
    }

    /** Back to making new stickers (after an edit is sent or cancelled). */
    function leaveEdit() {
      state.edit = null;
      FILE_LABEL.classList.add('sn-meta');
      state.alt = null;
      $('sn-form').classList.remove('is-alt');
      for (const id of ALT_LOCKED) $(id).disabled = false;
      state.img = state.made = state.file = null;
      $('sn-form').classList.remove('is-edit');
      $('sn-editing').hidden = true;
      $('sn-make').hidden = true;
      clearReview();
      ready();
    }

    /**
     * Edit (Sticker art, owner 2026-12-19): a sticker in the game remade from its raw picture
     * (its sticker picture if no raw is kept); only the new picture is sent.
     */
    async function startEdit({ id, name, raw, alt = false, shinyFx = false }) {
      leaveEdit();
      $('sn-form').reset();
      // (the form is back to its first rarity, so "chosen by hand" no longer holds)
      delete $('sn-rarity').dataset.touched;
      state.idTouched = false;
      showKind();
      // (`alt`: its alt art's picture, owner 2026-12-23; a new raw may be picked to replace it)
      state.edit = { id, name, alt };
      FILE_LABEL.classList.toggle('sn-meta', !alt);
      state.img = state.made = state.file = null;
      $('sn-form').classList.add('is-edit');
      $('sn-editing').hidden = false;
      // (its animated Shiny is three more pictures made by hand: they keep the old art, owner
      // 2026-12-24)
      $('sn-editing-text').textContent =
        L(alt ? 'editing_alt' : 'editing', { name }) +
        (shinyFx && !alt ? ` ${L('editing_shiny')}` : '');
      $('sn-edit-cancel').querySelector('span').textContent = L('edit_cancel');
      clearReview();
      $('sn-make').hidden = true;
      window.StewardFolds?.reveal(el);
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      say(L('edit_loading', { name }));
      ready();
      const dir = `/images/lantern/stickers/${alt ? 'alt/' : ''}`;
      const file = `${encodeURIComponent(id)}.webp`;
      const src = alt
        ? `/images/lantern/stickers/raw/alt/${file}`
        : `${dir}${raw ? 'raw/' : ''}${file}`;
      try {
        let res = await fetch(src, { cache: 'no-store' });
        // (an alt with no raw kept: its own picture)
        if (!res.ok && alt) {
          raw = false;
          res = await fetch(`${dir}${file}`, { cache: 'no-store' });
        }
        if (!res.ok) throw new Error(String(res.status));
        const img = new Image();
        img.src = URL.createObjectURL(await res.blob());
        await img.decode();
        if (state.edit?.id !== id || state.file) return; // another edit started, or a raw picked
        useImage(img);
        say(raw ? '' : L('edit_no_raw', { name }));
        remake();
      } catch {
        if (state.edit?.id === id) say(L('edit_failed', { name }), 'bad');
      }
    }
    /**
     * Alt art (Sticker art's button, owner 2026-12-23): a second picture for a sticker in the
     * game, made from a raw picture like a new one. Its name, who it is, rank and rarity are
     * the sticker's own, so they show locked; only the pictures are sent.
     */
    function startAlt({ id, name, rank, rarity, guest, shiny = false }) {
      leaveEdit();
      $('sn-form').reset();
      delete $('sn-rarity').dataset.touched;
      state.idTouched = true;
      // (`shiny`: a Shiny base, owner 2026-12-25: the same steps, kept as the Shiny's picture)
      state.alt = { id, name, shiny };
      $('sn-name').value = name;
      $('sn-id').value = id;
      $('sn-kind').value =
        guest === 'heroes'
          ? 'hero'
          : /^(era[12]|fire)$/.test(guest || '')
            ? guest
            : guest === 'extras'
              ? 'extra'
              : guest
                ? 'guest'
                : 'member';
      if (rank) $('sn-rank').value = rank;
      $('sn-rarity').value = rarity;
      showKind();
      for (const x of ALT_LOCKED) $(x).disabled = true;
      $('sn-form').classList.add('is-alt');
      $('sn-editing').hidden = false;
      $('sn-editing-text').textContent = L(shiny ? 'shiny_adding' : 'alt_adding', { name });
      $('sn-edit-cancel').querySelector('span').textContent = L(
        shiny ? 'shiny_cancel' : 'alt_cancel',
      );
      clearReview();
      $('sn-make').hidden = true;
      window.StewardFolds?.reveal(el);
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      say('');
      ready();
    }
    document.addEventListener('sticker-alt', (e) => startAlt(e.detail || {}));
    $('sn-edit-cancel').addEventListener('click', () => {
      const alt = Boolean(state.alt);
      leaveEdit();
      if (alt) {
        $('sn-form').reset();
        state.idTouched = false;
        showKind();
      }
      say('');
    });
    document.addEventListener('sticker-edit', (e) => startEdit(e.detail || {}));
    // Undo last edit (Sticker art): asked for here, approved below like the rest
    document.addEventListener('sticker-undo', async (e) => {
      const { id, name } = e.detail || {};
      const { ok, json } = await post({ type: 'lantern_sticker_undo', id }).catch(() => ({
        ok: false,
        json: {},
      }));
      window.StewardFolds?.reveal(el);
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (!ok) say(errorText(json.error, true), 'bad');
      else say(L('undo_sent', { name }), 'ok');
      await load();
    });
    for (const id of ['sn-bg', 'sn-outline']) $(id).addEventListener('change', remake);
    $('sn-tol').addEventListener('change', remake);
    $('sn-name').addEventListener('input', () => {
      if (!state.idTouched) $('sn-id').value = idOf($('sn-name').value);
      suggestHero();
      ready();
    });
    // (the picture is asked about once the name is finished, not at each letter)
    $('sn-name').addEventListener('change', () => suggestHero({ ask: true }));
    $('sn-id').addEventListener('input', () => {
      state.idTouched = true;
      ready();
    });
    for (const id of ['sn-player', 'sn-alliance', 'sn-pid']) $(id).addEventListener('input', ready);
    $('sn-kind').addEventListener('change', () => {
      defaultRarity($('sn-kind'), $('sn-rarity'));
      showKind();
      suggestHero({ ask: true });
    });
    const rarityPicked = () => {
      $('sn-rarity').dataset.touched = '1';
      suggestHero(); // chosen by hand: the suggestion goes
    };
    $('sn-rarity').addEventListener('change', rarityPicked);
    // (the rarity already shown, picked again: no `change`, yet chosen by hand all the same;
    // a hero's answer arriving after used to change it)
    $('sn-rarity').addEventListener('site-select:pick', rarityPicked);

    async function post(body) {
      const res = await fetch('/api/proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pass()}` },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      // Vercel's own answer to a request that is too large (not our JSON)
      if (res.status === 413 && !json.error) json.error = 'too_big';
      return { ok: res.ok, json };
    }
    // (`change`: an edit or undo, where "taken" means one of the sticker's is waiting; 'alt':
    // alt art, likewise)
    const errorText = (code, change = false) =>
      change && code === 'taken'
        ? L(
            change === 'alt'
              ? 'error_alt_waiting'
              : change === 'shiny'
                ? 'error_shiny_waiting'
                : change === 'altedit'
                  ? 'error_altedit_waiting'
                  : 'error_edit_waiting',
          )
        : code === 'too_big'
          ? L('too_big')
          : [
                'pending',
                'has_alt',
                'no_alt',
                'animated',
                'not_edited',
                'name',
                'id',
                'taken',
                'player',
                'alliance',
                'server',
                'pid',
                'picture',
                'opaque',
                'gone',
                'stewards_only',
                'login',
              ].includes(code)
            ? L(code === 'player' ? 'error_player_or_id' : `error_${code}`)
            : L('error_failed');

    $('sn-ai').addEventListener('change', () => {
      if (!$('sn-ai').checked) clearReview();
    });

    /**
     * The raw picked, as sent: as it is, or made smaller when the two pictures together would
     * be too large (the server re-saves it at 1600 at most anyway); '' when it can't fit.
     */
    async function rawToSend(sticker) {
      const room = MAX_BODY - sticker.length - 4000;
      let raw = await dataUrlOf(state.file);
      for (const [side, quality] of [
        [1600, 0.92],
        [1600, 0.8],
        [1200, 0.8],
        [900, 0.75],
      ]) {
        if (bytesOf(raw) <= MAX_SEND && raw.length <= room) break;
        raw = smaller(state.img, side, quality);
      }
      return bytesOf(raw) > MAX_SEND || raw.length > room ? '' : raw;
    }

    $('sn-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if ($('sn-send').disabled) return;
      state.busy = true;
      ready();
      try {
        if ($('sn-ai').checked) {
          const picture = stickerData(state.made.canvas);
          if (state.reviewed !== picture && !(await review(picture))) return;
        }
        say(L('sending'));
        if (state.edit) {
          const { id, name, alt } = state.edit;
          const sticker = stickerData(state.made.canvas);
          if (bytesOf(sticker) > MAX_SEND) {
            say(L('too_big'), 'bad');
            return;
          }
          // An alt remade from a new raw picked here: that raw goes too
          let raw = '';
          if (alt && state.file) {
            raw = await rawToSend(sticker);
            if (!raw) {
              say(L('too_big'), 'bad');
              return;
            }
          }
          const { ok, json } = await post(
            alt
              ? { type: 'lantern_sticker', altEdit: id, sticker, ...(raw ? { raw } : {}) }
              : { type: 'lantern_sticker', edit: id, sticker },
          );
          if (!ok) {
            say(errorText(json.error, alt ? 'altedit' : true), 'bad');
            return;
          }
          leaveEdit();
          $('sn-form').reset();
          delete $('sn-rarity').dataset.touched;
          showKind();
          say(L(alt ? 'sent_altedit' : 'sent_edit', { name }), 'ok');
          await load();
          return;
        }
        const sticker = stickerData(state.made.canvas);
        const raw = await rawToSend(sticker);
        if (!raw || bytesOf(sticker) > MAX_SEND) {
          say(L('too_big'), 'bad');
          return;
        }
        if (state.alt) {
          const { id, name, shiny } = state.alt;
          const { ok, json } = await post({
            type: 'lantern_sticker',
            [shiny ? 'shinyBase' : 'alt']: id,
            raw,
            sticker,
          });
          if (!ok) {
            say(errorText(json.error, shiny ? 'shiny' : 'alt'), 'bad');
            return;
          }
          leaveEdit();
          $('sn-form').reset();
          state.idTouched = false;
          showKind();
          say(L(shiny ? 'sent_shiny' : 'sent_alt', { name }), 'ok');
          await load();
          return;
        }
        const k = kind();
        const { ok, json } = await post({
          type: 'lantern_sticker',
          name: $('sn-name').value.trim(),
          id: $('sn-id').value.trim(),
          kind: k,
          player: noPlayer(k) ? '' : $('sn-player').value.trim(),
          rank: $('sn-rank').value,
          alliance: k === 'guest' ? $('sn-alliance').value.trim() : '',
          server: k === 'guest' ? $('sn-server').value.trim() : '',
          rarity: $('sn-rarity').value,
          pid: noPlayer(k) ? '' : $('sn-pid').value.trim(),
          raw,
          sticker,
        });
        if (!ok) {
          say(errorText(json.error), 'bad');
          return;
        }
        say(L('sent', { name: $('sn-name').value.trim() }), 'ok');
        $('sn-form').reset();
        clearReview();
        delete $('sn-rarity').dataset.touched;
        state.img = state.made = state.file = null;
        state.idTouched = false;
        $('sn-make').hidden = true;
        showKind();
        await load();
      } catch {
        say(L('error_failed'), 'bad');
      } finally {
        state.busy = false;
        ready();
      }
    });

    /** A sent sticker's picture (Stewards only: fetched with the pass), as an object URL. */
    async function pictureUrl(id, file) {
      const key = `${id}:${file}`;
      if (urls.has(key)) return urls.get(key);
      const res = await fetch(`/api/proposal?new_sticker=${encodeURIComponent(id)}&file=${file}`, {
        headers: { Authorization: `Bearer ${pass()}` },
        cache: 'no-store',
      });
      const url = res.ok ? URL.createObjectURL(await res.blob()) : '';
      urls.set(key, url);
      return url;
    }

    const lang = document.documentElement.lang || undefined;
    const when = (v) =>
      v ? new Date(v).toLocaleDateString(lang, { day: 'numeric', month: 'short' }) : '';

    function who(s) {
      if (noPlayer(s.kind)) return L(`kind_${s.kind}`);
      const rank = s.rank ? ` · ${s.rank}` : '';
      const player = s.player || L('by_id');
      if (s.kind === 'guest')
        return `${player} · [${s.alliance}]${s.server ? ` #${s.server}` : ''}${rank}`;
      return `${player}${rank}`;
    }

    /** Approved and not in the game yet: what the next update adds. */
    const waitingForUpdate = () => state.list.filter((s) => s.status === 'approved' && !s.added);

    function drawDownload() {
      const n = waitingForUpdate().length;
      const btn = $('sn-download');
      btn.disabled = !n;
      btn.querySelector('span').textContent = L('download_approved', { n });
    }

    /**
     * "Download approved" (owner, 2026-12-18): the approved stickers as a file, for the next
     * update (_scripts/add_stickers.py reads it); the queue isn't public.
     */
    async function download() {
      const btn = $('sn-download');
      const note = $('sn-download-note');
      btn.disabled = true;
      note.textContent = '';
      try {
        // In parts (2026-12-24): the whole queue in one answer passed the host's 4.5 MB limit
        // at about 14 stickers, and the download then failed with nothing to say why
        const json = { stickers: [] };
        for (let from = 0, parts = 0; from !== null && parts < 200; parts++) {
          const res = await fetch(`/api/proposal?new_sticker=approved&from=${from}`, {
            headers: { Authorization: `Bearer ${pass()}` },
            cache: 'no-store',
          });
          const part = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(errorText(part.error));
          json.stickers.push(...(part.stickers || []));
          from = Number.isInteger(part.next) && part.next > from ? part.next : null;
        }
        const n = json.stickers.length;
        const name = `approved-stickers-${new Date().toISOString().slice(0, 10)}.json`;
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(json)], { type: 'application/json' }),
        );
        const a = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        note.textContent = L('downloaded', { n, file: name });
      } catch (err) {
        note.textContent = err.message;
      } finally {
        drawDownload();
      }
    }

    /**
     * A sent sticker's details, changed in its row (owner, 2026-12-20: "can the submitted
     * stickers be editable, so I can alter rarities"): everything but its id and pictures. The
     * player ID is never shown: blank keeps the one kept.
     */
    function detailsForm(s) {
      const f = (name, label, input, cls = '') =>
        `<label class="sn-field${cls}" data-for="${name}"><span>${esc(label)}</span>${input}</label>`;
      const text = (name, value, max, extra = '') =>
        `<input type="text" data-f="${name}" value="${esc(value ?? '')}" maxlength="${max}" autocomplete="off"${extra}>`;
      return `<form class="sn-details" data-key="${esc(s.key || s.id)}" novalidate>
        <p class="sn-details-title">${esc(L('details_title', { name: s.name }))}</p>
        ${f('name', L('name'), text('name', s.name, 40))}
        ${f('kind', L('kind'), `<select data-f="kind" data-site-select>${KINDS.map((k) => opt(k, L(`kind_${k}`), s.kind === k)).join('')}</select>`)}
        ${f('player', L('player_either'), text('player', s.player, 40), ' sn-player')}
        ${f('rank', L('rank'), `<select data-f="rank" data-site-select>${RANKS.map((r) => opt(r, r, r === (s.rank || 'R3'))).join('')}</select>`, ' sn-player')}
        ${f('alliance', L('alliance'), text('alliance', s.alliance, 8), ' sn-guest')}
        ${f('server', L('server'), `<input type="number" data-f="server" value="${esc(s.server ?? '')}" min="1" max="9999" inputmode="numeric">`, ' sn-guest')}
        ${f('rarity', L('rarity'), `<select data-f="rarity" data-site-select>${RARITIES.map((r) => opt(r, t(`sticker_check.rarity_${r}`), r === s.rarity)).join('')}</select>`)}
        ${f('pid', L('pid_either'), text('pid', '', 20, ` inputmode="numeric" placeholder="${esc(s.hasId ? L('pid_kept') : '')}"`), ' sn-player')}
        <div class="sn-actions sn-wide">
          <button type="submit" class="btn btn-primary">${ic('check')}<span>${esc(L('details_save'))}</span></button>
          <button type="button" class="btn btn-secondary sn-btn" data-act="details-cancel">${ic('cross')}<span>${esc(L('details_cancel'))}</span></button>
          <span class="sn-status" role="status" aria-live="polite"></span>
        </div>
      </form>`;
    }

    /** Shows the details form's fields for its kind. */
    function detailsKind(form) {
      const k = form.querySelector('[data-f="kind"]').value;
      form.querySelectorAll('.sn-player').forEach((x) => (x.hidden = noPlayer(k)));
      form.querySelectorAll('.sn-guest').forEach((x) => (x.hidden = k !== 'guest'));
    }

    async function saveDetails(form) {
      const v = (name) => form.querySelector(`[data-f="${name}"]`).value.trim();
      const status = form.querySelector('.sn-status');
      const btn = form.querySelector('button[type="submit"]');
      const key = form.dataset.key;
      btn.disabled = true;
      status.className = 'sn-status';
      status.textContent = L('sending');
      const k = v('kind');
      const { ok, json } = await post({
        type: 'lantern_sticker_meta',
        id: key,
        name: v('name'),
        kind: k,
        player: noPlayer(k) ? '' : v('player'),
        rank: v('rank'),
        alliance: k === 'guest' ? v('alliance') : '',
        server: k === 'guest' ? v('server') : '',
        rarity: v('rarity'),
        pid: noPlayer(k) ? '' : v('pid'),
      }).catch(() => ({ ok: false, json: {} }));
      if (!ok) {
        btn.disabled = false;
        status.className = 'sn-status is-bad';
        status.textContent = errorText(json.error);
        return;
      }
      state.details = null;
      say(L('details_saved', { name: v('name') }), 'ok');
      await load();
    }

    function drawList() {
      drawDownload();
      const box = $('sn-list');
      if (!state.list.length) {
        box.innerHTML = `<p class="st-help">${esc(L('none'))}</p>`;
        return;
      }
      box.innerHTML = state.list
        .map((s) => {
          const status = s.added ? 'added' : s.status;
          // The request's key (a new sticker's id, or edit-<id> / undo-<id>)
          const key = s.key || s.id;
          const details =
            !s.mode && status !== 'added'
              ? `<button type="button" class="btn btn-secondary sn-btn" data-act="details" data-id="${esc(key)}" aria-expanded="${state.details === key}">${ic('pencil')}<span>${esc(L('details'))}</span></button>`
              : '';
          const actions =
            details +
            (status === 'waiting'
              ? `<button type="button" class="btn btn-secondary sn-btn" data-act="approve" data-id="${esc(key)}">${ic('check')}<span>${esc(L('approve'))}</span></button>
                 <button type="button" class="btn btn-secondary sn-btn" data-act="reject" data-id="${esc(key)}">${ic('cross')}<span>${esc(L('reject'))}</span></button>`
              : `<button type="button" class="btn btn-secondary sn-btn" data-act="remove" data-id="${esc(key)}">${ic('trash')}<span>${esc(L(status === 'added' ? 'clear' : 'withdraw'))}</span></button>`);
          // A sticker in the game's own pictures (an edit: now; an undo: now, and the one coming
          // back), next to the request's
          const site = (src, label) =>
            `<a class="sn-thumb" href="${esc(src)}" target="_blank" rel="noopener" title="${esc(label)}"><img alt="${esc(label)}" src="${esc(src)}"></a>`;
          const now = `/images/lantern/stickers/${encodeURIComponent(s.id)}.webp`;
          const thumbs =
            s.mode === 'edit' || s.mode === 'altedit'
              ? `<a class="sn-thumb" target="_blank" rel="noopener" title="${esc(L('pic_new'))}"><img alt="${esc(L('pic_new'))}" data-pic="${esc(key)}:sticker"></a>${site(s.mode === 'altedit' ? `/images/lantern/stickers/alt/${encodeURIComponent(s.id)}.webp` : now, L('pic_now'))}`
              : s.mode === 'undo'
                ? `${site(`/images/lantern/stickers/old/${encodeURIComponent(s.id)}-${Number(s.of)}.webp`, L('pic_back'))}${site(now, L('pic_now'))}`
                : `<a class="sn-thumb" target="_blank" rel="noopener"><img alt="" data-pic="${esc(key)}:sticker"></a>
            <a class="sn-thumb is-raw" target="_blank" rel="noopener"><img alt="" data-pic="${esc(key)}:raw"></a>`;
          const line = s.mode
            ? L(`mode_${s.mode}`)
            : `${who(s)} · ${t(`sticker_check.rarity_${s.rarity}`)}${s.hasId ? ` · ${L('has_id')}` : ''}`;
          return `<div class="sn-row${s.mode ? ` is-${esc(s.mode)}` : ''}" data-id="${esc(key)}">
            ${thumbs}
            <div class="sn-what">
              <strong>${esc(s.name)}</strong> <span class="sn-id">${esc(s.id)}</span>
              <span class="sn-line">${esc(line)}</span>
              <span class="sn-line">${esc(L('sent_by', { name: s.by, date: when(s.at) }))}${s.approvedBy ? ` · ${esc(L('approved_by', { name: s.approvedBy }))}` : ''}${s.changedBy ? ` · ${esc(L('changed_by', { name: s.changedBy }))}` : ''}</span>
              <span class="sn-badge is-${status}">${esc(L(`status_${status}`))}</span>
            </div>
            <div class="sn-row-actions">${actions}</div>
            ${state.details === key ? detailsForm(s) : ''}
          </div>`;
        })
        .join('');
      box.querySelectorAll('img[data-pic]').forEach(async (img) => {
        const [id, file] = img.dataset.pic.split(':'); // (id: the request's key)
        const url = await pictureUrl(id, file);
        if (url) {
          img.src = url;
          img.closest('a').href = url;
        }
      });
    }

    async function load() {
      try {
        const res = await fetch('/api/proposal?new_sticker=list', {
          headers: { Authorization: `Bearer ${pass()}` },
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(errorText(json.error));
        state.list = json.stickers || [];
        drawList();
      } catch (err) {
        $('sn-list').innerHTML =
          `<p class="st-help">${esc(L('failed', { error: err.message }))}</p>`;
      }
    }

    $('sn-download').addEventListener('click', download);
    $('sn-list').addEventListener('change', (e) => {
      const form = e.target.closest('.sn-details');
      if (form && e.target.dataset.f === 'kind') detailsKind(form);
    });
    $('sn-list').addEventListener('submit', (e) => {
      const form = e.target.closest('.sn-details');
      if (!form) return;
      e.preventDefault();
      saveDetails(form);
    });
    $('sn-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn || btn.disabled) return;
      const { act, id } = btn.dataset;
      if (act === 'details' || act === 'details-cancel') {
        state.details = act === 'details' && state.details !== id ? id : null;
        drawList();
        const form = $('sn-list').querySelector('.sn-details');
        if (form) {
          detailsKind(form);
          form.querySelector('[data-f="name"]').focus();
        }
        return;
      }
      // Rejecting or taking one off can't be undone: press twice
      if (act !== 'approve' && !btn.classList.contains('is-sure')) {
        el.querySelectorAll('.is-sure').forEach((b) => b.classList.remove('is-sure'));
        btn.classList.add('is-sure');
        btn.querySelector('span').textContent = L('press_again');
        return;
      }
      btn.disabled = true;
      const { ok, json } = await post(
        act === 'remove'
          ? { type: 'lantern_sticker_remove', id }
          : { type: 'lantern_sticker_review', id, approve: act === 'approve' },
      ).catch(() => ({ ok: false, json: {} }));
      if (!ok) say(errorText(json.error), 'bad');
      for (const key of [...urls.keys()])
        if (key.startsWith(`${id}:`) && act !== 'approve') urls.delete(key);
      await load();
    });

    showKind();
    load();
    return { reload: load };
  }

  window.StickerNew = { mount, makeSticker, idOf };
})();
