# Wiki index

Catalog of every wiki page. Read this first. Format and rules: [SCHEMA.md](SCHEMA.md).

- [Overview](overview.md) — current synthesis of the studio plugin project (updated 2026-12-25)

## Sources

- [Research report — professional video studio and plugin packaging](sources/estudio-profissional-de-video-report.md) — roles, gates, grilling, brand kit, QC, 9:16 rules, plugin architecture (updated 2026-09-29)

- [Grilling record — estudio plugin (2026-09-29)](sources/grilling-estudio-plugin-2026-09-29.md) — 32 settled design decisions (updated 2026-09-29)
- [Research notes — Opus 5.5 vs Sonnet 5.5 per persona](sources/modelos-opus-sonnet-5-5.md) — benchmarks by effort and per-persona model choice, superseded by the 5.6 notes (updated 2026-12-25)
- [Research notes — Opus 5.6 and Sonnet 5.6 per persona](sources/modelos-opus-sonnet-5-6.md) — benchmarks by effort, rework measured per persona, the mapping of plugin 0.9.2 and the instruction changes made with it (updated 2026-12-25)
- [Spec — Estúdio plugin v1](sources/spec-estudio-plugin-v1.md) — 86 user stories, test seams, out of scope; issue #1 (rev 1.1), tickets #2–#20, follow-up #21 closed as not wanted (updated 2026-12-24)
- [Grilling record — Notion context (2026-09-29)](sources/grilling-notion-context-2026-09-29.md) — nine decisions for read-only Notion context (updated 2026-09-29)

- [Research — post copy and hashtags (2026)](sources/post-copy-and-hashtags-2026.md) — what post text and hashtags do on Reels/TikTok/Shorts; Instagram 5-tag cap, YouTube 60 (updated 2026-09-30)
- [Grilling record — Narrado Projetos (2026-11-30)](sources/grilling-canal-dark-narrado-2026-11-30.md) — 27 decisions for faceless-channel Projetos: keys, kinds, truth, proof (updated 2026-11-30)
- [Grilling record — channel strategy and Painel (2026-12-14)](sources/grilling-channel-strategy-and-painel-2026-12-14.md) — 31 planned decisions: topic, script Crítico, performance loop, parallel personas, live Painel (updated 2026-12-14)
- [Grilling record — open issues on WSL and Windows (2026-12-24)](sources/grilling-open-issues-wsl-windows-2026-12-24.md) — 24 planned decisions: two specs, eight issues closed, a look for one Vídeo, reused pictures (updated 2026-12-24)
- [Spike — a sensitive plugin key reaches the local MCP server (WSL CLI)](sources/key-path-spike-wsl.md) — ticket #52: key path proven with a real Gemini key; plain `.credentials.json` on WSL (updated 2026-11-30)
- [Spike — where her Google authorization is kept (WSL and Windows)](sources/google-authorization-spike.md) — issue #227: refresh token in a dedicated file, DPAPI in `%USERPROFILE%\.estudio` on Windows, 0600 on WSL; MSIX redirects AppData; revoke errors; her consent pages (updated 2026-12-19)
- [Spike — whisper alignment of a known script, per voice](sources/whisper-alignment-spike.md) — ticket #58: whisper timings on six voices, Vosk as the sync-check instrument (updated 2026-11-30)
- [Research — canal dark (faceless long-form YouTube) mode](sources/canal-dark-research.md) — case study, measured template, TTS tiers, visuals, free media, policy checks, Remotion at 25 min, Google AI Pro credit, verification (updated 2026-11-30)
- [Grilling record — Caderno and Social media (2026-09-30)](sources/grilling-caderno-and-social-media-2026-09-30.md) — 17 planned decisions: feedback memory, issue drafts, Texto do post (updated 2026-09-30)
- [Research — Concat as a delivery tool](sources/concat-research.md) — Concat (AGPL Rust editor): MCP headless surface, Linux encode/decode limits, Kokoro pt-BR only on main, AGPL consequences; not adopted, watched until it leaves beta (updated 2026-12-02)
- [Research — local, free pt-BR TTS engines](sources/tts-local-pt-br-survey.md) — desk shortlist of open pt-BR engines by licence and runtime; ~25 ruled out; no TTS word timings (updated 2026-12-02)
- [Blind test — how a name is asked for](sources/pronuncia-de-nomes.md) — 28 clips of the Gemini voice heard blind: most names are right with nothing asked, a rare one needs its sound, and a transcription cannot judge a pronunciation (updated 2026-12-25)
- [Bake-off — local pt-BR TTS, blind listening and ONNX](sources/tts-local-pt-br-bakeoff.md) — blind ratings against Gemini (Kokoro `pm_alex` 4/5 with spelled numbers, every other local voice 1/5) and Kokoro on onnxruntime without PyTorch (updated 2026-12-02)
- [Timed reference journey — how much of a Vídeo is the conversation](sources/timed-reference-journey.md) — a Gravado and a Narrado Vídeo timed per phase, model and orchestration against commands (spec #120, ticket #124) (updated 2026-12-24)
- [Parallel personas journey — from an approved Plano to the first version, with the waiting time measured](sources/parallel-personas-journey.md) — the archive search, the audio mix, the packaging and the Shorts run together; each step timed and the time saved estimated (spec #175, ticket #189) (updated 2026-12-20)
- [Painel hooks spike — where the plugin's hooks fire, and the events they receive](sources/painel-hooks-probe.md) — ticket #190 of spec #176: hooks fire in WSL, on Windows and in the CLI, a persona reports `estudio:<persona>`, a missing Node is silent, an interrupted turn sends `Interrupt`, one reporter call costs about 27 ms of CPU; ADR 0018 accepted, a Mac not checked (updated 2026-12-20)
- [Research — what YouTube's API policies allow the studio to store and to calculate (2026)](sources/youtube-api-policies-2026.md) — her own channel's numbers kept as long as necessary with a 30-day re-check, other channels' public data 30 days at most, no derived metric (outliers stay pasted or from vidIQ, ticket #244 closed on it) without Google's approval, what the connection must show and offer, Personal mode needs no verification (ticket #226 of spec #225) (updated 2026-12-19)

## Entities

- [Studio personas](entities/studio-personas.md) — ~15 studio roles in four families and the compressed solo-creator chain, each with a character and an area in the Painel's cast table; the README section "Quem trabalha em cada etapa" holds the actors and Gates tables, the Crítico de roteiro the fifth Crítico, also judging a Short's own script, the Crítico do espectador the sixth, judging a long Vídeo's Plano and the first-minute preview and each Short's script or stretch as a viewer through Antigravity and advising on the finished render, and the Estrategista de embalagem, an Autor that writes each topic's Aposta, the one that replaces a promise the research kills and, while a long Vídeo is built, its titles, description summary, keywords and thumbnail phrases and scenes, read again at the Entrega, and the Analista do canal, an Autor that explains a published Vídeo's numbers from the studio's own calculation only and proposes one test (updated 2026-12-25)

## Concepts

- [Approval gate](concepts/approval-gate.md) — one gate primitive: maker, internal critic, consolidated notes, decision, round counter; review Rodadas in versioned folders; credit Gate and ~20% stop, the script Gate held by the recorded verdicts of the Verificador and of the Crítico de roteiro, who yields after two rejections, and held where a Short is narrated and where its images are paid, the topic, and a promise the research kills, hers under `alta` unless the Perfil's `aposta` option says otherwise (updated 2026-12-18)
- [Brand kit per front](concepts/brand-kit-per-front.md) — persisted, enforced identity per Projeto, built as projetos/<projeto>/kit.json, with the Narrado channel block (updated 2026-12-24)
- [Canal dark production](concepts/canal-dark-production.md) — faceless long-form mode: measured template, added stages, policy as pipeline checks, open questions; not built (updated 2026-12-18)
- [Caderno](concepts/caderno.md) — two-layer memory of Elogios, Queixas, Soluções, built in ticket #40; Diretor sole writer via the `caderno` command; issue drafts published only on her consent, built in ticket #43 (updated 2026-09-30)
- [Grilling catalogue](concepts/grilling-catalogue.md) — brand vs per-video interview topics translated under locked-final-cut, with the Narrado catalogue (updated 2026-11-30)
- [Licence ledger](concepts/licence-ledger.md) — per-asset licence record for free media, credits block, usable and excluded sources; built in ticket #63; one place decides whether an entry can be recorded: closed licence list and every URL inside its source, ticket #115 (updated 2026-12-14)
- [Output verification](concepts/output-verification.md) — Lauren Tan's "Prove It Works" applied to rendered Vídeos; what QC técnico checks today (updated 2026-11-30)
- [Narration TTS](concepts/narration-tts.md) — PT-BR TTS in free, moderate and premium tiers; the free offline voice Kokoro `pm_alex`, which replaced Piper after a blind bake-off (spec #93, ADR 0013) except on a Mac, which keeps Piper until Kokoro runs there, with cost per video and timing, and how the names are read (updated 2026-12-25)
- [Notion context](concepts/notion-context.md) — read-only Páginas Notion per Projeto/Vídeo, Resumo Notion, Kit wins (updated 2026-12-24)
- [Picture lock](concepts/picture-lock.md) — the seam between creative loop and finishing; the Pré-corte cuts once, then the Master locks; a Narrado Vídeo has neither (updated 2026-11-30)
- [Plugin architecture](concepts/plugin-architecture.md) — director entry skill, subagents between gates, data locations, surfaces, Pré-corte, build/review/Entrega, technical QC, Nível 2 credits and generated assets, agent colors, the upstream-leftover check, the speech model mirrored on our GitHub Release and fetched by the Preparação's `modelo` step, offline transcription (exit 3 when the model is missing), the host list with allowlist guidance, and the repo root cleaned of upstream leftovers, canal dark findings on render flags, Remotion version and a stale Higgsfield cost table, the single done-gate with CI and the plugin-loaded guard, and long-form render readiness (Remotion 4.0.547, bitrate instead of crf, the Remotion attribution, refreshed Higgsfield prices), the shared test environment and the tracked verify-estudio skill, the done-gate's serial test step and the wiki conventions moved into SCHEMA, the Gemini review priced from real usage and retried when Gemini is busy, and the Mac keeping Piper until Kokoro runs there, where her Google authorization is kept, the retention curve read from her channel with its drops linked to the scene on screen, and her thumbnails' impressions and click-through rate collected by day, and the Analista do canal's numbers, its check and the test it proposes and the Painel's reporter, server and plain page, and its opening late, reopening, reload and stopping by itself, and its page proved in a headless browser, and the tracked post-merge skill with its cloud section, and the Lista de nomes checked before a Narração is paid (updated 2026-12-25)
- [Short-form 9:16 rules](concepts/short-form-9x16.md) — 1080×1920 primary, 3 s hook, ~900×1400 safe box, evidence tiers (updated 2026-09-30)
- [Texto do post](concepts/post-copy.md) — post text by the Social media (built, ticket #44), judged by the Revisor de plataforma on official rules only (ticket #45); bundled dated rules; older Vídeos on request (updated 2026-09-30)
- [Technical vs editorial QC](concepts/qc-technical-vs-editorial.md) — automatable checks vs independent critic checks (updated 2026-09-29)

## Analyses

- [Estudio plugin — settled design](analyses/estudio-plugin-decisions.md) — package, data layout, commands, gates, Níveis, installer, metric (updated 2026-09-29)
