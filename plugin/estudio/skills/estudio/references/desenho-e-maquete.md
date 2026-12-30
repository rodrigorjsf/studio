# Drawings and maquettes

How the Motion designer draws a `desenho` and builds a `maquete`, the two kinds of shot of a Narrado Vídeo that explain what no photograph shows. Both are drawn by the Estúdio's template on this computer, cost nothing and need no licence: nobody else's work is in them.

A shot of either kind states in the Plano its `visual`, its `entende` (the one thing the viewer understands after it), its `ativo` (the file you write) and, for a maquette, its `medidas` (each measure with its source). You write that file and the shot's `passos` in `construcao/enquadramento.json`. Shots with the same `ativo` share one **stage**: it stays as the shot before left it, and between two such shots in a row the viewer sees no cut.

**What it must reach.** A viewer who sees it for the first time, on a phone, with no sound, says what `entende` says. When you cannot get there in three tries, report it: a photograph with marks or a card then does the job. A wrong measure, era or fact fails whatever the picture looks like, so build from `medidas` and the Dossiê (`dossie.json`), and write down in your report every size you had to assume. An assumed size is never spoken by a `medir` and never the thing the sentence is about.

## The order of work

1. Read the words said over each shot of the stage (`palavras.json`) and note, word by word, what the picture must do: what appears, what is pointed at, what is struck out, where the camera goes.
2. Write the file with the least that makes the idea clear. What the sentence is about takes the accent (`cor` `destaque`, `realcar`); what surrounds it stays in the quiet colours.
3. Write the `passos`. Something happens on a word in every shot, and the camera goes to what is said.
4. Draw stills with `comandos-de-render` (`quadros`; when it answers `modelo-desatualizado`, run `atualizar-modelo "<estudio>"` and ask again): one before and one after each step that brings, strikes or measures something, at full size. Look at each. The subject fills most of the frame, nothing stands in front of it, each name and measure can be read at the size of a phone and stays off the captions, and the light tells near from far.
5. Fix and draw again until the stills say what `entende` says.

A Short that uses a stage of its long Vídeo has the same `ativo`: when the file is not in the Short's folder, copy it from the same path of the long Vídeo (`videoLongo`), never draw it again. Its `passos` are its own, on its own words. A drawing made for 16:9 shows whole in the middle of a 9:16 frame at a third of its size, too small to read: in a Short, open with a `camera` (no `gatilho`) on the part the first words are about, and go from part to part, never to `"tudo"`.

## The steps (`passos`)

```json
{"cenas": {"14": {"passos": [
  {"acao": "camera", "alvo": ["base", "caminhao"], "giro": 38, "altura": 14, "zoom": 1.15},
  {"acao": "surgir", "alvo": "escada", "gatilho": {"indice": 214, "palavra": "escadas"}, "durante": 2.2},
  {"acao": "nomear", "alvo": "escada", "texto": "13º andar", "gatilho": {"indice": 221, "palavra": "décimo"}}]}}}
```

Every step has an `acao`; most have an `alvo` (an `id` of the file, or a list of them), a `gatilho` (the word it starts on, said while the shot is on screen) and `durante` (seconds, a good one when left out). On the first shot of a stage, the steps with no `gatilho` are how it stands when it opens; on a later shot they start with the shot. A stage shot also takes `entrada` and `clima` (not when it goes on with the stage of the shot before it), `rotulo`, `aviso` and `sons`, and no other field.

| `acao` | What it does | Takes |
|---|---|---|
| `camera` | goes to the parts, to `"tudo"` or to a place | `alvo`, or `em` with `raio` (in a maquette `[x, z]`, on the ground, or `[x, y, z]`); `zoom` (above 1 is closer); in a maquette `giro` (degrees around it, 0 from the front, positive from the right) and `altura` (degrees above the ground) |
| `surgir`, `sumir` | a part rises or is drawn, or leaves. A part whose first step is `surgir` is not there before it | `alvo` |
| `realcar`, `apagar`, `normal` | a part takes the accent, fades back, or returns to its own colour | `alvo`; `realcar` of a `bloco` takes `andares` `[first, last]` |
| `nomear` | hangs a name on a part or a place | `texto` (40 characters, 22 in a Short), one `alvo` or `em`; `fica: true` keeps it after the shot |
| `medir` | draws a measure from `de` to `ate` that counts up | `de` and `ate`, two places written alike; `texto`, with `{n}` where the number goes and `valor` the number (`2.5` is written 2,5); `fica` |
| `riscar` | strikes a part out | `alvo`; `fica` |
| `mover`, `girar`, `crescer` | moves a part `por` that much (in a maquette `[x, z]` along the ground, or `[x, y, z]`), turns it `graus` (on `eixo`; in a maquette, what stands on an `em`), grows it `ate` that share of itself (an `agua` rises from its `base`, or from the ground, to that share of its `nivel`) | `alvo` |
| `queimar` | maquette: the floors of a `bloco` in flames, climbing from the first to the last | `alvo`, `andares` |
| `contar` | drawing: the number of a `<text>` counts. It stands at `de` until its word is said, and is written as the file writes it: 1974, 2,5 or 12.000 | `alvo`, `de` (0 when left out), `ate` |

`andares` counts the floors of that `bloco` from its own base, so a tower that stands on a seven-floor base has its 13th floor at `andares` 6. They show on its rows of windows, so not with `janelas: false`; a `realcar` with no `andares` lights the whole building. A name or a measure says only what the script or the Dossiê says. In a maquette, a measure in metres or kilometres, counted or written in full, is refused when its line has another length.

## A drawing (`construcao/desenhos/<nome>.svg`)

For what is flat, inside or abstract: a cut through a building, a route on a map, a sequence of failures, a mechanism, a comparison of sizes. It is drawn by hand on paper, line by line, and trembles a little, so it is never still.

- `<svg viewBox="0 0 1920 1080">`, drawn to its own edges: the camera never passes them. A frame that shows the whole drawing hides up to 55 units at the edges it meets, so keep names and what matters 60 in from them. Give every part a step acts on its own `<g id="…">`, and draw in the order the hand should draw.
- Only `g`, `path`, `line`, `polyline`, `polygon`, `rect`, `circle`, `ellipse` and `text`. `fill` and `stroke` are `none` or one of the drawing's colours: `var(--papel)`, `var(--claro)`, `var(--meio)`, `var(--tinta)`, `var(--destaque)`. No `style`, no font: the lettering is the Kit's.
- Lines of 5 to 9 units for the subject, 3 to 4 for the rest. Every `text` states its own `font-size`, at least 36 (a thirtieth of the drawing's height is refused below), and holds a label or a number, never a sentence.
- A `<rect data-vivo="fogo">` (or `fumaca`, `agua`) with `x`, `y`, `width` and `height` keeps burning, smoking or flowing inside itself.
- People are simple figures, with no face. A map is drawn from its real outline: never invent a coast, a street or a distance.

## A maquette (`construcao/maquetes/<nome>.json`)

For what is a place: how high, how far, what stood between one thing and another. In metres: `x` to the right, `z` towards the viewer, `y` up; `tamanho` is `[width, depth, height]`.

```json
{"ambiente": "dia",
 "pecas": [
  {"id": "cidade", "forma": "vizinhanca", "em": [0, -14], "lado": 340, "altura": [8, 50], "vazio": [[0, 6, 44], [26, 40, 34]]},
  {"id": "torre", "forma": "bloco", "em": [0, 0], "tamanho": [25, 14, 57.6], "base": 22.4, "andares": 18},
  {"id": "escada", "forma": "escada", "de": [25, 3.6, 25], "ate": [8, 42.5, 8.2], "largura": 1.8, "cor": "destaque"}]}
```

- `ambiente` is `dia`, `tarde` or `noite`: the hour of the story. `sol` `[direction, height]` in degrees turns the light when the side the viewer sees is in shadow.
- `terreno` `{"lado", "relevo": [{"em", "raio", "altura"}], "vale": {"pontos", "largura", "fundo"}}` makes hills and a valley, only when the ground matters.
- Every piece may have `id`, `cor`, `base` (the height it stands at; the ground when left out) and, when it stands on an `em`, `giro` (degrees). `cor` is one of `gesso`, `branco`, `concreto`, `tijolo`, `telha`, `madeira`, `metal`, `asfalto`, `terra`, `lama`, `areia`, `mata`, `vidro`, `preto`, `vermelho`, `amarelo`, `azul`, `agua`, `destaque`.

| `forma` | Needs | May take |
|---|---|---|
| `bloco` (a building) | `em` `[x, z]`, `tamanho` | `andares`, `janelas` (`false`, `"acesas"`), `vao` (metres between windows), `chamas` `[first, last]` |
| `casa` | `em`, `tamanho` | `telhado` (a colour) |
| `prisma` (any outline) | `pontos` `[[x, z], …]`, `altura` | |
| `muro` (a wall, a dam) | `pontos`, `altura`, `largura` | `topo` (its width at the top) |
| `agua` | `pontos`, `nivel` | |
| `cilindro` | `em`, `raio`, `altura` | `topo` (the radius at the top) |
| `barra`, `escada` | `de`, `ate` (`[x, y, z]`), `largura` | |
| `caminho` (a road, a route, a flow of mud) | `pontos`, `largura` | `sobre` (its thickness: above 0.5 it swells like a flow) |
| `arvores`, `pessoas` | `em`, `quantas` (and `raio` for trees) | `altura`; `espalhar` `[width, depth]` |
| `veiculo` | `em`, `tipo` (`carro`, `caminhao`, `onibus`, `bombeiros`) | |
| `barco` | `em`, `comprimento` | |
| `vizinhanca` (the houses or buildings around) | `lado` | `em`, `quadra`, `altura` `[lowest, highest]`, `casas`, `vazio` `[[x, z, radius], …]` |
| `fogo`, `fumaca`, `poeira` | `em` `[x, y, z]` (its middle), `tamanho` | `forca` (up to 1.4) |

- Put people, a car or a house near what is big, so its size is felt.
- A `vizinhanca` gives the place its air. It is lowered by itself where it would hide what a camera looks at; leave a `vazio` around the subject and around everything that stands on the ground.
- Keep the camera's `altura` between 8 and 25 to see a building as a person would, above 35 to see a route. One slow move a shot, from where it was to what is said: never a spin.
- A maquette is an explanation, never proof. It shows no wounded, no dead and nobody falling, and a number of people it shows is the number the script says, or "some".
- A maquette is heavy to draw: about 20 seconds of render for each second of video on a computer with four cores. Give it the seconds the explanation needs and no more.
