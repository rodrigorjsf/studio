# Concat (jub0t/Concat) - primary-source research for estudio

Pinned commit (main HEAD, committed 2026-12-02): `9316f6aafa4447379a74adfa592e261f61305578`
Latest release at research time: `v0.2.13` (tag commit `0fab8e2f1faf861491b720300485034ef6e87ff5`, published 2026-11-27).
Researched 2026-12-02 from a shallow clone (depth 50) plus `gh api`. Nothing from the repo was built or run.
Paths below are relative to the repo root at the pinned SHA, e.g. `src/crates/...`.
Runtime behaviour (does it render on WSL2 without a display, is pt-BR TTS pleasant) was NOT tested; such claims are marked [unverified].

## 0. Headline findings

1. The scriptable surface is real but narrow for a release user. `concat --mcp` (stdio MCP) ships in every release binary. The `concat-cli` binary (`render`, `api`, `serve`) is source-build only, and the release workflow never builds it. README.md:77 says "A build from source adds a command-line tool."
2. pt-BR TTS exists only on `main`, not in any release. v0.2.13 offers only Chatterbox Turbo, which is English-only (tts.rs:112). Kokoro, with three pt-BR voices, came back on 2026-11-30 (commit `2c43861`, `e52ae86`), after the last release. Its pt-BR text front-end is a hand-written rule phonemizer whose own header lists weak spots (`kokoro/pt.rs:18`).
3. Linux H.264 export goes to NVENC/QSV/AMF when `hardware` is on, otherwise `libopenh264`, because the shipped FFmpeg is LGPL with no x264. No hardware decode on Linux by default (VAAPI is opt-in by name only). No CUDA/NVDEC path (issue #787).
4. AGPL-3.0-or-later plus a commercial licence from the sole copyright holder. Running it as a separate process is fine. Linking or copying code into the MIT plugin is not, without the commercial licence.

## 1. What Concat is

| Item | Finding | Citation |
|---|---|---|
| Pitch | "The open-source CapCut & Edits alternative." Free desktop + Android video editor, AGPL-3.0-or-later. | GitHub repo description (`gh api repos/jub0t/Concat`); README.md:55 |
| Language | Rust workspace, edition 2024, `rust-version = "1.95"`, version 0.2.13. README.md:104 still says 1.93, which is stale against `src/Cargo.toml`. | src/Cargo.toml:1-9; README.md:104 |
| UI toolkit | Slint with the Skia renderer. The window crate expands to ~970,000 lines of generated Rust. | src/Cargo.toml:76-82; src/README.md:60 |
| Crates (23 under `src/crates/`) | concat-core, -media, -doc, -render, -effects, -export, -api, -server, -cli, -host, -speech, -mcp, -vision, -infer, -stretch, -text, -worker, -sched, -log, -corpus, -import, -mobile, plus the `concat` window crate. | src/README.md:7-21; `find` over Cargo.toml files |
| Decode/encode | Links FFmpeg 7+ libav* through `ffmpeg-the-third`. Spawns no ffmpeg process. | src/README.md:54-55; THIRD_PARTY_NOTICES.md:3-8; src/crates/concat-media/Cargo.toml:20 |
| Compositor | Own wgpu 30 GPU compositor, half-float linear light. Uses the platform software adapter (lavapipe on Linux, WARP on Windows) when no GPU exists. | src/Cargo.toml:46-51; src/crates/concat-render/src/gpu.rs:1-30; concat-render/src/lib.rs:15-18 |
| Pipeline | timeline -> plan_frame -> decode -> wgpu composite -> read back -> encode with FFmpeg. | src/crates/concat-cli/src/main.rs:1-12 (doc comment) |
| Maturity | Self-described "beta". Repo created 2026-08-25. 24,116 stars. 331 open issues per the API counter, which includes PRs. 312 open items match `is:issue is:open`. | README.md:87; `gh api repos/jub0t/Concat`; `gh api search/issues` |
| Release cadence | v0.2.1 on 2026-09-04 to v0.2.13 on 2026-11-27, 13 releases in ~12 weeks, about one a week. | `gh api repos/jub0t/Concat/releases` |
| Commit activity | 526 commits since 2026-11-02 (`gh api commits?since=...`). Last commit 2026-12-02. | `gh api repos/jub0t/Concat/commits` |
| Contributors | 62-64 listed contributors by the contributors API (62 without anonymous, 64 with), with `jub0t` as the owner and main author. The copyright line names one person. | `gh api repos/jub0t/Concat/contributors`; LICENSING.md:3 |

Caveat: project age is 3 months and the pace is very fast (weekly breaking-ish releases). Open bugs include #891 (an MCP deadlock when a project is open in the window), #781 (Windows `--mcp` exits immediately), #823 (Linux: no audio device, preview freeze) and #899/#898 (Linux window issues).

## 2. Headless / programmatic use

### 2a. What exists

| Surface | Detail | Citation |
|---|---|---|
| MCP server in the release binary | `concat --mcp [auto\|window\|headless]` (or `CONCAT_MCP_MODE`) is stdio JSON-RPC 2.0. Headless mode "runs Concat's engine itself, with no window." | docs/MCP.md:3, 38-47; src/crates/concat/src/main.rs:77-107 ("no window, no GPU") |
| MCP tool list | project_*, timeline_read, media_probe/import, clip_*, title_add, captions_add, keyframe_*, effects_*, edit_apply (any edit command), export_start/status/wait/cancel, preview_frame, template_*. **No speech/TTS tool and no captions-transcribe tool** (`grep -n speech src/crates/concat-mcp/src/tools.rs` finds nothing). | docs/MCP.md:55-67; src/crates/concat-mcp/src/tools.rs |
| JSON-RPC API | `speech.speak`, `captions.transcribe`, `captions.place`, `models.download`, `export.run` and others exist in the API. Reachable through the window's Automation server (Settings > Automation > Scripts and apps, TCP 127.0.0.1:7420, token) or through `concat-cli serve`. | src/crates/concat-api/src/message.rs:203, 232, 347, 361 |
| `concat-cli` | Subcommands `probe`, `render <in> <out> --frames N --fade N` (a demo slice, not a project render), `api [request]` (JSON-RPC lines on stdin/stdout), `serve --json 127.0.0.1:7420 --socket PATH --token T --root DIR`, `preview`, `check`. | src/crates/concat-cli/src/main.rs:35-110 |
| CLI availability | README: "A build from source adds a command-line tool." No `concat-cli` in the release workflow. Release assets are only the GUI bundles (.deb/.rpm/.AppImage/.pkg.tar.zst/.dmg/.msi/.exe/.apk). | README.md:77; `grep cli .github/workflows/release.yml build-app.yml` (no matches); `gh api releases/tags/v0.2.13` |
| Standalone MCP binary | `concat-mcp` is "for development and the end-to-end test. What ships is the same server inside the app: `concat --mcp`." | src/crates/concat-mcp/src/bin/concat-mcp.rs:4-5 |
| Project file format | One JSON text, `{"concat-project":1, "mint", "view", "media", "sequences", "lanes", "items", ...}`, deterministic and id-ordered. Documented in a module doc comment. No published JSON Schema file for the project. The MCP tool input schemas are generated from the API types with schemars. | src/crates/concat-doc/src/file/mod.rs:4-45; src/Cargo.toml:41-44 |
| Writing a project without the GUI | Possible by editing the JSON directly (risky: edition-1 format, the project is a folder with a `concat.lock`). The supported path is API/MCP edit commands (`project_create`, `clip_add`, `edit_apply`). | docs/MCP.md:43; concat-doc/src/file/mod.rs |
| Export parameters | `export.run` takes output, crf, x264-style preset, width, height, rate_num/den, codec (`h264`/`hevc`/`av1`), ten_bit, color_range, hdr. | src/crates/concat-api/src/message.rs:490-529 |
| Export runs out of process | A crash in the render becomes `export.failed`, not a dead server. | src/crates/concat-cli/src/main.rs:128-141 |

### 2b. Linux / WSL2 without a display

- Source says the `--mcp` path creates no window and needs no GPU (main.rs:77, quoted above), and the compositor falls back to a software adapter (lavapipe) when there is no GPU (concat-render/src/lib.rs:15-18, gpu.rs:20-25). So a headless render is intended to work.
- [unverified] Whether the AppImage/.deb binary starts on WSL2 with no `DISPLAY`/Wayland (it links Slint, Skia, and X11/Wayland libraries). Whether lavapipe is present in WSL2 and fast enough. Whether the audio device error from #823 breaks export. No evidence of anyone running it on WSL2.
- Source build needs Rust 1.95, FFmpeg 7+ dev libs, cmake and a C++ compiler (README.md:104-110).

### 2c. Exact commands (from the docs, not run)

```sh
claude mcp add concat -- /usr/bin/concat --mcp headless        # docs/MCP.md:19-20, 45
cd src && cargo run -p concat-cli -- api '{"method":"catalogue.list","kind":"filter"}'   # src/README.md:44
cd src && cargo run -p concat-cli -- serve --json 127.0.0.1:7420 --root /path/to/work    # concat-cli main.rs:63-84
```

## 3. Rendering performance and features

| Feature | Finding | Citation |
|---|---|---|
| GPU compositing | wgpu 30 (Vulkan/Metal/DX12/GL). Runs on the software adapter if no GPU. | src/Cargo.toml:51; concat-render/src/gpu.rs:20-25 |
| GPU encode | H.264/HEVC: macOS VideoToolbox. Windows NVENC, QSV, AMF, then Media Foundation. **Linux with `hardware`: h264_nvenc, h264_qsv, h264_amf, then libopenh264; HEVC: hevc_nvenc/qsv/amf, then libkvazaar.** AV1: SVT-AV1 on CPU, GPUs' with `hardware`. | src/crates/concat-media/src/encode.rs:175-236 |
| No x264/x265 | Shipped FFmpeg is LGPL with "no x264, x265 or fdk-aac". OpenH264 built from source "does not carry Cisco's patent licence". | THIRD_PARTY_NOTICES.md:10-35 |
| GPU decode | VideoToolbox (macOS), D3D11VA (Windows), MediaCodec (Android). Linux VAAPI is never chosen by default (an i915 hang, #70). No NVDEC/CUDA in `HwDevice`. | src/crates/concat-media/src/hardware.rs:28-31; issue #787 (open) |
| Consequence on Linux | CPU decode of 4K60 HEVC is ~0.3x real time in preview and proxy building (user measurement). Nothing for 1080p/H.264 reported. | issue #787 |
| CUDA | Not used for video. ONNX Runtime uses CoreML/DirectML/NNAPI per platform for the cutout models. | src/Cargo.toml:54-62 |
| Multithreading | Titles "paint on every core". The export worker runs in a separate process. Proxies are built in. | README.md:74; concat-host/src/proxy.rs |
| Codecs / quality | H.264, HEVC, AV1, 10-bit, HDR (HLG/PQ), up to "4K 60". ProRes 4444 and VP9 alpha also exist. | README.md:73; concat-api/src/message.rs:511-528; encode.rs:177-181 |
| 9:16 / 16:9 | The timeline `frame` is arbitrary width x height. 1080x1920 appears in the code and in a user's project (issue #891). The default is 1920x1080@30. | concat-doc/src/model/sequence.rs:74-78; concat-host/src/proxy.rs:425; issue #891 |
| Captions | `captions_add` MCP tool places timed text lanes with a style (burned in as titles at export). `captions.transcribe` and `captions.place` in the API. Transcription: whisper.cpp or Parakeet (see 4). | docs/MCP.md:62; concat-mcp/src/tools.rs:397; concat-api/src/message.rs:232-247 |
| Transitions, keyframes, effects | "100+ effects, filters and transitions", keyframes with a curve editor, speed ramps, masks. Effects are WGSL shader packages. | README.md:70-72; src/README.md:15 (concat-effects) |
| Templates | `template_list`, `template_instantiate`. | docs/MCP.md:65 |

## 4. Text-to-speech and other AI

### 4a. TTS engines

| Engine | Where | Languages | Download | Citation |
|---|---|---|---|---|
| **Chatterbox Turbo** (Resemble AI, ONNX quantised, MIT) | In v0.2.13 and main | **English only** per Concat ("English, slow, a gigabyte"). Voice = a reference recording. 4 stock voices (`af_elizabeth`, `am_mark`, `bf_ruth`, `xm_bob`, all public-domain LibriVox) plus clone from a clip. ~1.1 GB, 9 files. | Hugging Face `ResembleAI/chatterbox-turbo-ONNX` pinned at commit `d21799b...`, mirrored on release `models-v1` of the repo, sha256-verified | speech/src/tts.rs:112, 129-141; models/manifest.toml:114-199 |
| **Kokoro-82M v1.0** (hexgrad, Apache-2.0) | **On `main` only, since 2026-11-30**; not in v0.2.13 | 54 voices, 8 languages. **Portuguese (BR): `pf_dora` (f), `pm_alex` (m), `pm_santa` (m)**. | `onnx-community/Kokoro-82M-v1.0-ONNX` at commit `1939ad2a...`, 366,335,628 bytes, on CPU, 24 kHz | speech/src/kokoro/mod.rs:53, 410-440, 523-536, 949; tts.rs:119 |
| Phone voice | Android only. | system | none | tts.rs:120-125 |

Evidence that Kokoro is absent from the last release:
- `git show v0.2.13:src/crates/concat/Cargo.toml` gives `features = ["beats", "chatterbox", "isolate"]`, with no kokoro or parakeet.
- `models/manifest.toml:108-112`: "Kokoro and Pocket TTS left the app with sherpa-onnx (e63756df)".
- Issue #907 (open, filed 2026-11-27 against 0.2.13): "Kokoro model is completely missing"; the commits that answer it (`2c43861`, `e52ae86`) have #907 in the title and are dated 2026-11-30, three days after the release.
- At the pinned SHA, `src/crates/concat/Cargo.toml:103` enables `"beats", "chatterbox", "isolate", "kokoro", "parakeet"`.

### 4b. pt-BR TTS quality: what is known

- The Kokoro model is an upstream English-centred model with Portuguese voices. Concat did NOT use espeak. It wrote its own pt-BR text front-end: text normalisation (numbers in words, `R$ 5,50` becomes "cinco vírgula cinquenta reais") plus rule-based phonemes. Citation: `kokoro/mod.rs:8-17`, `kokoro/pt.rs:1-20`, tests at `kokoro/pt.rs:420-460`.
- The file's own "Weak spots": open/closed stressed `e`/`o` is not written, so the closed sound is always read; `x` is read as `ʃ` everywhere except `ex-` before a vowel. Citation: `kokoro/pt.rs:18-20`. No dictionary, no heteronyms, no loanwords and no abbreviations are mentioned. [unverified: how often these break real narration]
- The model runs on the CPU at full precision. Smaller exports were tried and rejected (fp16 yields silence on some sentences, int8 is 3x slower). Citation: `kokoro/mod.rs:31-38`.
- No pt-BR listening test, benchmark or MOS was found in the repo or issues. Whether it sounds good in pt-BR is [unverified]; the maintainer would need to listen. Upstream Kokoro's pt-BR voice set is small (1 female, 2 male).
- A related open issue: #913, "App exited while generation text to speech" (macOS, 0.2.13).

### 4c. Other AI features

| Feature | Model | Citation |
|---|---|---|
| Captions (high accuracy) | whisper.cpp GGML in-process (tiny/base/small and larger; multilingual models listed; `("pt","Português")` is in the language list) | models/manifest.toml:201-250; speech/src/transcribe.rs:96 |
| Fast captions | NVIDIA Parakeet TDT 0.6B v3, ONNX, 650 MB, English plus 24 European languages **including `pt`** | speech/src/parakeet.rs:39-53; speech/Cargo.toml:73 |
| Voice isolation | DeepFilterNet 3 (carried in the app) and Spleeter 2-stem (MIT) | speech/Cargo.toml:76-78; manifest.toml:87-106 |
| Beats | Beat This! small | speech/Cargo.toml:79-80 |
| Background removal | RVM MobileNetV3 (GPL-3.0 weights, downloaded on demand), ISNet, SlimSAM | manifest.toml:36-73; LICENSING.md:40-43 |
| Enhance / upscale | Real-ESRGAN general x4v3 (BSD-3-Clause) | manifest.toml:75-85 |
| Stabilise, reverse, speed | Own code | README.md:60-65 |

All model downloads are on demand, from Settings, to a local data folder. The mirror is the repo's own `models-v1` release, with an upstream fallback. Citation: `models/manifest.toml:1-31`. Nothing is uploaded (CODE_SIGNING.md "What Concat sends over the network").

## 5. Platform support and footprint

| Platform | Artifacts in v0.2.13 (bytes) | Citation |
|---|---|---|
| Linux x86_64 | .deb 158,541,392; .rpm 157,806,613; .pkg.tar.zst 147,641,479; AppImage 144,120,312 | `gh api releases/tags/v0.2.13` |
| Linux aarch64 | .deb 146,132,364; .rpm; .pkg.tar.zst; AppImage 130,783,752 | same |
| Windows x86_64 | setup.exe 103,116,717; .msi 119,717,888 (unsigned; ARM paused, #326) | same; README.md:83; CODE_SIGNING.md:1-8 |
| macOS | arm64 .dmg 87,044,482; x86_64 .dmg 115,703,948 | same |
| Android | arm64 .apk 46,486,574 | same |

- The release binaries bundle the LGPL FFmpeg shared libraries; models are fetched separately (Chatterbox ~1.1 GB, Kokoro ~366 MB, Parakeet ~650 MB, whisper 78 MB to 1+ GB, cutout 15-179 MB). Citation: `models/manifest.toml:3-7`; `speech/Cargo.toml:73`.
- Build from source: Rust 1.95, FFmpeg 7+ dev libs, cmake, a C++ compiler, prebuilt Skia binaries downloaded at build time, and an `ort` ONNX Runtime download. A clean `--profile app` build took 3m18s on an Apple M5, and the binary is 22 MB stripped. Citation: `src/Cargo.toml:119-128`; `src/README.md:54-60`.
- Linux is officially supported (".deb, .rpm, .AppImage and an Arch package", plus a community Flatpak). Quality is uneven: #823, #899, #898, #787. README.md:80-81.

## 6. Licence consequences

Concat licence: AGPL-3.0-or-later, **plus a commercial licence from the single copyright holder** (Jareer Abdullah). Citation: LICENSING.md:1-24; README.md:140-142. Contributions come in under MIT-0 with a sign-off (LICENSING.md:47-52), and `CLA.md` exists, so the owner can relicense. Some bundled parts are separate: Slint under its GPL-3.0 option, and the RVM weights under GPL-3.0 (LICENSING.md:40-43).

The plugin's own licence: MIT, `Copyright (c) 2026 Macks Wendhell` (`/home/rodrigo/Workspace/studio/LICENSE:1-3`; `plugin/estudio/.claude-plugin/plugin.json:9` `"license": "MIT"`).

Analysis (this is not legal advice; I read the project's own statements and the standard AGPL-3.0 terms):

| Use | Consequence |
|---|---|
| **(a) Invoke as a separate external program** (`concat --mcp` over stdio, `concat-cli api`, or its socket API) | Arm's-length process boundary. The AGPL's copyleft attaches to Concat's own code and to works based on it. The plugin does not become a derivative just by launching a user-installed binary and exchanging JSON. The MIT plugin can stay MIT, as long as the plugin does not bundle or redistribute Concat. If the plugin (or its installer) redistributes the Concat binary, whoever distributes it must offer Concat's corresponding source, which is easy through a link to jub0t/Concat. The AGPL network clause (section 13) matters only when someone modifies Concat and lets others interact with it over a network. Recommended: the user installs Concat; the plugin only detects and calls it. |
| **(b) Link a crate** (`concat-api`, `concat-doc`, `concat-export`, ...) | All 23 crates are AGPL-3.0-or-later (`src/Cargo.toml:9`, `license.workspace`). Linking makes the combined work AGPL. The plugin is a Node/TS Claude plugin; there are no Rust bindings, and no crates.io publication was verified. Practically a non-starter for MIT, unless the commercial licence is agreed in writing (LICENSING.md:23-26). |
| **(c) Copy code into the MIT plugin** | The copied portions stay AGPL. They cannot be relicensed MIT, and the plugin would become AGPL in effect if it incorporates them. Exceptions: files whose upstream is permissive, such as the MIT-0 contributions, but those cannot be separated from the maintainer's AGPL header on each file (`SPDX-License-Identifier: AGPL-3.0-or-later` is at the top of every source file). The ideas and the file-format documentation are not copyrightable expression. Reimplementing independently is fine. |

Models and data have their own licences, independent of the AGPL: Kokoro Apache-2.0 (kokoro/mod.rs:5), Chatterbox MIT, whisper MIT, Parakeet [unverified: the NVIDIA model-card licence was not read], RVM GPL-3.0 (manifest.toml:45). Codec patents are "the user's responsibility" per LICENSING.md:28-34.

Related project fact: the maintainer memory note prefer-vendor-or-rewrite-over-plugin-dependency says to keep estudio independent of third-party plugins; calling an external GUI app is a different thing from vendoring, but it adds a user-installed prerequisite.

## 7. Source pointers for follow-up

- Verify pt-BR voice quality by hand: build or download a main-branch build (the AppImage from a release will not have Kokoro), or run upstream Kokoro (Apache-2.0) directly. The upstream model with hexgrad/espeak-ng phonemisation is what is compared against Concat's rule-based front-end.
- Track: #787 (Linux decode), #891 and #781 (MCP bugs), #907 (Kokoro, closed by commits, but the issue is still open), #770 (batch TTS from SRT), #823 (Linux basic function).
