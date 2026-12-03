---
name: blind-listening-test
description: "Blind test, bake-off, teste cego: run a blind listening or viewing test whose verdict decides what ships (TTS voices, music beds, caption styles, thumbnails, render settings judged by ear or eye). Use whenever the maintainer asks for a blind test, bake-off, teste cego, teste às cegas or A/B by ear, or wants to choose a voice, TTS engine, music, font or visual look for the estudio plugin by listening or watching, including re-listen rounds after a fix and the round that decides adoption. Covers the rater packet, the sealed key, metrics as a second instrument, and storing the samples."
---

# Blind listening (or viewing) test

A blind test exists to get one honest verdict from the maintainer before something ships. Everything here protects that verdict from two failure modes seen in the 2026-12-02 TTS bake-off (`raw/research/tts-local-pt-br/bakeoff/README.md`, `onnx.md`, `wiki/sources/tts-local-pt-br-bakeoff.md`):

- **The key leaked.** The README the rater opened to find the samples also held per-sample WER, RTF, VRAM and install size, the engine list and the cloning reference clip. Any one of those lets a careful reader deduce letters; a "Listen first" warning above them is not a seal.
- **Numbers overruled ears.** Desk research put Qwen3-TTS on top by vendor-reported WER; by ear it rated 1/5. Piper shipped as the offline voice because it was "intelligible" by WER; by ear it rated 1/5. Kokoro `pm_alex` was the only voice rated usable.

The listener's verdict decides. Metrics catch regressions. Desk numbers only build the shortlist.

## 1. Frame the round

Write down, before generating anything:

- **The question**, one sentence: "which local voice replaces Piper as the free narration voice".
- **What ships.** The exact pipeline the plugin will run: runtime (ONNX vs PyTorch), model file, chunking, pauses between chunks, text preprocessing (the plugin's own number-to-words step, not a hand-spelled copy), sample rate. The round that decides adoption must include *that* artifact, produced by that pipeline, not a sibling's take. In the bake-off, the 4/5 verdict was for Kokoro on PyTorch reading a hand-spelled script; the shipping ONNX take was "frame for frame" equal by measurement but nobody had heard it, so adoption still needed a round with the ONNX take. If the shipping pipeline cannot be located or built yet, say so: the round can still rank candidates, but it cannot decide adoption.
- **The shortlist**, and why: desk metrics (vendor WER/MOS, licence, size, speed) decide who gets in, never who wins. Pick which voices or presets represent a multi-voice engine by a rule written now, before any audio exists.
- **The decision rule**, written before anyone listens: which rating ships (the bake-off's bar was 4, "publicável"), what happens on a tie, and what happens if nobody reaches the bar (the current choice stays).
- **Anchors.** A named reference the rater hears first (e.g. the paid Gemini voice the plugin uses today) is fine and useful: it is open by design and tells nothing about the letters.
- **What the rater already knows.** If he has heard some candidates before, or named the variants himself (a caption style he can see, a font he picked), the test is only partly blind. Say so, and recover what you can: decoys that break the one-to-one match between letters and options, a fresh text excerpt, a second rater who does not know the options, a "reconheci?" column on the sheet.

## 2. Brief the generation run

The generation is usually a long background job (installs, model downloads, GPU runs). Before dispatching it:

- **Preflight every input file the brief reuses.** Run `ls -l` (and `sha256sum` when the brief pins a hash) on each exact path named in the brief: the script text, the reference clip, the voice file, the normaliser. Not the folder: a folder listing hides a missing or renamed file, and the run discovers it an hour in. Audio of an earlier round usually lives on a GitHub release, not in `raw/`; a path the maintainer remembers may not exist in the checkout. While at it, drop inputs with no role (a cloning clip when no candidate clones).
- Every sample gets the identical treatment so that format leaks nothing:
  - every candidate reads the same text, and that text is the output of the preprocessing that ships (section 1): if the plugin spells numbers out before synthesis, every candidate gets the plugin's spelled-out output, so the wording identifies no sample; an engine that cannot read it gets an exception recorded in the sealed file, not the packet;
  - same container, sample rate, channels and bit depth; leading silence trimmed to the same length (trailing silence: see the next point); loudness matched (the bake-off used -16 LUFS integrated, peaks at -1 dBFS);
  - no metadata tags, identical file times, neutral names (`amostra-A.wav` … `amostra-H.wav`);
  - length and byte size identify nothing: when an earlier round published durations (the bake-off README did), or two takes differ only by a known duration (a pause fix), pad every sample with trailing silence to one common length (otherwise trim trailing silence to the same short tail);
  - pin each reused input by sha256, not by file name: a local file and a published one can share a name and differ in content;
  - letters drawn at random (Python `secrets`) **after** the last sample exists, so adding a late candidate cannot land on a predictable letter.
- For a viewing test the same idea holds: same resolution, frame rate, codec, bitrate, duration and crop; strip metadata; neutral names; nothing burned in that names the variant.

## 3. Two artifacts: the rater packet and the sealed file

**Rater packet** (the only thing the rater opens before the verdict):

- the blinded samples and the named anchors;
- `folha-de-avaliacao.md`, in pt-BR (template below);
- nothing else. No README with results, no engine list, no reference or cloning clips (they reveal which samples are clones), no logs, no per-sample figures, no file sizes that differ by engine.

**Sealed file** (`chave-e-metricas.md` or `key.json` + a metrics table), kept outside the packet and outside anything the rater is pointed to (the session scratchpad, not `raw/`, not a PR description, not chat): letter → candidate, per-sample metrics, engine versions, caveats that name an engine. It is released only after the verdicts are written down. The committed research README is written after the verdict, so it can then hold everything.

The generation agent's own final message is relayed into the chat the rater reads, so the brief forbids it from naming any letter-to-candidate pairing or per-sample figure there; it reports only that the packet is ready and where the sealed file is.

Rating sheet template (pt-BR; the skill body stays English, the maintainer reads pt-BR):

```markdown
# Folha de avaliação — <pergunta em uma frase>

Ouça primeiro as referências (<nome da referência>), depois as amostras na ordem que quiser.
Não abra nenhum outro arquivo antes de entregar as notas.

Escala:
1 — não serve
2 — fraco; só com muita correção
3 — serve, com ressalvas
4 — publicável
5 — ótimo; no nível da referência

| Amostra | Nota (1–5) | Observação |
|---|---|---|
| A | | |
| B | | |
```

## 4. Collect the verdict, then unseal

- The maintainer often answers in one terse line ("A1, B1, E3 falha nos números, …"). Map each entry to its letter, and if the count differs from the number of samples, read the mapping back and confirm before recording anything: one missing entry shifts every later letter.
- Record the ratings and notes verbatim, with the date and the order heard. Only then open the sealed file, join key and metrics to the verdict, and write the results up.

## 5. Follow-up rounds stay blind

A re-listen after a fix (numbers spelled out, a pause changed, a new runtime) is still a judgment, and a rater who knows "this is the fixed one" hears the fix. Mix the fixed take with the previous take and at least one decoy (another candidate, or the same take with a known flaw) under **new** letters, drawn again; seal the key as in step 3. The bake-off's post-verdict takes were heard openly; treat such ratings as provisional.

## 6. Metrics are a second instrument

Run automatic measures (WER through faster-whisper with the plugin's own `transcrever.py` settings, RTF, peak RAM/VRAM, install size) on the exact files the rater hears, and use them to:

- catch regressions: an engine silently dropping digits (Magpie skipped every number), a take that got worse after a fix, a runtime port that diverged;
- check a high figure by ear before believing it: Whisper invents tails, and number formatting alone costs about 0.03 WER. Differences below about 0.04 are noise.

Never accept a candidate on metrics, and never let a good WER outvote a low rating. When a metric and the ear disagree, the ear decides and the disagreement is a finding worth recording.

## 7. Store the evidence

- Samples and anchors go off git: upload them to a GitHub release of this repo and list each file with its sha256 in the research README under `raw/research/<topic>/`, byte-identical to what the rater heard. Follow `.claude/rules/raw-sources.md` (raw is immutable; a correction is a new file; ingest the new raw file into the wiki with the `llm-wiki` skill in the same task).
- The key (`after-verdict/key.json`) and the metrics are committed only after the verdict, beside the verdict table.
- The README states the order heard, the anchors, the scale, the verdict, and what was *not* heard (e.g. "the ONNX take: nobody has listened to it yet"), so nobody later mistakes a measured equivalence for an ear verdict.
