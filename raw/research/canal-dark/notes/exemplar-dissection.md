# Exemplar dissection: three outlier faceless long-form videos (pt-BR)

Researched 2026-11-30. Thread 1 of the canal-dark research. Question: what production structure do successful long-form faceless ("canal dark") YouTube videos actually have, measured from the videos themselves, so the estudio plugin can build to those parameters.

Labels: **[verified]** = measured here with a command or read from a frame; **[sourced]** = stated by the video's own metadata or narration; **[unverified]** = inference not confirmed.

## Method

- Metadata and thumbnails: `uvx yt-dlp --skip-download --write-info-json --write-thumbnail`.
- Transcripts: `youtube_transcript_api <id> --languages pt-BR pt en --format json`, grouped into 30 s lines; word/char counts from the joined caption text (auto-captions lack most punctuation, so a real script is a few % longer).
- Visual cadence: 480p video-only download; `ffmpeg -vf "select='gt(scene,0.3)',showinfo"`, cuts closer than 1.5 s merged (flash transitions fire several times); contact sheets at 1 frame / 20 s (`tile=5x4`) and one dense 1 fps sheet of a 60 s window per video for a visual shot count.
- Audio: `ebur128` integrated loudness (whole file and two 60 s windows), `silencedetect=noise=-45dB:d=0.4`, count of `[música]` tags in YouTube's auto-captions.
- Asset mix: manual classification of every contact-sheet frame (one sample per 20 s). Approximate; a sample can land on a transition.

## The three videos

| | Pompeia | Galveston | Universo infinito |
|---|---|---|---|
| ID | `OL6Wytpl59I` | `A9kUr8uFu-Q` | `pezcJGl28Zw` |
| Channel | Minutos Finais (@canalminutosfinais), 20.4k subs | same | Desvende & Descubra, 275k subs |
| Title | A TRAGÉDIA DE POMPEIA: A cidade que foi engolida pelo Vesúvio | A TRAGÉDIA DE GALVESTON: A Cidade Que o Oceano Apagou em Uma Única Noite | A PROVA De Que o Universo é INFINITO (E Por Que Isso é Assustador) |
| Upload | 2026-07-18 | 2026-08-01 | 2026-09-03 |
| Duration | 29:21 (1761 s) | 25:01 (1501 s) | 51:10 (3070 s) |
| Views / likes / comments | 1,122,873 / 23,680 / 429 | 1,065,340 / 27,499 / 605 | 922,945 / 12,173 / 462 |
| Category | Education | Education | Education |

All values [verified] from the info JSON on 2026-11-30.

**Outlier ratio [verified].** Minutos Finais lists 15 long-form uploads. Median views: 24,000. Pompeia is 45.8× the median and Galveston 41.7×. The most recent uploads (Lisbon, Herculaneum, Hiroshima, Banqiao, New England) sit at 1.0k–5.7k views. **The outliers did not repeat on the same template within the next ~3 months.** One template and one niche gave two 1M videos and many sub-25k videos.

## Metadata and packaging

**Title pattern [verified].**
- Minutos Finais uses `A TRAGÉDIA DE <PLACE>: <one-line consequence>`. The first part is in caps; the hook is concrete and spatial ("engolida pelo Vesúvio", "o Oceano Apagou em Uma Única Noite").
- Desvende & Descubra uses `A PROVA De Que <claim> (E Por Que Isso é Assustador)`. It combines a claim, a fear payoff and selective capitals.

**Multi-language reach [verified].**
- Both Minutos Finais videos carry YouTube auto-dubbed audio tracks. Galveston has `American English - dubbed-auto` and `es-US - dubbed-auto`; Pompeia has en-US. The original is pt-BR.
- The channel's titles also resolve in English when listed (e.g. "THE GALVESTON TRAGEDY: The City the Ocean Erased in a Single Night"), so translated titles are set.
- Production requirement: enable auto-dubbing and supply translated title/description per upload.

**Description structure [verified].**
- Minutos Finais:
  - A 4–6 paragraph narrative teaser (date, the ordinary life before, "sem imaginar que aquele seria o último dia").
  - A method claim: "com base pesquisas históricas, arqueologia e relatos de Plínio, o Jovem"; Galveston has "Com base em relatos de sobreviventes, documentos históricos e pesquisas atuais, esta é uma reconstrução cinematográfica".
  - A subscribe line with the niche named.
  - The fixed schedule "📅 Novos vídeos todos os sábados, às 18h."
  - 10–11 hashtags.
- Desvende & Descubra: a one-line question, a channel-membership link, two Kiwify e-book sales links and a subscribe/bell line.
- No description in the sample has chapters, a source list with links, or an AI-use statement.
- YouTube's "altered or synthetic content" label is set in Studio and is not exposed by yt-dlp. Its presence could not be checked [unverified].

**Tags [verified].** 23–28 per video, mixing pt and en keywords: niche terms ("tragédias históricas", "documentário histórico"), the event's names and dates, people ("plínio o jovem", "isaac cline") and en translations ("pompeii eruption", "great galveston storm").

**Thumbnails [verified, read at 1280×720].**
- Pompeia: no text. One AI cinematic still: a man covered in ash lunges toward the camera, a terrified crowd runs behind him and Vesuvius erupts in orange on the upper right. Warm orange/grey palette.
- Galveston: no text. One AI cinematic still: a father seen from behind hugs three children in the foreground while a wall of debris and wave engulfs Victorian houses. Cold grey palette with warm window lights. A fake storefront sign reads "ROSENBERG & CO.".
- Universo: 2 words, "O INFINITO", in large white condensed serif on a black left half. The right half is a logarithmic "observable universe" illustration. It resembles a widely circulated artwork; source and licence not checked [unverified].
- Pattern for the history niche: a human figure in peril in the foreground, the disaster in the background, no text, and the title carries the words. Pattern for the science niche: 1–2 huge words plus one iconic image.

## Narration: length, pace, structure

**Counts [verified]** (caption text; Universo uses its manual pt-BR captions, which look like the uploaded script):

| | Words | Characters | WPM (over duration) | Words per minute, min / median / max | Chars per minute |
|---|---|---|---|---|---|
| Pompeia | 3,477 | 21,028 | 118.5 | 104 / 118 / 144 | 716 |
| Galveston | 2,772 | 17,187 | 110.8 | 98 / 111 / 129 | 687 |
| Universo | 6,496 | 42,327 | 127.0 | 104 / 128 / 148 | 827 |

- Narration starts within 1 s and runs to the last ~5 s.
- There are no long narration-free stretches: the per-minute word count never drops below ~98.
- The pace is slow and steady for pt-BR documentary narration, about 110–128 WPM.

**Hooks (first 60 s), verbatim [verified]:**

- Pompeia [00:01]: "24 de outubro de 79 depois de Cristo. É uma manhã comum. Você está comprando pão. O padeiro acabou de tirar as formas do forno e o cheiro é maravilhoso. […] E você tem menos de três horas de vida. Isso não é ficção." Then [00:48]: "E o mais perturbador de tudo não é a erupção. É o que aconteceu antes dela." Thesis [01:01]: "Pompeia não foi destruída porque as pessoas eram ignorantes. Foi destruída porque eram humanas." The thesis also appears on screen as a text card.
  - Device: second-person present tense, a mundane sensory detail, a countdown reveal, a "not fiction" claim, then a reframing thesis.
- Galveston [00:00]: "Setembro de 1900. A cidade de Galveston parecia intocável." The opening covers wealth and modernity, then the hidden flaw ("O ponto mais alto da cidade inteira ficava menos de 3 m acima do nível do mar"), then the death toll as a promise ([01:02] "Entre 6.000 e 8.000 pessoas morreriam em poucas horas"). Thesis [01:15]: "E o mais perturbador nessa história. Não é nem o que estava prestes a acontecer. É que quase tudo já tinha sido previsto dias antes".
  - Device: a date stamp, "seemed untouchable", the flaw, the outcome up front, then a twist that the story was predictable.
- Universo [00:00]: "Algumas imagens têm o poder de mudar para sempre a maneira como enxergamos o mundo." Pale Blue Dot / Apollo Earth leads to "Mas hoje eu quero mostrar outra fotografia" (the Hubble deep field) and the pinhead analogy. [02:50] "Mas existe um detalhe que torna tudo isso ainda mais inquietante." The question lands at [04:01]: "Até onde tudo isso vai?" The frame is set at [04:40]: "A partir de agora, você e eu estamos dentro de uma nave fictícia".
  - Device: first-person essayist voice, one image as the anchor, a scale analogy and a journey frame.

**Thesis-first [verified].** Both Minutos Finais videos state a human-scale thesis about the "ponto cego" (false security, normalcy bias) by ~1:00–1:15. The final 3 minutes return to it. The disaster is the vehicle and the human pattern is the payload.

**Re-hooks (explicit open loops / "detalhe" lines) [verified]:**
- Pompeia:
  - [00:48] "o mais perturbador de tudo não é a erupção"
  - [10:44] "esse detalhe é crucial, porque foi ele que determinou quem viveu e quem morreu"
  - [11:36] "Essa é a parte que o imaginário popular costuma apagar da história de Pompeia"
  - [18:30] "Mas aquele silêncio não era o fim. Era apenas a pausa antes do golpe final."
  - [23:52] "Mas existe um detalhe que mudou toda a cronologia dessa história."
- Galveston:
  - [01:15] thesis
  - [02:27] "Aqui vale uma pausa. Não é sobre meteorologia."
  - [03:16] "Esse é um detalhe pouco conhecido"
  - [08:27] "O detalhe que poucos documentários sobre esse desastre mostram"
  - [16:18] "Mas o que veio depois foi quase tão brutal quanto a própria tempestade."
  - [19:25] "Há ainda outro efeito da tragédia, que raramente aparece nos documentários"
- Universo:
  - [02:50] "Mas existe um detalhe que torna tudo isso ainda mais inquietante."
  - [24:03] "É hora de mudar completamente de escala."
  - Further scale-shift markers follow as the journey moves outward (Earth → Moon → planets → stars → galaxies → Local Group → observable universe → geometry of space → limit of knowledge).
- Interval: an explicit re-hook every ~3–8 minutes, irregular. The recurring formula is "o detalhe que poucos [documentários] mostram" / "existe um detalhe".

**Act structure, Minutos Finais template [verified from both transcripts]:**
1. Cold open: date stamp, ordinary life, outcome or countdown, thesis (0:00–1:15).
2. The living place before the disaster: concrete numbers and human texture (Pompeia: 35 bakeries for 20,000 people, 11,000 graffiti, a love quarrel on a wall; Galveston: more millionaires than Manhattan) (≈1–4 min).
3. Ignored warnings and the authority who misjudged (Pompeia: dry wells, animals fleeing, "already survived 62 AD"; Galveston: Isaac Cline's 1891 article, the Cuban forecasters blocked) (≈4–8 min).
4. The event, minute by minute, with clock times ("às 13 horas", "Às 14:30", "por volta das 8:30 da noite") (≈8–15 min).
5. Named individual micro-stories as emotional peaks (Plínio the Elder, the House of the Menander silver, the donkeys at the mill; Cline's pregnant wife, the 10 nuns roping 93 orphans to themselves) (interleaved, ≈9–14 min).
6. The final blow and the death mechanism explained (pyroclastic flow; the debris wall) (≈15–19 min).
7. Aftermath and how we know (Fiorelli's plaster casts; the funeral pyres, Clara Barton) (≈19–21 min).
8. A little-known twist (October re-dating from a 2016 charcoal graffiti; the "plano Galveston" form of city government, Houston's rise) (≈21–24 min).
9. The present: the same risk today (3 million people around Vesuvius; coastal cities today) (≈25–27 min).
10. Reflective close that calls back the cold-open image (bread in the oven, the donkeys), then the CTA.

**CTA [verified].**
- Minutos Finais has no mid-video subscribe or like ask in either video. The only ask is the final ~30 s, at [28:30] and [24:20]: "Bom, eu agradeço por você ter ficado até aqui. Peço para que curta esse vídeo e, se possível, se inscreva no canal para ajudar esse projeto a continuar crescendo." Galveston adds "A próxima história já está na tela" (end screen), then the schedule ("Todo sábado, 6:00 da noite, tem vídeo novo") and the motto, which matches the channel banner: "a história se lembra dos acontecimentos. Este canal existe para lembrar das pessoas."
- Universo has no mid-video ask either. Its ~90 s close starts at [49:15] with an e-book pitch, then subscribe/bell/comment prompts.

**Voice [unverified for human vs TTS].**
- The Minutos Finais narration is steady (98–144 words/min per minute), with short declarative sentences, rhythmic triplets ("Templos desabaram. O aqueduto foi danificado. Estátuas caíram.") and frequent one-line paragraphs.
- Universo is first person ("eu", "você e eu").
- Whether either is synthetic cannot be told from transcripts or loudness. Captions misspell "Isaac Cline" as "Klein" twice, which is an ASR artefact and says nothing about the voice.

## Visual cadence and asset mix

**Cuts [verified]:**

| | Detector (scene>0.3, merged) | Median shot | Visual count in a 60 s window |
|---|---|---|---|
| Pompeia | 8.1 cuts/min (237) | 6.9 s (p25 3.8, p75 9.2) | 8 shots in 10:00–11:00 (detector found 6) |
| Galveston | 3.7 cuts/min (92) | 10.4 s (p25 7.4, p75 20.2) | ~10 shots in 5:00–6:00 (detector found 5) |
| Universo | 2.1 cuts/min (107) | 12.3 s (p25 5.2, p75 34.4) | ~3–4 shots in 10:00–11:00: continuous CGI camera moves |

The detector undercounts dissolves and light-leak transitions between similar images, so the visual count is the better figure. **History niche: ~8–10 shots per minute, ~6–7 s per shot. Space-essay niche: ~3–4 per minute with long continuous camera moves.**

**Asset mix [verified, sampled 1 frame / 20 s; percentages approximate]:**
- **Galveston** (76 samples):
  - AI-generated cinematic period shots ≈ 58% (44). They are animated, i.e. image-to-video clips: people and camera move within a shot, as seen in the 1 fps sheet.
  - Real archival material (B&W photos, a portrait of Isaac Cline, archival film of the body searches labelled in yellow caps, a period map) ≈ 18% (14).
  - Black interstitials and text cards ≈ 18% (14).
  - Animated map graphic (hurricane track with labels "CUBA", "MAR DO CARIBE") ≈ 1%.
  - Modern drone stock (seawall, beach) ≈ 3%.
  - Closing visual: an AI hourglass under the CTA.
- **Pompeia** (40 samples across two sheets):
  - AI clips ≈ 35% (14).
  - Real photos of the site, frescoes, graffiti and plaster casts, plus archival excavation photos, ≈ 42% (17).
  - Modern drone stock of Vesuvius/Naples ≈ 12% (5).
  - Text cards / black ≈ 10% (4).
  - The minute 10–11 window (eruption) was 100% AI clips. AI carries the reconstructed past; real photos carry evidence and the present.
- **Universo:** CGI space animation for nearly the whole video. Some clips carry an "esa" watermark and English captions ("Looking for tiny distortions in the CMB caused by gravitat…"), i.e. reused European Space Agency footage. Its licence was not checked [unverified]. There are 3D diagrams (flat-space grid, triangle geometry, a sphere with a lat/long grid) and the channel logo as a persistent top-right watermark.

**On-screen text [verified].**
- No burned-in subtitles of the narration in any of the three.
- Minutos Finais uses centered text cards on black, in condensed caps: the thesis quote ("POMPEIA NÃO FOI DESTRUÍDA PORQUE AS PESSOAS ERAM IGNORANTES. FOI DESTRUÍDA PORQUE ERAM HUMANAS."), date cards ("DOMINGO, 9 DE SETEMBRO"), the death-toll card with numbers in red ("ESTIMA-SE QUE ENTRE 6.000 E 12.000 PESSOAS MORRERAM"), and explainers with keywords in yellow ("MILIBARES SÃO A UNIDADE USADA PARA MEDIR A PRESSÃO DO AR. QUANTO MENOR ESSE NÚMERO, MAIS INTENSA…").
- Archival footage carries a yellow caps caption at the top.

**Transitions and grade [verified].** Hard cuts, slow dissolves, red/orange light-leak flashes between scenes and black dips with text. AI shots are graded cinematic (warm interiors, desaturated storm palette); archival is B&W or sepia.

## Audio

**Loudness [verified]:**

| | Integrated, whole file | First 60 s | 10:00–11:00 |
|---|---|---|---|
| Pompeia | −15.8 LUFS | −15.0 | −16.8 |
| Galveston | −15.0 LUFS | −15.7 | −15.0 |
| Universo | −18.1 LUFS | −18.0 | −18.6 |

These are YouTube's delivered audio, already normalized by the platform.

**Music bed [verified].**
- YouTube's auto-captions tag "[música]" 91 times in Pompeia and 80 in Galveston, spread from 00:01 to the end.
- `silencedetect` (−45 dB, ≥0.4 s) finds only 6 and 1 silences over 25–29 min. A continuous music bed sits under the narration.
- Universo: 33 silences over 51 min (manual captions, so no "[música]" tags). The bed is also present but sparser.
- SFX not isolated [unverified]. The light-leak transitions suggest whoosh/impact hits, not confirmed.

## Production requirements implied by the sample

These are framed as what the build must do for the video to read as authored editorial work:
- An original script with a thesis, research claims (dates, numbers, named people, quotes from primary witnesses such as Plínio's letters and Fiorelli's diary) and a method line in the description.
- Real evidence (archival photos, site photos, maps) alongside generated reconstruction.
- Accurate metadata: title and thumbnail match the content.
- The YouTube synthetic-content label set in Studio when generated realistic scenes are used. That is a production step, since the description does not carry it.

## Production template implied

Parameters for later threads (TTS cost, image/clip cost, Remotion render):

| Parameter | History-tragedy template (Minutos Finais) | Science-essay template (Desvende & Descubra) |
|---|---|---|
| Target length | 25–30 min | 45–52 min |
| Narration pace | 110–120 WPM (median per minute 111–118) | ~125–130 WPM |
| Script size | 2,800–3,500 words; **17k–21k characters** (+~5% for punctuation, so plan ~18k–22k chars for TTS) | ~6,500 words; **~42k–45k characters** |
| Chars per minute of video | ~690–720 | ~830 |
| Cold open / hook | 60–75 s, ending with the stated thesis at ~1:00–1:15 | ~4 min to the core question; journey frame at ~4:40 |
| Re-hook interval | explicit "detalhe" open loop every ~3–8 min (5–6 per video) | scale-shift markers every ~5–10 min |
| Acts | 10 beats (cold open, living place, warnings, event timeline, named micro-stories, mechanism, aftermath, twist, present day, callback close) | single journey outward by scale, bookended by one image |
| Shots | **8–10 per minute** (median 6–7 s); ≈ 200–290 shots per 25–29 min video | 3–4 per minute (median ~12 s, long CGI moves); ≈ 150–200 shots |
| Asset mix | AI image-to-video clips 35–60%; real archival/site photos and maps 18–42%; text cards / black 10–18%; drone/stock 3–12% | ~90% space CGI/stock (incl. agency footage), 3D diagrams |
| AI visuals per video | ≈ 70–170 generated shots, mostly 5–8 s animated clips from a still | few or none generated |
| On-screen text | centered caps cards on black: thesis, dates, numbers in red, keywords in yellow; yellow caption on archival; no burned-in narration subtitles | rare explanatory captions; persistent logo watermark |
| Transitions | hard cuts, dissolves, light-leak flashes, black dips | slow dissolves |
| Music | continuous bed start to end, under narration | sparser bed |
| Loudness (delivered) | ~ −15 to −16 LUFS integrated | ~ −18 LUFS |
| CTA | end only, ~30 s: thanks, like/subscribe ask, end-screen pointer, schedule, channel motto | end only, ~90 s: product pitch, then subscribe |
| Thumbnail | no text; one AI cinematic scene, human in peril foreground, disaster background | 1–2 huge words + one iconic image |
| Title | `A TRAGÉDIA DE <PLACE>: <consequence>` | `A PROVA De Que <claim> (E Por Que Isso é Assustador)` |
| Description | narrative teaser + method/source line + niche subscribe line + fixed schedule + ~10 hashtags | question + monetization links |
| Distribution | auto-dubbed EN/ES audio tracks + translated titles | pt only |
| Cadence | weekly, fixed slot (Saturday 18h) | — |

Outlier caveat [verified]: the same template yielded 2 videos above 1M and 13 below 330k on the same channel (median 24k). The template is necessary, not sufficient. Topic choice drove the outliers.
