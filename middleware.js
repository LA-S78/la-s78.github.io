// middleware.js
// The press stamp (owner, 2026-12-29: "Keeping it as a pure race does matter, so I think the
// timestamp route makes more sense"). Vercel runs this near the player, before the request
// makes its way to the server in the US, so a race can be judged by when a press was made and
// not by how far it had to travel. Only /api/press comes through here: vercel.json then hands
// it to /api/dashboard, so nothing else on the site waits for this.
//
// The time goes on in a header, signed (api/_press_stamp.js), in place of any the page sent.

import { next } from '@vercel/functions/middleware';
import { STAMP_HEADER, arrivedAt, makeStamp } from './api/_press_stamp.js';

export const config = { matcher: '/api/press', runtime: 'nodejs' };

export default function middleware(request) {
  const headers = new Headers(request.headers);
  headers.delete(STAMP_HEADER);
  const stamp = makeStamp(arrivedAt(request.headers.get('x-vercel-id')));
  if (stamp) headers.set(STAMP_HEADER, stamp);
  return next({ request: { headers } });
}
