# Remotion for long-form 16:9 videos (20-30 min, 1080p30): research note

- **Accessed:** 2026-11-30 (every URL below was read that day, unless marked otherwise).
- **Question:** can the `estudio` template, which renders locally with Remotion, produce a 25-minute 1080p30 video with these parts?
  - 250-350 beats: stills with Ken Burns motion, stock clips, maps, captions, lower-thirds, vignette and grain
  - a TTS narration track
  - a music bed ducked under the narration
  - SFX
- **Scope:** Remotion docs, Remotion GitHub, the Remotion licence and terms, FFmpeg docs, YouTube Help. ElevenLabs docs appear once, only for the shape of its TTS timestamps.

## Labels

- **[verified]**: read in a primary source today. For load-bearing numbers, the raw `.mdx` source of the doc page (from `github.com/remotion-dev/remotion/tree/main/packages/docs/docs`) or the code was grepped. For the "not mentioned" claims, the full page was grepped.
- **[sourced]**: read in a primary source today, but only through a summarising fetch tool. The raw text was not grepped.
- **[derived]**: arithmetic or inference from verified facts. The reasoning is shown.
- **[unverified]**: not confirmed in a primary source. Treat it as a hypothesis to test.

The docs are live and describe Remotion **4.0.547**, the npm `latest` dist-tag, published 2026-11-24 (`registry.npmjs.org/remotion`) [verified]. Some doc pages already mention props marked 4.0.548.

The template pins **4.0.451** (`plugin/estudio/template/package.json`: `remotion`, `@remotion/cli` and `@remotion/media` at 4.0.451), published 2026-04-22 [verified]. Every flag below carries a version gate:

- **works at 4.0.451**: available in the pinned version.
- **needs upgrade**: introduced after 4.0.451.

---

## 0. How the template renders today (repo facts)

These facts come from the repo files and were read today [verified].

- **`plugin/estudio/template/remotion.config.ts`** sets:
  - `Config.setCodec('h264')`
  - `Config.setVideoImageFormat('jpeg')`
  - `Config.setPixelFormat('yuv420p')`
  - `Config.setPublicDir('projetos')`
  - `Config.setCachingEnabled(false)`, because the webpack cache fails with EPERM on some Windows installs
- **Delivery command** (`plugin/estudio/skills/estudio/references/level-1-remotion.md`, section 5):
  `npx remotion render src/index.ts <Composicao> "<vídeo>/entrega/<nome> 9x16.mp4" --codec=h264 --crf=17`
  It sets no concurrency, chunking or hardware-acceleration options.
- **Edit frame rate:** the edit renders at a constant 30 fps (`EDICAO_FPS`).
- **Word transcript:** stored as `transcricao/palavras.json`, a list of `{w, s, e}` with times in seconds (`plugin/estudio/scripts/lib/ingest.mjs`, `transcriptProblem`).
- **Packages:** `@remotion/renderer` and `@remotion/captions` are **not** direct dependencies of the template. Using `combineChunks()` or `createTikTokStyleCaptions()` means adding them, pinned to the same version as `remotion`.
- **ffmpeg:** the plugin installs a system ffmpeg (`plugin/estudio/scripts/instalar.ps1`, `verificar.sh`). No `ffmpeg` is on PATH in the maintainer's WSL2 shell today, so the filter availability below was **not** checked locally.

---

## 1. Rendering a 25-minute 1080p30 composition locally

A 25-minute composition at 30 fps has 45,000 frames: 25 × 60 × 30 = 45,000 [derived].

### 1.1 Documented performance levers

| Lever | What the docs say | Version gate | Source |
|---|---|---|---|
| `--concurrency` | The number of browser tabs that render frames in parallel. Minimum 1, maximum `os.cpus().length`; it also accepts a percentage such as `50%` [verified, `packages/renderer/src/options/concurrency.tsx`]. The default is `Math.round(Math.min(8, Math.max(1, maxCpus / 2)))`, so half the CPU threads, capped at 8 [verified, `packages/renderer/src/get-concurrency.ts` on `main`]. The value "can make rendering faster or slower" [sourced]. | works at 4.0.451 | https://www.remotion.dev/docs/cli/render , https://www.remotion.dev/docs/terminology/concurrency |
| `npx remotion benchmark` | The documented way to pick a concurrency: `--runs` (default `3`) and `--concurrencies` (comma-separated) [sourced]. | works at 4.0.451 | https://www.remotion.dev/docs/cli/benchmark |
| `--image-format` | `jpeg` is the default and the fastest. `png` is needed only for transparency [sourced]. The template already uses JPEG. | works at 4.0.451 | https://www.remotion.dev/docs/cli/render , https://www.remotion.dev/docs/performance |
| `--x264-preset` | `ultrafast` … `placebo`, default `medium`. Applies to `h264`, `h264-mkv` and `h264-ts` [sourced]. | works at 4.0.451 (since 4.0.22) | https://www.remotion.dev/docs/cli/render |
| `--crf` | The H.264 default is **18** (range 1-51) [sourced]. It cannot be combined with `--video-bitrate` or with hardware acceleration [verified]. | works at 4.0.451 | https://www.remotion.dev/docs/encoding , https://www.remotion.dev/docs/hardware-acceleration |
| `--hardware-acceleration` | Values: `disable` (default), `if-possible`, `required`. macOS uses VideoToolbox, for H.264 and H.265 from 4.0.236 and ProRes from 4.0.228. Linux and Windows use NVENC (NVIDIA only), from 4.0.484. Not supported on Lambda or Cloud Run [sourced]. **`crf` is incompatible:** with `required` the render throws; with `if-possible` it silently falls back to software encoding. The docs say to use `--video-bitrate` instead, and that "`--video-bitrate=8M` achieves a similar file size than software encoding when exporting a H.264 Full HD video" [verified, `hardware-acceleration.mdx` lines 99-106]. | VideoToolbox: works at 4.0.451. NVENC: needs upgrade (4.0.484). | https://www.remotion.dev/docs/hardware-acceleration |
| Shared-memory capture | Frames pass to FFmpeg as raw bitmaps, with no JPEG compression. Requirements [verified, `shared-memory-capture.mdx` lines 27-34]: an Apple Silicon Mac on macOS 15+, or Linux x64/ARM64 with glibc 2.35+ (Ubuntu 22.04 and later). Not on Windows or Intel Macs. Only with the default Chrome Headless Shell. It needs parallel encoding, and it makes `imageFormat`/`jpegQuality` irrelevant. Disable it with `--disable-shared-memory-capture`. The docs give no speed-up figure [sourced]. | **needs upgrade** (4.0.534, release notes v4.0.534 [verified]) | https://www.remotion.dev/docs/shared-memory-capture |
| Parallel encoding | FFmpeg encodes while Chrome renders the next frames. It is on by default since 4.0.534 [sourced]. It adds about "30-80MB for a 1080p video" of peak memory [verified, `parallel-encoding.mdx` line 29]. Disable it with `--disallow-parallel-encoding` (flag since 4.0.315). | Flag works at 4.0.451; the default changed in 4.0.534. | https://www.remotion.dev/docs/parallel-encoding |
| `--chrome-mode` | `headless-shell` (default) is "faster for CPU-bound video rendering". `chrome-for-testing` is for GPU-accelerated Linux environments only [sourced]. | works at 4.0.451 (since 4.0.248) | https://www.remotion.dev/docs/miscellaneous/chrome-headless-shell |
| `--gl` | OpenGL backend: `angle`, `egl`, `swiftshader`, `swangle`, `vulkan`, `angle-egl`. The default `null` lets Chrome decide [sourced]. | works at 4.0.451 | https://www.remotion.dev/docs/cli/render |
| Video component | "Use `<Video>` from `@remotion/media` for the best video rendering performance." `<OffthreadVideo>` and `<Html5Video>` "are not optimized" [sourced]. The comparison table rates the render speed of `<Video>` (`@remotion/media`) as "Fastest", `<OffthreadVideo>` as "Fast" and `<Html5Video>` as "Medium". `<Video>` supports partial download of long assets; `<OffthreadVideo>` does not [sourced]. | `@remotion/media` is already a template dependency | https://www.remotion.dev/docs/performance , https://www.remotion.dev/docs/video-tags |
| `--offthreadvideo-cache-size-in-bytes` | Applies only to `<OffthreadVideo>`. The default is half the system memory available at render start (since 4.0.23) [sourced]. | works at 4.0.451 | https://www.remotion.dev/docs/cli/render |
| `--media-cache-size-in-bytes` | Applies to `<Video>`/`<Audio>` from `@remotion/media`. One shared cache per render, not per tag. It defaults to up to 50% of available memory, with a minimum of 500MB and a maximum of 20GB [verified, `media/cache.mdx` lines 22-23]. Flag since 4.0.352 [sourced]. | works at 4.0.451 | https://www.remotion.dev/docs/media/cache |
| GPU-bound effects | WebGL (including Mapbox), 2D canvas, `box-shadow`, `text-shadow`, gradients, and `blur`/`drop-shadow` filters depend on a GPU and become bottlenecks without one. "Replacing them with precomputed images gives the best performance" [sourced]. | n/a | https://www.remotion.dev/docs/performance |
| `--scale` | Lower resolutions render faster [sourced]. Useful for draft renders, for example `--scale=0.5`. | works at 4.0.451 | https://www.remotion.dev/docs/performance |
| `--log=verbose` | Lists the slowest frames [sourced]. | works at 4.0.451 | https://www.remotion.dev/docs/performance |

### 1.2 Published render-speed figures

- **Local renders:** Remotion publishes **no** local render-speed figures (frames per second per machine) in the docs read today [sourced: the performance page names no numeric targets; `shared-memory-capture` says "Overall render speed depends on your composition, encoder and machine"].
- **Lambda:** the only published timings are for Lambda (§6).
- **Local estimate:** any wall-clock estimate for a 25-minute render on a laptop is therefore **[unverified]**. Measure it: render a representative 60-second slice (§7) and multiply by 25.

### 1.3 Known issues relevant to long compositions

- **Memory kills.** "Compositor quit with signal SIGKILL" and "FFmpeg quit with code null (SIGKILL)" mean the OS killed the process, usually for memory. The frame-extraction cache may fill 50% of memory. Documented fixes, in order:
  1. lower the cache size
  2. update Remotion
  3. lower `--concurrency`
  4. use `--disallow-parallel-encoding`
  5. add RAM

  [sourced] https://www.remotion.dev/docs/troubleshooting/sigkill
- **Long `<OffthreadVideo>` renders on Chrome 158** retained frame blobs and could run out of memory. Fixed by PR #12834, merged 2026-10-30 and shipped in **v4.0.540** [verified: `gh api` on the PR, plus the v4.0.540 release body]. **Needs upgrade.** This is another reason to use `<Video>` from `@remotion/media` for stock clips. https://github.com/remotion-dev/remotion/pull/12834
- **Rendering hangs on many-CPU machines** from too many Chrome video-decoder threads. Fixed by PR #12085 (decoder threads capped at 16), shipped in **v4.0.535** [verified]. **Needs upgrade.** https://github.com/remotion-dev/remotion/pull/12085
- **`@remotion/media` creating a decoder per frame** for videos whose start is delayed by a fractional amount. Issue #13011 was opened and closed on 2026-11-06 [verified state]; the fixing release was not identified. Avoid the trigger: keep each stock clip's `<Sequence from>` on an integer frame. https://github.com/remotion-dev/remotion/issues/13011
- **Many audio layers on native Windows** fail with `ENAMETOOLONG`, because the generated FFmpeg command exceeds Windows' 8192-character limit. Documented workarounds [verified, `enametoolong.mdx` line 26]:
  - `muted` on videos without sound
  - render on macOS/Linux/WSL
  - render portions with `--frames` and join them with an FFmpeg concat

  This matters because the plugin also installs on native Windows (`instalar.ps1`), and a long-form edit with hundreds of per-paragraph TTS files and SFX is exactly the many-audio-layers case. https://www.remotion.dev/docs/enametoolong
- **No documented composition-length limit.** No page read today states a maximum `durationInFrames` or a maximum number of `<Sequence>`s [sourced: absence]. Whether 300 beats in one composition stay responsive in Studio is **[unverified]**.

### 1.4 Splitting the render (chunking)

Chunking is a **resilience choice, not a documented requirement**. No doc says that long local renders must be chunked. What chunking buys:

- a crash costs one chunk, not 25 minutes
- partial review is possible
- native Windows avoids ENAMETOOLONG

The docs contain **two different recipes** for seams.

**Recipe A, `combineChunks()`** (`@remotion/renderer`, since **4.0.279**, works at 4.0.451; `sampleRate` needs 4.0.448) [sourced]. It is the official Distributed rendering guide, https://www.remotion.dev/docs/distributed-rendering and https://www.remotion.dev/docs/renderer/combine-chunks:

- Every chunk must have the same frame count, except the last ("Violating this rule might lead to audio artifacts if you are using the aac audio codec").
- Each chunk uses `renderMedia()` with `frameRange`, `enforceAudioTrack: true`, `compositionStart` and codec `h264-ts` (not `h264`).
- With more than 4 frames per chunk and AAC audio: `forSeamlessAacConcatenation: true`. Otherwise use `audioCodec: 'pcm-16'`.
- `separateAudioTo` writes each chunk's audio to its own file.
- `combineChunks({videoFiles, audioFiles, codec: 'h264', fps, framesPerChunk, compositionDurationInFrames, ...})`.
- The docs warn: an "advanced API", "hard-to-use", and misuse can cause "audio and video artifacts" [sourced].
- It is Node/Bun only, so it needs a small script, not a CLI one-liner.

**Recipe B, pcm-16 plus FFmpeg** (`lambda/how-lambda-works.mdx` lines 42-43) [verified]: "The seamless concatenation of chunks is not a public API at the moment. You may render chunks using `frameRange` and `audioCodec: "pcm-16"` which you can concatenate using FFmpeg." https://www.remotion.dev/docs/lambda/how-lambda-works

- Since 4.0.123, `--for-seamless-aac-concatenation` "trims the audio to the nearest AAC frame", which is "required for seamless concatenation of AAC files" [sourced]. https://www.remotion.dev/docs/options/for-seamless-aac-concatenation
- `--frames=A-B` exists since 2.0.0 (works at 4.0.451). Comma lists such as `--frames=0-99,150-199` render several ranges into **one** video since **4.0.502** (needs upgrade) [verified, `cli/render.mdx` line 159].

**Recommended for this project: Recipe C, no audio seam at all** [derived; **untested, unverified**]:

1. Render the picture in equal chunks with `--muted --frames=<a>-<b> --codec=h264`.
2. Join the chunks with the FFmpeg concat demuxer (`-f concat -c copy`). The chunks share identical encoder settings, so a stream copy should be valid.
3. Produce **one** full-length audio file. Either pre-mix it with ffmpeg (§2.4), or render the audio once with Remotion (`npx remotion render … out/audio.wav`; audio-only `mp3`/`aac`/`wav` output is supported [sourced], https://www.remotion.dev/docs/audio/exporting).
4. Mux once: `ffmpeg -i video.mp4 -i mix.wav -c:v copy -c:a aac -b:a 384k -movflags +faststart out.mp4`.

This avoids the AAC-priming seams that recipes A and B exist to handle. The risk is the video concat join (keyframe at chunk start, timestamp continuity); a test render must check it.

---

## 2. Audio

### 2.1 Placing many audio files

- **Component:** `<Audio>` from `@remotion/media` is the recommended component. During render it "extracts the exact audio using Mediabunny instead of FFmpeg" [sourced]. https://www.remotion.dev/docs/media/audio
- **Placement:** put each per-paragraph TTS file or SFX inside a `<Sequence from={…} durationInFrames={…}>`. Use `trimBefore` and `durationInFrames` to pick the source range; `trimAfter` is deprecated [sourced].
- **Limits:** the docs give **no** limit on the number of `<Audio>` elements [sourced: absence]. The native-Windows ENAMETOOLONG limit (§1.3) is the documented ceiling in practice.
- **Fallback:** if a codec is unsupported, `<Audio>` falls back to `<Html5Audio>` during server-side rendering. `disallowFallbackToHtml5Audio` makes the render fail instead [sourced].

### 2.2 Volume curves (ducking inside Remotion)

- **Range:** `volume` takes a number "between `0` and `1`", default `1` [verified, `audio/volume.mdx`].
- **Callback form:** "The `volume` prop also accepts a `(frame: number) => number` callback, but this is no longer recommended. Use `useCurrentFrame()` and `interpolate()` to calculate a numeric volume instead." [verified, `media/audio.mdx` line 121]
- **Documented pattern** [verified, `audio/volume.mdx`]:
  ```tsx
  volume={interpolate(frame, [0, fps], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}
  ```
  "Keep `interpolate()` inline in the `volume` prop so Studio interactivity can recognize and edit the keyframes" (timeline editing from 4.0.530, needs upgrade).
- **Ducking:** Remotion has no built-in ducking or sidechain. Ducking means computing the music volume from the narration segments (known from the plan):
  ```tsx
  interpolate(frame, [segStart-6, segStart, segEnd, segEnd+9], [0.35, 0.12, 0.12, 0.35], {extrapolateLeft:'clamp', extrapolateRight:'clamp'})
  ```
  The levels shown are illustrative [derived]. This needs the narration timing as data, which a TTS pipeline already has.

### 2.3 Loudness target (-14 LUFS)

- **YouTube Help gives no LUFS number.** The upload-encoding page was fetched in full and grepped: no "loudness" or "LUFS" string [verified]. https://support.google.com/youtube/answer/1722171
- **Stable volume:** YouTube's "stable volume" page says it is "turned on by default" and "balances the range between quiet and loud", with no numeric target [sourced]. https://support.google.com/youtube/answer/14106294
- **-14 LUFS** as YouTube's reference appears only in third-party sources, for example https://productionadvice.co.uk/stats-for-nerds/ and https://www.meterplugs.com/blog/2019/09/18/youtube-changes-loudness-reference-to-14-lufs.html. They also say YouTube turns loud audio down but does not turn quiet audio up. **[unverified, third-party only]**
- **Nearest Google first-party figure:** the Google Assistant audio guide recommends -16 LUFS stereo and -19 LUFS mono. It is not YouTube-specific [sourced]. https://developers.google.com/assistant/tools/audio-loudness
- **What YouTube Help does specify** [sourced, same page]:
  - MP4 container
  - AAC-LC (or Opus) audio
  - 48 kHz sample rate
  - 384 kbps stereo audio bitrate
  - 8 Mbps video bitrate for 1080p SDR at 24-30 fps
  - 4:2:0 chroma
  - moov atom at the front ("Fast Start")
- **Remotion and loudness:** no Remotion render option for loudness normalisation was seen in the render flags read today [sourced: absence in `cli/render`]. Normalisation has to happen in ffmpeg.
- **Practical target:** about -14 LUFS integrated, true peak ≤ -1 dBTP [unverified, third-party convention].

### 2.4 Pre-mixing narration and music with ffmpeg instead

These FFmpeg filters exist and are documented [verified, https://ffmpeg.org/ffmpeg-filters.html, grepped today]:

- **`loudnorm`:** EBU R128. Options `I` (range -70 to -5, default -24), `LRA` (default 7), `TP` (range -9 to 0, default -2). It has a dual-pass mode: pass `measured_I`, `measured_LRA`, `measured_TP` and `measured_thresh` with `linear=true` (the default). Use `print_format=json` to get the measurements. In dynamic mode it upsamples to 192 kHz, so set `-ar 48000` on output.
- **`sidechaincompress`:** compresses input 1 by the level of input 2. Defaults: `threshold` 0.125, `ratio` 2, `attack` 20 ms, `release` 250 ms, `makeup` 1, `knee` 2.82843.
- **`amix`:** `inputs`, `duration` (`longest` by default), `weights`, `normalize` (enabled by default; "Beware of heavy clipping" when disabled), `dropout_transition` (default 2 s).

**Recommendation** [derived]: pre-mix the audio outside Remotion for long-form.

1. Concatenate the per-paragraph TTS files into one narration WAV. The timing is known.
2. Duck the music: either `sidechaincompress` keyed on the narration, or explicit volume automation.
3. Add the SFX.
4. Apply two-pass `loudnorm` to about -14 LUFS, TP -1 [unverified target].
5. Give Remotion **one** `<Audio>`, or none: mux after the render (§1.4 recipe C).

Why:

- ENAMETOOLONG on native Windows disappears.
- There are no audio seams.
- Loudness becomes measurable and deterministic.
- The Remotion render can be `--muted`, which "can make your render faster" [sourced, render docs].

What it costs:

- Music and SFX timing edits need a re-mix, not a Studio drag.
- The Studio preview has no audio, unless the pre-mix is also loaded as an `<Audio>` for preview.
- `loudnorm` in the plugin's installed ffmpeg was not confirmed on the maintainer box (no ffmpeg on PATH in WSL today) [unverified locally].
- `npx remotion ffmpeg` ships an FFmpeg 7.1-line binary limited to Remotion's codecs. Its filter set is not documented [sourced], so do not rely on it for `loudnorm`. https://www.remotion.dev/docs/cli/ffmpeg

---

## 3. Ken Burns and still-image performance

- **`<Img>`:** waits for the image to load before rendering the frame, through a `delayRender()`. `maxRetries` defaults to 2 with exponential backoff. On final failure since 4.0.0 it calls `cancelRender` unless you pass `onError`. Its `premountFor` (lets the image "load and decode before it becomes visible") needs **4.0.497** (needs upgrade) [sourced]. https://www.remotion.dev/docs/img
- **Image size limit:** the only documented limit is Chrome's maximum of 2^29 pixels. There is **no** documented guidance on memory, performance or recommended resolution [sourced: absence].
- **Premounting** "has no effect during rendering"; it only helps the Player and Studio preview [sourced]. https://www.remotion.dev/docs/player/premounting
- **Remotion has no Ken Burns doc** [sourced: absence in a remotion.dev-restricted search]. The usual pattern is a CSS `transform: scale(...) translate(...)` driven by `interpolate(frame, …)` on an `<Img>` with `objectFit: cover`. Transforms are not in the docs' list of GPU-bound CSS (§1.1), so they should be cheap on CPU-only renders [derived, unverified as a measurement].
- **Recommended source resolution** [derived]: to avoid upscaling, the source must be at least 1920 × S by 1080 × S, where S is the largest zoom the beat reaches.
  - S = 1.15 needs at least 2208 × 1242.
  - S = 1.3 needs at least 2496 × 1404.
  - A pan with no zoom also needs extra width equal to the travel distance.
  - Generating stills at about 2560 × 1440 covers zooms up to 1.33 with no upscaling.

  Larger sources cost decode time and memory in every tab; the per-tab cost is not documented [unverified].
- **Vignette, grain and maps** [derived from the GPU-effects guidance, §1.1]:
  - Pre-render the vignette as a PNG overlay instead of a CSS radial gradient.
  - Pre-render grain as a short looping video or a few PNG frames instead of CSS filters or canvas noise.
  - Pre-render maps (Mapbox is WebGL) as stills or clips before the montage.

---

## 4. Captions (`@remotion/captions`)

- **`Caption` type** (since 4.0.216) [verified, `captions/caption.mdx`]:
  - `text: string`, which is whitespace-sensitive: "include spaces in it, ideally before each word"; render the container with `white-space: pre`
  - `startMs: number`
  - `endMs: number`
  - `timestampMs: number | null`
  - `confidence: number | null`
  - optional `pageBreakAfter?: boolean` (4.0.517, needs upgrade)

  https://www.remotion.dev/docs/captions/caption
- **`createTikTokStyleCaptions({captions, combineTokensWithinMilliseconds})`** (since 4.0.216, works at 4.0.451) [sourced]:
  - It returns `{pages}`. Each page has `text`, `startMs`, `durationMs` (4.0.261), and `tokens[]` of `{text, fromMs, toMs}` for word-by-word highlighting.
  - `breakOnSilenceAfterMilliseconds` needs 4.0.514 (needs upgrade).
  - https://www.remotion.dev/docs/captions/create-tiktok-style-captions
- **Producers of `Caption[]`** [sourced]:
  - `@remotion/whisper-webgpu` `toCaptions()`, the recommended option
  - `@remotion/install-whisper-cpp` `toCaptions()`, which requires `transcribe({tokenLevelTimestamps: true})`
  - `@remotion/openai-whisper` `openAiWhisperApiToCaptions()`
  - `@remotion/elevenlabs` `elevenLabsTranscriptToCaptions()`, which is for ElevenLabs **speech-to-text**, not TTS

  https://www.remotion.dev/docs/captions/transcribing , https://www.remotion.dev/docs/install-whisper-cpp/to-captions
- **From the template's `palavras.json`** (`{w, s, e}` in seconds) [derived]:
  ```ts
  const captions = words.map((x, i) => ({text: (i === 0 ? '' : ' ') + x.w, startMs: Math.round(x.s * 1000), endMs: Math.round(x.e * 1000), timestampMs: null, confidence: null}));
  ```
- **From TTS:** ElevenLabs "with timestamps" returns **character-level** alignment (`characters`, `character_start_times_seconds`, `character_end_times_seconds`), not word-level [sourced]. https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps
  - Group the characters into words at spaces: word start = first character's start, word end = last character's end [derived].
  - Offset each paragraph's times by that paragraph's start in the concatenated narration.
  - Alternative: run whisper on the final narration WAV. That costs a transcription, but it times against the actual mixed narration.

---

## 5. Licence

**What the sources say** [verified, grepped from `LICENSE.md` and the terms source `packages/docs/docs/terms.mdx`]:

- **Free License, per `LICENSE.md`:** "an individual", "a for-profit organization with up to 3 employees", "a non-profit or not-for-profit organization", or someone "evaluating whether Remotion is a good fit, and are not yet using it in a commercial way".
  https://github.com/remotion-dev/remotion/blob/main/LICENSE.md
- **Free License, per the Terms:** "an individual using the Remotion Software for personal or commercial use", or "an organization or team of individuals with up to 3 people". "A Company License is required when the combined total headcount of all involved parties … is 4 or more."
  https://www.remotion.dev/docs/terms
- **Company License pricing** [sourced, https://www.remotion.dev/docs/license/pricing]:
  - Creators: "$25 per month per seat".
  - Automators: "$0.01 per render", minimum $100 per month.
  - Enterprise: from $500 per month.
- **Seats and agentic tools.** The Terms say a Seat covers a person who makes media "by using agentic coding tools such as Claude Code … Agentic coding tools do not require a Seat, only the people using them." [verified]
- **Disallowed use:** "copy or modify Remotion code for the purpose of selling, renting, licensing, relicensing, or sublicensing your own derivate of Remotion" [verified, `LICENSE.md`].
- **End-user code access:** "If an end-user is granted direct access to a Remotion codebase and is able to view or modify it, … the end-user must hold their own license for that use, independently of any license held by the service or platform provider" [verified, terms].
- **Download functionality and attribution:** "Any party that provides functionality allowing end-users to download a Remotion project or code based on the Remotion Software must ensure that the exported code clearly indicates it is built with Remotion and includes a link to the Remotion licensing page" (https://www.remotion.dev/docs/license/pricing) [verified, terms].

**Interpretation for the plugin** [derived; not legal advice]:

- The plugin ships template code that depends on Remotion from npm. It does not copy Remotion's own code (`plugin/estudio/THIRD_PARTY.md` section 2 says Remotion is not bundled).
- Each person who installs the plugin and renders with it is their own Remotion User:
  - free as an individual or a company of 3 people or fewer
  - otherwise a Seat holder
- That is consistent with the plugin's current licence note.

**Finding:** the attribution clause asks for an explicit "built with Remotion" statement plus a link to `https://www.remotion.dev/docs/license/pricing`.

- `plugin/estudio/skills/estudio/references/remotion-manual.md` §9 links to `remotion.dev/license` instead.
- `plugin/estudio/template/package.json` says nothing about Remotion.
- Fix: one line in the template (README or `package.json` description) stating "Built with Remotion — licensing: https://www.remotion.dev/docs/license/pricing" would meet that clause's wording.
- Whether a plugin counts as "download functionality" is interpretation.

---

## 6. Lambda / cloud rendering (optional fallback only)

- **Published costs.** The table below is Lambda computation only. Bandwidth, storage and CloudWatch cost extra. Setup: 2048 MB RAM, 10240 MB disk, `us-east-1`, Remotion 4.0.381 [verified, `lambda/cost-example.mdx`]. https://www.remotion.dev/docs/lambda/cost-example

  | Example | Warm | Cold |
  |---|---|---|
  | Hello World | $0.001 | $0.001 |
  | 1-minute video | $0.017 | $0.021 |
  | 10-minute remote HD video embedded in the composition | $0.103 (56.09 s) | $0.108 (60.98 s) |
  | 10-second remote 4K video | $0.013 | $0.014 |

- **Order of magnitude:** about $0.01 per output minute of Lambda compute, so roughly $0.25-$0.50 for 25 minutes. This is **[derived]** from the 10-minute example. The workload is unlike stills with Ken Burns motion, so it is not a quote.
- **Constraints:**
  - Hardware acceleration is not available on Lambda [sourced].
  - The Lambda FAQ says the function timeout is not a practical length limit because Remotion splits the render, but disk limits apply [sourced]. https://www.remotion.dev/docs/lambda/faq
  - The licence is unchanged: a Free-licence individual still renders free, and AWS bills separately.
- **Fit for the Criadora:** she would need an AWS account. Her cloud network is an account allowlist (ADR 0006 context). This is a maintainer-side fallback, not a Criadora feature [derived].

---

## 7. Recommended render recipes (25 min, 1080p30, 45,000 frames)

**Assumptions** (all [unverified] unless noted):

- The template is upgraded to **≥ 4.0.540**, which brings shared-memory capture (4.0.534), the decoder-thread cap (4.0.535) and the long-`OffthreadVideo` fix (4.0.540). On 4.0.451 the same commands work without those improvements, except the NVENC line.
- `@remotion/renderer` is pinned to the same version if `combineChunks` is used.
- Stock clips use `<Video>` from `@remotion/media`.
- Maps, vignette and grain are pre-rendered assets.
- Audio is pre-mixed to one `mix.wav` (§2.4), and the picture renders `--muted`.
- Chunks are 9,000 frames (5 minutes), giving 5 chunks. The size is a resilience choice, not documented.
- Composition id: `LongForm`.

### Step 0: measure first (both machines)

```bash
npx remotion benchmark src/index.ts LongForm --concurrencies=2,4,6,8 --runs=1 --frames=0-1799
```

- The `benchmark` command and its flags are [sourced]. Whether `benchmark` accepts `--frames` is [unverified]. If it does not, benchmark a dedicated 60-second test composition.
- Then render one 60-second slice with the chosen concurrency and multiply its time by 25 for the full-length estimate [derived].

### Apple Silicon laptop (macOS 15+ for shared-memory capture)

```bash
# picture only, chunk k = 0..4: frames 9000k to 9000k+8999 (last: 36000-44999)
npx remotion render src/index.ts LongForm out/chunk-0.mp4 \
  --muted --frames=0-8999 --codec=h264 --concurrency=<from benchmark> \
  --hardware-acceleration=if-possible --video-bitrate=12M
```

- `--hardware-acceleration` uses VideoToolbox and works at 4.0.451 [verified]. **Do not pass `--crf` with it**: with `if-possible`, `--crf` silently falls back to software encoding [verified].
- 8M is the docs' "similar file size" figure for Full HD [verified], and YouTube recommends 8 Mbps for 1080p SDR [sourced]. 12M is headroom against the re-encode YouTube applies [unverified choice].
- If the laptop has 8 GB RAM, cap the cache with `--media-cache-size-in-bytes=2000000000` and lower the concurrency [derived from §1.3].
- Pure-software alternative: drop `--hardware-acceleration` and `--video-bitrate`, and keep `--crf=18 --x264-preset=medium`. Which is faster on a given Mac is [unverified]; encoding may not be the bottleneck next to frame capture.

### WSL2 (Ubuntu 22.04+ for shared-memory capture; glibc 2.35+ verified as the requirement)

```bash
npx remotion render src/index.ts LongForm out/chunk-0.mp4 \
  --muted --frames=0-8999 --codec=h264 --crf=18 --x264-preset=medium \
  --concurrency=<from benchmark>
```

- Software x264. NVENC in WSL2 is **[unverified]**: it needs an NVIDIA GPU with drivers 525+ and Remotion ≥ 4.0.484 [sourced], and GPU passthrough to WSL2 was not checked. Do not default to it.
- Keep the project inside the WSL filesystem (`~/…`), not `/mnt/c` [unverified, general WSL I/O advice, not from Remotion docs].
- Chrome mode: keep the default `headless-shell` (CPU-bound) [sourced].

### Join and mux (both machines)

```bash
printf "file 'chunk-%d.mp4'\n" 0 1 2 3 4 > out/list.txt
ffmpeg -f concat -safe 0 -i out/list.txt -c copy out/picture.mp4
ffmpeg -i out/picture.mp4 -i out/mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 384k -ar 48000 -shortest -movflags +faststart out/final.mp4
```

- The 384k and 48 kHz audio and the Fast Start flag follow YouTube's recommendations [sourced].
- Stream-copy concatenation of Remotion `h264` chunks is **[unverified, untested]**. If the joins glitch, render the chunks as `--codec=h264-ts` (the format the distributed-rendering guide uses), concat those, then remux to MP4.
- Verify on every render:
  1. `ffprobe` duration equals 45,000 / 30 = 1500.0 s
  2. no frozen or duplicated frames at 300 s, 600 s, 900 s and 1200 s
  3. `ffmpeg -i out/final.mp4 -af ebur128 -f null -` shows the intended integrated loudness

### Draft or review renders

Add `--scale=0.5`, and optionally `--x264-preset=veryfast` [sourced flags].

---

## 8. Open questions (unverified, to test before building the mode)

1. Real wall-clock time for 45,000 frames of this beat mix on an M-series MacBook Air and on the WSL2 box (§7 step 0).
2. Studio responsiveness with about 300 `<Sequence>`s and about 300 large `<Img>`s in one composition; and whether to split the timeline into acts (one composition per act), rendering each act separately.
3. Clean stream-copy joins of `h264` chunks (§7).
4. Whether the plugin-installed ffmpeg includes `loudnorm`, `sidechaincompress` and `ebur128` on the Criadora's Mac and on Windows.
5. Peak memory per tab with 2560 × 1440 stills, to pick a safe default `--concurrency` for an 8 GB Mac.
6. Upgrade cost from 4.0.451 to ≥ 4.0.540 for the existing 9:16 template: re-run the template tests, the guard and the stills.
