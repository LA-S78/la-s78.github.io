// api/_bot_garrison.js
// /calendar view: garrison (owner request, 2026-12-11): the Capitol event's garrison plan, as
// the calendar page shows it (api/_garrison.js): who holds the Capitol when, the percentage
// each alliance leaves at and who captures. Kept short for phones: two lines per alliance.
// "Live" without the bot doing anything: Discord's timestamps show every time in the reader's
// own time zone and count down by themselves. A Refresh button redraws the message with the
// window now under way (anyone can press it, on a shared message too); nothing is stored.

import { InteractionResponseType } from 'discord-interactions';
import { getGistData } from './_bot_common.js';
import { inLocale, say } from './_messages.js';
import { loadCalendar, roleColoursQuickly, siteOrigin } from './_bot_calendar.js';
import { sanitizeAlliances } from './_alliances.js';
import { garrisonFromState } from './_garrison.js';
import { gtDayMs } from './_season_pause.js';

const KINGDOM_COLOR = 0xb8975a;
const PREFIX = 'garrison:';

const ts = (ms, style) => `<t:${Math.floor(ms / 1000)}:${style}>`;
const colorNumber = (hex) =>
  /^#[0-9a-f]{6}$/i.test(hex || '') ? parseInt(hex.slice(1), 16) : null;
const same = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();

/**
 * The message (embed and buttons) for the plan at `now`.
 * @param {object} p
 * @param {object|null} p.plan describeGarrison()
 * @param {number} p.nextStart when the next event starts (no plan now)
 * @param {boolean} p.underWay whether this week's event is still to come or under way
 * @param {string|null} p.you the reader's alliance (private replies only), marked "(you)"
 * @param {string} p.lang the language, kept on the Refresh button
 * @param {string} p.calendarUrl the calendar page
 */
export function garrisonMessage({
  plan,
  nextStart,
  underWay,
  frozen,
  you,
  lang,
  calendarUrl,
  now,
}) {
  const buttons = {
    type: 1,
    components: [
      {
        type: 2,
        style: 2,
        emoji: { name: '🔄' },
        label: say('bot_garrison.refresh'),
        custom_id: `${PREFIX}${lang}:${you || '-'}`,
      },
      { type: 2, style: 5, label: say('bot_garrison.open_calendar'), url: calendarUrl },
    ],
  };
  if (!plan) {
    return {
      embeds: [
        {
          title: say('bot_garrison.title'),
          description: frozen
            ? frozenLine(frozen, ts)
            : underWay
              ? say('bot_garrison.unknown')
              : say('bot_garrison.none', { when: ts(nextStart, 'F'), rel: ts(nextStart, 'R') }),
          color: KINGDOM_COLOR,
        },
      ],
      components: [buttons],
    };
  }

  const live = now >= plan.start;
  const lines = [
    `📅 ${ts(plan.start, 'd')} · ${ts(plan.start, 't')} – ${ts(plan.end, 't')}`,
    live ? say('bot_garrison.live') : say('bot_garrison.starts', { when: ts(plan.start, 'R') }),
  ];
  let active = null;
  for (const w of plan.windows) {
    const state = now >= w.end ? 'done' : now >= w.start ? 'now' : 'next';
    if (state === 'now') active = w;
    const icon = { done: '✅', now: '▶️', next: '⏳' }[state];
    let head = `${icon} **${w.tag}**`;
    if (you && same(w.tag, you)) head += say('bot_garrison.you');
    if (w.captures) head += say('bot_garrison.captures');
    if (state === 'now') {
      const pct = Math.floor((now - w.start) / 600 / (plan.captureMinutes || 120));
      head += say('bot_garrison.now', { pct, when: ts(w.end, 'R') });
    }
    const target = w.captures
      ? say('bot_garrison.to_full')
      : say('bot_garrison.leave_at', { pct: w.leaveAt });
    lines.push('', head, `${ts(w.start, 't')} – ${ts(w.end, 't')} · ${target}`);
  }
  lines.push('', say('bot_garrison.updated', { when: ts(now, 'R') }));
  return {
    embeds: [
      {
        title: say('bot_garrison.title'),
        description: lines.join('\n'),
        color:
          colorNumber((active || plan.windows[plan.windows.length - 1]).color) ?? KINGDOM_COLOR,
      },
    ],
    components: [buttons],
  };
}

/** The Capitol frozen (season pauses): no event until the freeze ends. */
function frozenLine(frozen, ts) {
  const king = frozen.king ? `**[${frozen.king}]**` : null;
  if (!frozen.endMs) {
    return king ? say('bot_garrison.frozen_open', { king }) : say('bot_garrison.no_king_open');
  }
  const when = ts(frozen.endMs, 'F');
  const rel = ts(frozen.endMs, 'R');
  return king
    ? say('bot_garrison.frozen', { king, when, rel })
    : say('bot_garrison.no_king', { when, rel });
}

/** The plan from the stored state, now. */
async function currentPlan(now = Date.now()) {
  const { calConfig, alliances, rewardsState } = await loadCalendar(getGistData);
  const coloured = sanitizeAlliances(alliances, await roleColoursQuickly());
  const { plan, status, nextStart } = garrisonFromState({
    calConfig,
    mapState: { alliances },
    rewardsState,
    coloured,
    now,
  });
  // This week's event not over yet, but no plan: the Top 4 ranks aren't known
  const g = { start_hour_gt: 12, event_hours: 6, ...(calConfig.garrison || {}) };
  const thisEnd =
    status.captureTimestamp * 1000 + (Number(g.start_hour_gt) + Number(g.event_hours)) * 3600000;
  // The Capitol frozen now, or for this week's event (season pauses)
  const ice = status.pause?.capitol || (!plan && now < thisEnd ? status.captureFrozen : null);
  const frozen = ice
    ? { king: ice.king || null, endMs: ice.end ? gtDayMs(ice.end, calConfig) : null }
    : null;
  return { plan, nextStart, underWay: !plan && now < thisEnd, frozen };
}

/** /calendar view:garrison, from api/_bot_calendar.js (reply: its public/private reply). */
export async function garrisonReply({ reply, lang, you, resolvedHost }) {
  const now = Date.now();
  const { plan, nextStart, underWay, frozen } = await currentPlan(now);
  const calendarUrl = `${siteOrigin(resolvedHost)}/calendar.html`;
  return reply(garrisonMessage({ plan, nextStart, underWay, frozen, you, lang, calendarUrl, now }));
}

/** The Refresh button: the same message, redrawn for now, in the language it was asked in. */
export async function handleGarrisonButton(ctx) {
  const { res, custom_id, resolvedHost } = ctx;
  const [lang, tag] = custom_id.slice(PREFIX.length).split(':');
  const you = tag && tag !== '-' ? tag : null;
  return inLocale(lang || ctx.lang, async () => {
    const now = Date.now();
    const { plan, nextStart, underWay, frozen } = await currentPlan(now);
    const calendarUrl = `${siteOrigin(resolvedHost)}/calendar.html`;
    return res.status(200).json({
      type: InteractionResponseType.UPDATE_MESSAGE,
      data: garrisonMessage({ plan, nextStart, underWay, frozen, you, lang, calendarUrl, now }),
    });
  });
}
