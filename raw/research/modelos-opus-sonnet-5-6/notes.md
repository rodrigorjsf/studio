# Opus 5.6 and Sonnet 5.6: model, effort and instructions per persona

Research notes, accessed 2026-12-25. Goal: pick `model` and `effort` for the 18 personas and the 8 skills, and change the instructions where the rework came from them and not from the model.

Reliability:

- **[3p]** and **[vendor]** pages were read through a fetch tool that summarises the page. The figures were copied from those summaries, not from a downloaded file.
- **[measured]** was counted from the records of real Vídeos (the verdicts of each round, the versions of each script and their costs).

## Benchmarks by effort

Artificial Analysis, intelligence index / output tokens per task / minutes per task [3p]
(https://artificialanalysis.ai/models/claude-opus-5-6, https://artificialanalysis.ai/models/claude-sonnet-5-6):

| Effort | Opus 5.6 | Sonnet 5.6 |
|---|---|---|
| low | 59 / 30.9k / 4.4 | 46 / 24.6k / 2.6 |
| medium | 59 / 34.4k / 4.7 | 49 / 32.1k / 3.4 |
| high | 61 / 44.8k / 6.0 | 54 / 56.7k / 5.9 |
| xhigh | 62 / 68.2k / 9.1 | 57 / 100k / 10.3 |
| max | 65 / 200k / 26.6 | 59 / 223k / 22.0 |

- At `medium`, Opus went from 45 to 59 and Sonnet from 28 to 49 between 5.5 and 5.6, at the same token prices ($4 / $20 and $2 / $10 per million) [vendor] (https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6). The 5.5 research of this repo has other figures for the 5.5 models at `medium` in the same index (51 and 41); the two were not reconciled, so the size of the gain is uncertain.
- Sonnet 5.6 found 94% of the errors planted in 540 pages, Sonnet 5.5 65%. Opus 5.6 has no figure in that test [vendor, same page].
- Opus: hallucination rate from 50% to 31% [3p] (https://the-decoder.com/anthropic-launches-claude-opus-5-6-and-sonnet-5-6-with-improved-computer-use-and-spatial-reasoning/).
- FrontierCode, Opus 5.6 by effort: low 56.2, medium 56.0, high 55.7, xhigh 57.6, max 56.0 [3p] (https://aihubmix.com/blog/claude-opus-5-6-effort-levels-medium-high-xhigh-or-max). More effort bought no code quality there.

Reading: Sonnet at `high` costs more tokens than Opus at `medium` and scores lower, so Sonnet `high` is kept for work that a command or a table of codes holds, and Sonnet `xhigh` is not used at all. Opus above `medium` gains little on average, so `high` is kept for the three personas whose misses cost whole rounds.

## Measured rework

Rounds of four long Vídeos of a Narrado channel, December 2026 [measured]:

- **Verificador de fatos.** One script took eight rounds, 818,894 tokens and 43 minutes. Of the 31 reasons it gave after the first round, 29 quoted a sentence that was already in an earlier version, 23 of them in the first. It found them late; the fixes did not create them. Its instructions capped the verdict at 250 words.
- **Shorts.** Three Short scripts of 105 to 117 words were rejected with `script-size`, held to the long template's 1,584 to 1,936 words.
- **Guardião da marca.** It approved versions of two Vídeos whose pictures were swapped later. One approved version held about 34 pictures of another era or with letters in them. No persona had the job of holding a picture against the narration.
- **Roteirista-estrategista.** The first Plano of three Vídeos in a row was rejected by the Crítico do espectador (8, 6 and 2 reasons), each time for a stretch where nothing changes or a repetition.
- **Artista generativo.** Era, letters, faces and one building wrong in two Vídeos.
- **Crítico de roteiro.** Approved every recorded turn, mostly in 7 to 21 seconds, with nothing in the verdict to show what the approval rested on.
- **Revisor de plataforma.** Repeated rejections were caption speed on a fast voice, which the template causes (issue #170).
- **QC técnico.** Its errors came from the measuring tools.
- **Diretor de arte, Estrategista de embalagem.** No rework in the records read. **Editor de pré-corte, Montador Higgsedit.** Not used on this channel, so nothing was measured.

## Mapping adopted for 0.9.2

| Model · effort | Personas and skills | Why |
|---|---|---|
| Opus 5.6 · high | Verificador de fatos, Guardião da marca, Roteirista-estrategista; skill `novo-video` | a miss costs a whole round, a render or paid images; the skill writes the script and the Dossiê |
| Opus 5.6 · medium | Artista generativo, Crítico de roteiro, Motion designer, Diretor de arte, Estrategista de embalagem, Analista do canal; the other seven skills | judgment or composition, few or no rounds lost |
| Sonnet 5.6 · high | QC técnico, Revisor de plataforma, Crítico do espectador, Editor de pré-corte, Montador Higgsedit | reads closely against a table of codes or a command |
| Sonnet 5.6 · medium | Assistente de edição, Finalizador, Pesquisador de arquivo, Social media | runs commands and follows a fixed procedure that a check holds |

## Instructions changed with it

- **Verdicts carry every problem at once.** The word caps on rejections (150 to 250 words) are gone, because they contradicted "one reason per problem". An approval stays short.
- **A Short is measured as a Short:** 20 to 60 seconds at the channel's pace, with no tolerance, because a longer one is refused once its voice is paid for.
- **Pictures are held against the words** for era, place, object and quantity, by the Artista when it draws, by the Guardião in the Plano and in each version. The Guardião also rejects lettering, a logo, a generated document or a real person's face in an `ia` picture, and says how many shots it checked.
- **The Roteirista reads its own shot list as the viewer** with the four codes that rejected it, before it reports, and writes era, place, object and quantity into each `visual`.
- **An approval of the Crítico de roteiro quotes** the sentences for the hook, the promise and its payment.
- **Reports of the Autores** lost their word caps, and those of the Artista, the Diretor de arte, the Finalizador, the Montador Higgsedit and the Motion designer also say what failed, what was assumed and what was not looked at. The 5.6 models write short by default, and a cap makes them leave items out.
- **Left alone:** the Pesquisador de arquivo, and every rule with no sign of trouble in the records.

## Gaps

- No persona was run on both models over the same input: the mapping rests on benchmarks and on the count above, not on a side-by-side test. The first version of the script counted above, with its 32 known problems, is a ready test set for the Verificador.
- Opus 5.6 has no published figure in the planted-errors test.
- The rework was counted by hand on one channel, on Vídeos made with the 5.5 models.
