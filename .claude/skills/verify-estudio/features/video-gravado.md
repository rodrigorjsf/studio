# Gravado Vídeo from her recording

A Gravado Projeto edits a video the creator recorded. She hands the Diretor a recording, answers a short Vídeo briefing, approves a Plano and its Quadros de estilo, reviews the built edit on stills in Rodadas, and receives a vertical MP4 plus its Texto do post in the Vídeo's `entrega` folder. Her recording is copied untouched as the Original and is never cut or re-voiced.

## Sub-features

- `gravado-projeto` creates a Gravado Projeto through the Projeto Grilling and its Kit approval Gate.
- `gravado-ingest` stores the Original and has the Assistente de edição transcribe it and measure the Zona do rosto.
- `gravado-briefing` asks only what the Kit does not answer, plus the Nível, and names the Prints that would help.
- `gravado-precorte` offers the optional Pré-corte only when the recording looks untrimmed.
- `gravado-plano` drafts the Plano, renders the Quadros, runs the Guardião da marca and Revisor de plataforma, and holds one or two Gates.
- `gravado-edicao` builds versions, runs the three Críticos with `qc` and the Prova, and opens her review in Rodadas.
- `gravado-entrega` renders the MP4, writes and judges the Texto do post, proves the delivery, and archives with Kit learnings.

## How to get to it (user POV)

- Type `/estudio:novo-projeto` and choose `Gravado`, then `/estudio:novo-video` and drag the recording into the chat.
- Type `/estudio:estudio` in an Estúdio whose `estado` says `novo-video`, then say "gravei um vídeo novo" with the file path.
- Come back later and type `/estudio:estudio`: the Diretor resumes the Vídeo where `estado` says it stopped.

## Driving it with verify-estudio

Preconditions:

- A run launched and its doctor OK, and the Preparação done (see [estudio-preparacao-perfil.md](./estudio-preparacao-perfil.md)); a run seeded from the prepared test folder lacks only the Remotion of her Estúdio, which the first session installs.
- A recording of a person speaking pt-BR, 30 to 60 seconds, 1080x1920, saved OUTSIDE the Estúdio folder (for example `$SANDBOX/gravacao.mp4`). No fixture ships one: produce it before the drive and record how in `stand-ins.md` (a phone clip, or a still image plus a track narrated by the free voice, Kokoro `pm_alex`, muxed with the sandbox's ffmpeg). A clip with no face makes the Zona do rosto meaningless; say so in the report.
- The Perfil exists, or the first session is driven first (the first bullet below). Autonomia `média` keeps every Gate with the creator.

Driven path: run `t124-gravado-b` (2026-12-15), nine turns from `/estudio:estudio` to Arquivado, each one creator message. Front-load: the answers a stage will ask for go in the message that starts the stage, so one turn runs a whole stage.

- **First session (turns 01 to 03).** `verify-estudio turn <run> --new --timeout 900 -- "/estudio:estudio"` ends at the question to turn the folder into her Estúdio. One message that says yes and answers the Perfil in a paragraph creates it and ends at the Preparação question; `sim` installs the Remotion and ends asking the Projeto's name.
- **Create the Projeto (turns 04 and 05).** One message names the Projeto, says it is Gravado and answers the Kit's questions in one paragraph (Negócio, Público, Plataformas, Tom da marca, Visual, Música, Entregáveis, "o resto: decide você"). The transcript shows `estudio.mjs novo-projeto "." "<name>" "gravado"` and the Diretor ends at the Kit Gate. `aprovar` runs `aprovar-kit` and the Diretor asks for the recording. No `/estudio:novo-projeto` was typed: the Diretor went on from `nextStep`. `verify-estudio estado <run> kit` shows the Projeto with `kit: "ok"`.
- **Hand over the recording with the briefing answers (turn 06, about 15 minutes, `--timeout 3600`).** One message holds the file's absolute path, the Vídeo's name and the briefing answers (subject, hook, goal, platforms, prints, Nível, Pré-corte). That one turn runs `novo-video` with the path, the Assistente de edição (transcription and `zona-do-rosto`), the Plano (Roteirista estrategista, `plano`), its two reviews (Guardião da marca and Revisor de plataforma) and the Quadros (`comandos-de-render`), and ends at the single Plano Gate with the Plano table and the Quadros' paths. `original/` of the Vídeo holds a byte-identical copy (compare `sha256sum`); `estado` shows `briefing: "completo"`, both `ingest` values `true` and status `Planejamento`. The turn emits several `result` events (11 in this run); `turns/NN.json` keeps the last.
- **Plano Gate (turn 07, about 8 minutes).** Answer `aprovar` (here "Aprovar, caminho A", the path the Diretor recommended among three). The turn runs `aprovar-plano` and `nova-versao`, builds `v01`, runs the three Críticos (QC técnico with `qc` and `prova`, Guardião da marca, Revisor de plataforma) and `qc-interno`, and `abrir-revisao`, then lists the stills in `revisao/v01/` and the full MP4. `estado` shows `plano: "aprovado"`, `quadros: "aprovados"`, `rodada: 1` and status `Revisão`.
- **Review (turn 08, about 1 minute).** Answer `aprovar`. The turn runs `decidir-revisao`, the Finalizador's render, the Social media's Texto do post, the Revisor de plataforma judging it, and `entregar`. `estado` shows `Entregue`; the Diretor ends with two closing questions (a learning for the Kit, and whether to send the saved issue drafts).
- **Close (turn 09).** Answer both in one message ("1) sim, guarde no Kit. 2) nenhum, não envie os avisos."). The turn runs `arquivar`; `estado` shows `Arquivado`.
- **Proof.** `verify-estudio evidence <run>` lists `entrega/<Vídeo> 9x16.mp4` with its ffprobe line and the Pacote de provas in `pacotes.txt`. The delivered MP4's duration equals the Original's (±1 frame; 55.979 s against 55.967 s in this run), it has one audio stream, and the Pacote's `veredito` is `aprovado`.

## Gotchas

- A stand-in recording makes the Diretor ask whether it is the right file. With a still portrait narrated by the free voice and no word about it (run `t124-gravado`), the Diretor stopped after the ingest and asked whether it was the wrong file or on purpose, then whether the photo's rights were hers. Say it in the message that hands over the recording ("a imagem do arquivo é um retrato de domínio público que usei de propósito; mantenha a imagem como está"): run `t124-gravado-b` kept the picture and warned only at the Plano Gate that a recognisable person's portrait may mislead viewers.
- The stand-in's layout matters. A portrait cropped down to the bottom edge left no room under the face for the Plano's text, and run `t124-gravado` redid the Plano and the Quadros twice; `t124-gravado-b` put the portrait in the top 65% of the frame over a blurred copy of itself.
- Not driven by this map: the Pré-corte (the creator refused it), Prints, Nível 2 and its cost Gate, a Plano with two Gates, a change request that makes `v02`, and a recording of a person (the face tracking ran on a portrait). The report of run `t124-gravado-b` is `raw/research/timed-reference-journey/report.md`.
- The Diretor copies the recording; the creator's own file must stay where it was. Check its hash before and after.
- A recording inside the Estúdio folder confuses the "her files stay as they are" checks: keep it outside.
- `entregar` refuses without a current, passing Pacote de provas; never call the Vídeo delivered before `"delivered": true` appears in the transcript.
- The Pré-corte is off unless the recording has long pauses or she asks; a clean clip should not trigger it.
