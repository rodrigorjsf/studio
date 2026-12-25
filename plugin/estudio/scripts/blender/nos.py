"""The nodes of a material in a few words, for the surfaces palco.material does not have."""
import bpy


class Nos:
    """Short names for the nodes of one material: noise, ramps, mixes and relief, made in one line each."""

    def __init__(self, name):
        self.material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        if self.material.node_tree is None:
            self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.shader = next(node for node in self.tree.nodes if node.type == 'BSDF_PRINCIPLED')

    def node(self, kind, out=0, into=None, **settings):
        made = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(made, key, value)
        for key, value in (into or {}).items():
            self.feed(made.inputs[key], value)
        return made.outputs[out]

    def feed(self, socket, value):
        if hasattr(value, 'is_output'):
            self.tree.links.new(value, socket)
        else:
            if socket.type == 'RGBA' and len(value) == 3:
                value = (*value, 1)
            socket.default_value = value

    def set(self, **values):
        """The inputs of the Principled shader, with _ for the spaces: Base_Color, Roughness, Normal."""
        for key, value in values.items():
            self.feed(self.shader.inputs[key.replace('_', ' ')], value)

    def math(self, operation, a, b=0.0, clamp=False):
        made = self.tree.nodes.new('ShaderNodeMath')
        made.operation, made.use_clamp = operation, clamp
        self.feed(made.inputs[0], a)
        self.feed(made.inputs[1], b)
        return made.outputs[0]

    def range(self, value, low, high, to_low=0.0, to_high=1.0):
        return self.node('ShaderNodeMapRange', into={'Value': value, 'From Min': low, 'From Max': high, 'To Min': to_low, 'To Max': to_high})

    def position(self):
        """Where each point is in the world, in metres: patterns read there do not slide when a thing grows."""
        return self.node('ShaderNodeNewGeometry')

    def axes(self, vector=None):
        """The x, y and z of a vector, the position when none is given."""
        split = self.node('ShaderNodeSeparateXYZ', into={'Vector': vector or self.position()}).node
        return split.outputs['X'], split.outputs['Y'], split.outputs['Z']

    def dial(self, name, value=0.0):
        """A number a shot can move with palco.dial(material, name, moments)."""
        made = self.tree.nodes.new('ShaderNodeValue')
        made.name = made.label = name
        made.outputs[0].default_value = value
        return made.outputs[0]

    def noise(self, size, octaves=6, where=None, rough=0.6):
        """Uneven patches of about `size` metres, 0 to 1 around 0.5."""
        where = where or self.position()
        return self.node('ShaderNodeTexNoise', into={'Vector': where, 'Scale': 1 / size, 'Detail': octaves, 'Roughness': rough})

    def ramp(self, value, stops):
        """Colours along a value: [(position 0 to 1, (r, g, b) linear), ...]."""
        made = self.tree.nodes.new('ShaderNodeValToRGB')
        elements = made.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (at, colour) in zip(elements, stops):
            element.position, element.color = at, (*colour, 1)
        self.feed(made.inputs[0], value)
        return made.outputs[0]

    def mix(self, factor, a, b, kind='MIX'):
        made = self.tree.nodes.new('ShaderNodeMix')
        made.data_type, made.blend_type = 'RGBA', kind
        self.feed(made.inputs['Factor'], factor)
        for socket, value in zip([s for s in made.inputs if s.type == 'RGBA'], (a, b)):
            self.feed(socket, value)
        return next(s for s in made.outputs if s.type == 'RGBA')

    def bump(self, height, strength, distance, normal=None):
        """Relief in the light only, `distance` metres deep; pass another bump as `normal` to add to it."""
        into = {'Height': height, 'Strength': strength, 'Distance': distance}
        if normal is not None:
            into['Normal'] = normal
        return self.node('ShaderNodeBump', into=into)
