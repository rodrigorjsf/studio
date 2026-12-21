# Painel hooks spike

Whether the plugin's hooks fire where the Criadora works, what a persona, a question to her, a permission request and an interrupted turn send them, and what one reporter call costs. Run on 2026-12-20 for spec #176, ticket #190.

- [notes.md](notes.md) holds the surfaces checked and not checked, the commands, the findings, the machine and the cost per call.
- [custo.json](custo.json) is the output of the per-call cost measure, `node scripts/painel-sonda/custo.mjs micro`.
- [custo-sessao.jsonl](custo-sessao.jsonl) is the cost read from Claude Code's debug log of three sessions of 20 tool calls, `node scripts/painel-sonda/custo.mjs sessao`.

The real events, with private content removed, are the fixtures in [tests/painel-eventos](../../../tests/painel-eventos/); the note on recording them again is in that folder.
