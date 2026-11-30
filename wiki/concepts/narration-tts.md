---
title: Narration TTS
type: concept
updated: 2026-11-30
sources: [../sources/canal-dark-research.md, ../../raw/research/canal-dark/notes/tts-providers-pt-br.md, ../../raw/research/canal-dark/notes/google-ai-pro-plan.md]
---

# Narration TTS

AI text-to-speech narration in Brazilian Portuguese for [canal dark](canal-dark-production.md) Vídeos, offered in three tiers plus an offline fallback that needs no key. Costs are per 20k–25k-character video, a ceiling for the measured 18k–22k template. Nobody listened to PT-BR samples yet [unverified naturalness].

| Tier | Primary | Cost per video | Timing |
|---|---|---|---|
| Free | Google Chirp 3 HD, 1M chars/month free [verified]; alt. Azure F0 0.5M Neural chars/month [verified] | $0 | Azure native; others need the aligner |
| Moderate | Gemini 3.8 Flash TTS via API key [verified] | $0.27–0.34, $0.55–0.68 from 2027-01-01 | aligner |
| Premium | ElevenLabs `eleven_multilingual_v2` [verified plans] | ~$1.60–2.00; Creator $22 ≈ 5–6 videos/month | character timestamps |

- **Offline fallback, no key** (ticket #71, [note](../../raw/research/canal-dark/notes/offline-voice.md)): Piper with the CC0 voice `pt_BR-cadu-medium`, provider `piper` in the Kit and in the `narrate` tool. The engine is GPL-3 and runs as a separate process fetched by the Preparação; the voice is mirrored on a GitHub Release. $0, no network after one download of about 100 MB, no word timings (aligner), flatter than the keyed voices, and it reads "km" letter by letter, so its script spells units out. Mean word error 13.6% on the bake-off excerpt through faster-whisper `small` [verified: measured, not a listening test].
- A Google AI Pro subscription includes a $10/month Google Cloud credit that covers the Gemini API, so the moderate tier is roughly free for 15–35 videos a month ([google-ai-pro-plan](../../raw/research/canal-dark/notes/google-ai-pro-plan.md)) [verified credit; arithmetic sourced].
- Excluded: non-commercial free tiers (ElevenLabs Free, Fish, Hume), XTTS-v2 and F5 pt-BR licences, unofficial edge-tts, and OpenAI TTS (shutdown January 2027) [verified].
- ElevenLabs' local MCP server was archived on 2026-08-20; a hosted OAuth MCP replaces it, untested for this use [sourced].
- The local faster-whisper aligner ([plugin architecture](plugin-architecture.md), ADR 0006) transcribes rather than force-aligns, and matched to the approved script it is the single timing source for every voice: median start error 25–34 ms, p90 under 0.1 s on three Microsoft voices; its wrong words are names and numbers, whose timing stays right ([alignment spike](../sources/whisper-alignment-spike.md), ADR 0012) [verified]. Chirp 3 HD and ElevenLabs are unmeasured.
- Keys reach the local server through the plugin's sensitive configuration, proven in the WSL CLI with a real Gemini key; on WSL they sit in plain `.credentials.json` ([key path spike](../sources/key-path-spike-wsl.md), ADR 0009 accepted) [verified].
