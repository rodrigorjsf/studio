---
title: Narration TTS
type: concept
updated: 2026-12-05
sources: [../sources/canal-dark-research.md, ../sources/tts-local-pt-br-survey.md, ../sources/tts-local-pt-br-bakeoff.md, ../sources/concat-research.md, ../../raw/research/canal-dark/notes/tts-providers-pt-br.md, ../../raw/research/canal-dark/notes/google-ai-pro-plan.md]
---

# Narration TTS

AI text-to-speech narration in Brazilian Portuguese for [canal dark](canal-dark-production.md) Vídeos, offered in three tiers plus a free offline voice that needs no key. Costs are per 20k–25k-character video, a ceiling for the measured 18k–22k template. On 2026-12-02 the maintainer heard the two Gemini voices ("ótimos") and, blind, eight local voices ([bake-off](../sources/tts-local-pt-br-bakeoff.md)); Chirp 3 HD, Azure and ElevenLabs are still unheard in pt-BR [unverified naturalness].

| Tier | Primary | Cost per video | Timing |
|---|---|---|---|
| Free | Google Chirp 3 HD, 1M chars/month free [verified]; alt. Azure F0 0.5M Neural chars/month [verified] | $0 | Azure native; others need the aligner |
| Moderate | Gemini 3.8 Flash TTS via API key [verified] | $0.27–0.34, $0.55–0.68 from 2027-01-01 | aligner |
| Premium | ElevenLabs `eleven_multilingual_v2` [verified plans] | ~$1.60–2.00; Creator $22 ≈ 5–6 videos/month | character timestamps |

- **Free local voice (decided 2026-12-02, spec #93; `narrate` speaks it since ticket #97 and writes the numbers in words first since ticket #98):** Kokoro-82M `pm_alex` replaced Piper as the offline voice. It was the only local voice rated usable in the blind bake-off: 3 of 5 with digits, and **4 of 5, publishable** with numbers spelled out (WER 0.050 against 0.057 for Gemini). It runs on onnxruntime without PyTorch (152 MiB runtime, 325.5 MB model, CPU RTF about 0.26, so about 6.5 min per 25-minute Narração), and espeak-ng gives the phonemes as a separate GPL process. A pt-BR number-to-words step runs before Kokoro only; the paid voices keep reading digits, which they read well. Qwen3-TTS, Chatterbox pt-BR, Magpie and Kokoro `pf_dora` were rated 1 of 5 [verified: listening and measurement]. Concat's own Kokoro build adds nothing to this ([Concat research](../sources/concat-research.md)).
- **Piper, the earlier offline voice (retired 2026-12-04, spec #93, ticket #100, [ADR 0013](../../docs/adr/0013-free-offline-voice-is-kokoro-on-onnxruntime.md)):** the CC0 voice `pt_BR-cadu-medium` ran through the GPL-3 `piper-tts` engine as a separate process. It was rated 1 of 5 by ear and removed from the plugin: the installer, the mirror script, the vendor-list and host-list entries, the third-party notice and the synthesis code are gone, `narrate` refuses it with the reason `retired`, and the `voz` step uninstalls it from a plugin data folder that holds it. A Mac is the exception (2026-12-05, spec #93 review): no Mac run of Kokoro was recorded, so as the spec asks, a Mac keeps Piper as its offline voice: the shell `voz` step installs and keeps it on Darwin, `narrate` speaks with it and `estado` does not flag it there (`plugin/estudio/scripts/lib/kit.mjs` `MAC_KEEPS_PIPER`, `tests/mcp-narrate-piper-mac.test.mjs`). Its mean word error of 13.6% through faster-whisper `small` had passed for intelligible; the listening did not.

  > **Contradiction (settled):** "intelligible, flat", shipped as the one offline voice ([offline-voice note](../../raw/research/canal-dark/notes/offline-voice.md), measured by WER only) vs rated 1 of 5, not publishable, in the blind listening of 2026-12-02 ([bake-off](../sources/tts-local-pt-br-bakeoff.md)). The listening was the newer and direct evidence, and Piper is retired.
- A Google AI Pro subscription includes a $10/month Google Cloud credit that covers the Gemini API, so the moderate tier is roughly free for 15–35 videos a month ([google-ai-pro-plan](../../raw/research/canal-dark/notes/google-ai-pro-plan.md)) [verified credit; arithmetic sourced].
- Excluded: non-commercial free tiers (ElevenLabs Free, Fish, Hume), XTTS-v2 and F5 pt-BR licences, unofficial edge-tts, and OpenAI TTS (shutdown January 2027) [verified].
- ElevenLabs' local MCP server was archived on 2026-08-20; a hosted OAuth MCP replaces it, untested for this use [sourced].
- The local faster-whisper aligner ([plugin architecture](plugin-architecture.md), ADR 0006) transcribes rather than force-aligns, and matched to the approved script it is the single timing source for every voice: median start error 25–34 ms, p90 under 0.1 s on three Microsoft voices; its wrong words are names and numbers, whose timing stays right ([alignment spike](../sources/whisper-alignment-spike.md), ADR 0012) [verified]. Chirp 3 HD and ElevenLabs are unmeasured.
- Keys reach the local server through the plugin's sensitive configuration, proven in the WSL CLI with a real Gemini key; on WSL they sit in plain `.credentials.json` ([key path spike](../sources/key-path-spike-wsl.md), ADR 0009 accepted) [verified].
