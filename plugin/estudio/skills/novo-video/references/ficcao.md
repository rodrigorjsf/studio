# A Vídeo of a Ficção Projeto

A **Ficção** Vídeo is one story, or one teaser, of one series. It has no recording, no Dossiê, no topic from numbers and no Aposta. It moves `Ideia` → `Roteiro` → `Pré-produção` → `Geração`: the story is closed on paper, then heard and seen whole as a sketch, and only then are its shots generated and paid for, one yes of hers at a time. This page takes it to the approved script; [producao-de-ficcao.md](producao-de-ficcao.md) takes it from there.

**What the studio does not do yet:** the final montage, the internal review and the delivery of a story. It ends with every shot accepted and a run-through of the episode (`previa`), with the lines and the music in place. Say that to her in one line when the Vídeo starts, so she never waits for a step that does not exist.

Whenever you are unsure where the Vídeo stands or who works on it, ask the studio, never your memory:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" fluxo "." "<projeto>" "<nome do vídeo>"
```

It answers the stages of this kind with who makes, who judges and what she approves in each, the records that hold the Projeto's settings, and `agora`, the stage the Vídeo is in with its guide.

Create the Vídeo with a working name and no recording:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" novo-video "." "<projeto>" "<nome do vídeo>"
```

`reason: "ficcao-has-no-recording"` means a recording was passed: never pass one. A command of a stage fiction does not have answers `reason: "ficcao-stage-not-built"` and changes nothing: tell her that stage does not exist yet, and never work round it.

## The records

What the stories have in common is written once and followed by every Vídeo. Each record is read with `registro`, changed with `gravar-registro` (only the fields that change; `null` takes one out) and approved item by item with `aprovar-registro`:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registro "." "<projeto>" "<registro>" ["<nome do vídeo>"]
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" gravar-registro "." "<projeto>" "<registro>" '<json>' ["<nome do vídeo>"]
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" aprovar-registro "." "<projeto>" "<registro>" '{"itens": ["<item>"]}' ["<nome do vídeo>"]
```

| Record | Of | Holds |
|---|---|---|
| `ideias` | the Projeto | the ideas proposed, chosen and put aside, with her words and the five traits a repeated story is found by |
| `continuidade` | the Projeto | for each series: its end, its order of time, each character as the last episode left it, the clues with their payoff, the episodes |
| `vozes` | the Projeto | the one voice of each character: service, voice, parameters, a sample, the right to use it, and the `candidatas` she heard |
| `trilha` | the Projeto | the music: identity, service and its limits, singers, themes and their versions with the request that made each |
| `geracao` | the Projeto | the pictures: service, which model does each job with its price and its date, the fixed words of the style, the method |
| `falas`, `trilha-do-video`, `esboco`, `decupagem` | the Vídeo | the recorded lines, the cue sheet, the sketch, the shots |

- `registro` answers in `forma` every field the record takes and what goes in each: write from it, never from memory.
- `itens` says of each item what is open (`abertos`) and its `situacao`: `rascunho`, `aprovado` or `desatualizado` (it changed after her yes). `avisos` do not block: read them, and fix them or say why they stay.
- **Her decisions and the studio's ideas never mix.** An idea nobody took is in `propostas`, `{"campo", "valor", "motivo"}`; when she takes it, write the field and take the suggestion out. "The recommended one" is not an answer: it counts as open.
- **`aprovar-registro` runs only on her explicit yes** to that item, shown in plain pt-BR with no field names. `open-fields` means ask her, never fill one so the command passes.
- A file of hers that says a thing is decided is her word: write it in the record and tell her what you took from where.

## 1. Ideia

Settle with her: which series, who is in it, how long, and what the person watching feels at the end. Run `elenco "." "<projeto>"` first. A character with no sheet, or with one still open, goes through [the character sheets](../../novo-projeto/references/ficcao.md#the-character-sheets); a series that does not exist, through [the series](../../novo-projeto/references/ficcao.md#the-series).

1. **She brought a story.** Write it in `ideias` with its five `tracos`, `"situacao": "escolhida"`, `video` and `palavrasDela`, her words that chose it. Go to 3.
2. **She wants ideas.** Send the `autor-de-ficcao` agent with `<tarefa>` `ideias`, her request, the series, the paths its page asks for and the two Cadernos. It writes three in the record.
3. **The Crítico de ficção reads each idea before she does**: the `critico-de-ficcao` agent with `<olhar>` `tema` and the idea's id as `<alvo>`. Record its answer, as [below](#the-crítico-de-ficção). An idea rejected goes back to its Autor with the reasons; one she brought is never sent back or hidden: say the reasons to her in one line each and let her decide.
4. **She chooses.** Show her the ideas that stood, each in three lines: who wants what, the turn, how it ends, and what it repeats, when it does. Her choice goes in the record, with her words, and the ones she refuses become `descartada` with hers too:

   ```bash
   "<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" gravar-registro "." "<projeto>" ideias '{"ideias": {"I07": {"situacao": "escolhida", "palavrasDela": "<her words>", "video": "<nome do vídeo>"}}}'
   "<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registrar-video "." "<projeto>" "<nome do vídeo>" '{"status": "Roteiro"}'
   ```

### The Crítico de ficção

It has five looks, each at the last moment a change is still cheap: `tema`, `continuidade`, `trilha`, `prontidao` and `tomada`. Give it the look, the target, the paths its page asks for and its last verdict on that target. Record every answer:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registrar-parecer "." "<projeto>" '{"olhar": "tema", "alvo": "I07", "veredito": "aprovado" | "reprovado", "motivos": ["<código>: <frase>"], "comentarios": [], "custo": {"tokens": <n>, "segundos": <n>}}' ["<nome do vídeo>"]
```

`proximo` says what comes: `aprovar` (go on), `corrigir` (back to who made it, with every reason word for word, then a new verdict) or `escalar` (three rejections in a row: stop, and take the matter to her with the reasons in plain words). A verdict speaks only of what it read: change the target and it is asked again. `unknown-target` means the record has no such item.

## 2. Roteiro

**First, the place of the story in its series.** The end of the series (`fim`) and its order of time (`epocas`) are hers and closed before the first script; then the episode itself: what it receives, changes and leaves. Send the `autor-de-ficcao` with `<tarefa>` `episodio`, then the `critico-de-ficcao` with `<olhar>` `continuidade` and `<série>/<episódio>`, record its answer, show her the episode in five lines, and on her yes approve the series' item and the episode's in `continuidade`. A teaser that belongs to no episode still gets one entry, so the next story knows what was shown.

**Then the script.** When she brings one of her own, carry it over as it is: do not rewrite a line she wrote, and show her separately anything you would change. When she does not, the `autor-de-ficcao` writes it with `<tarefa>` `roteiro`, from the Kit (`fazer`, `evitar`, `glossario`), the series' `serie.json` and the sheet of every character in the story.

The script is `roteiro-de-ficcao.json` in the Vídeo folder:

```json
{
  "schemaVersion": 1,
  "titulo": "<título>",
  "serie": "<série>",
  "duracaoSeg": 12,
  "quadrosPorSegundo": 24,
  "avisoDeAbertura": null,
  "estilos": [{ "nome": "vinheta", "descricao": "<a style only this Vídeo uses>" }],
  "vozes": [{ "nome": "<someone only heard>", "descricao": "<how it sounds>" }],
  "cenas": [
    {
      "id": "C01", "inicio": 0, "fim": 12, "estilo": "<style>", "personagens": ["<personagem>"],
      "imagem": "<what is seen>", "camera": "<how it is framed and moves>",
      "som": [{ "em": 0, "descricao": "<what is heard, or silence>" }],
      "falas": [
        { "id": "F01", "quem": "<personagem>", "inicio": 0.5, "fim": 2.5, "texto": "<the words>", "modo": "em-cena", "intencao": "<how it is said>" }
      ]
    }
  ],
  "aprovacao": null
}
```

- Times are seconds from the start. Scenes follow each other with no gap; a line may run over a cut.
- `modo` is `em-cena` (seen speaking), `fora-de-quadro` (heard, in the place), `narracao` (tells the story) or `efeito` (a shout, a breath, a laugh).
- `avisoDeAbertura` is the notice shown before the story, when a rule of hers asks for one.
- Never write `aprovacao`: only the command does.

Check it until `pronto` is `true`:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" roteiro-de-ficcao "." "<projeto>" "<nome do vídeo>"
```

`errors` (the file has a wrong shape) and `problemas` must be fixed. `avisos` do not block: `line-too-fast` and `lines-overlap` may be what she wants, and `sheet-not-approved` is said to her in one line, with who it is.

### The Crítico de roteiro

Send the script to the `critico-de-roteiro` agent before she sees it. Say in the message that it is a **Ficção** script and give the absolute paths of `roteiro-de-ficcao.json` as the script, of the Kit, of the series' `serie.json`, of the sheet of each character in it, of `roteiro-vereditos.json` and of the two Cadernos. It is the only Crítico of the script's text: there is no Dossiê, so the Verificador de fatos has nothing to judge. Record its answer:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registrar-veredito "." "<projeto>" "<nome do vídeo>" '{"critico": "critico-de-roteiro", "veredito": "aprovado" | "reprovado", "motivos": ["<código>: <frase>"], "custo": {"tokens": <n>, "segundos": <n>}}'
```

Its answer to you is read as in [the script's turns](../SKILL.md#pesquisa-and-roteiro-the-dossiê-and-the-script). A line she wrote herself is changed only with her yes, even when the Crítico rejects it. Any change of the script needs a new verdict.

### Her approval

Open the Gate first, so `estado` says the script waits for her even when the session ends here:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registrar-video "." "<projeto>" "<nome do vídeo>" '{"gate": "aberto"}'
```

Show her the story in plain pt-BR: the scenes in order, each line with who says it, the length, and what is still open in the sheets. When the Crítico de roteiro rejected the script twice and gave way, say its open point in one line now, before she answers, above all a `quebra-de-regra`: it is her rule. Ask one question: "aprovar" or "pedir mudanças". On her explicit yes:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" aprovar-roteiro-de-ficcao "." "<projeto>" "<nome do vídeo>"
```

| Result | What to do |
|---|---|
| `approved: true` | The script is approved. Say any `avisos` in one line each, move the Vídeo on with `registrar-video` and `{"status": "Pré-produção"}`, and follow [producao-de-ficcao.md](producao-de-ficcao.md#pré-produção). When she wanted only the script, leave it in `Roteiro` or archive it, as she says. |
| `reason: "not-ready"`, `"invalid-roteiro"`, `"no-roteiro"` | Fix what `problemas` or `errors` names, and get a new verdict. |
| `reason: "no-verdict"`, `"verdict-outdated"`, `"verdict-rejected"` | The Crítico de roteiro has not approved this text. Go back to it. |
| `reason: "not-roteiro"`, `"already-approved"` | Run `estado` and say where it stands. |

This approval is always hers, whatever her Autonomia. A change after it makes the script `desatualizado` in `estado`: verdict and approval again, and with them the sketch and the shots, which follow it.

When she gives a story up, or is done with it, `registrar-video` with `{"status": "Arquivado"}` puts it away; `arquivar` belongs to the other kinds.
