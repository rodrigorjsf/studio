# Kokoro-82M without PyTorch: the ONNX build

Measured 2026-12-02 on the bake-off machine (WSL2, i7-10700K with 6 cores and 12 threads, 7.7 GB RAM, RTX 3060) and natively on its Windows host. The question: can the plugin ship Kokoro `pm_alex`, the only local voice the maintainer rated usable (3/5, see "Listening verdict" in [README.md](README.md)), on onnxruntime instead of PyTorch, and does it produce the same voice?

The take to listen to is [kokoro-onnx-pm_alex-spelled.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/kokoro-onnx-pm_alex-spelled.wav): the same spelled-out script and the same normalisation as [kokoro-pm_alex-spelled.wav](https://github.com/rodrigorjsf/studio/releases/download/research-tts-bakeoff-2026-12-02/kokoro-pm_alex-spelled.wav) (PyTorch). It is the "PyTorch-equivalent" row below. Nobody has listened to it yet.

## Setup

- **Package:** `kokoro-onnx` 0.6.1 from PyPI (wheel sha256 `50c8de4950d601df41428ee5462a48c8a78bef441bf671f2492e070ef44d8a32`). It was installed into a fresh `uv` venv on Python 3.12, the plugin's Python version. It resolves 13 packages: onnxruntime 1.32.0, numpy 2.5.5, phonemizer 3.6.0, espeakng-loader 0.2.4 (which carries the espeak-ng 1.52.0 library and its data), protobuf, flatbuffers, joblib, attrs, dlinfo, cloudpickle, packaging and typing-extensions. It installs no torch and no soundfile.
- **Model files:** release `model-files-v1.1` of https://github.com/thewh1teagle/kokoro-onnx (the tag at commit `b85309f9`, which the README links). Each download's sha256 below matches the digest GitHub lists for that asset.

  | File | Bytes | sha256 | URL |
  |---|---|---|---|
  | `kokoro-v1.0.onnx` (fp32) | 325,505,369 | `beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a` | https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.onnx |
  | `kokoro-v1.0.int8.onnx` | 114,119,327 | `ae315a79b623f244700e4afb9246c46a26066782e049ba174bf3ba433970ee9c` | …/model-files-v1.1/kokoro-v1.0.int8.onnx |
  | `kokoro-v1.0.fp16.onnx` (not downloaded) | 163,527,961 | `f3a290d384fbb27966d462905c71a46cef9e5fd00516b40df32a0b4afe77ac96` (GitHub digest) | …/model-files-v1.1/kokoro-v1.0.fp16.onnx |
  | `voices-v1.0.bin` (54 voices; Portuguese: `pf_dora`, `pm_alex`, `pm_santa`) | 28,214,398 | `bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d` | …/model-files-v1.1/voices-v1.0.bin |

- **Voice:** `pm_alex` in `voices-v1.0.bin` is identical to `voices/pm_alex.pt` of `hexgrad/Kokoro-82M` @ `f3ff3571` (shape 510×1×256, maximum absolute difference 0.0). Saved alone as an `.npz` file it takes 522,508 bytes, and synthesis from it works, so a plugin needs 0.5 MB of voice instead of 28 MB.
- **Footprint:**
  - **Fresh venv:** 152 MiB (onnxruntime 73, numpy with its libraries 53, espeakng_loader 21). The Linux wheels download about 55 MB.
  - **Without kokoro-onnx:** the recommended recipe below needs only `phonemizer==3.6.0`, `espeakng-loader==0.2.4`, `onnxruntime` and `numpy` (12 packages, 152 MiB fresh, since kokoro-onnx's own code is under 1 MiB).
  - **Added to the plugin's Python:** in a venv that already holds the plugin's `faster-whisper==1.2.1`, `av<19`, `piper-tts==1.8.0` and `vosk==0.3.44`, `kokoro-onnx` adds 7 packages and 23 MiB. There is no version conflict, because onnxruntime 1.32.0 and numpy are already there through piper-tts.
  - **Model:** 325.5 MB in fp32 plus 0.5 MB of voice. The current Piper voice, for comparison, is about 50 MB of program plus 65 MB of voice.
- **Install shape:** this fits [ADR 0004](../../../../docs/adr/0004-installer-without-admin-rights.md) and `plugin/estudio/scripts/instalar.sh`. The packages go into the private Python with `install_into_private_python`, and the model and voice become a `mirrored` source in `vendor.json`, like `local-voice` (sha256-checked Release download).

### Two differences from the PyTorch pipeline, found and corrected

1. **The phonemes.** `create(text, lang="pt-br")` in kokoro-onnx calls `phonemizer.phonemize` with no tie character and no language-switch setting. It therefore emits `dʒ`, `tʃ`, `eɪ` and `aɪ` as two symbols each: 1,186 symbols for the script. Kokoro's `KPipeline(lang_code="p")` uses misaki's `EspeakG2P` instead, which ties these pairs and maps them to the single tokens the model was trained on (`ʤ`, `ʧ`, `A`, `I`): 1,140 symbols. That G2P was re-created in 20 lines: espeak-ng through phonemizer with `tie='^'`, `language_switch='remove-flags'` and misaki's 11-pair map. Its output equals misaki 0.9.4's character for character on the whole script, and it was fed in with `is_phonemes=True`. The rows below marked "kokoro-onnx G2P" use kokoro-onnx's own path.
2. **The pauses.** `create()` adds silence after punctuation (0.25 s after a sentence, 0.1 s after a clause), even with `trim=False`, which made the take 0.71 s longer. With `sentence_pause=0`, `clause_pause=0` and PyTorch's own chunks (3 chunks of 418, 408 and 312 phonemes), the ONNX model predicts the same frames as PyTorch (778, 804 and 629) and the same number of samples. The audio lasts 55.98 s, the same as PyTorch.

## Results

All takes read the bake-off's spelled-out script and went through the same steps: `normalise.py` (24 kHz, -16 LUFS), faster-whisper `large-v3-turbo` int8 on CPU, and `analyse.py` against the digit script. RTF is synthesis time with the model already loaded divided by audio length, on CPU with onnxruntime's default threads. Peak RSS covers the whole process tree.

| Take | G2P | Model | Length (s) | WER turbo (CPU int8) | RTF CPU | Peak RSS (MiB) |
|---|---|---|---|---|---|---|
| PyTorch `kokoro` 0.9.4, CPU (reference) | misaki | `kokoro-v1_0.pth` | 55.98 | 0.050 (the GPU take of the bake-off) | 0.282 | 1,848 |
| **ONNX, PyTorch-equivalent (the repository WAV)** | misaki-like | fp32 | **55.98** | **0.057** | **0.259** | **900** |
| ONNX, kokoro-onnx's added pauses | misaki-like | fp32 | 56.69 | 0.064 | 0.279 | 901 |
| ONNX, kokoro-onnx G2P | kokoro-onnx | fp32 | 56.27 | 0.057 | 0.306 | 912 |
| ONNX int8 | misaki-like | int8 | 56.15 | 0.071 | 0.584 | 698 |
| ONNX, the separate-process G2P (see Licences), minimal venv without kokoro-onnx | `phonemize` program | fp32 | 55.98 | not transcribed | 0.287\* | 891 |

`\*`: measured with other sessions' work on the machine (load average 4–5; earlier runs of this row under an 8-core ffmpeg gave 0.32–0.34). The model and inputs are the same as the PyTorch-equivalent row, and the `phonemize` program takes 0.25 s for the whole script.

- **WER:** every difference is below the 0.04 that the bake-off README treats as noise. The PyTorch-equivalent take has the same four transcription misses as PyTorch: "1500" written as "1 500", "Carpathia" as "Carpatia", "salva-vidas" as "salva vidas", and "2224" written as "2 220 quatro" where PyTorch's transcript had "2 224". That last one is number formatting, so the voice reads the same words. The kokoro-onnx-G2P take also had "Jack" heard as "Jacques". The int8 take had "botes" heard as "bots" three times, a hint that int8 clips some final vowels.
- **Same voice:** the PyTorch-equivalent take has the same sample count as PyTorch's. The waveform correlation between them is 0.913, and the mean log-spectrum difference is 3.4 dB. Two ONNX runs on identical input give 0.992 and 1.7 dB, because the decoder is not bit-deterministic, so part of that gap is the decoder's own noise; the rest is CPU versus GPU arithmetic. None of this has been checked by ear.
- **Threads:** with no thread setting, loading the model starts 6 threads (a session set to 12 starts 11), which matches one per physical core (6 here); the default's RTF also matches the 6-thread row. Sweep of the PyTorch-equivalent take (RTF): 1 thread 0.681, 2 threads 0.407, 4 threads 0.289, 6 threads 0.260, 8 threads 0.246, 12 threads 0.244. RSS stayed at 900 MiB throughout.
- **GPU:** it installs, but it does not help. Tried in a separate venv with `kokoro-onnx[gpu]` and `onnxruntime-gpu[cuda,cudnn]==1.32.0` (CUDA 13 wheels).
  - **Cost:** about 1.4 GB of downloads (27 minutes on this connection) and a 2.4 GB venv.
  - **Two traps:**
    - **Package clash:** kokoro-onnx always pulls the CPU `onnxruntime` as well. Both packages write the same module, and the CUDA provider was missing until the CPU package was uninstalled and `onnxruntime-gpu` reinstalled.
    - **Silent fallback:** without `onnxruntime.preload_dlls()`, the session falls back to CPU with no error, because the pip CUDA libraries are not on the loader path.
  - **Speed once CUDA was active:** RTF 0.29 to 0.30 (peak 1,178 MiB VRAM, 1,433 to 1,461 MiB RAM). With a warm session and either cuDNN search mode, it was 0.26 to 0.31. That is no faster than the CPU, against 0.033 for PyTorch on the same GPU. Most of the work presumably runs outside the CUDA provider in this export. This was not investigated further; CPU is the target.
- **The espeak-ng data path:**
  - **Linux needs no workaround now.** phonemizer 3.6.0 (2026-11-02) fixes the bake-off's long-path trap itself: when the data path is 160 bytes or longer (230 on Windows), it links the data into a temporary folder and passes espeak that shorter path.
  - **Measured on Linux:** the venv's default 177-character path works with no workaround, and so do explicit copies at 150 to 200 characters. No system espeak-ng is installed that could have hidden a failure.
  - **Why the bake-off hit it:** its trap came from `phonemizer-fork` 3.3.2, which misaki requires and which passes the path through unchanged.
  - **The plugin's own path is short:** the real path under the plugin's data folder is about 105 to 120 characters, below both limits.

## Windows

Run natively on the host from WSL through `powershell.exe`, on Windows NT 10.0.26300 (AMD64) with `LongPathsEnabled=0` and Developer Mode off, which is a normal user's setup.

- **Install:** uv 0.9.16 (already on the machine through Chocolatey) put `UV_CACHE_DIR` and `UV_PYTHON_INSTALL_DIR` inside `%LOCALAPPDATA%\Temp\kox`. There it downloaded CPython 3.12.12 (67 MiB), and `uv pip install kokoro-onnx==0.6.1` took 79 s. The venv is 118 MiB; the minimal one without kokoro-onnx is 117 MiB (95 s). No administrator rights were needed. Afterwards `py -0p` and `HKCU\Software\Python` showed no entry for the test Python, and the folder was deleted.
- **Synthesis in-process (kokoro-onnx):** one sentence (5.83 s of audio) took 1.46 s on CPU (RTF 0.25). The phonemes were identical to Linux's, in both the kokoro-onnx and the misaki-like path.
- **Synthesis through the separate `phonemize` program (the recommended path):** it fails as is, with `phonemize failed: fatal error: 'charmap' codec can't encode character 'ˌ'`. The child program writes IPA to its output in the console's cp1252. With `PYTHONUTF8=1` in the child's environment it works: the same sentence came out at 5.83 s (RTF 0.35, first run). On the whole script, its phonemes equal Linux's byte for byte, once Windows line endings are removed.
- **espeak data path:**
  - **Short and medium paths work.** The default location (90 characters) and a copy at 202 characters both work, since 202 is above Linux's limit but below Windows' 230.
  - **Paths of 230 characters or more fail loudly.** At 233 characters phonemizer stops with `RuntimeError: ... the path to the espeak data is too long for espeak (229 bytes at most) and a shorter link to it cannot be made: [WinError 1314]`: creating a symbolic link on Windows needs Developer Mode or an administrator. The failure is an error the plugin can see, not the silent fallback of the bake-off.
  - **Workaround, if ever needed:** copy the data to a short path and pass it with `EspeakConfig(data_path=…)` or `PHONEMIZER_ESPEAK_DATA_PATH`.
- **Console encoding:** printing IPA to a cp1252 console raises `UnicodeEncodeError`. Run Python with `-X utf8`, because `-I` makes it ignore `PYTHONIOENCODING`.
- **macOS:** not run. espeakng-loader 0.2.4 has wheels for macOS x86_64 and arm64, Windows amd64 and arm64, and Linux x86_64 and aarch64.
  - **onnxruntime resolves to an older version there.** `uv pip compile --python-platform` for both `x86_64-apple-darwin` and `aarch64-apple-darwin` (binary wheels only) cannot resolve `onnxruntime==1.32.0`, whose only Mac wheel is `macosx_14_0_arm64`. Unpinned, it resolves to 1.23.2, the same version piper-tts 1.8.0 gets on a Mac.
  - **So the pin must be per platform.** The installer must not pin onnxruntime 1.32.0 on macOS. Whether Kokoro runs on onnxruntime 1.23.2 has not been tested; kokoro-onnx asks for 1.20.1 or later.

## Licences

| Component | Licence | Source of the claim |
|---|---|---|
| Kokoro-82M weights | Apache-2.0 | model card of `hexgrad/Kokoro-82M` @ `f3ff3571` |
| The `.onnx` files and `voices-v1.0.bin` | Apache-2.0 (an export of the weights above) | kokoro-onnx README ("kokoro model: Apache 2.0"). The release itself carries no licence text, so a mirror should add the Apache-2.0 notice |
| kokoro-onnx 0.6.1 | MIT | the wheel's `LICENSE` and the GitHub repository |
| onnxruntime 1.32.0 | MIT | wheel metadata |
| phonemizer 3.6.0 | GPL-3.0-or-later | wheel classifier |
| espeakng-loader 0.2.4 | MIT for the loader code; the bundled espeak-ng 1.52.0 library and data are GPL-3.0-or-later | GitHub repository `thewh1teagle/espeakng-loader`. The wheel ships no licence file |
| numpy, protobuf, flatbuffers, joblib, attrs, dlinfo, packaging | BSD, MIT or Apache-2.0 | wheel metadata |

**How espeak-ng is loaded.** phonemizer copies the espeak-ng shared library into a temporary folder and loads it with `ctypes` inside the Python process that imported it. The `Kokoro` constructor builds that backend even when it is handed phonemes. So any plugin script that imports `kokoro_onnx` or `phonemizer` runs GPL code in its own process, and is arguably one combined work with it. Piper is different: the plugin starts it as a separate program ([THIRD_PARTY.md](../../../../plugin/estudio/THIRD_PARTY.md) section 5).

**A shape that keeps that boundary was measured** (the last row of the results table):
- **What the plugin's script imports:** only numpy, onnxruntime and two path helpers of `espeakng_loader`. Those helpers are MIT code and do not load the library.
- **How it gets phonemes:** it runs phonemizer's own `phonemize` program as a separate process, pointed at the bundled library and data by `PHONEMIZER_ESPEAK_LIBRARY` and `PHONEMIZER_ESPEAK_DATA_PATH`. The flags are `-l pt-br --tie ^ --with-stress --preserve-punctuation --language-switch remove-flags`, then the plugin applies misaki's 11-pair map.
- **What it produces:** the phonemes equal misaki's character for character. The audio lasts 55.98 s, with correlation 0.992 to the PyTorch-equivalent take.
- **kokoro-onnx is no longer needed at runtime:** the `.onnx` file carries its own vocabulary (the `kokoro_config` metadata), and the model's inputs (`input_ids`, `style`, `speed`) take about ten lines to feed.

As with Piper, nothing GPL would be bundled: the packages come from PyPI onto the user's machine at install time. This is not legal advice.

## Recommendation

**Kokoro `pm_alex` can ship without PyTorch. Nothing measured blocks it.** It needs half the memory of PyTorch (900 MiB against 1,848 MiB) and runs at the same speed on CPU (RTF 0.26 against 0.28), and its output is the same model output, frame for frame. The recipe:

1. **Packages:** install `phonemizer==3.6.0` and `espeakng-loader==0.2.4` into the private Python. onnxruntime and numpy are already there through piper-tts, so this adds about 20 MB. `kokoro-onnx` is not needed; the minimal venv run proved it. Leave onnxruntime unpinned on macOS (see Windows, macOS).
2. **Model and voice:** mirror `kokoro-v1.0.onnx` (fp32, 325.5 MB, sha256 `beb0d184…`) and a voice file holding only `pm_alex` (0.5 MB) as a `vendor.json` source, with the Apache-2.0 notice.
3. **Synthesis script:** the plugin's own script, under the plugin's licence, does four things:
   - cut the text into chunks the way `KPipeline` does;
   - get phonemes from the `phonemize` program, run as a separate process, with misaki's flags and map, and `PYTHONUTF8=1` in its environment (required on Windows);
   - run the model on onnxruntime with one thread per physical core;
   - join the chunks with 0.35 s of silence, or keep kokoro-onnx's punctuation pauses as a deliberate choice, since they change the pacing.
   The details that make the output equal PyTorch's, as measured:
   - **Chunks:** split the text after each run of `.`, `!` or `?`, and pack whole sentences into chunks of at most 400 characters (kokoro 0.9.4 `KPipeline.__call__`, non-English branch).
   - **Phonemes:** escape `(` and `)` as `«` and `»` before phonemizing and back afterwards. Then replace `a^ɪ`→`I`, `a^ʊ`→`W`, `d^z`→`ʣ`, `d^ʒ`→`ʤ`, `e^ɪ`→`A`, `o^ʊ`→`O`, `ə^ʊ`→`Q`, `s^s`→`S`, `t^s`→`ʦ`, `t^ʃ`→`ʧ`, `ɔ^ɪ`→`Y`, and delete the remaining `^` and `-`.
   - **Model feed:**
     - `input_ids`: `[0, *ids, 0]` as int64, where `ids` maps each phoneme through the vocabulary in the model's `kokoro_config` metadata, drops unknown symbols and keeps at most 510;
     - `style`: row `len(ids) - 1` of the voice array (shape 1×256, float32);
     - `speed`: `[1.0]` as float32.
     
     The output is 24 kHz mono float audio.
4. **Numbers:** the plugin must still write numbers out in words before synthesis. The voice misreads digits (WER 0.064 on the digit script against 0.050 spelled out, in the bake-off).

**Avoid:**
- **The int8 model:** it runs twice as slow on this CPU and showed three more misheard words.
- **kokoro-onnx's own `lang="pt-br"` G2P:** it feeds the model a token set it was not trained on.

**Still open:**
- **Listening:** the maintainer has not yet compared this take with the PyTorch take by ear.
- **macOS:** not run, and Kokoro on onnxruntime 1.23.2 (what resolves there) has not been tried.
- **fp16:** not measured.
