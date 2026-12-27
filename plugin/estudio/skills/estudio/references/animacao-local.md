# Local animations: the `animacao` shots, drawn with Blender

A Narrado Vídeo may show a thing instead of telling it: how a dam gives way, why a boat rolls over, which way the water came, how high a building was beside a person. That shot is `animacao`: a short 3D clip drawn by the Blender on her computer. It costs nothing, never touches Gemini, and is plainly an illustration, so nobody takes it for a photograph.

The **Animador 3D** makes them, the **Crítico de 3D** judges them, and the studio's commands hold both to the order below. The studio never installs Blender: `animacao-local` says whether this computer has one (4.2 or newer), and where it does not, the Plano has no `animacao` shot. Any other 3D made for a Vídeo goes through the same rounds. The quick `maquete` of the template is another kind of shot, with its own manual ([desenho-e-maquete](desenho-e-maquete.md)).

## The two levels

The Plano says in `nivel` how far each shot is taken, beside its `modelo`, its `entende` and its `medidas`, each with its source.

| | `realista` | `explicativa` |
|---|---|---|
| What it is for | the main object or event of the Vídeo, in one shot: the check refuses a new Plano with two | a place, a height, a distance or an order made clear (`funcao` `situar` or `explicar`) |
| Engine | Cycles, always | EEVEE, or Cycles with `"motor": "cycles"`; the next drawing keeps the one the last had |
| Looks of the Crítico | `movimento`, `fatos` and `luz` | `fatos` alone |
| Executions | two judged drafts or more, then the clip from the approved draft's own files | one judged draft, then a new execution: its draft, which only the Animador 3D looks at, then the clip |
| Finish | the best picture this computer can draw | may be plain, when that lets the Vídeo have more of them |
| A wrong fact, measure or era | rejects | rejects |

A shot lasts at most 12 seconds.

## The rounds

`andamento-das-animacoes "<estudio>" "<projeto>" "<nome do vídeo>"` answers, for each `animacao` shot, what comes next in `proximoPasso`. Nobody has to remember it, and a build that stopped goes on from there:

| `proximoPasso` | What is done |
|---|---|
| `desenhar-rascunho` | the Animador 3D writes the ficha and the scripts and draws the first draft |
| `criticar-rascunho`, `criticar-clipe` | one Crítico de 3D for each look in `olhares`, on `arquivo`; each answer is recorded with `registrar-critica-3d` |
| `nova-execucao` | the Animador 3D works every point into a new execution and draws what `desenhar` says (`rascunho`, or `clipe` after a draft of the same scripts). `outraAbordagem`: two rounds brought no gain, so the approach changes and not the detail. `planoMudou`: the Plano changed the shot after its file was drawn: its time, its words, its `entende` or its `medidas` |
| `desenhar-clipe` | `animar` draws the clip from the same scripts, with the `amostras` the answer names when it names them. `ressalvas`: the points of finish that six rounds did not cure, said to her at the end |
| `receber` | `receber-imagens-geradas` writes `arquivo` into the Plano |
| `trocar-cena` | six rounds and the shot still says something false: it takes another look |
| `pronta` | nothing. `relato` has the weak points that stayed and what nobody could check |

A look that found nothing grave does not watch the next draft, since it would repeat itself; every look of the level watches the first draft and the clip of each execution. A clip rejected only for its grain is drawn again from the same scripts with more samples. A note of hers on a finished clip starts the count of the six rounds again.

## The files

Everything is in the Vídeo's `animacoes/` folder:

| File | What it is |
|---|---|
| `animacoes/<modelo>/modelo.py` | the object and its surroundings, built once by `montar(palco)`; `<modelo>` is the `modelo` of the shots in the Plano. Helpers and textures stay beside it, and are part of the model |
| `animacoes/<modelo>/cena-NN.py` | one shot, `NN` its number in the Plano with two digits: `animar(palco)` sets the camera and the moves |
| `animacoes/<modelo>/ficha-NN.md` | what the shot shows, from what sources, and the answers to the Crítico's points. No `.md` is part of the model, so writing in it leaves a judged draft as it was |
| `animacoes/<modelo>/conferencia.json` | the model held against the Dossiê, item by item ([below](#the-model-against-the-dossiê)). It is no part of the model either |
| `animacoes/<modelo>/numeros-NN.json` | the light and the framing of the shot, and what must stand out in it ([below](#the-numbers-of-a-shot)). No part of the model either |
| `animacoes/<modelo>/provas/` | the stills: `cena-NN-1.png` and on, drawn over at each request, and `cena-NN-inteira-<amostras>-1.png` at the size of the clip, so two trials stay side by side; the last rehearsal, `cena-NN-ensaio.mp4` and its sheet `.jpg` |
| `animacoes/<modelo>/rascunhos/cena-NN-rK/` | each draft: `clipe.mp4`, `folha.jpg` (12 moments), `quadro.png` (one frame at the size of the clip) and the scripts it came from |
| `animacoes/NN_<modelo>.mp4` | the clip of the shot, muted, 1920 x 1080 (1080 x 1920 in a Short), 30 frames a second |
| `animacoes/animacoes.json` | every still, rehearsal, draft, judgement and clip, with its measures, the time it took to draw, and the tokens and time of each persona; written by the commands, never by you |

**One model, many shots.** The model is built once and every shot opens the same one, so the object is identical in every scene and a new shot costs only its own drawing. Build everything the shots need in `modelo.py`, name each part, and in a shot find a part by its name (`palco.object('casco')`), move it, hide it or look at it from elsewhere. A Vídeo of 12 to 15 minutes needs one model, two at most.

## The stage

Both functions receive `palco`, the stage. Units are metres, z is up, the ground is at 0. Every time is in seconds from the start of the shot. You may also `import bpy` for what the stage lacks.

```python
# animacoes/barragem/modelo.py
def montar(palco):
    earth = palco.material('terra', '#7A5A3C', rough=0.95, surface='terra')
    fill = palco.material('rejeito', '#6B3A1E', rough=0.4, surface='lama')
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
| `material(name, color, rough, metal, glow, alpha, surface, detail)` | a surface; `color` is `#RRGGBB` or a colour of the Kit by name (`fundo`, `primaria`, `destaque`, `texto`). `surface` gives it the patches, relief and uneven shine of the real thing: `terra`, `areia`, `lama`, `grama`, `pedra`, `concreto`, `metal`, `pintura`, `madeira`; `detail` makes the pattern finer or coarser |
| `box(name, size, at, material, parent)` | a block: a building, a wall, a deck |
| `solid(name, profile, width, at, material, parent)` | a side view `[(x, z), …]` given a width along y: a dam, a ramp, a slab in section |
| `loft(name, sections, material, parent)`, `sheet(name, points, material)`, `mesh(name, vertices, faces, material)` | a skin over cross sections (a hull, a tunnel), a surface through a grid of points, any shape |
| `cylinder(name, radius, height, at, material, parent, top, sides, turn)`, `ball(name, radius, at, material, parent, scale)` | round shapes; `top=0` makes a cone |
| `ground(name, (x, y), height, material)` | land whose height is `height(x, y)`: a valley, a shore |
| `path(name, points, radius, material, parent, flat)` | a tube that `grow` draws from its start: a flow, a route, a cable |
| `water(name, size, material, waves, level)` | open water with moving waves |
| `trees()`, `crowns()`, `stones()`, `scatter(name, spots, sizes, things)` | trees for near, crowns for beyond a kilometre, rocks, and thousands of copies of any of them over the land |
| `person(name, at, material, parent, height)` | a plain figure with no face |
| `arrow(name, start, end, material, parent, radius)`, `label(name, text, at, size, color)` | a pointer, and a few words in the Kit's typeface that always face the camera (call `camera` first). A Kit with no typeface file refuses `label`: the words then go in `rotulo` of the framing file |
| `group(name, at, parent)` | an empty holder: move it and all its parts move |
| `look(name, turn)`, `lamp(name, at, color, energy, parent)`, `softlight(name, at, to, size, energy, color)` | the light: `dia`, `nublado`, `entardecer`, `noite`, `estudio` (the Kit's `fundo` behind), a lamp, and a wide round light with soft edges |
| `clouds(cover)`, `air(far)`, `mist(density)` | clouds over the sky, distance that pales what is far (last in `modelo.py`, no time and no grain), and real mist, which costs both |
| `camera(at, to, lens, end, end_to, blur)` | the camera, travelling from `at` to `end` over the shot |
| `move`, `turn` (degrees), `resize`, `grow`, each `(object, [(second, value), …])`; `show(object, second)`, `hide(object)` | the moves |
| `alive(sheet, points_at)` | a surface worked out again for every frame: growth, a flood, a slide |
| `sea(…)`, `breaker(…)`, `ride(…)`, `opensea(…)`, `spray(…)`, `boards(…)`, `wet(…)` | a rough sea, a wave that breaks, the boat on them, the water thrown up, old wood and wet surfaces ([below](#rough-water-and-wet-wood)) |
| `word(indice)`, `palavras`, `segundos`, `random`, `modelo` | when a word is said, the words of the shot, its length, a random generator that repeats, and what `modelo.py` defines, by name |

`natureza.py` and `nos.py`, beside the stage, have the tools under these: noise (`field`), layers (`beds`), and the nodes of a material in a few words (`Nos`). A script may import them.

## Rough water and wet wood

For a `realista` shot in Cycles. These are the pieces of the first `realista` shot that was approved, a boat struck at night by a wave of 1.5 m, and their defaults are its numbers: start from them and change only what your ficha gives a reason for. Calm water and maquettes use `water`.

```python
# animacoes/barco/cena-86.py
def animar(palco):
    palco.camera((46, -60, 5.5), (0.9, 0, 2.7), lens=90, end=(44, -58, 5.2))
    palco.look('noite', energy=0, exposure=0)
    palco.softlight('luz larga', (44, -41, 19), (0, 0, 1.5), size=26, energy=20000, color='#F4F1EA')
    hit = palco.word(477)
    boat = palco.object('barco')                                          # its bow along x, and all its parts on it
    sea = palco.sea(height=1.45)
    palco.breaker(sea, at=(6.5, 1.7), toward=(-0.42, -0.91), second=hit)  # its crest is at the bow on that word
    palco.ride(boat, sea, length=17, width=4, heel=[(0, 5), (hit, 5), (hit + 1, 28)])
    palco.opensea(sea, around=[boat])
    palco.spray(sea, 'proa', boat, along=[(7.8, 0.3), (6.6, 1.2), (4.6, 2.0)])
    palco.spray(sea, 'crista')
    palco.wet('costado', boat, [(0, 0.1), (hit, 0.1), (hit + 1.25, 1)], line=(0.4, 1.5), upright=True)
```

Call them in this order: the moves of the boat itself (`move`, `turn`), then `ride`, which adds the waves to them; the camera and everything that moves before `opensea`, which reads their moves once; and `spray` after it. The sea is finest at the breaker or, with none, at the first thing of `around`.

| Call | What it makes |
|---|---|
| `sea(height, longest, toward, seed)` | the numbers of a wind sea: the mean of its highest waves (1.45 m), their usual length (25 m), where they go. Draws nothing |
| `breaker(sea, at, toward, second, height, length, speed, wide, runs, breaks, shelter)` | one steep wave (1.5 m high, 25 m long, 6.6 m/s) with its crest at `at` at `second`. It whitens where the break arrives, which runs along the crest at `runs` (10 m/s) from `breaks`, `(metres from at, second)`, and leaves foam that fades in 1.9 s |
| `ride(boat, sea, length, width, heel)` | keys a boat on the water at every frame, as heavily as wood follows it. `heel`, in degrees, is what the claim says the boat did, positive when its side of y below 0 goes down (starboard, with the bow along x): the waves add to it and never decide it |
| `opensea(sea, around, name, deep, cloudy, foam, air, far)` | the sea from the camera to the horizon, as fine as the picture needs. `around` are the things in it, each with all that hangs on it: the water is cut inside them, foams beside them, climbs them where the wave strikes and is lower behind them. The colours are those of a night; `air` and `far` are the haze (`far=0` for none) |
| `spray(sea, name, thing, along, second, force, amount, body)` | the water a wave throws up. `along` is the line it leaves, in metres along the axes of `thing`, starting where the wave strikes first; it goes to the waterline by itself, and leaves when the crest gets there or at `second`. `amount` 1 is 370 thousand drops, 4 thousand torn sheets, threads and clots; `body=False` leaves only the drops, for the far side. With no `thing` it is the water that falls down the front of the breaker |
| `boards(name, color, width, upright, worn, on, dirt, bare)` | painted boards with their seams, dirt and chips: a deck, or a wall with `upright` |
| `wet(name, on, moments, line, above, upright)` | makes a finish of the model wet, `[(second, 0 to 1), …]`: darker and smoother (0.34) under a skin of water (roughness 0.035 to 0.10) that runs down at 0.55 m/s. All that is under `line`, a height in metres along the z of `on` that goes from the first number to the second, and patches over it on `above` of the surface |

- **What was refused**, so do not go back to it: foam added by a clock, which lights up in place; foam brighter than `#DADCD6` or with less relief; 210 thousand drops running off the deck, which read as snow; a second light on what is wet, which gave it blue spots like plastic.
- **It takes time to prepare**: about half a minute before the first frame, once for each request, so ask for all your stills in one, and some 3 s in each frame.
- **What it does not do**: a camera that sees more than about 110 degrees in all, its lens and its turn together, whose sea is even and coarse and ends before the horizon; water that stays on a deck, water running off an edge, rain, wakes, and a wave that turns over on a beach. The code of the pieces is in `kit_mar.py`, `kit_borrifo.py` and `kit_molhado.py`, beside the stage. A shot that needs more imports from them (`from kit_mar import cloud`) and never edits them.
- **It does not judge itself.** The shot has its drafts and its three looks like any other, and `branco.nasceNoLugar` says whether the foam lights up in place.

## The model against the Dossiê

A colour copied from an illustration once cost seven clips: the claim that contradicted it was read only after they were drawn. So `animar` draws no draft and no clip of a model (`model-not-checked`) before `animacoes/<modelo>/conferencia.json` holds it against the Dossiê:

```json
{"itens": [
  {"parte": "casco, de ponta a ponta", "aspecto": "medida", "afirmacao": "a12", "dossie": 24, "modelo": 24.2, "unidade": "m"},
  {"parte": "fundo do casco", "aspecto": "cor", "afirmacao": "a78", "dossie": "branco", "modelo": "#F2F0EA"},
  {"parte": "janelas de cada bordo", "aspecto": "quantidade", "base": "fotografia de 1988", "modelo": 9},
  {"parte": "casaria", "aspecto": "epoca", "base": "fotografia de 1988", "modelo": "dois conveses fechados, sem radar"}
], "fora": {"a28": "a sala de máquinas não aparece"}}
```

- **One item for each visible part and `aspecto`**: `cor`, `medida`, `quantidade`, `epoca`, each at least once. `dossie` is what the claim says and `modelo` what the scripts have: a number for a size (with its `unidade`) or a quantity (`dossie` may be `[least, most]`, with `null` for the end the claim leaves open: "mais de vinte metros" is `[20, null]`); for a colour, the `#RRGGBB` or the Kit name the scripts have, or the name of the picture beside the model that gives it; words for an era. A claim on what a part is made of has an item too, `aspecto` `material`, in words. With no claim, `base` says where it came from, a guess included.
- **`fora`**: each claim the model does not show, with the reason. A claim caught by a word that means something else (a street called Branco, a surgeon) goes there too; and when the colour in the model is right and the word of the claim only sounds like another, the item takes `base` and the claim goes to `fora` with why.
- The refusal names in `problemas` what is wrong (a size more than 5% off, a quantity that differs, a colour no script has or that is not the one the claim names) and in `faltam` the claims on colour, material, size or number that nothing answers, each with the `aspectos` that would. The studio compares what you write: whether `dossie` says what the claim says, and `modelo` what the scripts build, is on you, and the look `fatos` checks it in the picture. A difference is corrected in the model, never in the file.

Write it with the first stills, before the first draft, and again whenever the model changes. Stills and rehearsals never wait for it.

## The numbers of a shot

"Too bright" says nothing of how much. The values of approved shots are the standards of the Projeto (`projetos/<projeto>/padroes-3d.json`, written by the commands), the studio measures every drawing beside them, and an adjustment is the difference between two numbers. Read them before you build and before you judge:

```bash
"<node>" "<plugin>/scripts/estudio.mjs" numeros-da-cena "<estudio>" "<projeto>" "<nome do vídeo>" 12
```

It answers `padroes` (those that hold in this shot: `padrao`, where to start; `faixaAprovada`, the lowest and highest approved so far; `reprovados`), `medidas` of the last drawing and `pontos` (each point of the Crítico the studio can measure: `antes`, `alvo`, `agora`, `fechado`). `aviso` names a highlight that drawing has no measure of, and `semNumeros` says why Blender could not measure it: neither says that something is missing in the picture. `invalid-padroes`: the file is damaged, so report it and never write it yourself.

`animar` draws no draft and no clip (`numbers-not-written`, with `problemas`) before `animacoes/<modelo>/numeros-NN.json` says what the shot is:

```json
{"contexto": {"luz": "noite", "plano": "barco inteiro", "assunto": "excesso de peso"},
 "destaques": [{"objeto": ["caixa 1", "caixa 2"], "contra": "mar", "segundo": 3.2}],
 "valores": [{"parametro": "mar.rugosidade", "valor": 0.16, "unidade": "0 a 1"}],
 "motivos": {"lente": "o casco inteiro não cabe com 37 mm"}}
```

- **`contexto`** picks the standards: `luz` (`dia`, `nublado`, `entardecer`, `noite`, `estudio`, `interior`), `plano`, and `assunto` when there is one. Use the words the standards already have. Nothing else goes in it.
- **`destaques`**: what the viewer must see, and the second it is said. `objeto` and `contra` are names of the model, one or a list (a group counts with all its parts), or a place `[x, y, width, height]` in parts of the picture; with no `contra`, whatever is around it. An `explicativa` shot has at least one.
- **`valores`**: what only the scripts know and another shot would need, under the name the standards use. They come back with `declarado`: the studio did not measure them, so they close no point. **`motivos`**: why a value is outside what was approved.

What you correct in this file counts at once for the last drawing too, but a highlight you add or change is measured only in the next one, or in a still of its second.

What comes back in `medidas`, for stills and rehearsals too:

| `parametro` | What it is |
|---|---|
| `claridade.media` | mean brightness, 0 to 255, before the colour of the channel |
| `estouro.area`, `preto.area` | the worst second, in % of the picture above 235 and below 16 |
| `destaque.contraste` | how far the highlight stands out (delta E). Under 10 it is lost; approved ones had 20 or more. `valor` `null`: it is not seen at that second. A thin thing (a mast, a cable) reads lower than it looks, and for a thing inside glass or water give its place |
| `branco.nasceNoLugar` | in a `realista` shot: white that lights up where nothing white was near, as foam that does not run. It should be 0; a lamp switched on and a flash count too, so say in `motivos` when it is one |
| `lente`, `distancia`, `altura`, `movimento`, `luz.giroEmRelacaoACamera` | the camera, at the first and last second, and the angle from it to the sun |
| `sol.*`, `ceu.forca`, `exposicao` | the light |

`situacao` says `dentro`, `nunca-usado` (nobody tried it, which is no defect) or `reprovado` (as far as a value the Crítico refused). It advises and never refuses: a range of one value only means that nothing else was tried. A highlight is measured in a still only when the still is of its `segundo`.

## Drawing

```bash
"<node>" "<plugin>/scripts/estudio.mjs" animar "<estudio>" "<projeto>" "<nome do vídeo>" "<ffmpeg>" "<ffprobe>" '{"cenas": [12], "prova": true}'
```

| Request | What it draws |
|---|---|
| `{"cenas": [12], "prova": true}` | the start, the middle and the end at half size; `"prova": [0.5, 3.2]` draws those seconds |
| `{"cenas": [12], "prova": [3.2], "inteira": true, "amostras": 192}` | a still at the size and the samples of the clip: 48 (where Cycles starts), 96 or 192. It answers `minutosDoClipe`. Several seconds in one request open Blender once |
| `{"cenas": [12], "ensaio": [1.2, 2.4]}` | a rehearsal: only that stretch of one shot, at half size, one frame in three, played at its real speed, half a second at least. It is looked at and never judged |
| `{"cenas": [12], "rascunho": true}` | the draft: the whole movement at half size, its sheet and one frame at the size of the clip |
| `{"cenas": [12]}` | the clip, when its turn came |

A still takes seconds. A draft of eight seconds takes about six minutes with Cycles on a good card and its clip half an hour to an hour; a rehearsal of one second takes about one. In EEVEE the draft of a maquette takes under two minutes and its clip six to twenty. Moving water costs several times more. Every answer has `segundosDeRender`. So start a draft and a clip in the background, with the answer in a file and the longest `timeout` the tool takes (7200000: the usual half hour would stop a clip midway), and wait for it in steps of a few minutes:

```bash
"<node>" "<plugin>/scripts/estudio.mjs" animar … '{"cenas": [12], "rascunho": true}' > "<temporary file>" & echo $! > "<temporary file>.pid"; wait      # run in the background
timeout 540 bash -c 'while [ ! -s "<temporary file>" ] && kill -0 "$(cat "<temporary file>.pid")"; do sleep 5; done'; cat "<temporary file>"             # again until it answers
```

`No such process` with no answer means that the drawing was stopped: ask for it again, and never go on waiting.

A shot whose files did not change is not drawn again (`reaproveitada`), a new clip gets a new name (`12_barco_v2.mp4`), and a run that stopped goes on from the frame where it was when you ask for it again. Every answer names the graphics card in `placa`, and an `aviso` when Blender named none.

It refuses, and nothing is drawn: `not-animacao-shot`, `script-not-found` (`arquivos`), `plano-not-approved`, `not-building`, `no-blender`, `old-blender`, `no-ffmpeg`, `invalid-request`; `render-running` (another render of the Estúdio is running: wait for it, never stop it); `low-memory` (`livreMb`, `precisaMb`: wait for what is running, or she closes programs); `invalid-animacoes` (`animacoes.json` is damaged: report it, never write it yourself); `no-graphics-card` (a `realista` shot is never drawn by the processor, which would take hours: the Diretor changes its level or its look). The order of the rounds refuses `draft-not-judged` (`olhares`), `draft-not-approved`, `one-draft-only`, `not-the-judged-draft`, `same-as-draft`, `draft-first` (the clip of a maquette whose scripts have no draft yet), `rehearse-first` (another whole draft of a `realista` shot when nobody judged the last one: rehearse the stretch that changed first), `clip-rejected` and `rounds-spent`, each with what to do in `message`. Then `model-not-checked` (`arquivo`, `problemas`, `faltam`) and `numbers-not-written` (`arquivo`, `problemas`). `blender-failed` carries Blender's own message: read it, fix the script, ask again. `clip-failed` names what is wrong with the clip.

## What makes one good

- **It shows what is being said, when it is said.** Start each move on its word with `word()`. A shot explains one thing; when the narration goes on to the next, the next shot does.
- **Quantities, order and position are the script's and the Dossiê's.** Three floors are three floors, the second tank arrives second, the water comes from the side the source says. A size the Dossiê does not give is a plausible one, and the shot never presents it as measured: no number on screen that the Dossiê does not hold.
- **It never claims to be a record or a calculation.** A list, a crack or a flood path you drew shows the direction of the effect. A `realista` shot carries `"aviso": "Reconstituição ilustrativa"` in `construcao/enquadramento.json`, and the render refuses it without one.
- **The part that matters stands out** because the others are darker, never because its colour changed. The subject fills at least half of the frame's height, with nothing cut off by accident and no label over it.
- **One slow camera move**, or none. Never a full turn around the object, never a jump inside a shot.
- **People are plain figures**, small, still or walking; never a fall, a body or a face. A shot of victims is not an animation.
- **A maquette is simple and finished.** Bevelled blocks with good light read well, and beat detail left half done. Never let two shapes cross, float above the ground or flicker into each other: look for it in the stills.
