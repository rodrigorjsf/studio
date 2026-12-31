# A story is generated only after it is closed on paper

ADR 0041 stopped Ficção at the approved script, and left the next stage to be opened on purpose. The first channel that uses the kind makes its episodes whole of generated clips, with voices and music made by AI services. Such a shot is paid for by the second and paid again for every change, so what costs is not the generation: it is discovering in the fifth clip that the third scene did not work.

We add two stages. **Pré-produção** closes everything that can be closed for free or nearly so: one voice for each character, the recorded lines (which set the time of the story), the themes and the cue sheet, the shot list and an **Esboço**, the whole story in time with drawings, lines and music. **Geração** pays for the shots, one **Tomada** at a time. `gastar-tomada` refuses while `prontidao` finds anything open, changed after her yes, or not read by the Crítico de ficção.

What repeats from one episode to the next is stored in **Registros** of the Projeto (ideas, continuity, voices, music, generation), each item approved by her on its own and tied to a digest, so the tenth episode asks for the same voice, the same theme and the same drawing in the same words.

Three personas are added, which amends ADR 0041: the **Autor de ficção**, because the one who proposes a story cannot be the one who conducts her decision about it; the **Compositor**, because a request for music is a craft with its own limits by service; and the **Crítico de ficção**, one persona with five looks and not five personas, because every look reads the same records and what changes is the moment.

## Considered options

- **Reuse `gastar-creditos` and the credit Gate.** One approved total with 20% of slack fits a Plano whose pictures are a detail. Here every payment is a decision of hers, the money is in more than one currency, and the useful record is what changed between one attempt and the next. `aprovar-gasto`, `gastar-tomada` and `avaliar-tomada` keep that; the Gate of the other kinds is untouched.
- **Extend the Crítico do espectador or the Guardião da marca.** The first judges a shot list on a Narração, the second a montaged version against the Kit. Neither reads a series.
- **Name the services in the plugin.** Which model does which job, its limits, its price and the day they were read are configuration of the Projeto (`geracao.json`, `trilha.json`), because they change by the month. The two craft guides describe services with the date they were read, and give way to the record.
- **Build the Esboço in Remotion.** It is a slideshow with sound, redone many times a day; `ffmpeg` writes it in seconds and it is never delivered. Remotion stays the only engine that montages what she publishes (ADR 0002).

## Consequences

- The Esteira of Ficção ends at the accepted Tomadas and a run-through. Montage, internal review and delivery are the next stage to open, and `montagem` is the Recurso it would take.
- Nobody in the studio can hear. A piece of music is measured (length, loudness, how it starts and ends) and judged by her ear, and the Compositor says so.
- One yes pays for the number of tries it names, for each target, whatever a try costs. A take that never came and was not charged is not one: the service failed, and nothing was learned from it.
- A shot that goes on from another names that shot (`continuaDe`) and not a picture. The picture is the last frame of a take that does not exist while she approves the list, and a missing file would have held every shot of the Vídeo.
- A change to the story during Geração reopens what depends on it, shots included. It is refused loudly, not absorbed.
