"""Puts the render on the graphics card of the computer, whatever Blender's own preferences say.

`animar.py` calls it in every run, because a Blender started clean reads none of her preferences.
The same code goes first in anything run through a Blender connector: paste this file and call
`usar_placa()`.
"""
import bpy

BACKENDS = ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL')


def cards_of(preferences, backend):
    try:
        preferences.compute_device_type = backend
    except TypeError:
        return []
    getattr(preferences, 'refresh_devices', preferences.get_devices)()
    return [device for device in preferences.devices if device.type == backend]


def usar_placa(scene=None):
    """Cycles draws on the card and never on the processor beside it. Answers the card, or None."""
    scene = scene or bpy.context.scene
    addon = bpy.context.preferences.addons.get('cycles')
    for backend in BACKENDS if addon else ():
        cards = cards_of(addon.preferences, backend)
        if cards:
            for device in addon.preferences.devices:
                device.use = device in cards
            scene.cycles.device = 'GPU'
            return f'{cards[0].name} ({backend})'
    if addon:
        addon.preferences.compute_device_type = 'NONE'
        scene.cycles.device = 'CPU'
    return None
