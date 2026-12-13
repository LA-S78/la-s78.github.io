/**
 * js/season-pauses.js - the Steward tools page's Season pauses card (owner, 2026-12-13).
 *
 * Between seasons Kingdom War is sometimes on hold and the King sometimes frozen. A Steward
 * schedules a pause here: one start date, and either part or both, each with its own end
 * (or "until further notice"); KvK says which week it comes back as, the freeze who is King
 * ("No King yet" at a server's start). The server checks and keeps it (api/_season_pause.js,
 * through /api/dashboard?steward=pauses | pause-save | pause-end).
 *
 *   SeasonPauses.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `season_pauses` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`season_pauses.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = document.documentElement.lang || undefined;
  /** "Mon 1 Feb" from a GT date (YYYY-MM-DD), in the page's language (read as a plain date). */
  const day = (d) => {
    if (!d) return '';
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(y, m - 1, dd).toLocaleDateString(lang, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  };
  /** The date `n` days after a GT date. */
  const plus = (d, n) => {
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
  };
  /** The Monday on or after a GT date. */
  const nextMonday = (d) => {
    const [y, m, dd] = d.split('-').map(Number);
    const wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); // 0 = Sunday
    return plus(d, (8 - wd) % 7);
  };

  function mount(el, { ask }) {
    let data = null; // { today, pauses, holder, alliances }
    let editing = null; // the pause being edited, or {} for a new one

    const tagHtml = (tag) => {
      const a = (data?.alliances || []).find((x) => x.tag === tag);
      return a?.color
        ? `<span class="ally-text" style="--ally: ${esc(a.color)}">[${esc(tag)}]</span>`
        : `[${esc(tag)}]`;
    };

    function row(p) {
      const bits = [];
      if (p.kvk) {
        const back = L(p.kvk.resume_as === 'week_1' ? 'back_as_w1' : 'back_as_off');
        bits.push(
          `${ic('pause')}${esc(p.kvk.end ? L('row_kvk', { date: day(p.kvk.end) }) : L('row_kvk_open'))}${p.kvk.end ? ` · ${esc(back)}` : ''}`,
        );
      }
      if (p.capitol) {
        const king = p.capitol.king ? tagHtml(p.capitol.king) : esc(L('no_king'));
        bits.push(
          `${ic('snowflake')}${esc(p.capitol.end ? L('row_capitol', { date: day(p.capitol.end) }) : L('row_capitol_open'))} · ${king}`,
        );
      }
      const when = p.started ? L('row_under_way') : L('row_starts', { date: day(p.start) });
      return `<li class="sp-row" data-id="${esc(p.id)}">
        <div class="sp-row-main"><strong>${esc(p.name)}</strong> <span class="st-small">${esc(when)}</span>
          <div class="sp-row-parts">${bits.map((b) => `<span>${b}</span>`).join('')}</div></div>
        <div class="sp-row-acts">
          <button type="button" class="btn btn-secondary btn-sm" data-edit>${esc(L('edit'))}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-end>${esc(L(p.started ? 'end_now' : 'remove'))}</button>
        </div></li>`;
    }

    function form() {
      const p = editing || {};
      const today = data.today;
      const started = Boolean(p.started);
      const start = p.start || nextMonday(today);
      const defEnd = plus(nextMonday(start), 21);
      const kvk = p.id ? p.kvk : { end: defEnd, resume_as: 'off' };
      const cap = p.id ? p.capitol : { end: defEnd, king: data.holder || null };
      const kingOpts = [
        ...(data.alliances || []).map(
          (a) =>
            `<option value="${esc(a.tag)}"${cap?.king === a.tag ? ' selected' : ''}>${esc(a.tag === data.holder ? L('king_current', { tag: a.tag }) : `[${a.tag}]`)}</option>`,
        ),
        `<option value=""${cap && !cap.king ? ' selected' : ''}>${esc(L('no_king'))}</option>`,
      ].join('');
      return `<form class="sp-form" autocomplete="off">
        <div class="sp-grid">
          <label>${esc(L('starts'))}<input type="date" name="start" value="${esc(start)}" min="${esc(today)}" ${started ? 'disabled' : ''} required></label>
          <label>${esc(L('name'))}<input type="text" name="name" maxlength="40" value="${esc(p.name || '')}" placeholder="${esc(L('name_placeholder'))}" required></label>
        </div>
        <fieldset class="sp-part${kvk ? '' : ' is-off'}" data-part="kvk">
          <legend><label><input type="checkbox" name="kvk"${kvk ? ' checked' : ''}> ${ic('pause')}${esc(L('kvk'))}</label></legend>
          <p class="st-small">${esc(L('kvk_help'))}</p>
          <div class="sp-grid">
            <label>${esc(L('ends_monday'))}<input type="date" name="kvk_end" step="7" min="${esc(nextMonday(today))}" value="${esc(kvk?.end || defEnd)}"></label>
            <label>${esc(L('resumes'))}<select name="resume_as" data-site-select>
              <option value="off"${kvk?.resume_as !== 'week_1' ? ' selected' : ''}>${esc(L('resume_off'))}</option>
              <option value="week_1"${kvk?.resume_as === 'week_1' ? ' selected' : ''}>${esc(L('resume_w1'))}</option>
            </select></label>
          </div>
          <label class="sp-check"><input type="checkbox" name="kvk_open"${kvk && !kvk.end ? ' checked' : ''}> ${esc(L('open'))}</label>
        </fieldset>
        <fieldset class="sp-part${cap ? '' : ' is-off'}" data-part="capitol">
          <legend><label><input type="checkbox" name="capitol"${cap ? ' checked' : ''}> ${ic('snowflake')}${esc(L('capitol'))}</label></legend>
          <p class="st-small">${esc(L('capitol_help'))}</p>
          <div class="sp-grid">
            <label>${esc(L('ends'))}<input type="date" name="capitol_end" min="${esc(today)}" value="${esc(cap?.end || defEnd)}"></label>
            <label>${esc(L('king'))}<select name="king" data-site-select>${kingOpts}</select></label>
          </div>
          <label class="sp-check"><input type="checkbox" name="capitol_open"${cap && !cap.end ? ' checked' : ''}> ${esc(L('open'))}</label>
        </fieldset>
        <p class="sp-result" data-result role="status"></p>
        <div class="sp-acts">
          <button type="button" class="btn btn-secondary" data-cancel>${esc(L('cancel'))}</button>
          <button type="submit" class="btn btn-primary">${esc(L('save'))}</button>
        </div>
      </form>`;
    }

    function draw() {
      const list = data.pauses || [];
      el.innerHTML = `<h3>${ic('pause')}${esc(L('title'))}</h3>
        <p class="sub-text">${esc(L('help'))}</p>
        ${list.length ? `<ul class="sp-list">${list.map(row).join('')}</ul>` : `<p class="st-small">${esc(L('none'))}</p>`}
        ${editing ? form() : `<button type="button" class="btn btn-secondary" data-new>${ic('plus')}${esc(L('new'))}</button>`}
        <p class="sp-result" data-done role="status"></p>`;
      if (editing) sync();
    }

    /** Greys out a part that's off, and an end date that's "until further notice". */
    function sync() {
      const f = el.querySelector('.sp-form');
      if (!f) return;
      for (const part of ['kvk', 'capitol']) {
        const on = f.elements[part].checked;
        f.querySelector(`[data-part="${part}"]`).classList.toggle('is-off', !on);
        f.elements[`${part}_end`].disabled = !on || f.elements[`${part}_open`].checked;
        f.elements[`${part}_open`].disabled = !on;
      }
      f.elements.resume_as.disabled = !f.elements.kvk.checked;
      f.elements.king.disabled = !f.elements.capitol.checked;
    }

    async function load() {
      const r = await ask('steward=pauses');
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        el.innerHTML = `<p class="status-banner error">${esc(out.error || r.statusText)}</p>`;
        return;
      }
      data = out;
      draw();
    }

    async function send(query, okText) {
      const r = await ask(query);
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || r.statusText);
      editing = null;
      await load();
      const done = el.querySelector('[data-done]');
      if (done) done.innerHTML = ic('check', 'ok') + esc(okText);
    }

    el.addEventListener('change', (e) => {
      if (e.target.closest('.sp-form')) {
        // The freeze ends with KvK unless changed: moving KvK's end moves the freeze's too
        const f = e.target.form;
        if (e.target.name === 'kvk_end' && f.elements.capitol_end.dataset.touched !== '1') {
          f.elements.capitol_end.value = e.target.value;
        }
        if (e.target.name === 'capitol_end') e.target.dataset.touched = '1';
        sync();
      }
    });
    el.addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.hasAttribute('data-new')) {
        editing = {};
        draw();
      } else if (btn.hasAttribute('data-cancel')) {
        editing = null;
        draw();
      } else if (btn.hasAttribute('data-edit')) {
        editing = (data.pauses || []).find((p) => p.id === btn.closest('[data-id]').dataset.id);
        draw();
      } else if (btn.hasAttribute('data-end')) {
        const p = (data.pauses || []).find((x) => x.id === btn.closest('[data-id]').dataset.id);
        if (!p) return;
        const text = p.started
          ? L('end_confirm', { name: p.name, monday: day(nextMonday(data.today)) })
          : L('remove_confirm', { name: p.name });
        if (!window.confirm(text)) return;
        btn.disabled = true;
        try {
          await send(
            `steward=pause-end&id=${encodeURIComponent(p.id)}`,
            L(p.started ? 'ended' : 'removed'),
          );
        } catch (err) {
          btn.disabled = false;
          window.alert(err.message);
        }
      }
    });
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const result = f.querySelector('[data-result]');
      const v = (n) => f.elements[n].value;
      const body = {
        id: editing?.id || undefined,
        name: v('name').trim(),
        start: editing?.started ? editing.start : v('start'),
        kvk: f.elements.kvk.checked
          ? { end: f.elements.kvk_open.checked ? null : v('kvk_end'), resume_as: v('resume_as') }
          : null,
        capitol: f.elements.capitol.checked
          ? {
              end: f.elements.capitol_open.checked ? null : v('capitol_end'),
              king: v('king') || null,
            }
          : null,
      };
      const button = f.querySelector('[type=submit]');
      button.disabled = true;
      result.textContent = '';
      try {
        await send(
          `steward=pause-save&data=${encodeURIComponent(JSON.stringify(body))}`,
          L('saved'),
        );
      } catch (err) {
        button.disabled = false;
        result.innerHTML = ic('cross', 'bad') + esc(err.message);
      }
    });

    load().catch((err) => {
      el.innerHTML = `<p class="status-banner error">${esc(err.message)}</p>`;
    });
  }

  window.SeasonPauses = { mount };
})();
