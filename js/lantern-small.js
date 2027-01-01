// Keep the Lantern Lit in Discord's small views (owner, 2027-01-01): a computer's small window,
// a phone's pop-up and a call's grid. Loaded by js/lantern.js inside the Discord Activity only.
//
// - Discord says when the Activity is made small (ACTIVITY_LAYOUT_MODE_UPDATE). Then only the
//   fire, the oil and Stoke are shown, filling the view (_css/portal/78-lantern-small.css).
// - A computer's small window can be pressed only when the app asks for it (setConfig); Discord's
//   docs: not on phones. Where Discord hasn't said yes there is no Stoke button, as it would do
//   nothing. So there it is a view to look at, and opening the Activity plays as always.
// - html[data-small] is 'look' or 'press'.

import { connect } from '/js/activity-frame.js';

const FOCUSED = 0; // Discord's layout modes: 0 the full view, 1 the small window, 2 a grid
const PIP = 1;
// Until Discord has said which view it is: nothing but a small window is this small (a phone
// held upright with its keyboard open is taller, one on its side is wider)
const TINY = matchMedia('(max-width: 480px) and (max-height: 300px)');

const root = document.documentElement;
let mode = null; // what Discord said last; null before it has
let pressable = false;
let asking = false;
let path = []; // what the game's box stands in, and how far each was scrolled

const isSmall = () => (mode === null ? TINY.matches : mode > FOCUSED);

/** Shows the view there is room for. */
function draw() {
  const app = document.getElementById('ln-app');
  const small = Boolean(app) && isSmall();
  const was = root.hasAttribute('data-small');
  if (small && !was) {
    // An open card would be out of sight here and still keep Stoke from being pressed
    for (const card of document.querySelectorAll('dialog[open]')) card.close();
    // What the game's box stands in stays; everything beside it goes
    path = [];
    for (let el = app.parentElement; el; el = el.parentElement) path.push([el, el.scrollTop]);
    for (const [el] of path) if (el !== root) el.classList.add('ln-small-path');
  }
  if (small) root.dataset.small = pressable && mode !== 2 ? 'press' : 'look';
  else delete root.dataset.small;
  if (!small && was) {
    for (const [el] of path) el.classList.remove('ln-small-path');
    for (const [el, top] of path) el.scrollTop = top;
  }
}

/** Asks Discord to let the small window be pressed (computers only). */
async function askPressable(sdk) {
  if (pressable || asking || sdk.platform === 'mobile') return;
  asking = true;
  try {
    const said = await sdk.commands.setConfig({ use_interactive_pip: true });
    pressable = said?.use_interactive_pip === true;
  } catch (err) {
    console.warn('Small window:', err?.message || err); // a view to look at
  }
  asking = false;
  draw();
}

export async function start() {
  TINY.addEventListener('change', draw);
  draw();
  const sdk = await connect();
  if (!sdk) return;
  askPressable(sdk);
  await sdk.subscribe('ACTIVITY_LAYOUT_MODE_UPDATE', ({ layout_mode: now }) => {
    if (!(now >= FOCUSED)) return; // (-1: a mode this SDK doesn't know)
    mode = now;
    draw();
    // Refused at the start: asked again now that there is a small window
    if (now === PIP) askPressable(sdk);
  });
}
