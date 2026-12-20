---
status: accepted
---

# The Painel is a local page fed by the plugin's hooks, with art copied from pixel-agents

The owner of an Estúdio wants to see which persona is working, and on what, while it happens. [pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) shows Claude Code agents as pixel-art characters, but it is a whole workspace: it launches agents, opens terminals, edits its office and installs hooks in `~/.claude`.

We decided:

- **A local page served by the plugin,** live, one per Estúdio. The plugin's own hooks report each persona's start, end and tool calls in the background. No model is asked to report, so watching spends no tokens.
- **The plugin's own small panel, with pixel-agents' art copied and credited** in `THIRD_PARTY.md` (code MIT; its characters are based on JIK-A-4's MetroCity pack, CC0). No dependency on its server or package.
- **It shows work, not mechanics:** a video studio with an area per stage, each persona's state, Vídeo, time and one plain pt-BR sentence, then its result. No file names or commands.
- **It only watches.** A failing or closed Painel never stops or delays the Esteira.

Considered and rejected:

- **A published artifact.** Its page cannot reach her computer, so the Diretor would have to send each change: tokens, and milestones instead of real time. It would open on a phone, which the local page does not.
- **Installing pixel-agents beside the plugin.** Generic characters, and it writes to her `~/.claude`.
- **Vendoring all of it.** Far more code than a panel that only watches needs.

Accepted on 2026-12-20, after the spike of ticket #190 of spec #176 ([note](../../raw/research/painel-hooks/notes.md); [recorded events](../../tests/painel-eventos/README.md)). It ran with Claude Code 2.1.353 on the engine the desktop app runs in WSL, on the engine it runs on Windows (with Git Bash and without it), and on the CLI in WSL:

- **The plugin's hooks fire** on those surfaces, as `async` command hooks, with the studio's own Node. A plugin persona reports `estudio:<persona>` and an `agent_id` on its start, its tool calls and its stop; the main thread, which is the Diretor in a session opened on an Estúdio, reports neither. The call that starts a persona carries its prompt and its `agentId`, and the prompt names the Vídeo. A turn can end with a persona running, and the stop event lists it. A permission request, a question to her (`AskUserQuestion` is a permission request of that tool) and an interrupted turn each leave events; a Windows browser reaches a page served in WSL.
- **A missing Node is silent**: no error, no event, the session unchanged.
- **Plugins load in WSL sessions of the app**, from the WSL configuration only, so the developer guide's "the app does not load plugins in WSL sessions" was wrong.

What the spike changed in the design:

- **`Interrupt` joins the reporter's events.** An interrupted turn sends no `Stop`; only `Interrupt` ends it.
- **Waiting for her** starts at `PermissionRequest` (also for a question) and ends at the next event of that session, because a denied request sends no tool result. The `Notification` that follows after about six seconds is not needed to show it.
- **Arrival order is not firing order, and events carry no time.** The reporter stamps its own clock on each event, and the state tolerates a `SubagentStart` that arrives after the `PostToolUse` of its `Agent` call. A turn's last `Stop` can be lost when the session closes at once; `SessionEnd` ends a session.
- **"Leaves at once" is decided in the shell, before `exec`**: Node itself costs about 22 ms of CPU a call, the shell test 1 ms, and a tool call is two hook calls. On Windows each hook run makes the call wait about 25 ms.
- **Her words never reach a log.** The `PostToolUse` of `AskUserQuestion` carries her answer in `tool_input` and `tool_response`, and every `prompt`, `last_assistant_message` and `tool_input` can carry what she or the Diretor wrote; the reporter keeps the persona, the kind of work, the Vídeo's name, the time and a result's code, as decided.

Not seen: a Mac, the desktop app's own window (issue #265), several sessions side by side on one Painel. If a hook turns out not to fire on a surface, the fallback there stays reading the session's transcripts, which needs a decision of its own before it is built.

Decided in the [2026-12-14 grilling](../../raw/grilling/2026-12-14-channel-strategy-and-painel.md). Built in tickets of spec #176; the first, #191, is the reporter, the server and a plain text page (see the [developer guide](../developer-guide.md#the-painel)).
