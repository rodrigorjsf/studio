---
title: Output verification
type: concept
updated: 2026-11-30
sources: [../sources/canal-dark-research.md, ../../raw/research/canal-dark/notes/lauren-tan-verification.md]
---

# Output verification

The maintainer asked (2026-11-30) that the plugin apply Lauren Tan's validation ideas: prove a Vídeo works and is correct by watching and listening to the rendered file before calling it ready ([source](../sources/canal-dark-research.md)).

- Principle "Prove It Works": "Every task output must be verified by checking the real thing directly — not by inferring from proxies, self-reports, or \"it compiles.\"" [verified]
- Practices: state the finish condition up front; show evidence; report a check that could not run as "inconclusive"; "a check you've never seen fail proves nothing"; "the agent that judges a change is never the one that wrote it" [verified].
- Her rendered-video rule checks one frame per slide at viewing size and measures each hold from the file's frames [verified]; it is silent, so audio checks are inference: transcribe the render and diff it against the approved script, loudness and peaks, silences, A/V sync at anchors [unverified].
- Limit: verification proves correct, not good; taste stays with the Criadora [verified, talk].
- Today the QC técnico ([plugin architecture](plugin-architecture.md)) only probes the render against the Master (duration, resolution, frame rate, one audio track, loudness, black and frozen frames); it neither looks at frames nor transcribes the render.
- Decided: every render of either Projeto kind is watched and heard into a Pacote de provas, with Gemini as a second opinion when keyed ([Narrado grilling](../sources/grilling-canal-dark-narrado-2026-11-30.md), ADR 0012).
