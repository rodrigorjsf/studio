---
name: verify-estudio
description: "Drive the estudio Claude Code plugin the way a creator does — slash commands and Diretor conversation in a real headless Claude Code session with the plugin installed in a throwaway config — and capture proof (transcripts, estado second views, renders, Pacote de provas). Use to prove a plugin change end to end through the user's path, to run a creator journey (first session, Narrado Projeto, Narrado Vídeo to render, Gravado Vídeo), or when /maintain-verification-skill audits this map. Also use before calling done, opening a PR or merging when an edit to a persona, agent or skill file under plugin/estudio/ changed a command the Diretor runs: render flags, an estudio.mjs, ffmpeg or Remotion invocation, a hardware fallback such as the NVENC/x264 aceleracao probe. Green tests do not show the Diretor still runs it; only a live session does. Not for wording-only edits, docs, or script code that node scripts/check.mjs covers: a journey costs hours of the shared usage window."
---

# Verify the Estúdio plugin through a live session

The creator never runs `estudio.mjs`. She types `/estudio:estudio`, `/estudio:novo-projeto`, `/estudio:novo-video`, `/estudio:perfil`, `/estudio:projetos` or `/estudio:editar-projeto` in a Claude Code session, and the Diretor (the plugin's skills on Opus) runs the CLI, the `services` MCP server and the personas for her. A proof that calls `estudio.mjs` directly skips the part most likely to break: the Diretor following its skill. This skill drives that real path headless, one `claude -p` turn per creator message, and keeps the evidence.

Everything goes through one helper, `.claude/skills/verify-estudio/bin/verify-estudio` (executable; run it by path from the repo root). The feature map is [features/README.md](features/README.md): read it, then the feature file for the journey.

## Launch

```sh
.claude/skills/verify-estudio/bin/verify-estudio launch            # prints run id, evidence dir, sandbox dir
.claude/skills/verify-estudio/bin/verify-estudio launch --fresh    # the same, with an empty plugin data folder
.claude/skills/verify-estudio/bin/verify-estudio launch --without-node    # fresh too, on a computer with no Node of its own
```

It creates, per run:

- `$SANDBOX` = `<root>/verify-estudio-<run>.XXXX`, where `<root>` is `VERIFY_ESTUDIO_SANDBOX_ROOT`, else `${TMPDIR:-/tmp}`. When that root lies inside a git repository or under a `.git` folder, launch prints one line and uses `/tmp` instead: Claude Code treats such a folder as sensitive and refuses the Diretor's writes there (run `verify-final-5` lost the Kit Gate that way). The sandbox holds `config/` (a fresh `CLAUDE_CONFIG_DIR` with a marker file `.verify-estudio-sandbox`) and `Meu Estúdio/` (the creator's empty folder, outside any git repo, with a space and an accent in its name on purpose).
- `$EVIDENCE` = `<git common dir>/verify-estudio/runs/<run>/`, the main checkout's `.git` even when launched from a worktree (inside `.git`, so never tracked, and outside the sandbox, so cleanup cannot reach it).
- In the sandbox config, `claude plugin marketplace add <repo>` and `claude plugin install estudio@studio`, both under `with-claude-token env CLAUDE_CONFIG_DIR=$CONFIG`.
- `$SANDBOX/bin/` with stand-ins for `explorer.exe`, `wslview` and `xdg-open`, first on every turn's `PATH`: each logs its arguments to `$EVIDENCE/opened.log` and exits 0, so a Diretor that opens a folder or a file never opens a window on the host (a keyed run once opened `explorer.exe` on the maintainer's Windows desktop). Launch lists them in `stand-ins.md`.
- The plugin data folder `$CONFIG/plugins/data/estudio-studio`, seeded from the shared test folder that `node scripts/test-env.mjs prepare` prepared (see the developer guide's Test environment), so the drive starts on a prepared computer and no turn spends an hour downloading the speech libraries. Launch copies it, re-points the absolute paths of its Python runtime at the copy, and records the seeding in `stand-ins.md`. `launch --fresh` skips the seeding for the first-session feature, which drives the Preparação itself; with no prepared folder, launch is fresh too. `plugin-data.txt` in the evidence says which path the run took.
- With `launch --without-node`, a fresh run in which no command of the Diretor finds the `node`, `npm` or `npx` of the maintainer's computer, as on a creator's machine before the Preparação. The sessions start on a `PATH` whose folders with a Node give way to folders of links to everything else in them (`$SANDBOX/without-node/`), and `CLAUDE_ENV_FILE` takes Node off again before each Bash command, because the shell profile that Claude Code reads puts it back. `claude` is a program of its own and goes on working. `run.env` keeps the choice, so every `turn`, `stream` and `doctor` of the run follows it. The portable Node the Preparação installs is found by its own path, as on her machine.

There is no server to keep alive: each turn is a short-lived `claude -p` process that resumes the run's session. Ready means: doctor OK. `$CONFIG/plugins/data/estudio-studio` is the session's `${CLAUDE_PLUGIN_DATA}`; in a fresh run the first turn creates it and the Diretor's Preparação fills it.

Always launch a fresh run per journey: a sandbox carries the Estúdio, plugin data and session of earlier drives, and its install records an old commit (`gitCommitSha` in `installed_plugins.json`) even though the session runs the working tree.

## Doctor

```sh
.claude/skills/verify-estudio/bin/verify-estudio doctor <run>
```

Read-only. It refuses unless `CONFIG` is not `~/.claude` and holds this run's marker; then checks: plugin installed and enabled in the sandbox, the installed copy matches `plugin/estudio/`, every `userConfig` option of the plugin unset (keyless run), no provider key variable exported in the harness, the opener stand-ins, which plugin data path the run took, the Estúdio folder outside any git repo, the plugin data folder, the computer check (`verificar.sh --json`: on a run seeded from the prepared test folder a non-empty `missing` is a `BAD` line and ends `doctor: NOT OK` with a non-zero exit; on a run launched with `--fresh` or `--without-node` it is an informational line, because the first session's Preparação fills it), on a `--without-node` run that the sessions find no Node, and that no turn of the run is still alive. Run it before the first turn, after any failed or timed-out turn, and before cleanup.

Never run a bare `claude plugin …` or `claude` without `CLAUDE_CONFIG_DIR=$CONFIG`: it edits the maintainer's real `~/.claude`.

## Drive

One creator message = one turn:

```sh
.claude/skills/verify-estudio/bin/verify-estudio turn <run> --new --timeout 900 -- "/estudio:estudio"
.claude/skills/verify-estudio/bin/verify-estudio turn <run> --timeout 3600 -- "sim"
.claude/skills/verify-estudio/bin/verify-estudio turn <run> --prompt-file <file with a long pt-BR answer>
```

What a turn runs (also written verbatim to `turns/NN.cmd`):

```sh
cd "$WORK" && setsid with-claude-token env CLAUDE_CONFIG_DIR="$CONFIG" PATH="$SANDBOX/bin:$PATH" timeout <s> \
  claude -p --model claude-opus-5-5 [--resume <session>] --permission-mode acceptEdits \
  --allowedTools "Bash Read Write Edit Glob Grep WebSearch WebFetch Agent Task Skill TodoWrite mcp__plugin_estudio_services__<every tool of plugin/estudio/mcp/tools.mjs>" \
  --output-format stream-json --verbose -- "<prompt>"
```

- In a run launched with `--without-node` the `env` also sets `CLAUDE_ENV_FILE` and `CLAUDE_CODE_SHELL`, and `PATH` is written out in full in `turns/NN.cmd`.
- `--new` starts a session; every other turn resumes the session id saved in `$EVIDENCE/session` (from the turn's `result` event). Resuming works from the same cwd; the cwd is always `$WORK`.
- A slash command as the prompt is expanded like a typed one: the transcript holds `command-name>/estudio:estudio` and the skill body. That is the proof the skill, not a paraphrase, ran.
- The turn fails (exit 3) when the result has `permission_denials`; a denied tool silently changes what the Diretor does. Exit 124 is a timeout. Either way: doctor, then decide.
- Long turns (Preparação, research, Narração, build, render) take 10 to 60 minutes. Start them with your shell tool's background mode and wait for the completion notice; never run two turns of a run at once.
- `--model claude-opus-5-5` is the model every plugin skill pins. `VERIFY_ESTUDIO_MODEL`, `VERIFY_ESTUDIO_TOOLS` and `VERIFY_ESTUDIO_DISALLOWED` override the defaults; record any override in the report. The default `--allowedTools` reads the services tools from `plugin/estudio/mcp/tools.mjs` at each turn, so a tool the plugin adds is never denied.

Play the creator, in pt-BR. Front-load: one paragraph answering everything a stage will ask (the skills harvest a paragraph and skip settled questions). Give Gates explicit answers (`aprovar`, a topic by name). Never type or paste a key. Never run an `estudio.mjs` command that does the Diretor's work; if the Diretor stalls, record where and stop.

### Messages while a background command runs

One `turn` is one `claude -p` process, and a print process does not exit while a background command runs (the first session's installer, a persona started in the background), so the creator's next message can only follow its end. To send a message while one runs, use one long session:

```sh
.claude/skills/verify-estudio/bin/verify-estudio stream <run> <inbox> --new --timeout 7200
```

Start it in your shell tool's background mode. It starts `claude -p --input-format stream-json` once and sends the files of `<inbox>` in name order (`01.txt`, `02.txt`), each when the Diretor ended the turn before it, as an interactive session does. Drop the next file when `turns.log` says the turn ended, or earlier: it waits in the inbox. A file named `END.txt` closes stdin, and `claude -p` then ends only when the Diretor's own work and every persona it started ended, so the file does not stop the journey at the step where it was dropped. A journey that wants to stop early (at the ingest, for example) runs `verify-estudio evidence <run>` and then `verify-estudio cleanup <run>` itself. It writes the same `turns/NN.prompt`, `NN.cmd`, `NN.jsonl`, `NN.json` and `turns.log` lines as `turn`, numbered on from the run's last turn, fails with the same exit codes (124 timeout, 3 permission denials), and keeps the session id for later `turn` calls. A Diretor that answers twice in one turn (a persona in the background) ends the turn at its first answer: the second answer lands in the next turn's files when that message is already sent.

Second view after a turn (read-only):

```sh
.claude/skills/verify-estudio/bin/verify-estudio estado <run> <label>    # saves estado/<label>.json, prints a summary
```

## Evidence

```sh
.claude/skills/verify-estudio/bin/verify-estudio evidence <run>
```

Everything lands in `<git common dir>/verify-estudio/runs/<run>/`: the main checkout's `.git`, from a worktree too (`verify-estudio paths <run>` prints it as `EVIDENCE`):

| Path | What |
|---|---|
| `turns/NN.prompt`, `NN.cmd` | the creator's message and the exact command |
| `turns/NN.jsonl` | the stream: init event (tools, slash commands, MCP servers), every tool call and result |
| `turns/NN.json` | the result event: `session_id`, `result` (the Diretor's reply), `permission_denials`, `total_cost_usd`, `num_turns` |
| `transcripts/<slug>/<session>.jsonl` | a copy of `$CONFIG/projects/` after every turn: the session transcript (never `.credentials.json`) |
| `transcripts/<slug>/<session>/subagents/agent-*.jsonl` | each persona's own transcript, with `agent-*.meta.json` naming it (`agentType`) |
| `estado/<label>.json` | second views |
| `estudio/tree/`, `estudio/files.txt` | the Estúdio folder without `node_modules`: Kit, Dossiê, script, Narração, Plano, renders, Pacotes de provas |
| `ffprobe.txt`, `pacotes.txt` | each MP4's duration and streams; each `pacote.json` |
| `stand-ins.md` | every setup step this run did that a creator's machine does differently (the opener stand-ins, a seeded plugin data folder, a hidden Node) |
| `plugin-data.txt` | `seeded: from <folder>` or `fresh: <why>` |
| `opened.log` | every `explorer.exe`, `wslview` or `xdg-open` call of the run, with its arguments |
| `secret-scan.txt` | how many evidence files contain `sk-ant-` (must be 0) |

Read it with the helper before reaching for `jq`:

```sh
.claude/skills/verify-estudio/bin/verify-estudio runs                       # the latest runs, newest first
.claude/skills/verify-estudio/bin/verify-estudio calls <run> --grep conferir # the Diretor's calls, one per line, by turn
.claude/skills/verify-estudio/bin/verify-estudio calls <run> --subagents     # each persona's own calls
```

Timing and step analyses of a run's evidence folder are scripts of the repo: `node scripts/journey-timing.mjs <evidence> --kind <kind> [--markdown]` (the time per phase of a journey), `node scripts/journey-face-step.mjs <evidence>` (the face step of a Gravado ingest) and `node scripts/journey-installer-overlap.mjs <evidence>` (what ran beside the first session's installer).

Proof standards:

- The real user path: a slash command or a creator message, then the Diretor's own tool calls. Cite the transcript line (`turns/NN.jsonl`: the `tool_use` with `estudio.mjs <command>` and its `tool_result`), not your own commands.
- Action and resulting state: pair each step with a second view (`estado`, a file in `estudio/tree`, ffprobe, `pacote.json`).
- Side effects too: files the Diretor wrote, the MCP `narrate` result's `path`, the Registro de licenças entries.
- No mocks. The keyless path (Kokoro `pm_alex` voice, Claude Crítico second opinion, archive pictures) is a real production path, not a stand-in; a stand-in is only a setup shortcut, and goes in `stand-ins.md`.

## Cleanup

```sh
.claude/skills/verify-estudio/bin/verify-estudio cleanup <run>
```

It stops only the process groups the run's turns started (their PIDs are in `$EVIDENCE/pids`; each turn runs under `setsid`, so its MCP server and renders share the group), deletes `$SANDBOX` (config, plugin data, Estúdio) after checking the path matches the run, and lists the evidence to prove it survived. Never kill by process name (`pkill`/`killall` killed the orchestrating shell once). Run `evidence` before `cleanup`: the Estúdio is gone afterwards, and the session can then be resumed only through `verify-estudio restore <run> --prepare <modelos dir>`, which rebuilds the sandbox at the same paths from the evidence copy and reruns the Preparação as a harness step (a stand-in it records). Run cleanup after every failed attempt too, but not while a stalled journey may still be resumed.

## Proof record

Run `20261201-134834` (2026-12-01, HEAD `0e065bc`, 19 `claude -p` invocations, 18 with model work, about $27 of reported session cost) drove one keyless Narrado pilot from `/estudio:estudio` in an empty folder to an archived Vídeo: Preparação, Perfil, Narrado Projeto with the offline voice, Ideia, Dossiê, script with the Verificador, Narração locked, Plano with its Críticos and Quadros, archive sourcing, render, three internal review turns with the Prova and a Claude Crítico second opinion, escalation, her review, Entrega (folha, three archive thumbnails, Texto do post) and `arquivar`. It stalled once on the account's usage window after the first render; `restore` rebuilt the cleaned sandbox and a new session resumed from `estado`. The delivered `entrega/Piloto 16x9.mp4` is 46.94 s, h264 1920x1080 30 fps plus AAC stereo; its Pacote de provas reads `inconclusivo` (sync). `journey.md` and `stand-ins.md` in the run's evidence hold the details. The feature map says what is still not driven.

## Helpers

| Command | Does |
|---|---|
| `verify-estudio launch [--fresh \| --without-node] [<run>]` | sandbox + plugin install + opener stand-ins; seeds the plugin data folder unless `--fresh` or `--without-node`, which also hides this computer's Node from the sessions; prints run id |
| `verify-estudio doctor <run>` | read-only health and safety check |
| `verify-estudio turn <run> [--new] [--timeout s] [--prompt-file f \| -- "<msg>"]` | one creator message |
| `verify-estudio stream <run> <inbox> [--new] [--timeout s]` | one long session that sends each message file of `<inbox>` when the Diretor ends its turn, so a message can reach her while a background command runs |
| `verify-estudio estado <run> [<label>]` | read-only `estudio.mjs estado` second view |
| `verify-estudio evidence <run>` | copy the Estúdio, ffprobe the MP4s, list Pacotes, secret scan |
| `verify-estudio cleanup <run>` | kill the run's groups, delete the sandbox, verify evidence |
| `verify-estudio restore <run> [--prepare <modelos dir>]` | rebuild a cleaned-up run's sandbox from its evidence to resume its session |
| `verify-estudio paths <run>` | print `RUN EVIDENCE SANDBOX CONFIG WORK PLUGIN_ROOT PLUGIN_DATA` |
| `verify-estudio runs [<how many>]` | the latest runs, newest first: head, turns, last exit, plugin data, sandbox present or gone |
| `verify-estudio calls <run> [--turn N] [--subagents] [--grep re]` | the Diretor's tool calls one per line, by turn, or the personas' own calls; failed calls end in `-> error` |

## Gotchas

- `${CLAUDE_PLUGIN_ROOT}` in the session is the repo's `plugin/estudio` working tree, not `$CONFIG/plugins/cache/studio/estudio/<version>`: a directory marketplace runs the plugin in place. What is uncommitted there is what you verify. Never let a turn's work edit it; `git status --porcelain plugin/estudio` must stay empty.
- Headless sessions have no `AskUserQuestion` tool (the init event's `tools` list lacks it), so every skill falls back to plain-text questions. The question UI (options, multi-select) is not exercised; the Perfil asks one question per turn unless the creator front-loads answers.
- The repo's skill files are CRLF in the working tree (`core.autocrlf=true`); the session loads them as they are.
- `with-claude-token` is required for every `claude` call; the token never goes into a file. It is a helper of the maintainer's machine, assumed on `PATH`, not part of Claude Code. `secret-scan.txt` must read 0.
- On a slow link the Preparação's speech model (1.6 GB) and the NVIDIA speech libraries need several 10-minute installer runs, past a turn's timeout (run `verify-final-5` timed out at 3600 s on them). Launch without `--fresh` after `node scripts/test-env.mjs prepare` for every feature but the first session.
- Moderate load: one turn and one render at a time. This is an assumption about the machine the map was written on (WSL2 with about 7 GB of RAM), not about every machine; measure before raising it.
- A turn can emit several `result` events: when the Diretor starts a persona in the background, the print session answers, waits for the persona, and answers again. The helper keeps the last as `turns/NN.json` and prints all of them; the session id comes only from a turn that exited 0 (a refused `--resume` returns a fresh, empty session id).
- A print session ends when the Diretor ends its turn, and it stops any persona still running in the background (`task_notification` with `status: "stopped"`). When a turn ends with "estou corrigindo… aviso você", the work did not finish: the next creator turn must ask it to go on ("pode continuar, eu espero aqui").
- The sandboxed session has its own scratchpad at `/tmp/claude-<uid>/-tmp-verify-estudio-<run>-…/`; the Diretor writes helper files there. `cleanup` removes it.
- When the Diretor hits a defect it may read the plugin's own scripts under the repo and save a Rascunho de issue (`estudio.mjs rascunho-issue`). Those drafts are findings: quote them in the report.
- Text after a slash command, or the `args` the Diretor passes when it loads a skill with `Skill`, makes Claude Code substitute `$1`…`$N` in the skill body with words of that text. The plugin writes amounts as "USD N" and `check-plugin` rejects `$N` in a SKILL.md; a garbled amount in a run is a product bug.
- The account's five-hour usage window is shared with the maintainer's own sessions. Each turn's stream carries `rate_limit_event` lines (`unifiedWindows.five_hour.utilization`); check the last one before a long turn, and stop the journey (recorded as stalled) rather than drain the window. Run `20261201-134834` reached 0.99 of the window at the first render; Claude Code then injected a user line "[Usage limit reached; a short grace allowance remains, then this turn is cut off without warning…]" and the Diretor wrapped up mid-stage. Find that line in the session transcript to tell a limit stop from a product stall.
- A persona the Diretor starts as a subagent (the Pesquisador de arquivo on the `claude` path of the archive search, the Motion designer, the Críticos) makes its tool calls in `transcripts/<slug>/<session>/subagents/agent-*.jsonl`, not in `turns/NN.jsonl`; `verify-estudio calls <run> --subagents` lists them by persona.
- Wait for a background turn with a foreground `until grep -q 'turn NN.*exit' "$EVIDENCE/turns.log"; do sleep 5; done` loop under `timeout 170` (a foreground command is moved to the background after 180 s), repeated, not with ad-hoc polling.
