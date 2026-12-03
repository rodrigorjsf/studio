---
title: Research — Concat as a delivery tool
type: source
updated: 2026-12-02
sources: [../../raw/research/concat/report.md]
---

# Research — Concat as a delivery tool

Primary-source read of [Concat](https://github.com/jub0t/Concat) on 2026-12-02, at commit `9316f6aa` (release `v0.2.13`), from a clone and `gh api` ([report](../../raw/research/concat/report.md)). Concat is a Rust desktop video editor, beta and three months old, released under AGPL-3.0-or-later with a commercial licence from its single copyright holder. The question was whether the plugin could use it for the final video and for pt-BR narration. Nothing in the report was built or run.

## Key claims

- **Scriptable surface** [verified]:
  - `concat --mcp headless`, a stdio MCP server, ships in every release binary.
  - Its tools cover projects, clips, titles, captions, keyframes, effects and export, but not speech.
  - `concat-cli` exists only when built from source.
  - The project format is an undocumented JSON file.
- **Rendering** [verified]:
  - wgpu compositor, with a software fallback.
  - H.264 export uses NVENC, QSV or AMF on Linux, otherwise `libopenh264`, because its LGPL FFmpeg ships without x264.
  - Linux has no hardware decode by default and no NVDEC (issue #787).
- **Text-to-speech** [verified]:
  - v0.2.13 has only Chatterbox Turbo, which is English-only.
  - Kokoro-82M, with three pt-BR voices, came back on `main` on 2026-11-30, after the last release.
  - Concat feeds it a hand-written pt-BR phonemizer, not espeak-ng, and that phonemizer's own header lists its weak spots.
- **Licence** [verified]: a plugin may call Concat as a separate, user-installed program. Linking its crates or copying its code would make the plugin AGPL.

## What it settled

- **Speech:** Concat adds nothing beyond Kokoro itself. The [TTS bake-off](tts-local-pt-br-bakeoff.md) runs Kokoro directly, and its `pm_alex` voice became the free-voice candidate ([narration TTS](../concepts/narration-tts.md)).
- **Decided 2026-12-02: not adopted now.** The maintainer chose to keep Remotion as the only montage engine (ADR 0002) and not to build an editable Concat copy of the Entrega, and to watch Concat until it leaves beta and publishes a project schema. The planned bench was cancelled. The reasons: three months old, weekly releases, an undocumented project format, open MCP bugs (#891, #781), CPU-only decode on Linux, and overlays that would reach Concat pre-rendered, without editable text.
- **Measured in the session (no raw note):** `concat --mcp headless` from the v0.2.13 AppImage started on WSL2 and listed 50 tools. Nothing was rendered.
