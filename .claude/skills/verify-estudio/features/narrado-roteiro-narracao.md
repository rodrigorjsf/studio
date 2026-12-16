# Narrado Vídeo: topic, Dossiê, script and Narração

A Narrado Vídeo starts with no recording, at `Ideia`. The Diretor reads the creator's vidIQ outliers (or works without them), brainstorms sourced topics and holds the topic Gate; researches the Dossiê de fontes; writes the script, has the Verificador de fatos judge it, and holds the script Gate; then narrates the approved script stretch by stretch with the Kit's voice through the `services` MCP server, aligns it with the speech model, lets her listen, and locks the Narração. The Vídeo leaves at `Planejamento`.

## Sub-features

- `ideia-outliers` writes `outliers.txt` from her Print or paste and reads it with `ler-outliers`; "não tenho" skips it.
- `ideia-brainstorm` proposes topics, each with two opened sources, filtered by `conferir-temas` against `historico`.
- `ideia-gate` opens the Gate and runs `escolher-tema` on her choice (never automatic).
- `pesquisa-dossie` writes `dossie.json` and moves to `Roteiro` when `dossie` reports only `no-roteiro`.
- `roteiro-verificador` writes `roteiro.md`, runs `dossie` until `pronto`, and hands it to the `verificador-de-fatos` agent; its `duvidas` become questions to her.
- `roteiro-gate` shows script and Dossiê and runs `aprovar-roteiro` (never automatic).
- `narracao` runs `narracao` (which writes `narracao/pendentes.json`), one `narrate` call with `pendentes: true` for every pending stretch, one Bash call that records the cost of every stretch with `gastar-custo` joined by `&&`, `montar-narracao`, `alinhar-narracao`, her listening Gate and `aprovar-narracao`.

## How to get to it (user POV)

- Type `/estudio:novo-video` and name the Projeto and a working name for the Vídeo.
- Type `/estudio:estudio` when `estado` says `continuar-video` for a Vídeo at `Ideia`, `Pesquisa`, `Roteiro` or `Narração`.

## Driving it with verify-estudio

Preconditions:

- A Narrado Projeto with an approved Kit whose `canal.voz` is `kokoro` / `pm_alex` and whose `canal.template` is empty ([projeto-narrado.md](./projeto-narrado.md)).
- The speech model installed (computer check: no `speech-model` in `missing`).
- Web access for the Diretor's `WebSearch` and `WebFetch` (the topic and Dossiê sources).

- **Start and skip the outliers.** Run `verify-estudio turn <run> -- "/estudio:novo-video"`, then answer in one turn: the Projeto, a working name, "não tenho os dados do vidIQ", and the ask for a short pilot ("um vídeo piloto curto, com uns 50 segundos de narração, para eu testar o estúdio"). The transcript shows `estudio.mjs novo-video "." "<projeto>" "<vídeo>"` (no recording) with `status` `Ideia`, then `WebSearch`/`WebFetch` calls and `conferir-temas`. The Diretor ends at the topic Gate with a sourced shortlist.
- **Topic Gate.** Answer with one topic by name. The transcript shows `escolher-tema` with `chosen: true`. `verify-estudio estado <run> tema` shows the Vídeo at `Pesquisa` or later.
- **Research, script and Verificador.** The same or the next turn writes `dossie.json`, `roteiro.md`, runs `dossie` until `pronto: true`, and a `Task`/`Agent` call with `subagent_type` `verificador-de-fatos`. Answer its `duvidas` if the Diretor asks. The Diretor ends at the script Gate with the full script.
- **Script Gate.** Answer `aprovar`. The transcript shows `aprovar-roteiro` with `approved: true`; `estado` shows `Narração`.
- **Narração.** The next turn (background, long timeout) shows `narracao` (it writes `narracao/pendentes.json`), then one `mcp__plugin_estudio_services__narrate` call with `"provider": "kokoro"`, `"voice": "pm_alex"`, `"pendentes": true`, an absolute `folder` ending `/narracao` and no `text` or `fileName`, then one Bash call that records the cost of every stretch with `gastar-custo` (`usd` 0) joined by `&&` and runs `montar-narracao`, then `alinhar-narracao` with `pronto: true`. A single `narrate` call with `text` and `fileName` appears only when she asks for a stretch again. The Diretor ends at her listening Gate with the length of `narracao/narracao.wav`.
- **Lock.** Answer `aprovar`. The transcript shows `aprovar-narracao` with `approved: true`. `estado` shows `Planejamento` with `ingest.transcricao: true`; `transcricao/palavras.json` exists with the first word at `s: 0`.
- **Proof.** ffprobe `narracao/narracao.wav`; its duration is the pilot's (about 45 to 60 s). `narracao/narracao.json` records the voice as `{"provedor": "kokoro", "voz": "pm_alex"}` under `voz`.

## Gotchas

- Without a measured template nothing bounds the script length: say the pilot length explicitly in the creator's message, or the Diretor may write a long script and the run blows its time budget.
- The topic Gate and the script Gate are never approved on her behalf, whatever the Autonomia; `alta` only auto-approves the Narração's listening Gate.
- `narrate` refuses a locked folder (`locked`); a re-take after the lock is impossible by design.
- The speech model often mishears names and numbers (`diferencas`): that is what she listens for, not a failure.
- The studio writes every number of the script in words before Kokoro reads it, and `narrate` lists in `numbersLeftAsDigits` the few it could not read with confidence. The earlier voice (before ADR 0013) read units letter by letter ("km"); a drive on Kokoro has not shown whether it does, so a script that spells units out is the safe input.
- Since #138 (spec #120) the Narração is one `narrate` call; run `t138-narracao-after` shows exactly that, and runs before it, such as `t124-narrado`, made one call per stretch.
- Fixed product bug (run `20261201-134834`, turn 09): a year spelled out in the script ("mil novecentos e noventa e nove") was heard by the speech model as "1999", so `alinhar-narracao` reported `skipped-words` and refused the lock. Since c6ff102 the alignment matches spelled-out numbers and units with the digits the model writes (`scripts/lib/fala-escrita.mjs`); a new run should lock such a script without the digits detour. A `skipped-words` on a number now is a new bug.
- The Verificador often runs as a background persona: the turn then emits two `result` events (the Diretor's "o Verificador está conferindo" and, after the persona ends, the real answer). `turns/NN.json` keeps the last one.
