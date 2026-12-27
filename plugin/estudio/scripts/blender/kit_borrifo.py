"""Water in the air: what a wave throws up where it strikes a thing, and what falls down the front of its own crest.

It is torn sheets, threads, clots and drops, each on its own flight, never a cloud of dots: that is what the first
realista shot the studio approved took nine drafts to reach. Everything is worked out before the first frame.
"""
import math
import zlib

import bmesh
import bpy
import numpy as np

from kit_mar import GRAVITY, cloud, every_frame, noise
from natureza import smooth
from nos import Nos

NOWHERE = (0.0, 0.0, -80.0)


class Flight:
    """Points of water that fly: each has its place, its speed, its second and its radius in metres, falls as a small
    ball does in air, is taken by the wind, and ends where it meets a thing."""

    def __init__(self, sea, place, speed, second, radius, wind):
        self.p, self.v, self.t, self.r = (np.asarray(a, float) for a in (place, speed, second, radius))
        self.k = 0.22 + 0.0024 / self.r
        self.wind = np.array([*sea.wind, 0.0]) * wind
        self.life = np.full(len(self.p), 4.0)
        alive = np.arange(len(self.p))
        for after in np.arange(0.10, 1.9, 0.07):
            at, hit = self.at(np.full(len(alive), after), alive), np.zeros(len(alive), bool)
            for body in sea.bodies:
                hit |= body.distance(body.inwards(at, self.t[alive] + after)) < -0.02
            self.life[alive[hit]] = after
            alive = alive[~hit]

    def at(self, after, which=slice(None)):
        k, v = self.k[which][:, None], self.v[which]
        end = self.wind + np.array([0, 0, -GRAVITY]) / k
        after = np.asarray(after)[:, None]
        return self.p[which] + end * after + (v - end) * (1 - np.exp(-k * after)) / k


def joined(flights):
    whole = Flight.__new__(Flight)
    whole.wind = flights[0].wind
    for name in ('p', 'v', 't', 'r', 'k', 'life'):
        setattr(whole, name, np.concatenate([getattr(flight, name) for flight in flights]))
    return whole


class Skins:
    """What the wave throws off the side of a thing: skins that leave the waterline where and when the crest climbs it,
    one after the other, open outwards, stretch and tear. They are not drawn: they are where the rest comes loose."""
    #        starts  lasts  out  up   onward  how much of the water
    THROWN = ((-0.27, 0.40, 2.9, 5.9, 1.2, 2.0), (-0.26, 0.42, 3.9, 5.5, 1.7, 2.2), (-0.27, 0.40, 5.4, 4.9, 3.3, 2.2), (-0.28, 0.38, 6.7, 4.1, 5.0, 1.9))
    ROWS, APART, THREAD = 46, 0.030, 7

    def __init__(self, sea, body, along, second, force):
        line = np.asarray(along, float)[:, :2]
        long = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
        u = np.linspace(0, long[-1], max(int(long[-1] / self.APART), 8))
        x, y = (np.interp(u, long, line[:, k]) for k in (0, 1))
        self.across, rows = len(u), np.linspace(0, 1, self.ROWS)
        place, speed, times, tears, lumps = [], [], [], [], []
        for k, (starts, lasts, out, up, onward, share) in enumerate(self.THROWN):
            # the thing is not struck all along at once: each metre has its own moment and its own strength
            struck = self.struck(sea, body, x, y, second) + starts + 0.13 * (cloud(u / 1.1, 3.1 * k + 0.4, 0.0, 3) - 0.5)
            strong = (0.62 + 0.50 * smooth(0.28, 0.74, cloud(u / 0.62 + 4.0 * k, 7.7, 0.0, 3))) * 1.08 * force
            ends = smooth(0.0, 0.30, u) * smooth(0.0, 0.8, u[-1] - u)
            strong = strong * (0.25 + 0.75 * ends)
            finger = cloud(u / 0.30 + 9.0 * k, 1.3, 0.0, 3)
            turned = 0.9 * (cloud(u / 0.9 + 2.2 * k, 5.5, 0.0, 2) - 0.5)
            for q in rows:
                # one row is the water that left at that part of the time: the first goes farthest
                now = struck + lasts * q
                at, away, ahead = self.skin(sea, body, x, y, now)
                left = (1 - 0.72 * q ** 0.8) * strong * (0.80 + 0.45 * finger * (1 - q))
                c, s = np.cos(turned), np.sin(turned)
                away = np.stack([away[:, 0] * c - away[:, 1] * s, away[:, 0] * s + away[:, 1] * c, 0 * c], -1)
                shake = 0.88 * (np.stack([cloud(u / 0.42 + 31 * j, q * 2.6 + 3 * k, 0.0, 3) for j in range(3)], -1) - 0.5)
                speed.append(away * (out * left)[:, None] + ahead * (onward * left)[:, None] + np.array([0, 0, 1.0]) * (up * left)[:, None]
                             + np.array([*sea.wind, 0.0]) * 0.23 + shake)
                place.append(at)
                times.append(now)
                torn = 0.68 * cloud(u / 0.21 + 13 * k, q * 2.4 + 2.0 * k, 0.0, 4) + 0.32 * cloud(u / 1.3 + 5 * k, q * 0.8, 3.0, 2)
                opens = np.minimum(0.055 + 0.80 * smooth(0.26, 0.78, torn) * (0.45 + 0.55 * q), 0.42)
                tears.append(opens * (0.35 + 0.65 * ends))
                lumps.append(share * smooth(0.40, 0.62, cloud(u / 0.48 + 17 * k, q * 1.9 + 0.7 * k, 1.0, 4)))
        self.tears, self.lumps = np.concatenate(tears), np.concatenate(lumps)
        self.flight = Flight(sea, np.concatenate(place), np.concatenate(speed), np.concatenate(times), np.full(len(self.tears), 0.02), 0.7)
        self.struck_at = float(np.median(self.flight.t)) - 0.02

    @staticmethod
    def struck(sea, body, x, y, second):
        """When the water reaches each point of the line: the crest of the breaker, or the second that was given."""
        if second is not None:
            return np.full(len(x), float(second))
        reached = np.full(len(x), float(sea.breaker.second))
        for _ in range(3):                                              # the thing moves while the crest comes
            at = body.outwards(np.stack([x, y, 0 * x], -1), reached)
            reached = sea.breaker.reaches(at[:, 0], at[:, 1])
        return reached

    @staticmethod
    def skin(sea, body, x, y, seconds):
        """Where the skin of the thing meets the water, the way out of it there and the way along the line, in the world."""
        x, y, z = x.copy(), y.copy(), np.full(len(x), 0.3)
        turn = body.track.at(body.which, seconds)[1]
        for _ in range(4):
            local = np.stack([x, y, z], -1)
            at = body.outwards(local, seconds)
            z = z + 0.8 * (sea.height(at[:, 0], at[:, 1], seconds) - at[:, 2])
            local[:, 2] = z
            out = body.away(local)
            off = np.clip(body.distance(local), -0.6, 0.6) - 0.06
            x, y = x - out[:, 0] * off, y - out[:, 1] * off
        local = np.stack([x, y, z], -1)
        ahead = np.zeros((len(x), 3))
        ahead[:, :2] = (local[0] - local[-1])[:2] / max(np.hypot(*(local[0] - local[-1])[:2]), 1e-6)
        ways = []
        for way in (out, ahead):
            way = np.einsum('nij,nj->ni', turn, way)
            way[:, 2] = 0
            ways.append(way / np.maximum(np.linalg.norm(way, axis=1), 1e-6)[:, None])
        return body.outwards(local, seconds), *ways

    def loose(self, rng, many, by_speed=1.0, by_lump=1.0):
        """`many` places from which something comes loose, more where the skin tears first."""
        weight = np.exp(-self.tears / 0.22) * (0.25 + np.linalg.norm(self.flight.v, axis=1) / 5) ** by_speed * (0.02 + self.lumps) ** by_lump
        return rng.choice(len(weight), many, p=weight / weight.sum())

    def drops(self, sea, rng, many, least, most, spread, by_speed, early, by_lump):
        i, parent = self.loose(rng, many, by_speed, by_lump), self.flight
        radius = least * (most / least) ** (rng.random(many) ** 2.3)                    # many small, a few large
        speed = parent.v[i] * rng.uniform(0.86, 1.10, many)[:, None] + rng.normal(0, spread, (many, 3))
        flight = Flight(sea, parent.p[i] + rng.normal(0, 0.02, (many, 3)), speed, parent.t[i], radius, 1.0)
        return flight, np.maximum(self.tears[i] * early + rng.uniform(-0.03, 0.10, many), 0.02)


class Threads:
    """Neighbours of a skin that stay together after it tears, down it more than along it."""

    def __init__(self, skins, rng, many):
        rows, across, long = skins.ROWS, skins.across, skins.THREAD
        layer = rng.integers(0, len(skins.THROWN), many) * rows * across
        down = rng.random(many) < 0.88
        i, j = (rng.random(many) ** 1.25 * (rows - long)).astype(int), (rng.random(many) * (across - 1)).astype(int)
        step, drift = np.arange(long)[None], np.cumsum(rng.integers(-1, 2, (many, long)), axis=1)
        row = np.where(down[:, None], i[:, None] + step, i[:, None] + drift // 3)
        column = np.where(down[:, None], j[:, None], j[:, None] + step)
        self.flight = skins.flight
        self.line = layer[:, None] + np.clip(row, 0, rows - 1) * across + np.clip(column, 0, across - 1)
        self.born = np.maximum(0.04, skins.tears[self.line].min(axis=1) * 0.8 + rng.uniform(-0.05, 0.05, many))
        self.lasts = 0.09 + 0.34 * rng.random(many) ** 1.6
        uneven = 0.35 + 1.3 * rng.random((many, long)) ** 1.6
        uneven[:, [0, -1]] *= 0.35
        self.thick, self.shake = 0.0030 * 4.4 ** (rng.random(many) ** 1.8)[:, None] * uneven, rng.normal(0, 1, (many, long, 3))
        self.tone = rng.uniform(0.55, 1.0, many)

    def at(self, second):
        after = second - self.flight.t
        at = self.flight.at(np.maximum(after, 0))[self.line]
        age = after[self.line].min(axis=1)
        long = np.linalg.norm(at[:, 1:] - at[:, :-1], axis=2).sum(axis=1)
        lives = (long < 0.62) & (age > self.born) & (age < self.born + self.lasts) & (after[self.line] < self.flight.life[self.line]).all(axis=1)
        at = at + self.shake * (0.002 + 0.014 * np.clip(age, 0, 1.5))[:, None, None]
        at[~lives] = NOWHERE
        worn = 1 - 0.75 * np.clip((age - self.born) / self.lasts, 0, 1)
        return at, np.where(lives[:, None], self.thick * worn[:, None], 1e-5)


class Drops:
    """Drops as the short streaks a film sees: each comes loose when the skin it was part of tears."""
    STREAK = 0.0115

    def __init__(self, flight, born, tone, streak, falls):
        self.flight, self.born, self.tone, self.streak, self.falls = flight, born, tone, streak, falls
        self.short = 0.12 + 0.88 * np.random.default_rng(23).random(len(born)) ** 2.4

    def at(self, second):
        flight, after = self.flight, second - self.flight.t
        at, thick = np.full((len(after), 2, 3), NOWHERE, np.float32), np.full(len(after), 1e-5, np.float32)
        q = np.flatnonzero((after > self.born) & (after < flight.life) & (after < 2.6))
        if len(q):
            # at the top of its flight the water is slow and its streaks are short
            slow = smooth(0.58, 0.78, second - self.falls) * (1 - smooth(1.38, 1.58, second - self.falls))
            half = self.STREAK * self.streak[q] / 2 * (1 - slow * (1 - self.short[q]))
            a, b = flight.at(after[q] - half, q), flight.at(after[q] + half, q)
            radius = flight.r[q] * (1 - 0.45 * smooth(0.5, 1.5, after[q]))
            long = np.linalg.norm(b - a, axis=1)
            wide = np.maximum(1.8 * radius / np.maximum(long, 1e-6), 1.0)[:, None]
            middle = (a + b) / 2
            at[q, 0], at[q, 1] = middle + (a - middle) * wide, middle + (b - middle) * wide
            thick[q] = math.pi * radius * radius / (2 * np.maximum(long * wide[:, 0], 1e-4) + 2 * radius) * 1.35
        return at, np.repeat(thick[:, None], 2, 1)


class Shreds:
    """The body of the splash: white water in soft ragged tongues. Each is a small sheet that faces the camera, long the
    way it flies, that opens, thins and tears while it falls."""

    def __init__(self, flight, size, lasts, struck, eye, rng):
        many = len(lasts)
        self.flight, self.size, self.lasts, self.struck, self.eye = flight, size, lasts, struck, eye
        self.narrow, self.turned, self.seed = rng.uniform(0.40, 0.85, many), rng.normal(0, 0.30, many), rng.uniform(0, 400, many)
        self.corner = np.tile([[0, 0], [1, 0], [1, 1], [0, 1]], (many, 1, 1)).astype(float)
        self.faces = np.arange(4 * many).reshape(-1, 4)
        self.torn = 0.50 * smooth(5.6, 9.0, np.linalg.norm(flight.v, axis=1))          # the fast front is torn from the start

    def wears(self):
        """For each corner: its place in its own sheet, in shares and in metres, and how torn the sheet starts."""
        seed = np.repeat(self.seed[:, None, None], 4, 1)
        metres = np.stack([self.corner[..., 0] * self.size[:, None], self.corner[..., 1] * (self.size * self.narrow)[:, None]], -1) * 1.25
        return {'canto': np.concatenate([self.corner, seed], -1), 'medida': np.concatenate([metres, seed], -1),
                'gasto': np.repeat(self.torn, 12).reshape(-1, 4, 3)}

    def at(self, second):
        flight, after = self.flight, second - self.flight.t
        at = np.full((len(after), 4, 3), NOWHERE, np.float32)
        q = np.flatnonzero((after > 0) & (after < self.lasts) & (after < flight.life + 0.10))
        if len(q):
            middle = flight.at(after[q], q)
            goes = (flight.at(after[q] + 0.02, q) - middle) / 0.02
            sight = middle - self.eye(second)
            sight /= np.linalg.norm(sight, axis=1)[:, None]
            way = goes - (goes * sight).sum(1)[:, None] * sight
            fast = np.linalg.norm(way, axis=1)
            way = way / np.maximum(fast, 1e-6)[:, None]
            side, turned = np.cross(sight, way), self.turned[q] * (1 + 0.7 * after[q])
            c, s = np.cos(turned)[:, None], np.sin(turned)[:, None]
            way, side = way * c + side * s, side * c - way * s
            opens = 1 - np.exp(-after[q] / 0.15)
            long = self.size[q] * (0.30 + 0.95 * opens) + 0.030 * fast
            wide = self.size[q] * self.narrow[q] * (0.32 + 0.95 * opens)
            u, v = self.corner[q][..., 0:1] - 0.5, self.corner[q][..., 1:2] - 0.5
            at[q] = middle[:, None] + u * (way * long[:, None])[:, None] + v * (side * wide[:, None])[:, None]
        return at, np.repeat(np.clip(after / self.lasts, 0, 1), 4), np.full(4 * len(after), second - self.struck)


class Clots:
    """Lumps of water, from the size of a thumb to that of a hand: no two alike, drawn out along their way."""

    def __init__(self, flight, born, rng):
        shape = bmesh.new()
        bmesh.ops.create_icosphere(shape, subdivisions=2, radius=1.0)
        self.base, sides = np.array([corner.co for corner in shape.verts]), np.array([[corner.index for corner in face.verts] for face in shape.faces])
        shape.free()
        many = len(born)
        at = self.base[None] * 1.1 + rng.uniform(-9, 9, (many, 3))[:, None]
        self.flight, self.born = flight, born
        self.bent = 0.15 + 1.60 * noise(at[..., 0], at[..., 1], at[..., 2])
        self.long, self.axis = rng.uniform(1.5, 5.0, many), rng.normal(0, 1, (many, 3))
        self.faces = (sides[None] + np.arange(many)[:, None, None] * len(self.base)).reshape(-1, 3)

    def at(self, second):
        flight, after = self.flight, second - self.flight.t
        at = np.full((len(after), len(self.base), 3), NOWHERE, np.float32)
        q = np.flatnonzero((after > self.born) & (after < flight.life) & (after < 2.4))
        if len(q):
            middle = flight.at(after[q], q)
            way = flight.at(after[q] + 0.01, q) - middle
            way /= np.linalg.norm(way, axis=1)[:, None] + 1e-9
            side = np.cross(way, self.axis[q])
            side /= np.linalg.norm(side, axis=1)[:, None] + 1e-9
            radius = flight.r[q] * (1 - 0.55 * smooth(0.35, 1.3, after[q] - self.born[q]))
            form = self.base[None] * self.bent[q][..., None] * radius[:, None, None]
            at[q] = (middle[:, None] + form[..., :1] * (way * self.long[q][:, None])[:, None] + form[..., 1:2] * side[:, None]
                     + form[..., 2:] * (0.7 * np.cross(way, side))[:, None])
        return at


def off_the_crest(sea, rng, many):
    """The top of the breaker as it breaks: water that falls down its own front, all along the white of its crest."""
    wave = sea.breaker
    second = rng.uniform(-0.9, sea.palco.segundos + 0.2, many * 4)
    q = rng.uniform(-1, 1, len(second)) * 1.2 * wave.wide
    ahead = rng.uniform(-0.2, 1.3, len(second))
    at = wave.at + q[:, None] * wave.along + (wave.speed * (second - wave.second) + ahead)[:, None] * wave.toward
    dry = np.ones(len(second), bool)
    for body in sea.bodies:
        dry &= body.distance(body.inwards(np.column_stack([at, np.full(len(at), 0.5)]), second)) > 0.3
    top, _, ahead, q, _ = wave(at[:, 0], at[:, 1], second)
    breaks = (wave.white(np.full_like(ahead, 0.6), q, second) > 0.35) & (top > 0.55 * wave.height) & (cloud(q / 1.6, second * 1.6, 0.0, 3) > 0.44)
    kept = np.flatnonzero(dry & breaks)[:many]
    at, second, n = at[kept], second[kept], len(kept)
    speed = np.column_stack([wave.toward * (wave.speed * 0.80 + rng.uniform(0.2, 2.2, n))[:, None], rng.uniform(0.2, 1.7, n)]) + rng.normal(0, 0.35, (n, 3))
    place = np.column_stack([at, sea.height(at[:, 0], at[:, 1], second) + 0.02])
    return Flight(sea, place, speed, second, 0.0035 * (0.011 / 0.0035) ** (rng.random(n) ** 2.0), 0.6)


# -- how it looks -------------------------------------------------------------------------------------

def shred_material(palco):
    """White where the water is thick, torn into threads at every edge, and gone little by little."""
    found = bpy.data.materials.get('agua em farrapo')
    if found:
        return found
    t = Nos('agua em farrapo')

    def worn(name, out='Fac'):
        return t.node('ShaderNodeAttribute', out=out, attribute_type='GEOMETRY', attribute_name=name)

    def soft(value, low, high, to=1.0):
        return t.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', into={'Value': value, 'From Min': low, 'From Max': high, 'To Min': 0.0, 'To Max': to})

    def plus(a, b):
        return t.math('ADD', a, b)

    def times(a, b):
        return t.math('MULTIPLY', a, b)

    metres, age, since = worn('medida', 'Vector'), worn('idade'), worn('desde')
    u, v, which = t.axes(worn('canto', 'Vector'))
    a, b = t.math('SUBTRACT', times(u, 2.0), 1.0), t.math('SUBTRACT', times(v, 2.0), 1.0)
    full = t.math('SUBTRACT', 1.0, plus(times(a, a), times(b, b)))
    drawn = t.node('ShaderNodeMapping', into={'Vector': metres, 'Scale': (0.42, 1.0, 1.0)})           # drawn out along its way
    body = plus(times(t.noise(0.24, 6, drawn, 0.64), 0.62), times(t.noise(0.060, 5, drawn, 0.66), 0.38))
    gone = plus(t.range(age, 0.0, 1.0, 0.26, 0.60), plus(t.range(age, 0.0, 0.18, 0.10, 0.0), worn('gasto')))
    there = t.math('SUBTRACT', plus(times(full, 0.78), times(t.math('SUBTRACT', body, 0.5), 3.3)), gone)
    alpha = soft(there, 0.0, t.range(age, 0.2, 0.9, 0.46, 0.80), 0.93)
    alpha = times(alpha, times(t.range(age, 0.0, 0.10, 0.0, 1.0), t.range(age, 0.62, 1.0, 1.0, 0.0)))
    # while it rises it tears along its way; once it falls it crumbles
    rising = t.noise(0.052, 2, t.node('ShaderNodeMapping', into={'Vector': metres, 'Scale': (0.55, 1.0, 1.0)}), 0.55)
    falling = plus(times(t.noise(0.028, 2, metres, 0.6), 0.55), times(t.noise(0.085, 3, metres, 0.6), 0.45))
    falling = plus(0.5, times(t.math('SUBTRACT', falling, 0.5), 1.45))
    turned = t.range(since, 0.60, 0.80, 0.0, 1.0)
    holds = plus(times(rising, t.math('SUBTRACT', 1.0, turned)), times(falling, turned))
    least = plus(t.range(age, 0.10, 0.90, 0.22, 0.68), t.range(since, 0.68, 1.33, 0.0, 0.13))
    alpha = times(times(alpha, soft(holds, least, plus(least, 0.10))), t.math('GREATER_THAN', full, 0.0))
    colour = t.mix(t.range(body, 0.37, 0.60, 0.0, 1.0), palco.color('#75807C'), palco.color('#F1F3EF'))
    each = t.node('ShaderNodeTexWhiteNoise', noise_dimensions='1D', into={'W': which})
    shade = t.node('ShaderNodeVectorMath', operation='SCALE', into={0: colour})
    t.feed(shade.node.inputs['Scale'], t.range(each, 0.0, 1.0, 0.50, 0.96))
    white = t.node('ShaderNodeBsdfDiffuse', into={'Color': shade, 'Normal': t.bump(body, 0.55, 0.05)})
    return finished(t, t.node('ShaderNodeMixShader', into={0: alpha, 1: t.node('ShaderNodeBsdfTransparent'), 2: white}))


def drop_material(palco):
    t = Nos('agua em gota')
    tone = t.node('ShaderNodeAttribute', out='Fac', attribute_type='GEOMETRY', attribute_name='tom')
    colour = t.mix(tone, palco.color('#7C8582'), palco.color('#F6F7F4'))
    parts = {k + 1: t.node(kind, into={'Color': colour}) for k, kind in enumerate(('ShaderNodeBsdfDiffuse', 'ShaderNodeBsdfTranslucent'))}
    return finished(t, t.node('ShaderNodeMixShader', into={0: 0.35, **parts}))


def clot_material(palco):
    """Water full of air: white where it is thick, grey where it is thin, wet all over."""
    t = Nos('agua em bloco')
    fine, rough = t.noise(0.055, 5, None, 0.68), t.noise(0.24, 5, None, 0.62)
    normal = t.bump(rough, 1.0, 0.09, t.bump(fine, 1.0, 0.030))
    colour = t.mix(t.range(rough, 0.30, 0.68, 0.0, 1.0), palco.color('#8E9793'), palco.color('#EDEFEB'))
    parts = {k + 1: t.node(kind, into={'Color': colour, 'Normal': normal}) for k, kind in enumerate(('ShaderNodeBsdfDiffuse', 'ShaderNodeBsdfTranslucent'))}
    body = t.node('ShaderNodeMixShader', into={0: 0.38, **parts})
    shine = t.node('ShaderNodeBsdfGlossy', into={'Color': (0.9, 0.93, 0.93, 1), 'Roughness': 0.16, 'Normal': normal})
    return finished(t, t.node('ShaderNodeMixShader', into={0: t.node('ShaderNodeFresnel', into={'IOR': 1.33, 'Normal': normal}), 1: body, 2: shine}))


def finished(nodes, shader):
    output = next(node for node in nodes.tree.nodes if node.type == 'OUTPUT_MATERIAL')
    nodes.tree.links.new(shader, output.inputs['Surface'])
    shader.node.name = 'ar'                                                     # `air` leaves it alone: it is all light
    return nodes.material


# -- how it is drawn ----------------------------------------------------------------------------------

def plain(made):
    made.cycles.use_deform_motion = False                                       # its streaks already are its motion blur
    made.visible_shadow = False                                                 # drops do not darken each other: water full of air is white
    return made


def curves(palco, name, tone, each, material):
    data = bpy.data.hair_curves.new(name)
    data.add_curves([each] * len(tone))
    data.attributes.get('radius') or data.attributes.new('radius', 'FLOAT', 'POINT')
    data.attributes.new('tom', 'FLOAT', 'CURVE').data.foreach_set('value', tone.astype(np.float32))
    plain(palco.link(name, data, material))

    def draw(at, thick):
        data.attributes['position'].data.foreach_set('vector', at.astype(np.float32).ravel())
        data.attributes['radius'].data.foreach_set('value', thick.astype(np.float32).ravel())
        data.update_tag()
    return draw


def surface(palco, name, at, faces, material):
    data = bpy.data.meshes.new(name)
    data.vertices.add(at.size // 3)
    data.vertices.foreach_set('co', at.ravel())
    data.loops.add(faces.size)
    data.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    data.polygons.add(len(faces))
    data.polygons.foreach_set('loop_start', np.arange(0, faces.size, faces.shape[1], dtype=np.int32))
    data.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    data.update(calc_edges=True)
    return plain(palco.link(name, data, material))


class KitDoBorrifo:
    def spray(self, sea, name, thing=None, along=None, second=None, force=1.0, amount=1.0, body=True):
        """Water thrown up by a wave, at one place. `along` is the line it leaves, [(x, y), ...] in metres along the axes of
        `thing` and starting where the wave strikes first; it is put on the waterline by itself. It leaves when the
        crest of the breaker gets there, or at `second`. `force` 1 throws it some 2 m up; `amount` is the share of the
        370 thousand drops of the approved shot; `body=False` is drops alone, for the far side of a thing.
        With no `thing`, it is the water that falls down the front of the breaker's own crest."""
        if sea.drawn is None:
            raise SystemExit('spray needs the sea drawn: call opensea first')
        if thing is None and sea.breaker is None or thing is not None and second is None and sea.breaker is None:
            raise SystemExit('spray needs a breaker, or a thing and the second at which the water leaves it')
        rng = np.random.default_rng(zlib.crc32(name.encode()))                       # the same water in every drawing of the shot
        self.for_spray()
        if thing is None:
            flight = off_the_crest(sea, rng, int(22_000 * amount))
            n = len(flight.t)
            if n == 0:
                raise SystemExit('the breaker is not white during this shot, so nothing falls from its crest: take this spray away')
            self.fly(name, Drops(flight, np.full(n, 0.01), rng.uniform(0.45, 1.0, n), np.ones(n), sea.breaker.second))
            return
        held = next((one for one in sea.bodies if one.thing == thing), None)
        if held is None or not along or len(along) < 2:
            raise SystemExit(f'spray needs a line along {thing.name}, and {thing.name} in the `around` of opensea')
        skins = Skins(sea, held, along, second, force)
        big, big_born = skins.drops(sea, rng, max(int(38_000 * amount), 1), 0.0024, 0.0095, 0.50, 0.6, 1.0, 1.4)
        big.life = np.minimum(big.life, big_born + 0.10 + 0.55 * rng.random(len(big_born)) ** 1.8)
        big.r *= 0.30 + 1.25 * rng.random(len(big_born)) ** 1.8
        fine, fine_born = skins.drops(sea, rng, max(int(330_000 * amount), 1), 0.0015, 0.0036, 0.42, 0.35, 0.8, 1.4)
        fine.life = np.minimum(fine.life, fine_born + 0.12 + 0.85 * rng.random(len(fine_born)) ** 1.5)
        streak = np.concatenate([rng.uniform(0.3, 1.1, len(fine_born)), rng.uniform(0.7, 2.6, len(big_born))])
        tone = np.concatenate([rng.uniform(0.70, 1.0, len(fine_born)), rng.uniform(0.45, 1.0, len(big_born))])
        drops = Drops(joined([fine, big]), np.concatenate([fine_born, big_born]), tone, streak, skins.struck_at)
        if not body:
            self.fly(name, drops)
            return
        clots = Clots(*skins.drops(sea, rng, max(int(160 * amount), 1), 0.006, 0.013, 0.36, 0.5, 0.9, 1.0), rng)
        self.fly(name, drops, Threads(skins, rng, max(int(2800 * amount), 1)), self.shreds(sea, skins, rng, max(int(3200 * amount), 1), max(int(800 * amount), 1)), clots)

    def shreds(self, sea, skins, rng, flying, low):
        """Big tongues that fly, and a low white roll that stays at the waterline."""
        parent = skins.flight
        slow = np.exp(-(np.linalg.norm(parent.v, axis=1) / 3.2) ** 2) * (0.05 + skins.lumps)
        i = np.concatenate([skins.loose(rng, flying, 0.5, 1.0), rng.choice(len(slow), low, p=slow / slow.sum())])
        n = len(i)
        speed = parent.v[i] * rng.uniform(0.80, 1.06, n)[:, None] + rng.normal(0, 0.22, (n, 3))
        flight = Flight(sea, parent.p[i] + rng.normal(0, 0.03, (n, 3)), speed, parent.t[i], np.full(n, 0.012), 1.0)
        size = (0.16 + 0.66 * rng.random(n) ** 2.0) * np.interp(np.linalg.norm(speed, axis=1), [2.5, 8.0], [1.10, 0.80])
        lasts = np.concatenate([0.55 + 1.35 * rng.random(flying) ** 1.4, rng.uniform(0.35, 0.95, low)])
        return Shreds(flight, size, lasts, skins.struck_at, lambda second: sea.track.at(0, second)[0], rng)

    def for_spray(self):
        """What Cycles needs to draw a thousand torn sheets one behind the other without going grey or grainy."""
        scene = self.scene
        scene.cycles_curves.shape, scene.cycles_curves.subdivisions = 'RIBBONS', 1
        scene.cycles.transparent_max_bounces, scene.cycles.sample_clamp_indirect = 96, 4.0
        scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False

    def fly(self, name, drops, threads=None, shreds=None, clots=None):
        material = bpy.data.materials.get('agua em gota') or drop_material(self)
        parts = [(drops, curves(self, f'{name} gotas', drops.tone, 2, material))]
        if threads is not None:
            parts.append((threads, curves(self, f'{name} fios', threads.tone, Skins.THREAD, material)))
            at, age, since = shreds.at(0.0)
            torn = surface(self, f'{name} farrapos', at, shreds.faces, shred_material(self))
            torn.visible_glossy = False
            sheet = torn.data
            for wear, values in shreds.wears().items():
                sheet.attributes.new(wear, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', values.astype(np.float32).ravel())
            for wear in ('idade', 'desde'):
                sheet.attributes.new(wear, 'FLOAT', 'POINT')
            lumps = surface(self, f'{name} blocos', clots.at(0.0), clots.faces, bpy.data.materials.get('agua em bloco') or clot_material(self)).data

        def draw(second):
            for part, put in parts:
                put(*part.at(second))
            if threads is not None:
                at, age, since = shreds.at(second)
                sheet.vertices.foreach_set('co', at.ravel())
                for wear, values in (('idade', age), ('desde', since)):
                    sheet.attributes[wear].data.foreach_set('value', values.astype(np.float32))
                sheet.update()
                lumps.vertices.foreach_set('co', clots.at(second).ravel())
                lumps.update()
        every_frame(self, draw)
