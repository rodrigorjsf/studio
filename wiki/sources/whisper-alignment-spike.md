---
title: Spike — whisper alignment of a known script, per voice
type: source
updated: 2026-11-30
sources: [../../raw/research/canal-dark/notes/whisper-alignment-spike.md, ../../raw/research/canal-dark/alignment-spike/roteiro.txt]
---

# Spike — whisper alignment of a known script, per voice

Ticket #58, measured on 2026-11-30 on CPU ([note](../../raw/research/canal-dark/notes/whisper-alignment-spike.md), data in [alignment-spike/](../../raw/research/canal-dark/alignment-spike/)). A 140-word history script read by six voices: three Microsoft neural pt-BR voices through `edge-tts` (Azure's voices, whose word boundaries served as the reference), Piper `pt_BR-cadu-medium`, and Gemini Charon and Kore through the plugin's `narrate` tool.

## Key claims

- faster-whisper `large-v3-turbo` matched to the script: median start error 25–34 ms, p90 under 0.1 s against the synthesizer's boundaries; WER 4–7 %, the errors being proper names (Rostron in 6 of 6 voices, Carpathia in 5) and number formatting [verified].
- Vosk `vosk-model-small-pt-0.3` agrees with whisper within 0.5 s on 100 % of content words (three letters or more) in all six voices, and disagrees beyond 0.5 s on 80–100 % of them on a mismatched or 1 s shifted take [verified].
- The small Vosk model hears no proper name and no number of the script, so it checks the clock around a Palavra-gatilho, not the word [verified].
- Not measured: Chirp 3 HD, ElevenLabs, the plugin's own Azure path, multi-chunk 25-minute narrations; Vosk's licences unread [unverified].

Decision (maintainer): whisper matched to the script is the single timing source; Vosk checks the neighbourhood of each trigger within 0.5 s, inconclusive when no neighbour is heard by both. ADR 0012 amended. Pages: [narration TTS](../concepts/narration-tts.md), [output verification](../concepts/output-verification.md).
