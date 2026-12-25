"""Draws the `animacao` shots of a Narrado Video. Run by `estudio.mjs animar`, never by hand:

    blender -b --factory-startup --offline-mode --python-exit-code 1 -P animar.py -- <pedido.json>

The model of a Video is built once, by `montar(palco)` of its `modelo.py`, and kept as a .blend
file. Every shot opens that file, so the object is the same one in every scene, and moves it with
`animar(palco)` of its own `cena-NN.py`. This file owns the frame, the clock and the renderer.
"""
import json
import os
import runpy
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from palco import Palco  # noqa: E402
from placa import usar_placa  # noqa: E402


def say(**event):
    print('ESTUDIO ' + json.dumps(event, ensure_ascii=True), flush=True)


def entry_point(script, name):
    function = runpy.run_path(script).get(name)
    if not callable(function):
        raise SystemExit(f'{os.path.basename(script)} must define {name}(palco)')
    return function


def build_model(request):
    if os.path.exists(request['blend']):
        return
    started = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    entry_point(request['modelo'], 'montar')(Palco(request))
    bpy.ops.wm.save_as_mainfile(filepath=request['blend'], compress=True)
    say(evento='modelo', segundos=round(time.time() - started, 1))


def keep_colours(scene):
    """Blender's own default view greys every colour; this one shows the Kit's as they are."""
    try:
        scene.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError:
        scene.view_settings.view_transform = 'Standard'


def set_renderer(request):
    scene = bpy.context.scene
    keep_colours(scene)
    render = scene.render
    engines = [item.identifier for item in render.bl_rna.properties['engine'].enum_items]
    if request['motor'] == 'cycles':
        render.engine = 'CYCLES'
        card = usar_placa(scene)
        if card is None and not request.get('processador'):
            say(evento='sem-placa')
            raise SystemExit('Cycles found no graphics card, and the processor would take hours')
        scene.cycles.samples = request['amostras']
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.use_denoising = True
        if card and 'OPTIX' in card:
            scene.cycles.denoiser = 'OPTIX'
        render.use_persistent_data = True
    else:
        # EEVEE has no processor to fall back to: it always draws on the card.
        render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else 'BLENDER_EEVEE'
        card = usar_placa(scene)
        scene.eevee.taa_render_samples = request['amostras']
        if hasattr(scene.eevee, 'use_raytracing'):
            scene.eevee.use_raytracing = not request['meia']
    say(evento='placa', motor=request['motor'], placa=card)
    render.use_motion_blur = not request['meia']
    render.motion_blur_shutter = 0.35
    render.resolution_x, render.resolution_y = request['largura'], request['altura']
    render.resolution_percentage = 50 if request['meia'] else 100
    render.fps = request['fps']
    render.use_overwrite = False
    render.use_placeholder = False
    render.film_transparent = False
    settings = render.image_settings
    if hasattr(settings, 'media_type'):
        settings.media_type = 'IMAGE'
    settings.file_format = 'PNG'
    settings.color_mode = 'RGB'
    settings.compression = 15


def draw_proof(shot):
    scene = bpy.context.scene
    for frame, file in shot['prova']:
        scene.frame_set(frame)
        if os.path.exists(file):
            os.remove(file)
        scene.render.filepath = file
        bpy.ops.render.render(write_still=True)
    return len(shot['prova'])


def draw_frames(shot):
    scene = bpy.context.scene
    folder = shot['pasta']
    os.makedirs(folder, exist_ok=True)
    kept = sorted(name for name in os.listdir(folder) if name.endswith('.png'))
    if kept:
        os.remove(os.path.join(folder, kept[-1]))  # a stopped render may have cut the last one short
    scene.render.filepath = os.path.join(folder, '####')
    bpy.ops.render.render(animation=True)
    return shot['quadros'] - max(0, len(kept) - 1)


def draw_shot(request, shot):
    started = time.time()
    bpy.ops.wm.open_mainfile(filepath=request['blend'], load_ui=False)
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, shot['quadros']
    scene.render.fps = request['fps']
    entry_point(shot['roteiro'], 'animar')(Palco(request, shot))
    if scene.camera is None:
        raise SystemExit(f'cena {shot["cena"]} has no camera: call palco.camera(...)')
    set_renderer(request)
    ready = time.time()
    drawn = (draw_proof if shot.get('prova') else draw_frames)(shot)
    now = time.time()
    say(evento='cena', cena=shot['cena'], segundos=round(now - started, 1), segundosPorQuadro=round((now - ready) / max(1, drawn), 2))


def main():
    with open(sys.argv[sys.argv.index('--') + 1], encoding='utf-8') as file:
        request = json.load(file)
    build_model(request)
    for shot in request['cenas']:
        draw_shot(request, shot)
    say(evento='fim')


main()
