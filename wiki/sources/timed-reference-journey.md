---
title: Timed reference journey — how much of a Vídeo is the conversation
type: source
updated: 2026-12-24
sources: [../../raw/research/timed-reference-journey/report.md, ../../raw/research/timed-reference-journey/gravado.json, ../../raw/research/timed-reference-journey/narrado.json]
---

# Timed reference journey — how much of a Vídeo is the conversation

Spec #120, ticket #124, measured on 2026-12-15 on the maintainer's computer ([report](../../raw/research/timed-reference-journey/report.md), data in [gravado.json](../../raw/research/timed-reference-journey/gravado.json) and [narrado.json](../../raw/research/timed-reference-journey/narrado.json)). One Gravado Vídeo (a 56 s recording) and one Narrado Vídeo (a 280-word script, a 1:43 Narração) were driven from `/estudio:estudio` to Arquivado through the real plugin with `verify-estudio`, keyless, and timed per phase by `scripts/journey-timing.mjs`: wall time split into model and orchestration and command time, with the tool calls and model turns of each phase. It is the number that says whether later tickets of the programme should cut commands or cut conversation.

## Key claims

| | Gravado | Narrado |
|---|---|---|
| Wall time over the creator turns | 26:31 | 108:07 |
| Model and orchestration | 21:09 (80%) | 43:08 (40%) |
| Commands | 5:22 (20%) | 61:48 (57%) |
| Web search and fetch | 0:00 | 3:12 (3%) |
| Tool calls, model turns | 296, 211 | 591, 407 |

- A Gravado Vídeo is four fifths conversation; the commands the programme targets (Remotion renders and stills 2:28, `qc` and `prova` 0:21, the template typecheck 0:11, the 56 s transcription 0:08) are 12% of its wall [verified].
- The slowest Gravado phases are Quadros (10:28, 86 model turns, the Plano reviews and the Gate included), v01 build (5:13) and Críticos (2:35); the ingest took 42 `Read` calls on frames in 11 model turns for 56 s of recording [verified].
- 44:35 of the Narrado Vídeo's 61:48 of command time sit in the archive sourcing (53:42 wall): Wikimedia Commons answered HTTP 429 with `Retry-After: 600` after about 35 minutes and the persona waited in `sleep` loops (issue #203, closed on 2026-12-24: the Pesquisador de arquivo of spec #113 replaced that path). Without that phase the Narrado wall is 54:25 and 63% of it model and orchestration [verified].
- The Narrado Críticos loop (three internal rounds, 24:09, 247 tool calls) is the second largest cost, and a model cost: 56% model and orchestration [verified].
- One journey of each kind is one sample, a short script floors the narration and render phases, and the creator's answers were front-loaded; read the shares as orders of magnitude [verified].

Pages: [plugin architecture](../concepts/plugin-architecture.md) (the benchmark and the programme's instruments), [overview](../overview.md).
