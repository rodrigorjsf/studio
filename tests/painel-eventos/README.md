# Events of the Painel's hooks, as Claude Code sent them

Each `.jsonl` file is one session's hook events, one JSON object per line, in the order they reached the recorder, as the reporter's stdin receives them: one event, one process. They were recorded on 2026-12-20 with Claude Code 2.1.353 by a throwaway plugin named `estudio`, so its personas report `estudio:critico-de-roteiro` and `estudio:motion-designer` as the real ones do. The note [raw/research/painel-hooks/notes.md](../../raw/research/painel-hooks/notes.md) says what each shows.

| File | Scenario | Surface |
|---|---|---|
| `persona-in-background.jsonl` | `persona` | WSL, the engine of the desktop app |
| `critic-rejects.jsonl` | `persona --rejected-script` | the same |
| `persona-still-running-at-turn-end.jsonl` | `running` | the same |
| `permission-request-allowed.jsonl` | `permission` | the same |
| `permission-request-denied.jsonl` | `permission-deny` | the same |
| `question-to-her.jsonl` | `question` | the same |
| `interrupted-turn.jsonl` | `interrupt` | the same |
| `interrupted-at-permission-request.jsonl` | `interrupt-at-prompt` | the same |
| `windows-persona-in-background.jsonl` | `persona` | Windows, the engine of the desktop app |
| `foreground-helper.jsonl` | `foreground-helper` | WSL, the CLI (`claude -p`) |
| `real-critic-rejects.jsonl` | `real-critic-rejects` | WSL, the engine of the desktop app, with the plugin's own Crítico de roteiro |
| `real-critic-approves.jsonl` | `real-critic-approves` | the same |
| `real-fact-checker-rejects.jsonl` | `real-fact-checker-rejects` | the same, with the plugin's own Verificador de fatos |
| `real-archive-search.jsonl` | `real-archive-search` | the same, with the plugin's own `services` server and `agy` |
| `real-critic-messages.json` | cut from the live runs of `verify-estudio` | the final message of each Crítico in 16 runs, with the result the Painel must show |

The order is the order of arrival, not of firing: `persona-in-background.jsonl` has `SubagentStart` after the `PostToolUse` of the `Agent` call, which Claude Code fired the other way round.

The four `real-` sessions run the plugin's own personas and MCP server, as the app does, with only the hooks replaced by the recorder: the Crítico de roteiro and the Verificador de fatos answer with a real model's words (`SubagentStop`'s `last_assistant_message`), and the services tools answer through the app (`PostToolUse`'s `tool_response`, which for an MCP tool is the answer's JSON as one string). `real-critic-messages.json` is not a session: each entry is the last message of a persona kept in the evidence of the maintainer's live runs, with its `persona`, its `run` and `shows`, the result the Painel must show for it, written by hand from reading the message. Events that name a hook the plugin does not declare (`PostToolUseFailure`, for a file a Crítico looked for and was not there) stay in the file as they arrived, and the tests feed the reporter only the events its `hooks.json` hooks.

The sessions, folders and tool calls are made up (a script of a few words in `projetos/canal-teste/videos/video-um/`). The ids, the folders and the user are replaced by stand-ins (`00000000-0000-4000-8000-…`, `/home/criadora`, `C:\Users\Criadora`) and the anonymizer refuses to write a file that still holds another person's home, the recording user's name, a key, a token or an e-mail address.

## Record them again

From the repository root, with a Claude Code login in the environment (`with-claude-token` puts the long-lived token there for one command) and the studio's portable Node prepared (`node scripts/test-env.mjs prepare`):

```sh
with-claude-token node scripts/painel-sonda/gravar.mjs persona --surface wsl-app --out /tmp/painel-persona
node scripts/painel-sonda/anonimizar.mjs /tmp/painel-persona tests/painel-eventos/persona-in-background.jsonl
```

`--surface` is `wsl-app` (the binary the desktop app runs in WSL, started the way the app starts it), `wsl-cli` (`claude -p`) or `windows-app` (the app's `claude.exe`, run from WSL through interop). Each run takes under a minute, uses a few cents of the `haiku` model, deletes its sandbox (`--keep` keeps it) and leaves the raw stream, the debug log and the hooks' log in the folder `--out` names; delete that folder when done, it holds local paths. The `real-` scenarios build an Estúdio with a Projeto and a Vídeo in the sandbox (through the plugin's own `estudio.mjs`), copy `plugin/estudio/` without its hooks, and send the persona the message its brief asks for; `real-archive-search` starts a search on `agy` (it needs `agy` signed in, and takes about 25 minutes of its quota, and leaves its work folder, `/tmp/estudio-arquivo-<random>`, because the search is never concluded: delete it) and polls it until it ends:

```sh
with-claude-token node scripts/painel-sonda/gravar.mjs real-fact-checker-rejects --surface wsl-app --out /tmp/painel-fact-checker
node scripts/painel-sonda/anonimizar.mjs /tmp/painel-fact-checker tests/painel-eventos/real-fact-checker-rejects.jsonl
```

Then run `node scripts/test-env.mjs run -- node --test tests/painel-eventos.test.mjs`: a change in the shape of an event shows up there.
