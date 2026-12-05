---
status: accepted
---

# API keys enter through the plugin's configuration and are used only by a local MCP server

ADR 0002 rejected API-key services for v1 for two reasons: the Criadora was assumed unable to set an environment variable, and plugin sensitive config did not reach Bash-run scripts. The first reason no longer holds: the plugin serves a Criadora of any technical level, and the faceless-channel mode needs keyed services (Gemini TTS and images, Google Cloud Text-to-Speech, Azure Speech, ElevenLabs) for its free, moderate and premium narration options. The second still holds (Claude Code docs, 2026-11-30): `userConfig` values marked `sensitive` are kept in the system credential store and substituted into MCP server `env` and hooks, but never into commands Claude runs through Bash.

So keys are allowed across the whole plugin, through one path: the Criadora pastes each key into the plugin's masked configuration dialog (`/plugin configure`), guided and tested by the Diretor; a local MCP server shipped with the plugin receives the keys through `${user_config.KEY}` and exposes narration, image and timing tools. Keys never pass through the model, Bash, the Estúdio folder or any Projeto file. A Criadora without keys keeps Higgsfield's OAuth connector and local, free tools, including a local offline voice for Narrado Projetos; the guided setup steers a Narrado Projeto towards at least one free TTS key (Azure F0 needs no card).

## Considered Options

- Keys only in the faceless-channel mode: rejected, two rules for one plugin.
- A key file in the Estúdio folder or `${CLAUDE_PLUGIN_DATA}`: rejected, plain files, not a secret store.
- A SessionStart hook exporting keys to the shell environment: undocumented for plugins, and it would expose keys to every Bash command.

## Consequences

- Accepted after the spike of ticket #52 ([note](../../raw/research/canal-dark/notes/key-path-spike-wsl.md)): in the WSL CLI a sensitive `userConfig` value reached the local MCP server's `env`, the Gemini key test answered `works` and a Gemini narration call succeeded with it.
- On WSL the "system credential store" is the plain file `.credentials.json` (mode 600) in the Claude Code configuration folder: there is no keychain. Keys stay out of the model, the Estúdio and every Projeto file, but any process of the same user, a Bash command included, can read that file. The rejection of a key file in the Estúdio or `${CLAUDE_PLUGIN_DATA}` still holds: those are files Projetos, backups and the model handle every day, the credentials file is not.

- The plugin ships and maintains a local MCP server, and each service's hosts join `hosts.json`.
- Amended 2026-12-05 (issue #74): the server starts on the Preparação's portable Node, named by path in the manifest (`"command": "${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node"`, `"args": ["${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs"]`), no longer through `sh` and a launcher script. Claude Code spawns an MCP server without a shell, and native Windows has no `sh` on its PATH unless Git's `usr\bin` was added by hand: on the maintainer's Windows 11 machine the server closed its connection at every session start. Measured with Claude Code 2.1.337 on GitHub's Windows and Linux runners ([run](https://github.com/rodrigorjsf/studio/actions/runs/47561522808)): an absolute Node path without `.exe` connects on Windows (the `.exe` is found), `${VAR:-default}` expands in `command`, and a `.cmd` file as `command` does not connect. The Preparação therefore installs the portable Node even when the computer has its own (`verificar` lists `node` in `missing` until it does, ~30–50 MB once), and on Windows unpacks it into `runtime\node\bin\` so the one path in the manifest holds on every system; a Windows Preparação from before this change installs it again there. `scripts/check-plugin.mjs` rejects any other command.
- Unverified: the masked `/plugin configure` dialog itself (the spike wrote the value with `claude plugin configure --values-stdin`, the non-interactive path to the same store), the Desktop Code tab (the Desktop app does not load plugins in WSL sessions), and native Windows and macOS.

Amends [0002](0002-remotion-is-the-only-montage-engine.md).
