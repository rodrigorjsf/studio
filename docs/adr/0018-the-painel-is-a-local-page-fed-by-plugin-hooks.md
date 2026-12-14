---
status: proposed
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

Stays `proposed` until a spike proves: the plugin's hooks fire in a WSL session of the app; which `agent_type` a plugin persona reports; how the Diretor, who is the main thread, gets a character; how an event names its Vídeo; several sessions on one Painel; and a Windows browser reaching the page in WSL. If the hooks fail, the fallback is reading the session transcripts.

Decided in the [2026-12-14 grilling](../../raw/grilling/2026-12-14-channel-strategy-and-painel.md); not built yet.
