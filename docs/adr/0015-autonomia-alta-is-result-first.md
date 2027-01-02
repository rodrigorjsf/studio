# Autonomia alta is result first: the Diretor decides up to her review, within the Kit's cost ceilings

The first real Narrado Vídeo (Vídeo 01, 27:45, plus three Shorts) took about 10 typed approvals in its last two days alone, and many more before them. Her Perfil said `média`, which made no Gate automatic, and even `alta` only covered the Plano, the Quadros and the Narração. The topic, the script, the Verificador's doubts, every cost in dollars (down to USD 0.035 for three Short narrations, under a Kit ceiling of USD 4 per Vídeo she had already approved), the internal review's escalations on matters of taste and each Short's own stops all waited for her. The rule "never approved on her behalf, whatever her Autonomia" was repeated across nine skill files. She asked for the opposite flow: the studio does the whole Vídeo, shows the result, and she adjusts or approves from it.

We decided:

- **`alta` means result first.** `aprovar-automatico` lets the Diretor decide the topic (`tema`), the script once the Verificador approved it (`roteiro`), the Narração, the Plano and Quadros, the cost in dollars (`custo`), the internal review's escalation (`escalada`) and any other question a skill would ask her (`decisao`). `baixa` and `média` keep their meaning.
- **The Kit's ceilings are the standing approval for money.** `custo` runs `aprovar-custo` only when the Kit has a ceiling, so a cost over it (`over-budget`) or a Kit with none (`no-ceiling`) still goes to her.
- **Every automatic decision carries its words.** `tema`, `custo`, `escalada` and `decisao` refuse without a `decisao` line (what was chosen and the alternative), which is kept in `aprovacoes-automaticas.json` and reported by `estado`. Her review opens with **Decisões que tomei**, and her note on one entry reopens only that decision.
- **An escalation is decided once per version.** The second escalation of the same version goes to her review with the open point named (`already-decided`), so the loop cannot run forever on his choices.
- **One source of truth.** What each level decides lives in `autonomia.mjs` and `skills/estudio/references/autonomia.md`; the skills point there.

Unchanged: Higgsfield credits and Higgsedit, the Pré-corte, the Kit de marca and its learnings, the issue drafts and her review of the edit are hers at any Autonomia (`never-automatic`).

Considered and rejected:

- **A fourth level** beside `alta`. The Perfil already promised that `alta` "stops only for her review of the edit"; the code did not keep that promise, so the level was fixed rather than duplicated.
- **Keeping the topic hers under `alta`.** She asked for the whole process; a topic she dislikes is one note at the review, and the shortlist and outliers stay in the record.
- **Making Higgsfield credits automatic within the ceiling.** They are spent from her own paid account, outside the studio's ledger in dollars.

Costs:

- A wrong early decision (the topic, the script) is found only at the review and redoing it costs narration and render time. The Kit's ceilings bound the money; the time is the price of not waiting for her.
- `estado`'s `metricas` keep counting `gates` and `aprovacoesAutomaticas`, so the number of stops that still reach her is measured per Vídeo.

Builds on [0011](0011-narrated-scripts-rest-on-a-source-dossier.md): the Verificador still judges every script before any narration, so an automatic script approval still rests on the Dossiê.

Amended 2026-12-14 (planned, not built): the script's automatic approval will also need the Crítico de roteiro's verdict, with both verdicts held by code ([0016](0016-two-criticos-judge-a-script-and-code-holds-their-verdicts.md)); and a topic outside the channel's niche will need her confirmation even under `alta` ([0017](0017-the-channel-learns-from-pasted-numbers-as-hypotheses.md)).

Amended 2026-12-17 ([spec #225](https://github.com/rodrigorjsf/studio/issues/225), ticket #229, [0023](0023-the-aposta-is-the-packaging-a-topic-goes-out-with.md)): the rejection of keeping the topic hers under `alta` is reversed for the Aposta. The topic Gate is where the packaging is chosen, the one decision that shapes the script, the narration and the thumbnails, and under `alta` a bet she would not have made showed up only when the Vídeo was ready, after the money was spent. We decided:

- **The Aposta waits for her under `alta`, by default.** The Perfil gains one option, `aposta` (`minha` or `do estúdio`), asked only of a Criadora who picks `alta` and changed later with `/estudio:perfil`. While it is `minha`, `aprovar-automatico` with the gate `tema` is refused `aposta-is-hers`, nothing is recorded and the Vídeo stays in `Ideia`. With `do estúdio` the Diretor chooses as before, and a topic outside the niche stays hers ([0017](0017-the-channel-learns-from-pasted-numbers-as-hypotheses.md)).
- **A Perfil written before the option reads as `minha`.** It stays valid and no Estúdio is migrated, so an update adds one stop to every `alta` Perfil that never saw the option, on purpose: the cost of a wrong bet falls on her, and the stop costs one answer at a Gate that already exists. A value that is neither answer is a validation error when the Perfil is checked and, until fixed, leaves the Aposta hers.
- **Nothing else changes.** `baixa` and `média` never read the option, and every other stop under `alta` (the script, the Narração, the Plano and Quadros, the cost within the ceilings, the escalation, any other decision) stays the Diretor's.

Cost: a Criadora who trusts the Estrategista de embalagem has to say so once, in her Perfil, before `alta` is result first again from the topic on.

Amended 2027-01-02: two stops still asked for a yes that `alta` had already given. A locked stretch was narrated again only on words she typed, and a defect the studio found after its Críticos approved a version waited for her review, so each cost a day when she was away. We decided:

- **The studio fixes what the studio found.** Under `alta`, `reabrir-trechos` takes the Diretor's `decisao` in place of her `pedido`, and `refazer-versao` closes an approved version with its `defeitos` and opens the next one, withdrawing a review she has not answered. Both record the decision themselves, and her review says what was redone and why.
- **The table says which command records a stop.** A skill names a stop of `autonomia.md` and never repeats who decides it; `tests/autonomia.test.mjs` fails when a skill says a stop of that table needs her yes.
- **Her review stays hers.** Nothing approves a version for her, and one she already approved is changed only by her.
