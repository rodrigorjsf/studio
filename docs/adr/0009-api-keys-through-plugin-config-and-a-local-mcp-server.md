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
- Unverified: the masked `/plugin configure` dialog itself (the spike wrote the value with `claude plugin configure --values-stdin`, the non-interactive path to the same store), the Desktop Code tab (not tried; a Desktop WSL session loads only the plugins enabled inside WSL, as checked on 2026-12-20), and native Windows and macOS.
- Amended 2026-12-19 (issue #227, [spike note](../../raw/research/youtube-connection/notes/google-authorization-spike.md)): her Google authorization for reading her own YouTube channel is not a key she pastes.
  - **Client.** Each Criadora creates her own Google Cloud project and Desktop OAuth client. Its client ID (plain) and client secret (`sensitive`) enter through `userConfig`, the path above.
  - **Sign-in.** It returns over loopback `127.0.0.1` with PKCE. The consent URL may pass through the model, but the code, the access token and the refresh token never do.
  - **Store.** The services server keeps the refresh token in a dedicated file that is none of the Estúdio, a Projeto or `${CLAUDE_PLUGIN_DATA}`. No API lets a server write `userConfig`.
    - Windows: `%USERPROFILE%\.estudio\google-authorization.dpapi`, sealed with DPAPI (CurrentUser) through `powershell.exe` with the token on stdin.
    - Linux and WSL: `${XDG_CONFIG_HOME:-~/.config}/estudio/google-authorization.json`, mode 600 in a folder of mode 700.
    - macOS: `~/Library/Application Support/estudio/`, unproven, because there was no Mac.
    - The access token lives only in the server's memory.
    - On Linux and WSL the store is a plain file like Claude Code's own `.credentials.json` above: any process of the same user can read it. It still sits outside every folder that Projetos, backups and the model handle.
  - **Measured on WSL (CLI) and native Windows (Desktop Code tab and CLI).**
    - A new process read both scopes with no new sign-in.
    - The audit found no code or token outside the store, in transcripts, logs, the Estúdio/Projeto stand-in or the agent's outputs.
    - After an endpoint revoke, and after a removal on Google's side, refresh answers HTTP 400 `invalid_grant` ("Token has been expired or revoked.") and the access token HTTP 401 `UNAUTHENTICATED`. The server reads either as "authorize again".
  - **Rejected:**
    - `%LOCALAPPDATA%\estudio` on Windows. The Claude Desktop's MSIX package redirects every new AppData folder its processes create into its private `LocalCache`. Measured: the Desktop and the CLI kept two stores. A folder under `%USERPROFILE%` is not redirected, and the CLI opened the DPAPI file the Desktop sealed.
    - A `userConfig` value she pastes. The token would show on screen and pass through her clipboard, a restart would be needed, and she has no token to paste in the first place.
    - Authorizing again in every session. It fails the restart requirement.
    - The server running `claude plugin configure --values-stdin` to write the token into `userConfig`. It races Claude Code's own writes to `.credentials.json` and needs a `claude` executable the Desktop does not promise. It also stores the value as plaintext on Windows: measured, sensitive options sit in `%USERPROFILE%\.claude\.credentials.json` under `pluginSecrets`.
    - The OS credential managers (Windows Credential Manager, macOS Keychain, libsecret). Each needs a native module or per-OS tooling. A server inside WSL would also have to cross into Windows to reach its manager, which was not tried. On Windows, DPAPI gives the same per-user protection with no module.
  - **Testing, not Production.** Google keeps "Publicar app" disabled until Branding has a home page and a privacy policy on an authorized domain, which a Criadora lacks. In Testing, Google ends the authorization after 7 days (`refresh_token_expires_in`). The choice between weekly sign-in and hosting a privacy page is #226's. The more-than-7-days journey is #248's.
  - **Now verified:** the Desktop Code tab loads the plugin in native Windows sessions, though a same-named account plugin installed through the Desktop shadows a local install. Native Windows keeps sensitive options as plaintext in `%USERPROFILE%\.claude\.credentials.json`. macOS and the masked dialog remain unverified.
- Amended 2026-12-31 ([ADR 0044](0044-what-the-studio-needs-is-installed-and-registered-once-per-computer.md)): the server's `key_status` says which keys are registered, with no value and no network, and the skills look there before they ask for one.

Amends [0002](0002-remotion-is-the-only-montage-engine.md).
