# Spike #227 runbook (throwaway branch, never merged)

Decisions: the #227 grilling of 2026-12-18. The refresh token is kept by the services server in a dedicated file: `%LOCALAPPDATA%\estudio\google-authorization.dpapi` (DPAPI, CurrentUser) on Windows, `${XDG_CONFIG_HOME:-~/.config}/estudio/google-authorization.json` (0600 in a 0700 folder) on Linux/WSL.

## 0. Maintainer: the Google Cloud project (once)

Write down, as text, the labels and warnings each page shows (no e-mail, project name or client ID).

1. Create a project: https://console.cloud.google.com/projectcreate
2. Enable both APIs in that project:
   - https://console.cloud.google.com/apis/library/youtube.googleapis.com
   - https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com
3. Google Auth Platform: https://console.cloud.google.com/auth/overview, then Get started. App name, support e-mail, Audience **External**, contact e-mail, agree, Create.
4. Data Access, Add or remove scopes, add by hand:
   - `https://www.googleapis.com/auth/youtube.readonly`
   - `https://www.googleapis.com/auth/yt-analytics.readonly`
   Save.
5. Audience: leave Publishing status **Testing**; under Test users, Add users, add your own Google account, Save.
   - Finding (2026-12-18): **Publish app** stays disabled until Branding has an app name, support e-mail, home page URL and privacy policy URL; the privacy policy must sit on an authorized domain. A Criadora has neither, so Production is a #226 question (weekly re-sign-in in Testing vs. hosting a privacy page). The spike runs in Testing: Google ends a Testing authorization after 7 days, which the same-day restart proof does not reach.
6. Clients, Create client, Application type **Desktop app**, Create. Copy the Client ID and the Client secret from the dialog (do not download the JSON).

## 1. WSL (isolated config `~/.cache/estudio-spike-227/claude-config`)

1. Maintainer types the client into the plugin configuration in their own terminal (fish), never through the agent:
   `read -P 'Client ID: ' gid; read -s -P 'Client secret: ' gsecret; printf '{"google_client_id":"%s","google_client_secret":"%s"}' $gid $gsecret | env CLAUDE_CONFIG_DIR=$HOME/.cache/estudio-spike-227/claude-config claude plugin configure estudio@studio --values-stdin; set -e gsecret gid`
2. Agent: session A calls `spike_google_authorize_start` (browser opens on Windows through rundll32; the URL is also in the stream), then `spike_google_authorize_wait`. Maintainer signs in and allows; records the warning screen text.
3. Agent: session B (new process = restart) calls `spike_google_read` mode `refresh`: numbers read with no new sign-in.
4. Agent: session C calls `spike_google_revoke`, then `spike_google_read` mode `cached` and mode `refresh` (error shapes after an endpoint revoke).
5. Agent: re-authorize (step 2), then the maintainer removes the app's access at https://myaccount.google.com/connections; session D calls `spike_google_read` mode `cached` and `refresh` (error shapes after a Google-side revoke).
6. Agent: `spike_audit` over the isolated config (transcripts), `~/.config/estudio`, and the Estúdio/Projeto used: counts only.

## 2. Windows CLI (native, PowerShell), then the Desktop Code tab

Same flow without the revocation pair: authorize, restart, read, `spike_google_revoke` at the end. The Desktop run uses the maintainer's real Claude config; the plugin is uninstalled and the previous one restored afterwards.

## 3. Cleanup (maintainer)

- Delete the Google Cloud project (IAM & Admin, Settings, Shut down).
- Remove the access at https://myaccount.google.com/connections if still listed.
- Agent: `spike_forget_audit_history`, delete `~/.config/estudio`, `%LOCALAPPDATA%\estudio` and `~/.cache/estudio-spike-227`.
