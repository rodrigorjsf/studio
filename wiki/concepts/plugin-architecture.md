---
title: Plugin architecture
type: concept
updated: 2026-11-30
sources: [../sources/estudio-profissional-de-video-report.md, ../sources/grilling-estudio-plugin-2026-09-29.md, ../sources/canal-dark-research.md]
---

# Plugin architecture

Proposed packaging of the studio as a Claude Code plugin.

- **Entry skill = director** (e.g. `/studio:dirigir`), running every human gate on the main thread: subagents cannot use `AskUserQuestion`; workflows take no mid-run input; a plugin-root `CLAUDE.md` is not loaded.
- Skills: `dirigir`, `briefing` (grilling → `briefing.md`), `marca` (`marcas/<front>/`); guides become `references/`.
- Agents: assistant-editor, strategist, motion-builder, generative-artist; critics qc-tecnico, guardiao-da-marca, revisor-de-plataforma.
- Scripts under `skills/<x>/scripts/` via inline `${CLAUDE_SKILL_DIR}` (plugin path vars are not in the Bash env; skill bodies and hook commands get `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_PLUGIN_DATA}` substituted inline, verified with `claude -p --plugin-dir` in ticket #4); no top-level `bin/` (claude.ai/Cowork refuse the plugin).
- `SessionStart` hook only checks and reports; the no-admin installer puts runtimes into `${CLAUDE_PLUGIN_DATA}` after the Criadora's yes (superseded by ADR 0004, built in ticket #4 below); user data (kits, projects, deliverables) in the Estúdio folder. Plugin cap 200 MB / 5,000 files.
- Higgsfield: remote MCP in `.mcp.json`; sensitive `userConfig` reaches hooks/MCP only, not Bash scripts; a `PreToolUse` hook can enforce the credit gate.
- Surfaces: Claude Code CLI or Desktop Code tab local session; Cowork unverified for rendering; chat = skills + remote MCP only. **Plugins are unavailable in Desktop WSL sessions** — develop via CLI in WSL2.
- Distribution: GitHub marketplace via Customize → Plugins.

Related: [studio-personas](../entities/studio-personas.md), [approval-gate](approval-gate.md).

> **Settled (ticket #15):** the plugin declares no Higgsfield server; Higgsfield comes only from her own connector, and the credit gate is enforced by the `gastar-creditos` CLI check before each generation, not by a hook. See "Built: Nível 2 Higgsfield assets" below.

> **Settled (grilling 2026-09-29):** plugin name `estudio`, entry skill `/estudio:estudio` (not `/studio:dirigir`); package in `plugin/estudio/`; Higgsfield API-key path dropped for v1. See [estudio-plugin-decisions](../analyses/estudio-plugin-decisions.md).

> **Contradiction:** the [Narrado grilling](../sources/grilling-canal-dark-narrado-2026-11-30.md) (2026-11-30, not built) allows API keys plugin-wide through sensitive `userConfig` consumed by a local MCP server (ADR 0009, proposed, amends 0002); the built plugin still has no key path, and the Críticos below are still three (a fourth, the Verificador de fatos, is decided for Narrado Projetos).

## Built: Estúdio folder and `estado` (ticket #3)

- The deterministic CLI is `plugin/estudio/scripts/estudio.mjs` (JSON out; exit 2 on usage error), called from the entry skill as `node "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" <cmd> "."`.
- `criar` scaffolds a folder: marker `estudio.json` (`schemaVersion: 1`), `projetos/`, and the Remotion template copied from `plugin/estudio/template/` (never overwrites; refuses an existing Estúdio).
- `estado` validates the marker, `perfil.md`, each `projetos/<projeto>/{projeto.md,kit.json}` and `videos/<vídeo>/video.md` (frontmatter `status`, `rodada`, `nivel`, `gate: aberto`), and returns Projetos, Vídeos, what waits for the Criadora and one `nextStep`. Names are reported NFC so Mac paths match.
- Layout contract: `plugin/estudio/scripts/lib/layout.mjs`; tests: `tests/estado.test.mjs`.

## Built: preparing the computer (ticket #4)

- `plugin/estudio/hooks/hooks.json` registers one `SessionStart` command that is valid in both bash and PowerShell: bash runs `scripts/verificar.sh` and exits; PowerShell (Windows without Git Bash) reads `` `# <# … #> `` as a comment and runs `scripts/verificar.ps1`. It prints one line only when something is missing and never installs. Evidence: `tests/preparar.test.mjs` (bash and PowerShell hook tests).
- `verificar.sh` / `verificar.ps1 --json` returns `missing` (`node`, `ffmpeg`, `ffprobe`, `python`, `speech-model`, `remotion`) and `tools` (full paths). The skill runs every program by that path, because the portable runtimes are not on PATH.
- `instalar.sh` (macOS, Linux) and `instalar.ps1` (Windows) install one step at a time (`node`, `ffmpeg`, `python`, `modelo`, `remotion`, or `tudo`) into `${CLAUDE_PLUGIN_DATA}/runtime/`, with pinned Node, uv and Python versions (see the scripts' headers) + faster-whisper, and a static ffmpeg (latest release from martin-riedl on macOS; BtbN's 9.0 branch on Linux/Windows, rebuilt upstream, not pinned). Remotion dependencies go to the Estúdio's `node_modules/`. Caches stay in `${CLAUDE_PLUGIN_DATA}/cache/`. Re-runs skip what works. The `modelo` step reads the `speech-model` source of `vendor.json` (name, sha256, Release URL per file), downloads each file into `${CLAUDE_PLUGIN_DATA}/modelos/large-v3-turbo/` through `${CLAUDE_PLUGIN_DATA}/partial/speech-model/`, moves it in only after its sha256 matches, and deletes and reports a file that fails; a verified file is skipped. A file cut halfway stays in `partial/` and the next run continues it (curl `-C -`; a ranged `HttpWebRequest` on Windows) instead of starting ~1.6 GB again, and a progress line (`<file>: N MB baixados até agora…`) is printed every 15 s (`ESTUDIO_PROGRESS_SECONDS` changes it for tests) (review round 1 of spec #29). `ESTUDIO_MODEL_MANIFEST` points it (and the check) at another manifest, so tests serve local `file://` fixtures. `verificar` reports `speech-model` in `missing` when any manifest file is absent (presence only, no hashing) and never downloads. The Diretor's preparation question states the total (~2 GB). The scripts' identifiers (functions, variables, and the PowerShell parameters `-Step` and `-DataDir`) are English; the step names, the pre-existing `ESTUDIO_*` variables, the JSON keys and every printed message are the unchanged external contract; the test override `ESTUDIO_MODEL_MANIFEST`, new in this spec, is English.
- System stubs are never run by the check: macOS `/usr/bin/python3` (it opens the developer-tools window) and the Windows Store `python.exe`.
- Verified: a real install on Linux (73 s, nothing written to `$HOME`) and on Windows through WSL interop (96 s); `claude plugin uninstall` deletes `plugins/data/estudio-studio`. macOS is not verified on a Mac yet (end-to-end run, ticket #19).

## Built: Perfil and Autonomia (ticket #5)

- Skill `plugin/estudio/skills/perfil/SKILL.md` (`/estudio:perfil`): the Entrevistador asks seven questions once — `quem-sou`, `trabalho`, `rotina`, `tempo-para-aprovar`, `nivel-tecnico`, `tom`, `autonomia` — and writes `perfil.md` (pt-BR) at the Estúdio root; reopening it edits only the answers she picks. The entry skill runs it when `estado` returns `nextStep.action: "perfil"`.
- Every question offers "Decide você": the recommendation becomes the answer and its key is listed under `decide-voce` in the frontmatter (removed when she later answers herself).
- `estado` validates the Perfil (`plugin/estudio/scripts/lib/perfil.mjs`: free-text answers present; `nivel-tecnico`/`tom`/`autonomia` among their options, accent- and case-insensitive; `decide-voce` names only known questions) and reports `perfil.{autonomia, tom, nivelTecnico, decideVoce}`. Tests: `tests/perfil.test.mjs`.
- Autonomia as told to her: baixa asks at every Gate; média decides what the Kit already answers; alta decides almost everything and stops only for the review before the final video. Credit spending always waits for her. Ticket #17 applies it to the Gates (below).

## Built: no third-party skills (ticket #23)

- The plugin no longer depends on the `watch` plugin or the `remotion-best-practices` skill; the Criadora installs only `estudio`. The repo's `.claude/settings.json` no longer declares the `claude-video` marketplace, and `scripts/instalar.mjs` no longer installs either skill.
- Frame sampling: `plugin/estudio/scripts/frames/frames.py` and `runtime.py` are verbatim MIT copies from the `watch` skill (pinned commit and sha256 in `plugin/estudio/vendor.json`, attribution in `plugin/estudio/THIRD_PARTY.md`; `.gitattributes` marks them `-text` so the bytes never change). `amostrar.py` is the entry point: `--modo visao-geral` (scene-aware or uniform, near-duplicates dropped, cap 100) and `--modo zona-do-rosto` (1 fps over the whole clip, near-duplicates kept, for the Zona do rosto). It needs only Python stdlib + ffmpeg/ffprobe, run by `tools.*` paths; timestamps are on the source clock. Tests: `tests/amostrar.test.mjs` (need `ESTUDIO_DADOS` pointing at an installed plugin data folder, else skipped), `tests/terceiros.test.mjs`.
- Remotion guidance: `plugin/estudio/skills/estudio/references/remotion/` — 13 topic files written in our own words from Remotion's agent-skill rules at tag `v4.0.451` (the template's pinned version when they were written; it now pins 4.0.547), checked against the 4.0.451 type definitions; not copied, because the Remotion License does not clearly allow redistribution. The entry skill routes all Remotion work there.
- Speech model mirror (ticket #31, spec #29, ADR 0006): `scripts/espelhar-modelo.sh` (maintainer only) downloads the five CTranslate2 files of `mobiuslabsgmbh/faster-whisper-large-v3-turbo` at `0a363e9`, hashes them (always a fresh download, never a local copy), creates or refreshes the Release `modelo-large-v3-turbo-0a363e9` on `rodrigorjsf/studio` (idempotent; `--dry-run` publishes nothing) and prints the manifest entries. `plugin/estudio/vendor.json` records them as source `speech-model`, mode `mirrored` (name, sha256, Release URL per file); `THIRD_PARTY.md` §4 carries the MIT attribution. Tests: `tests/espelhar-modelo.test.mjs`, `tests/terceiros.test.mjs`.
- Host list and allowlist guidance (ticket #33, spec #29, ADR 0006): `plugin/estudio/hosts.json` is the one list of every host the Preparação reaches: `github.com` and `release-assets.githubusercontent.com` (where GitHub Release downloads redirect: the model, BtbN ffmpeg, uv), `nodejs.org`, `ffmpeg.martin-riedl.de` (macOS), `releases.astral.sh` (the Python uv downloads), `pypi.org` + `files.pythonhosted.org` (faster-whisper), `registry.npmjs.org` (Remotion). Each is `verified` from a real Preparação run through a logging proxy on 2026-09-30 (method in the file). No Hugging Face host. `scripts/check-plugin.mjs` (covered by `tests/plugin-structure.test.mjs`) fails when an installer URL or a `vendor.json` URL uses a host the list lacks, or when the list holds a Hugging Face host. `getting-started.md` (section *If a Preparação download is blocked*) tells the Diretor to give the guidance (Settings → Capabilities / Configurações → Recursos, admin-only on Team/Enterprise) only after a download fails, with the whole list in one message; `SKILL.md` links a failed download step to it.

## Built: new Vídeo, briefing and ingest (ticket #9)

- Skill `plugin/estudio/skills/novo-video/SKILL.md` (`/estudio:novo-video`): the Diretor picks the Projeto (only one whose Kit is approved), takes one recording per Vídeo, runs the short Vídeo briefing (objetivo, chamada para ação, momentos-chave, "o que muda do Kit" with the Kit's empty text fields folded in, and the Nível per Vídeo), then names the missing Prints with reasons and moves the Vídeo to `Planejamento`.
- CLI `plugin/estudio/scripts/lib/video.mjs`: `novo-video` copies the recording byte for byte into `videos/<vídeo>/original/` (her file is never moved; a second recording into an existing Vídeo is refused) and writes `video.md` — frontmatter `status`, `nivel`, `rodada`, `gate`, `original`, `master`, `creditosEstimados`, `creditosGastos`, `perguntas`, `gates`, `aprovacoesAutomaticas`, `iniciadoEm`, `entregueEm`; pt-BR briefing sections in the body. `registrar-video` records the Nível, a Status and counter increments; `zona-do-rosto` joins the face measured on each frame into `zona-do-rosto.json`.
- Persona `plugin/estudio/agents/assistente-de-edicao.md` (`claude-sonnet-5-5`, effort `high`, tools Bash/Read/Write): transcribes with `plugin/estudio/scripts/transcrever.py` (faster-whisper, model loaded by path from `${CLAUDE_PLUGIN_DATA}/modelos/large-v3-turbo/`, never downloaded: exit 3 = model not prepared, nothing written; Kit glossary as a spelling hint), samples frames with `amostrar.py`, measures a face box on every face-zone frame (`medicoes.json`) and returns a report with the Prints that would help.
- Zona do rosto rule (`plugin/estudio/scripts/lib/ingest.mjs`): accepted only from a face-zone sampler run over the whole clip (no gap wider than 1 s, or duration/600 past 10 min) with every frame measured; the zone is the union of the boxes plus a 0.05 margin, or `null` when no face appears.
- `estado` reports per Vídeo `briefing` and `ingest.{transcricao, zonaDoRosto}` and validates the counters, timestamps, `palavras.json` and `zona-do-rosto.json`. The installers pin `faster-whisper==1.2.1` with `av<19` (PyAV 19 breaks every transcription). Tests: `tests/video.test.mjs`, `tests/transcrever.test.mjs`.

## Built: Plano and Quadros de estilo (ticket #10)

- Skill `plugin/estudio/skills/plano/SKILL.md` (off her menu, `user-invocable: false`; the Diretor routes to it): for a Vídeo in `Planejamento`, the Diretor has the Roteirista-estrategista draft the Plano, checks it, has the Guardião da marca and the Revisor de plataforma review it (three internal turns at most, then one escalation question), has the Diretor de arte render the Quadros de estilo, which the same two Críticos review, and holds the Gate. The Plano and the Quadros share one Gate when the Kit defines the style (no empty look text field of the Kit; `som.*` does not count). Otherwise the Plano has its own Gate and the Quadros a second one. Her requests go to `pedidosDela` and win over the repertoire.
- Plano file `videos/<vídeo>/plano.json`, schema in `plugin/estudio/scripts/lib/plano.mjs`. It holds:
  - `tempoEstimadoMin`, plus `creditosEstimados` for Nível 2;
  - 2–3 `direcoes`, exactly one of them `recomendada`;
  - `pedidosDela`;
  - `cenas`, each a repertoire `tipo` with `inicio`/`fim` and a `gatilho {indice, palavra}` into `palavras.json`; only `camera` may omit it. Optional `elementos[].area` and a `print {arquivo, frase}`;
  - `quadros[] {rotulo, tempo, arquivo}`;
  - the stamps `aprovadoEm` and `quadrosAprovadosEm`.
- CLI `plano` (read-only) refuses the following:
  - a trigger whose word is not the transcript's;
  - a scene that starts before its word is said;
  - a scene that ends after the Master;
  - an element over the Zona do rosto on a full camera. Moved-camera scenes are listed in `rostoNaoVerificado` instead;
  - text outside the 9:16 Área livre (y 250/1920 to 1−420/1920);
  - a missing Print or highlight phrase;
  - fewer than 2 or more than 3 Quadros, or Quadros not rendered.

  It also returns `gate: unico | separado` and `lacunasDoKit`.
- CLI `aprovar-plano <plano|quadros|plano-e-quadros>` refuses the wrong Gate shape or a Plano that breaks a rule. On approval it stamps the Plano, closes the Gate and adds 1 to `gates`; once both parts are approved the Vídeo moves to `Construção`. `registrar-video` now also records `gate: "aberto" | null`. `estado` reports `plano` and `quadros` for each Vídeo.
- Personas `plugin/estudio/agents/roteirista-estrategista.md` and `diretor-de-arte.md` (`claude-opus-5-5`, effort `medium`, tools Bash/Read/Write).
- Template composition `plugin/estudio/template/src/quadro/QuadroDeEstilo.tsx` draws the Master (`<Video>` from `@remotion/media`) at the chosen frame, with the Kit's title and caption on top. `loadKit` now follows the Vídeo's own Kit (prop `video`). Tests: `tests/plano.test.mjs` (Seam 1) and `tests/quadro.test.mjs` (Seam 2, a real H.264 frame).

## Built: Pré-corte (ticket #14)

- Off by default (ADR 0003). `pausas` (`plugin/estudio/scripts/lib/precorte.mjs`) reads the Master's `palavras.json` and lists every silence of 1.5 s or more before the first word, between two words or after the last word; it probes the Master's duration with `ffprobe`. `semCorte: true` (long pauses adding up to 3 s or more) makes the Diretor warn her and offer the Pré-corte as a Gate, never approved automatically (`plugin/estudio/skills/novo-video/references/pre-corte.md`, step 6 of `/estudio:novo-video`).
- Persona `plugin/estudio/agents/editor-de-pre-corte.md` (`claude-sonnet-5-5`, effort `high`, tools Bash/Read/Write) proposes the cuts (silêncio, repetição, tropeço), always between words, in `precorte/proposta.json` with the kept segments (`manter`). The Criadora approves the list, or drops some cuts, before anything is cut.
- `precorte` takes the approved `{"manter": [{inicio, fim}]}` plus the `ffmpeg`/`ffprobe` paths. It snaps every boundary to a frame and refuses a boundary inside a word (`cuts-a-word`). It re-encodes the kept segments (H.264 + AAC) into `master/<name>.mp4`. It moves `palavras.json` onto the new Master's clock and rebuilds `transcript.md` sentence by sentence, keeping the Original's transcript in `transcricao/original/`, and writes the segment map to `precorte/mapa.json`. Finally it points `master` in `video.md` at the new file. The Original stays byte-identical.
- From then on the Master is locked (`locked-final-cut`): `precorte` refuses (`master-locked`) once `master` differs from `original`, or once the Vídeo has left `Briefing`, because the Plano is timed on the Master. The Zona do rosto measured on the Original stays valid, because it is one area over every frame of the Original, a superset of the Master's frames. Tests: `tests/precorte.test.mjs` (the cut tests need `ESTUDIO_DADOS`).

## Built: build, review Rodadas and Entrega (ticket #11)

- Skill `plugin/estudio/skills/edicao/SKILL.md` (off her menu, `user-invocable: false`; the Diretor routes to it): for a Vídeo in `Construção`, `QC interno`, `Revisão`, `Ajustes` or `Aprovado`. The Motion designer builds a version, the Diretor holds her review, the Finalizador renders the Entrega and the Diretor opens the delivery folder for her.
- Template base `plugin/estudio/template/src/_shared/edicao.tsx`: `<Edicao>` draws her Master as one continuous layer with its original audio, lasting exactly `duracao` seconds (`calculateEdicaoMetadata`, 30 fps); `<MutedMaster>` shows her again silently in a split or card; `sobreposicao: true` drops the Master for a transparent overlay. `EdicaoComLegendas` (Master + Kit captions) is registered as the simplest edit.
- CLI (`plugin/estudio/scripts/lib/revisao.mjs`):
  - `nova-versao` gives the next version folder `revisao/vNN/` (the open one again while her review is pending);
  - `abrir-revisao` needs at least one still PNG, then sets `Revisão`, `rodada` = N and opens the Gate;
  - `decidir-revisao` takes `aprovar` (no notes), `aprovar-com-ajustes` (notes, no scope change: straight to `Aprovado`, no new Rodada) or `pedir-mudancas` (to `Ajustes`); it consolidates the notes (trimmed, repeats dropped), names the scope changes, writes `decisao.json` and the pt-BR `notas.md`, closes the Gate and adds 1 to `gates`.
- CLI `entregar` (`plugin/estudio/scripts/lib/entrega.mjs`): for an `Aprovado` Vídeo, holds every `.mp4`/`.mov` in `entrega/` against the Master (picture duration within one frame; one audio track per MP4, none per overlay), then sets `Entregue` and `entregueEm` and returns `abrir`, the program that opens the folder (Finder, Explorer, `explorer.exe` with a Windows path in WSL, `xdg-open`). The full technical QC stays `qc`'s (ticket #12; since then `entregar` runs it on every MP4, see below).
- `estado` reports `versao {nome, decisao}` per Vídeo. Personas `plugin/estudio/agents/motion-designer.md` (`claude-opus-5-5`, effort `medium`, tools Bash/Read/Write/Edit) and `finalizador.md` (`claude-sonnet-5-5`, effort `high`, tools Bash/Read).
- Remotion adds a silent audio track to a render unless `--muted`: overlays are rendered muted. Tests: `tests/revisao.test.mjs`, `tests/entrega.test.mjs` (Seam 1), `tests/edicao.test.mjs` (Seam 2: a real render keeps the Master's duration and loudness, the overlay is transparent and silent).

## Built: technical QC (ticket #12)

- CLI `qc "<folder>" "<projeto>" "<vídeo>" "<render>" "<ffmpeg>" "<ffprobe>"` (`plugin/estudio/scripts/lib/qc.mjs`): holds one render (path relative to the Vídeo folder) against the Master in one ffprobe call plus one ffmpeg decoding pass per file (`blackdetect`, `freezedetect`, `ebur128=peak=true`). Returns `passed`, `problemas` `[{check, message}]`, `medidas` of both files (size, fps, duration, audio tracks, integrated loudness LUFS, true peak dBTP, black and frozen stretches) and `verificacaoManual` (always `photosensitivity`: flashes are not measured).
- Checks: `duration` (within one frame), `resolution` (a Formato canvas: 1080×1920, 1920×1080, 1080×1080), `frame-rate` (constant 30 fps, the edit's), `audio-tracks` (exactly one), `loudness` (within 1.5 LU of the Master; measured, never normalized), `black-frames` (≥ 0.5 s), `frozen-frames` (≥ 2 s; a black stretch counts as black only). Black or frozen stretches the Master already has are not the render's fault.
- Loudness is measured as played in stereo: a mono track is copied to both channels, because Remotion renders a mono Master that way (+3 LU against a plain mono measure, found by `tests/edicao.test.mjs`).
- `entregar` now takes `"<ffmpeg>" "<ffprobe>"` and runs the same checks on every MP4 in `entrega/`, so a failed QC always blocks the Entrega; overlays keep the duration and no-audio checks. Its answer carries `verificacaoManual` (photosensitivity) too. A silent Master and an equally silent render pass `loudness`.
- Persona `plugin/estudio/agents/qc-tecnico.md` (`claude-sonnet-5-5`, effort `high`, tools Bash/Read: no editing tools, enforced by `scripts/check-plugin.mjs`). The Motion designer renders each version in full into `revisao/vNN/`; the QC técnico judges it before her review opens, and judges the Finalizador's MP4s before the Diretor runs `entregar` (the Finalizador no longer runs it). Tests: `tests/qc.test.mjs` (Seam 1, ffmpeg fixtures: pass and each failure reason), `tests/entrega.test.mjs`.

## Built: brand and platform Críticos with the internal loop (ticket #13)

- Personas `plugin/estudio/agents/guardiao-da-marca.md` (`claude-sonnet-5-5`, effort `xhigh`) and `plugin/estudio/agents/revisor-de-plataforma.md` (`claude-sonnet-5-5`, effort `high`), both tools Bash/Read (no editing tools, enforced by `scripts/check-plugin.mjs`). The Guardião holds the key stills plus frames it samples from the full render (one every 3 s, into a temp folder outside the Estúdio) against the Kit: `cor`, `tipografia`, `logo`, `legenda`, `movimento`, `fazer-evitar`. The Revisor checks `area-livre` (9:16: top 250 px, bottom 420 px), `gancho` (first 3 s, sampled every 0.5 s) and `legenda-legivel` (~40 px, contrast, ≤ ~5 words, ≥ ~0.3 s per word). Both return `aprovado`/`reprovado` with coded reasons and never suggest fixes.
- CLI `qc-interno "<folder>" "<projeto>" "<vídeo>" '<json>'` (`plugin/estudio/scripts/lib/qc-interno.mjs`): records one turn of the three Críticos on the version being built, `{"vereditos": {qc-tecnico, guardiao-da-marca, revisor-de-plataforma: {veredito, motivos}}, "custo": {tokens, segundos}}` (a rejection needs reasons). It moves the Vídeo to `QC interno`, appends the turn to `revisao/vNN/qc-interno.json` and adds `turnosInternos`, `tokensInternos`, `segundosInternos` to `video.md` (new metric counters, also `registrar-video` `somar`-able). `proximo`: `abrir-revisao` (all approved), `corrigir` (back to the Motion designer, she is not told) or `escalar` (the third rejected turn in a row: Gate opened, `estado` shows her waiting; the Diretor asks one sentence with two options: see the version as it is, or follow her direction, which closes the Gate and starts a new cycle of three turns). Refusals: `awaiting-criadora`, `already-approved`, `invalid-turn`, `invalid-turns` (a damaged `qc-interno.json` never reads as a fresh start), `not-building`, `no-version`. `abrir-revisao` now refuses `not-reviewed` unless the version's last turn was approved or escalated, so nothing reaches her before the Críticos.
- Cost is the `total_tokens` and `duration_ms` the Agent tool reports for each persona run of the turn, summed by the Diretor; it is the evidence for the spec's "switch to Opus if Sonnet `xhigh` is weak or costly" decision.
- The Guardião and the Revisor also judge the Quadros de estilo before her Plano/Quadros Gate (`plugin/estudio/skills/plano/SKILL.md` step 5), same cap, turns recorded with `registrar-video` `somar`. The Entrega's QC técnico loop keeps the same cap, its checks counted the same way.
- Tests: `tests/qc-interno.test.mjs` (Seam 1), `tests/video.test.mjs` (the new counters), `tests/plugin-structure.test.mjs` (Seam 3: the package installs both Críticos).

## Built: Nível 2 Higgsfield assets (ticket #15)

- Higgsfield is an asset source only (ADR 0002). She reaches it through her own connector, logged in with her account. The edit is still assembled in Remotion. `plugin/estudio/skills/estudio/references/level-2-higgsfield.md` was rewritten to say so: no Higgsedit montage, no API-key path, and assets in `gerados/`. Higgsedit on explicit request, behind its own cost Gate, came in ticket #16 (below).
- CLI `plugin/estudio/scripts/lib/creditos.mjs`:
  - `aprovar-creditos` is the credit Gate, for a Nível 2 Vídeo with an approved Plano. It takes `{saldo, creditosEstimados?}`. It refuses `insufficient-balance` (the balance does not cover the estimate minus what is already spent), `over-budget` (the Kit's `creditos.porVideo`, or `porMes` counting the Projeto's other Vídeos approved this month) and `below-spent`. Otherwise it writes `creditosEstimados` and `creditosAprovadosEm` to `video.md`, lifts a stop (closing only the Gate that stop opened) and adds 1 to `gates`. Autonomia never approves it.
  - `gastar-creditos` runs before each generation is paid. It takes exactly `{arquivo, creditos, saldo, modelo, prompt}`; any other key, a secret included, is refused unwritten. It refuses without the credit Gate, while a Gate is open or after a stop until she approves again (`creditosParadosEm`), when the prompt lacks `no text`/`sem texto`, when the balance does not cover the cost, and for a file already paid for. A cost that would take the spending past the estimate × 1.2 is refused as `over-limit`: the check also opens the Gate, so the work stops and `estado` shows the Vídeo waiting for her. Otherwise it adds the cost to `creditosGastos` and appends the generation to `gerados/gerados.json`. "Spent" is the sum of the quoted costs.
- Persona `plugin/estudio/agents/artista-generativo.md` (`claude-sonnet-5-5`, effort `high`). Its tools are Bash, Read, `mcp__claude_ai_Higgsfield` and `mcp__higgsfield`: the two server names her connector can take. That is not yet verified end to end. It generates before the Motion designer builds, downloads into `gerados/`, and redoes an image that shows text.
- Template: `<Gerado>` in `plugin/estudio/template/src/_shared/edicao.tsx` shows a generated image or clip over the frame, and a clip is always muted. `videoFile` serves any file of the Vídeo folder.
- The structure check (`scripts/check-plugin.mjs`) rejects a package that names `HF_KEY`, `HF_API_KEY`, `HF_API_SECRET` or `hf_api.py`.
- Tests: `tests/creditos.test.mjs` (Seam 1), `tests/gerados.test.mjs` (Seam 2: a generated image reaches the frame; a noisy generated clip leaves her loudness unchanged) and `tests/plugin-structure.test.mjs` (Seam 3).

## Built: Higgsedit on request (ticket #16)

- Higgsedit (Higgsfield's cloud editor) montages a stretch of a Nível 2 Vídeo, or the whole Vídeo, only when she explicitly asks for one of its own effects (ADR 0002). The Diretor never proposes it, and neither "decide você" nor Autonomia chooses it (`plugin/estudio/skills/edicao/SKILL.md`).
- CLI `plugin/estudio/scripts/lib/creditos.mjs` now holds two budgets per Vídeo, each with its own Gate and its own ~20% stop: the generation credits and Higgsedit (`higgseditCreditosEstimados`, `higgseditCreditosGastos`, `higgseditAprovadoEm`, `higgseditParadoEm` in `video.md`, validated by `estado`).
  - `aprovar-higgsedit` takes `{pedido, trecho, creditosEstimados, saldo}`. Without her words it refuses `no-request`; `trecho` is `"video-inteiro"` or `{inicio, fim}` of her Master. It refuses like the credit Gate (`not-nivel-2`, `plano-not-approved`, `insufficient-balance`, `below-spent`, `over-budget`), counts one Gate, and appends her request to `higgsedit/pedidos.json`.
  - The Kit's `creditos.porVideo` and `porMes` hold both budgets together, for `aprovar-creditos` too.
  - `gastar-higgsedit` takes exactly `{arquivo, creditos, saldo}` for a video directly in `higgsedit/`, and appends each paid run, with the stretch of the request it was paid for, to `higgsedit/higgsedit.json`. A whole-Vídeo montage is delivered in the Kit's Formato only. A stop on one budget is lifted only by a new approval of that budget; approving one budget never closes the Gate the other's stop holds open.
- Persona `plugin/estudio/agents/montador-higgsedit.md` (`claude-sonnet-5-5`, effort `high`, tools Bash, Read and the two Higgsfield connector names). It keeps her Master as the one continuous base with her audio once, saves a stretch for the Motion designer to place with `<Gerado>` (muted), or the whole Vídeo's render into the version folder with its stills.
- The result goes through the same QC técnico, Críticos, review and `entregar` as any version. For the whole Vídeo, the Finalizador copies the approved version's render into `entrega/` instead of rendering.
- Tests: `tests/higgsedit.test.mjs` (Seam 1, including `qc` on a Higgsedit render: faithful passes, a re-mixed and shortened one fails `duration` and `loudness`) and `tests/plugin-structure.test.mjs` (Seam 3).

## Built: Autonomia, metrics and Kit learnings (ticket #17)

- `aprovar-automatico "<folder>" "<projeto>" "<vídeo>" "<gate>"` (`plugin/estudio/scripts/lib/autonomia.mjs`) approves a Gate on her behalf only when her Perfil's Autonomia allows it: `alta` → the Plano and Quadros de estilo Gates (`plano`, `quadros`, `plano-e-quadros`); `média` and `baixa` → no Gate (média's "decide what the Kit answers" is the short briefing and the single merged Gate, not an automatic approval). Credits, Higgsedit, the Pré-corte, the Kit, her review of the edit and the Kit learnings are refused `never-automatic`. An approval goes through `aprovar-plano` (same rule checks), counts the Gate, adds 1 to `aprovacoesAutomaticas`, and is listed with her Autonomia and the time in the Vídeo's `aprovacoes-automaticas.json`, which `estado` reports per Vídeo; the plano skill tells her in one line. Tests: `tests/autonomia.test.mjs`.
- `estado` reports `metricas` per Projeto: over its delivered Vídeos (Entregue or Arquivado, with `iniciadoEm` and `entregueEm`), the averages (one decimal) of `perguntas`, `gates`, `aprovacoesAutomaticas`, `rodadas`, `minutosAteEntrega` and the internal loop's counters, plus each Vídeo's own numbers in start order (`porVideo`); `medias` is `null` before the first delivery. The projetos skill shows them. Tests: `tests/metricas.test.mjs`.
- After the Entrega (edicao skill step 6) the Diretor proposes at most three Kit learnings and asks her once; `arquivar` (`plugin/estudio/scripts/lib/arquivar.mjs`) records every proposal with her answer in `aprendizados.json`, applies only the approved ones through `editar-kit` (re-validated; existing Vídeos keep their Kit) and moves the Vídeo to Arquivado (`arquivadoEm`). A learning that would break the Kit is refused and nothing changes. The learnings question comes after the Entrega and is not counted in the metrics. Tests: `tests/arquivar.test.mjs`.

## Built: repo cleanup and install guide (ticket #18)

- Every skill pins `model: claude-opus-5-5` and `effort: medium`, the spec's setting for the Diretor and the Entrevistador on the main thread; `scripts/check-plugin.mjs` rejects a skill with no pinned model and effort, as it does a persona (review round 2).
- Every persona declares a display `color`, grouped by Esteira stage (cyan ingest/Pré-corte, purple Plano/Quadros, blue build, orange credit spenders, green Entrega, red/yellow/pink for the three Críticos). `scripts/check-plugin.mjs` rejects a missing color or one outside the eight Claude Code accepts.
- The structure check also rejects upstream leftovers in the package: the upstream `edicoes/`, `guias/` and `tools/*.py` paths, `npm run instalar`, and `ticket #N` markers. The translated references now describe the Estúdio folder instead of the upstream repo layout.
- `plugin/estudio/THIRD_PARTY.md` credits the forked upstream (`mackswendhell/studio`, MIT) with its license text.
- `README.md` is the Criadora-facing hub (pt-BR): what the plugin is, the Esteira diagram, the two Níveis, the marketplace install in the Desktop Code tab on Mac and Windows, credits. The maintainer guide is `docs/developer-guide.md`.
- The upstream API-key script moved to `docs/archive/hf_api.py` (reference only, ADR 0002).
- Not done here (see the #18 handoff): the root `CLAUDE.md` still holds the upstream director persona, and the upstream `edicoes/`, `guias/`, `estilos/`, `src/`, `projetos/`, `tools/transcrever.py`, `scripts/instalar.mjs` and `remotion.config.ts` still sit at the repo root.

## Built: repo root cleaned of upstream leftovers (ticket #30)

- The root `CLAUDE.md` is now a short maintainer guide (pt-BR conversation, English artifacts) pointing at `docs/developer-guide.md`, `CONTEXT.md`, `docs/adr/` and `README.md`; the director persona lives only in `plugin/estudio/skills/estudio/`.
- The upstream root `guias/`, `estilos/`, `src/`, `tools/`, `scripts/instalar.mjs` and `remotion.config.ts` are deleted; the plugin under `plugin/estudio/` holds the only copy. `package.json` drops the `instalar`, `studio` and `compositions` scripts, `tsconfig.json` and `scripts/check-split-layouts.mjs` cover only `plugin/estudio/template/src/`.
- `tests/plugin-structure.test.mjs` fails if the persona heading, `npm run instalar`, `hf_api`, `HF_KEY` or `edicoes` return to the root `CLAUDE.md`, or if an upstream root folder is tracked again.
- Still at the root: `projetos/` (the sample project). This closes the "Not done here" note of ticket #18 above.

## Built: template helpers in English with deprecated aliases (ticket #34)

- The non-glossary Portuguese helpers of `plugin/estudio/template/src/_shared/{kit.ts,marca.tsx,edicao.tsx}` are renamed to English: `calculateKitMetadata`, `loadKit`, `projectFile`, `DIMENSIONS`, `DEFAULT_KIT`, `KitProps`, `Font`, `scaleToFrame` (kit); `fontStyle`, `useKitFonts`, `useKitEntrance`, `KitCaptions`, `Word` (brand); `calculateEdicaoMetadata`, `videoFile`, `EDICAO_FPS`, `EdicaoProps`, `MutedMaster`, `EdicaoWithCaptions`, `EdicaoWithCaptionsProps` (Edicao). Glossary terms and the component names built from them (`Edicao`, `Kit`, `Formato`, `Gerado`, `QuadroDeEstilo`) and the props a Vídeo composition passes (`projeto`, `formato`, `video`, `master`, `duracao`) keep their pt-BR spelling, as do the composition ids (`EdicaoComLegendas`, selected by id in renders, though the component is now `EdicaoWithCaptions`).
- Every old name is exported as a `@deprecated` alias of its new name (expand step of an expand–contract rename), so an Estúdio's existing Vídeo compositions keep compiling. Removing the aliases is a later breaking release.
- The Motion designer and Diretor de arte prompts and `references/level-1-remotion.md` name only the new helpers. `tests/template-names.test.mjs` checks that the plugin mentions each old name only as its alias, and typechecks two fixture compositions (`tests/fixtures/template-names/`) in a scaffolded Estúdio: one using only the old names, one using the new.

## Built: Caderno (ticket #40)

- `caderno.md` joins the Estúdio layout at the root and in each Projeto folder (contract: `plugin/estudio/scripts/lib/layout.mjs`). The CLI command `caderno` (`plugin/estudio/scripts/lib/caderno.mjs`) is the only writer; `estado` reports both paths (`caderno: {caminho, existe}`); every persona prompt has a "The Caderno" section with `<caderno-estudio>`, `<caderno-projeto>` and the `caderno-proposto` report field. Full description: [caderno](caderno.md). Tests: `tests/caderno.test.mjs`.

## Built: one done-gate, CI and a plugin-loaded guard (2026-11-30 retro)

- `scripts/check.mjs` (`npm run check`) is the single done-gate: tests, typecheck, split layouts, plugin structure, and `scripts/check-wiki.mjs`, which fails when a `raw/research/<topic>/` file is missing from its README, a wiki page is missing from `index.md`, or a wiki link is broken (`tests/check-wiki.test.mjs`). `.github/workflows/check.yml` runs it on every PR and push to `main`; before this the repo had no CI or git hook.
- The estudio `SKILL.md` now starts by checking that the plugin is loaded: an empty or literal `${CLAUDE_PLUGIN_ROOT}` makes the Diretor stop and explain how to install and enable it (plugin 0.4.1). The README gained a "comando não reconhecido" note, and `docs/developer-guide.md` a "Test as a user" recipe (plugin really loaded, folder outside git, clean config), after a usage test failed because the Desktop app does not load plugins in WSL sessions.

## Findings from the canal dark research (2026-11-30)

Research only, nothing changed in code ([source](../sources/canal-dark-research.md)):

- The delivery render passes `--crf=17` (`plugin/estudio/agents/finalizador.md`, `motion-designer.md`, `level-1-remotion.md`); on macOS `--crf` silently disables VideoToolbox hardware encoding, so long renders should use `--video-bitrate` [sourced].
- The template pins Remotion 4.0.451; 4.0.534–4.0.540 add shared-memory capture, a decoder-thread cap and an out-of-memory fix for long `<OffthreadVideo>` renders [sourced].
- The Remotion terms ask downloadable projects to say "built with Remotion" and link `remotion.dev/docs/license/pricing`; `remotion-manual.md` links `remotion.dev/license` [sourced; interpretation].

> **Contradiction:** `level-2-higgsfield.md` section 4 lists `kling3_0` at ~1.75 cr/s; Higgsfield's live pages give 2–2.5 cr/s, and `seedance_2_0` 1080p at 9 or 12 cr/s depending on the post ([AI visual note](../../raw/research/canal-dark/notes/ai-visual-generation.md)). The reference already tells Claude to confirm with `models_explore`.

## Built: long-form render readiness (ticket #50, spec #48)

- The template and the repo pin Remotion, `@remotion/cli` and `@remotion/media` to 4.0.547 (4.0.540 or later is the floor for long renders); `tests/remotion-pin.test.mjs` keeps the two `package.json` files and the installed packages on one version.
- The delivery render (`agents/finalizador.md`, `agents/motion-designer.md`, `references/level-1-remotion.md`) passes `--hardware-acceleration=if-possible --video-bitrate=8M` and no `--crf`; `scripts/check-plugin.mjs` rejects any text file of the package that passes `--crf` (`tests/plugin-structure.test.mjs`).
- `template/package.json` says "Built with Remotion" and links the Remotion licensing page; the structure check requires it, and `remotion-manual.md` links the same page.
- The Higgsfield cost table in `references/level-2-higgsfield.md` section 4 now prices `kling3_0` at ~2.5 cr/s, `seedance_2_0` at ~12 cr/s and adds Seedance 2.5 at ~16 cr/s, with the date they were checked (2026-11-30); `tests/higgsfield-costs.test.mjs` pins them. This resolves the contradiction above.
