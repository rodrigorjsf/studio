# Fiction is a third kind of Projeto, and its characters are data of the Projeto

An animated fiction channel starts from neither a recording nor a researched topic, so a Narrado Projeto does not fit it: a story has no Dossiê to hold, no outliers and no single narrator, and what it needs instead is that the same character looks and speaks the same in every scene. We add the kind **Ficção** to the same plugin, as ADR 0010 did for Narrado. A Ficção Projeto holds Séries and Fichas de personagem beside its Kit, and a Vídeo of it holds a script in scenes and lines that is checked against them. A sheet belongs to the Projeto and lists its series, because one hero may cross several and one channel has many.

A sheet's fields hold only what the Criadora decided. The studio's ideas wait in a separate list and an undecided field stays empty, so `aprovar-ficha` can refuse and name what is open instead of approving a character the studio made up. Her approval keeps a digest of the decided fields and of the official images; a change of either makes it stale.

## Considered options

- **Reuse Narrado and skip its research.** Every Gate of that kind rests on the Dossiê, the Aposta and one Narração; each would need an exception.
- **Keep the character sheets in the Kit.** The Kit is copied into every Vídeo when it starts, so a character would drift between Vídeos.
- **A new persona to write or judge fiction.** The Diretor writes the script, as in Narrado, and the Crítico de roteiro judges it under one more code, `quebra-de-regra`, for a rule she wrote.

## Consequences

- The Esteira of Ficção ends at the approved script: `Ideia`, `Roteiro`, `Arquivado`. `findVideo` refuses a Ficção Vídeo with `ficcao-stage-not-built`, so a later stage is opened one command at a time, on purpose, and none of them can spend by accident.
- Nothing in a sheet, a series or a script names a program or a service that draws, speaks or animates. That choice belongs to the stage that will need it.
- An approved Ficção script is not a next step in `estado`: it would otherwise hide the Vídeos of the other Projetos.
