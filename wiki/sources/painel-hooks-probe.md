---
title: Painel hooks spike — where the plugin's hooks fire, and the events they receive
type: source
updated: 2026-12-20
sources: [../../raw/research/painel-hooks/notes.md, ../../raw/research/painel-hooks/custo.json, ../../raw/research/painel-hooks/custo-sessao.jsonl]
---

# Painel hooks spike — where the plugin's hooks fire, and the events they receive

Spec #176, ticket #190, run on 2026-12-20 with Claude Code 2.1.353 on the maintainer's computer ([note](../../raw/research/painel-hooks/notes.md)). A throwaway plugin named `estudio`, with a hook on every event the Painel may need, was driven through the binary the desktop app runs in WSL (started the way the app starts it), through the app's `claude.exe` on Windows (with Git Bash and without it) and through the CLI in WSL. Its events are the fixtures in `tests/painel-eventos/`. ADR 0018 is `accepted` after it.

## Key claims

- The plugin's hooks fire on the three surfaces, as `async` command hooks with the studio's own Node; a persona reports `estudio:<persona>` and an `agent_id`, the main thread (the Diretor) reports neither; the call that starts a persona carries its prompt, which names the Vídeo [verified].
- With the studio's Node missing, every hook exits 0 with nothing printed and no event is logged, on all three surfaces and with the real plugin's own hooks [verified].
- A turn can end while a persona runs and its stop event lists it. A permission request and a question to her (a permission request of `AskUserQuestion`) send `PermissionRequest` and, six seconds later, `Notification`; a denied request sends no tool result; an interrupted turn sends `Interrupt` and no `Stop` [verified].
- Events carry no time and can arrive out of order (6 swapped pairs in 243 events in WSL, 3 in 156 on Windows); the last `Stop` of a session that closes at once can be cancelled [verified].
- One reporter call costs the studio's Node about 27 ms of CPU and 27 ms of wall (22 ms CPU just to start and leave), against 1 ms for a shell test; Claude Code's own wait per hook is about 1 ms in WSL and 25 ms on Windows [verified, one computer].
- A WSL session of the desktop app loads the plugins enabled in the WSL configuration, not Windows' [verified]; a Windows browser reaches a page served on `127.0.0.1` in WSL under NAT [verified].
- Not checked: a Mac, the app's own window, several sessions side by side [unverified].

> **Contradiction:** "the Desktop app does not load plugins in WSL sessions" ([developer guide](../../docs/developer-guide.md) until 2026-12-20, [key path spike](key-path-spike-wsl.md)) vs a WSL session of the app that lists the skills and tools of the plugins enabled in WSL (this spike). The earlier failure was not reproduced.

Related: [plugin architecture](../concepts/plugin-architecture.md), [grilling record](grilling-channel-strategy-and-painel-2026-12-14.md).
