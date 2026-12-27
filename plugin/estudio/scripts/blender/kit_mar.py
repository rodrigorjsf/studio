"""A rough sea that breaks, for a realista shot: wind waves, one steep wave that breaks along its crest, foam that is
born where the water folds and only ever fades, and water that knows the things standing in it.

The numbers are those of the first realista shot the studio approved, a boat struck at night by a wave of 1.5 m.
Nothing here lights up in place: white starts where the break arrives, runs with it, and is left behind.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from natureza import smooth
from nos import Nos

GRAVITY = 9.81
TABLE = np.random.default_rng(86).random((64, 64, 64)).astype(np.float32)


def noise(x, y, z=0.0):
    """Smooth noise in 0 to 1, with one bump in each unit of x, y and z."""
    x, y, z = np.broadcast_arrays(np.asarray(x, np.float32), np.asarray(y, np.float32), np.asarray(z, np.float32))
    i, j, k = (np.floor(axis).astype(np.int32) for axis in (x, y, z))
    a, b, c = x - i, y - j, z - k
    a, b, c = (part * part * (3 - 2 * part) for part in (a, b, c))
    i, j, k, i1, j1, k1 = i & 63, j & 63, k & 63, (i + 1) & 63, (j + 1) & 63, (k + 1) & 63

    def row(at_j, at_k):
        return TABLE[i, at_j, at_k] * (1 - a) + TABLE[i1, at_j, at_k] * a
    return (row(j, k) * (1 - b) + row(j1, k) * b) * (1 - c) + (row(j, k1) * (1 - b) + row(j1, k1) * b) * c


def cloud(x, y, z=0.0, octaves=4):
    """`noise` at several sizes together."""
    total, weight, weights = 0.0, 1.0, 0.0
    for k in range(octaves):
        finer = 2.03 ** k
        total = total + weight * noise(x * finer + 7.3 * k, y * finer + 3.1 * k, np.asarray(z) * finer ** 0.6 + 1.7 * k)
        weights += weight
        weight *= 0.55
    return total / weights


def curves_of(owner):
    action = owner.animation_data and owner.animation_data.action
    if not action:
        return []
    return list(action.fcurves) if hasattr(action, 'fcurves') else [
        curve for layer in action.layers for strip in layer.strips for bag in strip.channelbags for curve in bag.fcurves]


def straight(owner):
    """Straight lines between the keys of a clock, which Blender would otherwise ease in and out."""
    for curve in curves_of(owner):
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'


def clock(palco, nodes, name, pace=1.0):
    """A number of a material that counts the seconds of the shot, times `pace`."""
    made = nodes.dial(name)
    for second in (0.0, palco.segundos + 1):
        made.default_value = pace * second
        made.keyframe_insert('default_value', frame=palco.frame(second))
    straight(nodes.tree)
    return made


def every_frame(palco, draw):
    """Calls draw(second) once for each frame, however many times Blender announces it. For motion blur it also
    announces the moments around the frame, and what is worked out here does not blur."""
    last = {}

    def announced(scene, *_):
        if scene.frame_subframe == 0 and last.get('frame') != scene.frame_current:
            last['frame'] = scene.frame_current
            draw((scene.frame_current - 1) / palco.fps)
    announced(palco.scene)
    bpy.app.handlers.frame_change_pre.append(announced)


class Track:
    """Where a thing is at every frame of the shot, so that any second can be asked at any time."""

    def __init__(self, palco, things):
        scene, self.fps = palco.scene, palco.fps
        now, last = scene.frame_current, palco.quadros + round(palco.fps)
        self.places, self.turns = np.empty((last, len(things), 3)), np.empty((last, len(things), 3, 3))
        for k in range(last):
            scene.frame_set(k + 1)
            for n, thing in enumerate(things):
                place, turn, _ = thing.matrix_world.decompose()
                self.places[k, n], self.turns[k, n] = place, turn.to_matrix()
        scene.frame_set(now)

    def at(self, which, seconds):
        """The place and the turn of thing number `which` at each second."""
        k = np.clip(np.asarray(seconds, float) * self.fps, 0, len(self.places) - 1.001)
        low = k.astype(int)
        part = k - low
        places, turns = self.places[:, which], self.turns[:, which]
        return (places[low] * (1 - part)[..., None] + places[low + 1] * part[..., None],
                turns[low] * (1 - part)[..., None, None] + turns[low + 1] * part[..., None, None])


class Body:
    """A thing in the water, and all that is on it. It tells how far any point is from its skin, in metres, below 0
    inside it: that is where the water is cut, where foam gathers and where a drop ends. The distances are worked out
    once, in a box around the thing, and read from there however it moves."""
    CELLS, AROUND = 350_000, 3.0

    def __init__(self, thing):
        self.thing, self.track, self.which = thing, None, None
        place, turn, _ = thing.matrix_world.decompose()
        corners, faces = self.shape(Matrix.LocRotScale(place, turn, None).inverted())
        tree = BVHTree.FromPolygons(corners.tolist(), faces.tolist(), all_triangles=True)
        low, high = corners.min(0), corners.max(0)
        self.low, self.high = low - self.AROUND, high + self.AROUND
        self.cell = max(0.10, float(np.prod(self.high - self.low) / self.CELLS) ** (1 / 3))
        self.shape_of_box = np.ceil((self.high - self.low) / self.cell).astype(int) + 1
        axes = [self.low[k] + self.cell * np.arange(self.shape_of_box[k]) for k in range(3)]
        points = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
        far = np.array([tree.find_nearest(point)[3] for point in points.tolist()], np.float32)
        for k in np.flatnonzero(((points > low) & (points < high)).all(1)):
            if self.held(tree, points[k].tolist()):
                far[k] = -far[k]
        self.box = far.reshape(self.shape_of_box)

    def shape(self, into):
        graph = bpy.context.evaluated_depsgraph_get()
        corners, faces, count = [], [], 0
        for thing in (self.thing, *self.thing.children_recursive):
            if thing.type not in {'MESH', 'CURVE', 'SURFACE', 'META'} or thing.hide_render:
                continue
            drawn = thing.evaluated_get(graph)
            mesh = drawn.to_mesh()
            mesh.calc_loop_triangles()
            if len(mesh.loop_triangles):
                here = np.empty(len(mesh.vertices) * 3, np.float64)
                mesh.vertices.foreach_get('co', here)
                three = np.empty(len(mesh.loop_triangles) * 3, np.int64)
                mesh.loop_triangles.foreach_get('vertices', three)
                turn = np.array(into @ thing.matrix_world)
                corners.append(here.reshape(-1, 3) @ turn[:3, :3].T + turn[:3, 3])
                faces.append(three.reshape(-1, 3) + count)
                count += len(mesh.vertices)
            drawn.to_mesh_clear()
        if not faces:
            raise SystemExit(f'{self.thing.name} has no surface the water could touch')
        return np.concatenate(corners), np.concatenate(faces)

    @staticmethod
    def held(tree, point):
        """Inside is what the thing closes on its four sides, so a boat with no deck keeps the sea out of it too."""
        return all(tree.ray_cast(point, way)[0] is not None for way in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0)))

    def inwards(self, points, seconds):
        """World points in the measures of the thing, each at its own second or all at the same."""
        place, turn = self.track.at(self.which, seconds)
        return np.einsum('...i,...ij->...j', np.asarray(points, float) - place, turn)

    def outwards(self, points, seconds):
        place, turn = self.track.at(self.which, seconds)
        return np.einsum('...ij,...j->...i', turn, np.asarray(points, float)) + place

    def distance(self, local):
        """From points in the measures of the thing. Beyond the box it is only far."""
        at = (local - self.low) / self.cell
        far = np.full(len(local), 9.0, np.float32)
        inside = np.flatnonzero(((at >= 0) & (at < self.shape_of_box - 1)).all(1))
        at = at[inside]
        i, j, k = at.astype(int).T
        a, b, c = (at - np.floor(at)).T
        box = self.box

        def row(j_, k_):
            return box[i, j_, k_] * (1 - a) + box[i + 1, j_, k_] * a
        far[inside] = (row(j, k) * (1 - b) + row(j + 1, k) * b) * (1 - c) + (row(j, k + 1) * (1 - b) + row(j + 1, k + 1) * b) * c
        return far

    def away(self, local):
        """The level direction that leaves the thing, at points in its measures."""
        step = np.eye(3)[:2] * self.cell
        out = np.stack([self.distance(local + way) - self.distance(local - way) for way in step] + [np.zeros(len(local))], -1)
        return out / np.maximum(np.linalg.norm(out, axis=1), 1e-6)[:, None]


class Waves:
    """Wind waves on a square of sea that repeats: heights, and the sideways push that sharpens the crests."""
    SIDE, POINTS, SMALLEST, SHARP = 172.0, 2048, 0.22, 0.92

    def __init__(self, height, longest, toward, seed):
        n, rng = self.POINTS, np.random.default_rng(seed)
        self.kx = (np.fft.fftfreq(n, 1 / n) * 2 * math.pi / self.SIDE)[:, None].astype(np.float32)
        self.ky = (np.fft.rfftfreq(n, 1 / n) * 2 * math.pi / self.SIDE)[None].astype(np.float32)
        k = np.sqrt(self.kx ** 2 + self.ky ** 2)
        k[0, 0] = 1.0
        w = np.sqrt(GRAVITY * k * (1 + (k / 370) ** 2))
        peak = math.sqrt(GRAVITY * 2 * math.pi / longest)
        narrow = np.where(w < peak, 0.07, 0.09)
        energy = w ** -5 * np.exp(-1.25 * (peak / w) ** 4) * 2.4 ** np.exp(-((w - peak) ** 2) / (2 * narrow ** 2 * peak ** 2))
        energy = energy * (GRAVITY / (2 * w)) / k
        along = (self.kx * toward[0] + self.ky * toward[1]) / k
        spread = np.clip(9.0 * (w / peak) ** -1.6, 1.3, 9.0)
        cut = np.exp(-(k * self.SMALLEST / (2 * math.pi)) ** 4)
        z = rng.standard_normal((4, *k.shape)).astype(np.float32)

        def half(a, b, sign):
            return (a + 1j * b) * np.sqrt(energy * np.clip((1 + sign * along) / 2, 1e-6, 1) ** spread) * cut
        self.going, self.coming, self.w, self.k = half(z[0], z[1], 1), half(z[2], z[3], -1), w.astype(np.float32), k
        self.going[0, 0] = self.coming[0, 0] = 0
        self.cuts = {}
        scale = height / 4 / np.fft.irfft2(self.phase(0.0, n), (n, n)).std()
        self.going, self.coming = (self.going * scale).astype(np.complex64), (self.coming * scale).astype(np.complex64)
        self.cuts = {}

    def cut(self, n):
        """The longer waves alone, those a square of n points can hold."""
        if n not in self.cuts:
            half = n // 2
            pick = [np.concatenate([a[:half, :half + 1], a[-half:, :half + 1]]) for a in (self.w, self.going, self.coming, self.k)]
            self.cuts[n] = [*pick, np.concatenate([self.kx[:half], self.kx[-half:]]), self.ky[:, :half + 1]]
        return self.cuts[n]

    def phase(self, second, n):
        w, going, coming, *_ = self.cut(n) if n < self.POINTS else (self.w, self.going, self.coming)
        turn = np.exp(-1j * w * second)
        return (going * turn + coming * np.conj(turn)) * (n / self.POINTS) ** 2

    def fields(self, second):
        """The height, and the push along x and along y."""
        n = self.POINTS
        h = self.phase(second, n)
        side = 1j * h / self.k * self.SHARP
        return [np.fft.irfft2(a, (n, n)).astype(np.float32) for a in (h, side * self.kx, side * self.ky)]

    def long_ones(self, second, n):
        return np.fft.irfft2(self.phase(second, n), (n, n)).astype(np.float32)

    def fold(self, second, n):
        """How much the surface is squeezed: under 1 at the crests, 0 where one folds over."""
        *_, k, kx, ky = self.cut(n)
        base = -self.phase(second, n) * np.exp(-(k * 0.9 / (2 * math.pi)) ** 2) / k * self.SHARP
        xx, yy, xy = (np.fft.irfft2(base * q, (n, n)) for q in (kx * kx, ky * ky, kx * ky))
        return ((1 + xx) * (1 + yy) - xy * xy).astype(np.float32)

    def read(self, fields, x, y):
        """Fields at any point, from the four nearest of the square."""
        n = fields[0].shape[0]
        u, v = (x / self.SIDE * n) % n, (y / self.SIDE * n) % n
        i, j = np.floor(u).astype(np.int32), np.floor(v).astype(np.int32)
        a, b = (u - i).astype(np.float32), (v - j).astype(np.float32)
        i, j, i1, j1 = i % n, j % n, (i + 1) % n, (j + 1) % n
        return [f[i, j] * (1 - a) * (1 - b) + f[i1, j] * a * (1 - b) + f[i, j1] * (1 - a) * b + f[i1, j1] * a * b for f in fields]


class Breaker:
    """One steep, short-crested wave whose crest is at `at` at `second`. It breaks from one place of its crest, and the
    break runs from there along it at `runs` metres per second."""

    def __init__(self, at, toward, second, height, length, speed, wide, runs, breaks, shelter):
        self.at, self.toward = np.array(at[:2], float), np.array(toward[:2], float) / np.hypot(*toward[:2])
        self.along = np.array([-self.toward[1], self.toward[0]])
        self.second, self.height, self.length, self.speed = second, height, length, speed
        self.wide, self.runs, self.breaks, self.shelter = wide, runs, breaks, shelter

    def place(self, x, y, second):
        """How far each point is ahead of the crest (behind it below 0), and where along the crest."""
        x, y = x - self.at[0], y - self.at[1]
        q = x * self.along[0] + y * self.along[1]
        bent = 3.0 * (noise(q / 7.5 + 3.3, 0.5) - 0.5) + 1.1 * (noise(q / 2.6 + 9.1, 4.5) - 0.5)
        return x * self.toward[0] + y * self.toward[1] - self.speed * (second - self.second) - bent, q

    def close(self, x, y, second):
        """Which points it moves by more than a few millimetres, and how far ahead of a straight crest each one is."""
        x, y = x - self.at[0], y - self.at[1]
        ahead = x * self.toward[0] + y * self.toward[1] - self.speed * (second - self.second)
        return ahead, np.flatnonzero((np.abs(ahead) < 1.15 * self.length + 3) & (np.abs(x * self.along[0] + y * self.along[1]) < 2.7 * self.wide))

    def reaches(self, x, y):
        """The second at which its crest reaches each point."""
        return self.second + ((x - self.at[0]) * self.toward[0] + (y - self.at[1]) * self.toward[1]) / self.speed

    def strength(self, q, second):
        """How high it is along its crest, 0 to 1. Once it has struck it goes down."""
        across = np.exp(-(q / self.wide) ** 2) * (0.86 + 0.28 * noise(q / 5.0 + 1.2, 8.5))
        return across * np.interp(np.asarray(second) - self.second, [-1.8, -0.4, 0.2, 1.4, 2.6, 4.7], [0.92, 1.0, 1.0, 0.86, 0.66, 0.45])

    def __call__(self, x, y, second):
        """Its height and its push forward at each point, and the place of the point on it."""
        ahead, q = self.place(x, y, second)
        k = 2 * math.pi / self.length
        body = np.exp(-(ahead / (0.42 * self.length)) ** 2) * self.strength(q, second)
        if self.shelter:
            body = body * self.shelter(x, y, second)
        a = self.height * body
        z = a * (np.cos(k * ahead) + 0.5 * k * a * np.cos(2 * k * ahead))
        z = np.where(z < 0, z * np.where(ahead < 0, 0.22, 0.75), z)              # the hollow is in front of it, hardly behind
        push = -1.05 * a * np.sin(k * ahead) + 1.05 * np.clip(z / self.height - 0.45, 0, 1) ** 1.5      # the top leans over its front
        return z, push, ahead, q, body

    def white(self, ahead, q, second):
        """How white it is. A stretch of the crest whitens when the running break reaches it, never by itself."""
        start, since = self.breaks
        reached = second - since - np.abs(q - start) / self.runs - 0.30 * (noise(q / 1.9 + 2.0, 6.5) - 0.5)
        force = self.strength(q, second) * (0.62 + 0.75 * noise(q / 3.1 + 5.0, 1.5 + second * 0.35))
        full = smooth(0.50, 0.92, force)
        tail = np.exp(-np.clip(reached - 0.6, 0, 9) / 3.2) * (0.44 + 0.62 * cloud(q / 1.3 + 3, second * 0.45, 2.0, 3)) * (1 - 0.40 * smooth(0.6 * self.wide, 1.5 * self.wide, np.abs(q)))
        narrow = 1 - 0.55 * smooth(0.4 * self.wide, 1.3 * self.wide, np.abs(q))
        front = np.where(ahead > 0, ahead / narrow, ahead) + 1.3 * (noise(q / 1.7, ahead / 2.2, second * 0.8) - 0.5)
        return smooth(-0.08, 0.56, reached) * np.maximum(full, tail) * smooth(-1.1, 0.1, ahead) * (1 - smooth(2.0, 4.6, front))


class Sea:
    """The sea of one shot in numbers. It is not drawn until `open_sea`, so a boat can first be made to ride it."""
    STEP, LONG = 1 / 12, 256

    def __init__(self, palco, height, longest, toward, seed):
        self.palco = palco
        self.toward = np.array(toward[:2], float) / np.hypot(*toward[:2])
        self.tall = height
        self.waves, self.breaker, self.bodies = Waves(height, longest, self.toward, seed), None, []
        self.pile, self.drawn = None, None

    @property
    def wind(self):
        """Three metres a second, the way the breaker goes when there is one."""
        return 3.0 * (self.breaker.toward if self.breaker else self.toward)

    def height(self, x, y, seconds):
        """The height of the water from its longer waves, for points each at its own second."""
        x, y, seconds = np.broadcast_arrays(*(np.asarray(a, float) for a in (x, y, seconds)))
        begin = -7.0
        if self.pile is None:
            count = int((self.palco.segundos + 1.5 - begin) / self.STEP) + 2
            self.pile = np.stack([self.waves.long_ones(begin + k * self.STEP, self.LONG) for k in range(count)])
        k = np.clip((seconds - begin) / self.STEP, 0, len(self.pile) - 1.001)
        low, n = k.astype(int), self.LONG
        u, v = (x / self.waves.SIDE * n) % n, (y / self.waves.SIDE * n) % n
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, b, part = u - i, v - j, k - low
        i, j, i1, j1 = i % n, j % n, (i + 1) % n, (j + 1) % n
        h = 0
        for at, weight in ((low, 1 - part), (low + 1, part)):
            p = self.pile
            h = h + weight * ((1 - a) * (1 - b) * p[at, i, j] + a * (1 - b) * p[at, i1, j] + (1 - a) * b * p[at, i, j1] + a * b * p[at, i1, j1])
        if self.breaker is None:
            return h
        z, _, _, _, body = self.breaker(x, y, seconds)
        return h * (1 - 0.55 * np.clip(body, 0, 1)) + z

    # -- what the camera sees of it ---------------------------------------------------------------

    def lay(self, camera, track, which):
        """The points of the surface, as many as the picture needs: close together where the subject is, far apart
        towards the horizon, over all that the camera sees from its first frame to its last."""
        palco, edge = self.palco, np.linspace(0, 1, 9)
        corner = np.array([tuple(at) for at in camera.data.view_frame(scene=palco.scene)])
        left, right = np.sort(corner[:, 0])[[0, -1]], np.sort(corner[:, 1])[[0, -1]]
        rays = np.array([(left[0] + (left[1] - left[0]) * a, right[0] + (right[1] - right[0]) * b, corner[0, 2]) for a in edge for b in edge])
        seconds = np.arange(0, palco.segundos + 0.25, 0.25)
        places, turns = track.at(which, seconds)
        ways = np.einsum('sij,rj->sri', turns, rays / np.linalg.norm(rays, axis=1)[:, None])
        down = ways[..., 2] < -1e-4
        # where each ray meets the water, at the top of a crest and at the bottom of a hollow
        level = np.where(down, 1 / np.where(down, -ways[..., 2], 1), 6000)
        reach = np.minimum(np.concatenate([np.maximum(places[:, 2:] + off, 0.3) * level for off in (-2.5, 2.5)], 1), 6000)
        ways = np.concatenate([ways, ways], 1)
        seen = places[:, None, :2] + ways[..., :2] * reach[..., None]
        ahead = ways[0].mean(0)[:2]
        ahead = ahead / max(np.hypot(*ahead), 1e-6)
        moved = np.hypot(*(places[:, :2] - places[0, :2]).T).max()
        # from a little behind the camera, because close to it the waves push the water in from the sides
        eye = places[0, :2] - ahead * (moved + 2.8 * max(self.tall, self.breaker.height if self.breaker else 0))
        away = seen - eye
        angle = np.arctan2(away[..., 1] * ahead[0] - away[..., 0] * ahead[1], away[..., 0] * ahead[0] + away[..., 1] * ahead[1])
        radius = np.hypot(away[..., 0], away[..., 1])
        there = self.breaker.at if self.breaker else self.bodies[0].track.at(self.bodies[0].which, 0.0)[0][:2] if self.bodies else None
        subject = np.median(radius[0]) if there is None else np.hypot(*(there - eye))
        subject = float(np.clip(np.hypot(subject, places[0, 2]), 6, 400))
        if np.ptp(angle) > math.radians(110):                                   # looking down on it: an even grid
            low, high = seen.reshape(-1, 2).min(0), seen.reshape(-1, 2).max(0)
            low, high = np.maximum(low, eye - 4 * subject) - 2, np.minimum(high, eye + 4 * subject) + 2
            x, y = np.meshgrid(np.linspace(low[0], high[0], 1000), np.linspace(low[1], high[1], 1000), indexing='ij')
            return x.astype(np.float32), y.astype(np.float32)
        step, near, sharp = subject / 850, max(0.95 * radius.min(), 0.5), 1.5 * subject
        rows = list(np.arange(near, max(sharp, near + step), step))
        while rows[-1] < 5200:
            rows.append(rows[-1] + 1.25 * step + (rows[-1] - rows[0]) * 0.016)
        spare = 0.04 * np.ptp(angle)
        turn = math.atan2(ahead[1], ahead[0]) + np.linspace(angle.max() + spare, angle.min() - spare, 880)
        rows = np.array(rows)[:, None]
        return (eye[0] + rows * np.cos(turn)).astype(np.float32), (eye[1] + rows * np.sin(turn)).astype(np.float32)

    def lee(self, x, y, seconds):
        """What reaches each point of the breaker behind the things it strikes, 0.34 to 1: its crest comes out on the
        far side only once it has passed under them, and lower."""
        reaches, wave = np.ones(np.shape(x)), self.breaker
        x, y, seconds = np.broadcast_arrays(x, y, seconds)
        for body in self.bodies:
            local = body.inwards(np.stack([x, y, np.zeros(x.shape)], -1), seconds)
            half = np.abs(body.high - body.low) / 2 - body.AROUND
            middle = (body.high + body.low) / 2
            wide, deep = (0, 1) if half[0] >= half[1] else (1, 0)
            turn = body.track.at(body.which, seconds)[1]
            goes = turn[..., 0, deep] * wave.toward[0] + turn[..., 1, deep] * wave.toward[1]
            behind = (local[..., deep] - middle[deep]) * np.sign(goes) / half[deep]
            beside = np.abs(local[..., wide] - middle[wide]) / half[wide]
            hidden = smooth(-1.0, 1.3, behind) * (1 - smooth(2.7, 5.0, behind)) * (1 - smooth(0.75, 1.35, beside)) * np.abs(goes)
            # it passes under each part of the thing at its own moment
            edge = local.copy()
            edge[..., deep] = middle[deep] + np.sign(goes) * half[deep]
            edge = body.outwards(edge, seconds)
            out = smooth(-0.10, 0.62, seconds - wave.reaches(edge[..., 0], edge[..., 1]))
            reaches = reaches * (1 - hidden * (0.66 - 0.48 * out))
        return reaches

    def draw(self, name, camera, bodies, material):
        palco = self.palco
        self.bodies = [Body(thing) for thing in bodies]
        self.track = Track(palco, [camera, *bodies])
        for k, body in enumerate(self.bodies):
            body.track, body.which = self.track, k + 1
        if self.breaker and self.breaker.shelter is None:
            self.breaker.shelter = self.lee
        x, y = self.lay(camera, self.track, 0)
        self.px, self.py = x.ravel(), y.ravel()
        far = np.hypot(self.px - self.track.places[0, 0, 0], self.py - self.track.places[0, 0, 1])
        self.flat = np.clip(1.0 - (far - 400) / 2500, 0.25, 1).astype(np.float32)
        self.settle()
        points, wears = self.at(0.0)
        made = palco.sheet(name, points.reshape(*x.shape, 3), material)
        made.cycles.use_deform_motion = False
        data = made.data
        still = np.stack([self.px, self.py, np.zeros_like(self.px)], -1)
        for name, values in (('repouso', still), ('agua', wears)):
            data.attributes.new(name, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', values.astype(np.float32).ravel())

        def draw(second):
            points, wears = self.at(second)
            data.vertices.foreach_set('co', points.astype(np.float32).ravel())
            data.attributes['agua'].data.foreach_set('vector', wears.astype(np.float32).ravel())
            data.update()
        every_frame(palco, draw)
        self.drawn = made
        return made

    # -- the foam ---------------------------------------------------------------------------------

    def settle(self):
        """The foam that outlives what made it, for the whole shot, before its first frame: any frame can then be drawn
        alone and is the same one."""
        end, square, step = self.palco.segundos + 0.4, 512, 0.1
        self.old_from, self.old, left = -6.0, [], np.zeros((square, square), np.float32)
        for second in np.arange(self.old_from, end + step, step):
            left = np.maximum(left * math.exp(-step / 2.6), np.clip((0.50 - self.waves.fold(second, square)) / 0.30, 0, 1))
            self.old.append(left.astype(np.float16) if second > -0.15 else None)
        along = self.px * self.toward[0] + self.py * self.toward[1]
        across = self.py * self.toward[0] - self.px * self.toward[1]
        # old foam that the wind pulls into threads, with bare water between
        self.threads = (smooth(0.50, 0.74, cloud(across / 5.5, along / 15.0, 3.7, 3)) * 0.44 * (0.55 + 0.6 * cloud(across / 1.6, along / 3.2, 9.1, 3))).astype(np.float32)
        if self.breaker is None:
            return
        # what the break leaves on the water it has passed, on a square that does not move: it only ever fades
        half, cell, step = 34 + self.breaker.speed * end / 2, 0.25, 1 / 15
        middle = self.breaker.at + self.breaker.toward * self.breaker.speed * (end / 2 - self.breaker.second)
        self.wake_at, self.wake_from, self.wake = middle - half, -3.4, []
        ruler = np.arange(0, 2 * half, cell, np.float32)
        x, y = np.meshgrid(middle[0] - half + ruler, middle[1] - half + ruler, indexing='ij')
        left = np.zeros(x.shape, np.float32)
        for second in np.arange(self.wake_from, end + 3 * step, step):
            ahead, q = self.breaker.place(x, y, second)
            left = left * math.exp(-step / 1.9)
            near = np.abs(ahead) < 9
            left[near] = np.maximum(left[near], self.breaker.white(ahead[near], q[near], second))
            self.wake.append(left.astype(np.float16) if second > -0.2 else None)

    @staticmethod
    def between(pile, k):
        k = float(np.clip(k, 0, len(pile) - 1.001))
        low = int(k)
        first, then = (pile[at] if pile[at] is not None else pile[low + 1] for at in (low, low + 1))
        return first.astype(np.float32) * (1 - (k - low)) + then.astype(np.float32) * (k - low)

    def left_behind(self, second):
        field = self.between(self.wake, (second - self.wake_from) * 15)
        u, v = (self.px - self.wake_at[0]) * 4, (self.py - self.wake_at[1]) * 4
        inside = np.flatnonzero((u >= 0) & (v >= 0) & (u < field.shape[0] - 1) & (v < field.shape[1] - 1))
        i, j = u[inside].astype(np.int32), v[inside].astype(np.int32)
        a, b = u[inside] - i, v[inside] - j
        found = np.zeros(len(self.px), np.float32)
        found[inside] = (field[i, j] * (1 - a) + field[i + 1, j] * a) * (1 - b) + (field[i, j + 1] * (1 - a) + field[i + 1, j + 1] * a) * b
        return found

    def at(self, second):
        """The points of the sea at that second, and what each wears: how much foam, and how far it is from a thing."""
        px, py = self.px, self.py
        h, dx, dy = self.waves.read(self.waves.fields(second), px, py)
        old, = self.waves.read([self.between(self.old, (second - self.old_from) * 10)], px, py)
        foam, ahead = np.maximum(old * 0.95, self.threads), None
        x, y, z = px + dx * self.flat, py + dy * self.flat, h * self.flat
        if self.breaker:
            ahead, near = self.breaker.close(px, py, second)
            top, push, ahead[near], q, body = self.breaker(px[near], py[near], second)
            calm = 0.55 * np.clip(body, 0, 1) * self.flat[near]
            x[near] += self.breaker.toward[0] * push - dx[near] * calm
            y[near] += self.breaker.toward[1] * push - dy[near] * calm
            z[near] += top - h[near] * calm
            foam[near] = np.maximum(foam[near], 0.92 * self.breaker.white(ahead[near], q, second))
            lace = self.left_behind(second)
            near = np.flatnonzero(lace > 0.02)
            foam[near] = np.maximum(foam[near], lace[near] * (0.52 + 0.46 * cloud(px[near] / 1.2 + 8, py[near], 4.0, 4)))
        far = np.full(len(px), 9.0, np.float32)
        for body in self.bodies:
            self.around(body, second, ahead, x, y, z, foam, far)
        # foam is not paint: where it is thick the water boils
        thick = np.flatnonzero(foam > 0.45)
        z[thick] += (cloud(px[thick] / 0.55, py[thick] / 0.55, second * 2.1, 3) - 0.5) * 0.24 * smooth(0.45, 1.0, foam[thick]) * (0.40 + 0.60 * smooth(0.2, 1.4, np.abs(far[thick])))
        x[thick] += (noise(px[thick] / 0.6 + 31, py[thick] / 0.6, second * 2.1) - 0.5) * 0.12
        return np.stack([x, y, z], -1), np.stack([np.clip(foam, 0, 1.3), np.zeros_like(foam), far], -1)

    def around(self, body, second, ahead, x, y, z, foam, far):
        """What a thing does to the water beside it: it laps and whitens all along the skin, and where the breaker has
        struck, the white opens from there and runs along the thing with the crest."""
        place, _ = body.track.at(body.which, second)
        reach = np.linalg.norm(np.maximum(np.abs(body.low), np.abs(body.high))) + 1
        near = np.flatnonzero(np.hypot(self.px - place[0], self.py - place[1]) < reach)
        local = body.inwards(np.stack([x[near], y[near], z[near]], -1), second)
        out = body.distance(local)
        far[near] = np.minimum(far[near], out)
        near, local, out = near[out < 8], local[out < 8], np.maximum(out[out < 8], 0)
        px, py = self.px[near], self.py[near]
        patch = cloud(px / 1.4, py / 1.4, second * 0.45, 3)
        laps = cloud(local[:, 0] / 0.42 + 7, local[:, 1] / 0.9, second * 1.5, 3)
        white = np.maximum(np.exp(-out / 0.85) * smooth(0.28, 0.62, patch) * 0.90, np.exp(-out / 0.20) * (0.34 + 0.74 * laps))
        z[near] += 0.09 * np.exp(-out / 0.16) * smooth(0.35, 0.75, laps)
        if ahead is not None:
            wave, passed = self.breaker, -ahead[near] / self.breaker.speed
            run = smooth(-0.05, 0.25, passed) * np.exp(-out / (0.9 + np.clip(passed, 0, 9))) * np.exp(-np.clip(passed, 0, 9) / 4.5)
            blow = run
            age = second - wave.second + 0.14
            if age > 0:
                middle = wave.at + wave.toward * 0.9 * age
                from_blow = np.hypot(px - middle[0], py - middle[1])
                opened = np.exp(-(from_blow / (1.2 + 6.2 * (1 - math.exp(-age / 0.9)))) ** 4) * min(1, age / 0.12) * math.exp(-age / 3.4)
                torn = cloud(px / 0.9 + 3, py / 0.9, second * 2.2, 4)
                heap = np.exp(-0.8 * (from_blow / 2.6) ** 2)
                blow = np.maximum(blow, opened)
                white = np.maximum(white, heap * (0.55 + 0.8 * torn) * float(smooth(0.0, 0.15, age)) * math.exp(-age / 3.0))
                z[near] += 0.05 * heap * (0.15 + 1.5 * torn) * float(smooth(0.0, 0.25, age) * (1 - smooth(0.6, 1.8, age)))
            white = np.maximum(white, blow * (0.70 + 0.6 * patch))
            climbs = 0.05 * np.exp(-(ahead[near] / 2.6) ** 2) * np.exp(-out / 0.42) * (0.25 + 1.4 * cloud(local[:, 0] * 1.7 + 3, local[:, 1], second * 1.6, 3))
            z[near] += climbs
            white = np.maximum(white, smooth(0.02, 0.14, climbs) * 0.95)
        foam[near] = np.maximum(foam[near], white)


def water_material(palco, deep, cloudy, foam, air, far):
    """Dark water that mirrors the sky, foam in lace that breaks into threads, and nothing inside the things."""
    t = Nos('agua do mar')
    foam_here, _, out = t.axes(t.node('ShaderNodeAttribute', out='Vector', attribute_type='GEOMETRY', attribute_name='agua'))
    place = t.node('ShaderNodeAttribute', out='Vector', attribute_type='GEOMETRY', attribute_name='repouso')
    hour = clock(palco, t, 'hora')
    distance = t.node('ShaderNodeCameraData', out='View Distance')
    calm = t.range(distance, 60.0, 420.0, 1.0, 0.12)

    def add(a, b):
        return t.node('ShaderNodeVectorMath', operation='ADD', into={0: a, 1: b})

    def scaled(a, value):
        made = t.node('ShaderNodeVectorMath', operation='SCALE', into={0: a}).node
        t.feed(made.inputs['Scale'], value)
        return made.outputs[0]

    def moving(size, octaves, pace, rough=0.55, where=None, out=0):
        return t.node('ShaderNodeTexNoise', out=out, noise_dimensions='4D', into={
            'Vector': where or place, 'W': t.math('MULTIPLY', hour, pace), 'Scale': 1 / size, 'Detail': octaves, 'Roughness': rough})

    def shaken(size, octaves, pace, rough, by):
        return scaled(add(moving(size, octaves, pace, rough, out='Color'), (-0.5, -0.5, -0.5)), by)

    def soft(value, low, high, to_low, to_high):
        return t.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', into={'Value': value, 'From Min': low, 'From Max': high, 'To Min': to_low, 'To Max': to_high})

    # ripples: short, crossed, longer along the crests than across them
    drawn = t.node('ShaderNodeMapping', into={'Vector': place, 'Rotation': (0, 0, 0.42), 'Scale': (0.55, 1.0, 1.0)})
    normal = t.bump(moving(0.42, 4.0, 1.5, 0.62, drawn), t.math('MULTIPLY', calm, 0.75), 0.11,
                    t.bump(moving(1.5, 3.0, 0.8, 0.5, drawn), t.math('MULTIPLY', calm, 0.55), 0.26))

    # how much foam there is decides how far the walls of the bubbles close: loose threads, then lace, then full white
    bent = add(place, add(shaken(1.7, 2, 0.22, 0.55, 0.62), shaken(0.24, 4, 0.5, 0.65, 0.30)))
    drawn = t.node('ShaderNodeMapping', into={'Vector': bent, 'Scale': (0.80, 1.0, 1.0)})
    loose, tiny, holes = moving(0.75, 8, 0.35, 0.70, drawn), moving(0.10, 5, 0.9, 0.72, bent), moving(0.34, 4, 0.6, 0.60, bent)
    there = t.math('ADD', foam_here, t.math('ADD', t.math('MULTIPLY', t.math('SUBTRACT', loose, 0.5), 1.05), t.math('MULTIPLY', t.math('SUBTRACT', tiny, 0.5), 0.22)))
    thick = t.range(moving(0.46, 5, 0.35, 0.68, bent), 0.36, 0.64, -0.10, 2.0)

    def lace(size, opens, ends):
        wall = t.node('ShaderNodeTexVoronoi', out='Distance', feature='DISTANCE_TO_EDGE', into={'Vector': drawn, 'Scale': 1 / size})
        closed = t.math('MULTIPLY', opens, t.math('MAXIMUM', thick, t.range(there, 0.70, 1.25, 0.0, 1.0)))
        return t.math('SUBTRACT', t.math('MULTIPLY', t.math('SUBTRACT', there, ends), closed), wall)

    small = lace(0.17, 0.50, t.range(moving(1.1, 2, 0.2), 0.35, 0.65, 0.34, 0.66))
    middle = lace(0.42, 0.44, t.range(moving(1.9, 2, 0.2), 0.35, 0.65, 0.18, 0.50))
    white = t.math('MAXIMUM', lace(1.05, 0.40, 0.16), t.math('MAXIMUM', middle, small))
    # even the thick part is made of small bubbles: pinholes, and patches where the water shows through
    ragged = add(drawn, shaken(0.11, 3, 0.8, 0.7, 0.17))

    def pinholes(size):
        wall = t.node('ShaderNodeTexVoronoi', out='Distance', feature='DISTANCE_TO_EDGE', into={'Vector': ragged, 'Scale': 1 / size})
        return t.range(wall, 0.06, 0.36, 0.0, 1.0)
    hole = t.math('MAXIMUM', t.math('MULTIPLY', pinholes(0.062), 0.75), t.math('MULTIPLY', pinholes(0.23), t.range(moving(0.7, 3, 0.3), 0.42, 0.62, 0.0, 1.1)))
    hole = t.math('MULTIPLY', hole, t.range(t.math('SUBTRACT', holes, t.math('MULTIPLY', there, 0.22)), 0.18, 0.46, 0.0, 0.13))
    white = t.math('SUBTRACT', t.math('SUBTRACT', white, hole), t.math('MULTIPLY', t.math('SUBTRACT', 0.62, tiny), 0.10))
    full = soft(white, -0.03, 0.09, 0.0, 0.97)
    milky = soft(t.math('ADD', foam_here, t.math('MULTIPLY', t.math('SUBTRACT', loose, 0.5), 0.6)), 0.16, 0.85, 0.0, 1.0)

    t.set(Base_Color=t.mix(milky, palco.color(deep), palco.color(cloudy)), IOR=1.33, Specular_IOR_Level=0.5, Normal=normal,
          Roughness=t.range(distance, 50.0, 900.0, 0.085, 0.30))
    curly = t.bump(t.math('ADD', t.math('MULTIPLY', full, 0.55), t.math('MULTIPLY', t.math('ADD', tiny, holes), 0.8)), 1.0, 0.075, normal)
    lit = t.math('MULTIPLY', t.range(loose, 0.36, 0.60, 0.42, 1.0), t.math('MULTIPLY', t.range(tiny, 0.34, 0.60, 0.20, 1.0), t.range(holes, 0.32, 0.60, 0.40, 1.0)))
    tone = np.array(palco.color(foam))
    alba = t.node('ShaderNodeBsdfDiffuse', into={'Color': t.mix(lit, tuple(tone * (0.120, 0.150, 0.142)), tuple(tone)), 'Roughness': 1.0, 'Normal': curly})
    skin = t.node('ShaderNodeMixShader', into={0: full, 1: t.shader.outputs[0], 2: alba})
    if far:
        haze = t.node('ShaderNodeEmission', into={'Color': (*palco.color(air), 1), 'Strength': 1.0})
        lost = t.math('SUBTRACT', 1.0, t.math('EXPONENT', t.math('DIVIDE', distance, -far)))
        skin = t.node('ShaderNodeMixShader', into={0: lost, 1: skin, 2: haze})
        skin.node.name = 'ar'                                                   # `air` leaves a material that has its own
    cut = t.node('ShaderNodeMixShader', into={0: t.math('LESS_THAN', out, 0.0), 1: skin, 2: t.node('ShaderNodeBsdfTransparent')})
    output = next(node for node in t.tree.nodes if node.type == 'OUTPUT_MATERIAL')
    t.tree.links.new(cut, output.inputs['Surface'])
    return t.material


def heavy(target, pace, damping, step):
    """How a heavy thing follows where it is pushed: late, slowly, and with a long soft end."""
    made, at, speed = np.empty(len(target)), target[0], 0.0
    for k, wanted in enumerate(target):
        speed += (pace * pace * (wanted - at) - 2 * damping * pace * speed) * step
        at += speed * step
        made[k] = at
    return made


class KitDoMar:
    def sea(self, height=1.45, longest=25.0, toward=(-0.05, -1.0), seed=5):
        """The numbers of a rough sea: `height` is the mean of the highest third of its waves, `longest` their usual
        length and `toward` where the wind takes them. Draw it with `opensea`, once the boat rides it."""
        return Sea(self, height, longest, toward, seed)

    def breaker(self, sea, at, toward, second, height=1.5, length=25.0, speed=6.6, wide=15.0, runs=10.0, breaks=None, shelter=None):
        """One steep wave that breaks, with its crest at `at` at `second`, where it strikes. `breaks` is where along the
        crest, in metres from `at`, and when the break starts; it runs both ways from there at `runs` m/s.
        Behind the things it strikes it comes out later and lower; `shelter=False` lets it through whole."""
        sea.breaker, sea.pile = Breaker(at, toward, second, height, length, speed, wide, runs, breaks or (0.0, second - 1.6), shelter), None
        return sea.breaker

    def ride(self, made, sea, length, width, heel=()):
        """Keys a boat, its bow along its own x, on the waves of `sea` at every frame, as heavily as wood follows them.
        Where it goes and how it turns by itself is keyed before, with `move` and `turn`, and stays. `heel` adds degrees
        by hand, [(second, degrees), ...], positive when its side of y below 0 goes down: what the claim says it did
        is never left to the waves."""
        step, begin, last = 1 / 120, -6.0, int((self.segundos + 1) * self.fps)
        now, way, own = self.scene.frame_current, [], []
        for k in range(last):
            self.scene.frame_set(k + 1)
            place, turn, _ = made.matrix_world.decompose()
            way.append((*place[:2], turn.to_euler('XYZ').z))
            own.append((made.location.copy(), made.rotation_euler.copy()))
        self.scene.frame_set(now)
        times = np.arange(begin, self.segundos + 1, step)
        coarse = np.arange(begin, self.segundos + 1.1, 1 / 20)
        along, across = (axis.ravel() for axis in np.meshgrid(np.linspace(-0.44, 0.44, 13) * length, np.linspace(-0.4, 0.4, 3) * width, indexing='ij'))
        way = np.array(way)
        way[:, 2] = np.unwrap(way[:, 2])
        x, y, turn = (np.interp(coarse, np.arange(last) / self.fps, series)[:, None] for series in way.T)
        c, s = np.cos(turn), np.sin(turn)
        under = 0.8 * sea.height(x + along * c - across * s, y + along * s + across * c, coarse[:, None])
        slopes = [(under * axis).sum(1) / (axis * axis).sum() for axis in (along, across)]
        mean, pitch, roll = (np.interp(times, coarse, series) for series in (under.mean(1), *slopes))
        up = heavy(0.72 * mean, 2.9, 0.65, step)
        pitch = heavy(np.degrees(np.arctan(pitch)) * 0.62, 3.0, 0.62, step)
        roll = heavy(np.degrees(np.arctan(roll)) * 0.5, 3.0, 0.7, step)
        if heel:
            roll = roll + heavy(np.interp(times, *zip(*heel)), 6.4, 0.92, step)
        made.rotation_mode = 'XYZ'
        for curve in curves_of(made):                                           # its own moves are in `own`: a key left between two frames would smear one
            if curve.data_path in ('location', 'rotation_euler'):
                curve.keyframe_points.clear()
        for k, (place, turned) in enumerate(own):
            z, bow, side = (float(np.interp(k / self.fps, times, series)) for series in (up, pitch, roll))
            made.location = place + Vector((0, 0, z))
            made.rotation_euler = (turned.x + math.radians(side), turned.y - math.radians(bow), turned.z)
            made.keyframe_insert('location', frame=1 + k)
            made.keyframe_insert('rotation_euler', frame=1 + k)

    def opensea(self, sea, around=(), name='mar', deep='#08110D', cloudy='#46534B', foam='#DADCD6', air='#0F1417', far=2300):
        """Draws the sea from the shot's camera to the horizon. `around` are the things in the water, each with all that
        hangs on it: call it when the camera and the things have their moves. The colours are those of a night;
        `air` and `far` are the colour and the distance the air takes."""
        if self.scene.camera is None:
            raise SystemExit('opensea draws what the camera sees: call camera first')
        bpy.context.view_layer.update()
        return sea.draw(name, self.scene.camera, list(around), water_material(self, deep, cloudy, foam, air, far))
