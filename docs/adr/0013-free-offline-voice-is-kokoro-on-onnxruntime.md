# The free offline voice is Kokoro `pm_alex` on onnxruntime, with numbers spelled out for it alone

The free rung of the Escada de custo was Piper with the voice `pt_BR-cadu-medium`: no key, no internet after one download. It shipped because it was intelligible by word error rate, and nobody had listened to it against the alternatives. In a blind listening test on 2026-12-02, with the paid Gemini voices `Kore` and `Charon` heard first as the reference ("great"), the maintainer rated eight local pt-BR voices on one documentary script. Piper scored 1 of 5, and so did Qwen3-TTS, Chatterbox, Magpie and Kokoro `pf_dora`. Only Kokoro-82M `pm_alex` was usable: 3 of 5, marked down only because it misreads numbers. Read with the numbers spelled out, it rose to **4 of 5, publishable**, with a word error rate of 0.050 against 0.057 for both Gemini voices. A Criadora who will not pay for a voice key was getting the one narration she should not publish.

We decided:

- **The free voice is Kokoro-82M `pm_alex`**, chosen by blind listening, not by metrics. In the Kit and in the `narrate` tool it is provider `kokoro`, keyless and priced at zero, with one voice. Piper is retired: its install, its mirror script, its entries in the vendor list and the host list, its third-party notice and its synthesis code are gone, and the Preparação's `voz` step removes an existing Piper install from the plugin data folder once the Kokoro voice is whole. A Kit that still names `piper` stays valid, is flagged by `estado` as `vozAposentada`, and goes through the voice step of the Grilling again before its next Narração; a locked Narração made with Piper is left as it is.
- **It runs on onnxruntime, in a script of the plugin's own that imports only numpy and onnxruntime.** The runtime is about 152 MiB plus a 325 MB model and a 0.5 MB vector, on every computer, without admin rights ([ADR 0004](0004-installer-without-admin-rights.md)). The model and the vector are mirrored on this repository's GitHub Release and pinned by sha256, as the speech model is ([ADR 0006](0006-speech-model-mirrored-and-fetched-in-preparacao.md)). The ONNX model gives the same frames as PyTorch on the bake-off script (55.98 s from the same chunks), at half the memory and the same speed on the processor.
- **The phonemes come from espeak-ng run as a separate process**: phonemizer's own `phonemize` command, never imported, with the Estúdio's environment minus the keys and, on Windows, UTF-8 mode on. The plugin's own code therefore never loads GPL code in its process, as with Piper, and `THIRD_PARTY.md` carries the GPL text because the `espeakng-loader` wheel ships no licence file.
- **Numbers are written out in pt-BR words before Kokoro reads a text, and only for Kokoro.** The voice misreads digits; the paid voices read them well, so their text reaches them unchanged. The step lives in one module with a table of cases, reads years, thousands, decimals, money, percentages, dates, times, ordinals and Roman numerals after "século", and leaves anything it cannot read with confidence as digits and lists it in the `narrate` answer. The Narração is still matched to the script as written, and the check accepts the spoken forms.

Considered and rejected:

- **Kokoro on PyTorch.** About 7 GB per install, twice the memory (1,848 MiB against 900 MiB) and no faster on the processor (real-time factor 0.28 against 0.26). GPU acceleration was out of scope: ONNX on the graphics card measured no faster than the processor either.
- **The `kokoro-onnx` package.** Its pt-BR path has two defects: it does not tie the affricate and diphthong pairs, so the model receives 1,186 symbols it was not trained on instead of 1,140, and it adds silence after punctuation, which stretches the take by 0.71 s. It also loads the espeak-ng library inside the Python process that imports it, so any plugin script using it would run GPL code in its own process.
- **The int8 model.** Twice as slow on the processor (real-time factor 0.58) and three more misheard words.
- **Keeping Piper beside it.** 1 of 5 by ear, about 115 MB and a second GPL engine to carry, for a voice nobody should pick.
- **The other voices of the test**, all rated 1 of 5.

Costs:

- The `voz` step downloads about 390 MB where Piper's took about 115 MB, and a 25-minute Narração takes about 6.5 minutes on 12 threads.
- The studio owns a pt-BR number-to-words module: a misread number is one edit and one test row, and gender agreement is limited to the plural nouns the module recognises.
- The output is not bit-deterministic between runs, so the real-voice test keeps a word error rate limit (0.07) with a thin margin (0.057 to 0.064 measured).
- The maintainer refreshes the mirror with `scripts/espelhar-kokoro.sh`. The Release that mirrored the Piper voice stays on GitHub for plugin versions that still download from it; deleting it is the maintainer's to do.
- A Criadora with a flagged Kit has one more conversation, to hear `pm_alex` and approve it before her next Narração.

Open when this was written, recorded in the pull request that removed Piper: the Kokoro voice was run for real on Linux (onnxruntime 1.32.0 and 1.23.2) and on native Windows without admin rights, with word error rates of 0.057 to 0.064 on the bake-off script, but not on a Mac, and the shipped ONNX take had not yet been rated blind against the approved PyTorch take. Those two checks gate the merge. The spec let the Mac keep Piper if its run failed, but `narrate` stopped synthesising with Piper on every platform when the Grilling retired it, so a kept install could not speak: the `voz` step removes Piper on all three platforms, and a Mac that fails its check has no free voice until it is fixed.

Builds on [0004](0004-installer-without-admin-rights.md) and [0006](0006-speech-model-mirrored-and-fetched-in-preparacao.md); the Narração's word timings still come from the speech model ([0012](0012-every-render-is-watched-and-heard-before-ready.md)).
