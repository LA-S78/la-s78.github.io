/**
 * js/season-pauses.js - the Steward tools page's Season pauses card (owner, 2026-12-13).
 *
 * Between seasons Kingdom War is sometimes on hold and the King sometimes frozen. A Steward
 * schedules a pause here: one start date, and either part or both, each with its own end
 * (or "until further notice"); KvK says which week it comes back as, the freeze who is King
 * ("No King yet" at a server's start). The server checks and keeps it (api/_season_pause.js,
 * through /api/dashboard?steward=pauses | pause-save | pause-end).
 *
 * The form shows a rotation preview of the draft (⚠️ doubles and skips), and a second card,
 * Capitol rotation, shows the coming weeks and lets a Steward correct them: swap two weeks'
 * holders, or set one week's (api/_rotation_preview.js, through ?steward=rotation-preview |
 * fix-save | fix-undo).
 *
 *   SeasonPauses.mount(el, { ask, rotationEl })   ask(query) -> fetch Response (the page's
 *   own helper); rotationEl: the Capitol rotation card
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

  function mount(el, { ask, rotationEl = null }) {
    let data = null; // { today, pauses, rotation, fixes, holder, alliances }
    let editing = null; // the pause being edited, or {} for a new one
    let fixing = null; // the correction form: { kind: 'swap' | 'set' }, or null
    let previewTimer = null;
    let previewAsk = 0; // the latest preview asked for (older answers are dropped)

    const tagHtml = (tag) => {
      const a = (data?.alliances || []).find((x) => x.tag === tag);
      return a?.color
        ? `<span class="ally-text" style="--ally: ${esc(a.color)}">[${esc(tag)}]</span>`
        : `[${esc(tag)}]`;
    };

    /** A string with alliance tags in it: the text escaped, each tag in its colour. */
    const Lt = (key, vars = {}, tags = {}) => {
      const marks = {};
      for (const [k, tag] of Object.entries(tags)) marks[k] = `\u0001${k}\u0001`;
      let html = esc(L(key, { ...vars, ...marks }));
      for (const [k, tag] of Object.entries(tags))
        html = html.split(`\u0001${k}\u0001`).join(tagHtml(tag));
      return html;
    };
    const weekName = (r) =>
      Number(r.clockWeek) === 0 ? L('week_off') : L('week_n', { n: r.clockWeek });

    /** A warning of the preview, in words. */
    function warnText(w) {
      if (w.kind === 'skip') {
        return Lt('w_skip', { week: weekName({ clockWeek: w.clockWeek }) }, { tag: w.tag });
      }
      return Lt(`w_${w.kind}`, { date: day(w.friday) }, { tag: w.tag });
    }

    /**
     * The coming weeks (a preview from the server): one line a week (a freeze's weeks in
     * one), ⚠️ on a week with a warning, and the warnings below. Only weeks from `from` (a
     * GT date) on, and not more than `max`.
     */
    function previewHtml(prev, { from = null, max = 12 } = {}) {
      const rows = (prev?.rows || [])
        .filter((r) => !r.past && (!from || r.friday >= from))
        .slice(0, max);
      const lines = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (r.frozen) {
          let j = i;
          while (j + 1 < rows.length && rows[j + 1].frozen && rows[j + 1].king === r.king) j++;
          const when =
            j > i
              ? L('date_range', { from: day(r.friday), to: day(rows[j].friday) })
              : day(r.friday);
          const who = r.king ? Lt('frozen_king', {}, { tag: r.king }) : esc(L('frozen_no_king'));
          lines.push(
            `<li class="rp-row is-frozen"><span class="rp-date">${esc(when)}</span><span>${ic('snowflake')}${who}</span><span></span></li>`,
          );
          i = j;
          continue;
        }
        const fixed = r.fixed ? ` <span class="st-small">(${esc(L('row_fixed'))})</span>` : '';
        const held = r.held ? ` ${ic('pause')}` : '';
        lines.push(
          `<li class="rp-row${r.flags.length ? ' is-warn' : ''}"><span class="rp-date">${esc(day(r.friday))}</span><span>${esc(weekName(r))}: ${r.tag ? tagHtml(r.tag) : '—'}${fixed}${held}</span><span>${r.flags.length ? ic('warning', 'warn') : ''}</span></li>`,
        );
      }
      const shown = new Set(rows.map((r) => r.friday));
      const warnings = (prev?.warnings || []).filter((w) => shown.has(w.friday));
      const notes = warnings.length
        ? `<ul class="rp-notes">${warnings.map((w) => `<li>${ic('warning', 'warn')}<span>${warnText(w)}</span></li>`).join('')}</ul>`
        : `<p class="rp-ok">${ic('check', 'ok')}${esc(L('no_warnings'))}</p>`;
      return `<ul class="rp-list">${lines.join('')}</ul>${notes}`;
    }

    /** The draft pause in the form, as the server takes it. */
    function formBody(f) {
      const v = (n) => f.elements[n].value;
      return {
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
    }

    /** Asks the server for the rotation with a draft (a pause or a correction) applied. */
    async function draftPreview(draft) {
      const r = await ask(
        `steward=rotation-preview&data=${encodeURIComponent(JSON.stringify(draft))}`,
      );
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || r.statusText);
      return out;
    }

    /** The pause form's rotation preview, a moment after the last change. */
    function schedulePausePreview() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(pausePreview, 350);
    }
    async function pausePreview() {
      const f = el.querySelector('.sp-form');
      const box = f?.querySelector('[data-preview]');
      if (!box) return;
      const body = formBody(f);
      const head = `<h4>${esc(L('preview_title'))}</h4>`;
      if (!body.kvk && !body.capitol) {
        box.innerHTML = '';
        return;
      }
      const ask = ++previewAsk;
      box.innerHTML = `${head}<p class="st-small">${esc(L('preview_loading'))}</p>`;
      try {
        const prev = await draftPreview({ pause: { ...body, name: body.name || '…' } });
        if (ask !== previewAsk) return;
        const open = (body.kvk && !body.kvk.end) || (body.capitol && !body.capitol.end);
        box.innerHTML =
          head +
          previewHtml(prev, { from: body.start }) +
          (open ? `<p class="st-small">${esc(L('preview_open'))}</p>` : '') +
          ((prev.warnings || []).length
            ? `<p class="st-small">${esc(L('preview_fix_after'))}</p>`
            : '');
      } catch (err) {
        if (ask !== previewAsk) return;
        box.innerHTML = `${head}<p class="sp-result">${ic('cross', 'bad')}${esc(err.message)}</p>`;
      }
    }

    /** The weeks a correction can name: coming, not frozen, not corrected already. */
    const fixable = () =>
      (data?.rotation?.rows || []).filter((r) => !r.past && !r.frozen && !r.fixed && r.tag);
    const weekOption = (r, selected) =>
      `<option value="${esc(r.friday)}"${selected ? ' selected' : ''}>${esc(`${day(r.friday)} · ${weekName(r)} · [${r.tag}]`)}</option>`;

    function fixForm() {
      const weeks = fixable();
      if (weeks.length < 1) return `<p class="st-small">${esc(L('fix_no_weeks'))}</p>`;
      const kind = fixing.kind;
      // The first week with a warning, else the first; a swap's other week: the next one
      const firstWarn = weeks.findIndex((r) => r.flags.length);
      const a = firstWarn >= 0 ? firstWarn : 0;
      const b = Math.min(a + 1, weeks.length - 1);
      const holderOpts = (data.alliances || [])
        .map((x) => `<option value="${esc(x.tag)}">[${esc(x.tag)}]</option>`)
        .join('');
      return `<form class="rp-form" autocomplete="off">
        <div class="rp-kinds" role="group">
          <button type="button" class="btn btn-secondary btn-sm" data-kind="swap" aria-pressed="${kind === 'swap'}">${ic('swap')}${esc(L('fix_swap'))}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-kind="set" aria-pressed="${kind === 'set'}">${ic('crown')}${esc(L('fix_set'))}</button>
        </div>
        <div class="sp-grid">
          <label>${esc(L('fix_week'))}<select name="date" data-site-select>${weeks.map((r, i) => weekOption(r, i === a)).join('')}</select></label>
          ${
            kind === 'swap'
              ? `<label>${esc(L('fix_with'))}<select name="other" data-site-select>${weeks.map((r, i) => weekOption(r, i === b)).join('')}</select></label>`
              : `<label>${esc(L('fix_holder'))}<select name="tag" data-site-select>${holderOpts}</select></label>`
          }
        </div>
        <div class="sp-grid"><label>${esc(L('fix_reason'))}<input type="text" name="reason" maxlength="80" placeholder="${esc(L('fix_reason_placeholder'))}" required></label></div>
        <div class="rp" data-fix-preview></div>
        <p class="sp-result" data-result role="status"></p>
        <div class="sp-acts">
          <button type="button" class="btn btn-secondary" data-fix-cancel>${esc(L('cancel'))}</button>
          <button type="submit" class="btn btn-primary">${esc(L('fix_save'))}</button>
        </div>
      </form>`;
    }

    /** The correction as the server takes it. */
    function fixBody(f) {
      const v = (n) => (f.elements[n] ? f.elements[n].value : undefined);
      return fixing.kind === 'swap'
        ? { kind: 'swap', date: v('date'), other: v('other'), reason: v('reason').trim() }
        : { kind: 'set', date: v('date'), tag: v('tag'), reason: v('reason').trim() };
    }

    /** Before → after: the weeks the draft correction changes, and the warnings after it. */
    async function fixPreview() {
      const f = rotationEl?.querySelector('.rp-form');
      const box = f?.querySelector('[data-fix-preview]');
      if (!box) return;
      const body = fixBody(f);
      const head = `<h4>${esc(L('fix_before_after'))}</h4>`;
      const ask = ++previewAsk;
      try {
        const after = await draftPreview({ fix: { ...body, reason: body.reason || '…' } });
        if (ask !== previewAsk) return;
        const before = new Map((data.rotation?.rows || []).map((r) => [r.friday, r]));
        const changed = (after.rows || []).filter(
          (r) => !r.past && before.get(r.friday) && before.get(r.friday).tag !== r.tag,
        );
        const lines = changed
          .map((r) => {
            const was = before.get(r.friday).tag;
            return `<li class="rp-row${r.flags.length ? ' is-warn' : ''}"><span class="rp-date">${esc(day(r.friday))}</span><span>${esc(weekName(r))}: ${was ? tagHtml(was) : '—'} → ${tagHtml(r.tag)}</span><span>${r.flags.length ? ic('warning', 'warn') : ic('check', 'ok')}</span></li>`;
          })
          .join('');
        const warnings = (after.warnings || []).filter((w) =>
          (after.rows || []).some((r) => r.friday === w.friday && !r.past),
        );
        const notes = warnings.length
          ? `<ul class="rp-notes">${warnings.map((w) => `<li>${ic('warning', 'warn')}<span>${warnText(w)}</span></li>`).join('')}</ul>`
          : `<p class="rp-ok">${ic('check', 'ok')}${esc(L('no_warnings'))}</p>`;
        box.innerHTML = `${head}<ul class="rp-list">${lines}</ul>${notes}`;
      } catch (err) {
        if (ask !== previewAsk) return;
        box.innerHTML = `${head}<p class="sp-result">${ic('cross', 'bad')}${esc(err.message)}</p>`;
      }
    }

    function fixRow(g) {
      const weeks = g.weeks
        .map((w) => {
          const name = w.clockWeek === null ? '' : ` · ${esc(weekName(w))}`;
          return `<span>${esc(day(w.date))}${name}: ${w.was ? tagHtml(w.was) : '—'} → ${tagHtml(w.tag)}</span>`;
        })
        .join('');
      const by = g.by ? ` · ${esc(L('fix_by', { name: g.by }))}` : '';
      return `<li class="sp-row" data-group="${esc(g.group)}">
        <div class="sp-row-main"><strong>${ic(g.kind === 'swap' ? 'swap' : 'crown')}${esc(L(g.kind === 'swap' ? 'fix_swap' : 'fix_set'))}</strong> <span class="st-small">${esc(g.reason)}${by}</span>
          <div class="sp-row-parts">${weeks}</div></div>
        <div class="sp-row-acts"><button type="button" class="btn btn-secondary btn-sm" data-undo>${esc(L('fix_undo'))}</button></div></li>`;
    }

    /** The Capitol rotation card: the coming weeks, the corrections, and the form. */
    function drawRotation() {
      if (!rotationEl) return;
      const fixes = data.fixes || [];
      rotationEl.innerHTML = `<h3>${ic('crown')}${esc(L('rotation_title'))}</h3>
        <p class="sub-text">${esc(L('rotation_help'))}</p>
        <div class="rp">${previewHtml(data.rotation, { max: 10 })}</div>
        ${fixes.length ? `<h4>${esc(L('fixes_title'))}</h4><ul class="sp-list">${fixes.map(fixRow).join('')}</ul>` : ''}
        ${fixing ? fixForm() : `<button type="button" class="btn btn-secondary" data-fix-new>${ic('pencil')}${esc(L('fix_new'))}</button>`}
        <p class="sp-result" data-done role="status"></p>`;
      if (fixing) fixPreview();
    }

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
      // A part that has ended is shown and can't be changed (the server keeps it as it is)
      const over = (part) =>
        Boolean(p.id && part?.end && (part.end < today || part.end <= p.start));
      const overNote = (part) =>
        over(part) ? `<p class="st-small">${ic('check', 'ok')}${esc(L('part_ended'))}</p>` : '';
      // The freeze's end follows KvK's until it's changed: one saved different is its own
      const ownEnd = p.id && cap && (cap.end || null) !== (kvk?.end || null);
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
        <fieldset class="sp-part${kvk ? '' : ' is-off'}" data-part="kvk"${over(kvk) ? ' data-ended' : ''}>
          <legend><label><input type="checkbox" name="kvk"${kvk ? ' checked' : ''}> ${ic('pause')}${esc(L('kvk'))}</label></legend>
          <p class="st-small">${esc(L('kvk_help'))}</p>${overNote(kvk)}
          <div class="sp-grid">
            <label>${esc(L('ends_monday'))}<input type="date" name="kvk_end" step="7"${over(kvk) ? '' : ` min="${esc(nextMonday(today))}"`} value="${esc(kvk?.end || defEnd)}"></label>
            <label>${esc(L('resumes'))}<select name="resume_as" data-site-select>
              <option value="off"${kvk?.resume_as !== 'week_1' ? ' selected' : ''}>${esc(L('resume_off'))}</option>
              <option value="week_1"${kvk?.resume_as === 'week_1' ? ' selected' : ''}>${esc(L('resume_w1'))}</option>
            </select></label>
          </div>
          <label class="sp-check"><input type="checkbox" name="kvk_open"${kvk && !kvk.end ? ' checked' : ''}> ${esc(L('open'))}</label>
        </fieldset>
        <fieldset class="sp-part${cap ? '' : ' is-off'}" data-part="capitol"${over(cap) ? ' data-ended' : ''}>
          <legend><label><input type="checkbox" name="capitol"${cap ? ' checked' : ''}> ${ic('snowflake')}${esc(L('capitol'))}</label></legend>
          <p class="st-small">${esc(L('capitol_help'))}</p>${overNote(cap)}
          <div class="sp-grid">
            <label>${esc(L('ends'))}<input type="date" name="capitol_end"${over(cap) ? '' : ` min="${esc(today)}"`}${ownEnd ? ' data-touched="1"' : ''} value="${esc(cap?.end || defEnd)}"></label>
            <label>${esc(L('king'))}<select name="king" data-site-select>${kingOpts}</select></label>
          </div>
          <label class="sp-check"><input type="checkbox" name="capitol_open"${cap && !cap.end ? ' checked' : ''}> ${esc(L('open'))}</label>
        </fieldset>
        <div class="rp" data-preview></div>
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
      if (editing) {
        sync();
        pausePreview();
      }
      drawRotation();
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
      // (a part that has ended: nothing of it can be changed)
      for (const box of f.querySelectorAll('[data-ended]')) {
        for (const input of box.querySelectorAll('input, select')) input.disabled = true;
      }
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

    async function send(query, okText, card = el) {
      const r = await ask(query);
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || r.statusText);
      if (card === el) editing = null;
      else fixing = null;
      await load();
      const done = card.querySelector('[data-done]');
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
        schedulePausePreview();
      }
    });
    el.addEventListener('input', (e) => {
      if (e.target.closest('.sp-form') && e.target.name === 'name') return;
      if (e.target.closest('.sp-form')) schedulePausePreview();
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
      const body = formBody(f);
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

    if (rotationEl) {
      rotationEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.hasAttribute('data-fix-new')) {
          fixing = { kind: 'swap' };
          drawRotation();
        } else if (btn.hasAttribute('data-fix-cancel')) {
          fixing = null;
          drawRotation();
        } else if (btn.dataset.kind) {
          const reason = rotationEl.querySelector('.rp-form [name=reason]')?.value || '';
          fixing = { kind: btn.dataset.kind };
          drawRotation();
          const input = rotationEl.querySelector('.rp-form [name=reason]');
          if (input) input.value = reason;
        } else if (btn.hasAttribute('data-undo')) {
          if (!window.confirm(L('fix_undo_confirm'))) return;
          btn.disabled = true;
          try {
            const group = btn.closest('[data-group]').dataset.group;
            await send(
              `steward=fix-undo&group=${encodeURIComponent(group)}`,
              L('fix_undone'),
              rotationEl,
            );
          } catch (err) {
            btn.disabled = false;
            window.alert(err.message);
          }
        }
      });
      rotationEl.addEventListener('change', (e) => {
        if (e.target.closest('.rp-form') && e.target.name !== 'reason') fixPreview();
      });
      rotationEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        const result = f.querySelector('[data-result]');
        const button = f.querySelector('[type=submit]');
        button.disabled = true;
        result.textContent = '';
        try {
          await send(
            `steward=fix-save&data=${encodeURIComponent(JSON.stringify(fixBody(f)))}`,
            L('fix_saved'),
            rotationEl,
          );
        } catch (err) {
          button.disabled = false;
          result.innerHTML = ic('cross', 'bad') + esc(err.message);
        }
      });
    }

    load().catch((err) => {
      el.innerHTML = `<p class="status-banner error">${esc(err.message)}</p>`;
    });
    // (the Steward page mounts the card once: without this it was mounted again at each
    // reload of the overview, and every press then saved or asked twice, 2026-12-24)
    return { reload: load };
  }

  window.SeasonPauses = { mount };
})();
