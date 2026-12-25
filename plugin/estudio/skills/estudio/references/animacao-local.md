# Local animations: the `animacao` shots, drawn with Blender

A Narrado Vídeo may show a mechanism instead of telling it: how a dam gives way, why a boat rolls over, which way the water came, how high a building was beside a person. That shot is `animacao`: a short 3D clip drawn by the Blender on her computer. It costs nothing, never touches Gemini, and is plainly an illustration, so nobody takes it for a photograph.

The **Motion designer** makes them. The studio never installs Blender: `animacao-local` says whether this computer has one (4.2 or newer), and where it does not, the Plano has no `animacao` shot.

## The files

Everything is in the Vídeo's `animacoes/` folder:

| File | What it is |
|---|---|
| `animacoes/<modelo>/modelo.py` | the object and its surroundings, built once by `montar(palco)`; `<modelo>` is the `modelo` of the shots in the Plano |
| `animacoes/<modelo>/cena-NN.py` | one shot, `NN` its number in the Plano with two digits: `animar(palco)` sets the camera and the moves |
| `animacoes/<modelo>/provas/` | the stills you look at before drawing the clip |
| `animacoes/NN_<modelo>.mp4` | the clip of the shot, muted, 1920 x 1080 (1080 x 1920 in a Short), 30 frames a second |
| `animacoes/animacoes.json` | which clip was drawn from which scripts; written by `animar`, never by you |

**One model, many shots.** The model is built once and every shot opens the same one, so the object is identical in every scene and a new shot costs only its own drawing. Build everything the shots need in `modelo.py`, name each part, and in a shot find a part by its name (`palco.object('casco')`), move it, hide it or look at it from elsewhere. A Vídeo of 12 to 15 minutes needs one model, two at most.

## The stage

Both functions receive `palco`, the stage. Units are metres, z is up, the ground is at 0. Every time is in seconds from the start of the shot. You may also `import bpy` for what the stage lacks.

```python
# animacoes/barragem/modelo.py
def montar(palco):
    earth = palco.material('terra', '#7A5A3C', rough=0.95)
    fill = palco.material('rejeito', '#6B3A1E', rough=0.4)
    palco.ground('vale', (400, 300), lambda x, y: -0.03 * x + 0.002 * y * y, earth)
    palco.solid('dique', [(-20, 0), (20, 0), (4, 18), (-4, 18)], 120, (0, 0, 0), earth)
    palco.path('onda', [(12, 0, 2), (60, 6, -1), (180, -10, -5)], 9, fill, flat=0.4)
    palco.look('dia')

# animacoes/barragem/cena-12.py
def animar(palco):
    palco.camera((110, -120, 60), (0, 0, 8), lens=38, end=(95, -108, 52))
    breaks = palco.word(431)          # the second at which that word of palavras.json is said
    palco.grow(palco.object('onda'), [(0, 0), (breaks, 0), (palco.segundos, 1)])
    palco.label('nome', 'Dique', (0, 0, 24), size=4, color='destaque')
```

| Call | What it makes |
|---|---|
| `material(name, color, rough, metal, glow, alpha)` | a surface; `color` is `#RRGGBB` or a colour of the Kit by name (`fundo`, `primaria`, `destaque`, `texto`) |
| `box(name, size, at, material, parent)` | a block: a building, a wall, a deck |
| `solid(name, profile, width, at, material, parent)` | a side view `[(x, z), …]` given a width along y: a dam, a ramp, a slab in section |
| `loft(name, sections, material, parent)` | a skin over cross sections with the same number of points: a hull, a tunnel |
| `cylinder(name, radius, height, at, material, parent, top, sides, turn)`, `ball(name, radius, at, material, parent, scale)` | round shapes; `top=0` makes a cone |
| `ground(name, (x, y), height, material)` | land whose height is `height(x, y)`: a valley, a shore |
| `path(name, points, radius, material, parent, flat)` | a tube that `grow` draws from its start: a flow, a route, a cable |
| `water(name, size, material, waves, level)` | open water with moving waves |
| `person(name, at, material, parent, height)` | a plain figure with no face |
| `arrow(name, start, end, material, parent, radius)`, `label(name, text, at, size, color)` | a pointer, and a few words that always face the camera (call `camera` first) |
| `group(name, at, parent)` | an empty holder: move it and all its parts move |
| `look(name, turn)`, `lamp(name, at, color, energy, parent)` | the light: `dia`, `entardecer`, `noite`, `estudio` (the Kit's `fundo` behind), and a lamp |
| `camera(at, to, lens, end, end_to)` | the camera, travelling from `at` to `end` over the shot |
| `move`, `turn` (degrees), `resize`, `grow`, each `(object, [(second, value), …])`; `show(object, second)`, `hide(object)` | the moves |
| `word(indice)`, `palavras`, `segundos`, `random` | when a word is said, the words of the shot, its length, and a random generator that repeats |

## Drawing

```bash
"<node>" "<plugin>/scripts/estudio.mjs" animar "<estudio>" "<projeto>" "<nome do vídeo>" "<ffmpeg>" "<ffprobe>" '{"cenas": [12], "prova": true}'
```

1. **Stills first.** With `"prova": true` it draws the start, the middle and the end of each shot at half size into `provas/` (or give the seconds: `"prova": [0.5, 3.2]`). Open every one and hold it against the rules below. Fix the scripts and draw the stills again, up to four rounds.
2. **Then the clips**, without `prova`: `'{"cenas": [12, 31]}'`. Run it in the background: a shot of six seconds takes about two minutes on a computer with a graphics card, and several without one. It draws one shot after another and answers each one's `arquivo`. A shot whose scripts did not change is not drawn again (`reaproveitada`), a changed one gets a new name (`12_barco_v2.mp4`), and a run that stopped goes on from the frame where it was when you ask for it again.
3. Report each clip with the number of its shot: `{"12": "animacoes/12_barco.mp4"}`. The Diretor records it in the Plano.

It refuses, and nothing is drawn: `not-animacao-shot`, `script-not-found` (`arquivos`), `plano-not-approved`, `not-building`, `render-running` (another render of the Estúdio is running: wait for it, never stop it), `no-blender`, `old-blender`, `no-ffmpeg`. `blender-failed` carries Blender's own message: read it, fix the script, ask again. `clip-failed` names what is wrong with the clip.

## What makes one good

- **It shows what is being said, when it is said.** Start each move on its word with `word()`. A shot explains one thing; when the narration goes on to the next, the next shot does.
- **Quantities, order and position are the script's and the Dossiê's.** Three floors are three floors, the second tank arrives second, the water comes from the side the source says. A size the Dossiê does not give is a plausible one, and the shot never presents it as measured: no number on screen that the Dossiê does not hold.
- **It never claims to be a calculation.** A list, a crack or a flood path you drew shows the direction of the effect. The first `animacao` shot of a Vídeo carries the label `Reconstituição ilustrativa` through `rotulo` in `construcao/enquadramento.json`.
- **The part that matters stands out.** One accent colour (`destaque`) on the part the narration names, quiet colours on the rest. The subject fills at least half of the frame's height, with nothing cut off by accident and no label over it.
- **One slow camera move**, or none. Never a full turn around the object, never a jump inside a shot.
- **People are plain figures**, small, still or walking; never a fall, a body or a face. A shot of victims is not an animation.
- **Simple and finished beats detailed and rough.** Bevelled blocks with good light read well. Never let two shapes cross, float above the ground or flicker into each other: look for it in the stills.
