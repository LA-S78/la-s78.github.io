// api/_calendar_access.js
// Who may read an alliance's own events from /api/calendar (owner, 2026-12-27 and
// 2027-01-01). They were sent to anyone who asked by tag. Now only to:
// - someone signed in on the site (login pass in the Authorization header) whose alliance
//   it is, whatever their rank, or a Steward;
// - a link made by /calendar in Discord for that alliance, in a private reply (its token
//   comes back in the X-Calendar-Link header; 24 hours), or an older manage link;
// - the Android widgets app, whose own token names its alliance (api/_phone_widgets.js;
//   checked in api/calendar.js before this).
// Everyone else gets the calendar without them, and `allianceLocked: true` so the page can
// say why.
import { createToken, verifyToken, verifySessionToken } from './_tokens.js';
import { freshSession } from './_session_fresh.js';
import { currentSession } from './_alliance_register.js';
import { isSteward } from './_stewards.js';
import { sameScope } from './_alliances.js';

export const VIEW_LINK_MS = 24 * 3600 * 1000;
const LINK_ACTIONS = ['view_events', 'manage_events'];

/** The token for a /calendar link that shows `tag`'s events (private replies only). */
export function viewLinkToken(tag, secret, now = Date.now()) {
  return createToken(
    { action: 'view_events', scope: String(tag), exp: now + VIEW_LINK_MS },
    secret,
  );
}

/**
 * May this request read `tag`'s events?
 * @param {object} req the request (headers: Authorization, X-Calendar-Link)
 * @param {string} tag the alliance asked for
 * @param {{ secret?: string, gist?: object, session?: Function }} [options] (tests)
 */
export async function mayReadAlliance(req, tag, options = {}) {
  const secret = options.secret ?? process.env.DISCORD_BOT_TOKEN;
  if (!tag || !secret || /^global$/i.test(String(tag).trim())) return false;

  const link = req.headers?.['x-calendar-link'];
  if (link) {
    const payload = verifyToken(String(link), secret);
    if (payload && LINK_ACTIONS.includes(payload.action) && sameScope(payload.scope, tag)) {
      return true;
    }
  }

  const pass = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  if (!pass) return false;
  const verified = verifySessionToken(pass, secret);
  if (!verified) return false;
  if (isSteward(verified.uid)) return true;
  // The member's alliance and rank as they are now, not as the pass was given them
  const check =
    options.session || (async (s) => currentSession(await freshSession(s), options.gist));
  const session = await check(verified);
  if (!session || !['member', 'R4', 'R5'].includes(session.role)) return false;
  return Boolean(session.alliance) && sameScope(session.alliance, tag);
}
