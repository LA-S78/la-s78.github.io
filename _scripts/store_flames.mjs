// _scripts/store_flames.mjs
// Keep the Lantern Lit: the coloured flames' pictures (images/lantern/flames/) in the picture
// store outside the site (owner, 2026-12-27; docs/HOWTO.md, "Set up the picture store").
//
// Browsers keep a stored picture for a year, so a repainted one can't take an old one's place.
// The folder in the store is therefore named after the pictures themselves:
// lantern/flames/<fingerprint>/<look>/[<theme>/]<picture>.webp, with the fingerprint in
// _config.yml (picture_flames). Repaint any picture and the fingerprint changes.
//
//     node _scripts/store_flames.mjs            checks _config.yml has this fingerprint (the
//                                               build runs it: a repaint that was never
//                                               uploaded stops the build)
//     node _scripts/store_flames.mjs --upload   uploads what the store lacks and checks every
//                                               picture there; needs R2_ACCESS_KEY_ID,
//                                               R2_SECRET_ACCESS_KEY and R2_ACCOUNT_ID

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const DIR = path.join(ROOT, 'images/lantern/flames');
const BUCKET = 'lantern-pictures';
const AT_ONCE = 6;

const files = fs
  .readdirSync(DIR, { recursive: true })
  .map((f) => f.split(path.sep).join('/'))
  .filter((f) => f.endsWith('.webp'))
  .sort();
const sums = new Map(
  files.map((f) => {
    const data = fs.readFileSync(path.join(DIR, f));
    return [f, crypto.createHash('md5').update(data).digest('hex')];
  }),
);
const print = crypto
  .createHash('sha256')
  .update([...sums].map(([f, sum]) => `${f} ${sum}\n`).join(''))
  .digest('hex')
  .slice(0, 10);

/** One signed request to the store, by curl; the keys go in by stdin, never on the command line. */
function store(method, where, args = []) {
  const {
    R2_ACCESS_KEY_ID: id,
    R2_SECRET_ACCESS_KEY: secret,
    R2_ACCOUNT_ID: account,
  } = process.env;
  return new Promise((resolve, reject) => {
    const curl = spawn('curl', [
      ...['-sS', '-m', '120', '-K', '-', '--aws-sigv4', 'aws:amz:auto:s3', '-X', method],
      ...['-w', '\n%{http_code}', ...args],
    ]);
    let out = '';
    curl.stdout.on('data', (d) => (out += d));
    curl.on('error', reject);
    curl.on('close', () => {
      const cut = out.lastIndexOf('\n');
      resolve({ status: Number(out.slice(cut + 1)), body: out.slice(0, cut) });
    });
    curl.stdin.end(
      `user = "${id}:${secret}"\nurl = "https://${account}.r2.cloudflarestorage.com/${BUCKET}${where}"\n`,
    );
  });
}

/** What the store has in this folder: each picture's name and checksum. */
async function stored() {
  const have = new Map();
  let after = '';
  for (;;) {
    const { status, body } = await store(
      'GET',
      `?list-type=2&prefix=${encodeURIComponent(`lantern/flames/${print}/`)}${after}`,
    );
    if (status !== 200) throw new Error(`the store answered ${status} to a list`);
    for (const [, item] of body.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
      const key = item.match(/<Key>(.*?)<\/Key>/)[1];
      have.set(key.replace(`lantern/flames/${print}/`, ''), item.match(/[0-9a-f]{32}/)[0]);
    }
    const next = body.match(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/)?.[1];
    if (!next) return have;
    after = `&continuation-token=${encodeURIComponent(next)}`;
  }
}

async function upload(f) {
  for (let tries = 1; ; tries++) {
    const { status } = await store('PUT', `/lantern/flames/${print}/${f}`, [
      ...['-T', path.join(DIR, f), '-H', 'Content-Type: image/webp'],
      ...['-H', 'Cache-Control: public, max-age=31536000, immutable'],
    ]);
    if (status === 200) return;
    if (tries === 3) throw new Error(`the store answered ${status} to ${f}`);
    await new Promise((done) => setTimeout(done, 2000 * tries));
  }
}

if (process.argv.includes('--upload')) {
  const have = await stored();
  const todo = files.filter((f) => have.get(f) !== sums.get(f));
  console.log(`Folder lantern/flames/${print}: ${files.length} pictures, ${todo.length} to upload`);
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (todo.length) await upload(todo.pop());
    }),
  );
  const now = await stored();
  const wrong = files.filter((f) => now.get(f) !== sums.get(f));
  if (wrong.length) throw new Error(`not in the store as they are here: ${wrong.join(', ')}`);
  console.log(
    `All ${files.length} are in the store and match. In _config.yml: picture_flames: "${print}"`,
  );
} else {
  const config = fs.readFileSync(path.join(ROOT, '_config.yml'), 'utf8');
  const set = config.match(/^picture_flames: "([^"]*)"/m)?.[1];
  // ('' : the page uses the site's own copies, so there's nothing to match)
  if (set !== '' && set !== print) {
    console.error(
      `The flame pictures changed: their fingerprint is ${print}, but _config.yml says ${set}.\n` +
        'Run "node _scripts/store_flames.mjs --upload", then set picture_flames to it.',
    );
    process.exit(1);
  }
  console.log(
    `Flame pictures: ${files.length}, ${set ? `in the store as ${set}` : 'from the site'}`,
  );
}
