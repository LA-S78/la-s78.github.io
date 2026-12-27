// api/_usage_steward.js
// The Steward usage card's requests (js/usage-card.js), through /api/dashboard: Stewards only.
//   GET  ?usage=1                                    the figures (api/_usage.js usageReport)
//   GET  ?usage=calibrate&commands=&upstashDay=&upstashPlan=free|payg&upstashTarget=
//        the real figure from Upstash's page to line up with, its plan, and the target (any of them)
//        (a GET like the page's other Steward saves: its `ask` helper)
// Helpers, not an endpoint.

import { say } from './_messages.js';
import { calibrate, usageReport } from './_usage.js';

export const isUsageRequest = (req) => req.method === 'GET' && Boolean(req.query?.usage);

export async function usageSteward(req, res, { steward }) {
  if (!steward) return res.status(403).json({ error: say('api_dashboard.stewards_only') });
  try {
    if (req.query.usage === 'calibrate') return res.status(200).json(await calibrate(req.query));
    return res.status(200).json(await usageReport());
  } catch (err) {
    if (err.message === 'bad number')
      return res.status(400).json({ error: say('api_dashboard.usage_bad_number') });
    console.error('Usage card:', err);
    return res.status(503).json({ error: err.message });
  }
}
