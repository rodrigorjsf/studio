# Estúdio verification map

This directory is the maintained source for verifying what a creator can do with the `estudio` plugin. The creator touches the plugin only through a Claude Code session: slash commands and the Diretor's conversation. Read this index before a drive, then use the matching feature file as the recipe.

## Baseline preconditions

- `verify-estudio launch` created a fresh run: a throwaway `CLAUDE_CONFIG_DIR` with the `studio` marketplace added from this repo and `estudio@studio` installed, plus an empty Estúdio folder `Meu Estúdio` outside any git repo. Its plugin data folder is seeded from the prepared test folder (`node scripts/test-env.mjs prepare`) unless the feature needs `launch --fresh` (the first session does).
- `verify-estudio doctor <run>` ends `doctor: OK`: the sandbox marker matches, the plugin is enabled, every `userConfig` key of the plugin is unset, no provider key is exported, no turn of the run is still alive, and the computer check lists nothing in `missing` when the run was seeded from the prepared test folder (a missing tool there makes the doctor end `doctor: NOT OK`; a `--fresh` run may list them, because its first session's Preparação fills them).
- The repo's `plugin/estudio/` is the code under test. A directory marketplace makes the session's `${CLAUDE_PLUGIN_ROOT}` point at the working tree, so commit or stash unrelated edits first and record `git rev-parse HEAD` (launch writes `repo-head.txt`).
- `with-claude-token` is on `PATH`. No other credential is read, copied or printed.
- The run is keyless: the voice is Kokoro `pm_alex` (`provider: "kokoro"`, the free voice since ADR 0013), the second opinion falls back to a Claude Crítico, pictures come from free-licence archives and text cards. No paid provider is called; a step that would call one is stopped and reported.

## Driving conventions

- Start each feature from the state its preconditions name; features build on each other in this order: [first session](./estudio-preparacao-perfil.md), [Narrado Projeto](./projeto-narrado.md), [Narrado script and Narração](./narrado-roteiro-narracao.md), [Narrado Plano to Entrega](./narrado-plano-render-entrega.md). [Gravado Vídeo](./video-gravado.md) is an independent branch after the first session, and [the Painel](./painel.md) comes after the Narrado script, whose Críticos it shows at work.
- Every creator action is one `verify-estudio turn <run> -- "<pt-BR message>"`. The first turn of a run passes `--new`; every later turn resumes the run's session.
- Play the creator: answer in pt-BR, front-load every answer a stage will ask for in one paragraph, and give explicit Gate answers (`aprovar`, a topic name). Never type a key, never answer for the Diretor, never run `estudio.mjs` to do a step the Diretor should do.
- `verify-estudio estado <run> <label>` is the only direct CLI use: a read-only second view after a turn.
- Turns that install, research, narrate, build or render take 10 to 60 minutes: run them in the background with `--timeout 3600` and wait for the completion notice. One render at a time.
- Budget: count every `claude -p` turn and its `total_cost_usd` (in `turns/NN.json`).

## Proof and skip reporting

- Proof of a step is the transcript line where the Diretor did it: `command-name>/estudio:<skill>`, a `Skill` call, a `Task`/`Agent` call naming a persona, or its own `Bash` call to `estudio.mjs <command>` with the JSON answer.
- Pair each action with a side effect from a second view: `estado`, a file in the Estúdio, ffprobe of a render, the `pacote.json` of a Pacote de provas.
- A turn with `permission_denials` fails the drive: the Diretor silently does something else when a tool is denied.
- A stage that stalls is reported with the turn number, the Diretor's last message and the command output that stopped it. Stop the journey there; do not replace the Diretor's step with a direct command.
- Report each feature as `verified` (driven this run), `stalled at <step>`, `unreachable: <prerequisite>` (keys, paid accounts, a recording) or `not yet driven`.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior, then exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-estudio` (starting with `Preconditions:`), and `Gotchas`. Keep implementation detail out unless it is a stable handle (a command name, a file the creator sees, a JSON field of `estado`).

## Features

Status after run `20261201-134834` and run `t124-gravado-b`: first session, Narrado Projeto (keyless path), Narrado script and Narração, and Narrado Plano to Entrega verified end to end for one long pilot Vídeo (no Shorts); Gravado Vídeo verified from `/estudio:estudio` to Arquivado by run `t124-gravado-b` (2026-12-15, nine turns, with a stand-in recording). Not proven: the archive search of the Pesquisador de arquivo (spec #113 came after the Narrado run), the template step, keyed voices and `test_key` `works`, Azure F0 steering, the Google AI Pro amounts (product bug), Shorts, Gemini second opinion and generated thumbnails, Autonomia `alta`, Nível 2 cost Gate.

- [First session](./estudio-preparacao-perfil.md) covers the computer check, the Preparação, creating the Estúdio and the Perfil Grilling.
- [Narrado Projeto](./projeto-narrado.md) covers the channel catalogue, the template step, the keys step, the offline voice audition and the Kit Gate.
- [Narrado script and Narração](./narrado-roteiro-narracao.md) covers Ideia (outliers, brainstorm with niche class and Validação do tema, topic Gate), Pesquisa (Dossiê), Roteiro with the Verificador de fatos and the Crítico de roteiro, and the Narração with its lock.
- [Narrado Plano to Entrega](./narrado-plano-render-entrega.md) covers the shot list and its Críticos, sourcing free-licence assets, the render, the Pacote de provas, her review, the Entrega requirements, and after publishing the reminder to paste a Vídeo's numbers, the comparison with the channel's mediana, the Hipótese de desempenho and the next brainstorm reading it.
- [Gravado Vídeo](./video-gravado.md) covers a recorded Vídeo from the Original to the delivered vertical MP4.
- [The Painel](./painel.md) covers the offer and her answer, the opening by the Diretor, the reporter of the hooks, and the proof that the page shows each persona of a journey on its Vídeo and ends it as it ended, with no change in the results or the token use beyond the run-to-run noise.

## Not in the map

Personas, skills and `services` tools of the plugin that no feature file drives yet. `tests/verify-estudio-recipe.test.mjs` fails when a persona, skill or tool is neither named in a feature file nor listed here, so a new one is either mapped or listed with the reason.

- `artista-generativo`: draws the `ia` shots, which need a Gemini key and a cost Gate; every run is keyless.
- `editor-de-pre-corte`: the Pré-corte of `gravado-precorte`, which the creator refused in run `t124-gravado-b`.
- `montador-higgsedit`: the Higgsfield edit, which needs a paid account.
- `critico-do-espectador`: the Crítico do espectador of spec #225 (Plano, preview, render, Short); the map predates it, and run `t247-a` drove it live.
- `estrategista-de-embalagem`: the Aposta and the packaging of spec #225; the map predates them, and mapping them is issue #253.
- `judge_as_viewer`: the Crítico do espectador's judging tool of spec #225; the map predates it, and run `t247-a` drove it live.
- `analista-do-canal`: the calibration of spec #225, which reads her published Vídeos from YouTube; every run holds no Google authorization, and mapping it is issue #253.
- `youtube_status`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_connect_start`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_connect_wait`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_read_numbers`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_read_retention`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_reach_switch_on`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_read_reach`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `youtube_disconnect`: the YouTube reading of spec #225, which needs her Google authorization; every run holds none, and mapping it is issue #253.
- `generate_image`: the `ia` shots, keyed.
- `review_video`: the Gemini second opinion, keyed; keyless runs get the Claude Crítico.
