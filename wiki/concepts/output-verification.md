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
- The QC técnico ([plugin architecture](plugin-architecture.md)) probes the render against the Master (duration, resolution, frame rate, one audio track, loudness, black and frozen frames) with `qc`, and since ticket #65 proves it with `prova`: the Pacote de provas of a Gravado Vídeo holds the render's speech against the Master's transcript, absolute loudness, clipping, long silences and one frame per Plano scene in a contact sheet (`plugin/estudio/scripts/lib/prova.mjs`, `tests/prova.test.mjs`). A check that cannot run is `inconclusive`, and `abrir-revisao` and `entregar` refuse a render with no current, passing Pacote. Since ticket #68 a second opinion joins the Pacote as its `second-opinion` check: Gemini watches the whole MP4 when the Kit turns it on and a key exists, a Claude Crítico that did not build the Vídeo gives it otherwise (`plugin/estudio/mcp/video-review.mjs`, `plugin/estudio/scripts/lib/segunda-opiniao.mjs`, `tests/mcp-review-video.test.mjs`, `tests/segunda-opiniao.test.mjs`). Not built yet: the Narrado references (the approved script, the shot list) and the insert-sync check. Its instrument is decided: Vosk (`vosk-model-small-pt-0.3`), independent of the whisper pass that places the inserts, checks the clock on the content words around each Palavra-gatilho within 0.5 s, and is inconclusive when none is heard by both ([alignment spike](../sources/whisper-alignment-spike.md), ADR 0012).
- Decided (built for Gravado in ticket #65): every render of either Projeto kind is watched and heard into a Pacote de provas, with Gemini as a second opinion when keyed ([Narrado grilling](../sources/grilling-canal-dark-narrado-2026-11-30.md), ADR 0012).
