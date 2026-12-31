// Inside the LA Hub app on Android (android/): tells the app the theme the page is showing, so
// the Home screen widgets match it. Nothing else is sent, and the app keeps only a theme.
//
// Two ways, as a browser may give the app a port only to the first page it opens, not to one loaded
// after it, and the Appearance page is a full page load of its own (owner, 2026-12-31: the widgets
// changed once, then stuck):
// - the port, where there is one;
// - else a las78widgets://theme link, which the app takes without showing anything
//   (ThemeActivity.java). A browser opens one only for a tap, so it goes with the tap that changed
//   the theme.

// In the order the app reads them (android/src/app/las78/widgets/Theme.java)
const COLOURS = [
  'surface-raised',
  'surface-dark',
  'surface-card',
  'border-color',
  'text-main',
  'text-muted',
  'accent-text',
  'heading-color',
];

let port;
let watching = false;
const SENT = 'android-theme'; // sessionStorage: what the app last got, from any page

/** A CSS colour of any kind (a palette's may be mixed from others) as #rrggbb. */
function hex(ink, colour) {
  ink.clearRect(0, 0, 1, 1);
  ink.fillStyle = colour;
  ink.fillRect(0, 0, 1, 1);
  const [r, g, b] = ink.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function theme() {
  const probe = document.createElement('span');
  probe.style.transition = 'none';
  document.documentElement.append(probe);
  const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colours = COLOURS.map((name) => {
    probe.style.color = `var(--${name})`;
    return hex(ink, getComputedStyle(probe).color);
  });
  probe.remove();
  const id = document.documentElement.getAttribute('data-theme') || 'default';
  return { id, everyday: window.themeChoice().plain, colours };
}

function read(key) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The theme as the app reads it, or '' when it has it, or for a look only being tried out. */
function news() {
  // (the palette editor, a Steward's season preview)
  if (window.themePreview || window.siteSeasons?.previewTheme) return '';
  const message = JSON.stringify({ theme: theme() });
  return message === read(SENT) ? '' : message;
}

function sent(message) {
  try {
    sessionStorage.setItem(SENT, message);
  } catch {
    // not kept: sent again next time
  }
}

function send() {
  const message = port && news();
  if (!message) return;
  sent(message);
  port.postMessage(message);
}

function tapped(e) {
  if (port || !read('android-links')) return;
  // A link is on its way to another page, which this would stop: the next tap there, then
  if (e.target.closest?.('a[href]')) return;
  // After the tap's own work, which is what changes the theme
  setTimeout(() => {
    const message = port ? '' : news();
    if (!message || !navigator.userActivation?.isActive) return;
    sent(message);
    location.href = `las78widgets://theme?is=${encodeURIComponent(message)}`;
  });
}

/** Started by js/main.js on every page in the app. */
export function watch() {
  if (watching) return;
  watching = true;
  new MutationObserver(send).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  // A palette changed under the same name: seen as the person leaves for the Home screen
  document.addEventListener('visibilitychange', send);
  document.addEventListener('click', tapped);
}

/** The app's port to this page. */
export function connect(to) {
  port = to;
  sent(''); // the app has just opened the site: told whatever it had
  watch();
  send();
}
