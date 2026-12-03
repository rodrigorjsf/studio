---
title: Bake-off — local pt-BR TTS, blind listening and ONNX
type: source
updated: 2026-12-02
sources: [../../raw/research/tts-local-pt-br/bakeoff/README.md, ../../raw/research/tts-local-pt-br/bakeoff/onnx.md, ../../raw/research/tts-local-pt-br/bakeoff/after-verdict/key.json]
---

# Bake-off — local pt-BR TTS, blind listening and ONNX

Measured on 2026-12-02 on the maintainer's computer (WSL2, 12 threads, 7.7 GB, RTX 3060) ([README](../../raw/research/tts-local-pt-br/bakeoff/README.md), [ONNX note](../../raw/research/tts-local-pt-br/bakeoff/onnx.md)). The voices read spike #58's 140-word Titanic script, which is dense in names, dates and quantities:

- eight local voices from the [survey](tts-local-pt-br-survey.md)'s shortlist, plus the plugin's Piper voice;
- every sample loudness-matched to -16 LUFS and blinded by letter;
- each scored by faster-whisper `small` and `large-v3-turbo` against the script.

The maintainer listened to the Gemini voices `Kore` and `Charon` first, as the paid reference, then rated the blind samples.

## Key claims

**The listening verdict** [verified: maintainer's ratings, 1–5]:
- Gemini `Kore` and `Charon` were rated "ótimos".
- Kokoro-82M `pm_alex` scored 3, with the note "falls short reading numbers".
- Every other voice scored 1:
  - Piper `pt_BR-cadu-medium`, the plugin's offline voice;
  - Kokoro `pf_dora`;
  - Qwen3-TTS 1.7B, both clone and VoiceDesign;
  - Chatterbox pt-BR, clone;
  - Magpie 357M, with digits and with numbers spelled out.

**Numbers** [verified]: Kokoro `pm_alex` reading the script with every number spelled out by hand was rated **4, publishable**. Its WER (turbo, CPU) was 0.050, against 0.064 with digits and 0.057 for both Gemini voices.

**Engine-specific findings** [verified]:
- Magpie silently drops every digit in Portuguese.
- Qwen3-TTS 1.7B runs about 4× slower than real time even on the card.

**How much the WER can be trusted:** differences below about 0.04 between samples mean nothing, because number formatting alone costs about 0.03. Whisper also sometimes invents a tail at the end of a file.

**Kokoro without PyTorch** ([ONNX note](../../raw/research/tts-local-pt-br/bakeoff/onnx.md)) [verified]:

- **Same output:**
  - the fp32 `kokoro-v1.0.onnx` predicts the same frames as PyTorch, and the take lasts the same 55.98 s;
  - CPU RTF 0.26 (0.244 with 8–12 threads), 900 MiB peak RAM;
  - a 152 MiB runtime plus a 325.5 MB model and a 0.5 MB `pm_alex` vector.
- **Not worth it:**
  - onnxruntime on CUDA was no faster than the CPU;
  - int8 was slower and misheard more words.
- **Two pt-BR defects in the `kokoro-onnx` package:**
  - its own G2P emits tokens the model was not trained on;
  - it adds pauses after punctuation.
  
  The recipe bypasses the package: misaki's 11-pair phoneme map, chunks of at most 400 characters cut at sentence ends.
- **The GPL boundary:**
  - phonemizer loads espeak-ng (GPL-3.0) inside its own process;
  - running phonemizer's `phonemize` program as a separate process gives identical phonemes, which keeps the separation Piper has.
- **Windows (native, no admin):** works.
  - The phonemizer child process needs `PYTHONUTF8=1`.
  - Paths over 230 characters fail with a visible error.
- **macOS:** onnxruntime resolves only to 1.23.2 there, and Kokoro was not tried with that version [unverified].

**The pivot this led to:** the decision to replace Piper with Kokoro `pm_alex` is in [narration TTS](../concepts/narration-tts.md) (spec #93).
