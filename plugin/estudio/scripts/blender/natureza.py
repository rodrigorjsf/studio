"""What makes a place look real: land with relief at every size, thousands of copies of a tree or a rock,
a picture painted from numbers, a mesh that changes shape over the shot, the sky and the air.

Everything here works on whole numpy arrays, so a million points take a moment.
"""
import math

import bpy
import numpy as np

from nos import Nos


def smooth(low, high, value):
    """0 below `low`, 1 above `high`, a soft step between them."""
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def field(seed, side=1024, rough=2.4):
    """A square of noise, 0 to 1, with patches at every size: `rough` 2 is sand, 3.4 is hills."""
    rng = np.random.default_rng(seed)
    down = np.fft.fftfreq(side)[:, None] * side
    across = np.fft.rfftfreq(side)[None, :] * side
    size = np.sqrt(down * down + across * across)
    size[0, 0] = 1
    made = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((side, side))) * size ** (-rough / 2), s=(side, side))
    return np.clip(0.5 + (made - made.mean()) / made.std() / 5, 0, 1).astype(np.float32)


def read(made, u, v):
    """The value of a field at u, v, which count in whole fields and go on for ever."""
    rows, cols = made.shape
    x, y = (u % 1) * cols, (v % 1) * rows
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    x0, y0, x1, y1 = x0 % cols, y0 % rows, (x0 + 1) % cols, (y0 + 1) % rows
    return (made[y0, x0] * (1 - fx) + made[y0, x1] * fx) * (1 - fy) + (made[y1, x0] * (1 - fx) + made[y1, x1] * fx) * fy


def beds(value, seed, thickness):
    """Layers of uneven tone, 0 to 1, along a value in metres: strata, planks, the rings of a tree."""
    tones = np.random.default_rng(seed).random(4096)
    at = value / thickness + 700
    k = np.floor(at).astype(int)
    blend = smooth(0.35, 0.65, at - k)
    return tones[k % 4096] * (1 - blend) + tones[(k + 1) % 4096] * blend


def shades(stops, tone):
    """The linear colour of each tone along a list of (r, g, b)."""
    stops = np.asarray(stops, np.float32)
    t = np.clip(tone, 0, 1) * (len(stops) - 1)
    k = np.minimum(t.astype(int), len(stops) - 2)
    part = (t - k)[..., None]
    return stops[k] * (1 - part) + stops[k + 1] * part


class Natureza:
    def sheet(self, name, points, material=None, soft=True):
        """A surface through a grid of points, an array (rows, columns, 3): land, a wall, a cut."""
        points = np.asarray(points, np.float32)
        rows, cols = points.shape[:2]
        k = np.arange(rows * cols).reshape(rows, cols)
        quads = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], axis=-1).reshape(-1, 4)
        data = bpy.data.meshes.new(name)
        data.vertices.add(rows * cols)
        data.vertices.foreach_set('co', points.ravel())
        data.loops.add(quads.size)
        data.loops.foreach_set('vertex_index', quads.ravel())
        data.polygons.add(len(quads))
        data.polygons.foreach_set('loop_start', np.arange(len(quads)) * 4)
        data.polygons.foreach_set('use_smooth', np.full(len(quads), soft))
        data.update()
        return self.link(name, data, material)

    def stages(self, made, forms):
        """Other shapes of a sheet, {name: points}, that `reshape` goes through in a shot."""
        made.shape_key_add(name='Basis')
        for name, points in forms.items():
            made.shape_key_add(name=str(name)).data.foreach_set('co', np.asarray(points, np.float32).ravel())

    def reshape(self, made, moments):
        """Takes a sheet from one of its stages to the next: [(second, stage name), ...] in order."""
        blocks = made.data.shape_keys.key_blocks
        for k, (second, name) in enumerate(moments):
            before = moments[k - 1][0] if k else None
            after = moments[k + 1][0] if k + 1 < len(moments) else None
            for at, value in ((before, 0), (second, 1), (after, 0)):
                if at is not None:
                    blocks[str(name)].value = value
                    blocks[str(name)].keyframe_insert('value', frame=self.frame(at))

    def alive(self, made, points_at):
        """A sheet whose points are worked out again for every frame by points_at(second): growth, a flood,
        a slide. Nothing pops and nothing flutters, because there are no stages to blend between."""
        made.cycles.use_deform_motion = False
        data = made.data

        def draw(scene, *_):
            points = points_at((scene.frame_current - 1) / self.fps)
            data.vertices.foreach_set('co', np.asarray(points, np.float32).ravel())
            data.update()

        bpy.app.handlers.frame_change_pre.append(draw)
        draw(self.scene)

    def scatter(self, name, spots, sizes, things, seed=1):
        """One copy of one of the things at each spot, (n, 3), scaled by its size and turned its own way.
        Fifty thousand trees cost the memory of one. The things themselves are hidden."""
        spots, sizes = np.asarray(spots, np.float64), np.asarray(sizes, np.float64)
        rng = np.random.default_rng(seed)
        which = rng.integers(0, len(things), len(spots))
        for k, thing in enumerate(things):
            thing.hide_render = True
            here, reach = spots[which == k], sizes[which == k][:, None] / math.sqrt(2)
            angle = rng.random(len(here)) * 2 * math.pi
            corners = np.stack([
                here + reach * np.stack([np.cos(angle + turn), np.sin(angle + turn), np.zeros(len(here))], -1)
                for turn in np.arange(4) * math.pi / 2
            ], 1)
            data = bpy.data.meshes.new(f'{name} {k}')
            data.from_pydata(corners.reshape(-1, 3).tolist(), [], np.arange(len(here) * 4).reshape(-1, 4).tolist())
            holder = self.link(f'{name} {k}', data)
            holder.instance_type, holder.use_instance_faces_scale, holder.show_instancer_for_render = 'FACES', True, False
            copy = thing.copy()
            copy.hide_render = False
            self.scene.collection.objects.link(copy)
            copy.parent = holder

    def leaves(self, name='copas', dark=(0.012, 0.027, 0.007), light=(0.105, 0.115, 0.030)):
        """The foliage of a wood seen from afar, each crown in its own green."""
        made = Nos(name)
        clump = made.noise(1.7, 6, made.node('ShaderNodeTexCoord', out=3))
        own = made.node('ShaderNodeObjectInfo').node.outputs['Random']
        tone = made.math('ADD', made.math('MULTIPLY', own, 0.62), made.math('MULTIPLY', clump, 0.38))
        between = [tuple(a + (b - a) * part for a, b in zip(dark, light)) for part in (0.18, 0.45)]
        colour = made.ramp(tone, [(0.15, dark), (0.42, between[0]), (0.68, between[1]), (0.90, light)])
        made.set(Base_Color=colour, Roughness=0.72, Specular_IOR_Level=0.25, Normal=made.bump(clump, 1.0, 1.3))
        return made.material

    def crowns(self, material=None, kinds=5, seed=5):
        """Lumpy tree crowns one metre in radius, no two alike, to scatter over a hill seen from afar."""
        material = material or self.leaves()
        rng = np.random.default_rng(seed)
        made = []
        for kind in range(kinds):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=1)
            crown = self.place(bpy.context.object, f'copa {kind}', material)
            points = np.empty(len(crown.data.vertices) * 3, np.float32)
            crown.data.vertices.foreach_get('co', points)
            points = points.reshape(-1, 3)
            lumps = rng.normal(size=(26, 3))
            lumps /= np.linalg.norm(lumps, axis=1)[:, None]
            lumps[:, 2] = np.abs(lumps[:, 2]) - 0.15
            near = np.max(points @ lumps.T, axis=1)
            size = 0.62 + 0.50 * np.clip((near - 0.72) / 0.28, 0, 1) ** 0.6 + rng.normal(0, 0.028, len(points))
            points *= size[:, None] * np.array([1, 1, 0.80 + 0.12 * (kind % 5)])
            points[:, 2] = np.where(points[:, 2] < 0, points[:, 2] * 0.55, points[:, 2]) + 0.95
            crown.data.vertices.foreach_set('co', points.ravel())
            crown.data.update()
            made.append(crown)
        return made

    def trees(self, material=None, kinds=6, seed=21, leaves=2600, tall=1.0):
        """Trees whose crown is one metre in radius, made of thousands of leaf cards around a dark heart, so
        light breaks up in them as in real foliage. For anything nearer than a kilometre; `crowns` beyond."""
        material = material or self.leaves('folhas')
        heart = self.material('miolo da copa', '#0B120A', rough=1)
        bark = self.material('tronco', '#4A4038', rough=0.95)
        rng = np.random.default_rng(seed)
        made = []
        for kind in range(kinds):
            lobes = int(rng.integers(7, 13))
            up = tall * rng.uniform(0.75, 1.25)
            spots = rng.normal(size=(lobes, 3)) * (0.40, 0.40, 0.34 * up) + (0, 0, 1.35 * up)
            reach = rng.uniform(0.34, 0.60, lobes)
            pick = rng.integers(0, lobes, leaves)
            way = rng.normal(size=(leaves, 3))
            way /= np.linalg.norm(way, axis=1)[:, None]
            way[:, 2] = np.where(way[:, 2] < -0.25, -way[:, 2], way[:, 2])
            at = spots[pick] + way * (reach[pick] * rng.uniform(0.80, 1.08, leaves))[:, None] * (1, 1, 0.82)
            lean = way + rng.normal(size=(leaves, 3)) * 0.55
            lean /= np.linalg.norm(lean, axis=1)[:, None]
            side = np.cross(lean, rng.normal(size=(leaves, 3)))
            side /= np.linalg.norm(side, axis=1)[:, None]
            other = np.cross(lean, side)
            size = rng.uniform(0.045, 0.095, leaves)[:, None]
            cards = np.stack([at + size * (a * side + b * other) for a, b in ((-1, -0.6), (1, -0.6), (0.7, 0.8), (-0.7, 0.8))], 1)
            points, faces, paints = [cards.reshape(-1, 3)], [np.arange(leaves * 4).reshape(-1, 4)], [np.zeros(leaves, int)]
            ring = np.arange(6) * math.pi / 3
            count = leaves * 4
            for spot, wide in zip(spots, reach * 0.74):   # the dark heart of each lobe, a rough octahedron
                eight = spot + wide * np.array([(1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 0.8), (0, 0, -0.8)])
                points.append(eight)
                faces.append(count + np.array([(a, (a + 1) % 4, top, top) for top in (4, 5) for a in range(4)]))
                paints.append(np.ones(8, int))
                count += 6
            low = np.stack([0.07 * np.cos(ring), 0.07 * np.sin(ring), 0 * ring - 0.3], -1)
            points += [low, low * (0.5, 0.5, 0) + (0, 0, 1.3 * up)]
            faces.append(count + np.array([(a, (a + 1) % 6, 6 + (a + 1) % 6, 6 + a) for a in range(6)]))
            paints.append(np.full(6, 2))
            data = bpy.data.meshes.new(f'arvore {kind}')
            quads = [tuple(dict.fromkeys(face)) for face in np.concatenate(faces).tolist()]
            data.from_pydata(np.concatenate(points).tolist(), [], quads)
            for paint in (material, heart, bark):
                data.materials.append(paint)
            data.polygons.foreach_set('material_index', np.concatenate(paints).astype(np.int32))
            data.update()
            made.append(self.link(f'arvore {kind}', data))
        return made

    def stones(self, material=None, kinds=4, seed=12):
        """Broken rocks about one metre in radius, to scatter."""
        material = material or self.material('pedra solta', '#8A7B6E', rough=0.85, surface='pedra', detail=0.3)
        rng = np.random.default_rng(seed)
        made = []
        for kind in range(kinds):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
            rock = self.place(bpy.context.object, f'pedra {kind}', material)
            for vertex in rock.data.vertices:
                vertex.co *= 0.72 + 0.45 * rng.random()
                vertex.co.z *= 0.7
            made.append(rock)
        return made

    def picture(self, name, pixels, colour=True):
        """An image from an array (rows from the bottom, columns, 3 or 4) of 0 to 1. `colour` takes linear
        RGB; without it the numbers are kept as they are, for masks and relief."""
        pixels = np.clip(np.asarray(pixels, np.float32), 0, 1)
        rows, cols, bands = pixels.shape
        if bands == 3:
            pixels = np.dstack([pixels, np.ones((rows, cols), np.float32)])
        made = bpy.data.images.new(name, cols, rows, alpha=True)
        made.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
        if colour:
            rgb = pixels[..., :3]
            pixels = np.dstack([np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055), pixels[..., 3]]).astype(np.float32)
        made.alpha_mode = 'CHANNEL_PACKED'
        made.pixels.foreach_set(pixels.ravel())
        made.pack()
        return made

    def dial(self, material, name, moments):
        """Moves a number that a material was given with Nos.dial: a level, a glow, a mix."""
        socket = bpy.data.materials[material].node_tree.nodes[name].outputs[0]
        for second, value in moments:
            socket.default_value = value
            socket.keyframe_insert('default_value', frame=self.frame(second))

    def clouds(self, cover=0.5, shade=(8.6, 8.3, 8.0)):
        """Thin clouds over the sky of `look`: cover 0 is a clear sky, 1 a covered one."""
        tree = self.scene.world.node_tree
        back = next(node for node in tree.nodes if node.type == 'BACKGROUND')
        puff = tree.nodes.new('ShaderNodeTexNoise')
        puff.inputs['Scale'].default_value, puff.inputs['Detail'].default_value, puff.inputs['Roughness'].default_value = 1.7, 9, 0.58
        flat = tree.nodes.new('ShaderNodeMapping')
        flat.inputs['Scale'].default_value = (2.2, 2.2, 13)
        tree.links.new(tree.nodes.new('ShaderNodeTexCoord').outputs['Generated'], flat.inputs[0])
        tree.links.new(flat.outputs[0], puff.inputs['Vector'])
        amount = tree.nodes.new('ShaderNodeMapRange')
        amount.inputs['From Min'].default_value, amount.inputs['From Max'].default_value = 0.72 - 0.5 * cover, 0.97 - 0.5 * cover
        tree.links.new(puff.outputs[0], amount.inputs['Value'])
        blend = tree.nodes.new('ShaderNodeMix')
        blend.data_type = 'RGBA'
        clear, white = [socket for socket in blend.inputs if socket.type == 'RGBA']
        tree.links.new(amount.outputs[0], blend.inputs['Factor'])
        if back.inputs[0].links:
            tree.links.new(back.inputs[0].links[0].from_socket, clear)
        else:
            clear.default_value = back.inputs[0].default_value
        white.default_value = (*shade, 1)
        tree.links.new(next(socket for socket in blend.outputs if socket.type == 'RGBA'), back.inputs[0])

    def air(self, far=7600, color='#CBD3DC', light=0.85, near=0):
        """The air between the camera and each thing: at `far` metres two thirds of a thing is lost in it, and
        nothing nearer than `near`, so that what stands close keeps its deep shadows.
        Call it last in modelo.py. It costs no time and no noise, which real mist (`mist`) does."""
        for material in bpy.data.materials:
            tree = material.node_tree
            output = tree and next((node for node in tree.nodes if node.type == 'OUTPUT_MATERIAL'), None)
            if not output or not output.inputs['Surface'].links or 'ar' in tree.nodes:
                continue
            nodes = Nos(material.name)
            source = output.inputs['Surface'].links[0].from_socket
            distance = nodes.node('ShaderNodeCameraData').node.outputs['View Distance']
            away = nodes.math('MAXIMUM', nodes.math('SUBTRACT', distance, near), 0)
            lost = nodes.math('SUBTRACT', 1, nodes.math('EXPONENT', nodes.math('DIVIDE', away, -far)))
            seen = nodes.math('MULTIPLY', lost, nodes.node('ShaderNodeLightPath'))
            glow = nodes.node('ShaderNodeEmission', into={0: (*self.color(color), 1), 1: light})
            blend = nodes.node('ShaderNodeMixShader', into={0: seen, 1: source, 2: glow})
            blend.node.name = 'ar'
            tree.links.new(blend, output.inputs['Surface'])
