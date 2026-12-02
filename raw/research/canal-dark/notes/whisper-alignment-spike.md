# Spike: whisper alignment of a known script, per voice (ticket #58)

Measured on 2026-11-30 on the maintainer's WSL2 machine (CPU only). Question: how well does the local speech model place a known script's words in time, per voice, and which independent instrument can check the sync so that the check can fail on its own (ADR 0012)? Scripts, the script text and every word-timing file are in [../alignment-spike/](../alignment-spike/); the audio is not kept.

## Decision (maintainer, 2026-11-30)

- **Timings:** the Narração's word timings come from `transcrever.py` (faster-whisper `large-v3-turbo`) on the final narration, matched word by word to the approved script, for every provider: one path, whatever the voice returns.
- **Sync check:** an independent recognizer, **Vosk** with `vosk-model-small-pt-0.3` (Kaldi, 52 MB unpacked), checks the clock **around** each Palavra-gatilho: the script's content words (three letters or more) within about ±3 s that both instruments heard must agree within **0.5 s**. With no such neighbour heard by both, the check is **inconclusive**, never passed.
- **Not measured, accepted as a gap:** Chirp 3 HD and ElevenLabs (no keys); Azure Speech only through a proxy (below); narrations of one take of about 60 s, never the multi-chunk 25-minute case.

## Method

- **Script:** [roteiro.txt](../alignment-spike/roteiro.txt), 140 words of a history narration (the Titanic), dense in names, dates and quantities.
- **Voices**, one take each:
  - **Microsoft neural pt-BR** `AntonioNeural`, `FranciscaNeural`, `ThalitaMultilingualNeural` through `edge-tts` ([edge_gen.py](../alignment-spike/edge_gen.py)). These are the voices Azure Speech sells, through Microsoft's consumer endpoint, not the plugin's Azure path. They return the synthesizer's own word boundaries, used here as the **reference**.
  - **Piper** `pt_BR-cadu-medium` ([piper_gen.py](../alignment-spike/piper_gen.py)). It returns no alignments (`include_alignments=True` gave none).
  - **Gemini** `Charon` and `Kore`, through the plugin's own `narrate` tool and the maintainer's key (spike [#52](key-path-spike-wsl.md)): 56.8 s and 56.2 s, `timings: null`, US$0.026 together.
- **Instruments:**
  - `plugin/estudio/scripts/transcrever.py` with `large-v3-turbo` from the Preparação's Release mirror, about 20–38 s per take on CPU.
  - [vosk_words.py](../alignment-spike/vosk_words.py) (`vosk` 0.3.45 from PyPI).
- **Scoring:**
  - [analyse.py](../alignment-spike/analyse.py) matches a transcript to the script with `difflib` (lower-case, accents and punctuation removed) and measures each start against the reference.
  - [agree.py](../alignment-spike/agree.py) measures whisper against Vosk on the words both heard.

## Results

### whisper against the synthesizer's word boundaries

| Voice | WER | timed words | median | p90 | max | ≤ 0.1 s | ≤ 0.25 s |
|---|---|---|---|---|---|---|---|
| AntonioNeural | 0.064 | 125 | 0.030 s | 0.100 s | 0.877 s | 0.896 | 0.960 |
| FranciscaNeural | 0.043 | 127 | 0.025 s | 0.095 s | 0.275 s | 0.929 | 0.992 |
| ThalitaMultilingualNeural | 0.050 | 126 | 0.034 s | 0.095 s | 0.340 s | 0.905 | 0.984 |

- **Transcription errors** (WER, every voice):
  - Gemini Charon 0.050, Kore 0.071; Piper 0.071.
  - Whisper missed `2224` and `1500` in all 6 voices: it writes "2 224", which is a number format, not a mishearing.
  - It also missed `Rostron` in 6 voices (as "hostel", "rostrom", "rostrum", "hossram"), `Carpathia` in 5, and `popa`, `salva-vidas` and `botes` in 3.
- **The wrong words are proper names and numbers, but their timing is right.** The script word is known, so only the start time matters: a misheard name still sits between correctly timed neighbours.

### whisper against Vosk, content words only (three letters or more)

| Voice | words both heard | p90 | max | ≤ 0.3 s | ≤ 0.5 s |
|---|---|---|---|---|---|
| AntonioNeural | 84 | 0.13 s | 0.40 s | 0.976 | 1.000 |
| FranciscaNeural | 86 | 0.12 s | 0.36 s | 0.988 | 1.000 |
| ThalitaMultilingualNeural | 86 | 0.11 s | 0.35 s | 0.988 | 1.000 |
| Piper cadu | 88 | 0.12 s | 0.47 s | 0.966 | 1.000 |
| Gemini Charon | 83 | 0.226 s | 0.41 s | 0.964 | 1.000 |
| Gemini Kore | 85 | 0.14 s | 0.36 s | 0.965 | 1.000 |

- **One-letter and two-letter words are left out.** With them in, the worst pairs were all "o" or "a" (up to 1.35 s), because a short word has several possible matches in the script.
- **Vosk against the reference** (Microsoft voices), all words: median 0.050–0.055 s, p90 0.072–0.088 s, 99–100 % within 0.25 s.
- **What Vosk does not hear:** it reached 110–114 of the 140 script words. It missed **every proper name** (Smith, Edward, Jack, Phillips, Carpathia, Arthur, Rostron, William, Alden) and **every number** (15, 1912, 2224, 1500, 705, 82, 1914) in all 6 voices. The small model has no such words, and it spells numbers out. This is why the check reads the clock **around** the trigger, not the trigger word itself.

### The check fails when it should

- Whisper timings of Gemini Charon against Vosk on Gemini Kore (a different take of the same script): p90 1.024 s, max 1.21 s, **80 % of content words beyond 0.5 s**.
- Charon's whisper timings shifted by 1.0 s against Charon's own Vosk: minimum 0.59 s, **100 % beyond 0.5 s**.

## Caveats

- **Piper:** its sentence chunks were first tried as a coarse reference and dropped. The splitter cut the script at ":" into 11 sentences against Piper's 10 chunks, and chunk starts include leading silence. Piper is reported through whisper–Vosk agreement only, like Gemini.
- **Vosk's licence:** the `vosk` package is published by Alpha Cephei; neither its PyPI metadata nor the model archive (whose `README` says only "Portuguese model for android") states a licence. Before shipping, read both licences at their source, then mirror the model on a GitHub Release (ADR 0006) and list the hosts.
- **Takes:** one take per voice; the provider's run-to-run variance (Piper is random per run) is not measured.
