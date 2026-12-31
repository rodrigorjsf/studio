# The Grilling of a Ficção Projeto

A **Ficção** Projeto tells invented stories with drawn characters: she records nothing, and no story claims a fact. One Projeto is one channel or one universe. It holds as many **Séries** as she wants and as many characters, and one character may be in more than one series. This file is the catalogue step 3 of the [novo-projeto skill](../SKILL.md) uses for it, and the steps for series and character sheets that follow the Kit.

Everything here is hers to invent. The studio may suggest, always marked as a suggestion, and never writes a suggestion where a decision goes. When she already has notes, a wiki or a script, read what she points to first, take what it settles and ask only what is still open.

In the commands below, `<node>` is `tools.node` of the computer check, or plain `node`, as in the [novo-projeto skill](../SKILL.md).

## The catalogue

One topic is one section of `projeto.md`, with the same heading.

| # | Topic (heading in `projeto.md`) | What to settle | Kit fields |
|---|---|---|---|
| 1 | Universo e público | What the channel tells, for whom, and what someone feels when a story ends. The age the stories are made for. | none (prose) |
| 2 | Séries | The series she already has in mind, one line each. Their detail comes after the Kit, in [the series](#the-series). | none (prose) |
| 3 | Regras do canal | What every story must keep and must never do, whatever the series: what is shown and not shown, how a culture, a place or a belief is treated, what needs a notice at the start. | `fazer`, `evitar` |
| 4 | Tom das histórias | Funny, tense, tender, epic, and how much of each. | none (prose); `fazer` / `evitar` |
| 5 | Referências | Stories, drawings or films whose feeling she likes, and what exactly she likes in each. A reference is for a feeling or a technique: never copy its characters or its drawing. | `referencias`, and often `cores` |
| 6 | Estilos visuais | How the stories are drawn. A story may use several named styles (one for today, one for a memory); each series names its own. | `referencias` |
| 7 | Vozes e jeito de falar | How people speak: region, slang, what sounds false to her. Names with a special pronunciation. | `glossario`, `fazer` / `evitar` |
| 8 | Ritmo | Calm, balanced or fast cuts. | `movimento.ritmo`, `movimento.transicao` |
| 9 | Legendas | On or off, style, size, color, position. | `legendas`, `tipografia` |
| 10 | Cores | The channel's colors: primary, highlight, background, text. | `cores` |
| 11 | Som | Sound effects and silence: none, subtle or striking. | `som.efeitos` |
| 12 | Música | Where the music comes from: made for the stories by the studio with a music AI, theme by theme (`trilha-propria`), files she has the right to use (`arquivo-dela`), or none (`sem-musica`). Which service makes it is asked later, with the first story that needs it. | `musica.politica` |
| 13 | Entregáveis | 16:9 for a long story, 9:16 for a Short, or both. Logo and end card. | `formato`, `entregaveis`, `ativos` |

A Ficção Kit has no `canal` block. Never ask here which program or service will draw, animate, speak or sing: that is settled once, in the records of the Projeto, at [the Pré-produção](../../novo-video/references/producao-de-ficcao.md#pré-produção) of the first story, when it can be tried.

## The series

After the Kit is approved, create each series she wants to start with:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" nova-serie "." "<projeto>" "<série>"
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" editar-serie "." "<projeto>" "<série>" '<json>'
```

`editar-serie` takes only the fields that change; a list replaces the old one whole.

| Field | Holds |
|---|---|
| `premissa` | the series in one or two sentences |
| `mundo` | where and when it happens, and what is possible in it |
| `tom` | how it feels, when it differs from the channel |
| `regras` | `{"sempre": [], "nunca": []}`: the rules of this series alone. A rule of the whole channel goes in the Kit |
| `estilos` | `[{"nome", "quando", "descricao"}]`: each named style, when a scene uses it, and how it looks |

A script needs its series to have `premissa`, `mundo` and one style; the answer's `abertos` names what is missing.

## The character sheets

One sheet (**Ficha de personagem**) for each character that is seen, animals and creatures included. It is what makes every scene show the same character. Someone who is only heard needs none: the script lists that voice itself.

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" nova-ficha "." "<projeto>" "<personagem>"
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" editar-ficha "." "<projeto>" "<personagem>" '<json>'
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" elenco "." "<projeto>"
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" aprovar-ficha "." "<projeto>" "<personagem>"
```

| Field | Holds |
|---|---|
| `forma` | `pessoa`, `criatura` or `animal` |
| `papel` | the character's part in the stories |
| `series` | the names of the series the character is in, one or more |
| `identidade` | `{"idade", "origem", "historia", "personalidade"}` |
| `visual` | `{"rosto", "cabelo", "corpo", "marcas"}` |
| `figurinos` | `[{"nome", "quando", "descricao"}]` |
| `objetos` | `[{"nome", "descricao"}]`: what the character carries |
| `fala` | `{"jeito", "bordoes": [], "evita": []}` |
| `voz` | `{"descricao"}`: how the voice sounds, in words. Never the name of a real person to imitate |
| `regras` | `{"sempre": [], "nunca": []}` for this character |
| `naoSeAplica` | the fields this character does not have, such as `"voz.descricao"` for a dog that never speaks |
| `propostas` | `[{"campo", "valor", "motivo"}]`: your suggestions |
| `imagens` | `[{"arquivo": "imagens/<file>", "uso", "vista", "nota"}]`: `uso` is `estudo` (a try) or `oficial` (the one to follow); `vista` is `rosto`, `corpo`, `costas`, `perfil`, `expressao`, `figurino` or `objeto`. Copy each file into the character's `imagens/` folder first |

**What she decided and what you suggest never mix.** Write a field only with what she said, or what a document of hers records as decided. A document that calls something a proposal, a study or an open question has not decided it. Your own idea goes in `propostas`, with its reason; when she accepts it, write the field and take the suggestion out. A field nobody decided stays empty.

Ask about at most three or four open fields at a time, from `abertos`, starting with the characters of the next story. An image she drew or had made is `estudo` until she says it is the official one.

`aprovar-ficha` runs only on her explicit yes, after you showed her the sheet in plain pt-BR, with no field names:

| Result | What to do |
|---|---|
| `approved: true` | The sheet is approved as it is now. `imagensOficiaisFaltando` names the official pictures (`rosto`, `corpo`) that do not exist yet: say so in one line, it does not undo the approval. |
| `reason: "open-fields"` | `abertos` lists what nobody decided. Ask her; never fill one to make the command pass. |
| `reason: "already-approved"` | Nothing changed since. |
| `reason: "damaged"` | The file cannot be read; `errors` says why. Tell her in one line, never delete it. |

A later change of a decided field, or of an official picture, makes the approval `desatualizado`. Show her what changed and ask again.

A sheet or a series that names a deleted image or series is reported by `estado` in `errors`; repair it with an edit that takes that name out. To rename a character, whose first name may be provisional, rename its folder and the `nome` inside `ficha.json` together, then its name in the scripts that use it; an approved sheet then needs her approval again.

`elenco` lists every series and sheet, with `situacao` (`rascunho`, `aprovado`, `desatualizado`), `abertos` and `propostas`. The approval of a sheet is always hers, whatever her Autonomia.
