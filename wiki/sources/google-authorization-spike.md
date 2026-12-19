---
title: Spike — where her Google authorization is kept (WSL and Windows)
type: source
updated: 2026-12-19
sources: [../../raw/research/youtube-connection/notes/google-authorization-spike.md]
---

# Spike — where her Google authorization is kept (WSL and Windows)

Issue #227 (spec #225) ran on 2026-12-18 and 2026-12-19 with throwaway tools in the real `services` server, on the unmerged branch `spike/227-google-authorization` ([note](../../raw/research/youtube-connection/notes/google-authorization-spike.md)). Question: once she connects her YouTube channel, where is the Google refresh token kept, so that it survives a restart, stays out of the model, Bash, the Estúdio and every Projeto, and works on WSL and native Windows?

## Key claims

- The services server stores the refresh token in a dedicated file outside the Estúdio, every Projeto and `${CLAUDE_PLUGIN_DATA}` [verified]:
  - WSL: `~/.config/estudio/google-authorization.json`, mode 600 in a folder of mode 700;
  - Windows: a DPAPI-sealed file, sealed through `powershell.exe` with the token on stdin.
  
  A new process (WSL CLI, a new Desktop Code session, the Windows CLI) reads both scopes' numbers with no new sign-in.
- The loopback return to `127.0.0.1` reached the server inside WSL2 under NAT, with no `.wslconfig` change [verified].
- After an endpoint revoke and after a removal at myaccount.google.com/connections, the errors are identical [verified]:
  - the access token: HTTP 401 `UNAUTHENTICATED`, `reasons: ["authError"]`;
  - refresh: HTTP 400 `invalid_grant`, "Token has been expired or revoked.".
- The Claude Desktop (MSIX) redirects every folder newly created under `%LOCALAPPDATA%` or `%APPDATA%` by its processes, its Code tab's servers included, into the package's private `LocalCache` [verified]:
  - With `%LOCALAPPDATA%\estudio`, the Desktop and the CLI kept two stores, so she would sign in once per app.
  - With `%USERPROFILE%\.estudio`, they share one store, and a DPAPI blob sealed inside the package opens outside it.
- The audit, counting occurrences without reading values, found no code or token in transcripts, logs, the Estúdio/Projeto stand-in or the agent's outputs, on either system [verified]. The client secret appears only in Claude Code's own `.credentials.json`.
- On Windows, sensitive plugin options are kept as plaintext in `%USERPROFILE%\.claude\.credentials.json` under `pluginSecrets`, as in the mode-600 file on WSL [verified].
- A Desktop account plugin with the same name shadows a locally installed `estudio@studio` in native Code sessions [verified].
- "Publicar app" stays disabled until Branding has a home page and a privacy policy on an authorized domain, so the spike ran in Testing, where Google ends the authorization after 7 days (`refresh_token_expires_in: 604799`) [verified]. Weekly sign-in against a hosted privacy page is left to #226.
- Her consent pages are recorded as text in pt-BR. In the unverified-app warning, the highlighted button cancels and "Continuar" is plain text. The Analytics scope reads "relatórios do Google Analytics" [verified].
- Unverified: macOS, Production, more than 7 days (#248), in-place writes to an existing `%LOCALAPPDATA%` folder, a sign-in from the Windows CLI (only the Desktop sealed), and the masked `/plugin configure` dialog.

Outcome: ADR 0009 amended on 2026-12-19. Pages: [plugin architecture](../concepts/plugin-architecture.md).
