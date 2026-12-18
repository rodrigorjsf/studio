# Kit de marca schema (`kit.json`)

The Kit de marca is the Projeto's machine-readable identity: `projetos/<projeto>/kit.json` in the Estúdio. The Remotion compositions and the brand Crítico read the same values, so every field has a fixed type. `estado` checks the schema and reports every problem as `field problem` under `errors`. `aprovar-kit` refuses a Kit with any problem.

In the Estúdio's Remotion template, `src/_shared/kit.ts` loads this file for every composition and `src/kit/PreviaDoKit.tsx` draws it on one frame (the "Prévia do Kit"); the defaults below live in `src/_shared/kit-padrao.json`, the one file both `novo-projeto` and the template read.

`novo-projeto` writes a complete, valid Kit with the defaults below. Those defaults are also what "decide você" means when the Criadora has no preference. Change only the fields her answers settle, and keep the rest. Keys are pt-BR, like every document in the Estúdio. Unknown extra keys are allowed but are not read by anything yet, so do not invent new ones. Every field below is required except `plataformas`, `canal`, which only a Narrado Projeto has (see "The channel block of a Narrado Projeto"), and `canal.miniatura`, which only a channel with a thumbnail style has.

## Fields

| Field | Type | Default | Grilling topic that fills it |
|---|---|---|---|
| `schemaVersion` | always `1` | `1` | none |
| `aprovadoEm` | ISO date or `null` | `null` | Set only by `aprovar-kit`. Never write it yourself. |
| `formato` | `"9:16"`, `"16:9"` or `"1:1"`; it must also be listed in `entregaveis.formatos` | `"9:16"` | Entregáveis |
| `cores` | map of name to `"#RRGGBB"`. It must have `primaria`, `destaque`, `fundo` and `texto`. More names are allowed (e.g. `secundaria`). Titles drawn on `fundo` (a card, the Prévia do Kit) use `primaria` as text, or `texto` when `primaria` is under 3:1 contrast against `fundo`; body text uses `texto`. `estado` refuses a Kit where both are under 3:1 against `fundo`. | `#111111` / `#FFD400` / `#FFFFFF` / `#111111` | Cores, Referências |
| `tipografia.titulo`, `tipografia.texto` | `{familia, peso (100–900), arquivo (asset or null)}`. A family with `arquivo` `null` renders only when it is installed on her computer, and in a look-alike font otherwise: save the font file (an open licence such as OFL, with its licence file) into `kit/` and set `arquivo`. | Inter 800 / Inter 500, no file | Referências, Legendas |
| `tipografia.escala` | map of role to size in px on the frame's short side at 1080 px (the width of a 9:16 frame, the height of a 16:9 one), so a size reads the same in every Formato. It must have `titulo` and `corpo`. | `96` / `48` | Animações |
| `legendas` | `{ativas, estilo, fonte ("titulo"/"texto"), tamanho, cor, destaque (color or null), posicao ("superior"/"centro"/"inferior"), caixaAlta, palavrasPorVez}` | on, `"palavra-destacada"`, `"texto"`, 56, white, yellow, `"inferior"`, false, 3 | Legendas. `tamanho` is in the unit of `tipografia.escala` and at least 40, the smallest a phone reads; the Revisor de plataforma judges caption size in the same unit, so a caption at the Kit's size passes both Críticos. |
| `movimento` | `{intensidade ("sutil"/"equilibrada"/"dominante"), ritmo ("calmo"/"equilibrado"/"acelerado"), entradaMs, transicao, recursos: text[]}` | equilibrada, equilibrado, 300, `"corte"`, `[]` | Animações, Ritmo |
| `camera` | `{comportamento, enquadramento}` (text) | empty | Comportamento de câmera, Enquadramento |
| `zonaDoRosto` | map of recording setup name to `{x, y, largura, altura}`, as fractions 0–1 of the frame | `{}` | Enquadramento. The values are only a starting guess; each Vídeo measures the real face zone from its frames. |
| `imagens` | `{prints, interacao}` (text) | Prints shown whole, with the highlighter on the quoted phrase | Prints, Interação com imagens |
| `som` | `{efeitos}` (text) | `"sutis"` | Som |
| `musica.politica` | `"no-app"` (she adds music in Instagram/TikTok), `"arquivo-dela"` (she supplies a file), `"sem-musica"` | `"no-app"` | Música |
| `entregaveis` | `{formatos: non-empty list of Formato, overlays: bool}` | `["9:16"]`, false | Entregáveis |
| `plataformas` | non-empty list, without repeats, of `"reels"`, `"tiktok"` and `"shorts"`: the apps the Projeto posts on. The Social media writes the Texto do post only for these. **Optional:** a Kit without the field (made before it existed) reads as all three. | `["reels", "tiktok", "shorts"]` | Plataformas (asked after the catalogue, no briefing section) |
| `creditos` | `{porVideo, porMes}`: Higgsfield credits (0 or more), or `null` when not set | both `null` | Orçamento de créditos |
| `fazer`, `evitar` | text[] | `[]` | any topic ("sempre…", "nunca…") |
| `glossario` | text[]: names, brands and jargon the transcription must spell right | `[]` | Negócio, Público |
| `referencias` | `[{arquivo (asset), nota}]` | `[]` | Referências |
| `ativos` | `{logos: asset[], fontes: asset[], cartaoFinal: asset or null, outros: asset[]}` | all empty | Referências, Entregáveis |

An **asset** is a path from the Projeto folder into its `kit/` folder, with `/` separators. Examples: `"kit/logo.png"`, `"kit/referencias/estilo.jpg"`. The file must exist; `estado` reports a missing one as `file not found`.

## The channel block of a Narrado Projeto

A Projeto is **Gravado** or **Narrado**. The kind is written once, as `tipo` in the frontmatter of the briefing `projeto.md` (`novo-projeto` writes it); a briefing without `tipo` is a Gravado Projeto, with no migration. `estado` reports it as `tipo` on each Projeto, and it is not a Kit field: `editar-kit` refuses to change it.

A Narrado Kit holds a `canal` block with the channel's settings. A Gravado Kit must not have one (`estado` reports `canal is only for a Narrado Projeto`), and a Narrado Kit must have it (`canal is missing`). `novo-projeto` writes the block with the defaults below, plus the Narrado defaults of the fields around it: `formato` `"16:9"`, `entregaveis.formatos` `["16:9", "9:16"]` (the long Vídeo and its Shorts), `plataformas` `["shorts"]` and `musica.politica` `"arquivo-dela"`.

| Field | Type | Default | Grilling topic that fills it |
|---|---|---|---|
| `canal.nicho`, `canal.subnicho` | text; empty until answered. `aprovar-kit` and `editar-kit` refuse an empty one. | `""` | Nicho e idioma |
| `canal.idioma` | language code such as `"pt-BR"` | `"pt-BR"` | Nicho e idioma |
| `canal.cadencia` | `{videosPorSemana (number above 0 or null), horario (text, such as "sábado, 18h")}` | `null`, `""` | Cadência |
| `canal.template` | the template measured from reference videos, all empty until [the channel's template step of the Grilling](../SKILL.md#the-channels-template-narrado-only) fills it from 2–3 reference videos (`dissecar` and `concluir-dissecacao`; the averaged numbers and the persona's own wording of the arc and the title formula, never a reference's text): `duracaoMin`, `palavrasPorMinuto`, `aberturaSeg` (cold open), `teseSeg` (when the thesis is stated), `rehookMin` (spacing of re-hooks), `planosPorMinuto` (shots per minute) (each a number above 0 or `null`); `arco` (text[]: the arc's beats); `mixDeAtivos` (`[{ativo, parte}]`: each kind of asset with its share from 0 to 1; when not empty the shares add up to 1 and no kind repeats); `loudnessLufs` (target loudness, -40 to 0, or `null`); `formulaDoTitulo` (text). This is the channel's template, not the Remotion template. Three optional lists give the studio something to vary (a Kit written before them has none, and reads as before): `aberturas` (text[]: the types of opening, each a short name), `arcos` (`[{nome, beats}]`: each arc with its name and its beats, names not repeated, at least one beat each) and `formulasDeTitulo` (text[]: the title formulas). When `arcos` is not empty it is the list of arcs, else `arco` is a list of one (named `arco do canal`); when `formulasDeTitulo` is not empty it is the list of formulas, else `formulaDoTitulo` is a list of one. | all `null`, `[]` or `""` | The channel's template step; later `editar-projeto` |
| `canal.voz` | the chosen voice, empty until [the channel's voice step of the Grilling](../SKILL.md#the-channels-voice-narrado-only) fills it by ear (`escolher-voz`): `{provedor (one of `google-tts`, `azure-speech`, `elevenlabs`, `gemini`, `kokoro` (the free offline voice, no key; its one voice is `pm_alex`), or null; a Kit written before Piper was retired may still hold `piper`, which stays valid and which `estado` reports as `vozAposentada`), voz (name of the voice as the provider calls it, or null; set together with `provedor`), estilo (text: the style direction, which only Gemini uses)}` | `null`, `null`, `""` | none: the voice step |
| `canal.visual` | `{receita ("A", "B" or "C"), estilo (text: the sentence that fixes the look), ancoras (asset[]: one or two reference images in the kit folder)}`. **A**: AI stills with camera moves. **B**: stills plus a few dozen AI clips. **C**: free-licence archive and stock first, AI stills where no record exists, about ten hero clips. | `"C"`, `""`, `[]` | Receita visual e estilo |
| `canal.pastaDeMusica` | a folder inside the Projeto holding her music tracks, written from the Projeto folder (`"musica"`); it must exist. `novo-projeto` creates it. | `"musica"` | Música |
| `canal.custo` | `{porVideo, porMes}`: the cost ceilings in dollars (0 or more), or `null` when not set. When both are set, `porMes` is not below `porVideo`. | both `null` | Custos e segunda opinião |
| `canal.segundaOpiniaoGemini` | `true` or `false`: whether Gemini watches the finished Vídeo as a second opinion, through the Antigravity CLI (`agy`) when it is signed in, else the Gemini API with her key (a Claude Crítico gives it when neither can) | `false` | Custos e segunda opinião |
| `canal.miniatura` | optional: the thumbnail style, which a Kit may lack (the thumbnails are then made with no text) and which only [the thumbnail layouts step](../SKILL.md#the-channels-thumbnail-layouts-narrado-only) of `novo-projeto` and `editar-projeto` writes. `{fonte, cores, caixa, moldura, inclinacao, areaEscura, layouts}`: `fonte` is `{familia, peso, arquivo}` as in `tipografia` (the font file, when there is one, in the `kit/` folder); `cores` is `{claro, escuro, destaque}`: the light color of the first line of the phrase, the dark color of its outline and of the second line, and the accent color of the box behind the second line and of the frame (`escuro` on `destaque`, and `claro` on `escuro`, each at least 3:1 in contrast); `caixa` is `{margemX, margemY}`, whole pixels above 0 of room around the second line inside its box; `moldura` is the frame's width in pixels (a whole number above 0), at 1280 by 720; `inclinacao` is the tilt of the two lines in degrees, from -15 to 15 (negative rises to the right); `areaEscura` is `{x, y, largura, altura}`, fractions of the frame from its top left that stay inside it: the dark area the art leaves for the text; `layouts` is the list of the layouts she approved, at least one, no repeats, each one the studio draws (`colagem`, `objeto-gigante`, `antes-e-depois`, `documento`, `mapa`). Only `colagem` enters with the style; every other layout enters through `aprovar-layout`, after she approves its example drawn by `exemplo-de-miniatura` (`editar-kit` and `aprovar-kit` refuse it otherwise). A Vídeo's thumbnails use three different layouts, the collage among them when the Kit has it. With it, the `miniatura` command draws the phrase over the art; `editar-kit` and `estado` refuse a style that breaks these rules. | absent | the thumbnail layouts step: `editar-kit` adds the style with the collage once she approves it, and `aprovar-layout` adds each other layout |

`editar-kit` changes the block like any other field: `{"canal": {"cadencia": {"videosPorSemana": 2}}}` changes one field and keeps the rest, and a list (`arco`, `ancoras`, `mixDeAtivos`) is replaced whole. A Vídeo already started keeps the Kit it began with, so a changed ceiling or voice applies to the next Vídeos.

## Changing an approved Kit, and each Vídeo's own Kit

Once approved, the Kit changes only through `editar-kit` (the `editar-projeto` skill). The command re-validates the changed Kit, refuses a change that would break it, and stamps the new Kit approved. Before the Projeto's `kit.json` changes, every existing Vídeo without a Kit of its own gets a copy of the current one at `videos/<vídeo>/kit.json` (its Kit snapshot). Re-running `aprovar-kit` on an approved Kit does the same. `estado` validates each Vídeo's own Kit against this schema too.

**A Vídeo reads its own `kit.json` when it has one, and the Projeto's `kit.json` otherwise.** A Vídeo moves to the Projeto's current Kit only when the Criadora opts in (`atualizar-kit-video`); a delivered or archived Vídeo never does. Asset paths in a Vídeo's Kit still point into the Projeto's `kit/` folder, so a file there is never overwritten or deleted.

## When the Kit defines the style

A Kit **defines the style** when none of its look text fields is empty (`""`; sound, `som.*`, does not count): the fields she left as "sem preferência" in the Projeto interview, such as `camera.comportamento`, `camera.enquadramento` or `imagens.interacao`. The `plano` command lists them as `lacunasDoKit`. With none, one Gate approves a Vídeo's Plano and its Quadros de estilo together; with any, the look is still open and the Quadros get a Gate of their own after the Plano's. Filling those fields (`editar-kit`) makes the next Vídeos take one Gate.

## What stays in the briefing, not the Kit

Business, audience and tone of voice are prose. They live in the pt-BR briefing `projeto.md` under their sections. The Kit holds only what a composition or a Crítico can apply mechanically.
