// Inside the LA Hub app on Android (android/): tells the app the theme the page is showing, so
// the Home screen widgets match it. The app gives each page a port to answer through
// (js/main.js loads this when it comes); nothing else is sent, and the app keeps only a theme.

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
let sent = '';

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

function send() {
  // Not a look being tried out (the palette editor, a Steward's season preview)
  if (!port || window.themePreview || window.siteSeasons?.previewTheme) return;
  const message = JSON.stringify({ theme: theme() });
  if (message === sent) return;
  sent = message;
  port.postMessage(message);
}

export function connect(to) {
  if (!port) {
    new MutationObserver(send).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    // A palette changed under the same name: seen as the person leaves for the Home screen
    document.addEventListener('visibilitychange', send);
  }
  port = to;
  sent = '';
  send();
}
