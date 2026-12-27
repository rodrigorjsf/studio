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
from numeros import measured  # noqa: E402
from palco import Palco  # noqa: E402
from placa import usar_placa  # noqa: E402


def say(**event):
    print('ESTUDIO ' + json.dumps(event, ensure_ascii=True), flush=True)


def entry_point(script, name):
    function = runpy.run_path(script).get(name)
    if not callable(function):
        raise SystemExit(f'{os.path.basename(script)} must define {name}(palco)')
    return function


def stop_when_abandoned(request_file):
    """Ends the render when the studio's process is gone: its request file goes with it, and a Blender
    left alone would hold the graphics card until the last frame."""
    def check(*_):
        if not os.path.exists(request_file):
            os._exit(1)
    bpy.app.handlers.render_post.append(check)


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


def set_samples(scene, motor, samples):
    if motor == 'cycles':
        scene.cycles.samples = samples
    else:
        scene.eevee.taa_render_samples = samples


def set_size(scene, half):
    """Half the size draws the movement in a quarter of the time; the whole size is the clip's."""
    render = scene.render
    render.resolution_percentage = 50 if half else 100
    render.use_motion_blur = not half
    if hasattr(scene.eevee, 'use_raytracing'):
        scene.eevee.use_raytracing = not half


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
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.use_denoising = True
        if card and 'OPTIX' in card:
            scene.cycles.denoiser = 'OPTIX'
        render.use_persistent_data = True
    else:
        # EEVEE has no processor to fall back to: it always draws on the card.
        render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else 'BLENDER_EEVEE'
        card = usar_placa(scene)
    say(evento='placa', motor=request['motor'], placa=card)
    set_samples(scene, request['motor'], request['amostras'])
    set_size(scene, request['meia'])
    render.motion_blur_shutter = 0.35
    render.resolution_x, render.resolution_y = request['largura'], request['altura']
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


def draw_still(frame, file):
    scene = bpy.context.scene
    scene.frame_set(frame)
    if os.path.exists(file):
        os.remove(file)
    scene.render.filepath = file
    bpy.ops.render.render(write_still=True)


def draw_stills(shot):
    for frame, file in shot['soltos']:
        draw_still(frame, file)
    return len(shot['soltos'])


def draw_frames(shot):
    """The whole movement, or the stretch of it that was asked, one frame in every `passo`."""
    scene = bpy.context.scene
    part = shot.get('trecho') or {'de': 1, 'ate': shot['quadros'], 'passo': 1}
    scene.frame_start, scene.frame_end, scene.frame_step = part['de'], part['ate'], part['passo']
    folder = shot['pasta']
    os.makedirs(folder, exist_ok=True)
    kept = sorted(name for name in os.listdir(folder) if name.endswith('.png'))
    if kept:
        os.remove(os.path.join(folder, kept[-1]))  # a stopped render may have cut the last one short
    scene.render.filepath = os.path.join(folder, '####')
    bpy.ops.render.render(animation=True)
    return len(range(part['de'], part['ate'] + 1, part['passo'])) - max(0, len(kept) - 1)


def draw_whole_frame(request, whole):
    """One frame of a draft as the clip will have it: half the size hides what a viewer sees."""
    started = time.time()
    set_samples(bpy.context.scene, request['motor'], whole['amostras'])
    set_size(bpy.context.scene, False)
    draw_still(whole['quadro'], whole['arquivo'])
    return round(time.time() - started, 2)


def say_numbers(palco, asked):
    """The numbers of the shot, before it is drawn. A highlight that names no object of the model stops here,
    before the minutes of the render; a scene that cannot be measured is drawn all the same."""
    try:
        say(evento='numeros', **measured(palco, asked))
    except Exception as problem:  # noqa: BLE001
        say(evento='sem-numeros', motivo=f'{type(problem).__name__}: {problem}')


def draw_shot(request, request_file):
    shot = request['cena']
    started = time.time()
    bpy.ops.wm.open_mainfile(filepath=request['blend'], load_ui=False)
    stop_when_abandoned(request_file)
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, shot['quadros']
    # the shape of the picture is known before the shot is built, which may lay things only where the camera sees
    scene.render.fps, scene.render.resolution_x, scene.render.resolution_y = request['fps'], request['largura'], request['altura']
    palco = Palco(request, shot)
    entry_point(shot['roteiro'], 'animar')(palco)
    if scene.camera is None:
        raise SystemExit(f'cena {shot["cena"]} has no camera: call palco.camera(...)')
    set_renderer(request)
    if request.get('medir'):
        say_numbers(palco, request['medir'])
    ready = time.time()
    drawn = (draw_stills if shot.get('soltos') else draw_frames)(shot)
    each = round((time.time() - ready) / max(1, drawn), 2)
    whole = draw_whole_frame(request, shot['inteiro']) if shot.get('inteiro') else None
    say(evento='cena', segundos=round(time.time() - started, 1), segundosPorQuadro=each, segundosDoInteiro=whole)


def main():
    request_file = sys.argv[sys.argv.index('--') + 1]
    with open(request_file, encoding='utf-8') as file:
        request = json.load(file)
    # A model may keep helpers beside it, and its shots read them too.
    sys.path.insert(0, os.path.dirname(request['modelo']))
    build_model(request)
    draw_shot(request, request_file)
    say(evento='fim')


main()
