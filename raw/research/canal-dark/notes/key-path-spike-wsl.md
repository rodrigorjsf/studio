# Spike: a sensitive plugin key reaches the local MCP server in the WSL CLI (ticket #52)

Run on 2026-11-30 on the maintainer's WSL2 machine, with Claude Code CLI 2.1.332 and the plugin at commit `bffe6d3` of branch `spec/48-spec-narrado-projetos-faceless-youtube-c` (plugin 0.4.1 with the `services` server of ticket #51). Question: does a `userConfig` value marked `sensitive` reach the plugin's local MCP server through `${user_config.KEY}`, and does a provider accept it (ADR 0009)?

## Setup

An isolated Claude Code configuration folder, so the maintainer's own configuration was not touched. Every command below ran with `CLAUDE_CONFIG_DIR` pointing at it.

```
claude plugin marketplace add /home/rodrigo/Workspace/studio
  → ✔ Successfully added marketplace: studio (declared in user settings)
claude plugin install estudio@studio
  → ✔ Successfully installed plugin: estudio@studio (scope: user)
  → 5 userConfig options not yet set — run /plugin configure estudio@studio in Claude Code, or pass --config KEY=VALUE.
```

## 1. A dummy key: the value reaches the server, the provider sees it

```
echo '{"gemini_api_key":"<dummy>"}' | claude plugin configure estudio@studio --values-stdin
  → Configuration saved. Restart Claude Code to apply it.
claude plugin configure estudio@studio
  → gemini_api_key — Chave da Gemini API (optional, sensitive, set)
```

A headless session then called the key test through the server (`claude -p … --allowedTools mcp__plugin_estudio_services__test_key`):

```
{"service":"gemini","ok":false,"reason":"rejected","message":"Gemini API did not accept the key (HTTP 400). …","status":400}
{"service":"elevenlabs","ok":false,"reason":"missing","message":"No ElevenLabs key is set yet. It is pasted in the plugin configuration (/plugin configure)."}
```

The configured key arrived in the server's environment and was sent to Google (HTTP 400 is Google refusing it); the key left unset arrives empty and reads as `missing`.

## 2. The maintainer's real Gemini key

The maintainer typed the key in his own terminal (`read -s`, piped to `claude plugin configure estudio@studio --values-stdin`); it never passed through the agent or a file the agent wrote.

```
test_key gemini
  → {"service":"gemini","ok":true,"reason":"works","message":"The Gemini API key works.","status":200}
narrate provider gemini, voice Charon, the 868-character script of the alignment spike
  → {"ok":true,"provider":"gemini","voice":"Charon",…,"durationSeconds":56.8,"chunks":1,"characters":868,"timings":null,
     "cost":{"usd":0.01278,"basis":"1420 audio tokens (25 per second of audio) at 9 USD per million: Gemini 3.8 Flash TTS list price, …"}}
narrate provider gemini, voice Kore → durationSeconds 56.2, usd 0.012645
```

A narration call succeeds with the key: the path ADR 0009 proposes works end to end in the WSL CLI.

## Where the key is stored [verified]

`grep -l <dummy> -r <config folder>` found the value only in `.credentials.json` (mode `600`), never in `settings.json` or `.claude.json`. On WSL there is no system keychain: the "system credential store" is that plain JSON file, readable by any process of the same user, including a Bash command Claude runs. The key stays out of the model's context, the Estúdio and every Projeto file; it is not hidden from the user's own processes.

## Not verified here

- The masked `/plugin configure` dialog inside an interactive session: this spike wrote the value with `claude plugin configure --values-stdin`, the documented non-interactive path to the same store.
- The Desktop Code tab: the Desktop app does not load plugins in WSL sessions, so its dialog was not tried.
- Native Windows and macOS, where the store may differ: not run.

The isolated configuration folder, which held the real key, was deleted after the spike.
