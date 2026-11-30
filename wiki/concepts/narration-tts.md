---
title: Narration TTS
type: concept
updated: 2026-11-30
sources: [../sources/canal-dark-research.md, ../../raw/research/canal-dark/notes/tts-providers-pt-br.md, ../../raw/research/canal-dark/notes/google-ai-pro-plan.md]
---

# Narration TTS

AI text-to-speech narration in Brazilian Portuguese for [canal dark](canal-dark-production.md) Vídeos, offered in three tiers. Costs are per 20k–25k-character video, a ceiling for the measured 18k–22k template. Nobody listened to PT-BR samples yet [unverified naturalness].

| Tier | Primary | Cost per video | Timing |
|---|---|---|---|
| Free | Google Chirp 3 HD, 1M chars/month free [verified]; alt. Azure F0 0.5M Neural chars/month [verified], Piper offline | $0 | Azure native; others need the aligner |
| Moderate | Gemini 3.8 Flash TTS via API key [verified] | $0.27–0.34, $0.55–0.68 from 2027-01-01 | aligner |
| Premium | ElevenLabs `eleven_multilingual_v2` [verified plans] | ~$1.60–2.00; Creator $22 ≈ 5–6 videos/month | character timestamps |

- A Google AI Pro subscription includes a $10/month Google Cloud credit that covers the Gemini API, so the moderate tier is roughly free for 15–35 videos a month ([google-ai-pro-plan](../../raw/research/canal-dark/notes/google-ai-pro-plan.md)) [verified credit; arithmetic sourced].
- Excluded: non-commercial free tiers (ElevenLabs Free, Fish, Hume), XTTS-v2 and F5 pt-BR licences, unofficial edge-tts, and OpenAI TTS (shutdown January 2027) [verified].
- ElevenLabs' local MCP server was archived on 2026-08-20; a hosted OAuth MCP replaces it, untested for this use [sourced].
- The local faster-whisper aligner ([plugin architecture](plugin-architecture.md), ADR 0006) transcribes rather than force-aligns to the script; using it as the single timing source for every tier is a hypothesis.
