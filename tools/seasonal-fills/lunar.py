"""Lunar New Year fills (owner, 2026-12-03), built into _css/seasonal-fills/10-fills.css by build.py.

These are "live" fills. Each moving part has its own animated numbers (registered with @property
so they interpolate): a lantern's rise and sway, a coin's fall and turn frame, a dragon scale's
swing. Each number has its own short keyframes and its own loop, so nothing has to fit one shared
loop, and an object that wraps (falls off the bottom, starts again at the top) jumps without being
slid across. One "bind" keyframes with a single stop turns the numbers into the layer's mask
positions and sizes (and, with a colour map, its background positions and sizes). Keyframe values
with var() are worked out on the fill's layer itself, so they follow the numbers as they animate;
a variable set on the host element would not (its var() is resolved there, once).

The same keyframes serve the switch and wide elements: sizes and offsets are multiplied by --fk,
1 by default and smaller on the switch's layer.

Without a colour map the fill runs its numbers and `bind`; with one, `bind-map` instead, which
also moves each part's tone layer with it.
"""
import math
import random
from urllib.parse import quote

K = 'var(--fk, 1)'


def n(v):
    s = f'{v:.2f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def svgv(w, h, body, extra=''):
    # with a viewBox, so the image scales with its mask size
    return "url(\"data:image/svg+xml," + quote(f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}'{extra}>{body}</svg>", safe="/:=',. ") + "\")"


# ---- Linear expressions in the animated numbers ------------------------------------------------
class Lin:
    """c + sum(coef * var): a fraction of the box (pct) or a length in px (scaled by --fk)"""

    def __init__(self, c=0, v=None):
        self.c, self.v = c, dict(v or {})

    def __add__(self, o):
        o = o if isinstance(o, Lin) else Lin(o)
        v = dict(self.v)
        for k, c in o.v.items():
            v[k] = v.get(k, 0) + c
        return Lin(self.c + o.c, v)

    __radd__ = __add__

    def __mul__(self, f):
        return Lin(self.c * f, {k: c * f for k, c in self.v.items()})

    __rmul__ = __mul__

    def __neg__(self):
        return self * -1

    def __sub__(self, o):
        return self + (-o if isinstance(o, Lin) else -o)

    def __rsub__(self, o):
        return -self + o

    def at(self, vals):
        return self.c + sum(c * vals.get(k, 0) for k, c in self.v.items())

    def terms(self, unit):
        out = [f'var(--{k})*{n(c)}{unit}' for k, c in self.v.items() if abs(c) > 1e-9]
        if abs(self.c) > 1e-9 or not out:
            out.insert(0, f'{n(self.c)}{unit}')
        return ' + '.join(out).replace('+ -', '- ')


def V(name):
    return Lin(0, {name: 1})


def length(pct, px, static=None):
    # pct: fraction of the box; px: px (times --fk). static: numbers for the vars -> a still value
    pct, px = (pct if isinstance(pct, Lin) else Lin(pct)), (px if isinstance(px, Lin) else Lin(px))
    if static is not None:
        return f'calc({n(pct.at(static) * 100)}% + {n(px.at(static))}px * {K})'
    p = (pct * 100).terms('%')
    q = px.terms('px')
    if not px.v and abs(px.c) < 1e-9:
        return p if pct.v else f'{n(pct.c * 100)}%'
    return f'calc({p} + ({q}) * {K})'


def size(w, h, static=None):
    def one(x):
        x = x if isinstance(x, Lin) else Lin(x)
        if static is not None:
            return f'calc({n(max(0, x.at(static)))}px * {K})'
        if not x.v:
            return f'calc({n(x.c)}px * {K})'
        return f'max(0px, calc(({x.terms("px")}) * {K}))'
    return f'{one(w)} {one(h)}'


def place(u, o, w):
    """The position (one axis) that puts an image w px wide with its centre at u of the box plus
    o px: a percentage position counts from (box - image), so the image's own size comes in.
    When u and w both vary, w's constant part is used (the layer and its tone use the same rule,
    so they still line up)."""
    u = u if isinstance(u, Lin) else Lin(u)
    w = w if isinstance(w, Lin) else Lin(w)
    if u.v and w.v:
        w = Lin(w.c)
    uw = (w * u.c) if not u.v else (u * w.c)
    return u, o + uw - w * .5


class Layer:
    def __init__(self, img, w, h, u, ox, v, oy, tone=None, repeat='no-repeat'):
        self.img, self.w, self.h, self.repeat, self.tone = img, w, h, repeat, tone
        self.x, self.y = place(u, ox, w), place(v, oy, h)

    def pos(self, static=None):
        return f'{length(*self.x, static=static)} {length(*self.y, static=static)}'

    def size(self, static=None):
        return size(self.w, self.h, static)


class Fixed:
    """A layer that doesn't move (a cord, a branch): its own size and position strings"""

    def __init__(self, img, sz, ps, repeat='no-repeat', tone=None):
        self.img, self.sz, self.ps, self.repeat, self.tone = img, sz, ps, repeat, tone

    def pos(self, static=None):
        return self.ps

    def size(self, static=None):
        return self.sz


# ---- Keyframes for the numbers -------------------------------------------------------------
SINE = 'cubic-bezier(.37, 0, .63, 1)'  # ease-in-out-sine: alternating -1..1 traces a sine


class Fill:
    def __init__(self, name):
        self.name, self.props, self.kfs, self.anims = name, {}, [], []

    def num(self, var, syntax='<number>'):
        self.props[var] = syntax
        return V(var)

    def linear(self, var, secs, phase=0, a=0, b=1, syntax='<number>'):
        # a -> b over `secs`, then jumps back (a wrap, never slid); phase: fraction of the way in at 0
        self.num(var, syntax)
        self.kfs.append(f'@keyframes {var} {{ from {{ --{var}: {n(a)}; }} to {{ --{var}: {n(b)}; }} }}')
        self.anims.append(f'{var} {n(secs)}s linear {n(-phase * secs)}s infinite')
        return V(var)

    def wave(self, var, period, phase=0):
        # sin(2 pi (t / period + phase)), -1..1
        self.num(var)
        self.kfs.append(f'@keyframes {var} {{ from {{ --{var}: -1; }} to {{ --{var}: 1; }} }}')
        # alternating -1..1 with the sine easing is -cos(2 pi t / period); sin(x) = -cos(x + pi/2)
        shift = ((phase + .25) % 1) * period
        self.anims.append(f'{var} {n(period / 2)}s {SINE} {n(-shift)}s infinite alternate')
        return V(var)

    def stepped(self, var_vals, secs, stops, phase=0, name=None):
        # stops: [(t, {var: value})], held until the next (step-end). One keyframes for several vars.
        for var, syn in var_vals.items():
            self.props[var] = syn
        name = name or next(iter(var_vals))
        body = ' '.join(f'{n(t * 100)}% {{ ' + ' '.join(f'--{k}: {n(v)};' for k, v in vals.items()) + ' }' for t, vals in stops)
        self.kfs.append(f'@keyframes {name} {{ {body} }}')
        self.anims.append(f'{name} {n(secs)}s step-end {n(-phase * secs)}s infinite')

    def sampled(self, var_fns, secs, times, name):
        # stops sampled from functions of t (0..1), straight lines between
        for var in var_fns:
            self.props[var] = '<number>'
        body = ' '.join(f'{n(t * 100)}% {{ ' + ' '.join(f'--{k}: {n(f(t))};' for k, f in var_fns.items()) + ' }' for t in times)
        self.kfs.append(f'@keyframes {name} {{ {body} }}')
        self.anims.append(f'{name} {n(secs)}s linear infinite')


def lerp(a, b, x):
    return a + (b - a) * x


def frac(t, a, b):
    return min(1, max(0, (t - a) / (b - a)))


def ease(x):
    return 1 - (1 - x) ** 3


FLAT = lambda c: f'linear-gradient({c}, {c})'


# ---- Lanterns (redrawn): gold caps, a ribbed silk body, a tassel and a glow -----------------------
LANT = svgv(20, 30, "<line x1='10' y1='0' x2='10' y2='3.2' stroke='white' stroke-width='.8'/>"
            "<rect x='5' y='3' width='10' height='2.4' rx='.6' fill='white'/>"
            "<ellipse cx='10' cy='14.4' rx='8.6' ry='9' fill='white' fill-opacity='.78'/>"
            "<ellipse cx='10' cy='14.4' rx='4.6' ry='9' fill='none' stroke='white' stroke-width='.6'/>"
            "<line x1='10' y1='5.4' x2='10' y2='23.4' stroke='white' stroke-width='.6'/>"
            "<rect x='6' y='23' width='8' height='2.2' rx='.6' fill='white'/>"
            "<path d='M8.6 25 L8.2 30 M10 25 L10 30 M11.4 25 L11.8 30' stroke='white' stroke-width='.7'/>")
LANT_TONE = 'linear-gradient({hi} 0 18%, {base} 18% 76%, {hi} 76% 84%, {trim} 84%)'
GLOW = 'radial-gradient(closest-side, rgba(0,0,0,.5), transparent)'


def glow_tone(cy, rx=26, ry=27):
    # the glow's tone has a hole where the lantern's body is (the body keeps its own tones);
    # the glow layer is listed above its lantern's
    return f'radial-gradient(ellipse {rx}% {ry}% at 50% {cy}%, transparent 97%, {{hi}} 100%)'


def lanterns():
    f = Fill('lanterns')
    # u, rises a 12 s loop, phase, scale, sways a loop, sway phase
    FLOAT = [(.16, 1, 0, 1, 2, 0), (.5, 1, .3, 1.15, 1, .19), (.83, 2, .55, .8, 3, .38), (.66, 1, .05, .7, 2, .64)]
    layers = []
    for i, (u, rate, ph, sc, sw, sp) in enumerate(FLOAT):
        r = f.linear(f'ln-r{i}', 12 / rate, ph)
        s = f.wave(f'ln-s{i}', 12 / sw, sp)
        w, h = 20 * sc, 30 * sc
        v, oy = 1 - r, .7 * h - 1.4 * h * r
        g = 1.9 * w
        layers.append(Layer(GLOW, g, g, u, 3 * s, v, oy - .06 * h, glow_tone(53.2, 22.6, 23.7)))
        layers.append(Layer(LANT, w, h, u, 3 * s, v, oy, LANT_TONE))
    return f, layers, '{base}', {'ln-r0': .45, 'ln-r1': .6, 'ln-r2': .4, 'ln-r3': .55}, 'lanterns float up, swaying, each at its own pace'


def hanging_lanterns():
    f = Fill('hanging-lanterns')
    cord = svgv(66, 10, "<path d='M0 2 Q16.5 7 33 2 Q49.5 7 66 2' fill='none' stroke='white' stroke-width='.8'/>", " preserveAspectRatio='none'")
    HANG = [(11, 4.6, 1, 0), (33, 2, .8, .33), (55, 4.6, .9, .67)]  # x in the 66 px repeat, drop, scale, phase
    layers = []
    sways = [f.wave(f'hl-s{i}', 2.4, ph) for i, (*_, ph) in enumerate(HANG)]
    glows = [f.wave(f'hl-g{i}', 1.6, ph) for i, (*_, ph) in enumerate(HANG)]
    for d in (0, -66, 66, -132, 132):  # five repeats, centred on the element
        for (x, cy, sc, _), s, gl in zip(HANG, sways, glows):
            w, h = 15 * sc, 22.5 * sc
            ox = x - 33 + d + 1.6 * s
            oy = cy + h / 2
            g = w * 1.9 * (1 + .06 * gl)
            layers.append(Layer(GLOW, g, g, .5, ox, 0, oy + h * .1, glow_tone(40.5)))
            layers.append(Layer(LANT, w, h, .5, ox, 0, oy, LANT_TONE))
    layers.append(Fixed(cord, f'calc(66px * {K}) calc(10px * {K})', f'calc(50% - 33px * {K}) 0', 'repeat-x'))
    return f, layers, '{hi}', {}, 'lanterns hang from a cord, swaying out of step, their glow breathing'


# ---- Firecrackers: strings pop from the bottom, each pop in five frames -----------------------------
CR = [(12 + i * 8, -1 if i % 2 else 1) for i in range(6)]
POP_GAPS = [0, 3, 5, 9, 11, 14]
STAGES = 5
SEQ = POP_GAPS[-1] + STAGES
F = SEQ + 2  # the full string, the popping run, the spent string
FH = 120     # frame pitch in the strip: more than an element is tall, so one frame shows
FC_DT = .012  # a frame: 60 ms of the 5 s loop


def cracker(y, s):
    cx = 10 + s * 4.4
    return (f"<rect x='{n(cx - 2)}' y='{n(y - 3.8)}' width='4' height='7.6' rx='.8' transform='rotate({-s * 28} {n(cx)} {y})' fill='white'/>"
            f"<line x1='10' y1='{y - 2}' x2='{n(cx)}' y2='{y}' stroke='white' stroke-width='.5'/>")


def stage_art(i, st, seed):
    y, s = CR[i]
    cx, r, out = 10 + s * 4.4, random.Random(seed), ''
    rays = [(j * 2 * math.pi / 12 + r.uniform(-.25, .25), r.uniform(.75, 1.2)) for j in range(12)]
    ln = lambda a, f, r0, r1, sw, dy0=0, dy1=0: (f"<line x1='{n(cx + r0 * f * math.cos(a))}' y1='{n(y + r0 * f * math.sin(a) + dy0)}' x2='{n(cx + r1 * f * math.cos(a))}' "
                                                 f"y2='{n(y + r1 * f * math.sin(a) + dy1)}' stroke='white' stroke-width='{sw}' stroke-linecap='round'/>")
    if st == 0:  # flash
        out += f"<circle cx='{n(cx)}' cy='{y}' r='3.4' fill='white'/>" + ''.join(ln(a, 1, 2, 5 * f, 1.3) for a, f in rays[::2])
    elif st == 1:  # burst
        out += f"<circle cx='{n(cx)}' cy='{y}' r='2' fill='white'/>" + ''.join(ln(a, f, 3 / f, 9, .9) for a, f in rays)
    elif st == 2:  # scatter: the rays break into dashes further out
        out += ''.join(ln(a, f, 8, 11.5, .6, .5, .8) for a, f in rays)
        out += ''.join(f"<circle cx='{n(cx + 13 * f * math.cos(a + .1))}' cy='{n(y + 13 * f * math.sin(a + .1) + 1)}' r='.5' fill='white'/>" for a, f in rays[1::3])
    elif st == 3:  # embers and paper bits falling
        out += ''.join(f"<circle cx='{n(cx + 12 * f * math.cos(a))}' cy='{n(y + 12 * f * math.sin(a) + 3.5)}' r='.45' fill='white' fill-opacity='.8'/>" for a, f in rays[::2])
        out += ''.join(f"<rect x='{n(cx + r.uniform(-7, 7))}' y='{n(y + r.uniform(-2, 6))}' width='1.4' height='.8' transform='rotate({r.randint(0, 90)} {n(cx)} {y})' fill='white' fill-opacity='.7'/>" for _ in range(4))
        out += f"<circle cx='{n(cx)}' cy='{y - 1}' r='3.2' fill='white' fill-opacity='.2'/>"
    else:  # smoke rising, the last embers
        out += f"<circle cx='{n(cx - .5)}' cy='{y - 4}' r='4' fill='white' fill-opacity='.14'/><circle cx='{n(cx + 1.5)}' cy='{y - 6.5}' r='2.6' fill='white' fill-opacity='.1'/>"
        out += ''.join(f"<circle cx='{n(cx + 12 * f * math.cos(a))}' cy='{n(y + 12 * f * math.sin(a) + 7)}' r='.4' fill='white' fill-opacity='.5'/>" for a, f in rays[1::4])
    return out


def popping(k):  # [(cracker, stage)] in run frame k; the bottom cracker (5) pops first
    return [(5 - p, k - g) for p, g in enumerate(POP_GAPS) if 0 <= k - g < STAGES]


def crackers_left(k):
    return [i for i in range(6) if k < POP_GAPS[5 - i]]


def firecracker_strips():
    crack = sparks = ''
    for f in range(F):
        oy = f * FH + 60
        left, pops = (list(range(6)), []) if f == 0 else ([], []) if f == F - 1 else (crackers_left(f - 1), popping(f - 1))
        jolt = .8 * (1 if f % 2 else -1) if any(st == 0 for _, st in pops) else 0
        end = n(CR[max(left)][0] + 2) if left else 8
        crack += (f"<g transform='translate({n(jolt + 12)} {oy})'><line x1='10' y1='-60' x2='10' y2='{end}' stroke='white' stroke-width='1.1' stroke-dasharray='1.4 .6'/>"
                  + ''.join(cracker(*CR[i]) for i in left) + '</g>')
        sparks += f"<g transform='translate(12 {oy})'>" + ''.join(stage_art(i, st, i * 7 + 1) for i, st in pops) + '</g>'
    return svgv(44, FH * F, crack), svgv(44, FH * F, sparks)


def firecrackers():
    f = Fill('firecrackers')
    crack, sparks = firecracker_strips()
    GLOW_SIZE = {0: 22, 1: 34, 2: 30}
    layers = []
    for s, (u, phase) in enumerate(((.2, 0), (.78, .47))):
        fr, gx, gy, gs = (f'fc-f{s}', f'fc-x{s}', f'fc-y{s}', f'fc-s{s}')
        stops = []
        for j in range(F):
            t = 0 if j == 0 else .4 + (j - 1) * FC_DT
            lit = [(i, st) for i, st in (popping(j - 1) if 0 < j < F - 1 else []) if st <= 2]
            if lit:
                i, st = lit[-1]
                y, sd = CR[i]
                g = {fr: j, gx: sd * 4.4, gy: -(60 - y), gs: GLOW_SIZE[st]}
            else:
                g = {fr: j, gx: 0, gy: 0, gs: 0}
            stops.append((t, g))
        f.stepped({fr: '<integer>', gx: '<number>', gy: '<number>', gs: '<number>'}, 5, stops + [(1, stops[-1][1])], phase, name=fr)
        FR, GX, GY, GS = V(fr), V(gx), V(gy), V(gs)
        S = FH * F
        # frame f's bottom on the element's bottom: top = box - (f + 1) * FH
        strip_y = (Lin(1), (F - 1) * FH - FR * FH + Lin(0))
        glow = 'radial-gradient(closest-side, {trim} 20%, {hi} 55%, {hi} 99%, transparent)'
        sp = Layer(sparks, 44, S, u, 0, 0, 0)
        sp.y = strip_y
        cr = Layer(crack, 44, S, u, 0, 0, 0)
        cr.y = strip_y
        gl = Layer(None, GS, GS, u, GX, 0, 0, glow)
        gl.y = (Lin(1), GY + GS * .5)  # centred (60 - y) above the bottom
        layers += [sp, cr, gl]
    return f, layers, '{base}', {'fc-f0': 0, 'fc-f1': 0}, 'strings of firecrackers pop from the bottom, flash by flash'


# ---- Tumbling envelopes and coins: a flat object turning in 3D, drawn as frames --------------------
NT, PITCH = 24, 130  # frames a turn; their pitch in the strip (more than an element is tall)
LIGHT = (-.35, -.5, .79)


def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    return {'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis]


def mul(A, B):
    return [[sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def orient(theta, phi0, a):
    # turn by a about an in-plane axis tilted theta, with a wobble about the other axis
    return mul(rot('z', theta), mul(rot('y', a), mul(rot('x', .5 * math.sin(a)), rot('z', phi0 - theta))))


def tumble_strip(fw, theta, phi0, draw):
    out, info = '', []
    for j in range(NT):
        R = orient(theta, phi0, 2 * math.pi * j / NT)
        front = R[2][2] >= 0
        sg = 1 if front else -1
        lit = max(0, sg * (R[0][2] * LIGHT[0] + R[1][2] * LIGHT[1] + R[2][2] * LIGHT[2]))
        m = f"matrix({n(R[0][0])} {n(R[1][0])} {n(R[0][1])} {n(R[1][1])} {n(fw / 2)} {n(fw / 2 + j * PITCH)})"
        out += draw(m, front, .5 + .5 * lit, R)
        info.append((front, R))
    return svgv(fw, PITCH * NT, out), info


def env_draw(m, front, shade, R):
    g = f"<g transform='{m}'><rect x='-5' y='-7' width='10' height='14' rx='1' fill='white' fill-opacity='{n(.95 * shade)}'/>"
    if front:
        g += "<circle cx='0' cy='-1' r='1.9' fill='white'/>"
    else:
        g += f"<path d='M-4.6 -6.6 L0 -1.4 L4.6 -6.6' fill='none' stroke='white' stroke-opacity='{n(min(1, shade + .25))}' stroke-width='.55'/>"
    return g + '</g>'


def coin_draw(m, front, shade, R):
    disc = "M0 -5.6 A5.6 5.6 0 1 1 -.01 -5.6 Z M-1.3 -1.3 H1.3 V1.3 H-1.3 Z"
    dx, dy = -R[0][2] * .9, -R[1][2] * .9  # its thickness, seen edge-on
    g = ''.join(f"<g transform='translate({n(dx * k)} {n(dy * k)})'><g transform='{m}'><path d='{disc}' fill='white' fill-rule='evenodd' fill-opacity='.45'/></g></g>" for k in (1, .66, .33))
    g += f"<g transform='{m}'><path d='{disc}' fill='white' fill-rule='evenodd' fill-opacity='{n(.95 * shade)}'/><circle r='4.5' fill='none' stroke='white' stroke-width='.55'/>"
    if front:
        g += ''.join(f"<circle cx='{x}' cy='{y}' r='.55' fill='white'/>" for x, y in ((0, -3), (0, 3), (-3, 0), (3, 0)))
    return g + '</g>'


def tumble(name, prefix, fw, strips, items, loop, base_tone, seal=None):
    f = Fill(name)
    layers = []
    for i, (u, rate, ph, sc, sway, sp, si, turns) in enumerate(items):
        img, info = strips[si]
        fall = f.linear(f'{prefix}-f{i}', loop / rate, ph)
        sw = f.wave(f'{prefix}-s{i}', loop / rate, sp / (2 * math.pi))
        fr = f'{prefix}-t{i}'
        period = loop / turns
        tph = (ph * 3) % 1
        if seal:
            sx, sy, sr = seal
            stops = []
            for j in range(NT):
                front, R = info[j]
                vals = {fr: j}
                if front:
                    vals.update({f'{prefix}-a{i}': (R[0][0] * sx + R[0][1] * sy) * sc, f'{prefix}-b{i}': (R[1][0] * sx + R[1][1] * sy) * sc,
                                 f'{prefix}-c{i}': sr * sc * math.hypot(R[0][0], R[0][1]), f'{prefix}-d{i}': sr * sc * math.hypot(R[1][0], R[1][1])})
                else:
                    vals.update({f'{prefix}-a{i}': 0, f'{prefix}-b{i}': 0, f'{prefix}-c{i}': 0, f'{prefix}-d{i}': 0})
                stops.append((j / NT, vals))
            f.stepped({fr: '<integer>', **{f'{prefix}-{c}{i}': '<number>' for c in 'abcd'}}, period, stops + [(1, stops[0][1])], tph, name=fr)
        else:
            f.props[fr] = '<integer>'
            f.kfs.append(f'@keyframes {fr} {{ from {{ --{fr}: 0; }} to {{ --{fr}: {NT}; }} }}')
            f.anims.append(f'{fr} {n(period)}s steps({NT}, end) {n(-tph * period)}s infinite')
        W = H = fw * sc
        P = PITCH * sc
        S = NT * P
        ox = sway * sw
        oy = -.7 * H + 1.4 * H * fall
        lay = Layer(img, W, S, u, ox, 0, 0)
        # frame j centred at (u, ox), (fall, oy): the strip's top is j frames above it
        lay.y = (fall, oy - H / 2 - V(fr) * P + fall * S)
        layers.append(lay)
        if seal:
            # the seal's tone: a box the frame's size, with the seal's ellipse drawn in it from the numbers
            tone = (f'radial-gradient(calc(var(--{prefix}-c{i}) * {K} * 1px) calc(var(--{prefix}-d{i}) * {K} * 1px) at '
                    f'calc(50% + var(--{prefix}-a{i}) * {K} * 1px) calc(50% + var(--{prefix}-b{i}) * {K} * 1px), {{hi}} 92%, transparent)')
            sl = Layer(None, W, H, u, ox, 0, 0, tone)
            sl.y = (fall, oy - H / 2 + fall * H)
            sl.live_tone = True
            layers.append(sl)
    return f, layers, base_tone


def red_envelopes():
    strips = [tumble_strip(18, th, p0, env_draw) for th, p0 in ((.35, -.25), (-.55, .3))]
    # u, falls a loop, phase, scale, sway px, sway phase, strip, turns a loop
    items = [(.12, 1, 0, 1.5, 5, 0, 0, 5), (.36, 2, .6, 1.15, 4, 1, 1, 4), (.6, 1, .35, 1.35, 6, 2, 1, 6), (.86, 2, .15, 1.2, 4, 3, 0, 3), (.74, 1, .78, 1, 3, 4, 0, 7)]
    f, layers, tone = tumble('red-envelopes', 're', 18, strips, items, 10, '{base}', seal=(0, -1, 1.9))
    return f, layers, tone, {f're-f{i}': v for i, v in enumerate((.3, .6, .45, .7, .5))}, 'red envelopes tumble down, turning in 3D: the seal on the front, the flap on the back'


def gold_coins():
    strips = [tumble_strip(14, th, p0, coin_draw) for th, p0 in ((.2, .4), (-.7, -.2))]
    items = [(.1, 2, 0, 1.3, 2, 0, 0, 6), (.28, 1, .5, 1.05, 1.5, 1, 1, 4), (.47, 3, .2, 1.15, 2, 2, 0, 12), (.66, 2, .7, 1.4, 2, 3, 1, 6), (.82, 1, .1, 1, 1.5, 4, 1, 3), (.93, 3, .55, 1.1, 2, 5, 0, 12)]
    f, layers, tone = tumble('gold-coins', 'gc', 14, strips, items, 9, '{hi}')
    return f, layers, tone, {f'gc-f{i}': v for i, v in enumerate((.25, .6, .4, .7, .5, .35))}, 'coins with a square hole tumble down, turning in 3D, edge-on showing their thickness'


# ---- Plum blossom: a branch; blossoms open one by one, petals drift off, then they close ---------
def plum_blossom():
    f = Fill('plum-blossom')
    branch = svgv(100, 40, "<path d='M0 34 L22 28 L40 30 L58 20 L76 22 L100 10 M22 28 L28 16 M58 20 L64 8 M40 30 L47 37' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round'/>", " preserveAspectRatio='none'")
    blossom = svgv(20, 20, ''.join(f"<circle cx='{n(10 + 5 * math.cos(a))}' cy='{n(10 + 5 * math.sin(a))}' r='4.4' fill='white' fill-opacity='.85'/>"
                                   for a in [i * 2 * math.pi / 5 - math.pi / 2 for i in range(5)]) + "<circle cx='10' cy='10' r='2.4' fill='white'/>")
    petal = svgv(6, 8, "<ellipse cx='3' cy='4' rx='2.6' ry='3.6' fill='white' fill-opacity='.9'/>")
    BLOOMS = [(22, 28, .02, 1), (28, 16, .1, .8), (40, 30, .18, .9), (58, 20, .06, 1.05), (64, 8, .26, .75), (76, 22, .14, .95), (92, 14, .22, .85)]
    FALLS = [(1, .42), (3, .5), (5, .58), (0, .66), (6, .72)]
    layers = []
    for i, (x, y, t0, sc) in enumerate(BLOOMS):
        c0, c1 = .86 + t0 * .3, .92 + t0 * .3
        times = sorted({0, 1, t0, c0, c1} | {round(t0 + .08 * k / 6, 4) for k in range(7)})
        f.sampled({f'pb-o{i}': (lambda t, t0=t0, c0=c0, c1=c1: ease(frac(t, t0, t0 + .08)) * (1 - frac(t, c0, c1)))}, 10, times, f'pb-o{i}')
        s = V(f'pb-o{i}') * (14 * sc)
        layers.append(Layer(blossom, s, s, x / 100, 0, y / 40, 0, 'radial-gradient(closest-side, {hi} 0 26%, {base} 34%)'))
    for i, (b, t0) in enumerate(FALLS):
        x, y, *_ = BLOOMS[b]
        win = [round(t0 + .3 * k / 16, 4) for k in range(17)]
        times = sorted({0, 1, round(t0 - .0005, 4), round(t0 + .3 + .0005, 4)} | set(win))
        on = lambda t, t0=t0: 0 < (t - t0) / .3 < 1
        prog = lambda t, t0=t0: frac(t, t0, t0 + .3)
        f.sampled({f'pp-p{i}': prog,
                   f'pp-x{i}': (lambda t, p=prog: 3 * math.sin(p(t) * 9)),
                   f'pp-w{i}': (lambda t, p=prog, on=on: 5 * (.3 + .7 * abs(math.cos(p(t) * 2 * math.pi * 2.5))) * on(t)),
                   f'pp-h{i}': (lambda t, on=on: 7 * on(t))}, 10, times, f'pp-{i}')
        p = V(f'pp-p{i}')
        layers.append(Layer(petal, V(f'pp-w{i}'), V(f'pp-h{i}'), x / 100, p * 22 + V(f'pp-x{i}'), y / 40 + (1 - y / 40) * p, p * 12, FLAT('{base}')))
    layers.append(Fixed(branch, '100% 100%', '0 0'))
    dark = 'color-mix(in srgb, {base} 30%, #1a0f0a)'
    return f, layers, dark, {f'pb-o{i}': 1 for i in range(len(BLOOMS))}, 'a branch where blossoms open one by one, petals drift off, then they close'


# ---- Dragon dance: a dragon chases a pearl across; a wave runs down its body --------------------
EX, EY, ERX, ERY = 9, 9.6, 7, 6.2  # the head's rear is this ellipse's arc (head units, 26 x 20)
HEAD = svgv(26, 20, f"<path d='M{EX} {n(EY - ERY)} A{ERX} {ERY} 0 0 0 {EX} {n(EY + ERY)} C12 15.8 15 14.5 17 12 L23 11 C25 10 25 8 23 7 L16 5 C13 3.8 11 3.4 {EX} {n(EY - ERY)} Z "
            f"M16.6 7.6 A1.5 1.5 0 1 0 16.59 7.6 Z' fill='white' fill-rule='evenodd' fill-opacity='.95'/>"
            "<path d='M12 4 L9.6 0 M14.6 4.5 L12.6 .2' stroke='white' stroke-width='.9' stroke-linecap='round'/>"
            "<path d='M22 11 Q20 16 24 19.5 M19 12 Q16 17 18 19.5' fill='none' stroke='white' stroke-width='.5'/>")
SCALE = svgv(12, 14, "<circle cx='6' cy='8' r='5.6' fill='white' fill-opacity='.8'/><path d='M1.8 8.6 Q6 4 10.2 8.6' fill='none' stroke='white' stroke-width='.8'/><path d='M4.4 3 L6 0 L7.6 3 Z' fill='white'/>")
PEARL = 'radial-gradient(closest-side, #000 45%, rgba(0,0,0,.35) 60%, transparent)'
NOTHING = 'linear-gradient(transparent, transparent)'


def dragon_dance():
    f = Fill('dragon-dance')
    SEG, D, HU = 16, 5.2, 32 / 26
    NECK = (13 - (EX - ERX)) * HU + 15 * 5.6 / 12 - 4  # the first scale tucked into the head's rear arc
    # crossing: over the first 70% of a 9 s loop, then off to the right until it comes round
    f.props['dd-x'] = '<number>'
    f.kfs.append('@keyframes dd-x { 0% { --dd-x: 0; } 70% { --dd-x: 1; } 100% { --dd-x: 1; } }')
    f.anims.append('dd-x 9s linear infinite')
    u = V('dd-x')
    o = -40 + (SEG * D + 80) * u
    layers = []
    for i in reversed(range(SEG)):
        # the swing: a wave running down the body, 6 a loop; it grows from the head's along the first scales
        wv = f.wave(f'dd-w{i}', 1.5, (NECK + i * D) / 52)
        s = 15 - 8 * i / (SEG - 1)
        amp = 3 + 3 * min(1, i / 4)
        layers.append(Layer(SCALE, s, s * 14 / 12, u, o - (NECK + i * D), .5, wv * amp - s / 14 + 1.5 * min(1, i / 4)))
    w0 = V('dd-w0')
    hy = w0 * 3 + 15 / 84 + (10 - EY) * HU  # moves with the first scale, the ellipse's centre level with it
    head_ellipse = f'radial-gradient(ellipse {n((ERX + .15) / 26 * 100)}% {n((ERY + .15) / 20 * 100)}% at {n(EX / 26 * 100)}% {n(EY / 20 * 100)}%, {{hi}} 99%, transparent 100%)'
    head_front = f'linear-gradient(to right, transparent {n(EX / 26 * 100)}%, {{hi}} {n(EX / 26 * 100)}%)'
    pb, px, py = f.wave('dd-pb', 1), f.wave('dd-px', 2.25), f.wave('dd-py', 3)
    ps = 9 * (1 + .12 * pb)
    pearl = Layer(PEARL, ps, ps, u, o + 24 + 2 * px, .5, -4 + 4 * py, 'radial-gradient(closest-side, {trim} 40%, {hi} 62%, transparent)')
    layers = [pearl, Layer(HEAD, 32, 24.6, u, o, .5, hy, head_ellipse), Layer(NOTHING, 32, 24.6, u, o, .5, hy, head_front)] + layers
    return f, layers, '{base}', {'dd-x': .45}, 'a dragon chases a pearl across, a wave running down its body'


FILLS = [lanterns, hanging_lanterns, firecrackers, dragon_dance, red_envelopes, gold_coins, plum_blossom]
BOOST = 1.25


def lunar_css(slot_selector, svg_vars=None):
    css = ['/* ---- Lunar New Year (owner, 2026-12-03): live fills, see tools/seasonal-fills/lunar.py ---- */',
           '/* the switch is smaller than the mock-ups\' elements: its live fills draw at this scale */',
           ':is(label, span).site-switch > input[type="checkbox"]::after { --fk: .48; }', '']
    names = []
    for make in FILLS:
        f, layers, base_tone, still, note = make()
        name = f.name
        names.append(name)
        imgs, n_img = [], 0
        for l in layers:
            imgs.append(l.img if l.img else NOTHING)
        # image data goes in one variable each, so the lists stay short
        uniq = {}
        for im in imgs:
            if im.startswith('url(') and im not in uniq:
                uniq[im] = f'--{name}-i{len(uniq)}'
        img_list = ', '.join(f'var({uniq[im]})' if im in uniq else im for im in imgs)
        masked = [l for l in layers if l.img]
        # layers that only carry a tone have an empty mask: they still need a mask entry each
        sizes = ', '.join(l.size() for l in layers)
        poss = ', '.join(l.pos() for l in layers)
        SW = .48  # the switch's --fk, for still frames (worked out where --fk isn't set)
        st = lambda x, k=1: x.replace(K, n(k))
        st_sizes = ', '.join(st(l.size(still)) for l in layers)
        st_poss = ', '.join(st(l.pos(still)) for l in layers)
        repeats = ', '.join(l.repeat for l in layers)
        toned = [l for l in layers if l.tone]
        for p, syn in f.props.items():
            css.append(f"@property --{p} {{ syntax: '{syn}'; inherits: false; initial-value: 0; }}")
        css += f.kfs
        css.append(f'@keyframes {name}-bind {{ from, to {{ -webkit-mask-size: {sizes}; mask-size: {sizes}; -webkit-mask-position: {poss}; mask-position: {poss}; }} }}')

        def tone_img(t, tp):
            return t.format(base=f'var(--{tp}-tone-base)', hi=f'var(--{tp}-tone-hi)', trim=f'var(--{tp}-tone-trim)')
        bsz = ', '.join([l.size() for l in toned] + ['100% 100%'])
        bps = ', '.join([l.pos() for l in toned] + ['0 0'])
        live = [l for l in toned if getattr(l, 'live_tone', False)]
        if live:
            # tones drawn from the animated numbers must be written here, on the layer (both tone families)
            for tp in ('fx', 'el'):
                imgs_live = ', '.join([tone_img(l.tone, tp) if getattr(l, 'live_tone', False) else 'var(--' + name + '-t' + str(toned.index(l)) + '-' + tp + ')' for l in toned]
                                      + [FLAT(tone_img(base_tone, tp))])
                css.append(f'@keyframes {name}-bind-map-{tp} {{ from, to {{ -webkit-mask-size: {sizes}; mask-size: {sizes}; -webkit-mask-position: {poss}; mask-position: {poss};'
                           f' background-image: {imgs_live}; background-size: {bsz}; background-position: {bps}; background-repeat: no-repeat; }} }}')
        else:
            css.append(f'@keyframes {name}-bind-map {{ from, to {{ -webkit-mask-size: {sizes}; mask-size: {sizes}; -webkit-mask-position: {poss}; mask-position: {poss};'
                       f' background-size: {bsz}; background-position: {bps}; background-repeat: no-repeat; }} }}')
        drivers = ', '.join(f.anims)
        plain = f'{drivers}, {name}-bind 1s linear infinite'
        css += [f'/* {name}: {note} */', ':root {']
        css += [f'  {v}: {im};' for im, v in uniq.items()]
        if live:
            for idx, l in enumerate(toned):
                if not getattr(l, 'live_tone', False):
                    for tp in ('fx', 'el'):
                        css.append(f'  --{name}-t{idx}-{tp}: {tone_img(l.tone, tp)};')
        css += [f'  --fill-{name}-img: {img_list};', f'  --fill-{name}-size: {st_sizes};', f'  --fill-{name}-repeat: {repeats};',
                f'  --fill-{name}-pos: {st_poss};', f'  --fill-{name}-anim: {plain};', f'  --fill-{name}-comp: add;',
                f'  --fill-{name}-wcomp: source-over;', f'  --fill-{name}-filter: none;', f'  --fill-{name}-boost: {BOOST};',
                f'  --fill-{name}-oscale: 1;', '}']

        def map_vars(c, tp, k=1):
            on = f'var(--{tp}-tone-on)'
            layers_ = [st(f'{tone_img(l.tone, tp)} {l.pos(still)} / {l.size(still)} no-repeat', k) for l in toned] + [FLAT(tone_img(base_tone, tp))]
            bind = f'{name}-bind-map-{tp}' if live else f'{name}-bind-map'
            return [f'  --{c}-map: {", ".join(layers_)};',
                    f'  --{c}-msize: {on}{", ".join([st(l.size(still), k) for l in toned] + ["100% 100%"])};',
                    f'  --{c}-mapanim: {on}{drivers}, {bind} 1s linear infinite;',
                    f'  --{c}-anim: var(--{c}-mapanim, {plain});']
        css += [f'[data-switch-fx="{name}"] {{', '  --fx-display: block;']
        for v in ('img', 'repeat', 'boost'):
            css.append(f'  --fx-{v}: var(--fill-{name}-{v});')
        css.append(f"  --fx-size: {', '.join(st(l.size(still), SW) for l in layers)};")
        css.append(f"  --fx-pos: {', '.join(st(l.pos(still), SW) for l in layers)};")
        for v in ('img', 'size', 'repeat', 'pos', 'comp', 'wcomp', 'boost'):
            css.append(f'  --wfx-{v}: var(--fill-{name}-{v});')
        css += map_vars('fx', 'fx', SW) + map_vars('wfx', 'fx') + ['}', slot_selector('fx', name) + ' {', '  --el-display: block;', '  --el-op: initial;']
        for v in ('img', 'size', 'repeat', 'pos', 'comp', 'wcomp', 'filter', 'boost', 'oscale'):
            css.append(f'  --el-{v}: var(--fill-{name}-{v});')
        css += map_vars('el', 'el') + ['}', '']
    return css, names
