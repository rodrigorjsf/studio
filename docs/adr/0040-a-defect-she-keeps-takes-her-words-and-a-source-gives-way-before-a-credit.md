---
status: accepted
---

# A defect she keeps takes her own words, and a source gives way before a credit

On 2026-12-30 the first long Vídeo of a Narrado Projeto with 41 sources, and one of its Shorts, were approved by the maintainer and could not reach **Entregue** in the Estúdio (plugin 0.10.0, and the same on 0.14.0).

- The Revisor de plataforma rejected the Short for one caption on the screen for 0.43 s, over a stretch where the voice is fast. The maintainer read that and approved it as it was. The Estúdio had nowhere to write it down: `abrir-revisao` opened only a version its Críticos approved, or one whose third turn in a row was rejected.
- The Folha de publicação was refused as `description-too-long`. The credits of the pictures already moved to a pinned comment (0.6.14), but the sources alone passed YouTube's 5,000 characters. The sheet was put together by hand.

We decided:

- **An Exceção takes what the person wrote, and nothing else.** `registrar-excecao` needs their `palavras` and refuses `no-words` without them. `aprovar-automatico` refuses the gate `excecao` as `never-automatic` at any Autonomia, as it refuses credits and the Kit. The question they answered is kept beside their words, because "approved" says little without it: the request says `null` when the person named the defect on their own, and is refused when it leaves the question out.
- **It covers one reason, on one render.** The request repeats the reason of the turn word for word. Every other rejection still holds the version, and `abrir-revisao` lists them in `faltam`. It is bound to the bytes of the version's renders, so a new render goes back to the Críticos, and the same defect in it takes a new answer: the caption that was accepted at 0.43 s may come back shorter.
- **It is written in the turn that rejected the defect.** The verdict stays `reprovado`, with the words beside it. A turn is never rewritten as approved, so the record still says what the Crítico saw and who kept it.
- **Only the Revisor de plataforma's reasons can be kept.** They are about how the apps show the Vídeo, which is a matter of taste past a point. A reason of the QC técnico is a fault of the file, and the Prova would hold it again at the Entrega. A reason of the Guardião da marca is the Kit, or a picture that contradicts the words. Those are fixed, or reach the person as an escalation, as before.
- **It does not approve the version.** The review opens and is decided as always. The same words can serve both, recorded twice.
- **When the sources do not fit, the address of the lesser ones goes, never a credit.** After the credits of the pictures are in the pinned comment, the sources that back the most sentences of the script keep their line, a primary one first among equals, in the order the script cites them. The others are named by who published them, in one line of the same description (`Também consultadas: …`) of at most 1,000 characters, which ends in how many are left when the names are too many. As many keep their address as the limit takes, and at least one does. No licence asks for a source to be listed, while many licences of a picture or of music ask for its credit.
- **The sheet says what was left out.** Its section `Fontes sem endereço na descrição` holds the whole line of each, and the command answers them in `fontesSemEndereco`, so the person hears it when the sheet is made and again at the Entrega, where `entregar` answers them too.
- **A sheet that already fits is the same text as before**, to the byte. `entregar` builds the sheet again and compares, so a change in it would hold every Vídeo that has one waiting.

## Considered options

- **A lower limit for short captions over fast speech.** It fixes the case at hand and hides the next one. The Crítico was right to point it out, and the person was right to keep it.
- **Recording a new turn as approved.** It works today, and it writes down a judgment that nobody made.
- **Any of the three Críticos' reasons.** It would let one sentence pass a skipped line or a false picture, which the Estúdio exists to stop.
- **All the other sources in the pinned comment.** That comment holds credits the licences ask for, up to 10,000 characters, and a long Vídeo already fills most of it. Losing one there to make room for a source is the wrong way round.
- **Cutting the sources that do not fit, or asking for a shorter summary.** The first says nothing of what was consulted. The second does not work with 41 sources, since the summary is a few lines.

## Consequences

- A turn recorded before this version has no `renders`. Its Exceção is accepted and bound to the bytes the version has at that moment, so a Vídeo that was held can go on after the update.
- `description-too-long` is now rare: with the credits of the pictures out, one source left and the names within their line, what is left to shorten is the summary.
- How much of the script a source backs is counted in sentences of the Dossiê, not in how much they matter.
