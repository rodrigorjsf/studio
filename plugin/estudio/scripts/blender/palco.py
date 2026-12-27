"""The stage a model and its shots are built on: solid shapes, materials in the Kit's colours, light,
water, people as plain figures, a camera, and moves timed in seconds or on a word of the Narracao.
Land, woods, sky and air are in natureza.py. The stage only saves typing: a script may use bpy for anything.

Units are metres, z is up, and every time is in seconds from the start of the shot.
"""
import math
import random
import runpy
from functools import cached_property

import bmesh
import bpy
from mathutils import Vector

from kit_borrifo import KitDoBorrifo
from kit_mar import KitDoMar
from kit_molhado import KitDoMolhado
from natureza import Natureza

# `air` is how much of the physical sky is seen instead of the flat colour.
LOOKS = {
    'dia': {'sky': '#A9C4DC', 'air': True, 'strength': 0.14, 'sun': '#FFF3DF', 'energy': 3.4, 'height': 42, 'exposure': 0.0},
    'nublado': {'sky': '#B9C0C6', 'air': False, 'strength': 0.9, 'sun': '#F4F6F8', 'energy': 1.1, 'height': 60, 'exposure': 0.0, 'soft': 0.6},
    'entardecer': {'sky': '#C98B6B', 'air': True, 'strength': 0.16, 'sun': '#FFB070', 'energy': 3.0, 'height': 9, 'exposure': 0.2},
    'noite': {'sky': '#1D2A3D', 'air': False, 'strength': 0.35, 'sun': '#9FBFFF', 'energy': 0.45, 'height': 38, 'exposure': 0.7},
    'estudio': {'sky': None, 'air': False, 'strength': 1.0, 'sun': '#FFFFFF', 'energy': 3.2, 'height': 55, 'exposure': 0.0},
}

# What a real surface has and a flat colour has not: patches of another tone, relief, and a shine
# that changes over it. `patch` and `relief` are the sizes of the two patterns in metres.
SURFACES = {
    'terra': {'patch': 6, 'tones': 0.45, 'relief': 0.35, 'depth': 0.6, 'shine': 0.10},
    'areia': {'patch': 9, 'tones': 0.18, 'relief': 0.12, 'depth': 0.35, 'shine': 0.05},
    'lama': {'patch': 5, 'tones': 0.35, 'relief': 0.8, 'depth': 0.45, 'shine': 0.45},
    'grama': {'patch': 12, 'tones': 0.55, 'relief': 0.25, 'depth': 0.9, 'shine': 0.05},
    'pedra': {'patch': 3, 'tones': 0.40, 'relief': 0.5, 'depth': 1.0, 'shine': 0.15},
    'concreto': {'patch': 2.5, 'tones': 0.20, 'relief': 0.05, 'depth': 0.25, 'shine': 0.15},
    'metal': {'patch': 1.5, 'tones': 0.12, 'relief': 0.02, 'depth': 0.08, 'shine': 0.30},
    'pintura': {'patch': 2, 'tones': 0.10, 'relief': 0.01, 'depth': 0.05, 'shine': 0.20},
    'madeira': {'patch': 0.5, 'tones': 0.35, 'relief': 0.02, 'depth': 0.25, 'shine': 0.15},
}


def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def to_hex(colour):
    """A linear RGB colour as the '#RRGGBB' that `Palco.color` would read."""
    def channel(value):
        value = min(1.0, max(0.0, value))
        return round(255 * (value * 12.92 if value <= 0.0031308 else 1.055 * value ** (1 / 2.4) - 0.055))
    return '#' + ''.join(f'{channel(value):02X}' for value in colour)


class Palco(Natureza, KitDoMar, KitDoBorrifo, KitDoMolhado):
    def __init__(self, request, shot=None):
        self.request = request
        self.shot = shot or {}
        self.cena = self.shot.get('cena')
        self.fps = request['fps']
        self.quadros = self.shot.get('quadros', 1)
        self.segundos = self.shot.get('segundos', 0)
        self.palavras = self.shot.get('palavras', [])
        self.random = random.Random(7)

    @property
    def scene(self):
        return bpy.context.scene

    @cached_property
    def modelo(self):
        """What modelo.py defines, by name: a shot reads the measures and the shapes of the model there."""
        return runpy.run_path(self.request['modelo'])

    # -- time ---------------------------------------------------------------------------------

    def frame(self, seconds):
        return 1 + seconds * self.fps

    def word(self, indice):
        """The second of this shot at which that word of palavras.json starts to be said."""
        for word in self.palavras:
            if word['indice'] == indice:
                return word['s']
        said = ', '.join(f"{word['indice']} {word['w']}" for word in self.palavras)
        raise SystemExit(f'word {indice} is not said during cena {self.cena}; the words are: {said}')

    # -- colour and material ------------------------------------------------------------------

    def color(self, value):
        """A Kit colour by its name (fundo, primaria, destaque, texto) or '#RRGGBB', as linear RGB."""
        value = self.request['cores'].get(value, value)
        if not isinstance(value, str) or not value.startswith('#'):
            raise SystemExit(f'{value!r} is not a colour of the Kit nor #RRGGBB')
        return tuple(linear(int(value[at:at + 2], 16) / 255) for at in (1, 3, 5))

    def material(self, name, color, rough=0.6, metal=0.0, glow=0.0, alpha=1.0, surface=None, detail=1.0):
        """A finish. `surface` (one of SURFACES) gives it the patches, the relief and the uneven shine of
        the real thing; `detail` makes the pattern finer (below 1) or coarser (above 1)."""
        found = bpy.data.materials.get(name)
        if found:
            return found
        made = bpy.data.materials.new(name)
        if made.node_tree is None:
            made.use_nodes = True
        shader = next(node for node in made.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        rgb = (*self.color(color), 1)
        shader.inputs['Base Color'].default_value = rgb
        shader.inputs['Roughness'].default_value = rough
        shader.inputs['Metallic'].default_value = metal
        shader.inputs['Alpha'].default_value = alpha
        if glow:
            shader.inputs['Emission Color'].default_value = rgb
            shader.inputs['Emission Strength'].default_value = glow
        if surface:
            self.weather(made.node_tree, shader, rgb, rough, surface, detail)
        return made

    def weather(self, tree, shader, rgb, rough, surface, detail):
        if surface not in SURFACES:
            raise SystemExit(f'{surface!r} is not a surface; use one of: {", ".join(SURFACES)}')
        kind = SURFACES[surface]
        where = tree.nodes.new('ShaderNodeTexCoord').outputs['Object']

        def noise(size, octaves):
            made = tree.nodes.new('ShaderNodeTexNoise')
            made.inputs['Scale'].default_value = 1 / (size * detail)
            made.inputs['Detail'].default_value = octaves
            made.inputs['Roughness'].default_value = 0.62
            tree.links.new(where, made.inputs['Vector'])
            return made.outputs[0]

        def ramp(source, low, high):
            made = tree.nodes.new('ShaderNodeMapRange')
            made.inputs['From Min'].default_value, made.inputs['From Max'].default_value = 0.3, 0.7
            made.inputs['To Min'].default_value, made.inputs['To Max'].default_value = low, high
            tree.links.new(source, made.inputs['Value'])
            return made.outputs[0]

        patches = noise(kind['patch'], 8)
        tone = tree.nodes.new('ShaderNodeHueSaturation')
        tone.inputs['Color'].default_value = rgb
        tree.links.new(ramp(patches, 1 - kind['tones'], 1 + kind['tones'] * 0.6), tone.inputs['Value'])
        tree.links.new(tone.outputs[0], shader.inputs['Base Color'])
        tree.links.new(ramp(patches, max(0.05, rough - kind['shine']), min(1, rough + kind['shine'])), shader.inputs['Roughness'])
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = min(1, kind['depth'])
        bump.inputs['Distance'].default_value = kind['relief'] * detail
        tree.links.new(noise(kind['relief'] * 2, 6), bump.inputs['Height'])
        tree.links.new(bump.outputs[0], shader.inputs['Normal'])

    # -- shapes -------------------------------------------------------------------------------

    def object(self, name):
        found = bpy.data.objects.get(name)
        if found is None:
            raise SystemExit(f'the model has no object named {name!r}; it has: {", ".join(sorted(o.name for o in bpy.data.objects))[:600]}')
        return found

    def place(self, made, name, material=None, parent=None):
        made.name = name
        if material is not None:
            made.data.materials.append(material)
        if parent is not None:
            made.parent = parent
        return made

    def link(self, name, data, material=None, parent=None):
        made = bpy.data.objects.new(name, data)
        self.scene.collection.objects.link(made)
        return self.place(made, name, material, parent)

    def group(self, name, at=(0, 0, 0), parent=None):
        made = self.link(name, None, parent=parent)
        made.location = at
        return made

    def mesh(self, name, vertices, faces, material=None, parent=None, smooth=False):
        data = bpy.data.meshes.new(name)
        data.from_pydata([tuple(v) for v in vertices], [], [tuple(f) for f in faces])
        shape = bmesh.new()
        shape.from_mesh(data)
        bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
        shape.to_mesh(data)
        shape.free()
        if smooth:
            data.polygons.foreach_set('use_smooth', [True] * len(data.polygons))
        data.update()
        return self.link(name, data, material, parent)

    def box(self, name, size, at, material=None, parent=None, bevel=0.04):
        x, y, z = (side / 2 for side in size)
        corners = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        made = self.mesh(name, corners, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], material, parent)
        made.location = at
        if bevel:
            soft = made.modifiers.new('bevel', 'BEVEL')
            soft.width, soft.segments = min(bevel, min(size) / 3), 2
        return made

    def solid(self, name, profile, width, at=(0, 0, 0), material=None, parent=None):
        """A side view, [(x, z), ...] in order around it, given a width along y: a dam, a wall, a ramp."""
        count = len(profile)
        vertices = [(x, side * width / 2, z) for side in (-1, 1) for x, z in profile]
        faces = [tuple(range(count)), tuple(range(2 * count - 1, count - 1, -1))]
        faces += [(k, (k + 1) % count, count + (k + 1) % count, count + k) for k in range(count)]
        made = self.mesh(name, vertices, faces, material, parent)
        made.location = at
        return made

    def loft(self, name, sections, material=None, parent=None, smooth=True):
        """A skin over cross sections of the same number of points, in order: a hull, a tunnel."""
        count = len(sections[0])
        vertices = [point for section in sections for point in section]
        faces = [(a * count + k, a * count + (k + 1) % count, (a + 1) * count + (k + 1) % count, (a + 1) * count + k)
                 for a in range(len(sections) - 1) for k in range(count)]
        faces += [tuple(range(count)), tuple((len(sections) - 1) * count + k for k in range(count))]
        return self.mesh(name, vertices, faces, material, parent, smooth)

    def cylinder(self, name, radius, height, at, material=None, parent=None, top=None, sides=32, turn=(0, 0, 0)):
        bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=radius, radius2=radius if top is None else top, depth=height, location=at, rotation=[math.radians(angle) for angle in turn])
        made = self.place(bpy.context.object, name, material, parent)
        for face in made.data.polygons:
            face.use_smooth = len(face.vertices) == 4
        return made

    def ball(self, name, radius, at, material=None, parent=None, scale=(1, 1, 1)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=at, segments=32, ring_count=16)
        made = self.place(bpy.context.object, name, material, parent)
        made.scale = scale
        made.data.polygons.foreach_set('use_smooth', [True] * len(made.data.polygons))
        return made

    def ground(self, name, size, height, material=None, parent=None, steps=96):
        """Land over size (x, y), its height in metres given by height(x, y): a valley, a hill, a shore."""
        across, along = size
        spots = [((i / steps - 0.5) * across, (j / steps - 0.5) * along) for j in range(steps + 1) for i in range(steps + 1)]
        row = steps + 1
        faces = [(j * row + i, j * row + i + 1, (j + 1) * row + i + 1, (j + 1) * row + i) for j in range(steps) for i in range(steps)]
        return self.mesh(name, [(x, y, height(x, y)) for x, y in spots], faces, material, parent, smooth=True)

    def path(self, name, points, radius, material=None, parent=None, flat=1.0):
        """A tube along points, which `grow` draws from its start: a stream, a route, a cable."""
        data = bpy.data.curves.new(name, 'CURVE')
        data.dimensions = '3D'
        data.bevel_depth, data.bevel_resolution, data.use_fill_caps = radius, 6, True
        line = data.splines.new('NURBS')
        line.points.add(len(points) - 1)
        for spot, (x, y, z) in zip(line.points, points):
            spot.co = (x, y, z / flat, 1)
        line.use_endpoint_u, line.order_u, line.resolution_u = True, 3, 12
        made = self.link(name, data, material, parent)
        made.scale.z = flat
        return made

    def arrow(self, name, start, end, material=None, parent=None, radius=0.08):
        start, end = Vector(start), Vector(end)
        way = end - start
        made = self.group(name, start, parent)
        made.rotation_mode = 'QUATERNION'
        made.rotation_quaternion = way.to_track_quat('Z', 'Y')
        made.rotation_mode = 'XYZ'
        head = min(way.length * 0.35, radius * 6)
        shaft = self.cylinder(f'{name} haste', radius, way.length - head, (0, 0, (way.length - head) / 2), material, made)
        tip = self.cylinder(f'{name} ponta', radius * 2.6, head, (0, 0, way.length - head / 2), material, made, top=0)
        shaft.visible_shadow = tip.visible_shadow = False
        return made

    def person(self, name, at, material=None, parent=None, height=1.7):
        """A plain figure with no face: it shows how many and where, never who."""
        made = self.group(name, at, parent)
        for side in (-1, 1):
            self.cylinder(f'{name} perna {side}', 0.075, height * 0.47, (0, side * 0.09, height * 0.235), material, made, sides=10)
            self.cylinder(f'{name} braco {side}', 0.05, height * 0.36, (0, side * 0.25, height * 0.62), material, made, sides=10, turn=(side * 8, 0, 0))
        self.ball(f'{name} tronco', 1, (0, 0, height * 0.64), material, made, scale=(0.14, 0.22, height * 0.2))
        self.ball(f'{name} cabeca', 0.11, (0, 0, height * 0.93), material, made)
        made.rotation_euler.z = self.random.uniform(-math.pi, math.pi)
        return made

    def water(self, name, size, material=None, waves=0.4, level=0.0, seconds=60):
        """Open water, `size` metres wide, whose waves move for as long as any shot lasts."""
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, level))
        made = self.place(bpy.context.object, name, material or self.material('agua', '#0B1C26', rough=0.1))
        tiles = max(1, round(size / 60))
        sea = made.modifiers.new('ondas', 'OCEAN')
        sea.geometry_mode, sea.resolution, sea.spatial_size = 'GENERATE', 12, 60
        sea.repeat_x = sea.repeat_y = tiles
        sea.wave_scale, sea.choppiness, sea.wind_velocity = waves, 1.0, 8
        made.location = (-(tiles - 1) * 30, -(tiles - 1) * 30, level) if tiles > 1 else (0, 0, level)
        for second in (0, seconds):
            sea.time = 1 + second
            sea.keyframe_insert('time', frame=self.frame(second))
        return made

    def typeface(self):
        file = self.request.get('fonte')
        if not file:
            raise SystemExit('the Kit has no typeface file, so no word is drawn in the scene: write it in the framing file (rotulo)')
        return bpy.data.fonts.load(file, check_existing=True)

    def label(self, name, text, at, size=0.6, color='texto', parent=None):
        """A few words on a plate, in the Kit's typeface, always turned to the camera. Call it after camera()."""
        data = bpy.data.curves.new(name, 'FONT')
        data.font = self.typeface()
        data.body, data.size, data.align_x, data.align_y = text, size, 'CENTER', 'CENTER'
        made = self.link(name, data, self.material(f'texto {color}', color, rough=1, glow=1.0), parent)
        made.location = at
        turned = made.constraints.new('COPY_ROTATION')
        turned.target = self.scene.camera
        bpy.context.view_layer.update()
        wide, high = made.dimensions.x + size * 0.7, size * 1.35
        plate = self.mesh(f'{name} fundo', [(sx * wide / 2, sy * high / 2, 0) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], self.material('placa', 'fundo', rough=1), made)
        plate.location.z = -size * 0.05
        made.visible_shadow = plate.visible_shadow = False
        return made

    # -- light and camera ---------------------------------------------------------------------

    def look(self, name, turn=35, **changes):
        """The light and the sky: dia, nublado, entardecer, noite, or estudio (the Kit's background). The
        sun comes from behind the camera's right at turn 35, from its left at -35, for a camera at y < 0;
        `changes` replaces values of LOOKS: height (degrees), energy, strength, sun, exposure."""
        chosen = {**LOOKS[name], **changes}
        world = bpy.data.worlds.get('ceu') or bpy.data.worlds.new('ceu')
        self.scene.world = world
        if world.node_tree is None:
            world.use_nodes = True
        sky = next(node for node in world.node_tree.nodes if node.type == 'BACKGROUND')
        sky.inputs[0].default_value = (*self.color(chosen['sky'] or 'fundo'), 1)
        sky.inputs[1].default_value = chosen['strength']
        if chosen['air']:
            self.physical_sky(world.node_tree, sky, chosen, turn)
        old = bpy.data.objects.get('sol')
        if old:
            bpy.data.objects.remove(old)
        data = bpy.data.lights.new('sol', 'SUN')
        data.color, data.energy, data.angle = self.color(chosen['sun']), chosen['energy'], chosen.get('soft', 0.02)
        sun = self.link('sol', data)
        sun.rotation_euler = (math.radians(90 - chosen['height']), 0, math.radians(turn))
        self.scene.view_settings.exposure = chosen['exposure']
        return sun

    def physical_sky(self, tree, background, chosen, turn):
        air = tree.nodes.new('ShaderNodeTexSky')
        kinds = [item.identifier for item in air.bl_rna.properties['sky_type'].enum_items]
        air.sky_type = next(kind for kind in ('MULTIPLE_SCATTERING', 'NISHITA', kinds[0]) if kind in kinds)
        for name, value in (('sun_disc', False), ('sun_elevation', math.radians(chosen['height'])), ('sun_rotation', math.radians(180 - turn))):
            if hasattr(air, name):
                setattr(air, name, value)
        tree.links.new(air.outputs[0], background.inputs[0])

    def mist(self, density=0.0005, height=250, size=5000, color='#C9D3DA'):
        """Air that thickens with distance: what tells the eye that a thing is far and large."""
        made = self.box('neblina', (size, size, height), (0, 0, height / 2 - 40), bevel=0)
        air = bpy.data.materials.new('neblina')
        if air.node_tree is None:
            air.use_nodes = True
        tree = air.node_tree
        for node in [node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED']:
            tree.nodes.remove(node)
        fog = tree.nodes.new('ShaderNodeVolumeScatter')
        fog.inputs['Color'].default_value = (*self.color(color), 1)
        fog.inputs['Density'].default_value = density
        fog.inputs['Anisotropy'].default_value = 0.3
        tree.links.new(fog.outputs[0], next(node for node in tree.nodes if node.type == 'OUTPUT_MATERIAL').inputs['Volume'])
        made.data.materials.append(air)
        made.display_type = 'WIRE'
        return made

    def lamp(self, name, at, color='#FFC890', energy=200, parent=None, size=0.4):
        data = bpy.data.lights.new(name, 'POINT')
        data.color, data.energy, data.shadow_soft_size = self.color(color), energy, size
        made = self.link(name, data, parent=parent)
        made.location = at
        return made

    def softlight(self, name, at, to, size=6, energy=2000, color='#FFFFFF', spread=100):
        """A round lamp `size` metres wide at `at`, turned to `to`: light with soft edges that fades with distance.
        At night it is what gives water and foam a shape; the bare sky does not."""
        data = bpy.data.lights.new(name, 'AREA')
        data.shape, data.size, data.energy, data.color, data.spread = 'DISK', size, energy, self.color(color), math.radians(spread)
        made = self.link(name, data)
        made.location = at
        made.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        return made

    def camera(self, at, to, lens=40, end=None, end_to=None, blur=None):
        """The shot's camera at `at`, looking at `to`; with `end` it travels there over the shot. `blur`
        is the lens opening (2.8 blurs what is off the subject, 11 hardly does): for close views only."""
        data = bpy.data.cameras.new('camera')
        data.lens, data.clip_end = lens, 5000
        if self.request['altura'] > self.request['largura']:
            data.sensor_fit = 'HORIZONTAL'
        made = self.link('camera', data)
        aim = self.group('alvo da camera', to)
        follow = made.constraints.new('TRACK_TO')
        follow.target, follow.track_axis, follow.up_axis = aim, 'TRACK_NEGATIVE_Z', 'UP_Y'
        made.location = at
        if blur:
            data.dof.use_dof, data.dof.focus_object, data.dof.aperture_fstop = True, aim, blur
        self.scene.camera = made
        if end is not None:
            self.move(made, [(0, at), (self.segundos, end)])
        if end_to is not None:
            self.move(aim, [(0, to), (self.segundos, end_to)])
        return made

    # -- movement: every list is [(second, value), ...] -----------------------------------------

    def keys(self, target, name, moments, convert=lambda value: value):
        for second, value in moments:
            setattr(target, name, convert(value))
            target.keyframe_insert(name, frame=self.frame(second))

    def move(self, made, moments):
        self.keys(made, 'location', moments)

    def turn(self, made, moments):
        """Angles in degrees around x, y and z."""
        self.keys(made, 'rotation_euler', moments, lambda angles: [math.radians(angle) for angle in angles])

    def resize(self, made, moments):
        self.keys(made, 'scale', moments, lambda value: value if isinstance(value, (tuple, list)) else (value,) * 3)

    def grow(self, path, moments):
        """How much of a path is drawn, 0 to 1."""
        self.keys(path.data, 'bevel_factor_end', moments)

    def show(self, made, second):
        """Hides the object, and everything on it, until that second."""
        for item in (made, *made.children_recursive):
            self.keys(item, 'hide_render', [(0, True), (second, False)])

    def hide(self, made):
        for item in (made, *made.children_recursive):
            item.hide_render = True
