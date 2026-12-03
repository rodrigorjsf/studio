---
title: Research — local, free pt-BR TTS engines
type: source
updated: 2026-12-02
sources: [../../raw/research/tts-local-pt-br/report.md]
---

# Research — local, free pt-BR TTS engines

Desk survey of open text-to-speech engines that narrate Brazilian Portuguese locally, for free and under a licence that allows a monetized channel and installation by an MIT plugin as a separate process ([report](../../raw/research/tts-local-pt-br/report.md), 2026-12-02). Nothing was installed or heard; every quality figure is the publisher's.

## Key claims

- **Shortlist** for a bake-off, all with permissive weights [verified]:
  - Chatterbox Multilingual pt-BR finetune (MIT);
  - Qwen3-TTS 12Hz (Apache-2.0);
  - NVIDIA Magpie 357M (NVIDIA Open Model License);
  - Libra-TTS (Apache-2.0, two weeks old);
  - Kitten TTS 2 mini;
  - Supertonic 3;
  - Kokoro-82M (Apache-2.0, three pt-BR voices).
- **Ruled out:** about 25 engines, for a non-commercial licence or no Portuguese. Examples: OmniVoice, Fish, Voxtral, MMS, CosyVoice, Dia [verified].
- **No word timestamps:** no candidate documents word timing for Portuguese synthesis, so the speech-model aligner (ADR 0012) stays necessary [verified absence].
- **Hidden GPL dependency:** espeak-ng (GPL-3.0) sits under Piper, Kokoro and Kitten. Running it as a separate process is the legal handling the plugin already uses for Piper [verified; not legal advice].
- **No pt-BR quality figures:** no engine publishes a pt-BR-specific MOS. The only Portuguese numbers are the publishers' own WER and CER, which mix pt-BR and pt-PT.

What it left open was the listening, which the [bake-off](tts-local-pt-br-bakeoff.md) settled.
