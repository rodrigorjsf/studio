# Narrado Vídeo: topic, Dossiê, script and Narração

A Narrado Vídeo starts with no recording, at `Ideia`. The Diretor reads the creator's vidIQ outliers (or works without them), brainstorms sourced topics and holds the topic Gate; researches the Dossiê de fontes; writes the script, has the Verificador de fatos judge it, and holds the script Gate; then narrates the approved script stretch by stretch with the Kit's voice through the `services` MCP server, aligns it with the speech model, lets her listen, and locks the Narração. The Vídeo leaves at `Planejamento`.

## Sub-features

- `ideia-outliers` writes `outliers.txt` from her Print or paste and reads it with `ler-outliers`; "não tenho" skips it.
- `ideia-brainstorm` proposes topics, each with two opened sources, filtered by `conferir-temas` against `historico`.
- `ideia-gate` opens the Gate and runs `escolher-tema` on her choice (never automatic).
- `pesquisa-dossie` writes `dossie.json` and moves to `Roteiro` when `dossie` reports only `no-roteiro`.
- `roteiro-verificador` writes `roteiro.md`, runs `dossie` until `pronto`, and hands it to the `verificador-de-fatos` agent; its `duvidas` become questions to her.
- `roteiro-gate` shows script and Dossiê and runs `aprovar-roteiro` (never automatic).
- `narracao` runs `narracao`, one `narrate` call per stretch, `gastar-custo` per call, `montar-narracao`, `alinhar-narracao`, her listening Gate and `aprovar-narracao`.

## How to get to it (user POV)

- Type `/estudio:novo-video` and name the Projeto and a working name for the Vídeo.
- Type `/estudio:estudio` when `estado` says `continuar-video` for a Vídeo at `Ideia`, `Pesquisa`, `Roteiro` or `Narração`.

## Driving it with verify-estudio

Preconditions:

- A Narrado Projeto with an approved Kit whose `canal.voz` is `piper` / `pt_BR-cadu-medium` and whose `canal.template` is empty ([projeto-narrado.md](./projeto-narrado.md)).
- The speech model installed (computer check: no `speech-model` in `missing`).
- Web access for the Diretor's `WebSearch` and `WebFetch` (the topic and Dossiê sources).

- **Start and skip the outliers.** Run `verify-estudio turn <run> -- "/estudio:novo-video"`, then answer in one turn: the Projeto, a working name, "não tenho os dados do vidIQ", and the ask for a short pilot ("um vídeo piloto curto, com uns 50 segundos de narração, para eu testar o estúdio"). The transcript shows `estudio.mjs novo-video "." "<projeto>" "<vídeo>"` (no recording) with `status` `Ideia`, then `WebSearch`/`WebFetch` calls and `conferir-temas`. The Diretor ends at the topic Gate with a sourced shortlist.
- **Topic Gate.** Answer with one topic by name. The transcript shows `escolher-tema` with `chosen: true`. `verify-estudio estado <run> tema` shows the Vídeo at `Pesquisa` or later.
- **Research, script and Verificador.** The same or the next turn writes `dossie.json`, `roteiro.md`, runs `dossie` until `pronto: true`, and a `Task`/`Agent` call with `subagent_type` `verificador-de-fatos`. Answer its `duvidas` if the Diretor asks. The Diretor ends at the script Gate with the full script.
- **Script Gate.** Answer `aprovar`. The transcript shows `aprovar-roteiro` with `approved: true`; `estado` shows `Narração`.
- **Narração.** The next turn (background, long timeout) shows `narracao`, one `mcp__plugin_estudio_services__narrate` call per stretch with `"provider": "piper"` and an absolute `folder` ending `/narracao`, a `gastar-custo` per call (`usd` 0), `montar-narracao` and `alinhar-narracao` with `pronto: true`. The Diretor ends at her listening Gate with the length of `narracao/narracao.wav`.
- **Lock.** Answer `aprovar`. The transcript shows `aprovar-narracao` with `approved: true`. `estado` shows `Planejamento` with `ingest.transcricao: true`; `transcricao/palavras.json` exists with the first word at `s: 0`.
- **Proof.** ffprobe `narracao/narracao.wav`; its duration is the pilot's (about 45 to 60 s). `narracao/narracao.json` records the voice `piper`.

## Gotchas

- Without a measured template nothing bounds the script length: say the pilot length explicitly in the creator's message, or the Diretor may write a long script and the run blows its time budget.
- The topic Gate and the script Gate are never approved on her behalf, whatever the Autonomia; `alta` only auto-approves the Narração's listening Gate.
- `narrate` refuses a locked folder (`locked`); a re-take after the lock is impossible by design.
- The speech model often mishears names and numbers (`diferencas`): that is what she listens for, not a failure.
- Piper reads units letter by letter ("km"); the script must spell them out.
- Product bug seen on 2026-12-01 (run `20261201-134834`, turn 09): a year spelled out in the script ("mil novecentos e noventa e nove") is heard by the speech model as "1999", so `alinhar-narracao` reports `skipped-words` and `pronto: false`, and the lock is refused although the voice read every word (Vosk heard them all). The Diretor saved a Rascunho de issue and proposed writing years as digits, which costs a script re-approval and a second Verificador pass. Until it is fixed, expect that detour on any script with spelled-out numbers.
- The Verificador often runs as a background persona: the turn then emits two `result` events (the Diretor's "o Verificador está conferindo" and, after the persona ends, the real answer). `turns/NN.json` keeps the last one.
