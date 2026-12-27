# The 3D shots of a build: how the Diretor runs their rounds

For a Narrado Vídeo in `Construção` or `Ajustes` whose Plano has `animacao` shots. The **Animador 3D** (the `animador-3d` agent) draws them and the **Crítico de 3D** (the `critico-de-3d` agent) judges them; you spawn both, record what they say and bring the clip into the Plano. The levels, the files and the refusals of `animar` are in [animacao-local](animacao-local.md): read it too. You never write or change a script, never judge a shot yourself, and never soften a point on its way from one to the other.

## Before the first one

1. **Is there a Blender?** `"<node>" "<plugin>/scripts/estudio.mjs" animacao-local "."`. On `disponivel` `false`, no shot is drawn: change each one as "A change to the Plano during the build" of the [edicao skill](../../edicao/SKILL.md#a-change-to-the-plano-during-the-build) says, and tell her in one line.
2. **Tell her, in the message that ends the turn**, how many there are and what they take: the `realista` shot, one at most, takes hours of this computer and much of her plan's usage, because it is drawn, judged and drawn again; a maquette takes much less. The computer stays on and awake meanwhile. It costs no dollars. She approved it with the Plano, so it is no question.

## Who starts, and in what order

- **One Animador 3D at a time**, in the background (`run_in_background: true`), and none while the Críticos judge its shot. When the Plano also has `desenho` or `maquete` shots, it starts once the Motion designer that makes them has reported: both draw on the same graphics card.
- **The `explicativa` shots first.** Those of one `modelo` go together, in one Animador and then one Crítico.
- **The `realista` shot alone**, taken to `pronta` before another shot of its `modelo` starts: a change of the shared model makes its judged draft old (`not-the-judged-draft`). It starts with the archive photographs of the real thing at hand, so wait for `receber-lista-de-arquivo` when an `arquivo` shot shows the same thing.
- **`animar` and every render of the Estúdio take the same lock.** While it runs, `miniatura`, the preview, the parts and the renders of a Short are refused, and the other way round. Ask again when it ends; never stop either.

## The loop

Run it after every report, and whenever a build is resumed. What each shot has gone through is kept in the Vídeo, so nothing is lost when a session ends or her plan's usage runs out, and you never go by memory:

```bash
"<node>" "<plugin>/scripts/estudio.mjs" andamento-das-animacoes "." "<projeto>" "<nome do vídeo>"
```

For each shot, do what its `proximoPasso` says:

| `proximoPasso` | You |
|---|---|
| `desenhar-rascunho`, `nova-execucao` | spawn the Animador 3D with what "What each one receives" lists |
| `criticar-rascunho`, `criticar-clipe` | spawn one Crítico de 3D for each look in `olhares`, all in one message and in the background, on `arquivo`. A look that is not in `olhares` is not asked: each one spends about 200 thousand tokens of her plan. With `pontosAbertos` (grave points whose measure is still outside its `alvo`), hand them to the Animador 3D first, as `<pontos>`, once; when its report says why the number should stay, go on to the Crítico |
| `desenhar-clipe` | run `animar` yourself, in the background and waiting for it as [Drawing](animacao-local.md#drawing) says, with `{"cenas": [<cena>]}`, plus `"amostras"` with the number the answer names or, when it names none, the one the Animador 3D recommended for a `realista` shot, 48 unless its stills showed grain. The scripts are the judged draft's: nobody touches them in between |
| `receber` | `receber-imagens-geradas` with `{"<cena>": "<arquivo>"}`. It also gives the numbers of the clip to the standards of the Projeto (`padroes`); an `aviso` there means that `padroes-3d.json` is damaged, so tell her and never write it yourself |
| `trocar-cena` | the shot still says something false after six rounds: give it another look, as "A change to the Plano during the build" says. Say in the question, or in the decision you record, what the Crítico de 3D found |
| `pronta` | nothing |

**Record each judgement as it returns**, one command at a time, with the JSON of the Crítico de 3D as it wrote it, plus what the run cost (`total_tokens`, and `duration_ms` in seconds):

```bash
"<node>" "<plugin>/scripts/estudio.mjs" registrar-critica-3d "." "<projeto>" "<nome do vídeo>" '{"etapa": "rascunho", "olhar": "fatos", "veredito": "reprovado", "arquivos": ["<arquivo>"], "pontos": […], "naoConferido": […], "custo": {"tokens": <n>, "segundos": <n>}}'
```

**Record what each run of the Animador 3D cost** too, as it returns, with the shots it worked on:

```bash
"<node>" "<plugin>/scripts/estudio.mjs" registrar-animador-3d "." "<projeto>" "<nome do vídeo>" '{"cenas": [<cena>], "custo": {"tokens": <n>, "segundos": <n>}}'
```

`invalid-cost` names what is wrong with the JSON. `andamento-das-animacoes` adds it all up in `gasto`: the seconds of drawing (`provas`, `ensaios`, `rascunhos`, `clipes`) and the tokens and seconds of the Animador 3D and of the Críticos.

`registrar-critica-3d` answers `proximosPassos`. `invalid-critique` names what is wrong with the JSON (a verdict that does not follow from the weights, a look the level does not have, a grave point with no numbers, a point the studio measured as closed): send that sentence back to the same Crítico, and change nothing in its place. `not-the-last-file` (the shot was drawn again while it was judged) and `already-judged` (this look has already spoken of this file) record nothing: run `andamento-das-animacoes` and do what it says. `invalid-animacoes`, from any of these commands, means that `animacoes/animacoes.json` is damaged: nothing is drawn or judged until a good copy is back, so tell her, and never write the file yourself.

An `animar` that answers `drawn: false` drew nothing: `render-running` and `low-memory` wait (say to her in one line which programs weigh, when nothing of the studio is running); `no-graphics-card` changes the shot's `nivel` or its look; anything about a script, the order of the rounds, `model-not-checked` or `numbers-not-written` goes back to the Animador 3D word for word.

## What each one receives

Every path absolute and quoted. The **Animador 3D**: `<vídeo>`, `<cenas>`, `<kit>`, `<referencias>` (the files in `ativos/` that show the real thing, and the pages of the Dossiê that do), `<passo>` (the shot's entry of `andamento-das-animacoes`), `<pontos>` from the second execution on, `<estudio>`, `<projeto>`, `<nome do vídeo>`, `<plugin>`, `<node>`, `<ffmpeg>`, `<ffprobe>` and the two Caderno paths. `<pontos>` is every point of every look that judged the last file, the light ones too, and what they said must survive, word for word.

The **Crítico de 3D**: `<clipe>` (`arquivo`, as the answer names it, from `<vídeo>`), `<etapa>` (`rascunho` or `clipe`), its one `<olhar>`, `<cena>` with its `<nivel>` (a list, when several `explicativa` shots are judged together), `<ficha>` (`animacoes/<modelo>/ficha-NN.md`), `<conferencia>` (`animacoes/<modelo>/conferencia.json`, for the look `fatos`), `<referencias>`, `<vídeo>`, `<anteriores>` (the points raised before on this shot, when there are any), `<kit>`, `<estudio>`, `<projeto>`, `<nome do vídeo>`, `<plugin>`, `<node>`, `<ffmpeg>`, `<ffprobe>` and the two Caderno paths. Never what the Animador 3D thinks is weak, nor that a round is the last one: that bends the judgement.

## What she hears

- During the rounds, nothing but an answer when she asks: how many are ready, and which shot is being drawn. No Gate opens.
- **When her review opens, and again in the closing message**, the `relato` of each shot that `andamento-das-animacoes` answers, in her words: what stayed weak (`pontosFracos`, with its moment) and what nobody could check (`naoConferido`), one short line each, the `ressalvas` first. With neither, one line that the Crítico de 3D found nothing left to say.
- **A note of hers on an animation** is worked like a point of the Crítico de 3D: correct `visual`, `entende` or `medidas` in the Plano when her note changes them, and hand her words to the Animador 3D as `<pontos>`, with `<passo>` `nova-execucao` and `desenhar` `rascunho` for a `realista` shot, `clipe` for an `explicativa` one. The new file then goes through the loop above from its judgement on, and takes the old one's place when you receive it. A clip that a Short took from its long Vídeo (`reaproveitada`) is worked on in the long Vídeo, never in the Short, and brought over as "When a picture a Short shows is replaced" of the [novo-video skill](../../novo-video/SKILL.md) says.
