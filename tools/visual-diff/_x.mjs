import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const OUT = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = http.createServer((req, res) => { let f = path.join('/home/user/la-s78.github.io/_site', decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(0);
const b = await chromium.launch();
for (const theme of ['frost', 'holly']) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => { localStorage.setItem('season-seen-christmas-2026', '1'); if (t === 'holly') { localStorage.setItem('theme-mode', 'seasonal'); localStorage.setItem('theme-seasonal', 'holly'); } else localStorage.setItem('site-theme', t); }, theme);
  const p = await ctx.newPage(); await p.clock.setFixedTime(new Date('2026-12-03T12:00:00'));
  await p.route('**/api/**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
  const port = srv.address().port;
  await p.goto(`http://localhost:${port}/en/rules.html`); await p.waitForTimeout(800);
  const t = await p.$('.schedule-table'); if (t) { await t.scrollIntoViewIfNeeded(); await t.screenshot({ path: `${OUT}/${theme}-schedule.png` }); }
  await p.goto(`http://localhost:${port}/en/alliance.html`); await p.waitForTimeout(1200);
  const bar = await p.$('.toggle-btn'); if (bar) { const box = await (await bar.evaluateHandle((e) => e.parentElement.parentElement)).asElement(); await box.scrollIntoViewIfNeeded(); await box.screenshot({ path: `${OUT}/${theme}-toggles.png` }); }
  await ctx.close();
}
await b.close(); srv.close();
