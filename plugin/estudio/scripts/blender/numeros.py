"""What a 3D shot is made of, in numbers: the lens, the camera and the light at the moments the studio
asks for, and which part of the picture each highlighted object covers. Run by `animar.py` before it
draws, so a shot is compared with the standards of the project without anybody reading its script.
"""
import math
import time

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

from palco import to_hex

MOST_LAYERS = 8
STEP_THROUGH = 0.001
BACKGROUND, FRONT, BEHIND = '0', '1', '2'
# A body whose own colour covers less than this shows what is behind it.
SEE_THROUGH = 0.6
# Every line of sight asks every copy that `scatter` made, so a hill of trees makes each one slow: the
# picture is then looked at in blocks of cells, as many as fit in the time.
MOST_SECONDS = 8.0
FIRST_LOOKS = 24
WIDEST_BLOCK = 8
# What a highlight is compared with is up to this many cells from it (RING_CELLS of animacao-medidas.mjs).
AROUND = 7
FEWEST_BEHIND = 8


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


def is_not_drawn(item):
    return item.hide_render or not item.visible_camera or item.display_type in ('WIRE', 'BOUNDS')


def is_clear(item):
    """Whether what is behind the object shows through it, by the Alpha of its materials."""
    covers = [
        node.inputs['Alpha'].default_value
        for slot in item.material_slots if slot.material and slot.material.node_tree
        for node in slot.material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED' and not node.inputs['Alpha'].is_linked
    ]
    return bool(covers) and max(covers) < SEE_THROUGH


def seen_on(scene, depsgraph, line, marks):
    """The mark of what the camera sees on that line, through what is not drawn. A clear body is looked
    through too, unless it is the highlight: with nothing marked behind it, its own mark counts."""
    origin, direction = line
    passed = BACKGROUND
    for _ in range(MOST_LAYERS):
        found, place, _, _, item, _ = scene.ray_cast(depsgraph, origin, direction)
        if not found:
            break
        if not is_not_drawn(item):
            mark = marks.get(item.original.name if item.original else item.name, BACKGROUND)
            if mark == FRONT or not is_clear(item):
                return passed if mark == BACKGROUND else mark
            passed = passed if mark == BACKGROUND else mark
        origin = place + direction * STEP_THROUGH
    return passed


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


def under(palco, names):
    return [item for name in names for made in [palco.object(name)] for item in (made, *made.children_recursive)]


def is_copied(item):
    """Whether what is drawn of an object is elsewhere than the object: copies on faces or by nodes."""
    return item.instance_type != 'NONE' or (item.parent and item.parent.instance_type != 'NONE') or any(change.type == 'NODES' for change in item.modifiers)


def cells_around(scene, depsgraph, item, wide, high):
    """The part of the grid an object is in, with what is beside it: left, top, right and bottom."""
    whole = (0, 0, wide, high)
    if is_copied(item):
        return whole
    made = item.evaluated_get(depsgraph)
    corners = [world_to_camera_view(scene, scene.camera, made.matrix_world @ Vector(corner)) for corner in made.bound_box]
    if min(corner.z for corner in corners) <= 0:
        return whole
    across, down = [corner.x * wide for corner in corners], [(1 - corner.y) * high for corner in corners]
    left, right = (max(0, min(wide, math.floor(end))) for end in (min(across) - AROUND, max(across) + AROUND + 1))
    top, bottom = (max(0, min(high, math.floor(end))) for end in (min(down) - AROUND, max(down) + AROUND + 1))
    return left, top, right, bottom


def block_for(cells, look):
    """How many cells wide a block must be for all of them to be looked at in time, or None."""
    if len(cells) <= FIRST_LOOKS:
        return 1
    started = time.perf_counter()
    for cell in cells[::len(cells) // FIRST_LOOKS]:
        look(cell)
    each = (time.perf_counter() - started) / len(cells[::len(cells) // FIRST_LOOKS])
    block = max(1, math.ceil(math.sqrt(each * len(cells) / MOST_SECONDS)))
    return block if block <= WIDEST_BLOCK else None


def mask_of(palco, wide, high, asked):
    """One character for each cell: the highlighted object, what it must stand out from, or neither. None
    when no object is asked for, or when the scene has too many copies to look through."""
    scene = palco.scene
    scene.frame_set(asked['quadro'])
    front, behind = (under(palco, asked.get(part) or []) for part in ('objeto', 'contra'))
    if not front and not behind:
        return None
    depsgraph = bpy.context.evaluated_depsgraph_get()
    marks = {item.name: BEHIND for item in behind} | {item.name: FRONT for item in front}
    lines = list(lines_of(scene, scene.camera, wide, high))
    seen = [None] * (wide * high)

    def look(cell):
        return seen_on(scene, depsgraph, lines[cell], marks)

    def look_around(items, wanted):
        """Whether the parts of the picture these objects are in could be looked at, and well enough to say
        that none of them is seen."""
        parts = {cells_around(scene, depsgraph, item, wide, high) for item in items if item.type != 'EMPTY'}
        inside = {row * wide + column for left, top, right, bottom in parts for row in range(top, bottom) for column in range(left, right)}
        block = block_for(sorted(cell for cell in inside if seen[cell] is None), look)
        if block is None:
            return False
        for left, top, right, bottom in parts:
            for row in range(top, bottom, block):
                for column in range(left, right, block):
                    cells = [r * wide + c for r in range(row, min(row + block, bottom)) for c in range(column, min(column + block, right)) if seen[r * wide + c] is None]
                    mark = look(cells[len(cells) // 2]) if cells else None
                    for cell in cells:
                        seen[cell] = mark
        return block == 1 or wanted in seen

    if front and not look_around(front, FRONT):
        return None
    if behind and seen.count(BEHIND) < FEWEST_BEHIND and not look_around(behind, BEHIND):
        return None
    return ''.join(mark or BACKGROUND for mark in seen)


def measured(palco, asked):
    """Every number of the shot the studio asked for (`medir` of the request)."""
    scene = palco.scene
    wide, high = asked['grade']
    masks = [mask_of(palco, wide, high, one) for one in asked['destaques']]
    lost = [name for one, mask in zip(asked['destaques'], masks) if mask is None for name in (*one['objeto'], *one['contra'])]
    return {
        'camera': [camera_at(scene, frame) for frame in asked['quadros']],
        'luz': light_of(scene),
        'mascaras': masks,
        **({'semMascara': f'there are too many copies in the scene to look for {", ".join(lost)} in time'} if lost else {}),
    }
