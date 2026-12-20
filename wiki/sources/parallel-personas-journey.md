---
title: Parallel personas journey — from an approved Plano to the first version, with the waiting time measured
type: source
updated: 2026-12-20
sources: [../../raw/research/parallel-personas-journey/report.md, ../../raw/research/parallel-personas-journey/t189-a.json, ../../raw/research/parallel-personas-journey/t189-d.json]
---

# Parallel personas journey — from an approved Plano to the first version, with the waiting time measured

Spec #175, ticket #189, measured on 2026-12-20 on the maintainer's computer ([report](../../raw/research/parallel-personas-journey/report.md), data in [t189-a.json](../../raw/research/parallel-personas-journey/t189-a.json) and [t189-d.json](../../raw/research/parallel-personas-journey/t189-d.json)). A Narrado Vídeo of 25 s was driven from its approved Plano to its first version through the real plugin with `verify-estudio`, keyless, with the creator talking to the Diretor while personas worked, and timed by `scripts/journey-parallel-steps.mjs`: each step's start, end and duration, the time that passed, and the time saved, which is the sum of the steps minus the time that passed, an estimate of the old order and not a second journey.

## Key claims

- In the run from the approved Plano with the real archive search (`t189-a`), the archive search (49:39, two rounds) ran together with the audio mix and the packaging (2:18), and 2:03 were saved; the first version was ready at 69:48 [verified].
- The Shorts' scripts and the thumbnails were not made during the build in three runs, whatever the skill text said: the Diretor said it had decided on its own that three Shorts made no sense for a 25 s Vídeo. `estado` now tells a long Narrado Vídeo being built how many Shorts are missing (`curtosFaltando`), and the fourth run wrote them in its second minute [verified].
- With the Shorts, the packaging and the build running together (`t189-d`), everything was ready at 19:01 where one step after the other would take 42:39: 23:37 saved, an upper bound, since a step's duration holds the waits inside it [verified].
- No two renders overlapped and nothing was paid, in any run; the AI images were never driven, because a keyless run has no key and no cost Gate [verified; images UNVERIFIED].
- The journey also showed a Plano that asks for one photograph in two shots costing a second round of archive search (29 minutes), and a Quadro's Kit change that never reaches the render; both are reported, not fixed [verified].

Pages: [plugin architecture](../concepts/plugin-architecture.md) (the order of the build), [canal dark production](../concepts/canal-dark-production.md), [overview](../overview.md).
