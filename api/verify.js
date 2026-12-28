// api/verify.js (Vercel Serverless Function)
// Sign-in with Discord: the 30-day login pass. Also hosts the Android widgets app's own key
// (api/_phone_widgets.js). Map of every endpoint: docs/API-MAP.md.
import { createSessionToken } from './_tokens.js';
import { memberSettings, resolveMember } from './_member.js';
import { phoneWidgets } from './_phone_widgets.js';
import { withUsage } from './_usage.js';

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  // The Android widgets app: its own read-only key (api/_phone_widgets.js)
  if (req.body?.phone) {
    res.setHeader('Cache-Control', 'no-store');
    const pass = /^Bearer (.+)$/.exec(req.headers?.authorization || '')?.[1] || '';
    try {
      const { status, body } = await phoneWidgets(req.body, pass);
      return res.status(status).json(body);
    } catch (error) {
      console.error('Phone widgets:', error.message);
      return res.status(503).json({ error: 'unavailable' });
    }
  }

  // The site's login sends the page it came back to (redirectUri); the Discord Activity
  // (js/activity.js) has no page to come back to: its code is swapped without one, and the
  // Discord token goes back to it, as the Activity hands it to Discord in turn.
  const { code, redirectUri, activity } = req.body || {};
  if (!code || (!redirectUri && !activity))
    return res.status(400).json({ error: 'Missing OAuth parameters' });

  const settings = memberSettings();
  const {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    botToken: DISCORD_BOT_TOKEN,
  } = settings;

  try {
    // 1. Swap Code for Token
    const tokenParams = new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: 'authorization_code',
      code: code,
      ...(activity ? {} : { redirect_uri: redirectUri }),
    });

    const tokenReq = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });

    if (!tokenReq.ok) throw new Error('Failed to fetch Discord access token');
    const tokenData = await tokenReq.json();

    // 2. Get User Profile
    const userReq = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userReq.ok) throw new Error('Failed to fetch user profile');
    const userData = await userReq.json();
    const { id: discordUserId, username } = userData;

    // 3–4. Who they are: alliance, rank, the game's roles (api/_member.js)
    const who = await resolveMember(discordUserId, {
      username,
      avatar: userData.avatar,
      settings,
    });
    const secret = process.env.DISCORD_BOT_TOKEN || DISCORD_BOT_TOKEN;
    const session = who.pass && secret ? createSessionToken(who.pass, secret) : null;
    return res.status(200).json({
      ...(activity ? { access_token: tokenData.access_token } : {}),
      ...who.body,
      // (someone in no alliance and no tester gets no `session` at all, as before)
      ...(who.outsider && !session ? {} : { session }),
    });
  } catch (error) {
    console.error('Handshake Error:', error.message);
    return res.status(500).json({ error: 'Failsafe connection issue.' });
  }
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
