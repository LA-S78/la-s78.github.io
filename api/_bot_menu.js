// api/_bot_menu.js
// /menu: opens the LA-S78 Activity (the portal menu, portal/activity.html) right in Discord.
// Discord launches it for the person who typed the command, in that channel; they sign in
// there with Discord (js/activity.js). Needs Activities switched on for the app in the
// Discord Developer Portal (docs/HOWTO.md, "Set up the Discord Activity").

import { InteractionResponseType } from 'discord-interactions';

/** --- /menu COMMAND --- */
export async function handleMenuCommand(ctx) {
  return ctx.res.status(200).json({ type: InteractionResponseType.LAUNCH_ACTIVITY });
}
