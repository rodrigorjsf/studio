"""What a 3D shot is made of, in numbers: the lens, the camera and the light at the moments the studio
asks for, and which part of the picture each highlighted object covers. Run by `animar.py` before it
draws, so a shot is compared with the standards of the project without anybody reading its script.
"""
import math

import bpy

from palco import to_hex

MOST_LAYERS = 8
STEP_THROUGH = 0.001
BACKGROUND, FRONT, BEHIND = '0', '1', '2'


def degrees_between(one, other):
    return abs((one - other + 180) % 360 - 180)


def azimuth_of(vector):
    return math.degrees(math.atan2(vector.y, vector.x))


def aim_of(camera):
    """The point the camera looks at: the target of its constraint, or what is in the middle of the
    picture when it has none."""
    for constraint in camera.constraints:
        if constraint.type in ('TRACK_TO', 'DAMPED_TRACK', 'LOCKED_TRACK') and constraint.target:
            return constraint.target.matrix_world.translation.copy()
    forward = -camera.matrix_world.to_3x3().col[2].normalized()
    found, place, *_ = bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(), camera.matrix_world.translation, forward)
    return place if found else None


def strongest_sun(scene):
    suns = [item for item in scene.objects if item.type == 'LIGHT' and item.data.type == 'SUN' and not item.hide_render]
    return max(suns, key=lambda sun: sun.data.energy, default=None)


def camera_at(scene, frame):
    scene.frame_set(frame)
    camera = scene.camera
    place, aim = camera.matrix_world.translation.copy(), aim_of(camera)
    values = {'quadro': frame, 'lente': camera.data.lens, 'posicao': list(place)}
    if aim is None or (place - aim).length == 0:
        return values
    back = place - aim
    values['distancia'] = back.length
    values['altura'] = math.degrees(math.asin(max(-1.0, min(1.0, back.z / back.length))))
    sun = strongest_sun(scene)
    if sun and math.hypot(back.x, back.y) > 0:
        values['giro'] = degrees_between(azimuth_of(sun.matrix_world.to_3x3().col[2]), azimuth_of(back))
    return values


def sky_strength(scene):
    tree = scene.world.node_tree if scene.world else None
    backgrounds = [node for node in tree.nodes if node.type == 'BACKGROUND'] if tree else []
    return backgrounds[0].inputs['Strength'].default_value if len(backgrounds) == 1 and not backgrounds[0].inputs['Strength'].is_linked else None


def light_of(scene):
    sun = strongest_sun(scene)
    values = {'ceu': sky_strength(scene), 'exposicao': scene.view_settings.exposure}
    if sun:
        towards = sun.matrix_world.to_3x3().col[2].normalized()
        values['sol'] = {
            'energia': sun.data.energy, 'altura': math.degrees(math.asin(max(-1.0, min(1.0, towards.z)))), 'disco': math.degrees(sun.data.angle), 'cor': to_hex(sun.data.color),
        }
    return values


def is_seen_through(item):
    return item.hide_render or not item.visible_camera or item.display_type in ('WIRE', 'BOUNDS')


def first_seen(scene, depsgraph, origin, direction):
    """The name of what the camera sees on that line, through what is not drawn."""
    for _ in range(MOST_LAYERS):
        found, place, _, _, item, _ = scene.ray_cast(depsgraph, origin, direction)
        if not found:
            return None
        if not is_seen_through(item):
            return item.original.name if item.original else item.name
        origin = place + direction * STEP_THROUGH
    return None


def lines_of(scene, camera, wide, high):
    """The line of sight through the middle of each cell of a grid over the picture, from the top left."""
    top_right, _, bottom_left, top_left = camera.data.view_frame(scene=scene)
    matrix, turn = camera.matrix_world, camera.matrix_world.to_3x3()
    is_flat = camera.data.type == 'ORTHO'
    for row in range(high):
        for column in range(wide):
            point = top_left + (top_right - top_left) * ((column + 0.5) / wide) + (bottom_left - top_left) * ((row + 0.5) / high)
            if is_flat:
                yield matrix @ point, -turn.col[2].normalized()
            else:
                yield matrix.translation, (turn @ point).normalized()


def names_under(palco, names):
    return {item.name for name in names for made in [palco.object(name)] for item in (made, *made.children_recursive)}


def mask_of(palco, wide, high, asked):
    """One character for each cell: the highlighted object, what it must stand out from, or neither."""
    scene = palco.scene
    scene.frame_set(asked['quadro'])
    front, behind = (names_under(palco, asked.get(part) or []) for part in ('objeto', 'contra'))
    if not front and not behind:
        return None
    depsgraph = bpy.context.evaluated_depsgraph_get()

    def cell(line):
        name = first_seen(scene, depsgraph, *line)
        return FRONT if name in front else BEHIND if name in behind else BACKGROUND

    return ''.join(cell(line) for line in lines_of(scene, scene.camera, wide, high))


def measured(palco, asked):
    """Every number of the shot the studio asked for (`medir` of the request)."""
    scene = palco.scene
    wide, high = asked['grade']
    return {
        'camera': [camera_at(scene, frame) for frame in asked['quadros']],
        'luz': light_of(scene),
        'mascaras': [mask_of(palco, wide, high, one) for one in asked['destaques']],
    }
