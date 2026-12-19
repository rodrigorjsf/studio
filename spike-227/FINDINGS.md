# Spike #227 findings (raw, throwaway branch)

No channel number, e-mail, project name or client ID is recorded here.

## WSL (2026-12-18, isolated config, `.wslconfig` networkingMode=nat, app in Testing)

- Session A (authorize): `spike_google_authorize_start` opened the Windows browser through `/mnt/c/Windows/System32/rundll32.exe`. The loopback return to `http://127.0.0.1:<port>` reached the server inside WSL2 under NAT, so no `.wslconfig` change was needed.
  - Google granted both scopes and returned a refresh token. The access token lifetime is 3599 s.
  - In Testing, the token response carries `refresh_token_expires_in: 604799` (7 days). The server can read this field to warn her before the authorization ends.
  - The store is `~/.config/estudio/google-authorization.json`, mode 600, in a folder of mode 700.
- Session B (new process = restart): `spike_google_read` mode `refresh` read `channels?mine=true` statistics (youtube.readonly) and the 28-day views report (yt-analytics.readonly) with no new sign-in.
- Session C (endpoint revoke, `POST https://oauth2.googleapis.com/revoke`): HTTP 200.
  - The access token was still in memory and Google refused it at once: HTTP 401, `status: "UNAUTHENTICATED"`, `reasons: ["authError"]`, `message: "Request had invalid authentication credentials. Expected OAuth 2 access token, login cookie or other valid authentication credential. ..."`.
  - Refresh failed: HTTP 400, `error: "invalid_grant"`, `error_description: "Token has been expired or revoked."`.
- Session D (re-authorize, then the maintainer removed the app at myaccount.google.com/connections): the new token read numbers from memory before the removal. After the removal, the in-memory access token got the same 401 `UNAUTHENTICATED` / `authError`, and refresh got the same 400 `invalid_grant` / "Token has been expired or revoked.". A Google-side removal and an endpoint revoke cannot be told apart, and do not need to be: either way she authorizes again.
- Audit (`spike_audit`, counts only). It checked 2 authorization codes, 4 access tokens, 2 refresh tokens and the client secret against every folder the spike touched. Refresh tokens start with `1//` and access tokens with `ya29.`.
  - isolated Claude config (5013 files: transcripts, debug logs, settings): client secret once, in `.credentials.json` only. This is the sensitive userConfig store, by design. No token anywhere.
  - the worktree that stood in for the Estúdio and the Projeto (740 files): none. No real Estúdio was used.
  - the agent's scratchpad with the raw stream-json of every session, the main session's transcripts, and the session's task outputs (16807 files): none.
  - store folder `~/.config/estudio`: the stored refresh token, plus the spike-only `spike-audit-history.json`, deleted at cleanup.

## Windows (2026-12-18, Claude Desktop MSIX package `Claude_pzs8sxrjxfjjc` 19.28495.1.0, CLI 2.1.302)

Observed (from the agent's `powershell.exe`, which runs under WSL started by the Claude Desktop):
- A folder newly created under `%LOCALAPPDATA%` is redirected to `C:\WpSystem\<SID>\AppData\Local\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Local\<name>`. It is absent from the real `C:\Users\<user>\AppData\Local`, as checked from `/mnt/c`. `%APPDATA%` (Roaming) is redirected the same way, to `LocalCache\Roaming`. A folder under `%USERPROFILE%` is not redirected.
- `claude plugin install` into an isolated config under the redirected `%LOCALAPPDATA%` fails with `EXDEV: cross-device link not permitted, rename ...plugins\cache\temp_local_* -> ...plugins\cache\studio\estudio\0.8.0`. The same command with the config under `%USERPROFILE%` succeeds.
- The real `%USERPROFILE%\.claude` did not pick up the spike marketplace.

Inferred, not yet tested:
- that the Desktop Code tab's services server is redirected the same way, and so writes `%LOCALAPPDATA%\estudio` into the package's private cache;
- that the CLI in an ordinary terminal (not started from the Desktop) writes the real folder, which would mean two stores and two sign-ins;
- that a folder already existing in the real `%LOCALAPPDATA%` is written in place (MSIX flexible virtualization);
- that uninstalling the Desktop deletes its LocalCache copy;
- that a DPAPI blob sealed inside the package context opens outside it.
- The Desktop also holds an account plugin named `estudio` (0.8.0, under `%APPDATA%\Claude\rpm\<account>\<org>\plugin_01PEcc13wshHJjwMAfyCESEE`), installed through the claude.ai account. In a native Windows Code session it wins over the locally installed `estudio@studio`: the session's `plugin_estudio_services` server exposed the published tools and none of the spike tools. The Desktop leg needs the account plugin disabled while the spike runs.
- Round 1, Desktop Code tab, default folder, with the account plugin disabled and `/reload-plugins` (session e952ca04): authorize gave both scopes and a refresh token. The token response again carried `refresh_token_expires_in: 604799`. The browser opened through `rundll32.exe`. The server reported `%LOCALAPPDATA%\estudio\google-authorization.dpapi`, `looksEncrypted: true`. A `refresh` read in the same session worked.
  - Observed: that file is NOT in the real `C:\Users\<user>\AppData\Local\estudio`, which is absent from `/mnt/c`. From inside the package it resolves to `C:\WpSystem\<SID>\AppData\Local\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Local\estudio\`, holding `google-authorization.dpapi` (820 bytes) and the spike-only `spike-audit-history.dpapi`. The Desktop Code tab's services server is redirected.
  - The Desktop session's model read `auditHistorySecrets: 3` as a possible leak. It is the spike-only history the audit needs, which the model could not know. A tool status should never expose a counter whose meaning the model has to guess.
- Round 1, Desktop restart: a new Code session in the same folder read with `refresh` and needed no sign-in (`tokenSource: refreshed`, both scopes).
- Round 1, ordinary terminal (PowerShell from the Start menu; the script's probe confirmed it runs outside the package): with the same plugin, client and real config, `spike_google_status` reported `%LOCALAPPDATA%\estudio\google-authorization.dpapi` with `exists: false`, and `refresh` returned `not-connected`. **Proven: with `%LOCALAPPDATA%\estudio`, the Desktop Code tab and the CLI keep separate stores, so she would sign in once per app.**
- The Windows CLI's own login had expired (`Failed to authenticate: OAuth session expired and could not be refreshed`). The script borrows the maintainer's long-lived token from WSL for its own process only.
- Round 2, folder `%USERPROFILE%\.estudio` (spike option `google_auth_dir`): the Desktop Code tab (new session) authorized, and the file landed in the real `C:\Users\<user>\.estudio\` (820-byte `google-authorization.dpapi`, visible from `/mnt/c`, not redirected). Then the ordinary terminal's CLI found it (`exists: true`, `looksEncrypted: true`) and read with `refresh` (`ok: true`, `tokenSource: refreshed`). **Proven: a folder under `%USERPROFILE%` is one store for the Desktop and the CLI, and a DPAPI blob sealed inside the Claude package opens outside it.**
- The loopback callback page as she sees it (pt-BR, from the server): "Pronto: o Estúdio recebeu a autorização. Pode fechar esta aba e voltar ao Claude."
- Windows endpoint revoke (ordinary terminal, `%USERPROFILE%\.estudio`): HTTP 200. The next `refresh` got the same 400 `invalid_grant` / "Token has been expired or revoked." as on WSL.
- Windows audit (`spike_audit`, counts only, run twice: with the round 2 secrets, then with the round 1 secrets): zero hits in every folder.
  - Folders: the spike project's transcripts in the real config (Desktop and CLI sessions), `paste-cache`, `sessions`, `jobs`, `session-env`, the Desktop's `%APPDATA%\Claude\logs`, the Estúdio/Projeto stand-in folder with the repo clone (1036 files), the plugin data, and both store folders.
  - The store folders hold no plaintext: the files are DPAPI-sealed.
- Where Claude Code keeps sensitive plugin options on Windows (undocumented until now): `%USERPROFILE%\.claude\.credentials.json`, under `pluginSecrets["estudio@studio"]`. The client secret sits there as plaintext, checked by prefix only without printing it, the same as the 0600 file on WSL. It is not DPAPI.

## Google's pages as she sees them (app in Testing, pt-BR, 2026-12-19)

The account e-mail and the app name are replaced by `<e-mail>` and `<app>`. No account picker appeared, because the browser already had one signed-in account.

1. Unverified-app warning. Header "Fazer Login com o Google". Title "O Google não verificou este app". Body "Você recebeu acesso a um app que está em testes no momento. Continue apenas se conhecer o desenvolvedor que convidou você." ("o desenvolvedor" is a link). Buttons: "Continuar" (plain text, left) and "Voltar à segurança" (highlighted, right). Footer: language "Português (Brasil)", "Ajuda", "Privacidade", "Termos". The highlighted, default button is the one that cancels, so she must click the plain "Continuar".
2. Consent. Title "O app <app> quer acessar sua Conta do Google", with the account `<e-mail>` and its avatar. The right side reads "Selecione o que o app <app> pode acessar", then a "Selecionar tudo" checkbox and two checkboxes, all ticked:
   - "Visualize sua conta do YouTube." with the link "Ver detalhes de acesso";
   - "Visualize os relatórios do Google Analytics para seu conteúdo no YouTube." with the link "Ver detalhes de acesso".
   Then "Confirme se o app <app> é confiável", with a blue notice link "Saiba por que você não está vendo links para a Política de Privacidade ou os Termos de Serviço de <app>". Then "Leia a Política de Privacidade e os Termos de Serviço de <app> para entender como o app <app> vai processar e proteger seus dados.", "Para fazer mudanças a qualquer momento, acesse sua Conta do Google." and "Veja como o Google ajuda você a compartilhar dados de maneira segura.". Buttons: "Cancelar" and "Continuar".
   - The consent page itself points out that the app has no privacy policy, which is the same gap that blocks Production.
   - The YouTube Analytics scope is worded as "relatórios do Google Analytics", which she may not connect with YouTube Studio's numbers.
3. Loopback page, served by the Estúdio: "Pronto: o Estúdio recebeu a autorização. Pode fechar esta aba e voltar ao Claude."
- Session E, the capture run on WSL: the authorization succeeded and was revoked at once (HTTP 200).
