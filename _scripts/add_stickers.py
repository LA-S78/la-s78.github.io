#!/usr/bin/env python3
"""Adds the stickers Stewards approved on Steward Tools' "New stickers" card to the game.

Owner, 2026-12-18: the sticker-creator tool; approved stickers wait for the next site update.
This reads the approved queue, a file a Steward saves with "Download approved" on the card
(api/_lantern_new.js, `?new_sticker=approved`, Stewards only: names and pictures, never a
player ID; the ID, if a Steward gave one, is already in the store's private `uids`), and for
each sticker:

  - writes its picture, images/lantern/stickers/<id>.webp (made by the card, fitted to 480 px)
  - writes its raw picture, images/lantern/stickers/raw/<id>.webp (as sent, re-saved as webp)
  - adds its line to STICKERS in api/_lantern_stickers.js, before the list's end, marked
    `tool: true` (made by the card, so Stewards can find and review them on Sticker art)

After the update is live, the card shows each one as "In the game", and a Steward clears it.

    python3 _scripts/add_stickers.py approved-stickers-2026-12-18.json
    python3 _scripts/add_stickers.py approved-stickers-2026-12-18.json --dry-run
                                                    # say what would be added, change nothing
"""

import base64
import datetime
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STICKERS_JS = os.path.join(ROOT, 'api', '_lantern_stickers.js')
PICS = os.path.join(ROOT, 'images', 'lantern', 'stickers')
RANKS = {'R1', 'R2', 'R3', 'R4', 'R5'}
RARITIES = {'common', 'uncommon', 'rare', 'epic', 'relic'}


def js_string(value):
    """A JS string literal in the file's style: single quotes, double if the text has one."""
    text = str(value)
    if "'" in text and '"' not in text:
        return '"' + text.replace('\\', '\\\\') + '"'
    return "'" + text.replace('\\', '\\\\').replace("'", "\\'") + "'"


def sticker_line(s):
    """The sticker's line in STICKERS."""
    parts = [f"id: {js_string(s['id'])}", f"name: {js_string(s['name'])}"]
    if s.get('kind') == 'extra':
        parts.append('extra: true')
    else:
        parts.append(f"player: {js_string(s['player'])}")
        if s.get('kind') == 'guest':
            parts.append(f"alliance: {js_string(s['alliance'])}")
            if s.get('server'):
                parts.append(f"server: {int(s['server'])}")
        parts.append(f"rank: {js_string(s['rank'])}")
    parts.append(f"rarity: {js_string(s['rarity'])}")
    parts.append('image: true')
    # Made by the card, not by hand (owner, 2026-12-19): shown on Sticker art, to review
    parts.append('tool: true')
    return '  { ' + ', '.join(parts) + ' },'


def check(s, existing):
    """Why a sticker can't be added, or None."""
    if not re.fullmatch(r'[a-z0-9]{2,24}', str(s.get('id', ''))):
        return 'bad id'
    if s['id'] in existing:
        return 'already in the game'
    if not s.get('name') or s.get('rarity') not in RARITIES:
        return 'name or rarity missing'
    if s.get('kind') != 'extra' and (not s.get('player') or s.get('rank') not in RANKS):
        return 'player or rank missing'
    if s.get('kind') == 'guest' and not s.get('alliance'):
        return 'guest without an alliance'
    for field in ('sticker', 'raw'):
        data = base64.b64decode(s.get(field) or '')
        if not (data[:4] == b'RIFF' and data[8:12] == b'WEBP'):
            return f'{field} picture is not webp'
    return None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    if not args:
        sys.exit('Give the file from "Download approved" (Steward Tools, New stickers).')
    with open(args[0], encoding='utf-8') as f:
        queue = json.load(f)
    stickers = queue.get('stickers', [])
    with open(STICKERS_JS, encoding='utf-8') as f:
        source = f.read()
    existing = set(re.findall(r"\{ id: '([a-z0-9]+)'", source))
    lines = []
    for s in stickers:
        why = check(s, existing)
        if why:
            print(f"skipped {s.get('id')}: {why}")
            continue
        existing.add(s['id'])
        lines.append(sticker_line(s))
        print(f"{'would add' if dry else 'added'} {s['id']}: {s['name']}")
        if not dry:
            with open(os.path.join(PICS, f"{s['id']}.webp"), 'wb') as f:
                f.write(base64.b64decode(s['sticker']))
            with open(os.path.join(PICS, 'raw', f"{s['id']}.webp"), 'wb') as f:
                f.write(base64.b64decode(s['raw']))
    if not lines:
        print('nothing to add')
        return
    if dry:
        print('\n'.join(lines))
        return
    end = source.rindex('\n];')
    today = datetime.date.today().isoformat()
    block = f"\n  // Added {today} from Steward Tools' New stickers\n" + '\n'.join(lines)
    with open(STICKERS_JS, 'w', encoding='utf-8') as f:
        f.write(source[:end] + block + source[end:])


if __name__ == '__main__':
    main()
