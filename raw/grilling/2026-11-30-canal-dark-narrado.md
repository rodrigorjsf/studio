# Grilling 2026-11-30: Narrado Projetos (faceless "canal dark" YouTube channels)

Source request: maintainer, pt-BR, this session — evolve the plugin to produce faceless YouTube channel videos fully by AI, narration included: settings per channel Projeto, TTS at free / moderate / premium tiers, generation from the first run, history of what was made, a brainstorm skill that brings sources, optional Higgsfield, free-licence reference media, and the best video structure for the genre. Standing constraint: focus on the best production pipeline; no lectures on monetization risk.
Research: `raw/research/canal-dark/` (report, nine notes, including `google-ai-pro-plan.md` and `lauren-tan-verification.md`).
Recorded in: `CONTEXT.md` (Criadora redefined; Gravado, Narrado, Narração, Short, Dossiê de fontes, Verificador de fatos, Registro de licenças, Pacote de provas; Status; Nível), ADR 0009, 0010, 0011, 0012.

## Framing correction

The Criadora was an example persona from earlier chats, not the main design parameter. The plugin must serve any user, whatever their technical level, hiding configuration behind simple guided flows. The Narrado mode is built for the maintainer's own use first (WSL CLI, Google AI Pro subscriber).

## Decisions

### Shape

1. **API keys across the whole plugin** (Q1 a), through `userConfig` `sensitive` values in the masked plugin configuration dialog, guided and tested by the Diretor, consumed only by a local MCP server shipped with the plugin (`${user_config.KEY}` in its `env`). Keys never reach the model, Bash, the Estúdio folder or Projeto files. ADR 0009, amending 0002.
2. **A faceless channel is a kind of Projeto** in the same plugin and Estúdio (Q2 a). Kinds: **Gravado** and **Narrado** (Q9). The Esteira adds its own stages before the Plano and shares the Remotion build, Críticos, Gates and Entrega. ADR 0010.
3. **Criadora** keeps its name and now names the role: the Estúdio's owner of any technical level (Q3 a).
4. **Format:** one long 16:9 Vídeo per episode plus **3 Shorts** (Q4 b, Q15 a). Each Short is recomposed in 9:16 from a stretch of the episode's Narração and its assets, 45–60 s with its own hook, under the existing vertical rules (Área livre); a stretch that does not stand alone gets one extra narrated hook line.
5. **Language:** one per Projeto, PT-BR by default; other languages through YouTube's auto-dubbing (Q19).

### Ideation and references

6. **Reference videos feed topic, angle and structure only**, never their transcript as script input (Q5 b).
7. **Outlier data comes from the Criadora** (Q6 c): she pastes vidIQ data as a Print or as text/CSV; the plugin reads title, channel, views, multiplier and age, shows what it read for confirmation, crosses it with the Projeto's history and brings sources for each suggested topic (Q17).
8. **Reference dissection:** the plugin downloads only a video whose URL she pastes, for structure dissection (transcript and frames, as the `watch-youtube-video` skill does), and discards it afterwards (Q16 a). `yt-dlp` stays a dependency for that alone.
9. **History** (Q18 b): per Vídeo, topic, focus, sources, title, thumbnail, publish date and URL, plus optional performance she pastes later (views at 7 and 28 days, retention, CTR). New Status **Publicado** holds it, for both kinds (Q27).

### Truth

10. **Dossiê de fontes** (Q10): every factual claim (numbers, dates, names, causes, consequences) carries one primary source or two independent reliable secondary sources; encyclopedias and blogs only point to sources; disagreements are stated in the script; unsupported claims are cut. A new Crítico, the **Verificador de fatos**, approves the script against it before narration.
11. **Dramatic licence** (Q11 c, Q20): atmosphere, emotion and tension may be dramatized; never a quoted line attributed to a real person without a source, never a new fact dressed as a scene. The Verificador asks her when a claim's status is a judgment call. ADR 0011.
12. **AI imagery of real events** (Q12 a): archive first; AI only for scenes without a record; AI never fabricates documents, nor the face of a real person who exists in photographs; the Vídeo is flagged "AI use" in YouTube.

### Production

13. **Free-licence media** is the first visual source (Q8), each asset recorded in the Projeto's **Registro de licenças**.
14. **AI visuals** (Q13): Gemini API by default (paid from the Google AI Pro $10/month Cloud credit), recipe C (stock and archive, AI stills, ~10 hero clips); Higgsfield optional per Vídeo for hero clips; Google Flow as a manual fallback through a prompt sheet.
15. **Voice choice** (Q14): at the Projeto Grilling, the plugin narrates one 30-s excerpt with each tier's candidates the Criadora has keys for (free: Chirp 3 HD, Azure; moderate: Gemini; premium: ElevenLabs); she listens and picks; the choice lives in the Kit.
16. **Nível** (Q26 a): Nível 2 now means paid AI images and video from Higgsfield or the Gemini API; the voice sits outside the Nível, in the Kit.
17. **Cost ceiling** (Q25): the Kit holds a per-Vídeo and per-month USD ceiling for TTS, images, clips and the Gemini review; the Plano shows the estimate; generation stops at about 20% of the remaining ceiling, as with Higgsfield credits.

### Flow

18. **First run of a Narrado Projeto** (Q23): guided key setup; niche and sub-niche; dissection of 2–3 reference URLs into the channel's template (length, pace, hooks, arc); voice bake-off; visual recipe, style and thumbnail; publishing cadence; then the first Vídeo's brainstorm.
19. **Status** (Q27): Ideia, Pesquisa, Roteiro, Narração, then Planejamento → Arquivado as today, with Publicado before Arquivado.
20. **Gates** (Q24): topic; script with Dossiê (after the Verificador); Narração (she listens before it locks); Plano with shot list and AI cost; render with the Pacote de provas; Entrega with the packaging sheet and the 3 Shorts. With Autonomia alta, the Narração and Plano Gates become recorded automatic approvals.
21. **Publishing** (Q7 b): the plugin delivers files plus a packaging sheet (title variants, description with sources and credits, chapters, thumbnail, "AI use" flag); she applies it in YouTube Studio. Upload through the API is deferred.

### Proof

22. **Every render is watched and heard before "ready"**, for both kinds (Q21; Lauren Tan's "Prove It Works"): transcribe the render and diff it word by word against the approved script (Narrado) or the Master's transcript (Gravado); absolute loudness, peaks, long silences, clipping; one frame per shot at viewing size against the shot list; inserts on their Palavra-gatilho. The result is the **Pacote de provas**, delivered with the Vídeo; an unrun check is inconclusive. The plugin's tests include deliberately broken renders. ADR 0012.
23. **Second opinion** (Q22): with a Gemini key, Gemini watches the whole MP4 with audio as a reviewer from another model family; without one, a Claude Crítico that did not build the Vídeo judges frames, transcript and measurements.

### Round 4 (after the adversarial review)

24. **A Short is its own Vídeo** (Q28 a), linked to the long Vídeo it was recomposed from, with its own Status, Pacote de provas and history row.
25. **Narration without keys** (Q29 a+b): the guided setup steers a Narrado Projeto to at least one TTS key (Azure F0, free, no card), and the plugin also ships a local offline voice (Piper) as the keyless fallback. Gap: Piper's current code (`piper1-gpl`) is GPL-3 and pt-BR voice licences vary; the spec must check licence and quality before choosing a voice.
26. **Music bed** (Q30): a per-Projeto folder of tracks the Criadora downloaded, from which the plugin picks by mood; when none fits, the plugin names the mood and gives a search link, she downloads, and the plugin imports, records the licence in the Registro de licenças and mixes.
27. **Thumbnail** (Q31): 3 text-free Gemini variants under the Q12 rule (a generic person yes; AI of a real person with known photographs no, use the treated archive photo instead), listed in the packaging sheet for YouTube's thumbnail test, judged by the Guardião da marca.

## Adversarial review (advisor, 2026-11-30)

- ADR 0009 stays `proposed` until a WSL CLI spike proves sensitive `userConfig` reaches the local MCP server's `env` and a narration call succeeds.
- ADR 0012: Gemini and Chirp return no word timestamps, so the Narração's timings come from faster-whisper; a sync check measured by the same instrument cannot fail independently. A spike measures whisper's alignment to a known script per voice, and sync needs a second instrument.

## Defects found in passing (to be absorbed by the spec)

- `--crf=17` in the delivery render (`plugin/estudio/agents/finalizador.md`, `motion-designer.md`, `skills/estudio/references/level-1-remotion.md`) disables VideoToolbox hardware encoding on Mac; long renders need `--video-bitrate`.
- The Higgsfield cost table is stale for Kling and Seedance.
- Remotion attribution per its licence is missing; long-form needs Remotion ≥ 4.0.540 (template pins 4.0.451), chunked muted renders and one pre-mixed audio file.

## Premises corrected by research

- ElevenLabs "stability 35–50%" from the Gemini chat is not in ElevenLabs' docs.
- OpenAI TTS models shut down in January 2027 (`tts-1`/`tts-1-hd` on Jan 6, `gpt-4o-mini-tts` on Jan 14).
- YouTube Partner Program thresholds for new applicants change on 2027-02-01.
- Same template, same channel: 2 videos above 1M views, 13 below 330k — the format alone does not explain outliers.
