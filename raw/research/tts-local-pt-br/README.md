# Research: local, free pt-BR text-to-speech engines

Collected 2026-12-02. Question: which open-source engines narrate Brazilian Portuguese locally and for free, under a licence that allows a monetized YouTube channel and installation by a third-party MIT plugin as a separate process. Immutable raw sources; nothing was installed or listened to.

| File | What it covers |
|---|---|
| [report.md](report.md) | Per-engine sheets (pt-BR support, code and weights licences, runtime, size, speed, evidence), ruled-out list with reasons, fit on the WSL2 target machine, ranked summary |
| [bakeoff/README.md](bakeoff/README.md) | Measured bake-off (2026-12-02) of Qwen3-TTS, Chatterbox pt-BR, Magpie, Kokoro and Piper on spike #58's script: blinded, loudness-matched samples (`amostra-A.wav` …, audio on the GitHub release the README lists with sha256), word error rate per letter (faster-whisper `small` and `large-v3-turbo`), speed, memory, install size, the public-domain cloning clip, and the listening verdict |
| [bakeoff/after-verdict/key.json](bakeoff/after-verdict/key.json) | The letter key, revealed after the maintainer's ratings; the post-verdict Kokoro takes are on the release listed in `bakeoff/README.md` |
| [bakeoff/onnx.md](bakeoff/onnx.md) | Kokoro `pm_alex` through `kokoro-onnx`/onnxruntime with no PyTorch (2026-12-02): footprint, sha256-pinned model files, WER and speed against the PyTorch take, Windows native run, licences and a GPL-boundary-keeping recipe |
