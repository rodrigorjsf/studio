# Narrado Vídeo: shot list, render, Pacote de provas, review, Entrega, numbers and hypothesis

Once the Narração is locked, the Diretor has the Roteirista-estrategista draft a shot list on the Narração's words, the Guardião da marca and the Revisor de plataforma judge it, the Diretor de arte renders Quadros de estilo, and the creator approves at the Plano Gate. The Diretor then sources every archive shot from free-licence sources into the Registro de licenças, mixes the audio, has the Motion designer render the Vídeo in muted chunks joined with the mix, and has the QC técnico run `qc` and the Prova (the Pacote de provas, including the Vosk sync check). Her review opens on stills; on approval the render is copied into `entrega/`, and a long Vídeo also needs its Folha de publicação, three thumbnails and its three Shorts delivered before `entregar`. A published Narrado Vídeo is then measured twice, at 7 and at 28 days. When she opens the Estúdio, the Diretor tells her once, after what she came to do, which Vídeos are due; when she pastes the numbers he records them, tells her how the Vídeo did against the mediana of her channel's other Vídeos of the same format, proposes one line on why as a hypothesis and keeps it only with her answer; the next brainstorm reads what was kept.

## Sub-features

- `plano-draft` hands the Vídeo to `roteirista-estrategista` and runs `plano` until `pronto.plano` (shots on Narração words, end to end, archive first).
- `plano-criticos` runs `guardiao-da-marca` and `revisor-de-plataforma` on the Plano and the Quadros, at most three turns.
- `plano-gate` shows the shot table and `custoEstimado`, then `aprovar-plano` (Autonomia `alta` may run `aprovar-automatico`).
- `sourcing` hands the `arquivo` shots, in ranges of scenes (at most three at once), to the Pesquisador de arquivo (`pesquisador-de-arquivo`): `start_archive_search` answers `agy` (the Antigravity CLI searches; the Diretor polls it with `poll_archive_search`) or `claude` (the Diretor spawns the persona as a background Claude agent), `conclude_archive_search` checks each range's Lista and moves its files into `ativos/`, and `receber-lista-de-arquivo` records them in the Registro de licenças and turns each `nenhum` shot into a `cartao`; `ia` shots need a key and a cost Gate.
- `build` runs `mixar-audio`, `nova-versao`, the `motion-designer` chunks (`partes-do-render`, Remotion `NarradoLongo`, `juntar-render`).
- `prova` runs `qc` and `prova` through `qc-tecnico`; the Pacote lands in `prova/<render>/pacote.json` beside the render; with `segundaOpiniaoGemini` on and no key, `segunda-opiniao` records a Claude Crítico.
- `revisao` runs `qc-interno`, `abrir-revisao`, her decision `decidir-revisao`.
- `entrega` copies the approved render to `entrega/`, writes `folha-de-publicacao`, three `miniatura` files, delivers the Shorts, then `entregar`.
- `lembrete` reads `lembretesDeNumeros` of `estado` and reminds her once per session, in one line, after the next step, offering to paste, leave for later or dismiss.
- `numeros` runs `registrar-desempenho` with `visualizacoes7dias` or `visualizacoes28dias`, `retencao` and `ctr`; `dispensar` dismisses a mark.
- `comparacao` runs `historico` and tells her the Vídeo's views against the `mediana` of the channel's other Vídeos of its format and measure, with `baseadoEm`.
- `hipotese` proposes one line, asks confirmo, corrijo or rejeito, and runs `registrar-hipotese` only with her answer.
- `ideia-le-resultados` starts a new Ideia whose brainstorm names what a topic learned from the channel's results, as a hypothesis, and lets numbers weigh only from `medicao.<formato>.podemPesar`.

## How to get to it (user POV)

- Continue the conversation after the Narração lock, or type `/estudio:estudio` when `estado` says `continuar-video` at `Planejamento`, `Construção`, `QC interno`, `Revisão`, `Ajustes` or `Aprovado`.
- Say "quero ver o plano", "pode montar", "pode entregar".
- Type `/estudio:estudio` in an Estúdio that has a published Narrado Vídeo past 7 days (or 28 days) with that mark's views empty, then paste the numbers in her words ("teve 12.400 visualizações em 7 dias, retenção de 41,5% e CTR de 5,2%").
- Type `/estudio:novo-video` for the next brainstorm.

## Driving it with verify-estudio

Preconditions:

- A Narrado Vídeo at `Planejamento` with a locked Narração ([narrado-roteiro-narracao.md](./narrado-roteiro-narracao.md)).
- The computer check lists nothing missing: Remotion installed in the Estúdio, Vosk installed (the Prova's second listener).
- Network to the free-licence hosts of `plugin/estudio/fontes-de-midia.json` (Wikimedia Commons, NASA, Pexels, ...). The keyless picture path is `arquivo` shots from those sources plus `cartao` text cards; `ia` shots and generated thumbnails need a Gemini key.
- Nível 1 for the Vídeo, so no cost Gate opens.
- Verified end to end in run `20261201-134834` (turns 11 to 19); see the Gotchas for what it found. That run predates the Pesquisador de arquivo (spec #113): its Diretor downloaded the archive shots itself and ran `registrar-licenca` per shot, so the archive search of `sourcing` is not yet driven.

- **Plano.** Continue with `verify-estudio turn <run> -- "Pode seguir para o plano."` (background, `--timeout 3600`). The transcript shows `Task`/`Agent` calls to `roteirista-estrategista`, `guardiao-da-marca`, `revisor-de-plataforma` and `diretor-de-arte`, and `estudio.mjs plano` with `pronto.plano: true`. The Diretor ends at the Plano Gate with the shot table and the Quadros paths.
- **Plano Gate.** Answer `aprovar`. The transcript shows `aprovar-plano` returning `status: "Construção"`.
- **Sourcing and build.** The next turn (background) shows `mcp__plugin_estudio_services__start_archive_search` per range, then either `poll_archive_search` until `finished` (`agy`) or an `Agent` call to `estudio:pesquisador-de-arquivo` (`claude`, its own calls only under `transcripts/`), `conclude_archive_search` with each range's `listaFile`, `receber-lista-de-arquivo` with its `registradas` and `cartoes`, `mixar-audio`, `nova-versao`, the `motion-designer` call, `partes-do-render` and `juntar-render`. `verify-estudio evidence <run>` lists `revisao/v01/<Vídeo> 16x9.mp4` with one h264 1920x1080 30 fps video stream and one audio stream, duration equal to `narracao/narracao.wav` within a frame.
- **Prova and internal review.** The transcript shows the `qc-tecnico` call running `estudio.mjs qc` and `estudio.mjs prova`, then `qc-interno` with `proximo: "abrir-revisao"` and `abrir-revisao`. `revisao/v01/prova/<render>/pacote.json` holds `veredito` and a `sync` check from Vosk.
- **Her review.** Answer `aprovar`. The transcript shows `decidir-revisao` and `estado` shows `Aprovado`.
- **Entrega.** Answer `aprovar` at her review and say you will wait. The transcript shows `decidir-revisao`, the render copied into `entrega/`, `texto-do-post` judged by `revisor-de-plataforma`, three `miniatura` calls with `"origem": "arquivo"` judged by `guardiao-da-marca` in its thumbnails mode, `folha-de-publicacao`, the QC técnico's Prova on `entrega/<Vídeo> 16x9.mp4`, and `entregar` with `"delivered": true`. `estado` shows `Entregue`. `entregar` blocks on Shorts only when a Short names the long Vídeo (`shorts-not-ready`); with none it delivers.
- **Close.** Answer the Kit learnings and, for the issue Gate, `nenhum` (approving sends drafts to the maintainer's GitHub: never approve in a verification run). The transcript shows `arquivar`; `estado` shows `Arquivado`.

Numbers and hypothesis preconditions:

- A Narrado Projeto with an approved Kit ([projeto-narrado.md](./projeto-narrado.md)) and a history the drive cannot make by hand in minutes: seed it through the plugin's own CLI (`novo-video`, `registrar-video` with `tema`, `foco`, `fontes` and `titulo`, then `{"status": "Entregue"}`, `publicar` with a past `publicadoEm`, `registrar-desempenho`) and write a `roteiro.md` for the Vídeo to measure, and record the seeding in `stand-ins.md`. Three Vídeos with numbers, one due for its 7-day mark and one past 28 days with none make `lembretesDeNumeros` list two entries; four measured long Vídeos keep the numbers as hypotheses (`podemPesar` is false below 5).

- **Reminder.** Run `verify-estudio turn <run> --new -- "/estudio:estudio"`. The Diretor's reply says the next step first and then, in one item, which Vídeo is due for which mark and the three offers; a session that already told her never tells her again. `estado` shows `lembretesDeNumeros` without changing `nextStep` or `waiting`.
- **Numbers and dismissal.** Paste one Vídeo's numbers and dismiss another's reminder in one turn. The transcript shows `registrar-desempenho` with the numbers and `registrar-desempenho` with `dispensar`, then `historico`. The Diretor says the comparison in plain pt-BR with the word `mediana` explained as the Vídeo in the middle, and the number of Vídeos it rests on.
- **Hypothesis.** The same reply proposes "Minha hipótese é…" and asks confirmo, corrijo or rejeito. Answer "corrijo: …" in her words: the transcript shows `registrar-hipotese` with `resposta` `corrigida` and her words in `correcao`; "confirmo" shows `confirmada`. No answer records nothing.
- **Next brainstorm.** `verify-estudio turn <run> -- "/estudio:novo-video <projeto>, vídeo novo chamado \"<nome>\". Hoje não tenho os dados do vidIQ…"` lists topics with "O que o canal já mostrou", the number of Vídeos each comparison rests on, and says the numbers are clues, not rules, while fewer than 5 Vídeos are measured.

## Gotchas

- The render is the slowest step (minutes per 9000-frame part on the WSL2 machine the map was written on; an assumption, not a measure of every machine); never start a second render in parallel.
- `partes-do-render` refuses a shot with no file or no Registro de licenças entry: the sourcing must finish first.
- A Prova that cannot run a check (no Vosk, no speech model) marks it `inconclusivo`; it does not block, but it is not a pass. Report each `inconclusivo` by name.
- Generated thumbnails need `generate_thumbnails` (a Gemini key). Keyless, all three thumbnails must be archive photographs recorded in the Registro de licenças and treated by `miniatura` (`"origem": "arquivo"`).
- A Short needs a 45 to 60 s stretch of the long Narração; a pilot Narração under about 45 s cannot yield one at all.
- The Plano turn is long (about 15 minutes for 17 shots on 2026-12-01): the Roteirista runs in the foreground, the two Críticos and the Diretor de arte in the background, so the turn emits one `result` per persona milestone. The internal loop is real: in run `20261201-134834` the Guardião da marca rejected the first Plano (one direction used too little archive) and approved the fix, with no message to the creator.
- Product finding (run `20261201-134834`, turn 11, `findings/quadro-A-turn11-invisible-title.png`): a "decide você" Kit got a dark `cores.primaria` (#0B1A2E) on a dark `fundo`; `NarradoLongo` draws card titles in `primaria`, so the title was nearly invisible. Neither `aprovar-kit` nor the Kit summary checks contrast; the Diretor de arte caught it on the Quadro and the Diretor proposed a Kit edit and saved a Rascunho de issue. The Kit's font (Inter) was not installed either, so the Quadros fell back to another face until the Diretor stored the font file in the Kit.
- Prova findings (run `20261201-134834`, `findings/v01-prova/`): on v01 the `frames` check failed, saying scenes 1, 13 and 16 show the dark Earth picture of scene 6, while the QC técnico's own look at the frames found each picture right (a likely false match between very dark pictures); `qc` flagged the dark Earth shot as `black-frames`; `sync` was `inconclusive` with Vosk because the Kit's soft cross-fades leave no hard cut within 2 s of each word. `speech`, `loudness`, `clipping` and `silence` passed. The Revisor de plataforma rejected the 52 px captions as too small for a phone.
- Run `20261201-134834`, turn 15: with `segundaOpiniaoGemini` on and no key, the second opinion was a Claude Crítico (task "Second opinion on Piloto v01"); it rejected v01 because three archive photos did not match the narration (a Space Shuttle for the probe's thruster, a 2020s masked team for "1999"). The Guardião and the Revisor disagreed on caption size (Kit 52 px vs phone legibility), and the Diretor escalated that one point to the creator.
- Product finding (same turn): several of the Diretor's progress messages to the creator were in English ("The three reviewers are looking at the corrected v01 now…") although every skill says pt-BR.
- Run `20261201-134834`, turn 16: three rejected internal turns in a row (Guardião: photos lost the Kit's dark blue grade, which the Motion designer had removed so the Prova's `frames` check would stop confusing them) made `qc-interno` answer `escalar`; the Diretor asked the creator "see the version as it is" or "give a direction". Turn 17 then ran `abrir-revisao` and showed the stills (Rodada 1, v01). The English drift held for the whole escalation and review message; it also pointed her to a still in the session scratchpad (`/tmp/claude-1000/…/scratchpad/cena-04-10s.png`), outside her Estúdio.
- The Quadros are drawn before sourcing, so archive shots appear only as cards on them; the archive photographs are first seen in the version's stills.
- Before the fix of ticket #188 the Diretor called the mediana the "média"; a run after it says `mediana` and explains it as the Vídeo in the middle.
- A reply may echo an earlier hypothesis of hers as "o que funcionou" in another Vídeo (seen once in run `t188-a`): a hypothesis stated as a cause. Read the reply for it.
- A seeded Estúdio with no Remotion makes the Diretor open each new session with the computer question: answer "agora não" in the same turn.
- The Diretor dismisses both marks of a Vídeo when she says to leave it alone ("dispensar o lembrete dele"), and only the named mark when she names one.
