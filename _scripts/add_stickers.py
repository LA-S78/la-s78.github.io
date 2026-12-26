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

Edits and undos (owner, 2026-12-19: "an edit button with an undo for existing stickers"),
from the same file (`mode`), for stickers already in the game:

  - edit: the picture now is kept as images/lantern/stickers/old/<id>-<at>.webp, the new one
    written in its place, and the sticker's line marked `edited: <at>` and `tool: true` (with
    `wasTool: true` if it was tool-made before the first edit). Its raw stays as it is.
  - undo: the picture before the last edit (old/<id>-<edited>.webp) comes back. With an older
    edit still kept, the line points to that one (`edited`), so it can be undone too; with
    none, `edited` goes and `tool` only stays if it was there before (`wasTool`). Skipped if
    the sticker was edited again since the undo was asked for.

Alt art (owner, 2026-12-23), from the same file (`mode` 'alt'), for a sticker in the game that
has none:

  - its picture is written to images/lantern/stickers/alt/<id>.webp, its raw to
    images/lantern/stickers/raw/alt/<id>.webp, and the sticker's line marked `alt: true`.
    Skipped if the sticker isn't in the game or has alt art already.

A new picture for a sticker's alt art (`mode` 'altedit'): the alt now is kept as
images/lantern/stickers/old/<id>-alt-<at>.webp, the new one written in its place (and its raw,
if a new raw came with it), and the line marked `altEdited: <at>`. No undo: the kept picture
is put back by hand.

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
    elif s.get('kind') == 'hero':
        parts.append('hero: true')
    elif s.get('kind') in ('era1', 'era2'):
        parts.append(f"era: {int(s['kind'][3])}")
    elif s.get('kind') == 'fire':
        parts.append('fire: true')
    else:
        # A player sent with only their ID (owner, 2026-12-20) has no name here: the rarity job
        # follows them by the ID kept in the store
        if s.get('player'):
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
    if s.get('kind') not in ('extra', 'hero', 'era1', 'era2', 'fire') and s.get('rank') not in RANKS:
        return 'rank missing'
    if s.get('kind') == 'guest' and not s.get('alliance'):
        return 'guest without an alliance'
    for field in ('sticker', 'raw'):
        data = base64.b64decode(s.get(field) or '')
        if not (data[:4] == b'RIFF' and data[8:12] == b'WEBP'):
            return f'{field} picture is not webp'
    return None


OLD = os.path.join(PICS, 'old')


def line_span(source, sid):
    """The start and end of a sticker's line in STICKERS, or None."""
    m = re.search(r"^  \{ id: '" + re.escape(sid) + r"',.*\},?$", source, re.M)
    return (m.start(), m.end()) if m else None


def set_props(line, drop=(), add=()):
    """A sticker's line without the props in `drop` and with `add` ((name, js value)) last."""
    for name in drop:
        line = re.sub(r', ' + name + r': [^,}\s]+', '', line)
    body = line.rstrip(',').rstrip()
    assert body.endswith(' }'), line
    body = body[:-2] + ''.join(f', {name}: {value}' for name, value in add) + ' }'
    return body + (',' if line.rstrip().endswith(',') else '')


def old_stamps(sid):
    """The kept pictures' stamps for a sticker (old/<id>-<stamp>.webp), oldest first."""
    if not os.path.isdir(OLD):
        return []
    found = [re.fullmatch(re.escape(sid) + r'-(\d+)\.webp', f) for f in os.listdir(OLD)]
    return sorted(int(m.group(1)) for m in found if m)


def prop(line, name):
    m = re.search(r'\b' + name + r': ([^,}\s]+)', line)
    return m.group(1) if m else None


def apply_change(source, s, dry):
    """An edit or undo applied to STICKERS' source (and the pictures): (source, message)."""
    sid = str(s.get('id', ''))
    span = line_span(source, sid)
    if not span:
        return source, f'skipped {s.get("key")}: {sid} is not in the game'
    line = source[span[0]:span[1]]
    edited = prop(line, 'edited')
    pic = os.path.join(PICS, f'{sid}.webp')
    if s['mode'] == 'edit':
        at = int(s.get('at') or 0)
        data = base64.b64decode(s.get('sticker') or '')
        if not at or not (data[:4] == b'RIFF' and data[8:12] == b'WEBP'):
            return source, f'skipped {s.get("key")}: no webp picture'
        # (run twice on the same file, the second run moved the NEW picture over the kept
        # original in old/, losing it; as apply_alt_edit below)
        if edited == str(at):
            return source, f'skipped {s.get("key")}: {sid} has this picture already'
        was_tool = prop(line, 'tool') == 'true' and not edited or prop(line, 'wasTool') == 'true'
        new = set_props(
            line,
            drop=('edited', 'tool', 'wasTool'),
            add=[('edited', str(at)), ('tool', 'true')] + ([('wasTool', 'true')] if was_tool else []),
        )
        if not dry:
            os.makedirs(OLD, exist_ok=True)
            os.replace(pic, os.path.join(OLD, f'{sid}-{at}.webp'))
            with open(pic, 'wb') as f:
                f.write(data)
        # (its animated Shiny is three more pictures, made by hand from the old one)
        shiny = (
            ' -- WARNING: its animated Shiny still shows the old picture (rebuild '
            f'shiny/{sid}-base, -fx and -shiny, or drop shinyFx)'
            if prop(line, 'shinyFx') == 'true' else ''
        )
        return source[:span[0]] + new + source[span[1]:], f"{'would edit' if dry else 'edited'} {sid}{shiny}"
    # An undo: only of the edit it was asked for
    if not edited or int(edited) != int(s.get('of') or 0):
        return source, f'skipped {s.get("key")}: {sid} was edited again since (or not at all)'
    kept = os.path.join(OLD, f'{sid}-{edited}.webp')
    if not os.path.exists(kept):
        return source, f'skipped {s.get("key")}: the picture before the edit is missing ({kept})'
    older = [x for x in old_stamps(sid) if x < int(edited)]
    was_tool = prop(line, 'wasTool') == 'true'
    if older:
        new = set_props(line, drop=('edited',), add=[('edited', str(older[-1]))])
        new = set_props(new, drop=('tool', 'wasTool'), add=[('tool', 'true')] + ([('wasTool', 'true')] if was_tool else []))
    else:
        new = set_props(line, drop=('edited', 'tool', 'wasTool'), add=[('tool', 'true')] if was_tool else [])
    if not dry:
        os.replace(kept, pic)
    shiny = (
        ' -- WARNING: check its animated Shiny matches the picture that came back'
        if prop(line, 'shinyFx') == 'true' else ''
    )
    return source[:span[0]] + new + source[span[1]:], f"{'would undo' if dry else 'undid'} the last edit of {sid}{shiny}"


def is_webp(data):
    return data[:4] == b'RIFF' and data[8:12] == b'WEBP'


def apply_alt(source, s, dry):
    """Alt art added to a sticker in STICKERS' source (and its pictures): (source, message)."""
    sid = str(s.get('id', ''))
    span = line_span(source, sid)
    if not span:
        return source, f'skipped {s.get("key")}: {sid} is not in the game'
    line = source[span[0]:span[1]]
    if prop(line, 'alt') == 'true':
        return source, f'skipped {s.get("key")}: {sid} has alt art already'
    sticker = base64.b64decode(s.get('sticker') or '')
    raw = base64.b64decode(s.get('raw') or '')
    if not is_webp(sticker) or not is_webp(raw):
        return source, f'skipped {s.get("key")}: no webp pictures'
    new = set_props(line, add=[('alt', 'true')])
    if not dry:
        for folder, data in ((os.path.join(PICS, 'alt'), sticker), (os.path.join(PICS, 'raw', 'alt'), raw)):
            os.makedirs(folder, exist_ok=True)
            with open(os.path.join(folder, f'{sid}.webp'), 'wb') as f:
                f.write(data)
    return source[:span[0]] + new + source[span[1]:], f"{'would add' if dry else 'added'} alt art for {sid}"


def apply_alt_edit(source, s, dry):
    """A sticker's alt art replaced in STICKERS' source (and its pictures): (source, message)."""
    sid = str(s.get('id', ''))
    span = line_span(source, sid)
    if not span:
        return source, f'skipped {s.get("key")}: {sid} is not in the game'
    line = source[span[0]:span[1]]
    pic = os.path.join(PICS, 'alt', f'{sid}.webp')
    if prop(line, 'alt') != 'true' or not os.path.exists(pic):
        return source, f'skipped {s.get("key")}: {sid} has no alt art'
    at = int(s.get('at') or 0)
    sticker = base64.b64decode(s.get('sticker') or '')
    raw = base64.b64decode(s.get('raw') or '')
    if not at or not is_webp(sticker) or (raw and not is_webp(raw)):
        return source, f'skipped {s.get("key")}: no webp picture'
    if prop(line, 'altEdited') == str(at):
        return source, f'skipped {s.get("key")}: {sid} has this alt picture already'
    new = set_props(line, drop=('altEdited',), add=[('altEdited', str(at))])
    if not dry:
        os.makedirs(OLD, exist_ok=True)
        os.replace(pic, os.path.join(OLD, f'{sid}-alt-{at}.webp'))
        with open(pic, 'wb') as f:
            f.write(sticker)
        if raw:
            os.makedirs(os.path.join(PICS, 'raw', 'alt'), exist_ok=True)
            with open(os.path.join(PICS, 'raw', 'alt', f'{sid}.webp'), 'wb') as f:
                f.write(raw)
    return source[:span[0]] + new + source[span[1]:], f"{'would replace' if dry else 'replaced'} the alt art of {sid}"


def apply_shiny(source, s, dry):
    """A sticker's Shiny base added or replaced in STICKERS' source (and its pictures): (source, message)."""
    sid = str(s.get('id', ''))
    span = line_span(source, sid)
    if not span:
        return source, f'skipped {s.get("key")}: {sid} is not in the game'
    line = source[span[0]:span[1]]
    if prop(line, 'shinyFx') == 'true':
        return source, f'skipped {s.get("key")}: the Shiny of {sid} is animated already'
    at = int(s.get('at') or 0)
    sticker = base64.b64decode(s.get('sticker') or '')
    raw = base64.b64decode(s.get('raw') or '')
    if not at or not is_webp(sticker) or not is_webp(raw):
        return source, f'skipped {s.get("key")}: no webp pictures'
    before = prop(line, 'shinyBase')
    if before == str(at):
        return source, f'skipped {s.get("key")}: {sid} has this Shiny base already'
    new = set_props(line, drop=('shinyBase',), add=[('shinyBase', str(at))])
    pic = os.path.join(PICS, 'shiny', f'{sid}-base.webp')
    if not dry:
        if before and os.path.exists(pic):
            os.makedirs(OLD, exist_ok=True)
            os.replace(pic, os.path.join(OLD, f'{sid}-shiny-{at}.webp'))
        for file, data in ((pic, sticker), (os.path.join(PICS, 'raw', 'shiny', f'{sid}.webp'), raw)):
            os.makedirs(os.path.dirname(file), exist_ok=True)
            with open(file, 'wb') as f:
                f.write(data)
    verb = 'replace' if before else 'add'
    return source[:span[0]] + new + source[span[1]:], f"{'would ' + verb if dry else verb + ('d' if verb.endswith('e') else 'ed')} the Shiny base of {sid}"


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    if not args:
        sys.exit('Give the file from "Download approved" (Steward Tools, New stickers).')
    with open(args[0], encoding='utf-8') as f:
        queue = json.load(f)
    requests = queue.get('stickers', [])
    stickers = [s for s in requests if s.get('mode', 'new') == 'new']
    with open(STICKERS_JS, encoding='utf-8') as f:
        source = f.read()
    # Edits, undos and alt art first, in the order they were asked for
    changed = False
    for s in sorted((s for s in requests if s.get('mode') in ('edit', 'undo', 'alt', 'altedit', 'shiny')), key=lambda s: s.get('at') or 0):
        apply = {'alt': apply_alt, 'altedit': apply_alt_edit, 'shiny': apply_shiny}.get(s['mode'], apply_change)
        after, message = apply(source, s, dry)
        print(message)
        if after != source:
            changed = True
            if dry:
                print(line_span(after, s['id']) and after[slice(*line_span(after, s['id']))])
        source = after
    if changed and not dry:
        with open(STICKERS_JS, 'w', encoding='utf-8') as f:
            f.write(source)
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
        print('no new stickers')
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
