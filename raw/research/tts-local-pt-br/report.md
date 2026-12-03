# Local, free, commercially usable pt-BR text-to-speech engines (2026-12-02)

Researched 2026-12-02. Question: which open engines narrate Brazilian Portuguese (pt-BR) locally and for free, under licences that allow (a) commercial use of the audio on a monetized YouTube channel and (b) installation or redistribution by a third-party MIT plugin as a separate process.

Nothing was installed, built or listened to. Every number is the publisher's own claim unless marked "measured here" (none are). Quality evidence is therefore thin everywhere: the listening bake-off is the real test.

Labels: **[verified]** = read in a model card, licence file, README, repo metadata or paper fetched this session (`curl`/`gh api`/HF API). **[unverified]** = inference, absence of evidence, or a claim I could not confirm. HF = `https://huggingface.co`.

Already covered elsewhere and not repeated: Piper `cadu` WER and licence chain (`raw/research/canal-dark/notes/offline-voice.md`), the paid/keyed providers and the exclusion of XTTS-v2, F5-TTS pt-BR, Fish and unofficial edge-tts (`raw/research/canal-dark/notes/tts-providers-pt-br.md`), Concat's pt-BR Kokoro front-end (`raw/research/concat/report.md`).

## 0. Headline findings

1. **The 2026-11-30 notes only looked at a narrow slice.** Most of the following were already public (Qwen3-TTS since January, Magpie `pt` since July) or are two weeks old (Libra-TTS, Kitten 2 mini, ZONOS3-Mini). Permissively licensed models with explicit Portuguese that the earlier notes did not cover: Qwen3-TTS (Apache-2.0, 2026-01), NVIDIA Magpie TTS Multilingual v2607 (NVIDIA Open Model License, pt added 2026-07-21), Libra-TTS (Apache-2.0, 2026-11-19), Kitten TTS 2 mini (Apache-2.0, four pt-BR voices), Supertonic 3 (OpenRAIL-M), ZONOS3-Mini (Apache-2.0, 2026-11-09).
2. **Two of the previously "known" candidates change status.** Chatterbox now has a dedicated pt-BR finetune (`ResembleAI/Chatterbox-Multilingual-pt-br`, MIT) but the PyPI package (0.1.7, 2026-03-26) predates the V3 checkpoints; the repo's `master` loads them. Kokoro's pt-BR voices still need the GPL eSpeak NG phonemizer.
3. **Among the new engines, only Magpie TTS (via NeMo-Speech.cpp) combines prebuilt Windows/macOS/Linux binaries, a published CPU real-time figure (2.7x), a commercial-use licence and a pt quality number (CER 2.91%).** (Piper has the same properties with an older, flatter voice and a 13.6% measured WER.) Magpie's catch: five fixed English-named voices, no cloning, text normalization required, 20 s per chunk.
4. **Nobody publishes pt-BR-specific MOS.** The only pt numbers are WER/CER from the publishers' own benchmarks (Qwen3-TTS paper, Magpie card, Supertonic README, Libra card). None separate pt-BR from pt-PT.
5. **Word timestamps: none of the candidates documents TTS-side word timing for Portuguese.** The plugin's aligner path (timing spike #58) stays necessary. ZONOS3-Mini ships a forced aligner (FuseAlign) but for speech editing, not documented for synthesis output [verified, §3.9].

## 1. Ranking summary

| # | Engine | pt-BR | Code / weights licence | Commercial + separate-process redistribution | CPU realistic | Worth bake-off |
|---|---|---|---|---|---|---|
| 1 | Chatterbox Multilingual pt-BR | dedicated pt-BR finetune, cloning | MIT / MIT | yes | no evidence; GPU in practice | yes |
| 2 | Qwen3-TTS 12Hz (0.6B / 1.7B) | generic `Portuguese`, cloning + VoiceDesign | Apache-2.0 / Apache-2.0 | yes | via community C++ port, unmeasured | yes |
| 3 | Magpie TTS Multilingual 357M v2607 | generic `pt`, 5 fixed voices | Apache-2.0 runtime / NVIDIA Open Model License | yes, with notice and licence copy | yes, 2.7x real time published | yes |
| 4 | Libra-TTS | generic `pt`, 8 voices | Apache-2.0 / Apache-2.0 | yes | ONNX, 2.4x real time published (Mac CPU) | yes (risk: 2 weeks old) |
| 5 | Kitten TTS 2 mini | `Portuguese (Brazil)`, 4 voices + 9 English voices that speak pt | Apache-2.0 / Apache-2.0 | yes; pt goes through GPL-3 eSpeak NG, process-separate | yes, 83 MB int8 (pip default pulls PyTorch) | yes (tiny tier) |
| 6 | Supertonic 3 | generic `pt`, 10 preset voices | MIT / OpenRAIL-M | yes with use-based restrictions carried | yes, RTF 0.012 on M4 Pro CPU | maybe (upstream archived) |
| 7 | Kokoro-82M | `pt-br` voices pf_dora, pm_alex, pm_santa | Apache-2.0 / Apache-2.0 | yes but espeak-ng GPL-3 phonemizer | yes | maybe (control) |
| 8 | ZONOS3-Mini | `Portuguese`, 2 voices | MIT / Apache-2.0 | yes | yes via ggml, source build only | no (footprint) |
| 9 | VoxCPM2 | generic `pt`, cloning + design | Apache-2.0 / Apache-2.0 | yes | no (~8 GB VRAM) | no (GPU-only duplicate of #2) |
| 10 | Piper cadu / jeff / faber | native pt-BR | GPL-3.0 engine (separate process) / CC0 chain | yes | yes, RTF about 0.06 | already the baseline |

## 2. Ruled out

| Engine | Reason | Evidence |
|---|---|---|
| OmniVoice (k2-fsa) | Weights CC-BY-NC "due to constraints from its training data (e.g., Emilia)" | HF `k2-fsa/OmniVoice` README, License section [verified] |
| Fish Audio S2 / S1-mini / fish-speech 1.5, Higgs TTS 3 | Non-commercial or custom research licence | HF API: `fishaudio/s1-mini` cc-by-nc-sa-4.0, `fish-speech-1.5` cc-by-nc-sa-4.0, `bosonai/higgs-tts-3-4b` licence `boson-higgs-tts-3-research-and-non-commercial-license` [verified] |
| Voxtral-4B-TTS | CC-BY-NC-4.0 | HF API `mistralai/Voxtral-4B-TTS-2603` [verified] |
| MMS-TTS `por` (Meta) | CC-BY-NC-4.0 | HF API `facebook/mms-tts-por` [verified] |
| Llasa-1B-Multilingual, OuteTTS 1.0, Phonon-40m-pt, Reverb-TTS | CC-BY-NC / CC-BY-NC-SA | HF API tags [verified] |
| Spark-TTS | Weights CC-BY-NC-SA-4.0 (code `SparkAudio/Spark-TTS` Apache-2.0) and English/Chinese only | HF `SparkAudio/Spark-TTS-0.5B`; `gh api` [verified] |
| VibeVoice-Realtime-0.5B | Portuguese is an "experimental" voice; the card limits the model to "research purposes" and lists unsupported languages as out of scope | HF `microsoft/VibeVoice-Realtime-0.5B` README, "Direct intended uses" and "Out-of-scope uses" [verified] |
| IndexTTS-2 / 2.5 | Custom "bilibili Model Use License Agreement" with revenue and MAU triggers and an AI-training ban; Portuguese not listed | `index-tts/index-tts` LICENSE lines 18 and 28; README [verified] |
| Orpheus multilingual research release | Weights Apache-2.0 (checked `3b-es_it-ft`, `3b-fr-ft`, `orpheus-3b-0.1-ft`), code `canopyai/Orpheus-TTS` Apache-2.0, but the published language packs are de, es+it, fr, ko, zh, hi; no pt | HF `canopylabs` model list; `gh api` [verified] |
| Higgs Audio v2 / Higgs TTS 2 | Weights `license: other` (LICENSE file not read, [unverified]); languages en, zh, de, ko; code licence not checked | HF API `bosonai/higgs-tts-2-3b-base` [verified] |
| CosyVoice 2 / Fun-CosyVoice3 | Apache-2.0 but nine languages without Portuguese | HF `FunAudioLLM/Fun-CosyVoice3-0.5B-2512` README, "Language Coverage" [verified] |
| Dia 1.6B, Sesame CSM-1B, Kyutai TTS 1.6B | English only (Dia, CSM: card says other languages "likely won't do well") or English/French (Kyutai). Licences: Dia weights and code Apache-2.0; CSM weights Apache-2.0, code repo not located [unverified]; Kyutai weights CC-BY-4.0, code (`delayed-streams-modeling`) Apache-2.0 | HF API card language and licence fields; CSM README FAQ line 391; `gh api` [verified] |
| Zonos v0.1 | Apache-2.0 code and weights, but English, Japanese, Chinese, French, German only (successor ZONOS3-Mini does have Portuguese) | HF `Zyphra/Zonos-v0.1-transformer` README line 80; `gh api repos/Zyphra/Zonos` [verified] |
| VibeVoice-1.5B | MIT code and weights, English and Chinese only, "limited to research purpose use" | HF `microsoft/VibeVoice-1.5B` README lines 56, 64; `gh api` [verified] |
| MeloTTS, OpenVoice v2 | No Portuguese (MeloTTS lists English, Spanish, French, Chinese, Japanese, Korean) | MeloTTS README table [verified]; OpenVoiceV2 card languages en, zh [verified] |
| Sopro v2 turbo | European Portuguese ("English, European Portuguese, French, and German") | HF `samuel-vitorino/sopro-v2-turbo` README line 34 [verified] |
| MOSS-TTS v1.5 | 8B backbone ("MossTTSDelay-8B"), beyond 12 GB VRAM in bf16 [unverified arithmetic: 8B x 2 bytes = 16 GB]; flag for pt is the European flag | HF `OpenMOSS-Team/MOSS-TTS-v1.5` README [verified] |
| MOSS-TTS-Nano-100M | Card says "treat the repository as not yet licensed for redistribution" if the LICENSE file is absent; Libra's own table puts its 10-language average WER at 8.83% (a competitor's measurement) | HF README "License"; Libra card [verified] |
| Coqui VITS `tts_models/pt/cv/vits` | Model by `@NeonGeckoCom`, licence bsd-3-clause, trained on Common Voice (single voice, pt-BR vs pt-PT mix unknown); engine `coqui-ai/TTS` is stale (last push 2024-08-16), the Idiap fork is MPL-2.0 and active. Not credible against newer models; quality [unverified] | `TTS/.models.json`; `gh api repos/coqui-ai/TTS` [verified] |
| Parler-TTS mini multilingual v1.1 | Apache-2.0, supports Portuguese, but is a 2024-12 description-prompted model trained on CML-TTS and MLS (CC-BY data, attribution questions) with no long-form or pt-BR evidence | HF README [verified]; quality [unverified] |
| Bark | MIT, `pt` listed, but 2023 model, no maintenance since 2023-10 and no long-form stability | HF API `suno/bark` lastModified 2023-10-04 [verified]; instability [unverified] |
| Piper `edresson-low`, `faber` | edresson is not on the commercial list; faber needs CC BY credit to the hifi_tts_92 base | `offline-voice.md` licence table [verified earlier] |
| Piper pt-PT voice | European, not pt-BR | `rhasspy/piper-voices` tree [verified, only pt_BR voices listed under `pt/pt_BR`] |
| XTTS-v2, F5-TTS pt-BR, edge-tts, Fish API | Already excluded | `tts-providers-pt-br.md` |

## 3. Candidate sheets

### 3.1 Chatterbox Multilingual pt-BR (Resemble AI)

| Item | Finding | Source |
|---|---|---|
| pt-BR | Dedicated single-language finetune "optimized for Portuguese as spoken in Brazil", locale `pt-BR`, Chatterbox language id `pt`. A separate `pt-pt` finetune exists, so Brazil is not conflated with Portugal. | HF `ResembleAI/Chatterbox-Multilingual-pt-br` README [verified]; chatterbox README "Single Language Pack" table [verified] |
| Voices / cloning | Zero-shot cloning from a reference clip. **The pt-BR repo has no built-in voice** (no `conds.pt`, no `ve`); the demo Space feeds a Resemble-hosted sample `pt_br_f2.wav` as `audio_prompt_path`, whose rights are not stated. A bake-off and a shipped plugin therefore need a pt-BR reference clip with clear rights (the user's own voice, or a CC0 clip). The clip must match the language tag or the output inherits its accent. | chatterbox README "Original Chatterbox Tips"; HF tree of the pt-BR repo; Space `app.py` lines 13-22, 72-82 [verified] |
| Licence, code | MIT (`resemble-ai/chatterbox`, PyPI `chatterbox-tts` 0.1.7 "MIT License") | `gh api repos/resemble-ai/chatterbox`; PyPI JSON [verified] |
| Licence, weights | MIT (HF API `cardData.license` of both repos) | [verified] |
| Watermark | Every output carries an imperceptible PerTh watermark; `resemble-perth` is MIT. Does not affect commercial use; it is embedded in the audio. | chatterbox README; `gh api repos/resemble-ai/Perth` [verified] |
| Runtime | Python + PyTorch. `device = "cuda"  # or "cpu" / "mps"`. PyPI pins `torch==2.6.0`, `transformers==5.2.0`, `gradio==6.8.0`, `numpy<2` on Python < 3.13. | README; PyPI `requires_dist` [verified] |
| Loading pt-BR | PyPI 0.1.7 is dated 2026-03-26; V3 landed in `master` on 2026-05-01 and 2026-06-10. `mtl_tts.py` (master) accepts any `*.safetensors` name as `t3_model` and reads `ve.pt` and `s3gen.pt` from the checkpoint directory; the pt-BR repo ships neither (it has `s3gen_v3.*`), so a working directory must be assembled by hand from the base repo plus the pt-BR T3. The demo Space instead imports a vendored copy (`chatterbox.src.chatterbox.tts.ChatterboxTTS.from_pretrained`), and how it maps the pt-BR files is not visible in `app.py`. **Exact load recipe for the pt-BR checkpoint is [unverified]; test it before promising anything.** | PyPI JSON; `gh api .../commits`; `mtl_tts.py` lines 21-67, 185-222; Space `app.py` lines 4-5, 39 [verified] |
| Download | pt-BR repo: `t3_pt_br.safetensors` 2,143,990,296 B + `s3gen_v3.safetensors` 1,056,381,804 B + tokenizer JSON 69,989 B. The shared `ve.safetensors` (5.7 MB) and `s3gen` live in the base repo, so about 3.2 GB plus about 1 GB of PyTorch/CUDA wheels. | HF tree API [verified]; PyTorch wheel size [unverified] |
| VRAM / RAM | Not published. 0.5B Llama backbone in float32. [unverified] | README "0.5B Llama backbone" [verified]; VRAM [unverified] |
| CPU speed | Not published for Multilingual. Only Chatterbox-Nano (English, 110M) is stated "3x faster than realtime on 8 CPU cores". | README [verified] |
| Word timestamps | None documented | README [verified absence] |
| Maturity | Repo 28,358 stars; last push 2026-11-04; PyPI releases irregular (0.1.4 2025-09, 0.1.5/0.1.6 2025-12, 0.1.7 2026-03). pt-BR repo created 2026-04-22, 21 likes, 0 downloads shown by the API. | `gh api`; PyPI; HF API [verified] |
| Quality evidence | None published for pt-BR (no MOS, no WER on the card). Marketing demo page only. | HF card [verified absence] |

Footprint note: this is the heaviest realistic install of the shortlist (PyTorch + 3.2 GB), and the earlier research already measured the same shape (`offline-voice.md`: "needs PyTorch and about 2 GB").

### 3.2 Qwen3-TTS 12Hz (Alibaba Qwen)

| Item | Finding | Source |
|---|---|---|
| pt-BR | Portuguese is one of 10 languages (zh, en, ja, ko, de, fr, ru, pt, es, it). The README and card never say Brazil or Portugal, and no dialect profile exists for Portuguese (dialect profiles are Chinese). | `QwenLM/Qwen3-TTS` README lines 50, 75-79; grep for "brazil/european" found nothing [verified] |
| Voices | `CustomVoice` ships 9 preset timbres whose native languages are Chinese, English, Japanese and Korean only (Vivian, Serena, Uncle_Fu, Dylan, Eric, Ryan, Aiden, Ono_Anna, Sohee); each "can speak any language supported". No native Portuguese preset. `Base` clones from a 3-second reference clip. `1.7B-VoiceDesign` creates a voice from a text description with no reference clip. | README lines 75-79, 187-200 [verified] |
| Licence | Code Apache-2.0 (`gh api`); every checked checkpoint (`0.6B-Base`, `1.7B-Base`, `0.6B/1.7B-CustomVoice`, `1.7B-VoiceDesign`) `apache-2.0` | [verified] |
| Runtime | Python `qwen-tts` (PyTorch, bf16, optional flash-attn); vLLM-Omni day-0 support. Community C++17/GGML port `ServeurpersoCom/qwentts.cpp` (MIT, 220 stars, pushed 2026-11-17) with GGUF weights under Apache-2.0: "Runs on CPU, CUDA, Metal, Vulkan". | README; HF `Serveurperso/Qwen3-TTS-GGUF` card; `gh api` [verified]; GGUF quality vs reference [unverified] |
| Download | Safetensors: 1.7B 3,833,402,552 B, 0.6B CustomVoice 1,811,626,576 B, plus a speech tokenizer. GGUF: 0.6B Q4_K_M 605-629 MB, 1.7B Q4_K_M 1.18-1.22 GB, tokenizer Q4_K_M 255 MB. | HF tree APIs [verified] |
| VRAM / RAM / CPU RTF | Not published by Qwen. The Libra card (a third party) reports Qwen3-TTS 0.6B at 3.8 GB and 1.7B at 5.8 GB peak on an Apple M5 Max under MLX. No CPU RTF found. | Libra README "Speed" [verified as the third party's claim]; CPU RTF [unverified] |
| Word timestamps | None documented | README [verified absence] |
| Maturity | Released January 2026; 14,833 stars; last push 2026-03-17; no GitHub releases surfaced by the API (`gh api .../releases` returned an empty first page). | `gh api` [verified] |
| Quality evidence (pt) | Tech report Table 6, WER on a multilingual test set, Portuguese: 12Hz-1.7B-Base 1.526, 12Hz-0.6B-Base 2.254, MiniMax-Speech 1.877, ElevenLabs Multilingual v2 1.331. Table 9 (target-speaker CustomVoice), Portuguese: 12Hz-1.7B 2.681, 12Hz-0.6B 3.219, GPT-4o-Audio-Preview 1.504. Speaker similarity pt 0.817 (1.7B Base). The authors call Portuguese "highly competitive" but concede GPT-4o keeps "a slight edge in ... Portuguese". No MOS. | arXiv 2601.15621, Tables 6 and 9 and surrounding text [verified] |

### 3.3 NVIDIA Magpie TTS Multilingual 357M (v2607)

| Item | Finding | Source |
|---|---|---|
| pt-BR | `pt` added in v2607 (2026-07-21). Training data for pt: CML-TTS Portuguese, "Brazilian Portuguese Merged Speech Dataset" (`firstpixel/pt-br_char`), TTS-Portuguese Corpus (Edresson, Brazilian). The card never says "pt-BR" for the model itself. | HF `nvidia/magpie_tts_multilingual_357m` README, training dataset table [verified]; the Edresson corpus being Brazilian is general knowledge [unverified here] |
| Voices | Exactly 5 speakers: Aria, Jason, Leo, Sofia, John Van Stan, all described as English speakers who speak all 12 languages. "We have removed zero-shot capabilities of this model for this release", so no cloning. Accent of English-origin voices in Portuguese is [unverified]. | README line 79, "Technical Limitations" [verified] |
| Licence, weights | NVIDIA Open Model License: "Models are commercially usable. ... NVIDIA does not claim ownership to any outputs". Redistribution allowed; a distributor must give recipients a copy of the licence and a Notice file with "Licensed by NVIDIA Corporation under the NVIDIA Open Model License". Licence terminates if you bypass a model "Guardrail" or sue NVIDIA over IP in the model. The grant is "revocable" (Section 2.1), NVIDIA "may update this Agreement" and you must then comply or cease use, and use "must be consistent with NVIDIA's Trustworthy AI terms", a separate document I did not fetch [unverified content]. Card says "ready for commercial use". The Cosmos attribution clause applies to Cosmos models only. | `nvidia.com/.../nvidia-open-model-license` (fetched and read); README line 81 [verified] |
| Licence, runtime | `NVIDIA/NeMo-Speech.cpp` Apache-2.0; `NVIDIA-NeMo/Speech` Apache-2.0 | `gh api` [verified] |
| Licence, codec | NanoCodec decoder `nvidia/nemo-nano-codec-22khz-1.89kbps-21.5fps`: same NVIDIA Open Model License | HF API [verified] |
| Runtime | (a) NeMo Python framework (`pip install nemo_toolkit[tts]@main`, PyTorch); card lists Riva/Triton/TensorRT-LLM and "Supported Hardware" as Ada/Ampere/Hopper datacentre GPUs, Linux. (b) **NeMo-Speech.cpp**: native C++ runtime and `nemo-speech` CLI; v0.3.1 released 2026-12-02 with prebuilt archives for Linux x86_64/aarch64 (cpu, cuda, vulkan), macOS arm64/x86_64 (cpu, metal), Windows x86_64 (cpu, cuda, vulkan) and Windows aarch64 (cuda). Installer scripts `install.sh` / `install.ps1`; `nemo-speech pull magpie` downloads the model stack. | README; `docs/install.md`; `gh api repos/NVIDIA/NeMo-Speech.cpp/releases` [verified] |
| Download | `magpie_tts_multilingual_357m.v2607.q8_0.gguf` 331,812,192 B (f16: 568,663,392 B; `.nemo` 1,470,208,000 B) + NanoCodec decoder GGUF 78,823,104 B. About 410 MB for the Q8 stack. | HF tree APIs [verified] |
| CPU speed | NeMo-Speech.cpp README: Q8_0, 186 ms chunks, **CPU 2.7x real time** (time to first audio 203 ms), RTX 4090 60x real time. Benchmark CPU is an Intel Core i7-11700K, 8 threads. A 12-CPU WSL2 box should be comparable [unverified]. | README "Performance"; `BENCHMARK.md` lines 71-106 [verified] |
| VRAM / RAM | Not published for the GGUF path. Weights 332 MB + 79 MB suggest well under 1 GB [unverified]. | |
| Word timestamps | None documented for TTS in NeMo-Speech.cpp (it does ship ASR with word timestamps, a different model). | README [verified absence] |
| Limits | Standard mode generates "up to 20 seconds of speech at a time"; long-form mode wants punctuation and capitalisation; "Text normalization is required" (numbers, dates, units). Output 22.05 kHz, 16-bit mono. | README "Technical Limitations", line 138 [verified] |
| Maturity | Magpie v2512 (Jan 2026), v2602, v2607; runtime v0.3.1 on 2026-12-02 (0.3.0 earlier), 286 stars; both repos pushed 2026-12-02. | HF card; `gh api` [verified] |
| Quality evidence (pt) | CER 2.91% and speaker similarity 0.753 on CML-TTS Portuguese (v2607). Self-reported by NVIDIA; Libra's table lists Magpie-357M at 1.77% English WER, no pt. | HF card evaluation table [verified] |

### 3.4 Libra-TTS (Ekam)

| Item | Finding | Source |
|---|---|---|
| pt-BR | `pt` listed among 16 languages; a "Portuguese . Sofia" sample exists. No Brazil/Portugal statement. | HF `Ekam/Libra-TTS` README [verified] |
| Voices | 8 voices (e.g. Nina, Bob, Sofia, Aliya, Maya, Sam, Jon, Omar) and 12 speaking styles. Cloning not advertised. | README [verified] |
| Licence | Apache-2.0 for code (`ekambrar100/Libra-TTS`) and weights. It is distilled from a fine-tuned Qwen3-TTS-12Hz-1.7B-CustomVoice teacher and reuses the Qwen3-TTS 12 Hz codec decoder (Apache-2.0). Training used "over 9,000 hours of the teacher's speech", so its voices derive from Qwen's synthetic voices, not from new recordings. | README "How it was made"; `gh api` [verified] |
| Runtime | Three paths: MLX (Apple), PyTorch + CUDA graphs (Windows/Linux NVIDIA, RTX 20-series or newer), ONNX Runtime on any CPU (`pip install "libra-tts[onnx]"` from a GitHub zip, not PyPI). | README "Run it" [verified] |
| Download | `onnx/talker.onnx` 1.11 GB + `predictor.onnx` 175 MB + `decoder.onnx` 456 MB (float32) about 1.74 GB; or safetensors 614 MB + codec 373 MB. | HF tree API [verified] |
| Speed / memory | Claimed: 7.7x real time on M5 Max (MLX, 2.0 GB peak), 8.7x on RTX 3090 (2.4 GB GPU), 72x batched; **2.4x real time with ONNX on a Mac CPU**. | README "Speed" [verified as the author's claim] |
| Word timestamps | None documented | [verified absence] |
| Maturity | Repo created 2026-11-19, 60 stars, last push 2026-11-28, single maintainer, no releases. Highest breakage risk of the shortlist. | `gh api repos/ekambrar100/Libra-TTS`; HF API [verified] |
| Quality evidence (pt) | Whisper-large-v3 WER on the MiniMax multilingual set, Portuguese: Libra 1.07%, Qwen3-TTS 1.7B 2.18%, Qwen3-TTS 0.6B 2.33%. Author's own benchmark, single read per sentence; it contradicts the Qwen paper's absolute values (Table 6) because ASR and test set differ, so only the within-table ordering means anything. | README "Benchmarks" [verified as the author's claim] |

### 3.5 Kitten TTS 2 mini (KittenML)

| Item | Finding | Source |
|---|---|---|
| pt-BR | A table titled **"Portuguese (Brazil)" (`pt`)**: Beatriz, Camila (female), Rafael, Thiago (male). The English voices (Eleanor, Martha, Serena, Iris, Grace, Edith, Diana, Otis, Vincent...) also "speak German, Spanish, Italian, Portuguese and Russian under the same name". | HF `KittenML/kitten-tts-2-mini` README "Voices" [verified] |
| Licence | Apache-2.0 for "the models, voice packs and the bundled G2P files"; GitHub `KittenML/KittenTTS` Apache-2.0. | README "License"; `gh api` [verified] |
| Runtime | ONNX Runtime on CPU: `kitten_tts_2_mini.onnx` int8 82,711,386 B, `..._int4.onnx` 47,468,831 B, float32 safetensors 327 MB for torch. 82M parameters, 24 kHz. The default `pip install kittenml` pulls PyTorch (`torch>=2.6`, `torchaudio`, `transformers`, `diffusers`, `s3tokenizer`, `resemble-perth`...) and the project says "the default install also pulls PyTorch ... large relative to these models"; an ONNX-only install is `--no-deps` plus `onnxruntime`, `espeakng_loader`, `phonemizer`, `soundfile`, `numpy`, `huggingface_hub`. A beta C++ port (`kitten-tts-2-cpp`, llama.cpp fork, `pip install kitten_tts_cpp`) exists. | HF tree API; PyPI JSON; `docs/onnx-models.md` lines 15-17; README line 232-237 [verified] |
| Phonemizer / relation to Kokoro | **Portuguese goes through eSpeak NG** (`espeakng_loader` with misaki's espeak post-processing); only English has its own lexicon + BART G2P. Same GPL-3 eSpeak situation as Piper and Kokoro, so process separation is required. Kitten 2 is not described as Kokoro-derived: its architecture doc calls it "a language model over a vocabulary" with a vendored S3 tokenizer and s3gen vocoder (Chatterbox lineage, MIT) [verified]; the licence of its bundled speaker-embedding model was not read [unverified]. | `docs/kitten-tts-2-tiny.md` lines 64-70; `docs/architecture.md` lines 3, 23, 46 [verified] |
| Voices count | 118 voices across 16 languages | README line 11 [verified] |
| CPU speed | Not published in the card. [unverified] | |
| Word timestamps | None documented | [verified absence] |
| Maturity | 17,156 stars; PyPI 0.9.9 uploaded 2026-12-01; GitHub releases last 0.8.1 (2026-02-24). The "2 mini" model looks to be new in late 2026. | `gh api`; PyPI [verified] |
| Quality evidence (pt) | None published for Kitten 2. Libra's table (a third party) shows English WER 4.33% for KittenTTS mini 0.8, the previous version. | Libra README [verified] |

### 3.6 Supertonic 3 (Supertone)

| Item | Finding | Source |
|---|---|---|
| pt-BR | `pt` among 31 languages; no dialect statement. | HF `supertone-oss-archive/supertonic-3` README [verified] |
| Voices | Fixed presets "M1" etc.; Supertonic 1 notes list M1-M5 and F1-F5 (10 voices). Custom voices need Supertone's hosted "Voice Builder", discontinued in the archive. | READMEs [verified] for the archive note; 10-voice count from the v1 history line "6 new voice styles (M3, M4, M5, F3, F4, F5)" [verified, inferential] |
| Licence | Sample code MIT; **model OpenRAIL-M** (BigScience Open RAIL-M text). Commercial use and redistribution are allowed provided Attachment A use restrictions are carried into the terms for every downstream user, a copy of the licence is handed over, and the licensor reserves the right to "restrict (remotely or otherwise) usage ... in violation" and to update the model (clause 7). **Attachment A (read in full, items a-m) includes (e): not to generate or disseminate content "without expressly and intelligibly disclaiming that the content is machine generated", and (g): no impersonation without consent.** A channel using Supertonic narration would have to disclose the narration as synthetic; YouTube already asks for that for realistic synthetic voices [YouTube rule not checked here, unverified]. This is the strictest content condition of the shortlist and demotes it. | `LICENSE` file, clauses 4-7 [verified] |
| Runtime | ONNX Runtime; SDKs for Python, Node, browser, Java, C++, C#, Go, Swift, Rust, Flutter. 99M parameters; 44.1 kHz output. `onnx/` total about 398 MB (vector_estimator 257 MB, vocoder 101 MB, text_encoder 36 MB, duration 3.7 MB; folder 414.7 MB with audio samples). | README; HF tree API [verified] |
| CPU speed | Supertonic 2 table: RTF 0.012-0.015 on an M4 Pro CPU; 912-1263 characters per second. Supertonic 3 uses "the same" pipeline per README. Kokoro measured by them on the same CPU: RTF 0.124-0.144. | HF `Supertone/supertonic-2` README "Real-time Factor" [verified, vendor benchmark] |
| Word timestamps | None documented | [verified absence] |
| Maturity | **Upstream archived on 2026-09-08/09**: "Development and support have ended. No updates, bug fixes, security patches, or support will be provided"; weights moved to `supertone-oss-archive`. Weights stay downloadable. | GitHub README top banner; HF API lastModified 2026-09-08 [verified] |
| Quality evidence (pt) | Minimax-MLS-test WER, Portuguese: Supertonic 3 2.48%, Supertonic 2 1.52%, Qwen3-TTS 1.21%, OmniVoice 1.40%, VoxCPM2 1.74%. Vendor benchmark; note v3 is worse than v2 on Portuguese. | `supertone-inc/supertonic` README, per-language table [verified] |

### 3.7 Kokoro-82M (hexgrad)

| Item | Finding | Source |
|---|---|---|
| pt-BR | "Brazilian Portuguese: 1F 2M": `pf_dora`, `pm_alex`, `pm_santa`, `lang_code='p'`, "espeak-ng `pt-br`". Voices carry no quality grade. The card warns non-English support "may be absent or thin due to weak G2P and/or lack of training data". | HF `hexgrad/Kokoro-82M` VOICES.md lines 11, 17, 152-161 [verified] |
| Licence | Weights and `kokoro` code Apache-2.0 (card, `gh api repos/hexgrad/kokoro`). Training data is described as public domain, Apache/MIT-licensed audio and synthetic audio from closed TTS providers. | README "Training Details" [verified] |
| Phonemizer | `kokoro` 0.9.4 depends on `misaki[en]`, which pulls `espeakng-loader` and `phonemizer-fork` (GPL-3.0). `kokoro-onnx` 0.6.1 (MIT) depends on `phonemizer` (GPL) and `espeakng-loader`. pt-BR has no non-espeak path in misaki's README. Same legal handling as Piper: run as a separate process. Concat bypasses this with a hand-written Rust pt front-end that its own header says has weak spots. | PyPI JSON `requires_dist`; misaki README; `raw/research/concat/report.md` §0 [verified] |
| Runtime | PyTorch (`kokoro`) or ONNX (`kokoro-onnx` 0.6.1, 2026-08-19, MIT). ONNX files: fp32 325.5 MB, fp16 163 MB, int8 114 MB (`thewh1teagle` release) or 92 MB (`onnx-community` quantized); voices 28 MB. "Near real-time on macOS M1" per the wrapper. | HF tree APIs; `gh api` releases [verified] |
| CPU speed | Supertonic's README measures Kokoro ONNX at RTF 0.12-0.14 on an M4 Pro CPU (competitor benchmark). | Supertonic 2 card [verified as the third party's claim] |
| Word timestamps | The `kokoro` Python pipeline returns phoneme tokens with timestamps for English; pt not documented. [unverified] | |
| Maturity | `kokoro` 0.9.4 on 2025-04-05, last push 2025-08-06; model v1.0 from January 2025. No new release in 2026. | PyPI; `gh api` [verified] |
| Quality evidence (pt) | None. | |

### 3.8 Piper newer pt-BR voices

| Item | Finding | Source |
|---|---|---|
| Voices | Still exactly four under `pt/pt_BR`: `cadu` (medium), `faber` (medium), `jeff` (medium), `edresson` (low); each `.onnx` about 63 MB (63,221,984 B for the three medium voices). No new voice or "high" quality since the 2026-11-30 note. `rhasspy/piper-voices` last modified 2026-12-01, card licence MIT. | HF tree API [verified] |
| Licence chain | Unchanged: see `offline-voice.md`. The commercial list names `pt_BR-cadu-medium` and `pt_BR-jeff-medium` (rdh base, CC0) and `pt_BR-faber-medium` (hifi_tts_92 base, CC BY credit). Engine `piper1-gpl` 1.8.0 (2026-09-04), GPL-3.0, repo pushed 2026-12-02. | `COMMERCIAL_USE.md`; `gh api` [verified] |
| Evidence | Mean WER 13.6% (cadu), 16.7% (faber), 24.8% (jeff) by faster-whisper small on the 317-character excerpt; RTF about 0.06; 310 MB RAM. | `offline-voice.md` [verified there] |

### 3.9 ZONOS3-Mini (Zyphra)

| Item | Finding | Source |
|---|---|---|
| pt-BR | "Portuguese" among 43 languages; two default voices **Leonor** (female) and **Thiago** (male); Brazil vs Portugal not stated. | HF `Zyphra/ZONOS3-Mini` README and `gguf/voices/README.md` [verified]; variant [unverified] |
| Licence | Code MIT (`gh api`); weights Apache-2.0 (README). | [verified] |
| Runtime | 800M parameters, about 100M active (MoE). Python/SGLang-Omni (CUDA), MLX server, **C++/ggml server and CLI (CPU, CUDA, Metal, Vulkan)**, WebGPU build. **No GitHub releases** (empty list); ggml server is built from source with CMake and a Rust toolchain. Needs the GGUF set: backbone 0.66 GB, `zac.gguf` 2.2 GB, `zac-keep2` 452 MB, speaker encoder 45 MB; the whole `gguf/` folder is 9.3 GB. | README; `servers/ggml/README.md` lines 19-49; HF tree [verified] |
| CPU speed | Only H100 numbers are published (80 ms to first audio, 457 s of audio per second at peak concurrency). | README [verified]; CPU [unverified] |
| Word timestamps | A forced aligner (FuseAlign, `Zyphra/fusealign`, 1.34 GB) exists but is documented for speech editing and "word timings" of reference recordings, not for synthesis. | repo README lines 185-195 [verified] |
| Maturity | Model created 2026-11-09; 347 stars; pushed 2026-11-19; arXiv 2611.16525. | HF API; `gh api` [verified] |
| Quality evidence (pt) | Aggregate quality across 55 language subsets only; no pt number. | README [verified absence] |

### 3.10 VoxCPM2 (OpenBMB)

| Item | Finding | Source |
|---|---|---|
| pt-BR | Portuguese in a list of 30 languages; no Brazil statement. | HF `openbmb/VoxCPM2` README [verified] |
| Licence | Apache-2.0 (card and `gh api repos/OpenBMB/VoxCPM`) | [verified] |
| Runtime | 2B parameters, 48 kHz output, "VRAM ~8 GB", RTF about 0.30 on an RTX 4090 (0.13 with Nano-vLLM); downloads `model.safetensors` 4.58 GB + `audiovae.pth` 377 MB. No CPU path documented. | README table; HF tree [verified] |
| pt quality | Supertonic's table: pt WER 1.74 on Minimax-MLS-test. | Supertonic README [verified third party] |
| Verdict | GPU-only duplicate of Qwen3-TTS in function; skip unless Qwen3-TTS disappoints. | |

## 4. Fit on the target machine (WSL2, 12 CPUs, about 7 GB RAM visible, RTX 3060 12 GB)

No candidate publishes numbers for this box; every line is an estimate from file sizes, hence [unverified] unless a vendor figure is cited.

| Engine | GPU path (12 GB) | CPU / 7 GB RAM path |
|---|---|---|
| Chatterbox pt-BR | 0.5B float32 weights 3.2 GB: should fit in 12 GB [unverified] | 3.2 GB of weights plus PyTorch is tight but possible in 7 GB; speed unknown, likely below real time [unverified] |
| Qwen3-TTS 1.7B | 3.8 GB bf16 file: fits; Libra card measured 5.8 GB peak on MLX | GGUF Q4_K_M 1.2 GB + tokenizer 255 MB via qwentts.cpp fits easily in 7 GB; speed unknown [unverified]. The 0.6B (605 MB Q4) is the CPU variant to test. |
| Magpie 357M | not needed | Q8 GGUF 332 MB + codec 79 MB; vendor CPU figure 2.7x real time on an i7-11700K [verified claim]; well inside 7 GB [unverified] |
| Libra-TTS | 2.4 GB GPU measured by author on RTX 3090 [verified claim] | ONNX float32 1.74 GB; 2.4x real time on a Mac CPU [verified claim] |
| Kitten 2 mini | not needed | 83 MB int8 ONNX; CPU speed not published [unverified] |
| Piper cadu (baseline) | not needed | 310 MB, RTF about 0.06 measured on this box (`offline-voice.md`) |

## 5. Cross-cutting findings

- **Licence handling for a separate-process MIT plugin.** MIT and Apache-2.0 weights (Chatterbox, Qwen3-TTS, Libra, Kitten, Kokoro) need no more than carrying the notice. The NVIDIA Open Model License (Magpie, NanoCodec) and OpenRAIL-M (Supertonic) add: ship the licence text, keep a Notice line (NVIDIA), carry use-based restrictions to the end user (OpenRAIL). If the plugin only tells the user's machine to download from the vendor's own Hugging Face repo, it is not itself distributing the weights; mirroring on a GitHub Release (as ADR 0006 does for the speech model) is distribution and needs the licence copy. This is an inference from the licence texts, not legal advice.
- **eSpeak NG (GPL-3.0) is a hidden dependency** of Piper, Kokoro and, via `phonemizer`/`espeakng_loader`, of the `kittenml` pip package. The other candidates (Chatterbox, Qwen3-TTS, Magpie, Libra, Supertonic) use their own text tokenizers and do not list a GPL phonemizer in their dependency metadata [verified for Chatterbox/Libra/Magpie/Supertonic dependency lists in the READMEs and PyPI where present; Qwen `qwen-tts` dependency list not read, [unverified]].
- **Voice provenance caveat.** Qwen3-TTS, Libra and Magpie have no native Brazilian speaker; the voices are English/Chinese (Qwen, Magpie) or synthetic derivatives (Libra). Accent when speaking Portuguese is the first thing a listening test should check.
- **Training-data risk on the Apache label.** Gepard 1.0 (below) is Apache-2.0 but trained on `laion/Emolia` (CC-BY-4.0 dataset card; its relation to the Emilia corpus is [unverified]); OmniVoice's authors cite Emilia as the reason for CC-BY-NC. I did not follow that chain for the shortlist models; only Magpie lists its datasets (CML-TTS CC-BY-4.0, TTS-Portuguese Corpus, and others). [unverified for Qwen, Libra, Kitten, Zonos]
- **Gepard 1.0** (`nineninesix/gepard-1.0`, Apache-2.0 with NVIDIA NanoCodec licence): explicit `Portuguese: Brazil`, 556M parameters, voice cloning, vLLM-first. Kept as "maybe", not shortlisted: card says "Quality is strongest in English; other languages vary by voice and content"; its only published numbers are English (Seed-TTS-eval WER 0.036 vs 0.015-0.017 for VoxCPM2/Qwen3, SIM 0.585) with nothing for pt; the throughput figure is vLLM-on-RTX-5090 and the reference PyTorch runner "isn't tuned for throughput"; I did not look for a CPU path. It is the only checked Apache model that states `pt-BR` rather than just `pt`, so it is the first swap-in if Qwen3-TTS disappoints on accent. [verified, HF README]

## 6. What this does not settle

- No listening or measurement was done. Chatterbox-pt-BR, Qwen3-TTS, Magpie and Libra all need the same excerpt (the 317-character test text of `tests/mcp-voice-bake-off.test.mjs`) run through them, scored with the same faster-whisper `small`, plus the Criadora's ears.
- CPU real-time factors for Chatterbox pt-BR and Qwen3-TTS (including qwentts.cpp) are unknown; Magpie and Libra figures come from their own publishers on a Mac CPU and an i7-11700K.
- Whether Kitten 2's pt voices, Qwen3-TTS and Libra speak pt-BR accent or pt-PT accent is unconfirmed.
- Windows and macOS behaviour of every pip-based engine is [unverified]; only NeMo-Speech.cpp and Piper list native Windows/macOS artefacts.
- Whether Magpie's NVIDIA licence guardrail clause could ever be tripped by a plugin that adds a post-filter is unclear; no guardrail is documented in the card.

## 7. Commands

```
curl -s https://huggingface.co/api/models/<repo>            # licence, language, lastModified
curl -s "https://huggingface.co/api/models/<repo>/tree/main?recursive=true"   # file sizes
curl -sL https://huggingface.co/<repo>/resolve/main/README.md
curl -sL https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/
gh api repos/<owner>/<repo> --jq '{l:.license.spdx_id,p:.pushed_at,s:.stargazers_count}'
gh api repos/NVIDIA/NeMo-Speech.cpp/releases
curl -sL https://arxiv.org/pdf/2601.15621      # Qwen3-TTS technical report, Tables 6 and 9
curl -s https://pypi.org/pypi/<package>/json   # requires_dist, version, upload_time
```
