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
