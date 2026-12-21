# Spike: the plugin's hooks where the Criadora works, and real events (ticket #190 of spec #176)

Run on 2026-12-20 on the maintainer's computer, with Claude Code 2.1.353. Question: ADR 0018 stayed `proposed` until the plugin's hooks were shown to fire where the Criadora works, and until the events a persona, a question to her, a permission request and an interrupted turn produce were seen. The probe of 2026-12-14 (Claude Code 2.1.337, a headless session in WSL, one background persona) had settled four things: plugin hooks fire as `async` command hooks; a persona reports `agent_type` in its scoped form and an `agent_id`; the main thread's events carry neither; a Windows browser reaches a page served in WSL. This note checks the rest. Everything below is output of a command run in this session, never a reading of code.

## Machine

- WSL2 slice of the maintainer's computer: Ubuntu, kernel `6.18.58.1-microsoft-standard-WSL2`, an Intel i7-10700K shown as 12 logical processors (6 physical), 7.8 GB of RAM, WSL in NAT mode (`.wslconfig`: `memory=8GB`, `processors=12`). Node 22.23.3, the version the Preparação installs, taken from the shared test folder (`~/.cache/estudio/test-dados/runtime/node`).
- The same computer's Windows 11 Education `10.0.26300`: 8 cores, 16 threads, 15.9 GB. Node 24.13.1 (the host's own install, `node.exe`; the Windows runtime the Preparação installs was not used), Git for Windows at `F:\Git`.
- Model of every session: `haiku` (resolved to `claude-haiku-5-5`), to spend little of the shared usage window.

## What was run, and how

A throwaway plugin named `estudio` (so its personas report `estudio:<persona>`, as the real ones do) with two personas, `critico-de-roteiro` (reads a script and answers `aprovado` or `reprovou: sem-gancho`) and `motion-designer` (runs `sleep 25`), and a hook on every event the Painel may need: `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `SubagentStart`, `SubagentStop`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `Interrupt`. Each hook is `async`, with the two-shell command of the real `hooks.json` (`sh` first, PowerShell after `<#`), and runs `hooks/registrar-evento.mjs` with the studio's own portable Node at `${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node`; the program appends its stdin to a log. The plugin is written by `scripts/painel-sonda/plugin.mjs`, never kept as files.

`scripts/painel-sonda/gravar.mjs <scenario> --surface <surface> --out <folder>` builds a sandbox (its own `CLAUDE_CONFIG_DIR`, a folder named `Meu Estúdio`, the plugin), runs one session through `scripts/painel-sonda/host.mjs` and writes `eventos.jsonl` (what the hooks received), `fluxo.jsonl` (the session's stream), `depuracao.log` (Claude Code's debug log) and `resumo.json`. It runs under `with-claude-token`, so the token never reaches a file. Scenarios: `persona`, `running`, `foreground`, `permission`, `permission-deny`, `question`, `interrupt`, `interrupt-at-prompt`, `burst`, `ola`.

The surfaces, each run on 2026-12-20:

| Surface | Binary and how it was started | Result |
|---|---|---|
| WSL, the engine of the desktop app | `~/.claude/remote/ccd-cli/2.1.353-c6b40d24e5f2`, the binary this very session runs under, started the way the app starts it: `--output-format stream-json --verbose --input-format stream-json --permission-prompt-tool=stdio --setting-sources=user,project,local --include-partial-messages --replay-user-messages --await-initialize`, `CLAUDE_CODE_ENTRYPOINT=claude-desktop`, `CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL=true`; the host answers `can_use_tool` requests and sends `interrupt` over the control protocol of the Agent SDK, as the app does. Added: `--permission-mode=default` (the app ran `auto`), `--include-hook-events`, `--plugin-dir`, `--debug-file`, `--model haiku` | hooks fire; every scenario below |
| WSL, the CLI | `claude -p --output-format stream-json --verbose --include-hook-events` (2.1.353 on the `PATH`) | hooks fire |
| Windows, the engine of the desktop app, Git Bash on the `PATH` | `C:\Users\<user>\AppData\Roaming\Claude\claude-code\2.1.353\f5626b3f7bde\claude.exe`, the binary the app runs for a local Windows session, started from WSL through interop with the same flags as the first row; the log says `Using bash path: "F:\Git\bin\bash.exe"` | hooks fire |
| Windows, the same, no Git on the `PATH` | the same binary through a `.cmd` that sets `PATH` to `System32`, `Windows` and `WindowsPowerShell`; the log says `Git Bash not found; BashTool will be unavailable` | hooks fire (the PowerShell half of the command ran) |
| macOS | not checked: no Mac was at hand | UNVERIFIED |
| The desktop app's own window (WSL or Windows) | not driven: a hook-bearing plugin would have to be enabled in the maintainer's account or configuration, which this run did not touch | UNVERIFIED; the engine above is what the window runs |
| An interactive terminal session of the CLI | not driven; `-p` and the app's protocol were | UNVERIFIED |

A plugin loaded with `--plugin-dir` runs as `estudio@inline`; an installed copy (`estudio@studio`) has another `${CLAUDE_PLUGIN_ROOT}` and was not run here.

## Findings

### 1. Plugin hooks fire on every surface checked

On the app's engine in WSL and on the same engine on Windows, the throwaway plugin's hooks received `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `Stop`, `PermissionRequest`, `Notification`, `Interrupt` and `SessionEnd`; the CLI in WSL received the same except those its scenario did not produce. The real plugin's own hooks ran too: with the real `plugin/estudio` on the app's engine in WSL (`gravar.mjs ola --surface wsl-app --without-node --plugin <worktree>/plugin/estudio`), the init event lists `estudio:estudio`, `estudio:novo-video` and the other four commands, eighteen `estudio:*` agents, and the `hook_response` of `SessionStart:startup` printed `Estúdio setup check (nothing was installed): missing node ffmpeg ffprobe python speech-model vosk face-detector. …` with exit code 0.

### 2. Plugins load in WSL sessions of the app, from the WSL configuration only

This session is itself a WSL session of the desktop app (`--input-format stream-json … --permission-prompt-tool=stdio`, `CLAUDE_CODE_ENTRYPOINT=claude-desktop`) and lists the skills of `mattpocock-skills` and `chrome-devtools-mcp` and the tools `mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`. The configuration of the WSL home enables `chrome-devtools-mcp`, `mattpocock-skills`, `i-have-adhd` and `cc-plugin-agents-md`; the one of Windows (`C:\Users\<user>\.claude`) enables `frontend-design`, `academic-research-skills`, `caminho-da-ideia` and `mattpocock-skills`. `caminho-da-ideia` and `academic-research-skills`, enabled only on the Windows side, are not in this session's skill list. So a WSL session of the app loads the plugins enabled inside WSL and none of Windows'. The statement "the Desktop app does not load plugins in WSL sessions" (developer guide, tested 2026-11-29) is wrong as written. The failure of that day (`/estudio:estudio` unknown) was not reproduced and its cause is not known; a plugin enabled only on the Windows side is consistent with it. The account's `estudio@synced` is disabled in this session's configuration.

### 3. A persona reports its scoped name and its id, the main thread reports neither

`tests/painel-eventos/persona-in-background.jsonl` (`gravar.mjs persona --surface wsl-app`): `SubagentStart` carries `agent_id` and `agent_type: "estudio:critico-de-roteiro"`; the persona's `PreToolUse` and `PostToolUse` of `Read` and its `SubagentStop` carry both; `SessionStart`, `UserPromptSubmit`, the `Agent` call's own `PreToolUse` and `PostToolUse` and the `Stop` carry neither. In a session opened on an Estúdio, those are the Diretor's. Same on Windows (`windows-persona-in-background.jsonl`), with paths such as `C:\Users\<user>\…\roteiro.md`.

### 4. The Vídeo comes from the prompt of the call that starts the persona

`PreToolUse` of `Agent` carries `tool_input.prompt` and `tool_input.subagent_type`; `PostToolUse` of `Agent` carries `tool_response.agentId`, the same `prompt` and `status: "async_launched"`. `SubagentStart` carries no prompt. The pair ties an `agent_id` to the prompt that names `projetos/<projeto>/videos/<vídeo>/`. The persona's own tool calls carry the paths (`tool_input.file_path`). `SubagentStop` carries `last_assistant_message`, where the Crítico states its verdict (`aprovado`, `reprovou: sem-gancho`); a persona may add more text after its verdict (the Motion designer answered `terminou` and a sentence). Its `background_tasks` lists the persona itself as `running`.

### 5. A turn can end while a persona runs, and the stop event says so

`persona-still-running-at-turn-end.jsonl`: the Diretor's `Stop` at +4.0 s has `background_tasks: [{"id": …, "type": "subagent", "status": "running", "agent_type": "estudio:motion-designer"}]`; the persona's tool calls and its `SubagentStop` follow at +5.3 s to +33.5 s; the second turn the persona's end starts (`UserPromptSubmit` whose prompt is a `<task-notification>`) ends with another `Stop`.

### 6. A permission request, a question to her and an interrupted turn

All through the app's protocol, with the host answering after 9 s (to let the notification fire), at once, or never.

- **Permission request** (`permission-request-allowed.jsonl`): `PreToolUse` and `PermissionRequest` of the same tool at the same instant (+1.1 s); `Notification` with `notification_type: "permission_prompt"` and `message: "Claude needs your permission to use Bash"` 6.0 s later (+7.1 s); `PostToolUse` once she allowed (+10.2 s); `Stop`.
- **Denied** (`permission-request-denied.jsonl`): `PermissionRequest`, then no `PostToolUse`, no `PostToolUseFailure`, no `PermissionDenied`; the next event is the turn's `Stop`. Nothing marks the end of the wait but the next event of that session.
- **A question to her** (`question-to-her.jsonl`): `AskUserQuestion` is a tool; its `PreToolUse` and `PermissionRequest` carry `tool_input.questions`, the `Notification` reads `Claude needs your permission to use AskUserQuestion`, and the `PostToolUse` carries her answer in `tool_input.answers` and `tool_response.answers`. The reporter must never keep that field. In `claude -p` with no permission host the tool is not offered; with the host and `CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL=true` it is.
- **In `-p` with no host** (`gravar.mjs permission --surface wsl-cli`), where nobody can answer, `PermissionRequest` still fires and the call is denied.
- **An interrupted turn** (`interrupted-turn.jsonl`, `interrupted-at-permission-request.jsonl`): an `Interrupt` event with `source: "user"`, `reason: "stop"`, `via: "client"`, then `SessionEnd` when the host closed the session. No `Stop`, no `PostToolUse` of the tool that was running or waiting. `Interrupt` is not in the spec's list of events; the Painel needs it.

### 7. Events arrive out of order, and carry no time

No event has a timestamp. Each hook is its own process started in the background, so two hooks fired a few milliseconds apart can arrive swapped. Counting each event against the order of the stream's `hook_started` records, over the 31 recordings of this run that logged events: 6 swapped pairs in 243 events in WSL (22 recordings) and 3 in 156 on Windows (9 recordings). In WSL, five of the six are the same pair, `SubagentStart` after the `PostToolUse` of the `Agent` call, in the `persona` recordings made once the probe plugin was named `estudio`; the sixth is a `PostToolUse` before a `SubagentStart` in a `running` recording. On Windows two are `UserPromptSubmit` before `SessionStart` and one is `SubagentStart` before the `PreToolUse` of the `Agent` call. `persona-in-background.jsonl` keeps the WSL swap and `windows-persona-in-background.jsonl` the order they were fired in.

### 8. A session that closes at once cancels the hooks still running

The first persona run closed the session's input when the second turn ended: `SessionEnd` was received, the hook of the second `Stop` was not, and the stream's `hook_response` for it reads `outcome: "cancelled"`, `exit_code: 1`. In `-p`, Claude Code kills async hooks still running at teardown (documented, and seen: the last `Stop` of every `-p` run is missing). The host of the recordings now waits 2 s after the last turn, as a window that stays open does. A turn end can be lost; `SessionEnd` was never lost.

### 9. A missing Node is silent

With the studio's Node absent (`--without-node`), on the app's engine in WSL, on Windows with Git Bash and on Windows without it, the session ran to the same end (`iniciado`, `feito`), every hook response was `outcome: "success"`, `exit_code: 0`, empty output (11 of 11 on each surface), `stderr` was empty and no event was logged. The real plugin's `SessionStart` and `Stop` hooks, run the same way on the app's engine in WSL, answered `success`/0 (the first with its one line of text, the second empty). Unrelated to hooks: the plugin's `services` MCP server reports `status: "failed"` in the init event with no Node, as it does today.

### 10. The cost of one reporter call

`node scripts/painel-sonda/custo.mjs micro --node ~/.cache/estudio/test-dados/runtime/node --runs 30`, the hook's command run through `sh -c` with a `PostToolUse` event on stdin, on the WSL2 slice above (output kept as [custo.json](custo.json)):

| What runs | Wall, median (min to max) | CPU per call |
|---|---|---|
| a shell that exits at once | 1.0 ms (0.9 to 4.7) | 0.3 ms |
| the hook's command with the studio's Node missing | 0.9 ms (0.9 to 1.3) | 0.7 ms |
| the studio's Node on an empty script | 20.8 ms (17.1 to 89.1) | 21.7 ms |
| the hook's command, Node present, event of 1 KB | 26.6 ms (24.8 to 33.5) | 27.0 ms |
| the same, 100 KB | 28.8 ms (26.3 to 31.3) | 28.7 ms |
| the same, 2 MB | 45.6 ms (41.4 to 54.8) | 45.0 ms |

So leaving at once from Node costs about 22 ms of CPU a call, and from the shell 0.9 ms: "outside an Estúdio or with no Painel open" is best decided in the shell, before `exec`. One tool call is two hook calls (`PreToolUse` and `PostToolUse`), about 54 ms of CPU in the background.

Inside a session, `node scripts/painel-sonda/custo.mjs sessao <depuracao.log>…` (output kept as [custo-sessao.jsonl](custo-sessao.jsonl)) reads Claude Code's own `moved to the background (N ms)` (what the call waits for) and the time from registering a hook to its end. `burst`: 20 `Read` calls one after the other, 43 hook runs:

| Surface | Wait per hook run, median (max) | Total wait | A hook run lives, median (max) | Session with hooks / without |
|---|---|---|---|---|
| WSL, app's engine | 1 ms (13) | 69 ms | 30 ms (85) | 23.2 s / 21.8 s |
| Windows, Git Bash | 25 ms (46) | 1,095 ms | 433 ms (1,146) | 24.5 s / 22.9 s |
| Windows, PowerShell | 22 ms (55) | 968 ms | 592 ms (1,812) | 25.4 s / 22.6 s |

A tool call waits about 2 ms in WSL and about 50 ms on Windows for its two hooks, and starts two processes that live 0.03 s in WSL and about 0.4 to 0.6 s on Windows. The sessions' wall times are one run each, with the model's own variation (about ±2 s); they agree with the table but do not prove it. Not measured: a Vídeo of several hours; the Mac; the PowerShell half on a machine whose PowerShell starts slower than this one's.

### 11. A Windows browser reaches a page served in WSL

`node scripts/painel-sonda/loopback.mjs` (a server bound to `127.0.0.1` on a port picked free, fetched from `powershell.exe`): `http://127.0.0.1:<port>/token-123` and `http://localhost:<port>/token-123` both answered `painel /token-123`, with WSL in NAT mode and no `.wslconfig` change.

## Not checked, and why

The Mac, the app's window and a terminal session are issue #265.

- **macOS**: no Mac. The command's `sh` half is the POSIX one that runs on Linux here; whether a Mac session behaves as these two do is the first thing the Painel's first Mac user shows. The project's wide Mac gap (the end-to-end run of ticket #19) is the same one.
- **The desktop app's window** on WSL and on Windows, and a terminal session of the CLI: not driven.
- **Several sessions side by side on one Painel**: every event carries `session_id`, and no two recordings ran at once.
- **`StopFailure`, `PermissionDenied`, `PostToolUseFailure`, `Elicitation`**: no scenario produced them.
- **`SubagentStop` of Claude Code's own helpers** (prompt suggestions, `/btw`): documented to fire with an empty or the session's `agent_type`; none seen in a headless run.
- **An installed copy of the plugin** (`estudio@studio`), the account's synced `estudio@synced`, and Windows' own runtime Node 22: not used.

## What this changes in ADR 0018

ADR 0018 moves to `accepted`: the hooks fire where they were checked, a persona has a character, the Diretor is the main thread, the Vídeo is found, and the loopback page is reachable. It records four revisions of the design and two limits; see the ADR.

## Record the events again

[tests/painel-eventos/](../../../tests/painel-eventos/) holds the nine recordings, with [a short note on recording them again](../../../tests/painel-eventos/README.md).
