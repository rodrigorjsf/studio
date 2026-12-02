# Third-party material in the estudio plugin

The plugin depends on no other plugin, marketplace or skill. It carries four pieces derived from
third-party work, and it fetches one engine, one voice and one second listener that it does not carry, listed here with their upstream, the exact commit used, and the license terms.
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

## 6. Second listener: the Vosk package, fetched, and a Portuguese model, mirrored (Apache-2.0)

| | |
|---|---|
| Package | `vosk` 0.3.44 from PyPI, https://github.com/alphacep/vosk-api, license **Apache-2.0** (the PyPI classifier of the release and the `COPYING` of the repository) |
| Model | `vosk-model-small-pt-0.3`, "Lightweight wideband model for Android and RPi", from https://alphacephei.com/vosk/models, archive `vosk-model-small-pt-0.3.zip` with sha256 `6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7`, listed on that page under **Apache 2.0**; the archive's own README says only "Portuguese model for android" |
| Mirror | Release `ouvinte-vosk-small-pt-0.3-6e1ce90` of https://github.com/rodrigorjsf/studio |
| In this plugin | nothing is bundled. The Preparação step `vosk` installs the package into the plugin data folder's private Python and downloads the fourteen model files from the Release, checking each sha256 recorded in `vendor.json` (source `local-listener`, mode `mirrored`). |

**The package is not part of this package.** It is fetched from PyPI onto the Criadora's own computer and imported only by `scripts/transcrever-vosk.py`, the second listener of the Prova (ADR 0012), which hears a render independently of the speech model. `vosk` 0.3.44 is the pin because it is the newest release with a wheel for macOS, Linux and Windows alike: 0.3.45 has none for macOS.

**The model files are redistributed unmodified.** The archive is unpacked and each of its files goes to the Release byte for byte, as one asset named by its path inside the model with `/` written as `__` (`ivector/final.ie` is `ivector__final.ie`); the Preparação puts each back at its path. The maintainer refreshes the mirror with the repository's `scripts/espelhar-vosk.sh` (not part of this package), which refuses an archive whose sha256 is not the one above. The Apache License 2.0, which applies to the package and to the model:

```text

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

## 7. NVIDIA graphics-card libraries for the speech model, fetched only where an NVIDIA card is present (NVIDIA licence)

| | |
|---|---|
| Packages | `nvidia-cublas-cu12` 12.9.2.10, `nvidia-cudnn-cu12` 9.28.1.4 and `nvidia-cuda-nvrtc-cu12` 12.9.86 (a dependency of cuBLAS, pinned too) from PyPI, https://developer.nvidia.com/cuda-zone; each wheel's metadata declares `LicenseRef-NVIDIA-Proprietary` and carries NVIDIA's licence agreement in its own `License.txt` |
| Why | CTranslate2 4.x, which faster-whisper runs the speech model on, needs cuBLAS for CUDA 12 and cuDNN 9 to use an NVIDIA card; faster-whisper's documentation names these two PyPI packages as the way to provide them |
| In this plugin | nothing is bundled and nothing is mirrored. Only on a computer where `nvidia-smi` answers, the Preparação step `python` (and `tudo`) has uv install the three pinned wheels (about 1.3 GB to download, about 2.1 GB installed) from PyPI into the plugin data folder's private Python; `scripts/transcrever.py` loads them from there. A computer without an NVIDIA card never downloads them. |

**The libraries are not part of this package.** The wheels are fetched from PyPI onto the Criadora's own computer, under NVIDIA's own licence terms, which travel inside them; this plugin neither redistributes nor modifies them. Claude Code deletes the plugin data folder, and the libraries with it, when the plugin is uninstalled.
