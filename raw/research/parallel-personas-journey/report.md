# Parallel personas journey: from an approved Plano to the first version, with the waiting time measured

Spec #175, ticket #189. Measured on 2026-12-20, 13:35 to 16:03 (-03:00), on the maintainer's computer inside WSL2: an Intel i7-10700K shown as 12 logical processors, 7.9 GB of RAM, an NVIDIA RTX 3060 with 12 GB, Node 26.13.1, Claude Code 2.1.353, the plugin `estudio` 0.8.0. The Diretor ran on `claude-opus-5-5`, each persona on the model its file pins, and the archive search and the viewer's judgments on the Antigravity CLI (`agy`, `gemini-4-neon-high`). The run was keyless: no Gemini key, no paid call, and the voice is Kokoro `pm_alex`.

A Narrado Vídeo of 25 s (six scenes, four of them archive photographs) was driven from its approved Plano to its first version with `verify-estudio`, one creator message in pt-BR and one question she asks while the personas work, through `verify-estudio stream` so that she can talk to the Diretor while a persona runs. Four runs belong to this ticket; the evidence stays in `.git/verify-estudio/runs/t189-a` to `t189-d` of the checkout that ran them, never in git, and [t189-a.json](t189-a.json) to [t189-d.json](t189-d.json) are what `node scripts/journey-parallel-steps.mjs <run folder>` prints for each.

## Headline

| Run | What it drove | Time that passed | Sum of the steps | Estimated time saved |
|---|---|---:|---:|---:|
| `t189-a` | the whole build from an approved Plano, archive search included, plugin at `a28a58a` | 69:48 | 71:51 | 2:03 |
| `t189-d` | the build after the archive search, with the Shorts and the thumbnails made during it, plugin at `d587667` | 19:01 | 42:39 | 23:37 |

- **The saving is an estimate of the old order, not a second journey.** It is the sum of the durations of the steps minus the time that passed: what the same steps would have taken one after the other, assuming each lasts as long alone as it did beside the others. Nobody ran the old order.
- **`t189-a`, the order of the plugin at `a28a58a`.** The archive search (49:39, two rounds) ran together with the audio mix (0:03) and the packaging (2:18); the first version waited for the search and was ready at 69:48. 2:03 were saved, all of them the packaging. No Short was written and no thumbnail was placed in the whole run, although the skill says to.
- **`t189-d`, after the fix of this ticket.** The Diretor created the three Shorts in its second minute, had their scripts judged beside the packaging and the preview, placed the three thumbnails in one call before the build's render and had the first version at 18:31. All of it was ready by 19:01, where one step after the other it would have taken 42:39: 23:37 saved. The first version itself was not faster: it needs only the build, and the build did not wait for anything.
- The creator talked with the Diretor while personas worked in every run: 5 messages in `t189-a`, 3 of them while a step ran, answered in 11 s, 18 s and 61 s; 1 in `t189-d`, answered in 13 s with the Shorts, the packaging and the build all running.
- No two renders overlapped (4 in `t189-a`, 5 in `t189-d`), and nothing was paid in any run: no Vídeo of these runs had an `ia` shot or a cost Gate, so no image, no thumbnail and no voice was bought.

## The steps

`t189-a` (the archive search is the long step: the first round of 20 minutes was refused, see Findings, and the second took 29):

| Step | Start | End | Duration |
|---|---:|---:|---:|
| archive search | 0:00 | 49:39 | 49:39 |
| audio mix | 0:03 | 0:06 | 0:03 |
| packaging and thumbnails | 0:14 | 2:32 | 2:18 |
| first version | 49:57 | 69:48 | 19:51 |

`t189-d` (the photographs were already in, so there was no archive search; see the stand-ins):

| Step | Start | End | Duration |
|---|---:|---:|---:|
| audio mix | 0:00 | 0:02 | 0:02 |
| packaging and thumbnails | 0:45 | 19:01 | 18:17 |
| Shorts' scripts | 0:58 | 8:26 | 7:28 |
| first version | 1:38 | 18:31 | 16:52 |

Time is from the start of the first step. The first version ends when its first render is joined; what follows (the internal review and its fixes) is not part of it. In `t189-d` the packaging and the Shorts ran together for 7:28, the packaging and the build for 16:52, and the Shorts and the build for 6:48.

## What is not proved

- **The AI images.** The Artista generativo draws only the `ia` shots of a Vídeo whose cost Gate she approved, with a Gemini key, and a keyless run has neither. No run started it, so that its start with the other two parts, and the cost Gate before its first image, were not seen live. What stands for them is `tests/edicao-paralelo.test.mjs` and `tests/custo.test.mjs`. UNVERIFIED until a run with a key typed by the maintainer.
- **One transcript with everything.** `t189-a` shows the archive search overlapping the mix and the packaging, and no Short or thumbnail; `t189-d` shows the Shorts and the thumbnails overlapping the build, and no archive search (the photographs were given). Each overlap is seen live in one run, and no single transcript shows them all.
- **A Gate before a payment.** No Vídeo of these runs had a cost Gate or paid anything, so `payments` is empty in each and the order of a Gate and a payment was never seen live. What stands for it: `tests/custo.test.mjs` (no image before the cost Gate) and `tests/journey-parallel-steps.test.mjs` (the script flags a spending call that comes before its Gate).
- **The Shorts' narration and render.** The runs stopped at the internal review of the first version, with the Shorts judged and not narrated.
- **The full gate.** `node scripts/check.mjs` waits for the suite gate; the scoped tests of this ticket are green.

## Limits of the estimate

- One sample for each run. The Critics' loop alone moves a journey by many minutes: `t189-a` spent 13:36 on four judgments of the preview, three of them rejections.
- A step's duration is its first call to its last end, so it holds the waits inside it: the packaging's 18:17 in `t189-d` is mostly two personas waiting for the Diretor, who was busy with the Shorts and the preview, and for a free render slot. Written one after the other the packaging would take less than that, so the saving of `t189-d` is an upper bound.
- The steps shared one computer, one network and one `agy` quota, which alone could make each of them slower than it would be alone, so the estimate may also be too low.
- The creator's answers to the Diretor's questions are inside the steps (0:41, 3:31 and 1:38 in `t189-a`).
- The two journeys do not share a Plano state: `t189-a` found the archive photographs, `t189-d` was given them.
- The measure is of this Vídeo (25 s, four photographs, two cards). A longer Vídeo has a longer search and a longer render.

## Findings

- **The Shorts and the thumbnails were not made during the build, absorbed.** In `t189-a`, `t189-b` and `t189-c` the Diretor ran no `novo-curto` and no `miniatura` before the Entrega, with the skill text saying it (`t189-b`: a paragraph before the preview; `t189-c`: the Shorts in the turn of item 1). Asked why in `t189-c`, it answered that it had seen the instruction and decided on its own that three Shorts made no sense for a 25 s Vídeo. The fix is in code: `estado` gives a long Narrado Vídeo being built a `curtosFaltando`, and the skill says the length of the Vídeo never lowers the number. In `t189-d`, with the field, the Diretor created the three Shorts at 0:58 (`novo-curto`, then the Verificador de fatos and the Crítico de roteiro of each in the background, and the Crítico do espectador's `judge_as_viewer` of the three beside the preview's). `tests/estado-curtos.test.mjs` and `tests/edicao-paralelo.test.mjs`.
- **The measuring script missed two things the journey showed, absorbed.** A message of the creator sent while the Diretor worked reaches the transcript as a queued command, not a user message; and the render the Motion designer runs from the script the studio wrote does not name the render driver. Both are counted now: `tests/journey-parallel-steps.test.mjs`.
- **A Plano that shows one photograph in two shots costs a second round of archive search, reported in #262.** The seeded Plano asked for "the same photo, now with a slow zoom" in scene 6. `conclude_archive_search` refused the Lista (`file-shared`), the Pesquisador searched 29 more minutes and found no second photograph, and the Diretor kept the scene on the photograph of scene 4 at the creator's word, where the Crítico do espectador rejected the preview three times in a row (`trecho-parado`, then `repeticao` twice) before it yielded. The Diretor saved issue drafts 001 and 003 of the run with the details.
- **An approved Quadro with a Kit change never reaches the render, reported in #263.** The Plano's "O que muda do Kit" (dark cards) is one line of `video.md`, and `NarradoLongo` reads the card colour only from the channel's Kit, so the preview drew white cards and the Diretor asked her to change the channel's Kit. Card words also enter on a fixed stagger from the start of the shot, not when the Narração says them (a card showed its words 3 s before the Narração said them). Draft 002 of the run.
- The edits of the verify-estudio feature map that cover this order are a patch, because a ticket run may not edit the App recipe: it is the comment https://github.com/rodrigorjsf/studio/issues/253#issuecomment-7892811160, and it passes `tests/verify-estudio-recipe.test.mjs` on a clean copy of the tree.
- The Diretor's other questions (a photograph that does not show what the Plano describes) were answered by the creator in 1:38 to 3:31; the Plano was changed once by the Roteirista-estrategista at her word.

## Stand-ins

The Estúdio was seeded, not driven: the first session, the Projeto, the Kit with its five approved thumbnail layouts, the Ideia, Pesquisa, Roteiro, Narração and Plano stages come from earlier runs (`t138-narracao-after`, `t247-a`), and `t189-c` and `t189-d` were also given the photographs, the Registro de licenças and the dark-card Kit that `t189-a` ended with. Every step is in the `stand-ins.md` of each run. The Estúdio's `node_modules` is a folder of links to the repository's packages. The five-hour window of the account went from 0.04 to 0.30 and the weekly one from 0.81 to 0.84 over the four runs; `agy` went from 100% to 67% of its five-hour limit and from 56% to 47% of its weekly one.
