# Bake-off: local pt-BR text-to-speech engines (blinded samples)

Measured 2026-12-02 on the maintainer's WSL2 machine (i7-10700K, 12 logical CPUs visible, 7.7 GB RAM, RTX 3060 12 GB, NVIDIA driver 621.01). Question: how do the local, open engines shortlisted in [../report.md](../report.md) read the same Brazilian Portuguese history excerpt, next to the offline voice the plugin already ships? The listening test is the maintainer's; this folder gives him 8 samples (audio on the release listed under "Audio files") whose engine he cannot see, plus a word-error measurement of each.

| Path | What it is |
|---|---|
| `amostra-A.wav` … `amostra-H.wav` | one file per blind sample, 24 kHz mono 16-bit PCM, loudness -16 LUFS (audio table below) |
| `reference-clip.wav` | the public-domain voice the cloning engines were given (provenance below) |
| [after-verdict/key.json](after-verdict/key.json) | the letter → engine and voice key, revealed after the verdict (see "Listening verdict"); the two post-verdict takes are in the audio table below |
| [onnx.md](onnx.md), [after-verdict/kokoro-onnx-pm_alex-spelled.wav](after-verdict/kokoro-onnx-pm_alex-spelled.wav) | Kokoro `pm_alex` on onnxruntime without PyTorch: install footprint, pinned files, WER, speed, memory, Windows run, espeak data path, licences; the WAV is the PyTorch-equivalent ONNX take of the spelled script |
| `gemini-kore.wav`, `gemini-charon.wav` | `gemini-kore.wav`, `gemini-charon.wav`: the paid voice the plugin uses today, same script and format, named openly as the anchor to listen against (not blinded) |

The key (letter → engine and voice) was kept out of this repository until the maintainer's listening verdicts were written down; it is now in [after-verdict/key.json](after-verdict/key.json), and the verdicts are under "Listening verdict" below.

**Listen first.** Write your verdict on each `amostra-*.wav` before reading past this point: the resource columns of "Results" (speed, memory, install size) together with "Engines tested" are enough to guess most letters, and so is the reference clip, which reveals which samples are clones.

## Audio files

The 13 WAV files are kept out of git, on the GitHub release [research-tts-bakeoff-2026-12-02](https://github.com/rodrigorjsf/studio/releases/tag/research-tts-bakeoff-2026-12-02) of this repository (published 2026-12-02, 37 MB). Each file below is byte-identical to the one the maintainer heard; check it against its sha256 after downloading.

| File | sha256 |
|---|---|
| [amostra-A.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-A.wav) | `7beb421932aea8dadba8388ac5ca8dae93bb9fb8f337efb8079a102b950ce2f0` |
| [amostra-B.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-B.wav) | `9e033e6b73f6a02a35e430699bda040ba7eb9a78bbccf1a2eaf65718f5948b77` |
| [amostra-C.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-C.wav) | `1d75f6f588a0bc3f688b1ab2c2b09a7ecf1ab40d5762763bfe5d6d1a3582a532` |
| [amostra-D.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-D.wav) | `425041f435cce7433dc54a29b4ec04d43c5844b4c3ca2d97f172a20255065577` |
| [amostra-E.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-E.wav) | `7fff8344bcb4e5288288392b30330bd8a5d0cfb5a64fa4e1c677936a33f4f012` |
| [amostra-F.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-F.wav) | `58f31d48ef38fc703f8e1984499e83a7934e02395dd0e6109024ffb45d8fc285` |
| [amostra-G.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-G.wav) | `d7fe9a0481693b5e701dd396591e088d7813869604b455c9230390bd36a2a835` |
| [amostra-H.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/amostra-H.wav) | `af456999df6bd73cc5a7822411c712a76da67c8cd8af0b4bcdf39e0c9a62fdb2` |
| [gemini-charon.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/gemini-charon.wav) | `118049c820da47280f4706b923261af9c3d6dafd2346ed9743657bb599693071` |
| [gemini-kore.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/gemini-kore.wav) | `561787cdf409dcda13a379d99535f9e6273022af906cbb4b28fca3b1b5738ce2` |
| [kokoro-onnx-pm_alex-spelled.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/kokoro-onnx-pm_alex-spelled.wav) | `ed02628f3a0585822238ceaeffff7b0064f5d85653ec875dcceb2cd1fee2110d` |
| [kokoro-pm_alex-spelled.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/kokoro-pm_alex-spelled.wav) | `ad6d55b4c518df4feeb0f97c0562d8cce7e10cebabe257817fe5701b610e691d` |
| [reference-clip.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/reference-clip.wav) | `1317ff81152f24f49607ec696cf61df95c5f95596d9b0d614f410dd44603e31d` |

## Method

- **Text:** [`roteiro.txt`](../../canal-dark/alignment-spike/roteiro.txt) of spike #58, 140 words about the Titanic, dense in names, dates and quantities. Every engine got the same raw text, digits included, except one sample (see "Caveats").
- **Synthesis:** one take per engine and voice, fixed seed 1234 where the engine takes one. Engines that need short inputs got one sentence at a time (the spike's splitter: after `.`, `!`, `?`, `:`, so 11 sentences), joined with 0.35 s of silence. GPU runs used the RTX 3060; CPU runs hid the GPU.
- **Same format for every sample:** mono, resampled to 24 kHz (soxr VHQ), leading and trailing silence trimmed to 0.25 s, integrated loudness set to -16 LUFS (ITU-R BS.1770, `pyloudnorm`; the delivered files measure -16.0 to -16.15 after limiting and 16-bit rounding), sample peaks held at -1 dBFS by a 5 ms-hold, 50 ms-release limiter where needed, written as 16-bit PCM without metadata, all with the same file time. The letter order was drawn with Python's `secrets` generator after the last sample was added.
- **Word error rate:** faster-whisper 1.2.1, `language="pt"`, `word_timestamps=True`, `vad_filter=True`, no prompt (the settings of `plugin/estudio/scripts/transcrever.py`), run on the normalised files the listener hears. Two models:
  - `small` (Systran CTranslate2 conversion, int8 on CPU), the instrument of [offline-voice.md](../../canal-dark/notes/offline-voice.md);
  - `large-v3-turbo` (the plugin's mirrored conversion, sha256 `e76620f8…`, the same file as `vendor.json`), float16 on GPU and int8 on CPU.
  
  Each transcript was scored by the spike's unchanged [`analyse.py`](../../canal-dark/alignment-spike/analyse.py): lower case, accents and punctuation removed, `difflib` alignment, edits divided by the 140 script words.
- **Speed and memory:** real-time factor (RTF) = synthesis wall time with the model already loaded, divided by the seconds of audio produced (below 1 is faster than real time). For the cloning samples the timed span includes building the voice prompt from the reference clip. Peak RAM is the resident memory of the whole process tree, sampled every 0.25 s. Peak VRAM is the device's used memory during the run minus the value just before it, because WSL reports no per-process GPU memory. Install size is the Python environment (or native runtime) plus the model files as downloaded.

## Results

| Sample | Length (s) | WER small (CPU int8) | WER turbo (GPU fp16) | WER turbo (CPU int8) | RTF GPU | RTF CPU | Peak VRAM (MiB) | Peak RAM (MiB) | Install (GB) |
|---|---|---|---|---|---|---|---|---|---|
| A | 65.3 | 0.107 | 0.150\* | 0.121\* | 4.047 | n/a | 5,504 | 4,375 | 11.30 |
| B | 52.8 | 0.121 | 0.079 | 0.057 | 0.043 | 0.28 | 1,290 | 1,684 | 7.00 |
| C | 67.1 | 0.171 | 0.129 | 0.136 | 0.065 | 0.85 | 1,662 | 708 | 1.60 |
| D | 58.0 | 0.129 | 0.086 | 0.100 | n/a | 0.04 | n/a | 307 | 0.24 |
| E | 52.9 | 0.093 | 0.064 | 0.064 | 0.061 | 0.28 | 1,324 | 1,693 | 7.00 |
| F | 77.0 | 0.171 | 0.136 | 0.136 | 1.408 | 6.49 | 4,484 | 4,986 | 10.00 |
| G | 75.4 | 0.207 | 0.136 | 0.121 | 0.061 | 0.93 | 1,666 | 699 | 1.60 |
| H | 70.0 | 0.121 | 0.114 | 0.250\* | 3.607 | 12.08 | 4,659 | 4,217 | 11.30 |

`\*`: inflated by an invented Whisper tail (6 to 20 extra words stamped in the last half second, after the real final word; see below). The audio does not contain them; read that sample's other WER columns.

`n/a`: not measured for that sample (the CPU-only engine has no GPU figure). The two largest engines were not run in full on CPU: their CPU RTF comes from the script's first sentence alone (about 7 s of audio), and their RAM column is the GPU run's (their first-sentence CPU runs peaked at 5.2 and 6.2 GiB of RAM, on a machine with 7.7 GB). The engine with two models was timed on CPU with one of them; its other sample shows `n/a`. Two samples of one engine differ in RTF GPU only because one of them was that engine's first call of the session (warm-up included). The engine with GPU and CPU builds was timed with its native CLI, whose "x real time" figure is reported as its inverse.

### How much the WER can be trusted

- **The floor is the transcriber, not the voice.** Most transcripts write `2.224` and `1.500` as "2 224" and "1 500", and spelled-out numbers ("vinte", "seis") sometimes come back as digits or the reverse. Each such case counts as one or two errors against the script's own spelling, so about 0.03 of every figure is number formatting. Proper names (`Rostron`, `Carpathia`) account for most of the rest in the good samples.
- **Processing alone moves the figure by about 0.03.** One take, transcribed with turbo on CPU, scored exactly what spike #58's stored transcript of the same voice scored before normalisation and about 0.03 worse after it. Differences below about 0.04 between samples are not meaningful.
- **Whisper sometimes invents a tail.** On a file that ends right after speech, a model can append a repeated copy of the last sentence in the final half second, every word stamped with the same time (one transcript ends "… lugar nos botes salva-vidas. Obrigado." after the real "para todos"). analyse.py counts those words as insertions, so a single column can jump (for example from about 0.11 to 0.25) while the other two stay close. All 32 transcripts were scanned for this; the affected cells carry `\*` in the table. Two other samples end with two or three short words after the last script word ("Vamos lá. Tchau.", "E aí") that could be either; they were left unmarked. A sample whose audio really repeats its last clause is not marked either, because you will hear it.
- **Check a high figure by ear.** Apart from the invented tails above, the high figures here come mostly from numbers skipped or misread (for example "dois mitos e vinte e quatro" for 2.224), which you can hear.

### References without audio (not in the blind set)

Spike #58 kept only transcripts, not audio, so these two paid voices could not be loudness-matched or blinded, and no paid API was called again. Their WER comes from the stored turbo transcripts (`out/wh-gemini-*.palavras.json`, made on CPU by `transcrever.py`), so they compare only with the "turbo (CPU int8)" column above, measured there on raw rather than normalised audio.

| Voice | WER turbo (CPU int8, raw audio) |
|---|---|
| Gemini `Charon` | 0.050 |
| Gemini `Kore` | 0.071 |

### Gemini references with audio (named, not in the blind set)

Generated again on 2026-12-02 by the maintainer, through the plugin's `narrate` tool in his own session (provider `gemini`, voices `Kore` and `Charon`, style "calm documentary narrator, Brazilian Portuguese", the same script), so the blind samples can be heard next to the paid voice. Normalised with the same `normalise.py` as the blind samples (24 kHz mono 16-bit, -16.0 LUFS, peak -1 dBFS) and scored with the same transcriber settings and `analyse.py`:

| Voice | Duration | WER small (CPU int8) | WER turbo (CPU int8) | WER turbo (GPU float16) |
|---|---|---|---|---|
| Gemini `Kore` | 63.8 s | 0.064 | 0.057 | 0.057 |
| Gemini `Charon` | 65.0 s | 0.079 | 0.057 | 0.057 |

Both land at the transcriber floor described above; the stored spike #58 figures (0.050 and 0.071) differ by less than the 0.04 that is meaningful here.

## Listening verdict

Rated by the maintainer on 2026-12-02, listening to `gemini-kore.wav` and `gemini-charon.wav` first, then the eight blind samples, before reading past "Listen first". Scale 1–5.

| Letter | Engine and voice | Rating | Maintainer's note |
|---|---|---|---|
| A | Qwen3-TTS 1.7B, clone | 1 | not good |
| B | Kokoro-82M `pf_dora` | 1 | not good |
| C | Magpie 357M `Jason` | 1 | not good |
| D | Piper `pt_BR-cadu-medium` (the plugin's offline voice today) | 1 | not good |
| E | Kokoro-82M `pm_alex` | 3 | should work well as the free voice; falls short reading numbers |
| F | Chatterbox pt-BR, clone | 1 | not good |
| G | Magpie 357M `Jason`, numbers spelled out | 1 | not good |
| H | Qwen3-TTS 1.7B, VoiceDesign | 1 | not good |

The Gemini references were rated "ótimos" (great).

**After the verdict.** To test whether E's number problem is the text, not the voice, the same engine and voice read the script with every number spelled out by hand (`scripts/roteiro-spelled.txt` of the bake-off: "mil novecentos e doze" for 1912, and so on), normalised the same way: [kokoro-pm_alex-spelled.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/kokoro-pm_alex-spelled.wav). WER turbo (CPU int8) 0.050 against the digit script, against 0.064 for E; 56.0 s of audio synthesised in 1.8 s on the GPU (RTF 0.033), 932 MiB peak VRAM. Rated by the maintainer the same day: **4, publishable**. Kokoro `pm_alex` is good enough as the free voice once numbers reach it spelled out.

## Reference clip for voice cloning

- **Source:** LibriVox recording of *Canaã* by José Pereira da Graça Aranha, chapter XI ("Capítulo XI"), read by **Marcio Caparica** (LibriVox reader 12710, whose profile links to a `.com.br` site). Book page: https://librivox.org/canaa-by-jose-pereira-da-graca-aranha/ ; file: https://archive.org/download/canaa_1901_librivox/canaa_13_aranha_128kb.mp3 (the item's `original` 128 kbps MP3, sha1 `1042ea28e9228b78c7157160d9e0504cc8c4f02e` as archive.org lists it, sha256 `a33968c6215c0fd89f73cc9d1ca78c9a57ec809b405033f8ea5f256db4706306`).
- **Licence:** public domain. The archive.org item carries the Creative Commons Public Domain Mark 1.0 (`http://creativecommons.org/publicdomain/mark/1.0/`), and LibriVox recordings are dedicated to the public domain. The text (1902) is in the public domain as well.
- **Cut:** 34.45 s to 53.55 s of that file (19.1 s), decoded to 44.1 kHz mono 16-bit, sha256 `1317ff81152f24f49607ec696cf61df95c5f95596d9b0d614f410dd44603e31d`. It starts and ends on sentence boundaries, with about 0.5 s and 0.3 s of room tone; the noise floor between phrases is about -58 dBFS.
- **Transcript** (checked against the 1902 edition's OCR at https://archive.org/download/chanaan00aranuoft/chanaan00aranuoft_djvu.txt, modern spelling, as read): "Sobre ele, o céu cavado, longínquo, desdobrava-se sereno e luminoso. O sol abrasava um mundo parado e morto. Ia errante e perdido, embebidos os olhos no que ali era a única vida, nas águas vagarosas, deslizando como alma expirante."
- **Not verified by ear:** that the reader's accent is Brazilian. The evidence is circumstantial (a Brazilian classic in a Brazilian-led LibriVox project, a `.com.br` site); listen to `reference-clip.wav` after the blind listening, before trusting the cloned samples' accent.

## Engines tested

Listed alphabetically, an order unrelated to the letters. Licences are the ones in the shortlist report; nothing here is legal advice.

| Engine | Voices in the blind set | Version and pinned files | Licence (code / weights) | Install notes and blockers |
|---|---|---|---|---|
| **Chatterbox Multilingual, pt-BR finetune** (Resemble AI) | 1: clone of the reference clip | Loader: the vendor's demo Space `ResembleAI/Chatterbox-Multilingual-TTS-pt-br` @ `9e515821e826`, its vendored `chatterbox` package (`ChatterboxTTS.from_local`). Weights: `ResembleAI/Chatterbox-Multilingual-pt-br` @ `b3952f18bc2e` (`t3_pt_br.safetensors`, `s3gen_v3.pt`) + `ResembleAI/chatterbox` @ `5bb1f6ee58e5` (`ve.pt`, `conds.pt`, `grapheme_mtl_merged_expanded_v1.json`). Python 3.10, torch 2.8.0+cu128, transformers 4.46.3 (the Space's pins). Defaults of the Space: exaggeration 0.5, CFG 0.5, temperature 0.8, `language_id="pt"`. | MIT / MIT | **Load recipe (unverified in the report) resolved:** `master`'s `ChatterboxMultilingualTTS.from_local` reads `s3gen.pt`, which the pt-BR repo does not ship (not tried further); the Space's own `tts.py` works: put the two pt-BR files next to the three base files in one folder and call `ChatterboxTTS.from_local(folder, device)`; it builds T3 with a 2454-token text vocabulary and loads `s3gen_v3.pt` with `strict=False`. Needs `setuptools<81` (librosa 0.10 and `resemble-perth` import `pkg_resources`). Every output carries the PerTh watermark. Full-script CPU run not attempted. |
| **Kokoro-82M** (hexgrad) | 2: `pm_alex` (male), `pf_dora` (female) | `kokoro` 0.9.4, `misaki` 0.9.4, official `KPipeline(lang_code="p")` (Brazilian Portuguese, espeak-ng `pt-br`); weights `hexgrad/Kokoro-82M` @ `f3ff3571791e` (`kokoro-v1_0.pth`, `voices/pm_alex.pt`, `voices/pf_dora.pt`). transformers pinned to 4.57.3 (the resolver otherwise picks 5.x). | Apache-2.0 / Apache-2.0; phonemizer GPL-3.0 (`phonemizer-fork` 3.3.2, `espeakng-loader` 0.2.4 ships the espeak-ng library and data) | **espeak-ng without root works** through the pip `espeakng-loader` wheel, with one trap: espeak-ng silently ignores a data path longer than about 160 characters and exits with `Error processing file '/home/runner/work/espeakng-loader/…/phontab'`. Fix: copy `espeak-ng-data` (19 MB) to a short path and call `EspeakWrapper.set_data_path(<short path>)` after importing `misaki.espeak`. The PyTorch install is CUDA-sized; a CPU-only torch wheel would be much smaller (not measured). |
| **Magpie TTS Multilingual 357M** (NVIDIA), v2607 | 2: speaker `Jason` (index 1) on the raw script, and the same speaker on the spelled-out script | Runtime: `NVIDIA/NeMo-Speech.cpp` v0.3.1 prebuilt `linux-x86_64-cpu` (sha256 `3613e324…`) and `linux-x86_64-cuda` (sha256 `b9e5e436…`) archives, `nemo-speech synthesize --language pt-BR`. Model stack pulled by `nemo-speech pull magpie`, pinned by its model index: `nvidia/magpie_tts_multilingual_357m` @ `19806879b16d` (`v2607.f16.gguf` + tokenizer, including `pt_br_prondict-v1.0.dict`), NanoCodec decoder @ `fc00890b604a` (F16 GGUF). | Apache-2.0 (runtime) / NVIDIA Open Model License (model and codec) | **No blocker; the C++ binary speaks pt-BR**, so NeMo (Python) was not needed. **It drops every digit**: "15", "1912", "705", "82", "1914" are silently skipped, since the v2607 tokenizer expects normalised text and the release ships no Portuguese text-normalisation grammar (its `itn_configs` cover ar, de, en, es, fr, hi, zh). With spelled-out numbers it reads them. The pulled model is F16; the fused CUDA path needs a Q8_0 conversion and 48+ SMs (the RTX 3060 has 28), so it ran unfused. On CPU, 4 to 6 threads were fastest; 12 threads ran about four times slower. All five speakers (Aria, Jason, John, Leo, Sofia) are English voices; mean WER on CPU takes ranged 0.12 to 0.18. |
| **Piper** `pt_BR-cadu-medium` (reference: the plugin's offline voice) | 1 | `piper-tts` 1.8.0 (onnxruntime 1.32.0), voice `rhasspy/piper-voices` @ `03b8afc6a42a`, the files the plugin vendors (sha256 `d5a662e3…` for the `.onnx`). Whole script in one call, as spike #58's `piper_gen.py`. | GPL-3.0-or-later / CC0 voice | None. A new take, not the spike's (whose audio was not kept). |
| **Qwen3-TTS 12Hz 1.7B** (Alibaba Qwen) | 2: VoiceDesign narrator from a text prompt; clone of the reference clip | `qwen-tts` 0.1.1 (official package, `Qwen3TTSModel`), torch 2.8.0+cu128, transformers 4.57.3, `attn_implementation="sdpa"` (FlashAttention 2 not installed), bfloat16 on GPU and float32 on CPU. Weights: `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign` @ `5ecdb67327fd` (`model.safetensors` sha256 `391e8db2…`) and `Qwen/Qwen3-TTS-12Hz-1.7B-Base` @ `fd4b25438912`, sharing the 12 Hz speech tokenizer (sha256 `836b7b35…`). `language="Portuguese"`, the model's generation defaults (sampling, temperature 0.9, top-k 50, repetition penalty 1.05). | Apache-2.0 / Apache-2.0 | No blocker. VoiceDesign prompt (English, as the model card's examples): "Male narrator in his forties, native Brazilian Portuguese speaker with a neutral Brazilian accent (Brazil, not Portugal). Deep, warm, calm baritone voice for a history documentary: measured pace, clear diction, serious and composed tone, gentle pauses between sentences, no excitement." Clone mode: the Base model's `create_voice_clone_prompt(ref_audio, ref_text)` with the 19.1 s reference and its transcript (in-context mode, not x-vector only), then `generate_voice_clone` per sentence; no reference words leaked into the output. Base weights sha256 `38fc7fc5…`. Run one sentence at a time with the non-streaming API and without FlashAttention 2; the vendor's streaming path and FlashAttention were not tried. Each model is a separate 4.3 GB download, so design and clone together need about 8.6 GB of weights. |

## Caveats

- **One take each.** Sampling engines differ run to run; the seed is fixed, but nothing was averaged and nothing was cherry-picked.
- **One sample read a spelled-out copy of the script** (numbers written as words, e.g. "mil novecentos e doze"), because its engine skips digits entirely; it is scored against the original script like every other sample. Which letter it is is in the key.
- **The engine with five fixed speakers** was run with all five on CPU; the speaker kept is the one whose mean WER (small and turbo) was within one word of the best and that fits the brief of a male narrator.
- **Bandwidth differs by engine.** Two engines produce 22.05 kHz audio; resampling to 24 kHz adds no content above 11 kHz, so those samples sound slightly duller than the 24 kHz ones regardless of voice quality.
- **CPU timings ran next to downloads** (other installs on the same machine used the network, rarely the CPU; load average was logged with each run, 0.3 to 2.2).
- **Not measured:** speaker similarity of the clones, run-to-run variance, Windows and macOS, long-form (multi-minute) reads.

## Reproduce

Scripts, logs and per-run JSON stay in the session scratchpad, not here. The steps: create one `uv` venv per engine (Python 3.10, `torch==2.8.0+cu128` shared by the three PyTorch engines), download the pinned files listed under "Engines tested", synthesize `roteiro.txt`, normalise, transcribe with both faster-whisper models, score with `analyse.py`.
