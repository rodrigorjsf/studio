# Canal dark mode: research synthesis

Collected 2026-11-30 by six parallel researchers plus a full watch of the case-study video. This report synthesises the six notes in [notes/](notes/). Every number below carries its source in the note it comes from; the decisive ones were re-fetched from the primary page by the main session on the same day (marked **re-checked**). Labels follow the wiki schema: `[verified]`, `[sourced]`, `[unverified]`.

Question: what must the `estudio` plugin do to configure, script, narrate, illustrate, edit and package long-form faceless YouTube videos ("canal dark") fully by AI, per channel, from the first run?

## 1. The case-study video (input that started this)

"Criei com MEU IRMÃO um Canal Dark no YouTube de 10k/Mês pra provar que não é sorte!" (Thais Monteiro's own channel, 2026-11-02, 26:28). Watched end to end: auto pt captions plus 10 contact sheets and 15 full-resolution frames. Timeline in [notes/case-study-video.md](notes/case-study-video.md); cited frames in [raw/assets/canal-dark-case-study/](../../assets/canal-dark-case-study/).

- Case channel: *Minutos Finais* (`@canalminutosfinais`), sub-niche "tragédias históricas". Studio screenshot for August: R$ 9.376,81 estimated revenue, 2.5M engaged views, RPM R$ 3,80; Pompeia alone R$ 4.904,51 [verified, frame 01:42].
- Method taught: sub-niche narrowly; validate a theme by finding faceless videos under a year old with >1M views; list the 10–20 most viral videos of the sub-niche; "model" title, script (from the competitor's transcript), thumbnail and even the edit with ChatGPT; edit in CapCut (TTS in CapCut, ~R$ 30/month); images and clips from Google Flow; stock from Pixabay. Three "keys": consume your own niche, expect results only at 6 months, post at least 30 videos.
- On screen but not discussed: vidIQ (VPH, outlier multiplier "16.5x", keyword score) is the actual ideation instrument.
- How much of a reference video may feed a script (topic and angle only, structure, or the transcript itself) is an open question for the user (§8); §6 lists what each choice means against YouTube's reused-content policy.

## 2. Production template, measured on three outliers

Source: [notes/exemplar-dissection.md](notes/exemplar-dissection.md). Pompeia (`OL6Wytpl59I`) and Galveston (`A9kUr8uFu-Q`) from Minutos Finais, Universo infinito (`pezcJGl28Zw`) from Desvende & Descubra, each ~0.9–1.1M views [verified].

| Parameter | History-tragedy template | Science-essay template |
|---|---|---|
| Length | 25–30 min | 45–52 min |
| Pace | 110–120 WPM | ~125–130 WPM |
| Script | 2,800–3,500 words, **plan 18k–22k chars of TTS** | ~6,500 words, ~42k–45k chars |
| Hook | cold open 60–75 s (date stamp, ordinary scene or countdown, second person present), thesis by ~1:00–1:15 | ~4 min to the core question |
| Re-hooks | "existe um detalhe…" open loop every 3–8 min, 5–6 per video | scale-shift markers every 5–10 min |
| Arc | 10 beats ending in a callback to the opening image | one journey outward by scale |
| Shots | 8–10 per min, median 6–7 s, ≈ 200–290 per video | 3–4 per min |
| Asset mix | AI image-to-video clips 35–60%, archival/site photos and maps 18–42%, text cards on black 10–18%, drone/stock 3–12% | ~90% space CGI/agency footage |
| On-screen text | centred caps cards: thesis, dates, numbers in red, keywords in yellow; **no burned-in narration subtitles** | rare captions |
| Audio | continuous music bed; −15 to −16 LUFS delivered | sparser bed; −18 LUFS |
| CTA | ~30 s at the end only; no mid-video subscribe asks | ~90 s at the end |
| Packaging | title `A TRAGÉDIA DE <LUGAR>: <consequência>`; thumbnail with no text, one AI scene, person in peril in the foreground | 1–2 huge words + one iconic image |
| Distribution | weekly fixed slot (Saturday 18h); YouTube auto-dubbed EN/ES tracks plus translated titles | pt only |

Caveat [verified]: the same template produced 2 videos above 1M and 13 below 330k on the same channel (median 24k; Pompeia 45.8×, Galveston 41.7×). Hypothesis [unverified], from two videos on one channel: the template does not by itself produce outliers, and topic choice matters more; video age and the later clone saturation fit the data equally. If it holds, the suggestion skill is the highest-leverage part of the mode.

Clip vs still [sourced]: the dissection told animated clips from pan/zoom stills by motion of people and camera inside a shot across consecutive frames of 1-fps sheets; the clip share is an estimate, not a frame-exact count.

The table describes these two niches only. The reusable asset is the procedure: at Projeto setup, run the same dissection on the target niche's outliers and store the resulting template in the Projeto.

## 3. Narration (TTS) connectors, three tiers

Source: [notes/tts-providers-pt-br.md](notes/tts-providers-pt-br.md). The note's cost math uses 20k–25k chars per video, slightly above the 18k–22k measured in §2, so per-video costs below are a ceiling for the history template. **Nobody listened to PT-BR samples yet**; naturalness rankings are provisional until a bake-off on one fixed excerpt.

| Tier | Primary | Cost per video | Auth | Word timing | Alternatives |
|---|---|---|---|---|---|
| Free | Google Chirp 3 HD, 30 pt-BR voices | $0 inside 1M chars/month (≈ 40–50 videos) **re-checked** | Cloud project with billing enabled, OAuth/ADC (hard for a non-technical user) | none, align with the local faster-whisper | Azure F0: 0.5M Neural chars/month free **re-checked**, plain key, word boundaries native, 10 min audio per request; Piper `faber`/`cadu`/`jeff` offline (engine GPL: run as a separate process) |
| Moderate | Gemini 3.8 Flash TTS via Gemini API (plain API key, natural-language style prompts) | $0.27–0.34 now, $0.55–0.68 from 2027-01-01 **re-checked** | API key | none, align locally | Azure Neural HD / MAI-Voice-2.1 (~$0.44–0.55); ElevenLabs Flash v2.5 (~$0.80–1.00) |
| Premium | ElevenLabs `eleven_multilingual_v2` (long-form stability; `eleven_v4` to test for expressiveness) | $1.60–2.00 at API list price; Creator $22 = 121k credits ≈ 5–6 videos/month **re-checked**, Pro $99 ≈ 24–30 | API key | character-level timestamps endpoint (v2) | instant voice cloning from Starter up |

Another free candidate: Gemini 3.8 Flash TTS on the Gemini API free tier ("Free of charge", plain API key) [sourced]. Free-tier data is used to improve Google products, and its rate limits and commercial terms are [unverified].

Connectors: no TTS provider here has an OAuth connector comparable to Higgsfield's except ElevenLabs, whose local MCP server (`elevenlabs-mcp`) was archived on 2026-08-20 in favour of a hosted MCP at `https://api.elevenlabs.io/v1/mcp` with OAuth [sourced]. Whether that hosted MCP returns audio files and timestamps usable by a script is unverified. Every other route is an API key (or Google OAuth/ADC).

Excluded: ElevenLabs Free, Fish free, Hume Free/Starter, XTTS-v2 (CPML) and F5 pt-BR (CC-BY-NC) are non-commercial; edge-tts calls an unlicensed consumer endpoint; OpenAI `tts-1` and `tts-1-hd` shut down on 2027-01-06 and `gpt-4o-mini-tts` on 2027-01-14, with a Realtime-only replacement **re-checked** (the TTS note gives 2027-01-06 for all three; the deprecations page gives 2027-01-14 for `gpt-4o-mini-tts`); Polly generative has no speech marks.

Corrections to the Gemini chat the user pasted: the ElevenLabs plan sizes it quoted are right (Free 10k non-commercial, Starter $6/30k commercial, Creator $22/121k, Pro $99/600k), but "stability 35–50%, clarity 75–85% is ideal" is not in ElevenLabs' docs (documented defaults 0.5 and 0.75). `/pricing` and `/pricing/api` disagree ~2.5× on API characters per plan; budget on the lower credit figure until a real account settles it.

Design consequence: only ElevenLabs and Azure return timing natively; every other route needs the existing local faster-whisper large-v3-turbo (ADR 0006) for the word timings captions and inserts use. Whisper transcribes; it does not force-align to the known script, so its words can differ from the script's. Using it as the single timing source, so every tier is interchangeable, is a hypothesis to test.

## 4. Visuals

### 4.1 AI generation

Source: [notes/ai-visual-generation.md](notes/ai-visual-generation.md). USD per 25-min video, ~250 beats, one try (×1.5 for retries). These prices come from the note and were **not** re-fetched by the main session; several run on promotions or previews that change within weeks.

| Recipe | Higgsfield (Plus / Ultra) | Gemini API | Cheapest script route |
|---|---|---|---|
| A: 250 AI stills, Ken Burns | $24.60 / $21.50 | $12.60 ($6.30 batch) | $3.50 (FLUX 3 Klein 2K) |
| B: 200 stills + 20 clips of 5 s | $32.00 / $27.95 | $20.50 | $9.80 |
| C: 50% free stock + 100 stills + 10 clips | $16.00 / $13.98 | $10.20 | $4.90 |
| Exemplar mix (~58% clips, Galveston) | $46–80 | | |

- Clip count drives cost. Recipe A/C with Ken Burns and a few hero clips gets most of the look for a fraction of the exemplar's bill.
- Google Flow makes images at 0 credits within daily caps and clips at 15 credits per 5 s (1,000/month on Pro), but **has no API**: about 250 prompts by hand per video. Usable only as an opt-in manual route.
- The repo's Higgsfield table is stale: `kling3_0` is 2–2.5 cr/s (repo says ~1.75); `seedance_2_0` 1080p is 9 or 12 cr/s depending on the post. Quote from `models_explore`, never from the table.
- Retired since the plugin's tables were written: Veo 3.1 Preview in the Gemini API (2026-10-22, replaced by `gemini-omni-1.2-flash`), Imagen 4 in the Gemini API (2026-08-17), `gpt-image-1` (2026-10-23); Veo 3.1 Fast/Quality leave Flow on 2026-12-05.
- Higgsfield "Unlimited" never applies through the MCP: every MCP generation spends credits.
- Consistency comes from references, not seeds (no provider here exposes seeds): a per-Projeto style bible (fixed style suffix plus 1–2 anchor images), per-Vídeo cast and location sheets approved at a Gate, one image model per Vídeo, clips started from approved stills, and one grade, grain and vignette pass in Remotion over everything.

### 4.2 Free-licence media

Source: [notes/free-media-sources.md](notes/free-media-sources.md).

- Script-automatable with commercial-safe licences: Pexels (key, 200 req/h), Pixabay (key, 100 req/60 s, cache 24 h, download not hotlink), NASA Image and Video Library (keyless; rewrite `http://` links), Wikimedia Commons (keyless, per-file licence in `extmetadata`, User-Agent with contact required), Internet Archive/Prelinger (per-item `licenseurl`), Smithsonian (CC0 only, api.data.gov key), The Met v1.1, ESA/Hubble, ESA/Webb and ESO (CC BY 4.0, credit line unaltered; esa.int itself bars commercial use).
- Discovery only: Openverse and Europeana (files live on arbitrary hosts, so an allowlist cannot pre-list them). Library of Congress blocks scripts: reach it through Commons mirrors.
- Out: Unsplash (API terms require hotlinking), Freesound API (non-commercial), Mixkit Restricted video (forbids YouTube), BBC Sound Effects (monetized use is commercial), Wikimedia Maps tiles, bulk OSM tiles, any BY-SA/NC/ND music.
- **Music and most SFX are manual downloads**: Pixabay audio has no API and bans scraping, the YouTube Audio Library lives only in Studio, the FMA API is shut down. The plugin guides the download, then ingests the file and its licence record.
- Content ID: CC, public-domain and non-exclusive audio is not eligible for registration, yet Pixabay and Mixkit acknowledge claims on some tracks; YouTube Audio Library downloads are not claimed; Incompetech claims clear with the description credit.
- Maps: Natural Earth (public domain) rendered locally is the default.
- Every downloaded asset gets a ledger record (`ledger.jsonl`: source, item id, landing and download URL, sha256, licence id and URL, raw licence snapshot, `credit_line` verbatim, placement, `commercial_ok`, `modified`, restrictions, Content ID status, proof files, usage). The description's credits block is generated from it.

## 5. Montage at 25 minutes in Remotion

Source: [notes/remotion-long-form.md](notes/remotion-long-form.md).

- Upgrade the template from 4.0.451 to ≥ 4.0.540: shared-memory capture (4.0.534), a decoder-thread cap that fixes render hangs (4.0.535), and the out-of-memory fix for long `<OffthreadVideo>` renders (4.0.540).
- No published local render speed or maximum composition length: time a 60-s slice with `npx remotion benchmark` before promising a duration.
- Render picture `--muted` in chunks (`--frames`), join with ffmpeg concat, then mux one pre-mixed audio file. Pre-mix narration, music (ducked with `sidechaincompress`) and SFX with ffmpeg, normalised with two-pass `loudnorm`: Remotion has no ducking or loudness normalisation, and many audio layers hit ENAMETOOLONG on native Windows.
- On macOS, `--crf` silently disables VideoToolbox hardware encoding; use `--video-bitrate 8M`. The delivery render uses `--crf=17` (confirmed in `plugin/estudio/agents/finalizador.md:34-35`, `motion-designer.md:77`, `level-1-remotion.md:83`): harmless for short clips, slow for 25-min renders on a Mac.
- Stills at ≥ 1920×1080 × max zoom (≈ 2560×1440 covers zooms to 1.33). Pre-render vignette, grain and maps as assets.
- YouTube Help gives 48 kHz, 384 kbps AAC and 8 Mbps for 1080p; it states no LUFS target (−14 is third-party). Target the exemplars' measured −15 to −16 LUFS or leave it as a Kit setting.
- Licence: free for individuals and teams of ≤ 3; each person who installs the plugin and renders is their own licensee. The terms ask downloadable projects to say "built with Remotion" and link `remotion.dev/docs/license/pricing`; the template does not, and `remotion-manual.md:154` links `remotion.dev/license` (confirmed in the repo; the reading of the terms is the agent's interpretation, not legal advice).

## 6. Ideation, fact sources and YouTube policy as pipeline checks

Source: [notes/ideation-data-and-policy.md](notes/ideation-data-and-policy.md).

- YouTube Data API: since 2026-06-01 `search.list` has its own bucket of **100 calls/day at 1 unit each** **re-checked**; everything else shares 10,000 units/day. Searches, not units, are the limit.
- An outlier multiplier is a "derived metric", which the Developer Policies (2026-11-06) forbid from API data, and API statistics cannot be stored beyond 30 days. The keyless route (yt-dlp, youtube-transcript-api) meets the ToS ban on automated access instead. Neither path is clean; this is a user decision (§8).
- Outlier computation if adopted: views ÷ median of the channel's last 15–30 uploads (uploads playlist, not search), flag ≥ 5×, report ≥ 10×; delta-VPH between two snapshots; exclude videos younger than ~72 h; correct for the 2026 view-count changes (from first frame since August, TV co-views since 2026-11-16).
- Keyless topic-demand signals: Wikimedia Pageviews and "On this day". pytrends is archived; the official Trends API is a limited alpha; vidIQ, TubeBuddy, 1of10 and ViewStats expose no public API.
- Fact sources for cited scripts: Wikipedia (CC BY-SA, User-Agent required), Wikidata (CC0), OpenAlex, Semantic Scholar, NASA ADS and api.nasa.gov, Open Library, Chronicling America via the loc.gov API; Hemeroteca Digital Brasileira is back online (2026-10-23) but has no API.
- YPP from 2027-02-01 for new applicants: 1,000 subscribers + 8,000 qualified watch hours in 365 days, or 20M qualified Shorts views in 90 days; an activity rule (1,000 qualified watch hours a year or 1M Shorts views in 90 days) **re-checked**.
- The monetization policy page now has four sections (Generic or Repetitive, Reused, Unsatisfying or Off-putting, AI Personas on Sensitive Topics). TeamYouTube's example of mass production: "narrated stories with only superficial differences between them".
- "AI use" disclosure in Studio (`status.containsSyntheticMedia` in the API) is needed for realistic depictions of real people, events or places; AI on scripts, titles, thumbnails or a clone of one's own voice needs none.
- Pipeline checks derived from the policy (thresholds are design proposals, not YouTube's): R-ORIG (research packet with ≥ N sources, every factual sentence mapped to a source; no competitor transcript as input; n-gram overlap check; short attributed quotes), R-VAR (template distance against the last K scripts; a distinct focus per episode, deduped against the history), R-NARR (explicit arc; every shot tied to a script beat; tragedy beats carry context; no fabricated events or fake-disaster framing), R-PERS (no AI expert persona on health, legal, finance or politics), R-VIS (minimum visual variety per minute).
- Packaging: Test & Compare tries up to 3 titles and thumbnails and picks by watch-time share; the retention report treats 30 s as the intro window.

## 7. What this means for the plugin (design inputs, not decisions)

- **Projeto = one channel.** The Kit de marca grows a channel block: niche and sub-niche, language, voice (provider, voice id, style prompt or settings), style bible and anchors, visual recipe (A/B/C), thumbnail and title formulas, cadence, credits block policy, dubbing targets, AI-use default.
- **No Original.** Every existing rule built on the creator's recording (Master, Pré-corte, Zona do rosto, her audio as the only sound) has no subject here. The narration render becomes the locked audio layer; word timings come from the aligner (or native timestamps) and drive cards and inserts.
- **New stages** before the existing Plano: ideation (outlier and demand signals, history dedupe), research packet with sources, script against the measured template (hook, re-hooks, 10-beat arc, callback close), narration, alignment, shot list tied to beats, asset sourcing (free first, AI second, licence ledger), then the existing Remotion build, Críticos and Entrega, plus packaging (title variants for Test & Compare, thumbnail, description with sources and credits, "AI use" flag, chapters).
- **History per channel**: every published episode's focus, sources, title, thumbnail and template skeleton, so suggestions avoid repeats and R-VAR can measure distance.
- **Connectors**: TTS and image routes are API-key or OAuth services; ADR 0002 rejected API keys for a non-technical Criadora, so this mode either reopens that decision or targets an operator who can set keys. Each route's hosts must join `hosts.json`.
- **Defects found in passing**: `--crf=17` in the delivery render disables Mac hardware encoding; the Higgsfield cost table is stale; the Remotion attribution line is missing.

## 8. Open questions for the user

1. Who operates dark mode: the maintainer on WSL (API keys acceptable) or the Criadora on a Mac (OAuth/connectors only)?
2. Long-form only, or long-form plus Shorts cut-downs per episode?
3. Outlier data path: YouTube Data API (clean auth, but derived metrics and 30-day storage limits), keyless yt-dlp (no key, ToS automation clause), or human-in-the-loop (the user pastes vidIQ data)?
4. Default visual recipe: A (stills only), C (stock plus stills plus hero clips), or the exemplar's clip-heavy mix?
5. TTS default per tier after a listening bake-off on one fixed excerpt.
6. Auto-dubbing: rely on YouTube's auto-dub, or generate EN/ES narrations with the same TTS?
7. How much of a reference video may feed a script: topic and angle only, its structure, or its transcript (the case study's "modelar")?
8. Does the plugin upload through the YouTube API (it can then set "AI use", run Test & Compare variants and schedule), or deliver files plus a packaging sheet the user applies in Studio?

## 9. Gaps

- No PT-BR listening bake-off yet; ElevenLabs API quota per plan unresolved; whether the timestamps endpoint accepts v3/v4; whether Azure F0 covers HD/MAI voices.
- Kling and Seedance official per-second prices; Google AI Pro/Plus USD prices; Higgsfield MCP download host.
- Coverr's commercial-API conflict; 11 sites blocked automated fetches (listed in the media note).
- Local 25-min render time on Apple Silicon and WSL2 (needs a timed slice).
- Whether the exemplars' narration is human or TTS.
- Whether whisper output aligns cleanly enough to the script for word-timed cards, per TTS voice.
- Whether ElevenLabs' hosted OAuth MCP can serve the plugin's narration step.

## Files

| File | What it covers |
|---|---|
| [notes/case-study-video.md](notes/case-study-video.md) | Timeline of the case-study video with cited frames; [notes/case-study-transcript.txt](notes/case-study-transcript.txt) holds its auto-caption transcript |
| [notes/exemplar-dissection.md](notes/exemplar-dissection.md) | Three outlier videos measured: pace, hook, re-hooks, cuts, asset mix, loudness, packaging, the production template |
| [notes/tts-providers-pt-br.md](notes/tts-providers-pt-br.md) | PT-BR TTS providers, cost per video and per month, timestamps, licences, tier recommendation |
| [notes/ai-visual-generation.md](notes/ai-visual-generation.md) | Higgsfield, Google, other image and video APIs; cost per video for three recipes; consistency; AI disclosure |
| [notes/free-media-sources.md](notes/free-media-sources.md) | Free-licence image, video, music, SFX and map sources; search order; licence ledger; Content ID; hosts |
| [notes/ideation-data-and-policy.md](notes/ideation-data-and-policy.md) | YouTube Data API quota and terms, outlier computation, fact sources, YPP policy as pipeline checks, packaging |
| [notes/remotion-long-form.md](notes/remotion-long-form.md) | 25-min 16:9 render in Remotion: performance, chunking, audio pre-mix, captions, licence, render recipes |
