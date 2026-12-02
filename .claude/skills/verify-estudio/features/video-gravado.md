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

- A run launched and its doctor OK, and the Preparação done (see [estudio-preparacao-perfil.md](./estudio-preparacao-perfil.md)).
- A recording of a person speaking pt-BR, 30 to 60 seconds, 1080x1920, saved OUTSIDE the Estúdio folder (for example `$SANDBOX/gravacao.mp4`). No fixture ships one: produce it before the drive and record how (a phone clip, or a still image plus a Piper-narrated track muxed with the sandbox's ffmpeg). A clip with no face makes the Zona do rosto meaningless; say so in the report.
- The Perfil exists. Autonomia `média` keeps every Gate with the creator.

- **Create the Projeto.** Run `verify-estudio turn <run> -- "/estudio:novo-projeto"`, then answer the name and kind in one turn: `verify-estudio turn <run> -- "Chama Minha Empresa, é Gravado. <one paragraph answering Negócio to Entregáveis, or 'decide você' for the rest>"`. The Diretor runs `novo-projeto "." "Minha Empresa" "gravado"` (see the transcript) and ends at the Kit Gate. Answer `aprovar`. `verify-estudio estado <run> kit` shows the Projeto with `kit: "ok"`.
- **Start the Vídeo.** Run `verify-estudio turn <run> -- "/estudio:novo-video"` and then `verify-estudio turn <run> -- "O arquivo é <absolute path>. Pode chamar de Dica rápida."`. The transcript shows `novo-video ... "<path>"` and a `Task`/`Agent` call to `assistente-de-edicao`. The `original/` folder of the Vídeo holds a byte-identical copy (compare `sha256sum`).
- **Briefing.** Answer the five briefing questions in one paragraph. `estado` shows the Vídeo `briefing: "completo"`, both `ingest` values `true`, and status `Planejamento`.
- **Plano Gate.** The Diretor shows the Plano table and the Quadros paths. Answer `aprovar`. `estado` shows `plano: "aprovado"`, `quadros: "aprovados"`, status `Construção`.
- **Build and review.** The turn after the Gate builds `v01`, runs the three Críticos and `abrir-revisao`. The Diretor lists the stills. Answer `aprovar`. `estado` shows status `Aprovado`.
- **Entrega.** The next turn runs the Finalizador, the Social media, the QC técnico and `entregar`. `estado` shows `Entregue`; `verify-estudio evidence <run>` lists `entrega/<Vídeo> 9x16.mp4` with its ffprobe line and `entrega/prova/.../pacote.json`.
- **Proof.** Duration of the delivered MP4 equals the Original's (±1 frame, ffprobe), one audio track, and the Pacote's `veredito` is passing.

## Gotchas

- Not yet driven by this skill: the recipe is derived from `plugin/estudio/skills/novo-video`, `plano` and `edicao`; run it once and fix what drifted.
- The Diretor copies the recording; the creator's own file must stay where it was. Check its hash before and after.
- A recording inside the Estúdio folder confuses the "her files stay as they are" checks: keep it outside.
- `entregar` refuses without a current, passing Pacote de provas; never call the Vídeo delivered before `"delivered": true` appears in the transcript.
- The Pré-corte is off unless the recording has long pauses or she asks; a clean clip should not trigger it.
