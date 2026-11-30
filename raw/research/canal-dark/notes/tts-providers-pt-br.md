# TTS providers for PT-BR long-form narration (canal dark) — free / moderate / premium

Research date: 2026-11-30. All URLs below were accessed on 2026-11-30 unless stated otherwise.

## Labels

- **[verified]** — I read the raw primary-source text myself (curl of the page/API, Hugging Face API, Azure Retail Prices API, PyPI JSON, raw GitHub file).
- **[sourced]** — taken from a primary-source page, but read through a summarizing fetch tool (the page was fetched; wording is a summary of it).
- **[unverified]** — only a search-engine snippet, a third-party claim, an inference, or my own assumption. Do not build on it without checking.

## Assumptions used in the cost math

- **Chars per video** is a parameter `C`. Every cost is shown at `C = 20,000` and `C = 25,000`. Formula: `cost/video = C × price_per_char`; `videos/month in a plan = floor(included_chars / C)`.
- **Speech rate**: ~1,000 characters ≈ 1 minute of audio (so 20k ≈ 20 min, 25k ≈ 25 min). [unverified assumption] — consistent with the brief (22–25k chars ≈ 25 min) and with the Kokoro model card ("On average, 1000 characters of input is about 1 minute of output") [verified, https://huggingface.co/hexgrad/Kokoro-82M]. Only matters for audio-token-priced (Gemini) and per-minute-capped (Fish plans) providers.
- **UTF-8 bytes vs chars**: PT-BR accented letters are 2 bytes in UTF-8. I assume bytes ≈ 1.04 × chars for Fish (billed per byte) and for Google's 5,000-byte request limit. [unverified assumption — measure on the real script]
- **Text tokens** for Gemini input: ~3.5 chars/token [unverified assumption]; input cost is negligible either way (< $0.01/video).
- **Commercial use**: a monetized YouTube channel is commercial use. Any tier that is "non-commercial" is excluded from recommendations.

---

## 1. Cost summary (per video and per month)

### 1a. Pay-as-you-go / metered price per video

| Provider / model | Price basis | 20k chars | 25k chars | Label |
|---|---|---|---|---|
| ElevenLabs v4 / v3 / Multilingual v2 (API) | $0.08 / 1k chars | $1.60 | $2.00 | [verified] |
| ElevenLabs Flash v2.5 / v4 Turbo (API) | $0.04 / 1k chars | $0.80 | $1.00 | [verified] |
| Google Chirp 3 HD | $30 / 1M chars (first 1M/month free) | $0.60 ($0 inside free tier) | $0.75 ($0 inside free tier) | [verified] |
| Google Gemini 3.8 Flash TTS (until 2026-12-31) | $0.50 / 1M text tok + $9 / 1M audio tok, 25 audio tok/s | $0.27 | $0.34 | [verified] price (Cloud page; AI Studio lists the same rates [sourced]); 25 tok/s from Cloud page; minutes [unverified assumption] |
| Google Gemini 3.8 Flash TTS (from 2027-01-01) | $1 + $18 / 1M | $0.55 | $0.68 | same |
| Google Gemini 3.8 Flash-Lite TTS (now → 2027) | $6 → $12 / 1M audio tok | $0.18 → $0.37 | $0.23 → $0.46 | same |
| Google Gemini 2.5 Pro TTS / 3.1 Flash TTS preview | $20 / 1M audio tok | $0.61 | $0.76 | same |
| Azure Neural (standard, e.g. Francisca/Antonio) | $15 / 1M chars (0.5M/month free on F0) | $0.30 | $0.38 | [verified] |
| Azure Neural HD (DragonHD) | $22 / 1M chars | $0.44 | $0.55 | [verified] |
| Azure MAI-Voice-2.1 / 2.1-Flash | $22 / $15 per 1M chars | $0.44 / $0.30 | $0.55 / $0.38 | [unverified] (search snippet of MS blog) |
| Amazon Polly generative (Camila, Carolina, Leo) | $30 / 1M chars | $0.60 | $0.75 | [sourced] |
| Amazon Polly neural | $16 / 1M chars | $0.32 | $0.40 | [sourced] |
| OpenAI tts-1 / tts-1-hd (**shut down 2027-01-06**) | $15 / $30 per 1M chars | $0.30 / $0.60 | $0.38 / $0.75 | [sourced] |
| OpenAI gpt-4o-mini-tts (**shut down 2027-01-06**) | $0.60 / 1M text tok + $12 / 1M audio tok | unknown (no tok/min published) | unknown | [sourced] price; per-video [unverified] |
| Fish Audio s2.1-pro | $15 / 1M UTF-8 bytes | $0.31 | $0.39 | [sourced] price; bytes [unverified assumption] |
| MiniMax speech-2.8-hd / -turbo | $100 / $60 per 1M chars | $2.00 / $1.20 | $2.50 / $1.50 | [sourced] |
| Cartesia Sonic (Pro overage) | $65 / 1M credits, 1 credit/char | $1.30 | $1.62 | [sourced] |
| Local (Piper, Kokoro, Chatterbox) | $0 marginal | $0 | $0 | — |

### 1a'. Metered providers per month (monthly = N videos × per-video)

| Provider | 4 videos/mo @25k | 8 videos/mo @25k | 20 videos/mo @25k |
|---|---|---|---|
| ElevenLabs v4/v3/v2 list price | $8.00 | $16.00 | $40.00 |
| ElevenLabs Flash / v4 Turbo list price | $4.00 | $8.00 | $20.00 |
| Gemini 3.8 Flash TTS (now / 2027) | $1.35 / $2.70 | $2.70 / $5.40 | $6.75 / $13.50 |
| Google Chirp 3 HD | $0 (100k ≤ 1M free) | $0 (200k) | $0 (500k) |
| Azure Neural (S0 / F0) | $1.50 / $0 | $3.00 / $0 | $7.50 / $0 (500k = F0 cap) |
| Azure Neural HD / MAI-Voice-2.1 | $2.20 | $4.40 | $11.00 |
| Polly generative (after free year) | $3.00 | $6.00 | $15.00 |
| Fish s2.1-pro API | $1.56 | $3.12 | $7.80 |
| MiniMax 2.8-hd | $10.00 | $20.00 | $50.00 |

At 20k chars/video multiply by 0.8. Free-tier rows assume no other usage on the account.

### 1b. Subscription plans → videos per month

| Plan | $/month | Included | Videos @20k | Videos @25k | Effective $/video | Commercial? | Label |
|---|---|---|---|---|---|---|---|
| ElevenLabs Free | $0 | 10k credits | 0 | 0 | — | **No** (non-commercial with attribution) | [sourced] |
| ElevenLabs Starter | $6 | 30k credits | 1 | 1 | $6.00 | Yes | [sourced] |
| ElevenLabs Creator | $22 | 121k credits | 6 | 4 | $3.67 / $5.50 | Yes | [sourced] |
| ElevenLabs Pro | $99 | 600k credits | 30 | 24 | $3.30 / $4.12 | Yes | [sourced] |
| ElevenLabs Scale | $299 | 1.8M credits | 90 | 72 | $3.32 / $4.15 | Yes | [sourced] |
| *(ElevenLabs API page view — see conflict below)* | $6 / $22 / $99 | 75k / 275k / 1,238k chars | 3 / 13 / 61 | 3 / 11 / 49 | — | — | [verified] |
| Google Chirp 3 HD free tier | $0 (billing account required) | 1M chars/month | 50 | 40 | $0 | Yes (paid Cloud service terms) | [verified] |
| Azure Speech F0 | $0 | 0.5M Neural chars/month | 25 | 20 | $0 | Yes (Azure service terms) [unverified that F0 covers HD/MAI voices] | [verified] |
| Amazon Polly generative free tier | $0, first 12 months | 100k chars/month | 5 | 4 | $0 | Yes | [sourced] |
| Fish Audio Plus (web app only; API billed separately) | $11 (annual) | 250k credits, "up to 200 minutes" | 10 | 8 | ~$1.10 / $1.38 | Yes | [sourced] |
| Fish Audio Pro (web app only) | $75 (annual) | 2M credits, "up to 1,620 minutes" | 81 | 64 | ~$0.93 / $1.17 | Yes | [sourced] |
| Cartesia Pro | $5 | 100k credits | 5 | 4 | $1.00 / $1.25 | Yes | [sourced] |
| Cartesia Startup | $49 | 1.25M credits | 62 | 50 | $0.79 / $0.98 | Yes | [sourced] |
| Hume Creator / Pro | $14 list ($7 first month) / $70 | 140k / 1M chars | 7 / 50 | 5 / 40 | $2.00–2.80 / $1.40–1.75 | Free and Starter non-commercial | [unverified] |
| MiniMax Audio Starter → Pro | $5 → $99 | 100k → 1.1M "audio points" | unknown (points→chars not stated) | unknown | — | not checked | [sourced] |
| CapCut Pro (reference only) | BRL 87.90 | 1,750 AI credits; TTS ("Texto em fala") listed as a feature | n/a | n/a | n/a | n/a | [verified] |

**ElevenLabs conflict (unresolved).** `https://elevenlabs.io/pricing` lists Starter 30k / Creator 121k / Pro 600k **credits**, and says v4, v3 and Multilingual v2 cost 1 credit per character via API (Flash/Turbo/v3 Conversational 0.5) [sourced]. `https://elevenlabs.io/pricing/api` (raw HTML read) lists "Characters included" of 10,000 / 75,000 / 275,000 / 1,238,000 / 3,738,000 / 12,375,000 for v4, v3 and v2 Multilingual on Free / Starter / Creator / Pro / Scale / Business [verified]. The API figures equal plan price ÷ $0.08 per 1k, so they may describe the dollar value of a plan spent on API usage at list price. The raw /pricing FAQ says: "On the website, every model costs 1 credit per character. Through the API, Eleven v4, v3, and Multilingual v2 also cost 1 credit, while Turbo, Flash, and v3 Conversational models cost 0.5" [verified] — which implies 30k API chars on Starter, not 75k. /pricing also lists a UI "Extra minute" of ~$0.36 (Free), ~$0.20 (Starter), ~$0.18 (Creator), ~$0.17 (Pro/Scale/Business) [sourced; Free value verified raw]; $0.20 ≈ $6 ÷ 30 thousand credits, so a credit looks dollar-valued per plan while the API page prices usage at $0.08/1k. The two pages disagree by ~2.5×. Plan the budget on the lower (credits) figure and test with a real account before promising a videos/month number.

**Promotions that expire**: ElevenLabs shows "Black Friday Sale: Save up to 55%", "Ends December 1", "First month for $1" [verified, raw https://elevenlabs.io/pricing]; annual prices reflect it [sourced]. Gemini 3.8 Flash TTS price doubles on 2027-01-01 [verified]. Fish `s2.1-pro-free` ends today (see Fish row). Fish `drama-3` promo $10/1M ends 2026-11-30 [sourced].

---

## 2. Provider rows

### ElevenLabs (premium reference)

- **Models** [sourced, https://elevenlabs.io/docs/overview/models]: `eleven_v4` (released 2026-09-28 [sourced, https://elevenlabs.io/blog/eleven-v4], 90+ languages, 100,000-char limit), `eleven_v4_turbo`, `eleven_v3` (70+ languages, **5,000-char limit**, now "previous generation"), `eleven_multilingual_v2` (29 languages, 10,000-char limit, docs call it "the most stable option for long-form content"; the only model that names **Portuguese (Brazil)** explicitly), `eleven_flash_v2_5` (32 languages, 40,000-char limit; number normalization off by default, enable `apply_text_normalization`). `eleven_turbo_v2_5` is deprecated in favour of Flash.
- **PT-BR voices**: native PT-BR voices come from the shared Voice Library; count not checked [unverified]. Voice Library voices **cannot be used through the API on Free** [sourced, https://elevenlabs.io/pricing/api FAQ].
- **Expressiveness**: v4/v3 use bracket audio tags (`[whispers]` etc.); **v4 and v3 do not support SSML `<break>`**; other models accept `<break time="x.xs"/>` up to 3 s [sourced, https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices]. v4 exposes only Stability and Similarity (no Style/Speed, no SSML) [sourced, https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/what-is-eleven-v4]. Speed range 0.7–1.2 [sourced, best-practices page].
- **"Stability 35–50% with clarity 75–85% is ideal"** — **not found in ElevenLabs docs** [unverified, third-party claim]. Documented API defaults: `stability` 0.5, `similarity_boost` 0.75, `style` 0, `use_speaker_boost` true, `speed` 1 [sourced, https://elevenlabs.io/docs/api-reference/voices/settings/get-default]. Lower stability = "broader emotional range".
- **Timestamps**: `POST /v1/text-to-speech/{voice_id}/with-timestamps` returns `audio_base64` plus `alignment` and `normalized_alignment`, each with `characters`, `character_start_times_seconds`, `character_end_times_seconds` — **character-level, not word-level**; aggregate characters into words on our side [sourced, https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps]. Default model on that endpoint is `eleven_multilingual_v2`; support for `eleven_v4`/`eleven_v3` on the timestamps endpoint is **not documented** [unverified]. Only the default (`eleven_multilingual_v2`) is documented on that endpoint; Flash, v3 and v4 are untested [unverified]. With Multilingual v2, native timing makes the whisper aligner unnecessary; with other models it may still be needed.
- **Long-form**: chunk the script by the per-model char limit (v3: 5k → ~5 requests/video; Multilingual v2: 10k → 2–3; v4: 100k → 1). Stitching continuity (`previous_text`/`next_text`) not checked [unverified].
- **Commercial use**: Free = non-commercial with attribution ("elevenlabs.io" or "11.ai" in the title per Help Center snippet) [sourced, https://elevenlabs.io/docs/overview/administration/billing]; paid plans include commercial rights [sourced]. Instant cloning from Starter; 1 Professional clone on Creator/Pro [sourced, /pricing].
- **Auth**: `xi-api-key: <key>` header [sourced, https://elevenlabs.io/docs/api-reference/authentication].
- **Hosts**: `api.elevenlabs.io` (regional: `api.us.elevenlabs.io`, `api.eu.residency.elevenlabs.io`, …) [sourced].
- **Official MCP server**: `github.com/elevenlabs/elevenlabs-mcp` (MIT, `uvx elevenlabs-mcp`, env `ELEVENLABS_API_KEY`) was **archived on 2026-08-20** and deprecated in favour of a hosted MCP at `https://api.elevenlabs.io/v1/mcp` using **OAuth** [sourced]. Given the no-third-party-plugin rule, call the REST API directly from a vendored script instead.
- **Third-party hypotheses checked**: Free 10k non-commercial — **confirmed** (10k credits; non-commercial with attribution). Starter $6 / 30k / commercial / instant cloning — **confirmed** on /pricing (but /pricing/api says 75k chars). Creator $22 / 121k — **confirmed** (/pricing). Pro $99 / 600k — **confirmed** (/pricing). API ~$0.08/1k — **confirmed as list price** for v4/v3/v2 ($0.04 for Flash/Turbo); explicit self-serve overage rate is **not published** — self-serve plans buy pay-as-you-go credits "at your plan's rate"; usage-based billing only for Enterprise and legacy plans [sourced].

### OpenAI (exclude from recommendations)

- `tts-1`, `tts-1-hd`, `gpt-4o-mini-tts` (snapshots `-2025-03-20`, `-2025-12-15`) — notice 2026-10-01, **shutdown 2027-01-06**; replacement `gpt-realtime-2.1-mini` is Realtime-only (WebRTC/WebSocket/SIP) and **does not support `/v1/audio/speech`** [sourced, https://developers.openai.com/api/docs/deprecations, https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini].
- Prices: tts-1 $15/1M chars, tts-1-hd $30/1M chars, gpt-4o-mini-tts $0.60/1M text tok + $12/1M audio tok; gpt-realtime-2.1-mini $0.60 + $20/1M audio tok [sourced, https://developers.openai.com/api/docs/pricing].
- Voices: 13 built-ins (`marin`, `cedar` recommended), "optimized for English"; Portuguese supported [sourced, https://developers.openai.com/api/docs/guides/text-to-speech]. gpt-4o-mini-tts max input **2,000 tokens** per request [sourced]. No timestamps documented. Usage policy requires disclosing that the voice is AI-generated [sourced].
- Host `api.openai.com`, `Authorization: Bearer` [unverified — not seen in a doc this session].

### Google Cloud Text-to-Speech (Chirp 3 HD, Gemini TTS)

- **Prices and free tier** [verified, raw text of https://cloud.google.com/text-to-speech/pricing]: Chirp 3 HD **0–1M chars/month free**, then $30/1M; Instant custom voice $60/1M (no free tier); WaveNet/Standard 4M free then $4/1M; Neural2 1M free then $16/1M; Studio 1M free then $160/1M. Gemini-TTS has **no free tier on Cloud**: 3.8 Flash TTS (Preview) $0.50 in / $9 out per 1M tokens through 2026-12-31, $1 / $18 from 2027-01-01; 3.8 Flash-Lite $0.50/$6 → $1/$12; 2.5 Flash TTS $0.50/$10; 3.1 Flash TTS preview and 2.5 Pro TTS $1/$20. "Audio tokens correspond to 25 tokens per second of audio." All SSML tags except `<mark>` count as billable characters. Billing must be enabled.
- **Chirp 3 HD** [sourced, https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd]: pt-BR supported (not Preview); 30 voices; SSML subset (Preview, sync only); `speaking_rate` 0.25–2.0; pause markup `[pause short]`/`[pause long]` in the `markup` field; custom IPA/X-SAMPA pronunciations for pt-BR. **No timestamps/timepoints documented** → needs the local whisper aligner.
- **Gemini TTS on Cloud** [sourced, https://docs.cloud.google.com/text-to-speech/docs/gemini-tts]: models `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-tts`, `gemini-2.5-flash-lite-preview-tts`, `gemini-2.5-pro-tts`; 3.8 Flash / Flash-Lite are GA via the Agent Platform API, not via the Cloud TTS API. **pt-BR is GA**. 30 voices. Natural-language style prompts plus bracket tags (`[sigh]`, `[short pause]`, Preview). `text` and `prompt` ≤ 4,000 bytes each (8,000 combined); **output truncated after ~655 s** → chunk to ≤ ~10 min of speech. No timestamps documented.
- **Gemini TTS via Gemini API (AI Studio)** [sourced, https://aistudio.google.com/docs/speech-generation and https://aistudio.google.com/docs/pricing]: the AI Studio page states **no input-size or output-duration limits**; the Cloud limits (4,000 bytes, ~655 s) and the 25 audio tokens/s billing rate are documented only for the Cloud path and are [unverified] for the API-key path. `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts` (plus `gemini-3.1-flash-tts-preview`, `gemini-2.5-pro-preview-tts`); 30 prebuilt voices + extended library + voice design/replication; "Portuguese" listed (no pt-BR distinction); auth **`x-goog-api-key` header (plain API key)**; host `generativelanguage.googleapis.com`, endpoint `/v1beta/interactions`; WAV 24 kHz mono. **Free tier "Free of charge"** for 3.8 Flash TTS, 3.8 Flash-Lite TTS and 3.1 Flash TTS preview, but **free-tier data is used to improve Google products**; free-tier rate limits for TTS not published on the docs page [sourced] — check `aistudio.google.com/rate-limit`. Paid prices match Cloud. Free-tier commercial terms not checked [unverified].
- **Quotas** [sourced, https://docs.cloud.google.com/text-to-speech/quotas]: 5,000 bytes per request (all voices) → a 25k-char PT-BR script ≈ 6 requests; Chirp 3 HD 200 RPM; Long Audio Synthesis exists (100 RPM) but which voices it supports and whether it needs Cloud Storage was not stated.
- **Auth (Cloud TTS)**: ADC / service account / `gcloud auth print-access-token` bearer tokens [sourced, https://docs.cloud.google.com/text-to-speech/docs/authentication]. Plain API-key support for Cloud TTS is **not documented** there [unverified]. This is heavy for a non-technical Mac user (gcloud CLI or a service-account JSON).
- **Hosts**: `texttospeech.googleapis.com` (global) or `<region>-texttospeech.googleapis.com`; Vertex `aiplatform.googleapis.com` [sourced]; Gemini API `generativelanguage.googleapis.com` [sourced]; OAuth token exchange `oauth2.googleapis.com` [unverified].

### Azure AI Speech (Foundry Tools)

- **Prices** [verified, Azure Retail Prices API `prices.azure.com/api/retail/prices`, eastus, productName "Azure Speech"]: `S1 Neural Text To Speech Characters` **$15/1M** (effective 2024-02-01); `Neural HD Text to Speech Characters` **$22/1M** (effective 2026-03-01); Long Audio $100/1M (legacy API retiring 2027-04-01 [sourced]). MAI-Voice prices are not in the retail API under that name; Microsoft blog snippets say MAI-Voice-2.1 $22/1M and 2.1-Flash $15/1M [unverified].
- **F0 free tier** [verified, raw text of https://azure.microsoft.com/en-us/pricing/details/cognitive-services/speech-services/]: "Neural 0.5 million characters free per month". Whether HD/MAI voices draw from that allowance is not stated [unverified].
- **pt-BR voices** [verified, raw https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts — 28 pt-BR voice IDs]: 16 Neural `pt-BR-{Antonio, Brenda, Donato, Elza, Fabio, Francisca, Giovanna, Humberto, Julio, Leila, Leticia, Manuela, Nicolau, Thalita, Valerio, Yara}Neural`; multilingual `pt-BR-MacerioMultilingualNeural`, `pt-BR-ThalitaMultilingualNeural`; DragonHD `pt-BR-Macerio:DragonHDLatestNeural`, `pt-BR-Thalita:DragonHDLatestNeural`; MAI `pt-BR-{Caio, Luana, Pedro, Rafael}:MAI-Voice-2` and `…:MAI-Voice-2-Flash` (8 IDs). The language page says `MAI-Voice-2` while the MAI doc uses `MAI-Voice-2.1` suffixes — use the MAI doc's form and confirm with the voices-list endpoint.
- **MAI-Voice-2.1 / 2.1-Flash** [sourced, https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-voices]: **public preview** (no SLA). pt-BR prebuilt voices `pt-BR-Caio`, `pt-BR-Grant`, `pt-BR-Harper` (styles `audiobook`, `narrator`, `neutral`), `pt-BR-Luana`, `pt-BR-Pedro`, `pt-BR-Rafael`; use as `pt-BR-Harper:MAI-Voice-2.1`. MAI-Voice-2.1 is described as "optimized for long-form narration with stable persona quality". Style via `mstts:express-as`. Instant cloning is gated (Limited Access review). Word-boundary support for MAI voices is not stated [unverified].
- **HD voices** [sourced, https://learn.microsoft.com/en-us/azure/ai-services/speech-service/high-definition-voices]: DragonHD (30+ voices; temperature 0–1; SSML subset — `<break>`, `<phoneme>`, `<say-as>` yes, `<prosody>` no) and DragonHD Omni (700+ voices, `voicename:DragonHDOmniLatestNeural`, styles/paralinguistics, **word boundary events supported**; `<break>` not supported). Doc says HD is "Real-time only", but the pricing page row reads "Neural HD (real-time, partner voices and batch)" — **conflict, unresolved**.
- **Word timestamps**: real-time Speech SDK fires `WordBoundary` events (text, audio offset, text offset) [sourced, HD doc example]; plain REST `cognitiveservices/v1` returns audio only. **Batch synthesis** supports `properties.wordBoundaryEnabled` → a `[nnnn].word.json` per input, `concatenateResult` to one file, audio longer than 10 min, 2 MB payload [sourced, https://learn.microsoft.com/en-us/azure/ai-services/speech-service/batch-synthesis-properties] — this is the cleanest long-form path with native word timing, using only `curl` (no SDK).
- **Quotas** [sourced, https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-services-quotas-and-limits]: real-time max **10 minutes of audio per request** (F0 and S0); F0 20 transactions/60 s; **batch synthesis not available on F0**. So free tier = real-time chunking + SDK for word boundaries, or chunking + whisper alignment.
- **Auth**: `Ocp-Apim-Subscription-Key: <key>` + region [sourced, MAI doc curl example].
- **Hosts**: real-time `<region>.tts.speech.microsoft.com` [sourced]; batch `<resource>.cognitiveservices.azure.com` (path `/texttospeech/batchsyntheses/...`) [sourced]; batch results in a Microsoft-managed container, likely `*.blob.core.windows.net` [unverified].

### Amazon Polly

- Prices [sourced, https://aws.amazon.com/polly/pricing/]: Standard $4/1M; Neural $16/1M (1M/month free for 12 months); Long-Form $100/1M; **Generative $30/1M (100k/month free for 12 months)**.
- pt-BR [sourced, https://docs.aws.amazon.com/polly/latest/dg/available-voices.html]: Camila (generative, neural, standard), Vitória (neural, standard), Ricardo (standard), Thiago (neural), **Carolina and Leo (generative only)**. **No pt-BR long-form voice.**
- Generative engine: **"Support for generating speech marks is currently not available"** → no word timestamps; whisper aligner required. Voices may drift across model updates [sourced, https://docs.aws.amazon.com/polly/latest/dg/generative-voices.html].
- Limits [sourced, https://docs.aws.amazon.com/polly/latest/dg/limits.html]: SynthesizeSpeech 3,000 billed chars, 10 min audio; StartSpeechSynthesisTask 100,000 billed chars (writes to S3).
- Auth: AWS SigV4 access keys (IAM) — heavy for a non-technical user. Hosts `polly.<region>.amazonaws.com`, plus S3 for async tasks [unverified].

### Fish Audio

- API prices per 1M UTF-8 bytes [sourced, https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits]: `s2.1-pro` $15, `s2-pro` $15, `s1` $15 (deprecated, retires 2026-12-31), `drama-3` $50 (promo $10 through 2026-11-30), `s2.1-pro-free` $0. Concurrency 5 on pay-as-you-go.
- **`s2.1-pro-free` ends today**: changelog says "the same model at no cost **through November 30, 2026** for testing, prototyping, development, and smaller businesses, under fair-use limits" [verified, raw https://docs.fish.audio/developer-guide/getting-started/changelog]. Do not build a free tier on it.
- Models [sourced, https://docs.fish.audio/developer-guide/models-pricing/models-overview]: `s2.1-pro` 83 languages, bracket emotion tags, multi-speaker. Portuguese is named explicitly only in the `s1` 13-language list; PT-BR quality on S2 is unknown [unverified]. Voices are mostly community/cloned [unverified].
- **Timestamps**: `POST /v1/tts/stream/with-timestamp` (SDK `convert_with_timestamps()`, fish-audio-sdk ≥ 1.6.0), segments "usually one word" [sourced, https://docs.fish.audio/features/text-to-speech].
- Subscription (web app; the plan page says API billing is separate and pay-as-you-go, so these plans do not fund the plugin's API calls) [sourced, https://fish.audio/plan/]: Free 8,000 credits, 500 chars/generation, **FAQ: personal non-commercial only**; Plus $11/mo annual (250k credits, ~200 min, commercial); Pro $75/mo annual (2M credits, ~1,620 min).
- Auth `Authorization: Bearer $FISH_API_KEY`, `model` header; host `api.fish.audio` [sourced].

### MiniMax Speech

- Prices [sourced, https://platform.minimax.io/docs/guides/pricing]: speech-2.8-hd $100/1M chars, speech-2.8-turbo $60/1M; async T2A up to 1M chars/request. Audio subscriptions (Starter $5 → Business $999, "audio points") with no stated point→char mapping.
- [sourced, https://platform.minimax.io/docs/api-reference/speech-t2a-async-create]: Portuguese via `language_boost`; async up to 100,000 chars per `text`; emotions `happy, sad, angry, fearful, disgusted, surprised, calm, fluent, whisper` (2.8 has no `whisper`); **subtitles are sentence-level only** → whisper aligner for words. Auth Bearer; host `api.minimax.io`.
- Expensive for long-form; not recommended.

### Cartesia

- Plans [sourced, https://cartesia.ai/pricing]: Free 20k credits (commercial not stated), Pro $5 / 100k (commercial license, instant cloning), Startup $49 / 1.25M, Scale $299 / 8M; 1 credit = 1 char; overage $65 / $45 / $38 per 1M credits.
- Models `sonic-3.6` (44 languages incl. `pt`), `sonic-3.5`, `sonic-3` [sourced, https://docs.cartesia.ai/build-with-cartesia/tts-models/latest]. WebSocket/SSE `add_timestamps` gives word-level timestamps; whether this works for `pt` is not confirmed (an older doc limited timestamps to en/de/es/fr) [unverified]. Auth `X-API-Key` + required `Cartesia-Version` header; host `api.cartesia.ai` [sourced, https://docs.cartesia.ai/api-reference/tts/websocket]. Real-time oriented; PT-BR naturalness unknown.

### Hume Octave

- Octave 2 (preview) lists Portuguese among 11 languages; Free/Starter non-commercial; Creator $14 list (140k chars), Pro $70 (1M chars), overage $0.15→$0.05 per 1k [unverified — search snippets of https://www.hume.ai/pricing and https://dev.hume.ai/voice/docs/text-to-speech-tts/faq; direct fetch of the pricing page returned no plan data]. Auth `X-Hume-Api-Key`; API host for TTS not confirmed (`api.cloud.hume.ai` seen for another API) [unverified]. Not a priority.

### edge-tts (unofficial — do not ship as a tier)

- PyPI `edge-tts` 7.4.1 (uploaded 2026-11-29), license `LGPL-3.0-only AND MIT` [verified, https://pypi.org/pypi/edge-tts/json]. It calls Microsoft Edge's **consumer Read Aloud** endpoint `speech.platform.bing.com/consumer/speech/synthesize/readaloud` with an embedded `TrustedClientToken` [verified, raw `src/edge_tts/constants.py`]. Supports `boundary="WordBoundary"` (default `SentenceBoundary`) and splits text at 4,096 bytes [verified, raw `communicate.py`].
- **Commercial use**: no license grant from Microsoft for this endpoint; it is not a documented Azure API and is not covered by Azure terms [unverified — I found no Microsoft statement permitting it]. Risk of being blocked at any time. pt-BR voice list via `edge-tts --list-voices` was **not checked** (that run was denied in this session) [unverified].

### Piper (local, CPU)

- Engine: `piper-tts` 1.8.0, **GPL-3.0-or-later**, wheels for macOS arm64 and x86_64, Linux, Windows [verified, PyPI JSON]; repo `OHF-Voice/piper1-gpl` (looking for maintainers) [verified]. Run as a separate process; do not vendor GPL code into the plugin.
- pt_BR voices [verified, HF API + MODEL_CARDs at https://huggingface.co/rhasspy/piper-voices/tree/main/pt/pt_BR]: `cadu-medium` (CC0, from rdh base), `faber-medium` (CC0, from hifi_tts_92 base, CC BY 4.0), `jeff-medium` (CC0, from rdh base), `edresson-low` (CC BY 4.0 dataset, fine-tuned from en_US Ryan). Each `.onnx` ≈ 63 MB.
- Commercial list [verified, raw https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md]: `pt_BR-cadu-medium`, `pt_BR-jeff-medium`, `pt_BR-faber-medium` are listed (faber needs CC BY credit to the hifi_tts_92 base dataset). `edresson-low` is **not** listed. Copies downloaded before the late-2026 retrain do not qualify — the MODEL_CARD `Training` line must name rdh or hifi_tts_92. Piper itself "takes no position" on whether weights are derivative works.
- Quality: VITS-era, intelligible but flat for 25-minute documentary narration [unverified — judgment, no listening test]. No expressiveness controls beyond noise/length scales. Timestamps: none → whisper aligner.

### Kokoro-82M (local)

- Apache-2.0 weights, 82M params; "Brazilian Portuguese: 1F 2M" — `pf_dora`, `pm_alex`, `pm_santa`; `lang_code='p'`, needs `espeak-ng` (pt-br); `pip install kokoro>=0.9.2` [verified, raw https://huggingface.co/hexgrad/Kokoro-82M README and VOICES.md]. VOICES.md warns non-English support "may be absent or thin due to weak G2P and/or lack of training data"; PT-BR voices carry **no quality grade**. Apple Silicon/MPS support and weight size not checked [unverified]. Fallback only.

### Chatterbox Multilingual (local, best open-weight candidate)

- **MIT** license; Chatterbox Multilingual V3, 0.5B (Llama backbone), 23 languages incl. Portuguese; dedicated **Brazilian Portuguese** single-language finetune `ResembleAI/Chatterbox-Multilingual-pt-br` (MIT, locale pt-BR, `t3_pt_br.safetensors` = 2,143,990,296 bytes plus S3Gen decoder) [verified, raw HF READMEs + HF API]. `pip install chatterbox-tts`; device `"cuda"  # or "cpu" / "mps"` [verified, raw GitHub README]; tested on Python 3.11/Debian. Every output carries the Resemble **Perth watermark** [verified]. Voice cloning from a reference clip (reference must match the language tag) — the user must supply a consented PT-BR reference voice. A community MLX port exists (`theoracleguy/Chatterbox-Multilingual-pt-br-MLX`, MIT) but its card says a runtime patch is required to avoid distortion [verified].
- Install footprint: PyTorch + ~2–3 GB of weights; on an Apple Silicon Mac via MPS, speed for 25 min of audio unknown [unverified]. No native timestamps → whisper aligner. Not a "non-technical user" install.

### Coqui XTTS-v2 — excluded

- Licensed under the **Coqui Public Model License 1.0.0**: "This license allows only non-commercial use of a machine learning model and its outputs"; revenue-generating activity is not a non-commercial purpose [verified, raw https://huggingface.co/coqui/XTTS-v2 README + LICENSE.txt]. Supports `pt`. A monetized channel cannot use it.

### F5-TTS and PT-BR finetunes — excluded

- Base `SWivid/F5-TTS` weights: **CC-BY-NC-4.0** [verified, HF API]. Most-downloaded PT-BR finetune `firstpixel/F5-TTS-pt-br`: **CC-BY-NC-4.0**, "preliminary test", needs lower case and numbers spelled out with num2words [verified, raw README]. Non-commercial → excluded.

### CapCut (reference point only)

- CapCut pricing in Brazil [verified, raw https://www.capcut.com/pt-br/pricing]: **Pro BRL 87.90/month** (1,750 AI credits/month), **Ultra BRL 400/month**, **Teams BRL 39.95/month per seat**. "Texto em fala" and "Vozes personalizadas" appear as features; whether TTS is free or credit-metered in Pro was not stated [unverified].

---

## 3. Comparison matrix (compact)

| Provider | PT-BR voices | Expressiveness | Max per request / long-form | Word timing | Commercial on tier | Cloning | Auth | Hosts |
|---|---|---|---|---|---|---|---|---|
| ElevenLabs | Voice Library (count unverified); Multilingual v2 names pt-BR | audio tags (v3/v4), stability/similarity, `<break>` (not v3/v4) | v4 100k, v3 5k, v2 10k, Flash 40k chars | char-level (aggregate to words) | Starter+ yes; Free no | IVC Starter+, PVC Creator+ | `xi-api-key` | api.elevenlabs.io |
| Google Chirp 3 HD | 30 voices, pt-BR GA | SSML subset, pace, pause markup, IPA | 5,000 bytes/req | none documented | yes (billing on) | Instant custom voice $60/1M | OAuth/ADC | texttospeech.googleapis.com |
| Google Gemini TTS | 30 voices, pt-BR GA (Cloud) | natural-language style + tags | 4,000 B text; ~655 s audio cap | none documented | Cloud yes; AI Studio free tier = data used for training | voice design/replication (AI Studio) | ADC (Cloud) / API key (AI Studio) | texttospeech / generativelanguage.googleapis.com |
| Azure Neural / HD / MAI | 28 pt-BR IDs (16 neural, 2 multilingual, 2 DragonHD, 8 MAI) + MAI-Voice-2.1 Harper/Grant | full SSML (neural), styles (HD/MAI), temperature | 10 min/request real-time; batch >10 min (S0 only) | **native WordBoundary** (SDK, batch `word.json`, HD Omni) | yes | MAI IVC gated | subscription key | `<region>.tts.speech.microsoft.com`, `<resource>.cognitiveservices.azure.com` |
| Polly generative | Camila, Carolina, Leo | SSML subset | 3k chars sync, 100k async (S3) | **none** for generative | yes | preview | SigV4 | polly.<region>.amazonaws.com [unverified] |
| Fish s2.1-pro | community voices; pt quality unknown | bracket tags | chunked streaming | word-ish segments | Plus+/API paid yes | yes | Bearer | api.fish.audio |
| MiniMax 2.8 | `language_boost` pt | emotion enum | 100k async | sentence-level | paid | yes | Bearer | api.minimax.io |
| Cartesia Sonic 3.6 | `pt` | contextual only | — | word (pt unconfirmed) | Pro+ | IVC Pro+ | X-API-Key | api.cartesia.ai |
| Piper | cadu, faber, jeff (commercial list), edresson | none | local | none | voice-by-voice | no | — | pypi.org, huggingface.co |
| Kokoro | pf_dora, pm_alex, pm_santa (ungraded) | none | local | none | Apache-2.0 | no | — | pypi.org, huggingface.co |
| Chatterbox pt-BR | finetune + reference clip | exaggeration/CFG | local | none | MIT (watermarked) | zero-shot | — | pypi.org, huggingface.co |
| XTTS-v2 / F5 pt-BR | yes | — | local | none | **No (non-commercial)** | yes | — | — |

Local model downloads also need the Hugging Face file CDN hosts (`cdn-lfs*.hf.co` / `cas-bridge.xethub.hf.co`) and `files.pythonhosted.org` [unverified host names — confirm against the allowlist with a real download]; Kokoro also needs `espeak-ng` (Homebrew: `formulae.brew.sh`, `ghcr.io`) [unverified].

---

## 4. Timestamps vs the local faster-whisper aligner

- **Native word timing removes the aligner step**: Azure (SDK WordBoundary or batch `wordBoundaryEnabled`), Fish (`/v1/tts/stream/with-timestamp`), ElevenLabs (character timing → aggregate to words; only the Multilingual v2 default is documented, Flash/v3/v4 untested), edge-tts (WordBoundary, but excluded), Cartesia (pt unconfirmed).
- **Aligner still required**: Google Chirp 3 HD and Gemini TTS, Polly generative, MiniMax (sentence-level only), OpenAI, all local models. Because we already know the exact script, the plugin's faster-whisper large-v3-turbo pass can be used as a forced-alignment step (align known words to audio) rather than free transcription — design choice for the implementation, not researched here.
- Native timing is also the safest against TTS text normalization (numbers, abbreviations): ElevenLabs returns both `alignment` (original text) and `normalized_alignment` [sourced].

---

## 5. Recommendation per tier

Naturalness ranking below is **judgment, not measured** — no PT-BR listening test was done in this research.

### Free — Google Chirp 3 HD (primary), Azure F0 Neural (alternative), Piper/Chatterbox (offline)

- **Chirp 3 HD**: 1M chars/month free covers **40–50 videos/month** at $0 [verified]; pt-BR GA, 30 voices, LLM-based HD voices with pause markup. Costs: needs a billing-enabled Google Cloud project and ADC/service-account auth (hard for a non-technical Mac user), 5,000-byte chunking (~6 requests/video), and the whisper aligner for word timing.
- **Azure F0**: 0.5M chars/month free = **20–25 videos/month** [verified] with 16 neural pt-BR voices (Francisca, Antonio, Thalita…), a simple subscription key, and **native word boundaries** (SDK). Costs: 10 min/request (3 requests per 25-min video), batch not available on F0, standard neural sounds less natural than HD [judgment].
- **Offline, no account**: Piper `faber`/`cadu`/`jeff` (commercial-listed, re-downloaded copies, ~63 MB each, CPU, macOS arm64 wheels) as the zero-dependency fallback; Chatterbox pt-BR (MIT, watermarked, needs reference clip, PyTorch + ~2 GB) for better quality where hardware allows.
- **Not free-tier candidates for a monetized channel**: ElevenLabs Free, Fish free plan and `s2.1-pro-free` (ends 2026-11-30), Hume Free/Starter, XTTS-v2, F5-TTS pt-BR, edge-tts (no license grant).

### Moderate — Gemini 3.8 Flash TTS via Gemini API (primary), Azure MAI-Voice-2.1 / Neural HD (alternative)

- **Gemini 3.8 Flash TTS**: **$0.27–0.34 per video** now, **$0.55–0.68 from 2027-01-01** [verified price; minutes assumed]; ~$5–10/month at 15–20 videos. Auth is a plain API key (`x-goog-api-key`) — the easiest of the big clouds for a non-technical user. Natural-language style prompts suit documentary narration. Costs: chunk to ≤ 4,000 bytes and < 655 s, voice consistency across chunks must be tested, no timestamps (aligner), 3.8 is labelled Preview on Cloud.
- **Azure MAI-Voice-2.1** (`pt-BR-Harper` with `narrator`/`audiobook` styles, "optimized for long-form narration") or **DragonHD** `Thalita`/`Macerio`: ~$0.44–0.55/video [Neural HD verified; MAI unverified], native word timing on HD Omni. Costs: MAI is **public preview**; HD batch support conflicting in Microsoft's own pages.
- **ElevenLabs Flash v2.5 via API** ($0.80–1.00/video, 40k-char requests; character timestamps on Flash untested) is the moderate option if the user already wants ElevenLabs voices.

### Premium — ElevenLabs (Multilingual v2 for stability, v4 for expressiveness)

- **$1.60–2.00/video at list price**; plans: Creator $22 → 4–6 videos/month, Pro $99 → 24–30 videos/month by the credits figure (API page suggests up to 2.5× more — unresolved). Commercial rights and instant cloning from Starter.
- Use **`eleven_multilingual_v2`** for long-form stability (explicit pt-BR, 10k chars/request, confirmed character timestamps → aligner unnecessary), and test **`eleven_v4`** (100k chars, audio tags, IVC/PVC) for expressiveness — confirm the timestamps endpoint accepts `eleven_v4`, otherwise align with whisper.
- Call REST directly with `xi-api-key`; do not depend on the (archived) local MCP server or the OAuth-hosted MCP.

---

## 6. Gaps and follow-ups

1. **PT-BR listening bake-off** (biggest gap): same 2-minute documentary excerpt through Chirp 3 HD, Gemini 3.8 Flash TTS, Azure MAI-Voice-2.1 Harper / DragonHD Thalita / Francisca, ElevenLabs Multilingual v2 and v4, Fish s2.1-pro, Chatterbox pt-BR, Piper faber. Judge naturalness, number/abbreviation handling, and drift across chunk boundaries.
2. **ElevenLabs included-characters conflict** (30k vs 75k on Starter, etc.) — verify with a live account's usage page.
3. **ElevenLabs timestamps with `eleven_v4`/`eleven_v3`** — one test call.
4. **Azure**: does F0's 0.5M cover HD/MAI voices; is Neural HD usable in batch synthesis; MAI-Voice prices and word-boundary support; final hosts for batch result download.
5. **Google**: Gemini API free-tier rate limits for TTS and its commercial terms; whether Cloud TTS accepts plain API keys; whether Chirp 3 HD works with Long Audio Synthesis.
6. **Cartesia** word timestamps for `pt`; **Fish** PT-BR quality on S2.1 and per-request text limit.
7. **edge-tts** pt-BR voice list (run was denied in this session) and Microsoft's position on commercial use of the Read Aloud endpoint.
8. **CapCut**: whether TTS is unmetered in Pro or consumes AI credits.
9. **Local on Mac**: real synthesis speed of Chatterbox pt-BR on Apple Silicon (MPS) for 25 minutes of audio; Kokoro weight size and MPS support.
10. **Expiring items**: ElevenLabs Black Friday annual pricing (until 2026-12-01); Fish `s2.1-pro-free` and `drama-3` promo (2026-11-30); Fish `s1` retirement (2026-12-31); Gemini 3.8 TTS price doubling (2027-01-01); OpenAI TTS shutdown (2027-01-06); Azure Long Audio API retirement (2027-04-01).
