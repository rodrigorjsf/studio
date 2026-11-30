# The offline voice for Narrado Projetos without keys (ticket #71)

Measured and read on 2026-11-30. Question: which local, offline speech engine and which pt-BR voice may the plugin ship or fetch, so that a Narrado Projeto still narrates when the Criadora refuses every key.

## Decision

- **Engine: Piper** (`piper-tts` 1.8.0 from PyPI, GPL-3.0-or-later), **fetched** into the plugin data folder's private Python by the Preparação step `voz`, and **run as a separate process** that reads text on its standard input and writes raw 16-bit audio on its standard output. No Piper code is bundled, imported or redistributed by the plugin.
- **Voice: `pt_BR-cadu-medium`**, pinned at commit `03b8afc6a42ab34599a268d00c874e0024f4345c` of `rhasspy/piper-voices`. CC0 recordings, fine-tuned from the CC0 `rdh` base. Its three files (`.onnx`, `.onnx.json`, `MODEL_CARD`) are **mirrored on a GitHub Release** of this repository, like the speech model (ADR 0006), so the Preparação never reaches Hugging Face.
- The provider id in a Kit and in the `narrate` tool is `piper`. It returns audio only (no word timings), costs nothing, and is brought to 24 kHz like every other provider.

## Licence findings

| Piece | Licence | Source | Consequence |
|---|---|---|---|
| Piper engine `piper-tts` 1.8.0 | GPL-3.0-or-later | PyPI JSON `info.license`, GitHub API `license.spdx_id` `GPL-3.0` for `OHF-Voice/piper1-gpl` (pushed 2026-11-30, not archived) | Copyleft binds a work that links or embeds the code. The plugin only starts it as a separate program on the user's computer, and does not carry it. The audio it makes is not Piper code. |
| eSpeak NG phonemizer, inside the Piper wheel | GPL-3.0 | GitHub API for `espeak-ng/espeak-ng`; `piper/espeak-ng-data` and `espeakbridge.so` are in the wheel | Same handling: it is part of what is fetched, never of what is shipped. |
| `onnxruntime` 1.32.0, `pathvalidate` 3.3.1, `numpy` 2.5.5 (dependencies) | MIT, MIT, BSD-3-Clause and others | `importlib.metadata` of the installed environment | No obligation. |
| Voice `pt_BR-cadu-medium` | Dataset CC0 (`OHF-Voice/voice-datasets`); training base `rdh`, CC0, "Trained from scratch" | `MODEL_CARD` of cadu and of `nl_BE/rdh/medium` at the pinned commit | No attribution needed. Listed for commercial use in Piper's `docs/COMMERCIAL_USE.md` ("Voices fine-tuned from rdh": `pt_BR-cadu-medium`, `pt_BR-jeff-medium`). |
| Voice `pt_BR-faber-medium` | Dataset CC0, base `hifi_tts_92` (CC BY 4.0) | `MODEL_CARD` | Commercial use needs the CC BY credit to the base dataset: not chosen. |
| Voice `pt_BR-edresson-low` | CC BY 4.0 dataset, fine-tuned from an English voice | `MODEL_CARD` | Not on the commercial list: excluded. |

Two cautions the Piper project itself states (`docs/LICENSING.md`, read the same day): it grants no licence over voice models, and it takes no position on whether a trained model is a derivative work of its recordings; and a copy of a listed voice downloaded before the late-2026 retrain may descend from the restricted lessac voice. The pinned commit's `MODEL_CARD`s name the `rdh` base, and `scripts/espelhar-voz.sh` refuses to publish a copy whose card does not say CC0 recordings fine-tuned from the `rdh` base. Redistribution must carry the `MODEL_CARD`: the `.onnx.json` has no licence or provenance information.

Alternatives, read from package metadata, not run:

- **Kokoro-82M**: Apache-2.0 weights, but its pt-BR voices carry no quality grade and `kokoro-onnx` 0.6.1 needs `phonemizer` (GPL-3.0 or later) and `espeakng-loader`, which loads the same GPL eSpeak NG. No permissive-only path.
- **sherpa-onnx** (Apache-2.0 runtime) runs Piper-trained voices, which still phonemize with eSpeak NG data.
- **Coqui XTTS-v2** (non-commercial licence) and **F5-TTS pt-BR** (CC-BY-NC) are excluded by licence; **Chatterbox pt-BR** (MIT) needs PyTorch and about 2 GB, and a reference clip: not a no-key, no-install fallback. See [tts-providers-pt-br.md](tts-providers-pt-br.md).

## Quality on one fixed excerpt

The excerpt is the 317-character test text of the voice bake-off (`tests/mcp-voice-bake-off.test.mjs`): a date, an hour (6h45), a number with a thousands separator, a unit (km), a title (Sr.), a name. Each voice read it three times with Piper 1.8.0 (`piper -m <voice>.onnx -i excerpt.txt -f out.wav`, CPU, 12 cores). The audio was transcribed by faster-whisper `small` (int8, language pt), a different model from the one the studio ships, and the word error rate was computed against the excerpt (66 words, accents and case ignored). There was no listening test: the bake-off with the Criadora is that test. Piper samples its output at random, so runs differ.

| Voice | WER per run | Mean WER | Audio per run | Notes |
|---|---|---|---|---|
| `pt_BR-cadu-medium` | 18.2%, 13.6%, 9.1% | **13.6%** | 25.3 s | Reads "km" as separate letters (heard as "cai-me" or "caiu e me"); "cais" once heard as "caio". Date, hour, 2.350 and 1.200 read correctly. |
| `pt_BR-faber-medium` | 16.7%, 19.7%, 13.6% | 16.7% | 22.8 s | Splits "Almeida" ("A meida"), "cais" as "cá e". |
| `pt_BR-jeff-medium` | 25.8%, 27.3%, 21.2% | 24.8% | 23.3 s | "Almeida" as "almenha", "lacrada" as "lacada". |

Speed: about 1.6 s of wall time for 25 s of audio including the model load (a real-time factor near 0.06), 310 MB of memory. Level: Piper normalises each sentence to full scale; the tool asks for `--volume 0.89`, so the written file peaks at -0.9 dBFS with no clipped sample (full scale with 5 clipped samples without it). Sentence pauses are 0.5 s inside the model's own output.

Through the plugin's server (`narrate` with provider `piper`, the same excerpt, 24 kHz output after resampling): 25.25 s of audio in 5.98 s, mean level -19.8 dBFS, peak -0.9 dBFS, transcript with 7 word errors in 66 (10.6%), the same "km" slip.

Reading: intelligible, flat, with a known weakness on units written in short form. The script for this voice should spell units and abbreviations out. `cadu` wins on error rate and has the cleanest licence chain, so it is the one voice shipped.

## What this note does not settle

- No pt-BR listening test of Piper next to the keyed voices: the Projeto Grilling's audition does it.
- The Release `voz-pt-br-cadu-03b8afc` is not published yet (its URL answers 404). The maintainer publishes it with `sh scripts/espelhar-voz.sh` (a dry run against the real upstream printed exactly the `vendor.json` entries) before the Preparação step `voz` can download the voice. The step was run for real with the engine from PyPI and the voice from local `file://` URLs carrying the real hashes.
- Word timings: Piper returns none, so the aligner decision of the timing spike (#58) applies to this voice as to Google and Gemini.
- Windows and macOS engine installs were not run: PyPI lists `piper-tts` 1.8.0 wheels for `win_amd64`, `macosx_11_0_arm64`, `macosx_10_9_x86_64` and two Linux platforms. The PowerShell step was run on Windows against local fixtures with a stand-in engine.

## Commands

```
curl -s https://pypi.org/pypi/piper-tts/json
curl -sL https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/main/docs/COMMERCIAL_USE.md
curl -sL https://huggingface.co/rhasspy/piper-voices/resolve/03b8afc6a42ab34599a268d00c874e0024f4345c/pt/pt_BR/cadu/medium/MODEL_CARD
sh plugin/estudio/scripts/instalar.sh voz "<plugin data folder>" "."
piper -m pt_BR-cadu-medium.onnx -i excerpt.txt -f cadu.wav
sh scripts/espelhar-voz.sh --dry-run
ESTUDIO_DADOS="<plugin data folder>" node --test tests/mcp-narrate-offline.test.mjs
```
