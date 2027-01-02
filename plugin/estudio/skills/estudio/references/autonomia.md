# Autonomia: who decides each stop

Her Perfil's `autonomia` (in `estado`) decides who closes each stop of a Vídeo. This file is the single source: the skills point here instead of restating it.

| Autonomia | Who decides |
|---|---|
| `baixa`, `média` | She decides every stop. `média` only skips the briefing questions the Kit already answers and merges the Plano and Quadros into one Gate when the Kit defines the style. |
| `alta` | **Result first.** You decide every stop below and she sees the result: the version of the edit (with its Shorts, when they exist) and the list of what you decided. The topic and its Aposta are the one exception: they wait for her unless her Perfil says the studio chooses them ([The Aposta under `alta`](#the-aposta-under-alta)). The end of a stage is no stop: go on with the next skill (the [plano skill](../../plano/SKILL.md), then the [edicao skill](../../edicao/SKILL.md)) in the same answer, and end it only at the Aposta that waits for her, at a stop a refusal handed back to her, or at her review. |

## What you decide under `alta`

Each stop runs through one command, unless its row names another, which records it, counts it and lists it in the Vídeo's `aprovacoes-automaticas.json`:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" aprovar-automatico "." "<projeto>" "<nome do vídeo>" "<gate>" '{"decisao": "<one pt-BR line: what you chose and the alternative>"}'
```

| Stop | `<gate>` | What you do |
|---|---|---|
| The topic (Ideia), only when `perfil.aposta` is `do estúdio` and its niche class is `dentro` or `borda` | `tema` | Pick your recommendation from the shortlist; add `"escolha": {tema, foco, fontes, nicho, nichoMotivo, aposta}` as `escolher-tema` takes it, the `aposta` the Estrategista de embalagem wrote for the topic, with the evidence she confirmed or vidIQ read through a cleared query (`outlier`, `volume`, `concorrencia`, and `origem` saying where each came from) when there is any. A topic whose Validação do tema is `parcial` or `sem validação` is chosen all the same: the validation warns and never blocks. |
| A promise the research killed (Pesquisa or Roteiro), only when `perfil.aposta` is `do estúdio` | `promessa` | The Aposta the Estrategista de embalagem wrote for the same topic; add `"escolha": {aposta, motivo}` as `trocar-promessa` takes it, `motivo` being one line on why the earlier promise fell, and a `decisao` that names the promise that fell, why and the one you chose. The replaced promise stays in the Vídeo's record ([novo-video](../../novo-video/SKILL.md#pesquisa-and-roteiro-the-dossiê-and-the-script)). |
| The Verificador's doubts | `decisao` | Take the answer the sources support best, change the script, record one `decisao` per doubt. |
| The script and Dossiê | `roteiro` | Once both Críticos' verdicts on this exact text are recorded with `registrar-veredito`: the Verificador's `aprovado`, and the Crítico de roteiro's `aprovado` or its yield after two rejections in a row. What the Crítico de roteiro left open comes back as `pontoEmAberto` and goes into the list below. |
| The Narração | `narracao` | Once its alignment is `pronto`; tell her where `narracao.wav` is. |
| The Plano and Quadros | `plano-e-quadros`, or `plano` then `quadros` | The recommended direction and Quadro. |
| The cost in dollars | `custo` | Within the Kit's ceilings only; add `"custoEstimado"` to replace the Plano's. |
| The internal review's escalation | `escalada` | Follow the Críticos' recommended direction, once per version. |
| A word the voice got wrong after the Narração was locked | `decisao`, recorded by `reabrir-trechos` itself | Send the one line as `decisao` in its request ([novo-video](../../novo-video/SKILL.md#reopening-a-few-stretches-after-the-lock)). |
| A defect the studio finds in a version its Críticos approved, before she decides it | `decisao`, recorded by `refazer-versao` itself | Make the next version and show her what changed ([edicao](../../edicao/SKILL.md#a-defect-found-after-the-críticos-approved)). |
| Any other question a skill would ask her (a Short's script and voice cost, a pace, another picture for a shot during the build, a taste call), except a program to download onto her computer, such as the depth of the photos, which always waits for her own yes | `decisao` | Choose the recommended option. A Short's decision carries its own `pontoEmAberto` when its Crítico de roteiro yielded. |

Never ask her these with a typed approval sentence. A refusal hands the stop back to her, as the skill describes: `over-budget` and `no-ceiling` (the cost passes the Kit's ceiling, or the Kit has none), `already-decided` (the version escalated a second time: open her review and name the open point), `not-eligible` (her Autonomia is not `alta`), `aposta-is-hers` (her Perfil keeps the Aposta hers, the topic and a promise the research killed, see below), `outside-niche` (the topic is `fora`, see below). The script's `roteiro` stop refuses `no-verdict`, `verdict-outdated`, `verdict-rejected` and `verdict-doubts` at any Autonomia: those go back to the Crítico they name in `critico`, not to her ([novo-video](../../novo-video/SKILL.md#pesquisa-and-roteiro-the-dossiê-and-the-script)).

## The Aposta under alta

The topic Gate is where she chooses the Aposta: the topic with its promise, its titles and its thumbnail's idea. Under `alta` it stays hers by default, because it is the one decision that shapes every step after it. Her Perfil's `aposta` (in `estado`, `perfil.aposta`) says who chooses:

| `perfil.aposta` | Who chooses the topic and its Aposta |
|---|---|
| `minha` | She does. It is also what a Perfil with no answer reads as, and what a value the studio does not know is treated as. Show the shortlist at the Gate and ask her, as under any other Autonomia, and do the same when the research kills the promise she chose and a new one is needed. `aprovar-automatico` with the gate `tema` or `promessa` is refused with `aposta-is-hers`: nothing is recorded and the Vídeo stays where it was. |
| `do estúdio` | You do, with `aprovar-automatico` and the gate `tema`, as the table above says, and the gate `promessa` for the new promise when the research kills the first. Each choice is counted and listed among "Decisões que tomei". |

The option changes nothing under `baixa` and `média`, where the Gate is hers anyway (`not-eligible`), and nothing after the topic: every other stop under `alta` is yours. A topic outside the niche is hers whatever the option says. She changes the option with `/estudio:perfil`.

## Freeing the disk

Deleting the files of a published Vídeo ([edicao](../../edicao/SKILL.md) step 9) does not follow her Autonomia: it cannot be undone, so it has an answer of its own, `perfil.limpeza`, recorded by `registrar-limpeza`. With `automática` you show her the list and clean the drafts, the images and the narration once each stage is released, without a question; with `perguntar`, or with no answer, she says yes to each list. Her `automática` covers what she publishes from the day she gave it. The delivered files, everything of a Short she discarded and a Vídeo older than that answer are hers: `limpar-publicado` refuses them from you with `final-needs-her-word`, `discarded-needs-her-word` and `older-needs-her-word`.

## What stays hers at any Autonomia

Higgsfield credits and Higgsedit (her account), the Pré-corte (it changes her recording), the Kit de marca and its learnings (her identity), the issue drafts, her answer to a Hipótese de desempenho (the gate `hipotese`, with the one test kept beside it) and her word that a Vídeo tries that test, a cost over the Kit's ceilings, an Exceção (a defect the Revisor de plataforma rejected and she keeps, the gate `excecao`, recorded by `registrar-excecao` only with what she wrote), and her review of the edit. `aprovar-automatico` refuses these with `never-automatic`. Her answer to a hypothesis is never a `decisao`: it is recorded by `registrar-hipotese` (and the Vídeo that tries its test by `registrar-tentativa`) only with what she said ([edicao](../../edicao/SKILL.md) step 8).

A topic outside the channel's niche (`nicho` `fora`) is hers too, but it has a refusal of its own: `aprovar-automatico` with the gate `tema` answers `outside-niche` whether or not the request carries `nichoConfirmado`, because a confirmation you give is not hers, and the Vídeo stays in `Ideia`. Ask her, in the shortlist's own question, and only when she says yes run `escolher-tema` with `"nichoConfirmado": true` ([novo-video](../../novo-video/SKILL.md#ideia-the-outliers-and-the-topic)). Her yes to a topic the channel already covered (`mesmoAssim`) is a different question: it never confirms the niche, and the reverse.

## Showing what you decided

When her review opens, put **Decisões que tomei** above the stills: each entry of `aprovacoesAutomaticas` in `estado` with its `decisao`, in order, one line each. An entry with a `pontoEmAberto` (the script's or a Short's, when the Crítico de roteiro yielded) says on its line what that Crítico still found, word for word. Her notes on any of them reopen only that decision: redo the work from that stop, keeping the rest. A shot of the Plano of a Narrado Vídeo is changed as "A change to the Plano during the build" of the [edicao skill](../../edicao/SKILL.md) says, never by approving the Plano again.
