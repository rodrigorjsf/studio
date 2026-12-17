# Timed reference journey: how much of a Vídeo is the conversation

Spec #120 (performance programme), ticket #124. Measured on 2026-12-15, 12:45 to 15:33 (-03:00), on the maintainer's computer inside WSL2 (an Intel i7-10700K shown as 12 logical processors, 7.9 GB of RAM, an NVIDIA RTX 3060 with 12 GB, Node 26.13.1, Claude Code 2.1.337). The plugin was `estudio` 0.6.20 at commit `b2811b4` (its `plugin/estudio/` is identical to `3845693`'s), loaded the way a creator loads it: the `studio` marketplace added from the checkout and `estudio@studio` installed in a throwaway `CLAUDE_CONFIG_DIR`, every creator message one `claude -p --model claude-opus-5-5` turn, keyless (the free voice `pm_alex`, no key configured, no paid call).

## Headline

| | Gravado Vídeo | Narrado Vídeo |
|---|---|---|
| Wall time (creator turns only, her thinking time left out) | 26:31 | 108:07 |
| Model and orchestration | 21:09 (80%) | 43:08 (40%) |
| Commands (programs run by the Diretor and the personas) | 5:22 (20%) | 61:48 (57%) |
| Web search and fetch | 0:00 | 3:12 (3%) |
| Tool calls, model turns | 296, 211 | 591, 407 |
| `claude -p` turns, session cost reported by Claude Code | 9, USD 9.27 | 14, USD 25.63 |

- A Gravado Vídeo of 56 s is four fifths conversation. The commands the programme targets are a small part of it: Remotion renders and stills 2:28, `qc` and `prova` 0:21, the template typecheck 0:11 and the transcription of the 56 s of speech 0:08, 3:08 in all, 12% of the wall. Halving every one of them would save about 1:34 (6%).
- A Narrado Vídeo of 1:43 spent 53:42 in one phase, the archive sourcing (Fontes), and 44:35 of that in commands: after about 35 minutes of searching, Wikimedia Commons answered HTTP 429 with `Retry-After: 600`, and the persona waited in `sleep` and `until` loops (issue #203 asks why). Without that phase the Narrado wall is 54:25: model and orchestration 34:01 (63%), commands 17:12 (32%), web 3:12 (6%).
- The biggest conversation costs, in order: Gravado Quadros 10:28 (40% of its Vídeo, 86 model turns, with the Plano reviews and the Gate running beside the Diretor de arte); Narrado Críticos 24:09 (22%, three internal rounds, 247 tool calls, 115 model turns); Gravado v01 build 5:13.
- The ingest reads frames one by one: the Assistente de edição made 42 `Read` calls on the sampled frames (the overview frames and the 56 Zona do rosto frames, one per second of the recording) in 11 model turns, for 56 s of recording, against 8 Bash calls. The Zona do rosto sampling is one frame per second, so a three-minute recording has about three times as many.
- The Narração of 280 words took 1:09 and 6 model turns: the first `narrate` call went alone and the other eight were issued together in one model turn, 1:38 of `narrate` time summed.

One journey of each kind is one sample: the Narrado Críticos loop ran three rounds and the Gravado one none, which alone moves the Narrado total by about 20 minutes. Read the shares as orders of magnitude, and compare a later journey only with the same recording, the same script length and the same number of review rounds.

## How it was measured

Everything comes from the evidence `verify-estudio` keeps (`.git/verify-estudio/runs/<run>/`): `turns.log` (when each creator turn started and ended) and `transcripts/` (the session transcript and every persona's own transcript, with a timestamp on each message and tool call). `scripts/journey-timing.mjs` turns them into the tables below: `node scripts/journey-timing.mjs <run folder> --kind gravado|narrado [--markdown]`.

- **Wall time** is the sum of the creator turns, from `claude -p` starting to its exit. The time between turns (the creator reading and answering) is left out. 0:35 (Gravado) and 1:13 (Narrado) of it are the process start and stop of the turns, hooks included, kept in the phase they fall in.
- **Command time** is the wall time during which at least one Bash or services-server tool call was running, in the Diretor or in any persona; commands that overlap count once. A command moved to the background counts until its completion notice. Waiting in `sleep` or `until` is a command, so rate-limit waits show up here.
- **Web time** is the same for WebSearch and WebFetch, without the time a command already covers.
- **Model and orchestration** is the rest: the model writing, the reads of images and files, the Diretor waiting for a persona, the hand-offs, and the harness.
- **Tool calls** count every call of the Diretor and of every persona; **model turns** count the distinct assistant messages of the Diretor and of every persona.
- **A phase** starts at the model turn that issues its first marker call and lasts until the next phase starts; a phase never starts again once a later one began. The markers are in `scripts/journey/phases.mjs`: `novo-video` (Ingest e briefing for a Gravado Vídeo, Ideia for a Narrado one), `escolher-tema` or `dossie` (Pesquisa e Roteiro), `narracao`, the `plano` skill or the Roteirista-estrategista (Plano), the Diretor de arte (Quadros), the `edicao` skill (Fontes, Narrado only), `nova-versao` (v01 build), `partes-do-render` (Partes, Narrado only), the QC técnico or `qc`/`prova` (Críticos), `abrir-revisao` (Revisão), `decidir-revisao` (Entrega) and `arquivar` (Arquivo). Before the first marker is Setup.
- Phases overlap in practice: the Plano reviews and the Quadros run at the same time and the Gate sits between, so Quadros holds all of them and Plano only the drafting. The persona table gives each run's own working time (the time a persona waited for the Diretor to call it again is left out).
- Claude Code's own accounting agrees on the Gravado journey: 26.2 min of session duration against 26:31, and 5.5 min of tool time against 5:22 of commands. On the Narrado journey its tool time (138.7 min) counts the foreground persona calls, so it cannot be compared.

## Gravado Vídeo

Projeto `Histórias do Passado`, Vídeo `O naufrágio do Titanic`, run `t124-gravado-b`: nine turns from `/estudio:estudio` to Arquivado. The creator answered everything a stage would ask in one paragraph per turn. The Plano took path A (20 scenes), the three Críticos approved v01 on the first pass, her review approved it in the first Rodada, and the delivered `entrega/O naufrágio do Titanic 9x16.mp4` is 55.979 s (h264 1080x1920, AAC stereo) against the Original's 55.967 s; its Pacote de provas reads `aprovado`.

### Phases

| Phase | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |
|---|---:|---:|---:|---:|---|---:|
| Setup | 2:15 | 1:50 | 0:25 | 0:00 | 15 (9 Bash, 6 other) | 15 |
| Ingest e briefing | 2:21 | 2:01 | 0:19 | 0:00 | 61 (13 Bash, 1 Agent, 47 other) | 20 |
| Plano | 1:59 | 1:58 | 0:01 | 0:00 | 16 (8 Bash, 3 Agent, 5 other) | 13 |
| Quadros | 10:28 | 8:33 | 1:56 | 0:00 | 106 (54 Bash, 6 Agent, 46 other) | 86 |
| v01 build | 5:13 | 3:14 | 1:58 | 0:00 | 27 (16 Bash, 1 Agent, 10 other) | 21 |
| Críticos | 2:35 | 1:56 | 0:39 | 0:00 | 45 (20 Bash, 3 Agent, 22 other) | 32 |
| Revisão | 0:17 | 0:17 | 0:00 | 0:00 | 2 (1 Bash, 1 other) | 3 |
| Entrega | 1:11 | 1:08 | 0:03 | 0:00 | 22 (10 Bash, 3 Agent, 9 other) | 18 |
| Arquivo | 0:12 | 0:12 | 0:01 | 0:00 | 2 (2 Bash) | 3 |
| Total | 26:31 | 21:09 | 5:22 | 0:00 | 296 (133 Bash, 17 Agent, 146 other) | 211 |

### Persona runs

| Persona run | Rounds | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |
|---|---:|---:|---:|---:|---:|---|---:|
| estudio:assistente-de-edicao, Ingest the Titanic Vídeo | 1 | 1:42 | 1:24 | 0:19 | 0:00 | 50 (8 Bash, 42 other) | 11 |
| estudio:roteirista-estrategista, Draft the Titanic Plano | 1 | 1:24 | 1:23 | 0:01 | 0:00 | 8 (6 Bash, 2 other) | 8 |
| estudio:guardiao-da-marca, Brand review of the Plano | 1 | 0:22 | 0:22 | 0:00 | 0:00 | 5 (2 Bash, 3 other) | 3 |
| estudio:revisor-de-plataforma, Platform review of the Plano | 1 | 0:20 | 0:20 | 0:00 | 0:00 | 3 (3 other) | 2 |
| estudio:diretor-de-arte, Render the Quadros de estilo | 2 | 4:29 | 3:15 | 1:14 | 0:00 | 36 (24 Bash, 12 other) | 32 |
| estudio:guardiao-da-marca, Brand review of the Quadros | 1 | 2:22 | 2:02 | 0:20 | 0:00 | 19 (9 Bash, 10 other) | 13 |
| estudio:revisor-de-plataforma, Platform review of the Quadros | 1 | 0:29 | 0:29 | 0:00 | 0:00 | 7 (2 Bash, 5 other) | 4 |
| estudio:revisor-de-plataforma, Platform re-review of Quadros | 1 | 0:29 | 0:29 | 0:00 | 0:00 | 6 (2 Bash, 4 other) | 4 |
| estudio:guardiao-da-marca, Brand re-review of Quadros | 1 | 2:16 | 1:57 | 0:19 | 0:00 | 11 (8 Bash, 3 other) | 9 |
| estudio:motion-designer, Build version v01 | 1 | 5:00 | 3:02 | 1:58 | 0:00 | 25 (15 Bash, 10 other) | 18 |
| estudio:qc-tecnico, QC and Prova of v01 | 1 | 0:40 | 0:19 | 0:21 | 0:00 | 8 (3 Bash, 5 other) | 5 |
| estudio:guardiao-da-marca, Brand review of v01 | 2 | 2:21 | 2:04 | 0:18 | 0:00 | 24 (12 Bash, 12 other) | 16 |
| estudio:revisor-de-plataforma, Platform review of v01 | 2 | 0:37 | 0:29 | 0:08 | 0:00 | 9 (4 Bash, 5 other) | 7 |
| estudio:finalizador, Render the Entrega | 1 | 0:10 | 0:08 | 0:01 | 0:00 | 3 (3 Bash) | 3 |
| estudio:social-media, Write the Texto do post | 1 | 0:13 | 0:12 | 0:00 | 0:00 | 3 (2 Bash, 1 other) | 3 |
| estudio:revisor-de-plataforma, Judge the Texto do post | 1 | 0:14 | 0:14 | 0:00 | 0:00 | 9 (1 Bash, 8 other) | 2 |

### Command time by kind

The time of each kind is summed over its calls, so calls that ran at the same time (in the background or in parallel personas) count in full.

| Kind of command | Calls | Time summed over calls |
|---|---:|---:|
| Remotion render and still | 5 | 2:28 |
| other commands | 83 | 2:18 |
| qc and prova | 2 | 0:21 |
| typecheck (tsc) | 4 | 0:11 |
| studio commands | 38 | 0:10 |
| speech transcription | 1 | 0:08 |

Process start and stop of the 9 turns, included in the walls above: 0:35

## Narrado Vídeo

Projeto `Mares e Memórias`, Vídeo `O naufrágio do Titanic`, run `t124-narrado`: fourteen turns from `/estudio:estudio` to Arquivado. The creator named the topic and asked for about two minutes of narration; the script has 280 words, the Narração is 103.2 s, the render is one part of 3096 frames (1920x1080, 30 fps), v01 went through three internal rounds and was shown with one open detail, and the Pacote de provas reads `inconclusivo`.

### Phases

| Phase | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |
|---|---:|---:|---:|---:|---|---:|
| Setup | 3:27 | 2:45 | 0:42 | 0:00 | 25 (15 Bash, 1 MCP, 9 other) | 28 |
| Ideia | 3:09 | 2:28 | 0:00 | 0:41 | 29 (1 Bash, 25 Web, 2 Agent, 1 other) | 14 |
| Pesquisa e Roteiro | 5:43 | 3:11 | 0:02 | 2:31 | 34 (8 Bash, 18 Web, 2 Agent, 6 other) | 17 |
| Narração | 1:09 | 0:27 | 0:42 | 0:00 | 12 (4 Bash, 8 MCP) | 6 |
| Plano | 3:03 | 3:02 | 0:01 | 0:00 | 25 (15 Bash, 6 Agent, 4 other) | 25 |
| Quadros | 4:40 | 2:47 | 1:53 | 0:00 | 39 (19 Bash, 3 Agent, 17 other) | 31 |
| Fontes | 53:42 | 9:07 | 44:35 | 0:00 | 116 (98 Bash, 1 Agent, 17 other) | 115 |
| v01 build | 1:49 | 1:41 | 0:08 | 0:00 | 15 (10 Bash, 1 Agent, 4 other) | 13 |
| Partes | 4:21 | 1:18 | 3:03 | 0:00 | 10 (7 Bash, 3 other) | 10 |
| Críticos | 24:09 | 13:32 | 10:37 | 0:00 | 247 (53 Bash, 11 Agent, 183 other) | 115 |
| Revisão | 0:23 | 0:22 | 0:00 | 0:00 | 2 (1 Bash, 1 other) | 3 |
| Entrega | 2:18 | 2:14 | 0:04 | 0:00 | 36 (18 Bash, 4 Agent, 14 other) | 28 |
| Arquivo | 0:14 | 0:14 | 0:01 | 0:00 | 1 (1 Bash) | 2 |
| Total | 108:07 | 43:08 | 61:48 | 3:12 | 591 (250 Bash, 9 MCP, 43 Web, 30 Agent, 259 other) | 407 |

### Persona runs

| Persona run | Rounds | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |
|---|---:|---:|---:|---:|---:|---|---:|
| web-fetch, Fetch Titanic primary sources | 2 | 2:35 | 1:54 | 0:00 | 0:41 | 25 (25 Web) | 10 |
| estudio:verificador-de-fatos, Fact-check the Titanic script | 2 | 3:23 | 0:52 | 0:00 | 2:31 | 24 (2 Bash, 18 Web, 4 other) | 6 |
| estudio:roteirista-estrategista, Draft the Titanic shot list | 2 | 1:36 | 1:36 | 0:01 | 0:00 | 7 (7 Bash) | 9 |
| estudio:guardiao-da-marca, Brand review of the Plano | 2 | 0:51 | 0:51 | 0:00 | 0:00 | 6 (3 Bash, 3 other) | 5 |
| estudio:revisor-de-plataforma, Platform review of the Plano | 2 | 0:22 | 0:22 | 0:00 | 0:00 | 3 (3 Bash) | 5 |
| estudio:diretor-de-arte, Render Quadros de estilo | 1 | 2:41 | 0:51 | 1:50 | 0:00 | 11 (8 Bash, 3 other) | 10 |
| estudio:guardiao-da-marca, Brand review of the Quadros | 1 | 1:04 | 1:02 | 0:02 | 0:00 | 11 (4 Bash, 7 other) | 6 |
| estudio:revisor-de-plataforma, Platform review of the Quadros | 1 | 0:12 | 0:12 | 0:00 | 0:00 | 6 (1 Bash, 5 other) | 2 |
| general-purpose, Source free-licence archive images | 1 | 53:05 | 8:30 | 44:35 | 0:00 | 113 (97 Bash, 16 other) | 112 |
| estudio:motion-designer, Build version v01 | 12 | 17:54 | 6:56 | 10:58 | 0:00 | 45 (29 Bash, 16 other) | 42 |
| estudio:qc-tecnico, QC and Prova of v01 | 1 | 0:03 | 0:03 | 0:00 | 0:00 | 1 (1 Bash) | 1 |
| estudio:qc-tecnico, QC and Prova of v01 | 6 | 3:28 | 1:11 | 2:16 | 0:00 | 18 (5 Bash, 13 other) | 13 |
| estudio:guardiao-da-marca, Brand review of v01 | 4 | 9:49 | 8:58 | 0:51 | 0:00 | 125 (20 Bash, 105 other) | 43 |
| estudio:revisor-de-plataforma, Platform review of v01 | 3 | 2:34 | 2:08 | 0:26 | 0:00 | 61 (7 Bash, 54 other) | 17 |
| estudio:finalizador, Deliver the approved render | 1 | 0:08 | 0:08 | 0:00 | 0:00 | 2 (2 Bash) | 3 |
| estudio:social-media, Write the Texto do post | 1 | 0:08 | 0:08 | 0:00 | 0:00 | 2 (2 Bash) | 3 |
| estudio:guardiao-da-marca, Judge the three thumbnails | 1 | 0:26 | 0:26 | 0:00 | 0:00 | 8 (4 Bash, 4 other) | 5 |
| estudio:revisor-de-plataforma, Judge the Texto do post | 1 | 0:16 | 0:16 | 0:00 | 0:00 | 10 (2 Bash, 8 other) | 3 |

### Command time by kind

The time of each kind is summed over its calls, so calls that ran at the same time (in the background or in parallel personas) count in full.

| Kind of command | Calls | Time summed over calls |
|---|---:|---:|
| waiting (sleep, until) | 19 | 60:52 |
| scratch scripts of a persona (bin/*.sh) | 26 | 14:02 |
| Remotion render and still | 8 | 11:48 |
| network (curl, yt-dlp) | 20 | 9:36 |
| other commands | 112 | 6:35 |
| qc and prova | 5 | 2:16 |
| narrate | 9 | 1:38 |
| studio commands | 55 | 0:26 |
| audio mix, parts and join | 4 | 0:12 |

Process start and stop of the 14 turns, included in the walls above: 1:13

## Stand-ins and deviations

- **The recording.** No fixture ships a recording of a person. The Gravado recording is a stand-in: a public-domain official portrait (Wikimedia Commons, `NASA Administrator Bill Nelson Official Portrait (NHQ202105170001) 2.jpg`) in the top part of a 1080x1920 frame over a blurred copy of itself, drifting 40 px sideways every 12 s, with the free voice's 56 s narration of the bake-off script about the Titanic (sha256 `c0189585c2471d790b24d19d66b1403776d19fd34511453aedef7705f57bb7fe`). The face does not speak. The creator's message said the picture was intended; the Diretor still pointed out that it is a modern portrait of a recognisable person, and kept it as asked. The file stays outside the repository.
- **A discarded attempt.** The first Gravado attempt (run `t124-gravado`) used the portrait cropped to fill the frame down to the bottom edge. The Plano and the Quadros had to be redone twice for the lack of room under the face (turn 7: 14.7 min, USD 6.35 at that point) and the attempt was stopped there and kept as evidence only. The reference run uses the layout above.
- **A prepared computer.** Both runs were seeded from the shared test folder (`node scripts/test-env.mjs prepare`), so the Preparação (about 15 minutes on a new computer) is not in these numbers. Setup holds the creation of the Estúdio, the Perfil, the Remotion install, and for the Narrado Vídeo the Projeto catalogue with the offline voice's sample. The shared folder had no portable Node (it predates that step), so the harness ran `instalar.sh node` into it before the runs.
- **Front-loaded answers and a short script.** Each creator message answers the questions of its stage at once, so the journeys have fewer turns than a real one, and her reading and thinking time is not in the wall. The Narrado script is 280 words; the programme's example is ten minutes, so the narration and render phases here are the floor and the conversation share is overstated for a long script.
- **A turn cut by my own time limit.** Narrado turn 10 hit its 3600 s limit at the start of the Críticos (the archive sourcing had used 53 of those minutes); the QC técnico persona it had just started was stopped. Turn 11 resumed the session ("Pode continuar") and ran the Críticos again. Three permission denials happened in that turn, inside the sourcing persona's own scratch commands (a compound `rm -f cache/*`, a `Monitor` call); it went on with other commands and the Vídeo completed.
- **No second opinion and no Shorts.** No key was configured, so the Gemini second opinion did not run, as in every keyless run, and neither journey made Shorts.
- **The archive sourcing** ran in a `general-purpose` persona the Diretor created, as in the 2026-12-01 pilot (run `20261201-134834`).
- **The recipe drifted** in three places this journey ran into (`doctor` passes on a missing tool, the Narrado feature files expect Piper, the Gravado file says not yet driven): issue #204.

## Reproduce

```sh
.claude/skills/verify-estudio/bin/verify-estudio launch <run>
# drive the journey with `verify-estudio turn`, then:
node scripts/journey-timing.mjs .git/verify-estudio/runs/<run> --kind gravado --markdown
```

`gravado.json` and `narrado.json` next to this file are the same data as JSON (`node scripts/journey-timing.mjs <run folder> --kind <kind>`).
