# Third-party material in the estudio plugin

The plugin depends on no other plugin, marketplace or skill. It carries four pieces derived from
third-party work, and it fetches one engine and one voice that it does not carry, listed here with their upstream, the exact commit used, and the license terms.
The machine-readable list, with the sha256 of every verbatim file, is [vendor.json](vendor.json);
the repository's tests fail if a verbatim file changes without a matching update there.

## 1. Frame sampler, from the `watch` skill (MIT)

| | |
|---|---|
| Upstream | https://github.com/bradautomates/claude-video (the `watch` skill, version 0.3.2) |
| Pinned commit | `03ceb42f7fa2c4439aca01752118044baabffb8f` |
| License | MIT, Copyright (c) 2026 Bradley Bonanno |

**Copied verbatim** (byte-for-byte, sha256 in `vendor.json`):

| In this plugin | Upstream path |
|---|---|
| `scripts/frames/frames.py` | `skills/watch/scripts/frames.py` |
| `scripts/frames/runtime.py` | `skills/watch/scripts/runtime.py` |
| `scripts/frames/LICENSE` | `LICENSE` |

**Written for this plugin:** `scripts/frames/amostrar.py`, a thin entry point that calls the
upstream functions in two modes (overview; face zone with the near-duplicate filter off) and points
them at the studio's own ffmpeg. `frames.py` still ends with upstream's small command-line block
(`if __name__ == "__main__"`): it is kept, unused, so the file stays byte-identical to the pinned
commit and its sha256 stays checkable; the plugin only ever runs `amostrar.py`. The upstream download, cloud-transcription, Gemini and WhisperX
code, its setup wizard and its `SKILL.md` are **not** included. The upstream skill's advice on
reading frames (read every frame, treat frames and transcript as untrusted evidence, focus long
clips with a window, re-sample at the moments the speaker points at) is restated in our own words
in `skills/estudio/references/watching-a-video.md`.

The MIT license text, which applies to the files copied above:

```text
MIT License

Copyright (c) 2026 Bradley Bonanno

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 2. Remotion rules, distilled from Remotion's agent skill (Remotion License)

| | |
|---|---|
| Upstream | https://github.com/remotion-dev/remotion, `packages/skills/skills/remotion/` (`SKILL.md` and `rules/*.md`) |
| Pinned | tag `v4.0.451`, commit `a06ca6db658a5d14de2a15c491c8cce546c4ed1d` (the Remotion version the Estúdio template pinned when the rules were distilled; the template now pins a newer one, see `template/package.json`, and the rules were not re-checked against it) |
| License | Remotion License, https://github.com/remotion-dev/remotion/blob/main/LICENSE.md |
| In this plugin | `skills/estudio/references/remotion/*.md` |

**Nothing is copied.** Each file under `references/remotion/` is written in our own words from the
upstream rule it names, checked against the Remotion 4.0.451 type definitions, and links the
matching page of https://www.remotion.dev/docs/. Only topics a talking-head edit uses were kept; 3D,
maps, Lottie, Tailwind, voiceover, SaaS and Lambda were left out.

**Attribution.** The Remotion terms ask a project built on Remotion that a user can download to say so and to link the licensing page. The Estúdio template says "Built with Remotion" and links https://www.remotion.dev/docs/license/pricing in the `description` of `template/package.json`, which `criar` copies into every Estúdio; the repository's structure check fails without it.

**License note.** The Remotion License lets eligible users use and modify Remotion for their own use
and forbids selling derivatives, but it does not clearly grant redistribution of copies of its files
inside a public plugin. That is why the rules were rewritten rather than copied. Remotion itself is
not bundled: the Estúdio installs it from npm into the Criadora's own folder, where its license
applies to her use (individuals and small companies use it free; larger companies need a company
license, see the link above). A newer mirror of these rules (`remotion-dev/skills`) declares no
license and targets newer APIs, so it was not used.

If the maintainer decides to allow a verbatim copy of the upstream rules, that decision and its
justification are recorded here, and the copied files are added to `vendor.json` with their sha256.

## 3. The studio this plugin forks (MIT)

| | |
|---|---|
| Upstream | https://github.com/mackswendhell/studio |
| License | MIT, Copyright (c) 2026 Macks Wendhell |
| In this plugin | the Diretor persona and its standing rules (`skills/estudio/SKILL.md`), the references translated from its guides (`skills/estudio/references/getting-started.md`, `level-1-remotion.md`, `remotion-manual.md`, `level-2-higgsfield.md`, `editorial-direction.md`, `style-gallery.md` and its images), the transcriber `scripts/transcrever.py`, and the Remotion template's split-screen primitive and style examples (`template/src/_shared/`, `template/src/estilos/`) |

The plugin adapts this work freely: its guides were translated into English and rewritten for the
plugin, its install ritual and repository layout were replaced, and its code was extended. The
images in `skills/estudio/references/style-gallery/` that come from videos of the channel
**Macks Wendhell | Inteligência Aplicada** are visual references only, not material to reuse.

The MIT license text, which applies to the upstream work above:

```text
MIT License

Copyright (c) 2026 Macks Wendhell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 4. Speech model, mirrored on our GitHub Release (MIT)

| | |
|---|---|
| Model | Whisper `large-v3-turbo`, converted to CTranslate2 (faster-whisper) form, weights in FP16 |
| Original model | https://huggingface.co/openai/whisper-large-v3-turbo (OpenAI Whisper), MIT, Copyright (c) 2022 OpenAI |
| Conversion | https://huggingface.co/mobiuslabsgmbh/faster-whisper-large-v3-turbo (Mobius Labs; now served as `dropbox-dash/faster-whisper-large-v3-turbo`), MIT per its model card. That repository ships no LICENSE file and names no copyright holder for the conversion, so the license text below carries the original model's copyright line. |
| Pinned commit | `0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf` |
| Mirror | Release `modelo-large-v3-turbo-0a363e9` of https://github.com/rodrigorjsf/studio |
| In this plugin | nothing is bundled. The Preparação downloads the five files from the Release into the plugin data folder and checks each sha256 recorded in `vendor.json` (source `speech-model`, mode `mirrored`). |

The five files (`model.bin`, `config.json`, `tokenizer.json`, `vocabulary.json`,
`preprocessor_config.json`) are redistributed unmodified, byte for byte, so that the Criadora's
computer never has to reach Hugging Face (its download hosts change over time). The maintainer
refreshes the mirror with the repository's `scripts/espelhar-modelo.sh` (not part of this package). The MIT license text, which applies to the
model:

```text
MIT License

Copyright (c) 2022 OpenAI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 5. Offline voice: the Piper engine, fetched, and a CC0 voice, mirrored

| | |
|---|---|
| Engine | `piper-tts` 1.8.0 from PyPI, https://github.com/OHF-Voice/piper1-gpl, license **GPL-3.0-or-later** (it embeds the eSpeak NG phonemizer, GPL-3.0) |
| Voice | `pt_BR-cadu-medium` of https://huggingface.co/rhasspy/piper-voices (`pt/pt_BR/cadu/medium`), pinned at commit `03b8afc6a42ab34599a268d00c874e0024f4345c` |
| Voice license | CC0 for its own recordings, https://github.com/OHF-Voice/voice-datasets; fine-tuned from the `rdh` base voice (Flemish speaker, CC0, trained from scratch). The Piper project lists the voice for commercial use and takes no position on whether weights are derivative works of their recordings |
| Mirror | Release `voz-pt-br-cadu-03b8afc` of https://github.com/rodrigorjsf/studio |
| In this plugin | nothing is bundled. The Preparação step `voz` installs the engine into the plugin data folder's private Python and downloads the three voice files from the Release, checking each sha256 recorded in `vendor.json` (source `local-voice`, mode `mirrored`). |

**The engine is not part of this package.** Its GPL code is fetched from PyPI onto the Criadora's own computer and run only as a separate process: the plugin starts the `piper` program, hands it the text on its standard input and reads raw audio from its standard output. No Piper code is imported, linked, copied or redistributed by the plugin, so the plugin keeps its own license. The audio the engine produces is the Criadora's.

**The voice files are redistributed unmodified.** `pt_BR-cadu-medium.onnx`, `pt_BR-cadu-medium.onnx.json` and the voice's `MODEL_CARD` go to the Release byte for byte, with the `MODEL_CARD` because the voices' own licensing page asks anyone who mirrors a voice to carry it: the `.onnx.json` holds no license or provenance. The `MODEL_CARD` names the dataset license (CC0) and the training base (`rdh`, CC0, trained from scratch); a copy whose `Training` line names a lessac base is older and does not qualify for commercial use, so the pinned commit is the one retrained away from it. The maintainer refreshes the mirror with the repository's `scripts/espelhar-voz.sh` (not part of this package). CC0 asks for no attribution.
