# Spike: where her Google authorization is kept, proven on WSL and Windows (issue #227)

Run on 2026-12-18 and 2026-12-19 on the maintainer's machine, for spec #225 (Atração for Narrado Projetos). The setup was WSL2 (`.wslconfig` `networkingMode=nat`, Claude Code CLI) and native Windows 11 (the Claude Desktop MSIX package `Claude_pzs8sxrjxfjjc` 19.28495.1.0, whose Code tab ran Claude Code 2.1.347, plus Claude Code CLI 2.1.302 in an ordinary PowerShell). The plugin was 0.8.0 with throwaway tools in the real `services` MCP server, on branch `spike/227-google-authorization` (last commit `f8c81c1`, never merged).

Question: once she connects her YouTube channel, where is her Google authorization kept? It must survive a restart with no new sign-in, never pass through the model, a Bash command, the Estúdio or a Projeto file, and work on WSL and native Windows.

No channel number, e-mail, project name, app name or client ID is recorded here. The account e-mail and the app name are written `<e-mail>` and `<app>`.

## What was built for the spike

- A Google Cloud project of the maintainer's, with the YouTube Data API v3 and the YouTube Analytics API enabled, and an External audience left in **Testing** with his account as test user (see "Testing, not Production" below). A Desktop-app OAuth client was added.
- Two plugin options: `google_client_id` (plain) and `google_client_secret` (`sensitive`). They reach the server as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` through `${user_config.…}`. The maintainer typed them into `claude plugin configure estudio@studio --values-stdin` in his own terminal, the secret with hidden input, through a wizard on WSL and a PowerShell script on Windows.
- In the `services` server:
  - `authorize_start` builds the consent URL. It uses PKCE S256 and a `state`, with `access_type=offline` and `prompt=consent`, for the scopes `youtube.readonly` and `yt-analytics.readonly`. It listens on `127.0.0.1:<free port>` and tries to open the browser (`rundll32.exe url.dll,FileProtocolHandler` on Windows, `/mnt/c/Windows/System32/rundll32.exe` on WSL).
  - `authorize_wait` waits for the loopback return, checks `state`, exchanges the code with the verifier and stores the refresh token. The access token is held in memory only.
  - `read` makes two reads, one per scope: `channels?part=statistics&mine=true` and a 28-day views report. It works from the in-memory token or by refreshing from the stored one.
  - `revoke` posts to `https://oauth2.googleapis.com/revoke`. `status` reports state, and `spike_audit` returns counts only (below).
- The store, a dedicated file outside the Estúdio, every Projeto and `${CLAUDE_PLUGIN_DATA}`:
  - Linux/WSL: `${XDG_CONFIG_HOME:-~/.config}/estudio/google-authorization.json`, the file mode 600 in a folder of mode 700, written to a temporary file and renamed.
  - Windows: a base64 DPAPI blob (`ProtectedData`, CurrentUser). It is sealed and opened by `powershell.exe -EncodedCommand` with the token on stdin, never in argv.
  - A spike-only folder override (`ESTUDIO_GOOGLE_AUTH_DIR`, set from a spike-only option `google_auth_dir`) let one plugin test two Windows folders.
- For the audit, the server also kept a spike-only history of every code and token it handled, sealed like the store. `spike_audit` counts each one's occurrences in the folders it is given and returns counts and file paths, never a value, so the agent never saw a token.

## WSL [verified]

Isolated Claude config `~/.cache/estudio-spike-227/claude-config`. Each "session" is a separate headless `claude -p` process.

- **Authorize (session A).** The Windows browser opened through `rundll32.exe`. The loopback return reached the server inside WSL2 under NAT, so no `.wslconfig` change was needed.
  - Google granted both scopes and returned a refresh token. The access token lasts 3599 s.
  - In Testing, the token response carries `refresh_token_expires_in: 604799`, which is 7 days. A server can read this field to warn her before the authorization ends.
  - The store file has mode 600 in a folder of mode 700.
- **Restart (session B).** A new process read both numbers by refreshing from the stored token, with no sign-in.
- **Endpoint revoke (session C).** The revoke answered HTTP 200.
  - The access token still in memory was refused at once: HTTP 401, `status: "UNAUTHENTICATED"`, `reasons: ["authError"]`, message `"Request had invalid authentication credentials. Expected OAuth 2 access token, login cookie or other valid authentication credential. …"`.
  - Refresh failed: HTTP 400, `error: "invalid_grant"`, `error_description: "Token has been expired or revoked."`.
- **Revoke on Google's side (session D).** The maintainer authorized again, a read from memory worked, and then he removed the app at `myaccount.google.com/connections`. The in-memory token and refresh then gave the **same two errors** as the endpoint revoke. The two cannot be told apart, and they do not need to be: either way she authorizes again.
- **Audit.** The audit checked 2 authorization codes, 4 access tokens, 2 refresh tokens and the client secret. Refresh tokens start with `1//` and access tokens with `ya29.`.
  - The isolated Claude config (5013 files: transcripts, debug logs, settings) held the client secret once, in `.credentials.json` only, which is the store for sensitive options by design. It held no token.
  - The folder that stood in for the Estúdio and the Projeto (740 files) had none.
  - The agent's scratchpad with every session's raw stream-json, the main session's transcripts and its task outputs (16807 files) had none.
  - Only the store folder held the refresh token.

## Windows [verified]

The real Windows Claude config (`%USERPROFILE%\.claude`) was used, because the Desktop Code tab runs against it.

- **The Desktop package redirects AppData.** A folder newly created under `%LOCALAPPDATA%` or `%APPDATA%` by any process started from the Claude Desktop is redirected to `C:\WpSystem\<SID>\AppData\Local\Packages\Claude_pzs8sxrjxfjjc\LocalCache\{Local|Roaming}\<name>`, and is absent from the real `AppData`. This includes the Code tab's servers, and WSL and the `powershell.exe` it starts. A folder under `%USERPROFILE%` is not redirected. A side effect: `claude plugin install` into a config under the redirected folder fails with `EXDEV: cross-device link not permitted, rename …plugins\cache\temp_local_* -> …plugins\cache\studio\estudio\0.8.0`, and the same command under `%USERPROFILE%` succeeds.
- **Round 1, `%LOCALAPPDATA%\estudio`.**
  - The Desktop Code tab (a native Windows folder, not WSL) authorized. The server reported `%LOCALAPPDATA%\estudio\google-authorization.dpapi`, but the file sits in the package's `LocalCache\Local\estudio\`, and the real folder does not exist.
  - A new Desktop session (the restart) read with no sign-in.
  - The CLI in a PowerShell opened from the Start menu, outside the package (the script probes it), found `exists: false` and returned `not-connected`. **With `%LOCALAPPDATA%`, the Desktop and the CLI keep two stores, so she would sign in once per app.**
- **Round 2, `%USERPROFILE%\.estudio`.**
  - The Desktop Code tab authorized, and the file landed in the real `C:\Users\<user>\.estudio\google-authorization.dpapi` (820 bytes).
  - The CLI in the ordinary terminal found it (`exists: true`) and read by refresh (`ok: true`, `tokenSource: refreshed`). **One store for both apps, and a DPAPI blob sealed inside the package opens outside it.**
- **Endpoint revoke** from the ordinary terminal answered HTTP 200. The next refresh got the same 400 `invalid_grant` / "Token has been expired or revoked.".
- **Audit**, run with the round 2 secrets and again with the round 1 secrets: zero hits in every folder.
  - Folders: the spike project's transcripts in the real config (Desktop and CLI sessions), `paste-cache`, `sessions`, `jobs`, `session-env`, the Desktop's `%APPDATA%\Claude\logs`, the Estúdio/Projeto stand-in with the repo clone (1036 files), the plugin data, and both store folders.
  - The store files hold no plaintext, because they are DPAPI-sealed.
- **Where Claude Code keeps sensitive plugin options on Windows** (undocumented): `%USERPROFILE%\.claude\.credentials.json`, under `pluginSecrets["estudio@studio"]`. The value is plaintext there (checked by its prefix, never printed), as in the mode-600 file on WSL.
- **The Desktop shadows a local install.** The Desktop also held an account plugin named `estudio` (0.8.0, under `%APPDATA%\Claude\rpm\`), installed through the claude.ai account. In a native Code session it won over the locally installed `estudio@studio`: the session showed the published tools and none of the spike's. The maintainer disabled it for the spike and used `/reload-plugins`.
- **A status counter misled the model.** The Desktop session's model read the spike's `auditHistorySecrets: 3` as a possible leak. A tool status should not expose a counter the model has to guess the meaning of.

## Testing, not Production [verified]

The Google Auth Platform's Audience page keeps **Publicar app** disabled. The pt-BR tooltip reads: "Para mudar o aplicativo para o modo de produção externa, é necessário fornecer um nome de aplicativo válido, e-mail de suporte e os URLs da página inicial e da Política de Privacidade. Insira as informações que estão faltando para continuar. Acesse a página de branding para concluir a configuração do aplicativo." Google's own pages add that the privacy policy must sit on an authorized domain of the project. A Criadora has neither a home page nor a privacy page, so the spike ran in Testing.

In Testing, Google ends the authorization after 7 days (the `refresh_token_expires_in` above). The restart proof here is same-day; the 7-day end is #248's. The choice between signing in again every week (Testing) and hosting a privacy page (Production) is a policy question for #226.

## Her steps in Google's pages

**In the Google Cloud console**, once, the path the maintainer followed. The pt-BR labels marked "seen" are from his screens; the rest are the English console names from Google's documentation [unverified wording]:

1. Create a project (console.cloud.google.com/projectcreate).
2. Enable "YouTube Data API v3" and "YouTube Analytics API".
3. Google Auth Platform, Get started: app name, support e-mail, Audience External, contact e-mail, agree, Create.
4. Data Access, Add or remove scopes: add `…/auth/youtube.readonly` and `…/auth/yt-analytics.readonly` by hand, then Save.
5. "Público" (seen): leave "Status de publicação" on "Testando" (seen), and under test users click "Adicionar usuários" (seen) to add her own account. "Publicar app" (seen) stays disabled, as quoted above.
6. "Clientes" (seen): create a client of type "App para computador" (seen), and copy the client ID and the client secret. The secret may be shown only once; "Add secret" makes a new one.

**At sign-in**, as she sees it (app in Testing, browser in pt-BR, 2026-12-19). No account picker appeared, because the browser had one signed-in account; with several, Google shows a picker first [unverified].

1. **Warning.**
   - Header "Fazer Login com o Google". Title "O Google não verificou este app".
   - Body "Você recebeu acesso a um app que está em testes no momento. Continue apenas se conhecer o desenvolvedor que convidou você.", where "o desenvolvedor" is a link.
   - Buttons "Continuar" (plain text, left) and "Voltar à segurança" (highlighted, right). The highlighted button is the one that cancels: she has to click the plain "Continuar".
   - Footer "Português (Brasil)", "Ajuda", "Privacidade", "Termos".
2. **Consent.**
   - Title "O app <app> quer acessar sua Conta do Google", with `<e-mail>` and its avatar.
   - "Selecione o que o app <app> pode acessar", then "Selecionar tudo" and two ticked boxes, each with a link "Ver detalhes de acesso":
     - "Visualize sua conta do YouTube.";
     - "Visualize os relatórios do Google Analytics para seu conteúdo no YouTube.".
   - "Confirme se o app <app> é confiável", with a notice link "Saiba por que você não está vendo links para a Política de Privacidade ou os Termos de Serviço de <app>".
   - Then "Leia a Política de Privacidade e os Termos de Serviço de <app> para entender como o app <app> vai processar e proteger seus dados.", "Para fazer mudanças a qualquer momento, acesse sua Conta do Google." and "Veja como o Google ajuda você a compartilhar dados de maneira segura.".
   - Buttons "Cancelar" and "Continuar".
   - Two things she may stumble on: the page itself points out the missing privacy policy, and the Analytics scope is worded "relatórios do Google Analytics", which she may not connect with YouTube Studio.
3. **The Estúdio's loopback page:** "Pronto: o Estúdio recebeu a autorização. Pode fechar esta aba e voltar ao Claude."

**Removing access** happens at myaccount.google.com/connections: the app is listed under the name given in step 3, and she removes all its connections.

## Not verified here

- macOS: no Mac available, so the `~/Library/Application Support/estudio/` folder and its protection are unproven.
- Production, unverified: not reachable without a privacy page (above).
- More than 7 days in Testing, and what the refresh error looks like when the authorization simply expires: #248.
- On Windows, whether a folder that already exists in the real `%LOCALAPPDATA%` is written in place from inside the package (MSIX flexible virtualization), and whether uninstalling the Desktop deletes its LocalCache copy.
- The masked `/plugin configure` dialog for the client secret: the values were written with `--values-stdin`.
- On native Windows only the Desktop Code tab signed in. A sign-in from the CLI, and the direction where the CLI seals and the Desktop opens, were not run.
- The last WSL sign-in (session E, run only to capture the pages and revoked at once) came after the WSL audit and was not audited.

## Cleanup

Revoked by the endpoint: the WSL authorizations of sessions A and E, and the Windows round 2 authorization. Removed on Google's side: the WSL authorization of session D. The Windows round 1 authorization (Desktop, `%LOCALAPPDATA%`) was not revoked on its own; deleting the Google Cloud project ends it.

On 2026-12-19, with the spike over:
- The agent deleted the WSL store and isolated config, every Windows store folder (both rounds), the Windows clone and the spike plugin's data.
- It uninstalled `estudio@studio` and the spike marketplace from the real Windows config. That also removed the client secret from `pluginSecrets`, and no spike option was left in `settings.json`.
- The maintainer closed the spike's Desktop sessions, re-enabled the account `estudio` plugin, shut down the Google Cloud project and checked myaccount.google.com/connections.
