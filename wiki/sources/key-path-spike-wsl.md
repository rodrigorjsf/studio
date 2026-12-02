---
title: Spike — a sensitive plugin key reaches the local MCP server (WSL CLI)
type: source
updated: 2026-11-30
sources: [../../raw/research/canal-dark/notes/key-path-spike-wsl.md]
---

# Spike — a sensitive plugin key reaches the local MCP server (WSL CLI)

Ticket #52, run on 2026-11-30 with Claude Code CLI 2.1.332 and the plugin at `bffe6d3`, in an isolated configuration folder ([note](../../raw/research/canal-dark/notes/key-path-spike-wsl.md)).

## Key claims

- A `sensitive` `userConfig` value written with `claude plugin configure estudio@studio --values-stdin` reaches the `services` MCP server's `env`: a dummy Gemini key came back `rejected` (HTTP 400 from Google), an unset ElevenLabs key `missing` [verified].
- With the maintainer's real Gemini key, `test_key` answered `works` (HTTP 200) and `narrate` produced two Gemini narrations of about 56 s for US$0.026 together [verified].
- On WSL the key is stored in plain `.credentials.json` (mode 600) in the Claude Code configuration folder, not in `settings.json`: no keychain, readable by any process of the same user [verified].
- Unverified: the masked `/plugin configure` dialog itself, the Desktop Code tab, native Windows and macOS.

Outcome: ADR 0009 accepted. Pages: [narration TTS](../concepts/narration-tts.md), [plugin architecture](../concepts/plugin-architecture.md).
