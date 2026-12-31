# A Vídeo of a Ficção Projeto

A **Ficção** Vídeo is one story, or one teaser, of one series. It has no recording, no Dossiê, no topic from numbers and no Aposta. It moves `Ideia` → `Roteiro`, and **the studio's work on it ends with an approved script**: drawing, voices, animation and editing of fiction are not built yet. Say that to her in one line when the Vídeo starts, so she never waits for a next step that does not exist.

Create it with a working name and no recording:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" novo-video "." "<projeto>" "<nome do vídeo>"
```

`reason: "ficcao-has-no-recording"` means a recording was passed: never pass one. A command of a stage fiction does not have answers `reason: "ficcao-stage-not-built"` and changes nothing: tell her that stage does not exist yet, and never work round it.

## Ideia

Settle with her, in one short conversation: which series, who is in it, how long, what happens and what the person watching feels at the end. Run `elenco "." "<projeto>"` first. A character with no sheet, or with one still open, goes through [the character sheets](../../novo-projeto/references/ficcao.md#the-character-sheets); a series that does not exist, through [the series](../../novo-projeto/references/ficcao.md#the-series). Then record the move:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registrar-video "." "<projeto>" "<nome do vídeo>" '{"status": "Roteiro"}'
```

## Roteiro

Read the Kit (`fazer`, `evitar`, `glossario`), the series' `serie.json` and the sheet of every character in the story. When she brings a script of her own, carry it over as it is: do not rewrite a line she wrote, and show her separately anything you would change.

Write `roteiro-de-ficcao.json` in the Vídeo folder:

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

## The Crítico de roteiro

Send the script to the `critico-de-roteiro` agent before she sees it. Say in the message that it is a **Ficção** script and give the absolute paths of `roteiro-de-ficcao.json` as the script, of the Kit, of the series' `serie.json`, of the sheet of each character in it, of `roteiro-vereditos.json` and of the two Cadernos. It is the only Crítico of a Ficção script: there is no Dossiê, so the Verificador de fatos has nothing to judge. Record its answer:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" registrar-veredito "." "<projeto>" "<nome do vídeo>" '{"critico": "critico-de-roteiro", "veredito": "aprovado" | "reprovado", "motivos": ["<código>: <frase>"], "custo": {"tokens": <n>, "segundos": <n>}}'
```

Its answer to you is read as in [the script's turns](../SKILL.md#pesquisa-and-roteiro-the-dossiê-and-the-script). A line she wrote herself is changed only with her yes, even when the Crítico rejects it. Any change of the script needs a new verdict.

## Her approval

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
| `approved: true` | The script is approved, and the Vídeo stays in `Roteiro`. Say any `avisos` in one line each, and that the next stage of fiction does not exist in the studio yet. |
| `reason: "not-ready"`, `"invalid-roteiro"`, `"no-roteiro"` | Fix what `problemas` or `errors` names, and get a new verdict. |
| `reason: "no-verdict"`, `"verdict-outdated"`, `"verdict-rejected"` | The Crítico de roteiro has not approved this text. Go back to it. |
| `reason: "not-roteiro"`, `"already-approved"` | Run `estado` and say where it stands. |

This approval is always hers, whatever her Autonomia. A change after it makes the script `desatualizado` in `estado`: verdict and approval again.

When she gives a story up, or is done with it, `registrar-video` with `{"status": "Arquivado"}` puts it away; `arquivar` belongs to the other kinds.
