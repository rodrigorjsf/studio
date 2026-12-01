---
title: Canal dark production
type: concept
updated: 2026-11-30
sources: [../sources/canal-dark-research.md, ../../raw/research/canal-dark/report.md, ../sources/grilling-canal-dark-narrado-2026-11-30.md]
---

# Canal dark production

A "canal dark" is a faceless YouTube channel whose videos are narration plus edited visuals, with no recording of the creator. In the plugin it would be one Projeto per channel, with no Original: the narration render becomes the locked audio layer, and word timings come from TTS timestamps or the local aligner. Not built; research only ([source](../sources/canal-dark-research.md)).

## Measured template (history-tragedy niche)

From three outliers, two niches ([exemplar dissection](../../raw/research/canal-dark/notes/exemplar-dissection.md)) [verified]:

- 25–30 min, 110–120 WPM, 18k–22k TTS characters.
- Cold open 60–75 s, thesis by ~1:15; a "detalhe" re-hook every 3–8 min; 10-beat arc closing on the opening image.
- 8–10 shots per minute; AI clips 35–60%, archival photos and maps 18–42%, caps text cards 10–18%; no burned-in narration subtitles.
- Continuous music bed, −15 to −16 LUFS delivered; CTA only at the end.
- Title `A TRAGÉDIA DE <LUGAR>: <consequência>`; text-free AI thumbnail with a person in peril.

The template is per niche: the reusable asset is the dissection procedure, run on the target niche's outliers when the Projeto is set up.

## Stages the mode would add before the Plano

Ideation (outlier and demand signals, history dedupe) → research packet with sources → script against the template → narration (TTS, see [narration TTS](narration-tts.md)) → alignment → shot list tied to script beats → asset sourcing (free first, AI second, [licence ledger](licence-ledger.md)) → the existing Remotion build, Críticos and Entrega → packaging (title variants, thumbnail, description with sources and credits, "AI use" flag).

## Policy as pipeline checks

YouTube's monetization policy page now has four sections: Generic or Repetitive, Reused, Unsatisfying or Off-putting, AI Personas on Sensitive Topics [verified]. The research turns them into checks [unverified: thresholds are proposals]: R-ORIG (cited research, no competitor transcript as input), R-VAR (template distance against the channel's history, distinct focus per episode), R-NARR (arc, every shot tied to a beat, context for tragedy), R-PERS (no AI expert persona on health, legal, finance, politics), R-VIS (visual variety per minute). Realistic depictions of real events need the Studio "AI use" disclosure [verified].

## Built so far

A canal dark is created as a Narrado Projeto whose Kit holds the channel block ([brand kit](brand-kit-per-front.md), ticket #53); the Grilling measures the channel's template from 2–3 reference links, downloaded for the measurement only and deleted afterwards ([plugin architecture](plugin-architecture.md), ticket #59); the Grilling guides her through the service keys, tests each one and has her choose the narration voice by ear from the same excerpt read by every candidate voice, the offline voice included when she has no key ([narration TTS](narration-tts.md), ticket #71) ([plugin architecture](plugin-architecture.md), ticket #57); a Narrado Vídeo starts with no recording at `Ideia` and moves `Ideia → Pesquisa → Roteiro → Narração → Planejamento` ([plugin architecture](plugin-architecture.md), ticket #54); the Pesquisa and Roteiro stages write a Dossiê de fontes and a script that the Verificador de fatos judges and she approves at one Gate, which moves the Vídeo to Narração ([plugin architecture](plugin-architecture.md), ticket #61); once she posts a Vídeo of either kind she gives its link and it moves to `Publicado`, she can paste its performance, and `historico` reads the channel's history for the brainstorm ([plugin architecture](plugin-architecture.md), ticket #55); the Ideia stage reads the vidIQ outliers she pastes (a Print, text or CSV), shows what it read for her confirmation, brainstorms topics that come with sources and are checked against the channel's history, and moves the Vídeo to Pesquisa when she chooses one at the topic Gate ([plugin architecture](plugin-architecture.md), ticket #60); every third-party asset is recorded in the Projeto's Registro de licenças, which refuses a licence that forbids commercial use or hotlinks and generates a Vídeo's credits block, the free-licence and archive sources are searched in a fixed order, and music comes from her own folder by mood ([licence ledger](licence-ledger.md), ticket #63); its AI images come from the Gemini API through the local server, each paid call is held to the Kit's cost ceilings by a ledger in dollars with a stop at about 20% over the approved estimate, and a price table older than three months is reported as approximate ([plugin architecture](plugin-architecture.md), ticket #64); every render of a Gravado Vídeo is proved before her review opens and before the Entrega: its speech against the Master's transcript, its loudness, clipping, silences and one frame per Plano scene, written as a Pacote de provas where a check that could not run is inconclusive ([plugin architecture](plugin-architecture.md), ticket #65); the approved script is narrated stretch by stretch with the Kit's voice through the local server, she listens, any stretch can be narrated again before the Narração locks, and the lock records the word timings, matched to the script, as the Palavras-gatilho and moves the Vídeo to Planejamento ([plugin architecture](plugin-architecture.md), ticket #62); the Plano is a shot list that covers the locked Narração with every shot on a word of it, the Narração and the music bed are pre-mixed into one file at the Kit's loudness, the 16:9 picture is rendered in muted parts joined with that file without re-encoding, and the QC técnico and the Entrega judge it against the Narração ([plugin architecture](plugin-architecture.md), ticket #66); the Narrado Vídeo's render is proved against its approved script, its Narração and its shot list, with each insert checked against its word by Vosk (a recognizer other than the one that timed the Narração), which the Preparação installs with its Portuguese model ([plugin architecture](plugin-architecture.md), tickets #67 and #77); the Entrega of a long Vídeo carries the Folha de publicação she applies in YouTube Studio (three titles, a description with sources, credits and chapters, three text-free thumbnails judged by the Guardião da marca, the "AI use" reminder) together with its Shorts and their Texto do post ([plugin architecture](plugin-architecture.md), ticket #70); each topic's three Shorts are Vídeos of their own cut from a stretch of the locked Narração (45 to 60 seconds, a hook line narrated before a stretch that does not stand alone), recomposed in 9:16 with their text inside the Área livre and proved like any render ([plugin architecture](plugin-architecture.md), ticket #69); the other stages are later tickets of spec #48.

## Decisions

The open questions were settled in the [Narrado grilling](../sources/grilling-canal-dark-narrado-2026-11-30.md): a canal dark is a **Narrado** Projeto (ADR 0010), scripts rest on a Dossiê de fontes (ADR 0011), every render is watched and heard (ADR 0012), keys enter through the plugin configuration (ADR 0009).
