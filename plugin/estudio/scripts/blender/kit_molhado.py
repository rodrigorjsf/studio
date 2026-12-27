"""Old wood and paint that get wet during a shot: boards with their seams and their wear, and the skin of water that
stays on any finish after a wave, darker, smoother and still running down.

The numbers are those of the boat of the first realista shot the studio approved.
"""
import bpy

from kit_mar import clock, straight
from nos import Nos


class Finish(Nos):
    """The nodes of one finish. Its patterns are read from a thing, so they never slide when it moves."""

    def __init__(self, palco, name, on=None):
        super().__init__(name)
        self.palco = palco
        coordinates = self.tree.nodes.new('ShaderNodeTexCoord')
        coordinates.object = on
        self.at = coordinates.outputs['Object']
        if on is not None:                                                      # in metres, whatever the scale of the thing
            bpy.context.view_layer.update()
            self.at = self.node('ShaderNodeVectorMath', operation='MULTIPLY', into={0: self.at, 1: tuple(abs(part) for part in on.matrix_world.to_scale())})

    def grain(self, size, octaves=5, stretch=None, rough=0.6, where=None):
        where = where or self.at
        if stretch:
            where = self.node('ShaderNodeMapping', into={'Vector': where, 'Scale': stretch})
        return self.noise(size, octaves, where, rough)

    def rgb(self, value):
        made = self.tree.nodes.new('ShaderNodeRGB')
        made.outputs[0].default_value = (*self.palco.color(value), 1)
        return made.outputs[0]

    def shaded(self, colour, by):
        made = self.node('ShaderNodeVectorMath', operation='SCALE', into={0: colour}).node
        self.feed(made.inputs['Scale'], by)
        return made.outputs[0]

    def soft(self, value, low, high):
        return self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', into={'Value': value, 'From Min': low, 'From Max': high, 'To Min': 0.0, 'To Max': 1.0})

    def given(self, name):
        """What the finish already has in one input of its shader: what feeds it, or its value."""
        socket = self.shader.inputs[name]
        if socket.links:
            return socket.links[0].from_socket
        value = socket.default_value
        return value if isinstance(value, float) else tuple(value)

    def worn(self, colour, much, dirt, bare, upright):
        """Old paint: grey dirt, streaks that run down, chips where the wood shows."""
        broad = self.grain(1.7, 7)
        runs = self.grain(0.42, 7, (9.0, 9.0, 0.34), 0.66) if upright else self.grain(0.55, 6, (3.4, 3.4, 0.42))
        chips = self.grain(0.42, 8, (0.55, 0.55, 2.4), 0.68)
        tone = self.shaded(colour, self.range(broad, 0.30, 0.70, 1 - 0.17 * much, 1.05))
        tone = self.mix(self.range(runs, 0.54, 0.76, 0.0, 0.50 * much), tone, self.rgb(dirt))
        return self.mix(self.range(chips, 0.645, 0.70, 0.0, 0.85 * much), tone, self.rgb(bare))


class KitDoMolhado:
    def boards(self, name, color, width=0.15, upright=False, worn=1.0, on=None, dirt='#7E7564', bare='#5F574B'):
        """A finish of painted boards `width` metres wide, seams, dirt and chips included: a deck, or a wall with
        `upright`. `worn` 0 is new paint. `on` is the thing whose axes the boards follow, when several share them."""
        found = bpy.data.materials.get(name)
        if found:
            return found
        t = Finish(self, name, on)
        x, y, _ = t.axes(t.at)
        part = t.math('FRACT', t.math('DIVIDE', t.math('ADD', x, y) if upright else y, width))
        seam = t.range(t.math('MINIMUM', part, t.math('SUBTRACT', 1.0, part)), 0.0, 0.10, 1.0, 0.0)
        tone = t.shaded(t.worn(t.rgb(color), worn, dirt, bare, upright), t.range(seam, 0, 1, 1.0, 0.68))
        t.set(Base_Color=tone, Roughness=0.62, Specular_IOR_Level=0.3, Normal=t.bump(seam, 0.6, -0.008, t.bump(t.grain(0.05, 4), 0.5, 0.004)))
        return t.material

    def wet(self, name, on, moments, line=(0.4, 1.1), above=1.0, upright=False):
        """A finish that gets wet, by its name. `moments` say how wet, [(second, 0 to 1), ...]. The water covers all
        that is under a line, whose height in metres along the z of `on` goes from line[0] dry to line[1] at 1, and over it
        a film spreads in patches, on `above` of the surface at most. `upright` is a wall: its water runs in threads."""
        if bpy.data.materials.get(name) is None:
            raise SystemExit(f'there is no material {name!r} to wet')
        t = Finish(self, name, on)
        if 'molha' in t.tree.nodes:
            raise SystemExit(f'{name!r} is already wet: give all its moments in one call')
        colour, rough = t.given('Base Color'), t.given('Roughness')
        colour = colour if hasattr(colour, 'is_output') else colour[:3]
        _, _, z = t.axes(t.at)
        wets, runs = t.dial('molha'), clock(self, t, 'corre', 0.55)                             # it runs down at 0.55 m/s
        level = t.math('ADD', line[0], t.math('MULTIPLY', wets, line[1] - line[0]))
        level = t.math('ADD', level, t.math('ADD', t.range(t.grain(0.36, 4, (1.8, 1.8, 0.30), 0.5), 0.3, 0.7, -0.15, 0.15), t.range(t.grain(1.7, 3), 0.3, 0.7, -0.34, 0.34)))
        under = t.math('SUBTRACT', level, z)
        covered = t.math('MULTIPLY', t.soft(under, -0.08, 0.24), t.math('GREATER_THAN', wets, 0.0))
        stretch, patch = ((1.5, 1.5, 0.16), 0.55) if upright else ((1.0, 0.8, 1.0), 0.95)
        lacks = t.math('SUBTRACT', t.math('MULTIPLY', wets, above), t.range(t.grain(patch, 6, stretch, 0.62), 0.30, 0.70, 0.05, 0.92))
        water = t.math('MAXIMUM', covered, t.soft(lacks, 0.0, 0.45 if upright else 0.38))
        # threads of water that run down the walls and across the decks
        down = t.node('ShaderNodeCombineXYZ', into={'X': 0.0, 'Y': t.math('MULTIPLY', runs, 0.35), 'Z': runs})
        going = t.node('ShaderNodeVectorMath', operation='ADD', into={0: t.at, 1: down})
        skin = t.bump(t.grain(0.10, 4, (1.0, 0.45, 0.16), 0.6, going), t.math('MULTIPLY', water, 0.22 if upright else 0.60), 0.012, t.bump(t.grain(0.32, 3), 0.35, 0.02))
        # soaked where the water was, a little darker under the film alone
        soaked = t.range(covered, 0, 1, 1.0, t.range(t.soft(under, 0.0, 1.30), 0, 1, 0.86, 0.55) if upright else 0.66)
        t.set(Base_Color=t.shaded(t.shaded(colour, soaked), t.range(water, 0, 1, 1.0, 0.82 if upright else 0.60)), Roughness=t.range(water, 0, 1, rough, 0.34),
              Coat_Weight=water, Coat_Roughness=t.range(t.grain(0.5, 4), 0.3, 0.7, 0.035, 0.10), Coat_IOR=1.36, Coat_Normal=skin)
        self.dial(name, 'molha', moments)
        straight(t.tree)
        return t.material
