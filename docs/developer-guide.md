# Developer guide

For the maintainer of the `estudio` plugin. The Criadora-facing overview and install guide is the
[README](../README.md); the vocabulary is [CONTEXT.md](../CONTEXT.md); the decisions are the ADRs in
[docs/adr/](adr/).

## What this repo is

The repo root is a Claude plugin **marketplace** (`.claude-plugin/marketplace.json`, name `studio`)
that publishes one plugin, `estudio`, from `plugin/estudio/` (ADR 0005). Publishing a new version is
a push: bump `version` in `plugin/estudio/.claude-plugin/plugin.json` and push to `main`; installed
copies update themselves.

```mermaid
flowchart TB
  subgraph repo["repo root (marketplace, development only)"]
    M[".claude-plugin/marketplace.json"]
    T["tests/ + scripts/check-plugin.mjs"]
    W["wiki/, raw/, estado/, docs/"]
    subgraph pkg["plugin/estudio/ (what ships)"]
      S["skills/ — Diretor and Entrevistador, main thread"]
      A["agents/ — personas and Críticos"]
      C["scripts/estudio.mjs — deterministic CLI"]
      R["template/ — Remotion template"]
      H["hooks/ — session-start computer check, and the guard that she is told of an archive search while it runs"]
      V["mcp/ — local services server, the only holder of service keys"]
    end
  end
  M --> pkg
  T -. checks .-> pkg
  R -- "scaffolded on first run" --> E["her Estúdio folder"]
  C -- "reads and writes" --> E

  classDef ship fill:#DCEBFF,stroke:#2A6FDB,color:#111
  classDef dev fill:#F2F2F2,stroke:#888,color:#111
  class S,A,C,R,H,V ship
  class M,T,W dev
```

- **Only `plugin/estudio/` ships.** `wiki/`, `raw/`, `estado/`, `PROJETO.md`, `GLOSSARIO.md`,
  `ROADMAP.md`, `tests/` and `docs/` stay out of the package (`scripts/check-plugin.mjs` rejects
  them inside it).
- **The Criadora's data never lives in the plugin** (its root is replaced on every update). It lives
  in her Estúdio folder, marked by `estudio.json`; the layout is documented at the top of
  `plugin/estudio/scripts/lib/layout.mjs`.
- `docs/archive/hf_api.py` is the upstream Higgsfield Cloud API-key script, kept for reference only.
  ADR 0002 dropped that path; nothing runs it and the package may not name it.

## Commands

Each `npm` script body also runs directly with `node`, for machines where `npm` itself fails.

| What | Command |
|---|---|
| **Done-gate** (everything below that CI runs on every PR) | `node scripts/check.mjs` (`npm run check`): tests, typecheck, split layouts, plugin structure, test classes, wiki and raw integrity. Its tests run through the [test environment](#test-environment): with `scripts/test-each.mjs` when it is prepared (the real-tool tests run, each file in one process of its own, scheduled in parallel as described in [The scheduler of test-each](#the-scheduler-of-test-each), and the gate shows each file's line as that file finishes), in one parallel `node --test` run when it is not (they skip, and the gate says so); `--print-steps` shows the plan. Run one after the other with a prepared test environment, the tests took about 31 minutes on the maintainer's machine (2026-12-04) and 51 minutes in his WSL slice (the [baseline](#baselines)), nearly all of the gate; the scheduler's goal is under 12 minutes on the target profile, and `node scripts/bench.mjs gate` records a run to prove it. Give the gate a time limit of an hour or run it in the background. A change confined to `raw/` and `wiki/` needs only `node scripts/check-wiki.mjs .` locally |
| Full test suite | `node scripts/test-each.mjs`: each `tests/**/*.test.mjs` file in one Node process of its own, through the [test environment](#test-environment) resolved once for the run, scheduled as described in [The scheduler of test-each](#the-scheduler-of-test-each), with a line per file printed when that file finishes, one `skipped <n>: <reason>` line under it for each reason its tests skipped, and a total of tests, pass, fail and skipped; it exits non-zero when any file fails or its process dies before reporting. `node scripts/test-each.mjs tests/a.test.mjs tests/b.test.mjs` runs only those files, and `--serial` runs one file at a time, with the same verdict (use it to time a file without the others competing, or to repeat a failure that showed only in a parallel run). One process for the whole suite (`node scripts/test-env.mjs run -- node --test --test-concurrency=1 "tests/**/*.test.mjs"`) holds every file's memory until the end and can be killed by a low-memory reaper; `npm test` runs it in parallel, where the render tests can time out on a small machine |
| Typecheck (TypeScript + split-layout guard) | `tsc --noEmit -p tsconfig.json && node scripts/check-split-layouts.mjs` (`npm run typecheck`), on [TypeScript 7](#typescript-7); the split rule lives in the template's own guard, `plugin/estudio/template/scripts/guard.mjs`, which every Estúdio's `npm run typecheck` also runs (plus the brand-value check on `src/videos/`) |
| Plugin structure check | `node scripts/check-plugin.mjs .` |
| Resource classes of the test files (see [Resource classes](#resource-classes-of-the-test-files)) | `node scripts/check-test-classes.mjs` |
| macOS job (maintainer; on demand, and every Monday by itself) | `gh workflow run macos.yml --repo rodrigorjsf/studio`: see [macOS job](#macos-job) |
| Benchmark of the heavy Esteira steps (not part of the done-gate) | `node scripts/test-env.mjs run -- node scripts/bench.mjs run --out <file>`: see [Benchmark](#benchmark) |
| Timing of a `verify-estudio` journey, model and conversation against commands (not part of the done-gate) | `node scripts/journey-timing.mjs .git/verify-estudio/runs/<run> --kind gravado\|narrado --markdown`: see [Reference journey](#reference-journey) |
| Images read and calls made by the Assistente de edição for the face step of a journey (not part of the done-gate) | `node scripts/journey-face-step.mjs .git/verify-estudio/runs/<run>`: see [The face detector](#the-face-detector) |
| Agreement of the face detector's `medicoes.json` with another set of boxes, such as an earlier journey's (not part of the done-gate) | `node scripts/concordancia-rosto.mjs <manual medicoes.json> <detector medicoes.json>`: see [The face detector](#the-face-detector) |
| Local services server tests (seam 4) | `node --test tests/mcp-server.test.mjs tests/mcp-narrate.test.mjs tests/mcp-narrate-retired.test.mjs tests/mcp-narrate-kokoro.test.mjs tests/mcp-narrate-kokoro-numbers.test.mjs tests/mcp-narrate-pendentes.test.mjs tests/mcp-generate-image.test.mjs tests/mcp-generate-thumbnails.test.mjs` |
| Validate with Claude Code | `claude plugin validate --strict --json .` and `… plugin/estudio` |
| Mirror the speech model on the GitHub Release (maintainer; publishing is outward, see the script header) | `sh scripts/espelhar-modelo.sh [--dry-run]` |
| Mirror the free offline voice (Kokoro `pm_alex`: model, vector and Apache-2.0 licence) on its GitHub Release (maintainer; publishing is outward, so `--dry-run` first; it refuses an upstream file whose sha256 is not the pinned one and a licence text that no longer reads Apache-2.0) | `sh scripts/espelhar-kokoro.sh [--dry-run] [--force]` |
| Mirror the second listener's model (Vosk) on its GitHub Release (maintainer, once before the first release that ships the `vosk` step; publishing is outward, so `--dry-run` first) | `sh scripts/espelhar-vosk.sh [--dry-run] [--force]` |
| Mirror the face detector's model (YuNet: the ONNX model and its MIT licence) on its GitHub Release (maintainer, once before the first release that ships the `rosto` step; publishing is outward, so `--dry-run` first; it refuses an upstream file whose sha256 is not the pinned one and a licence text that no longer reads MIT or is not the pinned text) | `sh scripts/espelhar-rosto.sh [--dry-run] [--force]` |
| Wiki and raw integrity | `node scripts/check-wiki.mjs .`: every `raw/research/<topic>/` file listed in its README, every wiki page in `wiki/index.md`, no broken relative link |
| Try the plugin as a user | see [Test as a user](#test-as-a-user) |

Tests that need ffmpeg, Python, `node_modules` or the `claude` CLI skip with the reason when those
are missing; the skip count is not a failure.

## Test environment

Tests that need ffmpeg, Python, the speech models, Vosk or the offline voice skip without a prepared
plugin data folder. `scripts/test-env.mjs` (plain `node`) gives every checkout one:

- `node scripts/test-env.mjs run -- <command>` runs the command. In a git worktree without
  `node_modules` it first links the main checkout's `node_modules` (and the template's, when the main
  checkout has it). When the shared folder is prepared it sets `ESTUDIO_DADOS` to it and
  `ESTUDIO_MODELOS` to its `modelos/`, and `ESTUDIO_VOSK_PYTHON` to its provisioned Python when it holds one (the real Vosk test needs it); otherwise it runs the command unchanged after one line saying the
  real-tool tests will skip and the command that prepares the folder.
- `node scripts/test-env.mjs prepare` runs the plugin's own `instalar.sh` into the shared folder, once
  per Preparação step (`node ffmpeg python ytdlp modelo vosk voz`), and marks it prepared only when every
  step succeeded. It downloads about 2 GB; run it once per machine.
- `node scripts/test-env.mjs folder` prints the shared folder and exits 0 only when it is prepared.

A test that reaches a live service on the network (the real downloads of the Preparação and the mirrors,
the real `agy`, the Edge voices that read the alignment spike's script) runs only with
`ESTUDIO_TESTE_REDE=1` and otherwise skips with that reason, so the declared suite gives the same
verdict offline, with a service slow or out of quota, and with `agy` signed in. The Edge voices read the
spike's script once: `tests/transcrever.test.mjs` keeps each take and its word boundaries in
`cache/spike-takes/<hash of the script and its generator>/` of the shared folder and hears the kept take
on every later run, so the voices Microsoft updates never change a verdict between runs; with no kept
take and no `ESTUDIO_TESTE_REDE=1` those tests skip and say so.

The shared folder is `$XDG_CACHE_HOME/estudio/test-dados` (default `~/.cache/estudio/test-dados`);
`ESTUDIO_TEST_DADOS` overrides it. `tests/test-env.test.mjs` covers the script with temporary repos and a
stand-in installer.

The Check commands of the `/run-spec` kit (`typecheck:`, `lint:`, `test:` and `max-parallel:`) are
declared in [docs/agents/run-spec.md](agents/run-spec.md); its `test:` command is `node scripts/test-each.mjs`.
One run of it already fills the computer's processors and a share of its memory, so `max-parallel:` stays 1: a second
ticket's run would size itself for the whole computer and compete with the first for it.

### Resource classes of the test files

A test file that reaches a real tool declares the resource it holds in a header line right after its imports, so the gate's scheduler can run files that need different resources side by side and keep the ones that need the same resource apart:

```js
export const resourceClasses = ['fala-gpu', 'fala-cpu'];
```

| Class | The file reaches | What marks it in the file |
|---|---|---|
| `render` | a real Remotion render: a still or a part drawn by the Remotion CLI | `needsRender` or `remotionCli` (`tests/support/tools.mjs`) |
| `fala-gpu` | the speech model on the graphics card | `process.env.ESTUDIO_MODELOS` |
| `fala-cpu` | the speech model on the processor, and Vosk | `process.env.ESTUDIO_MODELOS` or `process.env.ESTUDIO_VOSK_PYTHON` |
| `voz` | the free voice (Kokoro `pm_alex`) | `process.env.ESTUDIO_MODELOS` |

The list holds every class the file may hold, in any order: a test that has the speech model hear the free voice declares `voz` and both speech classes, because the model runs on the card when there is one and on the processor otherwise. A file that only uses ffmpeg, a Python that runs a stand-in of the speech model, or a stand-in of Remotion is light and declares nothing.

`node scripts/check-test-classes.mjs` (a step of the done-gate, covered by `tests/test-classes.test.mjs`) prints `{ok, errors}` and exits 1, naming each file that reaches a real tool without declaring a class that belongs to it, declares a class its tool does not use, or declares a name that is not in the table. It finds the tools by the markers of the table, read in code only: a gate named inside a quoted string or a comment does not count. A new gate for a real tool adds its marker to `REAL_TOOLS` in the script, and `declaredResourceClasses` in the same file is what the scheduler reads.

### The scheduler of test-each

`scripts/test-each.mjs` (the scheduling in `scripts/lib/test-schedule.mjs`, the kept times in `scripts/lib/test-timings.mjs`) resolves the test environment once, hands it to every file, and runs each file as one Node process of its own, a direct child of the runner (`node --test-reporter=tap <file>`: no `test-env` process and no `node --test` process in between). It sizes its budget from the computer when it starts, with the module that sizes the render ([ADR 0019](adr/0019-hardware-profiles-and-sizes-read-at-run-time.md)):

- **Light files**, the ones that declare no class, run in parallel: at most the physical cores minus one at a time, and at least one (half the logical processors when the physical cores cannot be read).
- **Heavy files** hold every class they declare for their whole run and take no light slot, so they run beside the light files. `fala-gpu`, `fala-cpu` and `voz` are one file at a time each; `render` is as many files as the smaller of the free RAM divided by 5,200 MB (a version render at four tabs, ADR 0019) and the physical cores divided by 4, never below one. A computer with 8 cores and 10.4 GB free or more renders two files at once; the floor profile and the 8 GB WSL slice render one.
- **Order** is longest first, from the seconds each passing file took the last time, kept in `tmp/test-each-timings.json` (gitignored; `ESTUDIO_TEST_TIMINGS` moves it). A file with no kept time starts first, since it may be the longest, and a file that failed keeps no time. The seconds of a parallel run include the wait for a busy processor: time a file with `--serial`.
- `ESTUDIO_PHYSICAL_CORES` and `ESTUDIO_FREE_RAM_MB` state the computer, as they do for the render's concurrency, and win over what is measured: `ESTUDIO_FREE_RAM_MB=0` gives one render file at a time on any computer.
- A line is printed when its file finishes, and `scripts/check.mjs` passes that output through while the tests run instead of keeping it until the step ends. Stopping the run (Ctrl-C, `SIGTERM`) stops the files still running.

The 5,200 MB of one render slot is the memory line of ADR 0019 for a version render at four tabs. The render files themselves, each run alone in the 7.9 GB WSL slice (three tabs; the peak is the sum of the resident sizes of the file's process tree sampled every 250 ms, an upper bound where processes share pages, measured 2026-12-15), peaked at:

| Render file | Peak of its process tree |
|---|---|
| `narrado-composicao` | 6,136 MB |
| `render-narrado` | 3,318 MB |
| `edicao` | 2,441 MB |
| `fotos-de-render` | 1,972 MB |
| `rspack` | 1,913 MB |
| `narrado-movimento` | 1,875 MB |

The largest, `narrado-composicao`, is above one slot; the two largest together, about 9.4 GB, stay below the 10.4 GB of the two slots, which the scheduler opens only when that much memory is free. These peaks come from one computer; a run on the target profile (four tabs) is the measurement that can say whether the line has to move, and whether the gate reaches its 12 minutes there (#206).

The limit on the render class is sized because the class is most of the gate: in the [baseline](#baselines) the render files add up to 1,234 s of its 3,073 s, so with one render at a time no schedule finishes before 20.5 minutes there. The scheduler run over the baseline's per-file seconds (a simulation that ignores the slowdown of files that share a computer, not a measurement) ends in 10.4 minutes with two renders at a time and 20.4 with one. `tests/test-each.test.mjs` covers the scheduler with stand-in test files (`tests/support/test-each-stand-in.mjs`): parallel light files, the limit of each class, the longest file first, the kept times, the same verdict as a serial run and one process per file.

## Benchmark

`scripts/bench.mjs` (plain `node`, code in `scripts/bench/`, outside the package) times the heavy deterministic steps of the Esteira on fixed fixtures and writes one JSON that two commits can be compared by. It is how every change of the performance programme (spec #120) proves it made a step faster, and its baselines are in [bench/](../bench/) (see [Baselines](#baselines)). It is not part of the done-gate: `tests/bench.test.mjs` checks the shape of its JSON, its measuring and its compare and gate commands, never a timing. It runs on Linux and macOS (inside WSL on Windows), because it reads the process table with `/proc` or `ps` and the CPU time with the shell's `times`.

Run it through the test environment, which prepares `ESTUDIO_DADOS`, the models and the linked `node_modules` (the Remotion steps skip without them):

```sh
node scripts/test-env.mjs run -- node scripts/bench.mjs run --repeat 3 --out bench-gpu.json
node scripts/test-env.mjs run -- node scripts/bench.mjs run --repeat 3 --cpu-only --out bench-cpu-only.json
```

Options: `--only <step,step>` runs some steps (the rest of what they need is built beforehand and not timed), `--repeat <n>` runs each step `n` times and keeps the median of every measure, the runs and the spread of the wall time, `--cpu-only` hides the graphics card from every step (`CUDA_VISIBLE_DEVICES=-1`) and measures no graphics memory, `--node <path>` runs the CLI steps with another Node, `--timeout-seconds <n>` (default 1800) stops a step, and the prepared work under it, that runs longer, with every process it started, and reports it `failed`, `--wait-quiet-seconds <n>` waits up to `n` seconds before each run for the computer to be at most 10% busy, and every measured step keeps `busyBefore`, the busiest the computer was (the larger of the share of its processors and of its card, when the run uses the card) just before any of its runs, `--speech tone` builds the fixtures from a tone instead of the free voice (the steps that need words are skipped), `--master-seconds` and `--narrado-seconds` resize the fixtures, `--keep` keeps the work folder. An unknown step is refused with the list of the known ones.

| Step | What it times |
|---|---|
| `cli-estado` | ten `estudio.mjs estado` calls on a new Estúdio (the CLI's start-up) |
| `verificacao-do-computador` | five `verificar.sh --json` calls (the session-start computer check) on a prepared Estúdio, starting from an empty cache: one full check, then four answered from the cache |
| `transcricao-placa`, `transcricao-processador` | `transcrever.py` on the Gravado Master, on the card and with the card hidden; the step fails when the speech model ran on the other device |
| `transcricao-placa-longa` | `transcrever.py` on the card on the length of an ingest: the Master's narration four times over, 224 s, where the batched speech model has several windows to decode at once (added by ticket #135, so the baselines of 2026-12-15 do not have it) |
| `quadros-da-versao` | the five stills `comandos-de-render` answers for a version of the Gravado Vídeo, run as the one command of the [render driver](#the-render-driver) (the baselines of 2026-12-15 below hold four stills run one after the other, the five commands the answer was before ticket #131) |
| `render-da-versao` | the full 1080 by 1920 render of that version, ending in `registrar-render`: one command of the [render driver](#the-render-driver) since ticket #132 (before it, one Remotion CLI process and then the CLI of `registrar-render`) |
| `entrega-gravado` | the Entrega of that Vídeo with a second Formato (16:9) and the transparent overlay: three renders, one command of the driver since ticket #132 (before it, three Remotion CLI processes); added by that ticket, so the baselines of 2026-12-15 do not have it |
| `mixar-audio` | `mixar-audio` on the Narrado Vídeo, from a cold start |
| `narrado-partes`, `narrado-juntar` | the render of the Narrado Vídeo's three parts, one command of the driver since ticket #132 (before it, one Remotion CLI process for each part), and `juntar-render` joining them |
| `qc-gravado`, `prova-gravado`, `qc-narrado`, `prova-narrado` | `qc` and `prova` on those two renders, each from an empty `medidas/` and `prova/`, so each pays its own decodes (a Narrado render's picture pass, since ticket #133, is one decode that also finds the cuts and the gray frames the sync check reads, so `qc-narrado` carries work that `prova` did before); since ticket #134 the checks of `prova` run beside each other under [the scheduler of the Prova](#the-scheduler-of-the-prova), so these two steps are no longer the sum of their processes; the Narrado `prova` also runs Vosk, the second listener |
| `narracao-voz-gratis` | the free voice (Kokoro `pm_alex`) narrating the 55 s script (three chunks) through the services server's `narrate`; the server receives `ESTUDIO_PHYSICAL_CORES` and `ESTUDIO_PROCESSADORES` from the benchmark's environment, so the step can run with the threads of another computer |
| `narracao-do-roteiro` | the whole Narração of the 55 s script as the Diretor runs it at the commit measured: `narracao` plans the stretches (two, at 700 characters), then the services server narrates them with the free voice, in one `narrate` call with `pendentes` when the server offers it and in one call for each stretch when it does not, so a run on the commit before ticket #138 and one after it differ in `detail.calls` (2 and 1) and in the model loads; added by that ticket |
| `preparacao-completa` | `instalar.sh tudo` on an empty plugin data folder and a new Estúdio, with every download real: Node, ffmpeg, the private Python with its packages and (with a card) the NVIDIA libraries, the speech model, the Vosk model, the face detector and Remotion, about 3 GB, run on a PATH of basic programs plus `curl`, `nvidia-smi` and what the unpacking needs, so a program of the computer's own never stands in for a download. Skipped unless `ESTUDIO_TESTE_REDE=1`; fails when the computer check still lists something missing afterwards; keeps `downloadedMb`. `ESTUDIO_MODEL_MANIFEST` reaches it, which is how a run serves a model whose Release is not published yet (see [Parallel downloads of the Preparação](#parallel-downloads-of-the-preparação)) |
| `ingestao-gravado` | the ingest of a 60 s talking-head Master (the portrait of the face detector's tests over the benchmark's 56 s narration, built once and kept in `bench-fixtures`): `ingerir` when the CLI offers it, and, when it does not, the four commands the Assistente de edição ran one after the other (`transcrever.py`, `amostrar.py` for the overview, `amostrar.py` for the face zone, `detectar-rosto.py`), so the same step measures the commit before ticket #141 and the commit after it; the step fails unless the answer holds the transcript's words, both samplings' frames and the faces found; needs the face detector |

Every step reports `measures` with `wallMs`, `cpuMs`, `peakRamMb` and `peakVramMb`, and `measurement` in the JSON says how each is taken: wall from a monotonic clock; CPU as the larger of the shell's `times` (every process the step waited for) and the sum of the CPU counters sampled for every process the step started, including those whose parent died first (Chrome's helpers); peak RAM as the highest sum of the resident sizes of the step's whole process tree, sampled every 150 ms (an upper bound where processes share pages); peak VRAM as the highest NVIDIA `memory.used` above its value before the step, sampled every 400 ms, and `null` with no card or on a `--cpu-only` run. A step whose tool is missing is `skipped` with its `reason` and a step that runs and fails is `failed` with its `reason`; neither carries any measure, and a run with a failed step exits 1. `machine` records the processors the run saw (logical and physical), the RAM, the card and whether it ran inside WSL, `fixtures` records the speech, the sizes and the sha256 of the Master and of the narration, and `commit` the checkout.

The fixtures are fixed: the free voice narrates a 55 s script once and a 3-sentence excerpt once, and the Master and the transcriptions are built from them and kept in `$XDG_CACHE_HOME/estudio/bench-fixtures` (`ESTUDIO_BENCH_CACHE` moves it), so every commit runs on the same bytes. The Gravado Vídeo is a 60 s Master (1080 by 1920, the narration over a moving test picture) with its captions and a Plano of twelve scenes; the Narrado Vídeo is the excerpt (about 16 s, 8 shots of generated pictures and a card) rendered in parts of 180 frames.

Measure on a quiet computer and take the before and the after of a change back to back: another program rendering on the same computer slowed the same code by up to 50% between two runs an hour apart (`render-da-versao` took 67 s in the first and 87 s in the second, `narracao-voz-gratis` 17 s and 25 s), and a run on a computer whose processors were idle but whose card was shared with other programs spread its card steps by up to 70% between three repeats (`transcricao-placa` took 13.4, 6.9 and 9.0 s). Pass `--wait-quiet-seconds` for a long run, and read `busyBefore` before trusting a step.

To compare two runs of the same machine and fixtures:

```sh
node scripts/bench.mjs compare bench-before.json bench-after.json
```

It prints, per step, the change of the four measures (wall and CPU per iteration of the step), a verdict on the wall time, and a note when either run found the computer more than 15% busy before the step. The verdict: `same` when it moved by no more than 5% or by the larger spread of the two runs when they were repeated, `faster` or `slower` otherwise. Two runs that differ in mode, machine or fixtures are refused (`--force` compares them anyway and says what differs); `--json` prints the comparison as JSON. A step skipped or failed in either run is named and not compared.

The gate's own timings are kept the same way: `node scripts/bench.mjs gate --out gate-baseline.json` runs `scripts/test-each.mjs` on the whole suite (or on the test files it is given) and keeps each file's seconds and counts, the totals, the machine and the commit; `--from <file>` reads the output of a run that was kept instead. The command exits 1 and records `"green": false` when a file failed.

### Baselines

`bench/` holds the measurements every later change is proved against, one dated JSON each, never edited: a new baseline is a new file. The first, of 2026-12-15, was taken on the maintainer's computer inside WSL2: an Intel i7-10700K that WSL shows as 12 logical processors and 6 physical cores, 7.9 GB of RAM, an NVIDIA RTX 3060 with 12 GB (driver 621.01), Node 26.13.1. The Windows host has 8 cores, 16 threads and 16 GB, so these files are a slice of the spec's target profile with its RAM at the floor profile's 8 GB. Each file records the commit it ran at; the three differ only in the benchmark's own files, the plugin is `36bd3b5`'s in all of them.

| File | What it holds |
|---|---|
| [bench-gpu-2026-12-15.json](../bench/bench-gpu-2026-12-15.json) | `node scripts/test-env.mjs run -- node scripts/bench.mjs run --repeat 3 --wait-quiet-seconds 900` (commit `23a6e23`): the 14 steps with the card, each the median of 3 runs, with the three runs and the spread of their wall time |
| [bench-cpu-only-2026-12-15.json](../bench/bench-cpu-only-2026-12-15.json) | the same with `--cpu-only` (commit `94340ee`): the card is hidden from every program (`CUDA_VISIBLE_DEVICES=-1`), so the speech model runs on the processor, Remotion encodes with libx264 and no graphics memory is measured; `transcricao-placa` is skipped with its reason |
| [gate-baseline-2026-12-15.json](../bench/gate-baseline-2026-12-15.json) | `node scripts/bench.mjs gate` (commit `2856278`): every `tests/**/*.test.mjs` file through `scripts/test-each.mjs`, with each file's seconds and counts, the totals, the machine and the commit |
| [bench-stills-before-2026-12-15.json](../bench/bench-stills-before-2026-12-15.json), [bench-stills-after-2026-12-15.json](../bench/bench-stills-after-2026-12-15.json) | `node scripts/bench.mjs run --only quadros-da-versao --repeat 5 --wait-quiet-seconds 20` on the base commit `8578830` (five commands, one for each still) and on the branch of ticket #131 (the render driver), each from a scratch copy of the tree so the two runs alternate (two pairs, the second kept), the five stills of the [render driver](#the-render-driver) section; their `commit` field names the scratch repository the run was taken in, not a commit of this repository |
| [bench-render-before-2026-12-16.json](../bench/bench-render-before-2026-12-16.json), [bench-render-after-2026-12-16.json](../bench/bench-render-after-2026-12-16.json) | `node scripts/bench.mjs run --only render-da-versao,narrado-partes,entrega-gravado --repeat 3 --wait-quiet-seconds 20` on the base commit `820a500` (the version, the three parts and the Entrega each run as Remotion CLI commands; the `entrega-gravado` step added to a copy of its benchmark) and on the working tree of ticket #132 on that commit (the same three as one command of the render driver each), the computer quiet before every run, with the three runs and the spread of each step; read them with `node scripts/bench.mjs compare` |
| [bench-computer-check-2026-12-15.json](../bench/bench-computer-check-2026-12-15.json) | `node scripts/bench.mjs run --only verificacao-do-computador --repeat 7 --wait-quiet-seconds 300` (commit `84acf14`): the `verificacao-do-computador` step of the [computer check](#the-computer-check) with its cache, five checks in a row from an empty cache, the median of 7 runs; the same step on the base plugin took 456 ms per check, against 52 ms here |
| [bench-decode-before-2026-12-16.json](../bench/bench-decode-before-2026-12-16.json), [bench-decode-after-2026-12-16.json](../bench/bench-decode-after-2026-12-16.json) | `node scripts/bench.mjs run --only qc-gravado,prova-gravado,qc-narrado,prova-narrado --repeat 5 --wait-quiet-seconds 20` on the base commit `048f2fa` (a scratch copy of its tree, so the `commit` field names the scratch repository) and on `957523a`, the branch of ticket #133 (its review then renamed and split the functions of the picture pass, with the same ffmpeg arguments), one run after the other with the computer quiet before every run; the steps of [The picture pass of qc and prova](#the-picture-pass-of-qc-and-prova) |
| [bench-scheduler-before-2026-12-16.json](../bench/bench-scheduler-before-2026-12-16.json), [bench-scheduler-after-2026-12-16.json](../bench/bench-scheduler-after-2026-12-16.json) | `node scripts/test-env.mjs run -- node scripts/bench.mjs run --only prova-gravado,prova-narrado --wait-quiet-seconds 600` with the card, `--repeat 3` on the base commit `b38b9b2` and `--repeat 5` on the branch of ticket #134 on top of it, before its review fixes, which change no step (both `dirty`: the work was not committed when they ran), one run after the other with the computer quiet before every run; the steps of [The scheduler of the Prova](#the-scheduler-of-the-prova) |
| [bench-speech-before-2026-12-16.json](../bench/bench-speech-before-2026-12-16.json), [bench-speech-after-2026-12-16.json](../bench/bench-speech-after-2026-12-16.json) | `node scripts/test-env.mjs run -- node scripts/bench.mjs run --only transcricao-placa,transcricao-placa-longa,prova-gravado,prova-narrado --repeat 3 --wait-quiet-seconds 600` on the base commit `550042d` and, a few minutes later, on the same tree with ticket #135's `transcrever.py` (both `dirty`: the work was not committed yet); the speech model decoding one window at a time and in batches, see [the batched speech model](#the-batched-speech-model) |
| [bench-scheduler-floor-before-2026-12-16.json](../bench/bench-scheduler-floor-before-2026-12-16.json), [bench-scheduler-floor-after-2026-12-16.json](../bench/bench-scheduler-floor-after-2026-12-16.json) | the same two steps with `ESTUDIO_PROCESSADORES=8 taskset -c 0-7 node scripts/test-env.mjs run -- node scripts/bench.mjs run --cpu-only --only prova-gravado,prova-narrado --repeat 2 --wait-quiet-seconds 600`, a floor profile emulated on the same computer (the card hidden, the process pinned to the 8 logical processors of 4 cores; the `machine` of the files still says 6 physical cores, which `/proc/cpuinfo` reports) on a scratch copy of the base commit (the `commit` names the scratch repository) and on the branch |
| [bench-hwdecode-2026-12-16.json](../bench/bench-hwdecode-2026-12-16.json) | the measurement of [Hardware decoding is not adopted](#hardware-decoding-is-not-adopted) at commit `c92a34b`, not a `bench.mjs` run (`compare` does not read it): every run of the picture pass of `qc` and `prova` with the processor and with `-hwaccel cuda` (also `h264_cuvid`, and `d3d11va` on Windows) on the benchmark's renders, on the WSL2 slice, on the same computer's native Windows and on 4 cores and 8 threads, `qc` and `prova` run through the CLI with the same ffmpeg script, the decode alone, and the identity of the measures between modes; the Mac is not measured (issue #212) |
| [bench-voice-before-2026-12-16.json](../bench/bench-voice-before-2026-12-16.json), [bench-voice-after-2026-12-16.json](../bench/bench-voice-after-2026-12-16.json), [bench-voice-logical-2026-12-16.json](../bench/bench-voice-logical-2026-12-16.json) | `node scripts/test-env.mjs run -- node scripts/bench.mjs run --only narracao-voz-gratis --repeat 5 --wait-quiet-seconds 600` on a scratch clone at the base commit `ac05bb2` (the model loaded once for each chunk, one thread for each logical processor), on the branch of ticket #137 (the model loaded once for each `narrate` call, one thread for each physical core), and on the branch again with `ESTUDIO_PHYSICAL_CORES=12`, the logical processors, run one after the other with the computer quiet before every run (the last two `dirty`: only test files were being edited); the step of [the free voice's model runner](#the-free-voices-model-runner) |
| [bench-narracao-before-2026-12-16.json](../bench/bench-narracao-before-2026-12-16.json), [bench-narracao-after-2026-12-16.json](../bench/bench-narracao-after-2026-12-16.json) | `node scripts/test-env.mjs run -- node scripts/bench.mjs run --only narracao-do-roteiro --repeat 5 --wait-quiet-seconds 600` on a scratch clone at the base commit `421f10f` with the step's files copied in (`narracao-do-roteiro` did not exist there: the server offers no `pendentes`, so the step narrates the two stretches in one call each) and on the branch of ticket #138 at `208e625` (one call), run one after the other with the computer idle before every run; the step of [narrating every pending stretch in one call](#narrating-every-pending-stretch-in-one-call) |
| [bench-ingestao-before-2026-12-16.json](../bench/bench-ingestao-before-2026-12-16.json), [bench-ingestao-after-2026-12-16.json](../bench/bench-ingestao-after-2026-12-16.json), [bench-ingestao-floor-before-2026-12-16.json](../bench/bench-ingestao-floor-before-2026-12-16.json), [bench-ingestao-floor-after-2026-12-16.json](../bench/bench-ingestao-floor-after-2026-12-16.json) | `node scripts/bench.mjs run --only ingestao-gravado --repeat 5 --wait-quiet-seconds 60` with `ESTUDIO_DADOS` at the prepared test folder, on a clone at the base commit `5ae7ad2` with the step's files copied in (`ingerir` did not exist there, so the step runs the four commands one after the other) and on the branch of ticket #141 at `0dd60b4`, run one after the other with the computer idle before every run (`busyBefore` 0.00 to 0.01); the floor pair is the same step with `ESTUDIO_PROCESSADORES=8 taskset -c 0-7 … --cpu-only`; the step of [the ingest in one command](#the-ingest-in-one-command) |

The fixtures are the free voice's narration of the bake-off script (sha256 of the Master `41a8847c5ac854f404dba81abe395e3d3a87c34d311984753d27c1768d6a1771`, of the Narrado narration `fb1f2d32a310c1e3aaf49f2de9b09d646b44f404480470b0164d53156e341fb4`), a 60 s Gravado Master and a Narrado Vídeo of about 16 s in three parts. Seconds, median of 3 runs; RAM is the peak sum of the resident sizes of the step's process tree and VRAM the peak above the card's use before the step, both in MB; `cli-estado` is ten calls and `verificacao-do-computador` five, so their seconds are totals:

| Step | Card: wall | cpu | RAM | VRAM | CPU-only: wall | cpu | RAM |
|---|---|---|---|---|---|---|---|
| `cli-estado` | 0.8 | 1.0 | 67 | 0 | 0.9 | 1.0 | 67 |
| `verificacao-do-computador` | 2.2 | 2.1 | 39 | 0 | 2.8 | 2.6 | 43 |
| `transcricao-placa` | 4.8 | 6.3 | 1922 | 2261 | skipped | skipped | skipped |
| `transcricao-processador` | 15.7 | 75.9 | 2335 | 0 | 16.7 | 76.5 | 2334 |
| `quadros-da-versao` | 7.5 | 15.8 | 1097 | 0 | 7.5 | 16.4 | 1085 |
| `render-da-versao` | 67.7 | 180.2 | 3165 | 243 | 72.8 | 274.4 | 3676 |
| `mixar-audio` | 1.1 | 1.2 | 149 | 0 | 1.1 | 1.2 | 142 |
| `narrado-partes` | 17.7 | 40.0 | 1719 | 211 | 17.2 | 64.1 | 2309 |
| `narrado-juntar` | 0.6 | 0.7 | 114 | 0 | 0.6 | 0.7 | 115 |
| `qc-gravado` | 5.5 | 23.6 | 218 | 0 | 5.3 | 23.4 | 216 |
| `prova-gravado` | 14.7 | 47.2 | 2017 | 2265 | 24.0 | 114.7 | 2403 |
| `qc-narrado` | 0.9 | 3.7 | 214 | 0 | 0.9 | 4.0 | 215 |
| `prova-narrado` | 9.1 | 22.7 | 1982 | 2201 | 13.4 | 52.4 | 2398 |
| `narracao-voz-gratis` | 17.6 | 153.6 | 987 | 0 | 15.3 | 146.2 | 986 |

The speech model on the card is 3.3 times faster than on the processor and holds 2.2 GB of VRAM; the full render of a version is 68 s of wall for 180 s of CPU, so it is bound by the frames Remotion draws and not by the encoder; `qc` and `prova` of a render each decode it again, and `prova` is dominated by the speech model; the free voice uses about 9 of the 12 logical processors. The spread of the wall time between the three runs (the largest minus the smallest, over the median) is at most 10% for 7 of the 14 steps with the card and 10 of the 13 measured without it. The first run of a step is often the slowest, probably because the speech model, the template or the bundle is cold: `prova-gravado` took 24.8 s against 14.7 and 13.5 s with the card, `narracao-voz-gratis` 27.9 s against 17.6 and 16.8 s, `transcricao-placa` 6.1 s against 4.8 and 4.7 s, and `prova-gravado` without it 30.8 s against 24.0 and 23.6 s; the median drops it. A change smaller than a step's spread is not a result.

Measure on a quiet computer and take the before and the after of a change back to back: another program rendering on the same computer slowed the same code by up to 50% between two runs an hour apart (`render-da-versao` took 67 s in the first and 87 s in the second, `narracao-voz-gratis` 17 s and 25 s), and a run on a computer whose processors were idle but whose card was shared with other programs spread its card steps by up to 70% between three repeats (`transcricao-placa` took 13.4, 6.9 and 9.0 s). Pass `--wait-quiet-seconds` for a long run, and read `busyBefore` before trusting a step: every step of these baselines was started with the computer at most 10% busy.

The gate baseline is 97 test files and 1811 tests in 3073.5 s (51 minutes) one after the other, against the 31 minutes of the Windows host on 2026-12-04, with fewer files and without this WSL slice's 8 GB and 12 threads. The longest files are `narrado-movimento` (576 s), `transcrever` (482 s), `rspack` (168 s), `narrado-composicao` (131 s) and `preparar` (125 s). It was not green when measured, and the JSON says so (`"green": false`): `tests/narrado-curto-composicao.test.mjs` (`64791 !== 64800`) and `tests/narrado-movimento.test.mjs` (`323045 !== 324000`) count pixels of a Remotion still that this computer draws a few pixels differently. They fail the same way on a clean copy of `36bd3b5`, before the benchmark was added, and the run of spec #113 on the same computer reported the same two numbers; see #201.

### The free voice's model runner

Until ticket #137 every chunk of a narration started a new Python that loaded the 325 MB model, and ran on every logical processor, hyperthreads included. Now one `narrate` call starts one process, `sintetizar-kokoro.py falar`, as soon as it opens the voice: the model loads while the first chunk is phonemized, the espeak files are asked for once, and each chunk's phonemes go to the process on a line and come back as a frame. The process ends when the call ends, finished or failed, and each call loads the model for itself (nothing is kept between calls: a model process that outlives the call is out of scope in the spec). Its onnxruntime threads are `inferenceThreadsOf` in `plugin/estudio/scripts/lib/hardware.mjs`: the physical cores, the logical processors where the physical cores cannot be read.

Measured on the WSL2 slice (6 cores, 12 threads, `bench/bench-voice-*-2026-12-16.json`, the 55 s script in 3 chunks, median of 5 runs; the speech is the same 55.975 s in every run, and the real-voice test hears it with a word error rate of 0.057):

| Run | Wall | CPU time | Peak RAM |
|---|---|---|---|
| before: one load for each chunk, 12 threads | 15.35 s | 145.6 s | 986 MB |
| after: one load for each call, 6 threads (physical cores) | 14.90 s (-3%, `same`) | 83.0 s (-43%) | 1,040 MB |
| the same code with 12 threads (logical processors) | 13.44 s (-12%) | 142.0 s (-2%) | 1,045 MB |

The spec asks for the physical cores and for the benchmark to confirm them against the logical ones. It confirms the processor time and does not confirm the wall time: on this slice the model on 6 threads takes 11% longer than on 12 (14.90 against 13.44 s) and uses 42% less processor time (83.0 against 142.0 s), so the single load alone is worth 1.9 s of 15.4 and the thread count gives 1.5 s of that back. The physical cores ship because the acceptance criterion names them and the free voice then leaves half the computer to whatever else the Criadora runs; with `inferenceThreadsOf` returning `processorsOf` instead, the same benchmark shows the faster narration. Not measured: the target profile (8 cores, 16 threads), a computer without hyperthreads, a Mac.

### Narrating every pending stretch in one call

Until ticket #138 the Diretor copied the text of each stretch, word for word, into its own `narrate` call, took a model turn for the call and another to record its cost, and every call started the free voice's model again. Now `narracao` writes `narracao/pendentes.json` (`schemaVersion` 1 and `trechos`: the `id`, `arquivo` and exact `texto` of each stretch whose file is not there yet, or, in a Narração she reopened, of each reopened stretch with no new take), and `narrate` with `{provider, voice, folder, pendentes: true}` reads it from the Vídeo's `narracao` folder (or from the Vídeo folder) and narrates every stretch in order with one voice session: the free voice loads its model once for the whole batch, a paid provider is called stretch after stretch. The call takes no `text` and no `fileName` (`invalid`), refuses a locked Narração with `locked` before it reads the list (a reopened one only for the stretches she named), and refuses a missing or unreadable list with `no-plan`.

The answer is `narrados` (each stretch's `id`, `arquivo`, `path`, `durationSeconds`, `chunks`, `characters`, `cost` and, with the free voice, `numbersLeftAsDigits`) and the total `cost`. A failure stops the batch: the files already written stay, the refusal says in its message and carries in `narrados` and `restantes` what was narrated, what it cost and what is left (the stretch that failed first), and the server removes each stretch from `pendentes.json` as its file is written, so the same call goes on from the stretch that failed and no stretch is narrated twice; running `narracao` rebuilds the list from the files and gives the same stretches. The single-stretch call (`text` and `fileName`) is unchanged and is how one stretch is narrated again. The list's format and its reader are `plugin/estudio/scripts/lib/narracao-pendentes.mjs`, shared by the command that writes it and the server that reads it.

Measured with the benchmark's `narracao-do-roteiro` step (the 55 s script cut into two stretches by `narracao`, narrated through the services server with the free voice; the WSL2 slice of 6 cores, 12 threads, 7.9 GB and an RTX 3060, a slice of the target profile and not the 8-core, 16-thread, 16 GB machine; median of 5 runs, spread 2% and 5%, `bench/bench-narracao-*-2026-12-16.json`):

| Run | Narrate calls | Wall | CPU time | Peak RAM |
|---|---|---|---|---|
| before: one call for each stretch (each loads the model) | 2 | 15.83 s | 84.0 s | 1,013 MB |
| after: one call with `pendentes` (one load) | 1 | 14.77 s (-7%, `faster`) | 82.0 s (-2%) | 1,036 MB |

The saving is one load of the model, 1.06 s here; a script of more stretches saves one more load for each stretch. The conversation shrinks more than the computer's time does. The same Narração was driven through a real session twice (`verify-estudio` runs `t138-narracao-before`, on the commit before the ticket, and `t138-narracao-after`, the creator sending the same messages, `/estudio:estudio`, her yes where the Diretor asked for it and her approval, from the Vídeo at `Narração` to the lock), and `node scripts/journey-timing.mjs` reads the `Narração` phase of each: 11 tool calls (2 `narrate`, 8 `Bash`) and 12 model turns before, 8 tool calls (1 `narrate`, 6 `Bash`) and 11 after. The model copied 976 characters of the script into the two `narrate` calls before and none after, and recorded the cost of each stretch in a call of its own before and of both in one call after. The benchmark script has two stretches, so the gap is small and the phase also holds the turns of the listening Gate and the lock, which are the same; each stretch a longer script adds costs the model two more turns before (the call and the record of its cost) and none after, which, as the Diretor ran it here, takes a ten-minute script of 13 stretches from about 26 turns to 2 (extrapolated and not measured: the journeys narrate the 55 s script). The Kit's cost ceilings are checked by `gastar-custo` when the Diretor records each stretch, after the batch: a paid provider's whole batch is narrated and charged before the ledger can refuse one, where before it refused after the stretch that crossed the ceiling.

## The CLI's start-up

`plugin/estudio/scripts/estudio.mjs` loads only the module of the subcommand it runs. Each entry of its `COMMANDS` table holds the loader of the subcommand's module (`load: () => import('./lib/estado.mjs')`), the name that module exports (`exportName`) and the arguments the subcommand takes (`args`, `optional`). The usage text is made from the arguments alone, so printing it loads no module of `lib/` or `mcp/`, and `estado`, the call that opens every session, loads the 18 modules it needs and not the 86 that every call loaded before. A subcommand's module loads before its folder is looked at, so a wrong path in an entry shows as soon as that subcommand is named: `tests/cli-imports.test.mjs` names every subcommand of the usage text with a folder that is not there and requires the answer `not a folder` after its module loaded (`tests/support/loaded-modules-hook.mjs` records which files a run loads). A wrong export name shows only when the subcommand runs, which the subcommand's own test through the CLI does; a new subcommand is one more entry of the table.

### Start-up times, before and after

Each number is the median of 30 calls. The commands are called in turn inside one loop (bare Node starting an empty script, then each variant's usage text, then each variant's `estado` on an Estúdio made by `criar`), so a slow moment of the computer lands on all of them; `over bare` is the median minus bare Node's. The computer is the maintainer's (i7-10700K, 8 cores, 16 threads), measured on 2026-12-15 on Linux in its WSL2 slice and on its Windows 11 host. Node 22.23.3 is the version the Preparação installs and the one `estudio.mjs` runs under in the field; Node 24.13.1 is the one installed on the Windows host, where the 2026-12-06 numbers of the spec were taken.

| Computer, Node | Bare Node | Usage text, ms (over bare) | `estado`, ms (over bare) |
|---|---|---|---|
| Linux, 22.23.3 | 21.7 | 75.7 → 25.3 (+54.0 → +3.6, −93%) | 77.2 → 37.8 (+55.5 → +16.1, −71%) |
| Linux, 26.13.1 | 21.7 | 81.8 → 24.9 (+60.0 → +3.2, −95%) | 84.1 → 37.9 (+62.4 → +16.2, −74%) |
| Windows, 24.13.1 | 49.3 | 162.7 → 54.8 (+113.3 → +5.4, −95%) | 166.6 → 77.8 (+117.3 → +28.5, −76%) |
| Windows, 22.23.3 | 242.2 | 355.5 → 248.0 (+113.3 → +5.8, −95%) | 360.0 → 273.9 (+117.8 → +31.7, −73%) |

The target of the ticket, the warm overhead over bare Node cut by at least half from about 125 ms, holds in every row. The benchmark's `cli-estado` step agrees (`node scripts/bench.mjs run --only cli-estado --repeat 3`, the two runs back to back on a quiet computer, `busyBefore` 0, then `compare`; it ran in the WSL2 slice of the host, 6 cores, 12 threads and 7.9 GB, because the benchmark does not run on native Windows, where the table above was taken): per call, wall 78 → 39 ms (−50%) and CPU 82 → 42 ms under Node 22.23.3, wall 85 → 40 ms (−53%) under Node 26.13.1.

The first call on a new copy of the plugin (nothing of it run before; on Linux the copy was flushed and dropped from the page cache first with `fsync` and `posix_fadvise`, five copies per number):

| Computer, Node | Usage text, ms | `estado`, ms |
|---|---|---|
| Linux, 22.23.3 | 100.4 → 25.0 | 101.6 → 45.6 |
| Windows, 24.13.1 | 166.6 → 54.8 | 169.8 → 79.0 |
| Windows, 22.23.3 | 353.0 → 246.1 | 358.9 → 271.9 |

The cold start the spec measured on the Windows host (5.5 s for the usage text, on 2026-12-06) is the first call after a restart, with an empty disk cache and the security software reading every file for the first time. A running session cannot reproduce it: on Windows the first call on a new copy cost within 4 ms of a warm call (usage text 166.6 ms against 162.7 ms before the change, 54.8 against 54.8 after). What the change does to that start is what it does to the files read: the usage text reads 1 file instead of 87, `estado` 19 instead of 87. To measure it, restart the computer and run, as the first command, `Measure-Command { & "<node>" "<plugin folder>\scripts\estudio.mjs" estado "<Estúdio folder>" | Out-Null }`.

### The compile cache is not adopted

Node's module compile cache (`module.enableCompileCache()` at the top of `estudio.mjs`, available from Node 22.1, so in the Node 22.23.3 the Preparação installs) stores the compiled code of each module on disk. The ticket adopts it only if a cold Windows start gains. It was measured on top of the lazy imports, with the cache in a folder of its own (18 files, 112 KB for `estado`):

| Computer, Node | Warm usage text | Warm `estado` | First call, empty cache: usage, `estado` | First call, cache on disk: `estado` |
|---|---|---|---|---|
| Linux, 22.23.3 | 25.3 → 25.6 | 37.8 → 36.9 | 25.0 → 27.5, 45.6 → 49.2 | 45.6 → 46.0 |
| Windows, 24.13.1 | 54.8 → 54.9 | 77.8 → 77.8 | 54.8 → 55.7, 79.0 → 99.6 | 79.0 → 78.6 |
| Windows, 22.23.3 | 248.0 → 248.2 | 273.9 → 271.8 | 246.1 → 242.5, 271.9 → 288.6 | 271.9 → 267.5 |

No measurement shows a gain, so the cache stays out. On Linux the copy and the cache were dropped from the page cache before the last column's calls, so those are cold calls, and 46.0 against 45.6 ms is no gain. The warm gain is about 2 ms at most, inside the spread of the runs (p25 to p75 of `estado` under Linux Node 22: 37.0 to 39.0 ms without the cache, 36.0 to 38.7 with it), and none under Node 24. The first call costs more with the cache, up to 20.6 ms (`estado` under Windows Node 24: 79.0 → 99.6 ms), because it writes the cache; with the cache already on disk it equals a call without it. A cold start reads every file it needs from a cold disk and would read each module's cache file besides its source, so the cache cannot be what makes it faster; this is expected from the files read, not measured, until the restart measurement above is made. The cache would also leave a folder in the temporary directory of every computer that runs the CLI. Reopen the decision if the module graph of `estado` grows by dozens of modules, or if that restart measurement shows a gain.

The `over bare` column is the figure to read on Windows: a `node.exe` copied out of the folder where it was installed starts in 243 to 248 ms on this host, whatever its version (a copy of Node 24.13.1 in the temporary folder, 248.5 ms; Node 22.23.3 on another drive, 243.7 ms), against 53.2 ms for the installed one, so the bare column of the Node 22.23.3 rows is the host's cost of launching that file.

## The computer check

`verificar.sh` (macOS, Linux; on Windows it hands over to `verificar.ps1`) is what the session-start hook and the estudio skill run to learn which programs the computer has. A full check starts node, ffmpeg and ffprobe once each, `nvidia-smi` when it is on the PATH, and one Python process; it does not start yt-dlp. Its answer (`--json`: `os`, `missing`, `tools`, `remotion`, `speechGpu`; without it, one line only when something is missing) is the same on every path.

- **One Python process.** `plugin/estudio/scripts/verificar-python.py` answers every Python probe as one JSON: `fasterWhisper` and `nvidiaLibraries` (found by `find_spec`), `vosk` (imported, which loads its native library) and `files`, the file or folder of each package it found and its `.dist-info/METADATA`. The check runs it on the portable Python first, then on the computer's own, and the first with faster-whisper is the Python of the answer. The installer's `find_python`, `find_vosk` and `speech_gpu_state` read the same JSON, so what counts as installed is defined once. A stand-in Python for a test answers that probe; `tests/support/stand-in-programs.mjs` has one for `sh` and `tests/support/windows-computer.mjs` one for Windows (a copy of `more.com` that prints the JSON file the mirrored scripts folder holds in the probe's place, because a program compiled for the test disappeared from its folder when Windows first ran it).
- **The cache.** A check whose `missing` is empty writes `cache/computer-check.txt` in the plugin data folder: the folder asked about, the manifest, the paths found for `nvidia-smi` and `yt-dlp`, `size mtime path` of every probed executable (node, ffmpeg, ffprobe, Python), Python package file, model file, `vendor.json`, the template's `package.json`, and the Estúdio's `estudio.json` and pinned Remotion packages (an `absent` line for `estudio.json` outside an Estúdio), and the answer itself. The next check recomputes the first lines, `stat`s the rest in one process and, when everything matches, prints the stored answer and runs no program. Anything else probes everything again. A result with something missing is never written, so a tool that appears, or goes away, is seen at once. Without a `stat` program, or with a folder that cannot hold the cache, the check answers in full every time.
- **yt-dlp** leaves the check: `tools.ytdlp` is the path of its file in the plugin data folder (or on the PATH) and `null` when there is none, found without running it, and `missing` never lists it. `dissecar` refuses with `ytdlp-missing` when the path it was given is not a file; the Preparação's `ytdlp` step installs it.
- **The cache is cleared** when each step of `instalar.sh` and `instalar.ps1` ends (success, failure or refusal), and when a CLI command cannot run a tool: `runTool` and `works` in `plugin/estudio/scripts/lib/programa.mjs` delete the cache of the plugin data folder that holds the program when it does not start (`ENOENT`, `EACCES`, `ENOEXEC`, `EPERM`) or exits 126 or 127, and `works` does it on any failure of its flag. A tool that starts and exits with an error of its own leaves the cache alone.
- **Tests** are `tests/verificar-cache.test.mjs` (stand-in programs that log their runs; the installers, in `sh` and through `powershell.exe`), `tests/computer-check-cli.test.mjs` (the CLI side) and `tests/preparar.test.mjs` (the check and the installers' answers).

### Computer-check times, before and after

The benchmark's `verificacao-do-computador` step runs `verificar.sh --json` five times in a row on a prepared Estúdio, starting from an empty cache (`node scripts/bench.mjs run --only verificacao-do-computador --repeat 7`, base and new plugin back to back on a quiet computer, `busyBefore` 0.02, then `compare`). It ran in the WSL2 slice of the maintainer's host, the card visible:

| | Base | New |
|---|---|---|
| Wall time per check, five in a row | 456 ms | 52 ms (−89%) |
| CPU time per check | 426 ms | 44 ms (−90%) |
| Peak RAM | 36 MB | 7 MB |
| One full check (median of 15) | 454.7 ms | 219.1 ms (−52%) |
| One check from the cache (median of 15) | 459.1 ms | 7.9 ms (−98%) |

On the Windows 11 host the PowerShell check on an unprepared data folder takes 1.26 s on the base and 1.25 s now: nothing is installed to cache there. With stand-in programs that start at once (the Windows tests' machine) the full check takes 1.21 s and the check from the cache 0.60 s, against 0.33 s for a bare `powershell.exe` start through the WSL interop, so the cache removes the cost of the programs; with the real programs (a Python that imports Vosk, `nvidia-smi`) the full check costs more and the cached one the same. The benchmark does not run on native Windows, and the host has no prepared Windows data folder, so the prepared Windows numbers of the spec are not measured.

## TypeScript 7

The repo and the template pin TypeScript 7.0.2, the native compiler, for typechecking only: `tsc --noEmit` is what the done-gate and an Estúdio's `npm run typecheck` run, and Remotion transpiles with its own bundler and never calls it. ADR 0020 records the decision, the alternatives it rejected and why Node stays the runtime. The version lives in three places that `tests/typescript-pin.test.mjs` keeps equal: `devDependencies.typescript` of the repo's `package.json` and of `plugin/estudio/template/package.json`, and the installed `node_modules/typescript`. To move to another version, change both manifests, run `npm install typescript@<version> --save-dev --save-exact` at the repo root so the lockfile follows, and run the done-gate; the Preparação's `remotion` step carries the template's version to every Estúdio whose `typescript` differs (the check reports it as `outdated`), as it does the Remotion pins.

The `typescript` package of version 7 is a launcher plus one native binary per operating system and processor (`@typescript/typescript-linux-x64`, `-win32-x64`, `-darwin-arm64` and the others, installed by npm as optional dependencies, one per computer). `node node_modules/typescript/bin/tsc` still starts it, so the declared Check command and `scripts/check.mjs` are unchanged. The compiler's JavaScript API is gone from the package, so a tool that needs it installs its own TypeScript.

### Typecheck times, before and after

Each number is the median of 15 runs on Linux and 5 on the Windows host, after one that is thrown away, on a scaffolded Estúdio (`node plugin/estudio/scripts/estudio.mjs criar "<folder>"`, then `npm install` inside it) or at the repo root, on 2026-12-15. The cold column on Linux is the run after `fsync` and `posix_fadvise(DONTNEED)` on every file of the folder's `node_modules`; it is cold for the guest operating system, not for the host under it, and the call after the drop took only 0.03 s longer than a warm one on 7.0.2 (0.2 s on 5.9.3), so read the Linux cold columns as "not slower than warm by much". The Windows rows ran from a folder in the host's temporary directory with Node 24.13.1.

| Command | 5.9.3 warm | 5.9.3 cold | 7.0.2 warm | 7.0.2 cold |
|---|---|---|---|---|
| `tsc --noEmit` in an Estúdio, Linux (the WSL2 slice, Node 22.23.3) | 1.92 s | 2.14 s | 0.23 s | 0.26 s |
| `tsc --noEmit` at the repo root, Linux | 1.89 s | 2.11 s | 0.23 s | 0.26 s |
| `tsc --noEmit` in an Estúdio, Windows 11 host | 2.41 s | first call after the install 2.64 s | 0.46 s | first call 0.68 s |
| `npm run typecheck` in an Estúdio (`tsc` and the guard), Windows 11 host | 3.11 s | first call 3.57 s | 0.83 s | first call 0.83 s |

The spec's baseline, about 9 s warm and 43 s cold on 2026-12-06, was not reproduced: the same template took 2.41 s with 5.9.3 in the host's temporary folder. The warm gain is 8 times on Linux, 5.2 times on the Windows host for `tsc` alone and 3.7 times there through `npm run typecheck`, which also starts npm and the guard. The cold start after a restart of the Windows host, where the 43 s was taken, cannot be reproduced by a running session; issue #209 asks for it. The install grows by about 8 MB (23 MB of package for 5.9.3; 4 MB plus a 27 to 28 MB native binary for 7.0.2).

Run the real-render tests after a change of version: `node scripts/test-each.mjs tests/rspack.test.mjs tests/template.test.mjs tests/template-names.test.mjs`. They render stills and a video of the template's compositions with the installed `node_modules`, and they passed on 7.0.2 (11, 4 and 35 tests).

## The render driver

Everything the studio renders with Remotion is drawn by `plugin/estudio/scripts/render-driver.mjs`, one process and one browser for the whole request ([ADR 0021](adr/0021-stills-are-drawn-by-a-render-driver-from-a-bundle-kept-in-the-estudio.md)): the key stills of a version and the Quadros de estilo, the full render of a Gravado version, the parts of a Narrado Vídeo and the files of the Entrega. The batch is in `plugin/estudio/scripts/lib/render-driver.mjs`, the bundle kept in the Estúdio in `render-bundle.mjs`, and the concurrency rule of [ADR 0019](adr/0019-hardware-profiles-and-sizes-read-at-run-time.md) in `render-concurrency.mjs`. `comandos-de-render` answers one `comando`, `cd "<estudio>" && "<node>" "<plugin>/scripts/render-driver.mjs" --lote='<batch>'`, and `arquivos`, the files it makes in the order it makes them, beside the facts of what was asked (`versao`, `partes`, `entrega`, `sobreposicao`, `aceleracao`, `concorrencia`). The batch is JSON, every part optional but one of the first three:

| Key | What it holds |
|---|---|
| `estudio` | the Estúdio's folder |
| `quadros` | the stills: `{arquivo, destino, composicao, quadro, props \| propsArquivo}`, each already resolved (the Narrado props, the props file of the photo copies) |
| `videos` | the renders, in order: `{arquivo, destino, composicao, codec, props \| propsArquivo, intervalo, mudo, parte, perfilProres, formatoPixel, formatoImagem}` (`intervalo` is the frame range of a part, `parte` its number, the last three the transparent overlay's ProRes options) |
| `copias` | the files to copy byte for byte: `{arquivo, de, destino}`, the Entrega's copy of an approved version |
| `codificacao` | what every render shares: `{aceleracao, bitrate, narrado}`, required with `videos` |
| `registro` | `{projeto, video, versao, composicao}`: record the version's edit fingerprint when its render is done |

What one batch does, in order:

1. It copies what `copias` lists, before anything slow, and needs no Remotion for it: an Estúdio without the Remotion packages can still deliver a copy.
2. For stills and renders it resolves `@remotion/bundler` and `@remotion/renderer` through the Estúdio's own `@remotion/cli`, and refuses with a `falha` line (`etapa` `remotion`) when they are not there.
3. It finds or makes the bundle in `<estudio>/.bundles/<key>/`. The key is a sha256 over every file under `src/`, `package.json`, `tsconfig.json`, `remotion.config.ts` and the installed versions of the declared dependencies, `@remotion/bundler`, `@remotion/renderer` and `@rspack/core`, so any change of the template or of Remotion makes a new bundle. A new bundle is made with rspack in `.bundles/.montando-<key>-<pid>/` and renamed into place. It marks the bundle as used now and keeps the three most recent: the others are deleted (their `public` link first, so her `projetos/` is never walked), and so is the staging folder of a driver that is no longer running.
4. It points `<bundle>/public` at the Estúdio's `projetos/` (a symbolic link, a junction on Windows), every batch, so her Master, Kit and photos are read live and a bundle that travelled with a copied Estúdio serves the folder it is in.
5. It reads the computer again for the concurrency of the renders (`concurrencyFor` of ADR 0019, 900 MB a tab for a version, 300 MB for a part, from the processors and the free RAM it finds then), opens one browser, selects a composition once for every distinct pair of composition id and props, draws the stills in order, then renders the videos one after another, never two at once.
6. With `registro` it runs `registrar-render` on the Estúdio, after the renders.

Its stdout is JSON lines: `lote` (how many stills, videos and copies, and the `concorrencia` of the renders), one `copia` for each file copied, `bundle` (`chave`, `reaproveitado`, `ms`), one `quadro` or `render` for each file drawn (`arquivo`, `composicao`, `quadro` or `parte`, `ms`), `registro` (the answer of `registrar-render`, `registered` and the rest), and `fim`. The first failure prints one `falha` (`etapa`: `lote`, `remotion`, `copia`, `bundle`, `navegador`, `composicao`, `quadro`, `render` or `registro`, the file when there is one, and `erro`) and exits with 1, leaving the files finished before it; a `registro` that is refused is a line, not a failure. What Remotion prints goes to stderr. To run a batch by hand, ask `comandos-de-render` and run its `comando`. A batch that ends well draws every file of its request, because a file depends on her files; after each file the driver keeps `lote-interrompido.json` in its bundle's folder (a hash of the batch, the encoder it names included, and the size and modification time of each file drawn), so a batch that failed, or whose process was killed, and is run again skips those files (`retomado` on their lines) and goes on at the one that stopped; a batch that ends well deletes the record. A half-written file is not in the record and is drawn again. The encoder is part of the batch's hash, so a computer whose encoder changed in between draws every part again and the parts of one render are always encoded alike for `juntar-render`.

`tests/render-driver.test.mjs` drives the script as a process with a stand-in Remotion Node API (`tests/support/remotion-api-stand-in.mjs`: packages in the Estúdio's `node_modules` that log their calls): one browser and one bundle for the batch, a selection for each set of props, the reuse of the bundle and a new one for a changed template file or a changed dependency, the live `projetos` link, parts in their frame range one after another, the concurrency read from the computer, the record after the version, the copies with no Remotion, the resume after a failure and after a killed process, the three bundles kept, the failure line and a stdout of JSON lines only. `tests/rspack.test.mjs` draws one still of every composition of the template with the driver, with the Remotion CLI on rspack and with the CLI on webpack, asks for the same pixels from the three, renders a part of a Short and a Gravado version with the driver and with the CLI and asks for the same frames, and runs the driver on one Estúdio to see the bundle reused and, after a change of `src/index.ts`, a new one made.

### One bundle for the render tests

The render tests do not each bundle the template. `tests/support/shared-bundle.mjs` keeps one bundle for each template in `$XDG_CACHE_HOME/estudio/test-bundles` (`ESTUDIO_TEST_BUNDLES` moves it), under the driver's own key: the first test of any file that needs a key builds it, with a lock so two files that ask together build it once, and every other Estúdio copies it into its own `.bundles/` before its render, so the driver finds it kept (`reaproveitado`). The three most recent keys stay. `runAnswered` and `runBatch` of `tests/support/comandos.mjs` do this for every render of an Estúdio that links the repository's `node_modules`, and `drawStill` draws one still through them, so a test asks for a still with the composition, the frame and the props and the render tests that used to run `remotion still` themselves no longer start a Remotion process each. `ESTUDIO_TEST_BUNDLE_LOG=<file>` makes each Estúdio given the bundle add a line with its key and whether it built it, to count the builds of a run; `tests/shared-bundle.test.mjs` proves the build happens once, also for Estúdios that ask together.

### Still times, before and after

The `quadros-da-versao` step (five stills of the 60 s Gravado benchmark Vídeo, the WSL2 slice of the [Baselines](#baselines)), the median of 5 runs, the computer quiet before every run (`busyBefore` 0.00 to 0.01), the base commit and the branch run in turn, two pairs, the second kept in `bench/`:

| | Remotion CLI, one process for each still (base `8578830`) | Render driver, one batch |
|---|---|---|
| wall | 9.32 s (first pair 9.33 s) | 2.70 s, 2.63 s in the first pair |
| wall of the first batch, which makes the bundle | 9.33 s | 3.25 s (3.32 s in the first pair) |
| CPU time | 19.99 s | 7.37 s |
| peak RAM (the process tree) | 1,059 MB | 760 MB |

`node scripts/bench.mjs compare` calls both pairs faster (-71% and -72% of wall). Each still of the old answer paid for a Node process, the CLI's modules, the bundle, a browser and the selection of its composition; the batch pays the browser and the selections once and the bundle only when the template changed. Run alone on a quiet computer, a batch of five stills of the template's `PreviaDoKit` took 1.9 s with the bundle kept, of which each still was 0.28 s and the rest the start of Node, the browser and the selection; the first batch after a change of the template added the bundle, 0.6 s (the `bundle` and `quadro` lines of the driver carry these milliseconds).

### Render times, before and after

The `render-da-versao`, `entrega-gravado` and `narrado-partes` steps (the 60 s Gravado benchmark Vídeo, and the Narrado one of three parts of 180 frames), the WSL2 slice of the [Baselines](#baselines) with the card, the median of 3 runs, the computer quiet before every run (`busyBefore` 0.00), the base commit `820a500` and the branch run one after the other:

| Step | Remotion CLI, one process for each render (base) | Render driver, one command | `node scripts/bench.mjs compare` |
|---|---|---|---|
| `render-da-versao` (one 1080 by 1920 render and `registrar-render`) | 64.84 s (runs 66.40, 63.90, 64.84), CPU 170.6 s, peak RAM 3,038 MB | 63.53 s (63.65, 63.20, 63.53), CPU 169.0 s, peak RAM 2,822 MB | -2%, same |
| `entrega-gravado` (a 9:16 MP4, a 16:9 MP4 and the ProRes overlay) | 182.36 s (181.76, 182.69, 182.36), CPU 937.0 s, peak RAM 3,030 MB | 178.35 s (178.22, 178.82, 178.35), CPU 933.9 s, peak RAM 2,805 MB | -2%, same |
| `narrado-partes` (three parts of 180 frames) | 17.50 s (17.52, 17.50, 17.50), CPU 38.7 s, peak RAM 1,733 MB | 13.54 s (14.21, 13.54, 13.53), CPU 32.0 s, peak RAM 1,382 MB | -23%, faster |

A render of this size is drawing frames and encoding them, 60 s of Vídeo at 30 fps in about a minute, and the driver does that work as the CLI did: the version and the Entrega move by 2%, inside the 5% that `compare` calls the same, and the frames are the same (`tests/rspack.test.mjs` asks for equal decoded frames from the driver and the CLI for a part and for a version). What the driver takes away is what every process paid again: Node and the CLI's modules, the bundle of the template (0.6 to 0.8 s) and the browser, about 1.3 s for each render, which is what `narrado-partes` shows: three parts of six seconds went from 17.5 s to 13.5 s, 1.3 s for each part, and a 60 s version saves it once. The other saving is the persona's, not the computer's: a version and its stills, the parts of a Narrado Vídeo (one command each before, a part for every 9000 frames, so six for a ten-minute Vídeo) and the Entrega's files (one command each, three here) are one command and one model turn each.

The render tests changed the most: the whole-suite baseline of 2026-12-15 had `tests/narrado-movimento.test.mjs` at 576 s, `tests/rspack.test.mjs` at 168 s, `tests/narrado-composicao.test.mjs` at 131 s and `tests/render-narrado.test.mjs` at 74 s, with a Remotion process and a bundle for every still. With one bundle for all of them and the driver they run in 43 s, 130 s (with two more tests than then), 9 s and 55 s, and the eleven files of the render class together (`curto-render`, `edicao`, `fotos-de-render`, `gerados`, `narrado-composicao`, `narrado-curto-composicao`, `narrado-movimento`, `quadro`, `render-narrado`, `rspack` and `template`) took 1,194 s in the baseline and 324 s in `ESTUDIO_TEST_BUNDLES=<an empty folder> node scripts/test-each.mjs --serial <those files>`, 106 tests, the two of [issue #201](https://github.com/rodrigorjsf/studio/issues/201) red with the same pixel counts as before (64791 against 64800, 323045 against 324000). That run asked for a bundle 23 times and built 3: the template's, once, and the ones of `edicao` and `gerados`, which register a composition of their own, once each (`ESTUDIO_TEST_BUNDLE_LOG`).

## The picture pass of qc and prova

Spec #120, ticket #133. The video measurements of a Narrado render, which `qc` and `prova` shared between them only in part, come from one ffmpeg decode. Before, `qc` read the picture once for the black and frozen stretches (`blackdetect`, `freezedetect`) and `prova`, in its sync check, read it again for the scene-score cuts of the hard-cut inserts and, when an insert arrives gradually (a dissolve, a rise out of black, a flash), a third time for the 32 by 32 gray frames the change over each arrival is read from. Now the picture pass in `plugin/estudio/scripts/lib/medidas.mjs` splits the decoded frames into the three branches of one filter graph (`split=3`; the cuts branch ends in `nullsink`, because a second `-f null` output with no frame in it makes ffmpeg exit 234) and keeps the cuts in `medidas.json` (`picture.cortes`) and the gray frames beside it in `cinza.gz`. `qc` and `prova` of a Narrado Vídeo ask for them (`withPictureChanges: true` of `measuresOf`, from `tipo === 'narrado'`); a Gravado render, a Master, an Entrega file and the audio of a mix are measured as before. The audio keeps its own decode, and the two commands stay two: the QC técnico's persona runs the same two commands.

The numbers do not move: `tests/prova-narrado.test.mjs` (the sync verdicts of hard cuts, dissolves, eased dissolves over a drifting shot, fades out of black, late and early inserts) and every other `qc`, `prova` and `entregar` test pass unchanged, and `qc` and `prova` answered the same JSON, byte for byte once the Vídeo folder's path is named alike, on base and branch for ten renders (hard cuts on time, late, early, with a black stretch, with a gradual arrival among hard cuts, three kinds of dissolve, two readings of a fade out of black). `tests/prova-narrado.test.mjs` also counts the decodes with the stand-in `ffmpeg` that logs its calls: `qc` and then `prova` on a Narrado render whose inserts need hard cuts and a gradual arrival read its picture once and its audio once (three picture reads before), `prova` alone reads them once and the same `prova` again reads nothing, a byte-identical copy of a proved render is proved with no read, and a measure kept before the changes of picture, or whose `cinza.gz` was deleted, is measured again.

The benchmark's four steps, the WSL2 slice of the [Baselines](#baselines) with the card, the median of 5 runs, `busyBefore` at most 0.02, the base and the branch one after the other (the second of two pairs; the first is below):

| Step | Base | Branch | `node scripts/bench.mjs compare` |
|---|---|---|---|
| `qc-narrado` | 0.87 s (runs 0.87, 0.91, 0.86, 0.87, 0.85), CPU 3.58 s | 1.02 s (1.01, 1.02, 1.03, 1.02, 1.01), CPU 3.90 s | +17%, slower |
| `prova-narrado` | 8.09 s (8.35, 8.14, 7.94, 7.94, 8.09), CPU 21.61 s | 8.02 s (8.13, 7.87, 8.01, 8.03, 8.02), CPU 18.98 s | -1%, same; CPU -12% |
| `qc-gravado` | 5.38 s, CPU 23.45 s | 5.35 s, CPU 23.41 s | -1%, same |
| `prova-gravado` | 11.99 s, CPU 45.27 s | 12.29 s, CPU 45.33 s | +3%, same |

In the first pair `prova-narrado` went from 8.71 to 7.80 s (-10%, CPU 22.43 to 18.65 s) and `qc-narrado` from 0.86 to 1.03 s (+19%). The steps start cold, each from an empty `medidas/`, so `qc-narrado` shows only the cost the one pass now carries (0.15 s more for a 16 s render, the scene score and the 32 by 32 frames drawn in the same decode) and `prova-narrado` only what it saves when it measures by itself (two decodes, 2.6 s of CPU); in the order the QC técnico runs them, `qc` pays the one pass and `prova` reads it. The speech model and Vosk are most of `prova-narrado`, and the base itself took 8.71 s in the first pair and 8.09 s in the second, about what the two decodes cost, so the wall time of this step cannot show them reliably; the CPU time fell 12 to 17% in both pairs. A decode is a cost that grows with the length of the render, so the same three passes on the 60 s, 1080 by 1920 Master of the benchmark, with the three commands the base ran and with the one filter graph (`ffmpeg -i <Master> -an ...`, three runs): detectors 1.89 to 1.91 s, cuts 1.24 to 1.33 s and gray frames 1.45 to 1.49 s, 4.61 to 4.69 s together, against 2.38 to 2.44 s for the one graph (-48%).

## The scheduler of the Prova

Spec #120, ticket #134. `prova` ran its work one process after the other: the picture pass and the audio pass of the render, the same two for the Master or the Narração it is held against, the frames, the speech model and, for a Narrado Vídeo, Vosk. The speech model runs on the graphics card on the target profile and everything else on the processor, so the card sat idle while ffmpeg ran and the processor while the card worked. `plugin/estudio/scripts/lib/scheduler.mjs` runs those steps under one small scheduler instead, and the ingest command of the same spec will run its own the same way. [ADR 0019](../docs/adr/0019-hardware-profiles-and-sizes-read-at-run-time.md) holds the rule; this section is how it is built and proved.

**The scheduler.** A step is `scheduler.run({ resource, ramMb, priority }, work)`: `work` starts the program and returns a promise, and the call answers what the promise answers or rejects with it, a step that fails leaving its place to the next. A step declares one resource: `card` (one step at a time), `cpu` (the heavy processor steps: ffmpeg, Vosk, and the speech model when it is not on the card; two at a time on a computer with eight logical processors or more, one below) or `disk` (one at a time; `prova`'s contact sheet). `profileOf` reads the logical processors, the free RAM and the free VRAM through `hardware.mjs` when a command starts (no process runs for the first two; `nvidia-smi` takes 50 ms), and `scheduler.speechResource` is `card` when at least 2,400 MB of VRAM are free (the speech model holds 2.2 to 2.3 GB there, see the [Baselines](#baselines)) and `cpu` otherwise. A step also declares the RAM it holds, and waits while the steps running plus its own would pass the free RAM less 512 MB; a step with nothing running always starts, so a computer with almost no free RAM still finishes, one step at a time. Steps start in the order they were given, and an `URGENT` one (a transcription, which the answer waits for) goes before the waiting steps that are not. `runToolAsync` in `programa.mjs` is `runTool` without the blocking, with the same answer (`status`, `signal`, `stdout`, `stderr`, `error`), `maxBuffer` and `timeout`, and a tool that cannot start still clears the [computer check's](#the-computer-check) cache.

What a step holds is the peak resident size of its process, taken with `/usr/bin/time` on the two Vídeos of the benchmark: an ffmpeg pass or a frame extraction 147 to 167 MB (declared 200, `FFMPEG_STEP`), Vosk 192 MB (250), the speech model 2,030 MB on the card and 2,335 MB on the processor (2,400), the contact sheet 66 to 71 MB (declared 0) and a still's look 53 MB (declared 200).

**What `prova` schedules.** The speech model (`listenToRender`, given first, because it is the longest step; `speechEntry` compares its words when they arrive), the picture pass and the audio pass of the render (`scheduledMeasuresOf`: `measuresOf` split into the two ffmpeg jobs and what is done with their answers, so the blocking `measuresOf` of `qc` and the scheduled one share every line that is not the run itself), the same for the Master or the Narração, the frame extractions and the looks of a Narrado Vídeo's frames check, the contact sheet (disk) and Vosk, which starts as soon as the audio copy exists and which the sync check waits for, and the speech check too when it finds a skipped sentence. Each check starts when what it needs is there, so the Prova takes the time of its longest chain: the speech model on a computer with a card, the passes and Vosk when that chain is longer. The answer does not change: a check that cannot run (no Python, no Vosk model, no ffmpeg, a speech model the system cannot start) is inconclusive with the message it had, `media` comes from one ffprobe read before any step starts, and the Pacote keeps its order of checks.

**Proof.** `tests/scheduler.test.mjs` drives the scheduler with stand-in programs that log when they start and end (`tests/support/timed-step.mjs`): on a stand-in target profile the speech model on the card runs beside two heavy processor steps, on a stand-in floor profile heavy steps never run more at once than the cap, the free RAM and a step larger than all of it, the disk, the order of the steps and an urgent step, a failing step, and the profile read from the computer. `tests/prova-scheduler.test.mjs` runs `prova` on a Narrado Vídeo with a stand-in `ffmpeg` and `python` that log and hold: on the target profile (stated with `ESTUDIO_PROCESSADORES`, `ESTUDIO_FREE_RAM_MB` and `ESTUDIO_FREE_VRAM_MB`) the speech model overlaps the three measuring passes and Vosk, on the floor profile no more than two of ffmpeg, the speech model and Vosk run at once, the answer is the same on a target, a floor and a one-step-at-a-time profile, a check that cannot run stays inconclusive on both profiles, and a speech model the system cannot start clears the computer check's cache. `tests/programa.test.mjs` covers `runToolAsync`. Every existing `prova`, `qc`, `entregar` and `dissecar` test passes unchanged except the frame test of `tests/prova.test.mjs`, which held the frames to a pool of 5 and now holds them to the scheduler's two at a time (one below eight logical processors).

**Numbers.** The benchmark's two `prova` steps, the WSL2 slice of the [Baselines](#baselines) with the card (12 logical processors, 6 physical, 7.9 GB, RTX 3060), `--wait-quiet-seconds 600`, `busyBefore` at most 0.01, the base commit `b38b9b2` and then the branch of this ticket on top of it (the files of the [Baselines](#baselines) say `dirty` because the work was not committed yet):

| Step | Base (median of 3) | Branch (median of 5) | `node scripts/bench.mjs compare` |
|---|---|---|---|
| `prova-gravado` | 12.49 s (13.45, 12.49, 12.36), CPU 45.6 s, RAM 1,972 MB | 6.96 s (6.74, 7.04, 6.96, 6.83, 7.30), CPU 49.5 s, RAM 2,298 MB | -44%, faster |
| `prova-narrado` | 8.47 s (8.47, 8.56, 8.34), CPU 19.5 s, RAM 2,002 MB | 4.26 s (4.30, 4.20, 4.26, 4.10, 4.35), CPU 19.3 s, RAM 2,284 MB | -50%, faster |

The verdict of both is `aprovado` with no inconclusive check, before and after. The wall time of `prova-gravado` is now close to the speech model on the card (5.5 s alone, in the base's own run), and that of `prova-narrado` to the longer of the speech model (3.1 s) and the chain of the audio pass, Vosk (2.0 s) and the sync check. The CPU time rises by 8% for the Gravado Vídeo, where the speech model and the two passes of the Master and the render now share the processor; the peak RAM rises by 0.3 GB, the speech model with two ffmpeg processes beside it.

The cap of two heavy steps is a sweep, as the render's concurrency was (the rows are runs with `ESTUDIO_PHYSICAL_CORES` at 2, 4, 8 and 12, which then sized the cap as half the cores, and the run without it, 6 cores on this slice; median of 3 runs each, taken before Vosk was made urgent):

| Heavy steps at once | `prova-gravado` wall | CPU | peak RAM | `prova-narrado` wall | CPU | peak RAM |
|---|---|---|---|---|---|---|
| 1 | 8.87 s | 44.5 s | 2,166 MB | 5.79 s | 18.5 s | 2,128 MB |
| 2 | 6.88 s | 49.1 s | 2,306 MB | 4.29 s | 19.3 s | 2,202 MB |
| 3 | 7.86 s (6.83 to 8.85) | 56.3 s | 2,409 MB | 4.70 s | 20.6 s | 2,104 MB |
| 4 | 6.87 s | 55.9 s | 2,523 MB | 4.71 s | 20.6 s | 2,120 MB |
| 6 | 6.62 s | 54.5 s | 2,637 MB | 4.45 s | 20.4 s | 2,097 MB |

The wall time stops improving at two, because each heavy step already uses every thread it can (an ffmpeg decode takes about four cores, the speech model on the processor all its threads); more steps at once only add CPU time and memory, and the three runs at 3 swung by 2 s. The same sweep on the floor profile, emulated on the same computer (the process pinned to the 8 logical processors of 4 cores with `taskset -c 0-7`, `ESTUDIO_PROCESSADORES=8`, the card hidden with `--cpu-only`, 2 runs each, the computer's real 7 GB of free RAM) shows the same knee, and a floor profile with no card gains from the overlap of the passes with the speech model on the processor too:

| Heavy steps at once | `prova-gravado` wall | CPU | peak RAM | `prova-narrado` wall | CPU | peak RAM |
|---|---|---|---|---|---|---|
| sequential (base) | 27.96 s | 102.4 s | 2,401 MB | 14.42 s | 44.0 s | 2,397 MB |
| 1 | 28.77 s | 101.9 s | 2,402 MB | 14.60 s | 43.8 s | 2,397 MB |
| 2 | 23.83 s | 106.8 s | 2,526 MB | 10.36 s | 47.2 s | 2,581 MB |
| 3 | 24.01 s | 108.5 s | 2,607 MB | 9.95 s | 45.1 s | 2,585 MB |

With the final code, the floor emulation measured 23.69 s (-15%) and 10.47 s (-27%), RAM 2,522 and 2,547 MB, both `aprovado`: `bench/bench-scheduler-floor-before-2026-12-16.json` and `bench/bench-scheduler-floor-after-2026-12-16.json`. It is an emulation: the card is hidden and the processor is pinned, but the computer has 7.9 GB and a fast disk; a computer with 4 cores and 8 GB measured with the same command is the floor's own number, and so is the Mac's, which the `macos-15` run can give.

## The batched speech model

Spec #120, ticket #135. On an NVIDIA card `plugin/estudio/scripts/transcrever.py` decodes in batches: faster-whisper's `BatchedInferencePipeline` decodes up to 16 of the windows the voice-activity detector cuts at once, where the model decoded one 30-second window after the other and left the card mostly idle. It is the same model (`large-v3-turbo`), the same words and the same `palavras.json` and `transcript.md`; the adoption was conditional on an oracle, and the oracle is a test that stays.

**What is batched, and what is not.** Only the graphics card, and only when its free memory allows at least two windows. `free_vram_mb` reads `nvidia-smi` for the free VRAM before the model is loaded (`ESTUDIO_FREE_VRAM_MB` states it, `none` for a card of unknown memory, as `hardware.mjs` reads it for the scheduler; `CUDA_VISIBLE_DEVICES=-1` reads none), and `batch_size_for` answers `(free - 2,400 MB for the model - 512 MB of headroom) / 150 MB for each window`, at most 16, or no batch below two: the 2,400 MB are the scheduler's own figure for the speech model, and 150 MB a window is the 115 to 130 MB measured. On the maintainer's card (11.1 GB free) the batch is 16, on a card with 5,000 MB free 13, with 3,400 MB free 3 and with 3,000 MB free the model decodes one window at a time. The processor (the floor profile and the Mac), a card of unknown memory and `--sequencial` decode as before. A batched decode that fails (the memory ran out) is decoded again one window at a time on the same load of the model, on the card, before the processor is tried; the summary says `"lote": 16` only when the batch decoded. The batched pipeline returns one segment for each window, so `transcript.md` is rebuilt one line for each sentence from the words' punctuation, and `frases` counts those lines, as before.

**The pause that cuts a window.** The detector's default in batched mode cuts at a pause of 160 ms. At that setting the windows of a long recording start in the middle of a sentence and the model drops the first words of a window: "o navio Carpatia" 28 s into Antonio's reading and into the four read one after another, "os" 34 s into Thalita's. `VAD_PAUSE_MS = 500` cuts at the pause between sentences instead. Both were run through the oracle below: 160 ms fails on the ingest-length audio (a word error rate of 0.0589 against the sequential decode's 0.0554) and 500 ms passes. A window of 25 s instead of 30 s was also tried and was no better on the start differences (p95 70 and 80 ms on two audios). The settings were chosen on the oracle's own audio, the weakness of this choice: the ten blind and Gemini samples of the [TTS bake-off](../raw/research/tts-local-pt-br/bakeoff/README.md), which are not in the oracle, were run as a check on 500 ms and the word error rate was not worse than the sequential decode's on any of the ten (lower on five, equal on five; the sequential decode repeated words on two of them, 0.2429 against 0.1 on sample H), with a pooled median of 10 ms and a p95 of 80 ms on those samples, whose voices are the engines of the bake-off and some of them poor.

**The oracle.** `tests/support/speech-oracle.mjs` (its arithmetic is `tests/speech-oracle.test.mjs`) and `tests/transcrever-lote-oracle.test.mjs`, a real-tool test of the `fala-gpu` class that skips without a card, the free voice and the kept spike takes. It runs `transcrever.py` through its command line twice on each audio, `--sequencial` and as it is, and judges: the word error rate of each against the script (the one the tests of the free voice use), for **each audio**, must be at most 0.07 and no higher than the sequential decode's; the start of **every word the two decodes both heard** (matched by their common word sequence, accents and punctuation ignored) differs by a median of at most 20 ms and a p95 of at most 60 ms, pooled over the audios (nearest rank, in whole milliseconds). The audios are the ones the tests and the benchmark have: the benchmark's narration (`Fixtures.voiceFile('master')`, the free voice, 56 s), the three readings of spike #58 the alignment tests keep (Edge neural voices, 60 to 65 s each) and the four read one after another, 241 s, the length of an ingest, which is where the windows of a decode begin and end in the middle of speech. On 2026-12-16, on the maintainer's card:

| Audio | Word error rate, sequential | batched | p95 start difference |
|---|---|---|---|
| the benchmark's narration | 0.0571 | 0.0571 | 30 ms |
| `pt-BR-AntonioNeural` | 0.0571 | 0.0571 | 40 ms |
| `pt-BR-FranciscaNeural` | 0.0571 | 0.0429 | 40 ms |
| `pt-BR-ThalitaMultilingualNeural` | 0.0500 | 0.0500 | 90 ms |
| the four read one after another | 0.0554 | 0.0518 | 60 ms |
| all pooled (1,134 words) | | | median 10 ms, p95 60 ms |

The p95 of one audio is above 60 ms (Thalita, 90 ms) and the pooled p95 is at the limit, not under it: the oracle is passed with no margin on the start differences, and a card, a driver or a faster-whisper that moves them by 10 ms fails it. That is what the test is for: run it (`node scripts/test-env.mjs run -- node --test tests/transcrever-lote-oracle.test.mjs`) before a faster-whisper or CUDA library bump. The audio is synthetic speech reading one script, 140 words about the Titanic, in four voices; no recording of a person is in it, and the windows of a person's pauses and hesitations are not measured. The Short alignment tests of `tests/curto.test.mjs` hear through a stand-in, and the Narração alignment tests of `tests/transcrever.test.mjs` decoded on the processor only, which does not exercise the batch: they now run three times, on the processor, on the card one window at a time (`ESTUDIO_FREE_VRAM_MB=none`) and on the card in batches, with `alinhar-narracao` hearing spike #58's readings cut into the stretches the studio plans and the same bounds. Against the Edge voice's own word boundaries, which are not the sequential decode, the batch is as accurate as one window at a time: median and p90 start error after a stretch is narrated again 0.030 and 0.113 s in batches against 0.030 and 0.110 s one at a time for Antonio, 0.055 and 0.223 against 0.046 and 0.228 for Francisca, 0.052 and 0.148 against 0.050 and 0.148 for Thalita. That is the number to read beside the oracle's 90 ms p95 on Thalita's reading, which is a difference between two decodes and not an error against the reading.

**The greedy decode of the Prova is not adopted.** `beam_size=1` was run through the same oracle on the same five audios. `scripts/bench/speech-decodes.py` (faster-whisper called directly with named settings: `seq5` as it was, `seq1`, `batch16`, `batch16g`; `--dispositivo cpu` for the processor) writes one `palavras.json` for each audio and setting, and `scripts/bench/speech-verdict.mjs` judges each setting against `seq5` with the oracle's own functions:

```sh
node scripts/test-env.mjs run -- sh -c '"$ESTUDIO_DADOS/runtime/python/bin/python" scripts/bench/speech-decodes.py "$ESTUDIO_MODELOS" decodes <audio>...'
node scripts/bench/speech-verdict.mjs decodes seq1 batch16 batch16g --reads <the audio that reads the script four times>=4
```

Greedy passes it on the card (sequential: word error rates at or below the beam's on all five audios, pooled median 0 ms and p95 20 ms; batched: pooled median 10 ms and p95 50 ms against 60 ms for the beam) and on the processor (pooled p95 0 ms on the three audios run there). It does not pay. On the card the setting the Prova would use, batched, took 1.07, 1.51, 1.29, 1.18 and 3.66 s with `beam_size=1` against 1.17, 1.20, 1.42, 1.48 and 3.78 s with 5 (the first four are a minute of speech, the last four minutes): 0.12 s on the longest, and slower on one. On the processor, two rounds that agree gave 11.0, 19.6 and 15.3 s against 13.1, 17.4 and 17.3 s for three readings of a minute: the greedy decode of `pt-BR-AntonioNeural` takes longer, in both rounds (the cause was not looked into), and what a decode costs is mostly the encoder, which the beam does not touch. The steps of the Prova do not change either (below). Nothing in `transcrever.py` carries a greedy option; reopen it only if the encoder gets cheaper.

**Numbers.** From the benchmark, on the maintainer's WSL2 slice with the card (`bench/bench-speech-before-2026-12-16.json` and `bench/bench-speech-after-2026-12-16.json`, three runs each, the median):

| Step | Before | After | VRAM before, after |
|---|---|---|---|
| `transcricao-placa` (60 s) | 4.87 s | 3.57 s (-27%) | 2.20, 2.43 GB |
| `transcricao-placa-longa` (224 s) | 16.89 s | 6.47 s (-62%) | 2.36, 3.45 GB |
| `prova-gravado` | 6.96 s | 6.93 s (same) | 2.26, 2.43 GB |
| `prova-narrado` | 4.35 s | 4.16 s (same, within the spread) | 2.20, 2.20 GB |

The CPU time of the long transcription halves (18.97 to 9.04 s) and the RAM does not move. The two steps of the Prova do not gain because their speech model hears a render of 16 to 60 s, a window or two, and finishes beside the measuring passes that take longer. The sweep that fixed 16 as the most windows (an 8-minute recording, one process for each batch size, sequential 19.2 s): 2 windows 9.8 s, 4 8.4 s, 8 7.6 s, 16 7.3 s, 24 6.9 s, and 128, 416, 960, 1,825 and 2,209 MB of VRAM above the sequential decode's; the gain after 8 is the preprocessing, not the decode.

## Hardware decoding is not adopted

Spec #120, ticket #136. The spec's hypothesis was that the fused measurement decode of [the picture pass](#the-picture-pass-of-qc-and-prova) would run faster on the card's video decoder (`cuda` on an NVIDIA card, `videotoolbox` on a Mac), to be adopted only where the benchmark shows a gain on the target profile. It does not: decoding on the processor is faster for every render of the benchmark, on Linux inside WSL2 and on native Windows, in the picture pass alone and in `qc` and `prova` as a whole, and every measurement is the same either way. No code carries a hardware decoder. The Mac's number is not measured; it is issue #212.

**How it was measured.** The picture pass of `plugin/estudio/scripts/lib/medidas.mjs` with `-hwaccel cuda` put before its `-i`, against the pass as it is, on the three files the benchmark's `qc` and `prova` steps read: the Narrado render (16 s, 1920 by 1080, H.264 Main), where the pass is the fused graph that also finds the cuts and the 32 by 32 gray frames; and the Gravado version render and the Master (60 s, 1080 by 1920, H.264), where the pass is the two detectors. The fused graph on the Gravado render is a fourth row, the fused graph on a long render. Nothing in the repository was changed to measure: `estudio.mjs qc` and `prova` take the `<ffmpeg>` to run as an argument, so a script put in its place adds the option to the one call that has a `-filter_complex`, which is the picture pass (the audio pass has none), and the measuring ran the real `measuresOf` and the real CLI through it:

```sh
#!/bin/bash
for arg in "$@"; do
  if [ "$arg" = -filter_complex ]; then set -- "${@:1:3}" -hwaccel cuda "${@:4}"; break; fi
done
exec <ffmpeg> "$@"
```

The modes ran in turn, rotated at every repeat, with `medidas/` and `prova/` removed before each run, with no other program running (the load average was 0.24 and the card at 0% before the first run), and in no row of the tables below do the runs of the two modes overlap. The measures are the same as the processor's in every run: the whole answer of `measuresOf` with the sha256 of the gray frames (WSL2), the black and frozen stretches, the cuts and the gray frames (Windows), and the JSON of `qc` and `prova` with the fields that hold a time left out (in situ). Every run is in [bench-hwdecode-2026-12-16.json](../bench/bench-hwdecode-2026-12-16.json), taken at commit `c92a34b`.

**The picture pass alone**, on the WSL2 slice of the [Baselines](#baselines) (RTX 3060, 6 cores shown as 12 threads, 7.9 GB), `measuresOf` through the script, ffmpeg's wall and CPU time of the picture pass, median of 7 runs:

| Render, pass | Processor | `-hwaccel cuda` | Wall, CPU change |
|---|---|---|---|
| Narrado, 16 s, fused | 0.72 s, CPU 3.46 s | 1.23 s, CPU 2.05 s | +71%, -41% |
| Gravado render, 60 s, detectors | 1.97 s, CPU 11.50 s | 3.51 s, CPU 4.01 s | +78%, -65% |
| Gravado render, 60 s, fused | 2.67 s, CPU 12.75 s | 3.65 s, CPU 7.56 s | +37%, -41% |
| Master, 60 s, detectors | 1.87 s, CPU 9.44 s | 3.47 s, CPU 3.96 s | +86%, -58% |

`-c:v h264_cuvid`, which names the card's decoder as the decoder, measured the same as `-hwaccel cuda` (1.20, 3.75, 3.74 and 3.72 s in the rows above).

On the native Windows host of the same computer (8 cores, 16 threads, 15.9 GB, the same card; the `ffmpeg.exe` the Preparação installs, the same graphs run as ffmpeg commands, because the benchmark does not run on native Windows; median of 5 runs), where `d3d11va` is the decoder every Windows graphics card offers:

| Render, pass | Processor | `-hwaccel cuda` | `-hwaccel d3d11va` |
|---|---|---|---|
| Narrado, 16 s, fused | 0.56 s, CPU 4.19 s | 0.92 s (+64%), CPU 1.94 s | 1.29 s (+130%), CPU 3.39 s |
| Gravado render, 60 s, detectors | 1.54 s, CPU 13.77 s | 2.61 s (+69%), CPU 2.02 s | 3.59 s (+133%), CPU 5.22 s |
| Gravado render, 60 s, fused | 1.95 s, CPU 14.70 s | 2.65 s (+36%), CPU 7.70 s | 3.62 s (+86%), CPU 11.31 s |
| Master, 60 s, detectors | 1.40 s, CPU 11.22 s | 2.63 s (+88%), CPU 2.09 s | 3.58 s (+156%), CPU 5.03 s |

**`qc` and `prova` as a whole**, the CLI through the script on the WSL2 slice with the card, median of 5 runs, the same verdicts (`passed`, `aprovado`, no inconclusive check) and the same answers either way. In `prova` the processor is shared with the speech model's own work and Vosk, and the hardware decode still lost:

| Command | Processor | `-hwaccel cuda` |
|---|---|---|
| `qc` of the Gravado render | 5.39 s | 8.43 s (+56%) |
| `prova` of the Gravado render | 6.76 s | 10.43 s (+54%) |
| `qc` of the Narrado render | 1.00 s | 1.55 s (+55%) |
| `prova` of the Narrado render | 4.15 s | 5.23 s (+26%) |

The processor time that the card saves (41 to 85% of the pass) buys no wall time in any of the four commands.

**Why.** Decoding alone (`-i <Gravado render> -an -f null -`, no filter) of the 60 s render, on the WSL2 slice, takes 1.41 s on the processor (CPU 10.5 s on 12 threads), 3.49 s on the card with the frames handed back to memory, which the detectors, the scene score and the scale need because none of them has a CUDA version (0.7 s of user time and 2.2 s of system time), and 2.60 s with the frames left on the card. The card gets through the 1,800 frames at about 690 a second there, against about 1,270 for the processor, and the copy back costs another 0.9 s. On native Windows the whole pass takes 2.6 s on the card and 1.4 to 1.5 s on the processor. Why the card's decoder stops at that rate was not investigated (**hypothesis:** the one video decoder of the card, and how ffmpeg's `cuda` decoder feeds it).

The floor profile's processors, with the card still visible to ffmpeg (`taskset -c 0-7`, 4 cores and 8 threads, median of 5 runs), keep the result: the fused pass of the Narrado render 0.84 s against 1.22 s, the detectors on the Gravado render 2.12 s against 3.47 s.

**Not measured: the Mac.** The spec asks for the `macos-15` number too. The job runs `node scripts/bench.mjs run --cpu-only` and no step of it times a hardware decoder, its workflow is not on the default branch, and a macOS-only change ships only with a green run of that job ([ADR 0019](adr/0019-hardware-profiles-and-sizes-read-at-run-time.md)), so `videotoolbox` is neither measured nor adopted: a Mac decodes the measurements on the processor, as every computer does. The NVIDIA result does not predict the Mac's (Apple silicon shares its memory, so the copy back that cost 0.9 s may not exist, and the runner's 3 cores decode slower than 12 threads); [#212](https://github.com/rodrigorjsf/studio/issues/212) asks for the measurement and carries the method above.

Reopen the decision if a computer with a card is found where the processor's pass is slower than the card's, if a newer ffmpeg or driver changes the card's rate, or if #212 shows a Mac gains: repeat the measurement with the script above, which `qc` and `prova` take as their `<ffmpeg>`.

## The face detector

Spec #120, ticket #140 ([ADR 0022](adr/0022-the-face-detector-measures-the-zona-do-rosto-and-the-model-reviews.md), which holds the measurements and the reasons). `plugin/estudio/scripts/frames/detectar-rosto.py` measures the face on every frame the sampler wrote in `--modo zona-do-rosto` and is what the Assistente de edição runs between the sampler and `zona-do-rosto`:

```sh
"<python>" plugin/estudio/scripts/frames/detectar-rosto.py "<vídeo>/frames/zona-do-rosto/amostras.json" --modelos "<plugin data folder>/modelos" --ffmpeg "<ffmpeg>"
```

It writes `medicoes.json` (`{t, rosto, confianca}` for every frame, the shape `zona-do-rosto` reads, so that command did not change) and `folha-de-contato.jpg` beside `amostras.json` (`--saida` moves them), and prints one JSON: `quadros`, `quadrosComRosto`, `uniao`, `folhas`, `limiteDeConfianca` and `revisar`, the frames the Assistente reads and corrects (`sem-rosto`, `confianca-baixa`, `varios-rostos`). It needs `<modelos>/rosto/face_detection_yunet_2026may.onnx` and `onnxruntime` and `numpy` in the Python it runs on, which the Preparação step `rosto` installs; without them it exits 3 and writes nothing. Its constants (`HEAD_GROWTH`, `LOW_CONFIDENCE`, the two input sizes) are measured in the ADR and are named at the top of the script.

- **Tests.** `tests/detectar-rosto.test.mjs` runs the script on frames made from `tests/fixtures/rosto/retrato.jpg` (a public-domain portrait, its head's box drawn by hand once and moved and scaled by exact arithmetic into each frame): the box within 0.04 of the frame on every edge, the frames with no face, a head turned sideways and two faces handed to the review with their reasons, a close-up larger than the frame found at half size, one sheet that holds every frame and several for a very long run, the same bytes on a second run, and exit 3 without the model. It skips unless `<ESTUDIO_MODELOS>/rosto/face_detection_yunet_2026may.onnx` exists (so the macOS job skips it today, and no Windows run exists: issue #213) and the Python can import `onnxruntime` and `numpy`. `scripts/test-env.mjs prepare` does not install the `rosto` step yet, because its Release is not published and the macOS job runs `prepare`; until then, put the model into the shared folder with the step and a manifest that serves the two files as `file://` URLs (`ESTUDIO_MODEL_MANIFEST=<manifest> sh plugin/estudio/scripts/instalar.sh rosto ~/.cache/estudio/test-dados`), and add `rosto` to `PREPARACAO_STEPS` once the Release exists. The chain of the sampler, the detector and `zona-do-rosto` is the last test of `tests/video.test.mjs`.
- **Agreement.** `scripts/concordancia-rosto.mjs` compares two `medicoes.json` frame by frame (overlap, edge gap) and as the two Zonas `zona-do-rosto` would write. Run it, and read `HEAD_GROWTH` again, whenever a journey of a real recording measured the face by hand or corrected the detector.
- **The face step of a journey.** `scripts/journey-face-step.mjs` counts, in the Assistente's own transcript, the images it read for the face step (the overview frames left out), its calls and model turns, and the time of its commands; the persona's whole run comes from `scripts/journey-timing.mjs`. `tests/journey-face-step.test.mjs` runs it on hand-made transcripts.
- **The cost.** 56 frames take 1.1 s and 168 frames 2.9 s on the maintainer's WSL2 slice (onnxruntime on 2 threads, decoding and the sheet included). The ingest's face step went from 56 image reads (the procedure as it was written) or 7 (montages the Assistente made itself) to 1 (the sheet), and the Assistente's whole run from 102 s to 55 s on the same recording: the table and its limits are in the ADR.

## The ingest in one command

Spec #120, ticket #141 ([ADR 0022](adr/0022-the-face-detector-measures-the-zona-do-rosto-and-the-model-reviews.md) and [ADR 0019](adr/0019-hardware-profiles-and-sizes-read-at-run-time.md) hold the reasons). `estudio.mjs ingerir "<folder>" "<projeto>" "<vídeo>" "<ffmpeg>" "<ffprobe>" "<python>" "<modelos>"` (`plugin/estudio/scripts/lib/ingerir.mjs`) does what the Assistente de edição did with four commands one after the other: it transcribes the Vídeo's Master (`record.master`) with the Kit the Vídeo follows, samples the overview, samples the face zone over the whole clip, and has the detector measure every face-zone frame. It runs them on the scheduler of [the Prova](#the-scheduler-of-the-prova): the speech model is the scheduler's `speechStep`, the two samplings are `FFMPEG_STEP` and the detection is `DETECTOR_STEP` (heavy processor, 200 MB, measured at 108 MB for the detector's Python and the rest for its one ffmpeg), and the detection starts when the face-zone sampling has finished.

- **Target profile.** The speech model is on the card, so it runs beside both samplings and the detection: three steps at once, two of them heavy.
- **Floor profile.** The speech model is on the processor and holds a heavy slot, so a sampling can run beside it (the cap is two) and the detection waits for the speech model to end: the transcription and the detection never run together. The rule is `scheduler.speechResource === HEAVY_CPU` in `ingerir.mjs`, not a profile name, so a computer with a card too small for the model gets it.
- **The answer** is one JSON: `ingested` (true when every step finished), the Vídeo's `projeto`, `video` and `master`, and `passos` with `transcricao`, `visaoGeral`, `zonaDoRosto` and `deteccao`. A step that finished is `{done: true, ...}` with what its program printed (the transcriber's summary, the sampler's `meta` and frame count and the path of its `amostras.json`, the detector's whole report with its absolute paths); a step that did not is `{done: false, reason, message}` and the others' outputs stay written. The reasons are `speech-model-missing` and `face-detector-missing` (the program's exit 3, so the Diretor offers the Preparação again), `transcription-failed`, `sampling-failed`, `detection-failed` and `no-samples` (the detection had no face-zone frames). A step that throws, such as an `amostras.json` that cannot be written, is reported with the same reasons and does not stop the others. The samplers' JSON is saved as the program printed it, in `frames/visao-geral/amostras.json` and `frames/zona-do-rosto/amostras.json`, where `zona-do-rosto` reads it. `ingerir` writes no `zona-do-rosto.json`: the Assistente reviews the contact sheet first.
- **Tests.** `tests/ingerir.test.mjs` runs the CLI with a stand-in Python and ffmpeg that log when each program starts and ends (`tests/support/ingestao.mjs` and `ingestao-programa.mjs`, the step log of the scheduler's tests): the one report with every output and the files it leaves, the arguments each program received, `zona-do-rosto` taking what it left, the overlap on a target profile, the serialization and the cap of two on a floor profile (the test fails when the rule is removed), the same answer on both, a failing step with the others' outputs kept, the two exit-3 reasons, a face-zone sampling that fails and the detection that says why it did not run, a step that throws, and the refusals of an unknown Projeto or Vídeo and of a Narrado Vídeo.
- **The Assistente's persona** runs `ingerir` instead of the three programs, reads the overview frames and the contact sheet and corrects `revisar` as before. The face step of a journey (`scripts/journey-face-step.mjs`) counts from the answer of `ingerir` when the Assistente ran it, and `scripts/journey-timing.mjs` lists `ingerir` as a kind of command of its own, so its transcription is not counted among the studio commands.

Measured with the benchmark's `ingestao-gravado` step (a 60 s Master with the portrait and 56 s of narration, 60 face-zone frames and one overview frame, the 144 words and 60 faces found in both; the WSL2 slice of 6 cores, 12 threads, 7.9 GB and an RTX 3060, a slice of the target profile and not the 8-core, 16-thread, 16 GB machine; median of 5 runs, spread 4% before and 11% after, `bench/bench-ingestao-*-2026-12-16.json`):

| Profile | Run | Wall | CPU time | Peak RAM |
|---|---|---|---|---|
| target (the card) | before: the four programs one after the other | 9.58 s | 33.6 s | 1,965 MB |
| target (the card) | after: `ingerir` | 6.68 s (-30%, `faster`) | 44.7 s (+33%) | 2,351 MB (+20%) |
| floor (8 logical processors of 4 cores, no card) | before | 26.36 s | 94.3 s | 2,384 MB |
| floor (8 logical processors of 4 cores, no card) | after | 24.08 s (-9%, `faster`) | 95.1 s (+1%) | 2,444 MB (+3%) |

Each program alone on a 56 s recording, warm, on the same computer: transcription on the card 4.4 s, overview 2.8 s, face-zone sampling 1.3 s, detection 1.1 s, 9.6 s one after the other, which is the before of the table. On the target the saving is the three CPU programs hidden under the transcription and the price is the CPU time of running them together; the floor saves only what the sampling hides under a transcription that takes 16 s on the processor, because the detection waits for it by rule.

Driven through a real session, `verify-estudio` run `t141-ingest` (the recording of runs `t124-gravado-b` and `t140-ingest-after`, `/estudio:novo-video` and then the file): the Assistente de edição ran `estudio.mjs ingerir` once, which answered `ingested: true` in 14.4 s (144 words, 56 frames, 56 with a face), read the 35 overview frames and the contact sheet, and `zona-do-rosto` answered `measured: true` with 56 frames and 56 with a face. Its whole run was 55.9 s against 55.2 s of `t140-ingest-after`, with 4 Bash calls against 6 and 40 tool calls against 42, 6 model turns in both, because 41 of the 56 seconds are the model's own turns and the reading of the frames; the commands took 14.6 s against 11.7 s because that run's transcription was the first load of the model in a copy of the data folder (12.3 s alone against 4.4 s warm). The journey shows that the persona runs the command and what it saves in calls, and not the saving of the benchmark. What stays open: the 35 overview frames the Assistente still reads one by one, which are now the ingest's image reads (ADR 0022), and a recording of several minutes, which the benchmark has not been run on.

## Reference journey

The performance programme (spec #120) also asks how much of a Vídeo is the conversation, so a change that removes a command or a model turn can be weighed against the whole. `scripts/journey-timing.mjs` (plain `node`, code in `scripts/journey/`, outside the package) answers it for a journey driven with the `verify-estudio` skill: it reads the run's `turns.log` and every transcript (the session's and each persona's) from the evidence folder and prints, per phase of the Vídeo, the wall time split into model and orchestration, commands and web, the tool calls and the model turns, then each persona run's own working time and the command time by kind of command. It is not part of the done-gate: `tests/journey-timing.test.mjs` runs it on small hand-made evidence folders, never on a real journey.

```sh
node scripts/journey-timing.mjs .git/verify-estudio/runs/<run> --kind gravado --markdown
node scripts/journey-timing.mjs .git/verify-estudio/runs/<run> --kind narrado
```

`--kind` picks the phases (`gravado`: Setup, Ingest e briefing, Plano, Quadros, v01 build, Críticos, Revisão, Entrega, Arquivo; `narrado` adds Ideia, Pesquisa e Roteiro, Narração, Fontes and Partes); without `--markdown` it prints JSON. A phase starts at the model turn that issues its first marker call (`scripts/journey/phases.mjs` lists them) and never starts again once a later one began. Command time is the wall time during which at least one Bash or services-server call was running, in the Diretor or in a persona, with overlapping calls counted once and a command moved to the background counted until its completion notice; the time between the creator's turns is not counted.

The first reference journeys, a 56 s Gravado Vídeo and a 1:43 Narrado Vídeo of 2026-12-15, are in [raw/research/timed-reference-journey/](../raw/research/timed-reference-journey/report.md) with their tables, the stand-ins they needed and what they show (the Gravado Vídeo is 80% model and orchestration; the Narrado Vídeo spent 44:35 of its 108:07 waiting on Wikimedia Commons). To compare a later change, drive the same journey again (the same recording, the same script length) on a quiet computer, and put the new tables beside those; a different number of Críticos rounds alone moves a Narrado journey by about 20 minutes.

## macOS job

The maintainer has no Mac, so `.github/workflows/macos.yml` runs the Mac paths on GitHub's `macos-15` runner: Apple Silicon, 3 cores, 7 GB of RAM and 14 GB of disk, free on a public repository, and close to the floor profile of [ADR 0019](adr/0019-hardware-profiles-and-sizes-read-at-run-time.md). It runs when started (`workflow_dispatch`) and every Monday, never on a pull request or a push: the per-PR job stays the Linux one. Start it with `gh workflow run macos.yml --repo rodrigorjsf/studio` (the file must be on the default branch, or on the branch given with `--ref`) and follow it with `gh run list --workflow macos.yml --repo rodrigorjsf/studio`.

In order, the job:

1. installs the dependencies (`npm ci`) and Remotion's headless browser;
2. prepares the test environment, `node scripts/test-env.mjs prepare`, which runs the Preparação's own installers (`instalar.sh`) on the Mac and downloads about 2 GB, so the Mac install path is exercised too;
3. runs the benchmark in floor mode, `node scripts/test-env.mjs run -- node scripts/bench.mjs run --cpu-only --repeat 3 --out bench-macos.json`, and uploads the JSON as the artifact `bench-macos`, even when a step of the benchmark failed;
4. runs the whole suite on the prepared environment, `node scripts/test-each.mjs`, so the real-tool tests run instead of skipping. Under each file's line the runner prints one `skipped <n>: <reason>` line per reason, so a test that still skips (the live-network ones, without `ESTUDIO_TESTE_REDE=1`) says why in the log.

The benchmark and its upload run even when a test is red, and the tests run even when the benchmark has a failed step; a failed preparation stops the benchmark and the tests. Take the numbers with `gh run download <run id> --name bench-macos --repo rodrigorjsf/studio` and compare them with a baseline of the same mode: `node scripts/bench.mjs compare bench/bench-cpu-only-2026-12-15.json bench-macos.json --force` (`--force` because the machine differs, and the output says what differs).

The rule of ADR 0019 holds: no change with a branch that only a Mac takes ships without a green run of this job on it, and a red run is a finding, filed as an issue per failure.

## Test as a user

A usage test only means something when the plugin is really loaded and the session looks like a user's. A test on 2026-11-29 failed before it began: `/estudio:estudio` was unknown because the plugin was not loaded in a Desktop session running inside WSL.

1. **Pick a surface that loads plugins.**
   - Desktop app: a local Windows (or Mac) session, with the marketplace added and `estudio` installed and enabled in Plugins. The Desktop app does not load plugins in WSL sessions.
   - CLI (any OS, WSL included): `claude --plugin-dir <repo>/plugin/estudio`, run from the test folder.
2. **Use a test folder outside any git repository** (for example `~/estudio-teste`), empty, so the Estúdio's empty-folder checks and the session context see what a user's folder holds.
3. **Use a clean configuration**, so your own setup does not change the Diretor's voice or context: `CLAUDE_CONFIG_DIR=$(mktemp -d) claude --plugin-dir <repo>/plugin/estudio` (log in once inside it), or disable your output-style, memory and caveman-style plugins for the test.
4. **Check before testing** that `/estudio:estudio` is listed. When it is not, the plugin is not loaded: fix that first; following `SKILL.md` by hand fails, because `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` are empty outside a loaded plugin.

## Test seams (spec #1, Testing Decisions)

1. **The deterministic CLI** (`plugin/estudio/scripts/estudio.mjs`: `estado`, `qc`, `precorte`, `caderno`, `rascunho-issue`, `texto-do-post`, `revisar-texto`, `dissecar` / `concluir-dissecacao`, `escolher-voz`, `narracao` / `montar-narracao` / `alinhar-narracao` / `aprovar-narracao` / `reabrir-trechos` / `desfazer-reabertura`, `novo-curto` / `montar-curto`, `ler-outliers`, `conferir-temas`, `escolher-tema`, `dossie`, `registrar-licenca` / `receber-lista-de-arquivo` / `bloco-de-creditos`, `importar-musica` / `escolher-musica`, `mixar-audio` / `atualizar-modelo` / `partes-do-render` / `juntar-render`, `aceleracao`, `comandos-de-render` / `registrar-render` and
   the Gate commands), driven with fixture Estúdio folders and synthetic ffmpeg clips. `tests/dissecar.test.mjs` swaps only the network and the speech model: a stand-in `yt-dlp` copies a synthetic clip with known cuts, and a stand-in Python answers `transcrever.py` with known words; ffmpeg and the frame sampler run for real.
2. **The Remotion template**: typecheck plus still renders that prove the Kit reaches the frame, and `tests/rspack.test.mjs`, which renders a still of every composition the template registers with and without `--rspack` and requires the same pixels (it skips without the test environment).
3. **The plugin structure**: `scripts/check-plugin.mjs`, covered by `tests/plugin-structure.test.mjs`.
4. **The local services server** (spec #48, ADR 0009): `plugin/estudio/mcp/server.mjs` started over stdio, with every
   provider's base URL (`ESTUDIO_<SERVICE>_BASE_URL`) pointed at a local fake HTTP server, covered by
   `tests/mcp-server.test.mjs`. It asserts the tools' results and that no key appears in any output. The narration tool's tests
   (`tests/mcp-narrate.test.mjs`) share the session helpers in `tests/support/` and give each provider a fake endpoint
   that speaks its wire contract (`tests/support/fake-voices.mjs`): a provider's request or response format changes in the
   server and in its fake together. `tests/mcp-voice-bake-off.test.mjs` narrates one excerpt with several voices of several providers, as the Grilling's voice step does.
   Piper, the earlier offline voice, is retired: `narrate` refuses it with the reason `retired` and the tool no longer lists it (`tests/mcp-narrate-retired.test.mjs`); a Kit that still names it stays valid, and `estado` reports it as `vozAposentada` on the Projeto (`tests/projeto-narrado.test.mjs`). Its install is gone too: the Preparação's `voz` step uninstalls the engine from the private Python and deletes its voice and its half-downloaded files from the plugin data folder, once the free voice is installed (`tests/preparar.test.mjs`, in `sh` and, through `powershell.exe`, in PowerShell). A Mac is the exception until the free voice has been run on one: `MAC_KEEPS_PIPER` in `kit.mjs` keeps `piper` a live provider there (`mcp/piper-voice.mjs`, `tests/mcp-narrate-piper-mac.test.mjs`), `estado` does not flag it, and the shell `voz` step installs and keeps Piper's engine and voice (`local-voice` source) on Darwin (`tests/preparar.test.mjs`). ADR [0013](adr/0013-free-offline-voice-is-kokoro-on-onnxruntime.md) records why the free voice is Kokoro.
   The free voice (provider `kokoro`, voice `pm_alex`) is tested with a stand-in Python and a stand-in `phonemize` in a temporary plugin data folder (`tests/support/kokoro-voice.mjs`, `tests/mcp-narrate-kokoro.test.mjs`): the stand-ins log every run, so the tests see the chunks the phonemizer is given, the one load of the model and the one run that asks for the espeak files in each call, the thread count (the physical cores, `inferenceThreadsOf` in `hardware.mjs`, tested on stand-in computers in `tests/hardware.test.mjs`), the environment (no key, `PYTHONUTF8=1`) and the silence between chunks; a test started with `tests/support/pretend-windows.mjs` shows the `Scripts` layout. The numbers it writes in words are tested through `narrate` in `tests/mcp-narrate-kokoro-numbers.test.mjs`: a table of what the stand-in phonemizer is given for each form, a table of what stays in digits and is listed in `numbersLeftAsDigits`, and a paid provider's fake endpoint that receives the digits unchanged; `tests/narracao-numeros.test.mjs` shows that the Narração check accepts what the speech model writes when the free voice reads those forms. Two tests use the real voice: one narrates the bake-off's script with its digits (`tests/support/bake-off-script.mjs`), has the speech model hear it and requires a word error rate of at most 0.07; the other narrates it stretch by stretch through the CLI, aligns and locks it with every word timed. Both skip with their reason unless `ESTUDIO_DADOS` and `ESTUDIO_MODELOS` hold a data folder where `instalar.sh voz` ran (`node scripts/test-env.mjs run -- …` sets both on a prepared test environment). The voice's synthesis is `plugin/estudio/scripts/sintetizar-kokoro.py` (numpy and onnxruntime only), which `falar` runs as one process for each `narrate` call: it loads the model once, then answers each line of phonemes on its input with a frame on its output (a status and a byte count as two little-endian 32-bit integers, then the PCM; status 3 is "nothing to say" and 4 is "too many phonemes", which leave the process running). `plugin/estudio/mcp/kokoro-runner.mjs` owns that process (the timeout runs for each line, and a process that dies answers a plain refusal), `plugin/estudio/mcp/kokoro-voice.mjs` cuts the text, runs `phonemize` as a separate process for each chunk and joins the chunks, and `narration.mjs` opens the voice's speaker before the first chunk and closes it after the last, whatever happens in between.
   `tests/mcp-generate-image.test.mjs` does the same for the image tool, with a fake Gemini endpoint (`tests/support/fake-images.mjs`), and `tests/mcp-generate-thumbnails.test.mjs` for the thumbnail tool against the same fake.
   `tests/mcp-review-video.test.mjs` tests the second opinion against a fake Gemini Files and Interactions endpoint (`tests/support/fake-review.mjs`) and a stand-in `agy` program put first on the server's `PATH` (`standInAgy`, `withoutAgy`): every session of that file and of `tests/segunda-opiniao.test.mjs` sets its own `PATH`, so a signed-in Antigravity CLI on the maintainer's machine never runs inside them. One test runs the real `agy` on the pilot render of a verify-estudio run; it runs only with `ESTUDIO_TESTE_REDE=1` and skips with its reason without it, when `agy` is not signed in or the render is absent; it takes about five minutes.
   `tests/mcp-narrate-stretch.test.mjs` narrates a Vídeo's stretches through the server and the CLI together and re-narrates one against a fake provider.
   `tests/mcp-narrate-pendentes.test.mjs` is the [one-call Narração](#narrating-every-pending-stretch-in-one-call) over stdio: `narrate` with `pendentes` narrates the list `narracao` wrote against a fake provider and the free voice's stand-ins, refuses a locked folder, stops on a failure with the earlier files kept and goes on from the stretch that failed.

A Narrado Vídeo's script and sources are two files of its folder: `roteiro.md` and `dossie.json` (the Dossiê de fontes; its fields are in the
[novo-video skill](../plugin/estudio/skills/novo-video/SKILL.md)). `estudio.mjs dossie` checks them, `aprovar-roteiro` moves the Vídeo from Roteiro to Narração,
and `tests/dossie.test.mjs` drives both with fixture Estúdio folders.

A Narrado Vídeo's Narração is four commands over the `narracao/` folder of its Vídeo folder: `narracao` cuts the approved script into stretches of at most 700 characters, a longer sentence at a clause or at a word, and writes `pendentes.json`, the stretches not narrated yet (`trecho-001.wav`, `trecho-002.wav`…, one per stretch, written by the server's `narrate`, which writes the audio alone and answers without word timings, one call for all of them with `pendentes` or one for a stretch narrated again), `montar-narracao` joins them into `narracao.wav`, with a pause before each stretch sized by its `pausaAntes` (sentence, paragraph or chapter) less the silence the neighbouring files already have at their edges, and writes `trechos.json` (each stretch's start, end, text and file fingerprint), `alinhar-narracao` has `transcrever.py` hear the joined `narracao.wav` on a first alignment and cuts its words at the stretches' starts, keeps what it heard in `fala/` under each stretch file's fingerprint and the Kit's language, and later hears only the stretches narrated again, each cut from `narracao.wav` with up to 10 s on each side and keeping the words that start within it, in one run of the speech model (the extra files go to `transcrever.py` as `--outro-video <video> <folder>` pairs), and matches the words, moved to each stretch's start, to the script word by word (`alinhamento.json`), and `aprovar-narracao` locks it: it writes `transcricao/palavras.json` and `narracao.json` and moves the Vídeo to Planejamento. Replacing a stretch is narrating its file again and joining again; after the lock every one of them refuses with `narracao-locked`, and the server's `narrate` refuses the folder with `locked`. The one way back is `reabrir-trechos` with her words and the ids of the stretches to narrate again (`narracao-reabertura.mjs`): it keeps the locked files in `narracao/anterior/` and writes `reabertura.json`, `narrate` then takes only those stretch files, `montar-narracao` fits each new take into its old place on the locked audio so no other stretch moves (`trecho-longo` when it does not fit), `aprovar-narracao` relocks in the same Status with a `correcoes` history, and `desfazer-reabertura` restores the lock byte for byte; `tests/narracao-reabertura.test.mjs` covers it. `tests/narracao.test.mjs` drives the four as processes with a stand-in Python that answers `transcrever.py` with known words for the joined file and each stretch file and records which files each run heard.

Every render of a Vídeo is answered by one command, `comandos-de-render` (`plugin/estudio/scripts/lib/render-comandos.mjs`): asked with a JSON request (`composicao` of a Gravado edit, `quadros` for stills, `versao` for a Gravado version, `partes` for the parts of a Narrado Vídeo, `entrega` for the Kit's Formatos and overlay), it answers one `comando` for the whole request, which runs the [render driver](#the-render-driver), and `arquivos`, the files it makes (the stills, then the parts, the version or the Entrega's files; the files it copies come first). The answer says what the batch holds without a `comando` of its own for each item: `versao` (`{formato, arquivo}`), `partes` (`[{n, arquivo}]`), `entrega` (`[{formato, arquivo}]` with `copia`, `motivo` and `mudou` where they apply) and `sobreposicao` (`{arquivo}`). A request for stills alone answers neither `aceleracao` nor `concorrencia`; a request that renders answers `aceleracao` (the flag it chose and why), the video bitrate (8M, in the batch's `codificacao`) and `concorrencia`, the concurrency sized by the computer when it answers (the smaller of a quarter of the logical processors, at least 2 and at most 4, and the free RAM less 1,600 MB over what a tab holds, 900 MB for a Gravado render and 300 MB for a Narrado part, never below 1: [ADR 0019](adr/0019-hardware-profiles-and-sizes-read-at-run-time.md)); the driver reads the computer again when its batch starts and renders with that. Every render goes through rspack, Remotion's faster bundler (a still of the template from 9.8 s to 1.7 s on the reference machine, 2026-12-03), which the driver always uses and so an Estúdio scaffolded earlier gets too. The personas run what it answers and spell no render option themselves. The `comando` of a request with `versao` renders the version and then runs `registrar-render` (the batch's `registro`), which keeps the version's edit fingerprint (`revisao/vNN/impressao-da-edicao.json`: the composition and its code, its props, the Kit, the fonts and the bytes of the assets it draws, with the sha256 of the render it was taken for); the `entrega` entry of the Kit's own Formato is then a copy (`copia`, and the batch's `copias` holds the version's render to copy) when her decision on the latest version was `aprovar` and the fingerprint still matches, else a render with its `motivo` (`approved-with-adjustments`, `edit-changed` with `mudou`, `no-version-render`, `no-fingerprint`, `render-changed`). The computer is read by `plugin/estudio/scripts/lib/hardware.mjs` (logical processors, physical cores, free RAM, free VRAM; per platform in the ADR), and a test stands in for any computer with `ESTUDIO_PROCESSADORES`, `ESTUDIO_PHYSICAL_CORES`, `ESTUDIO_FREE_RAM_MB` and `ESTUDIO_FREE_VRAM_MB` (`none` for no card), which win over what is measured; `tests/hardware.test.mjs` drives the module with a stand-in host for Linux, macOS and Windows, and `tests/render-comandos.test.mjs` drives it with the stand-in Remotion of `tests/support/remotion-stand-in.mjs`, `tests/entrega-gravado.test.mjs` drives the copy and every change that makes it render again, and the real-render tests (`tests/edicao.test.mjs`, `tests/render-narrado.test.mjs`, `tests/curto-render.test.mjs`) run the commands it answers.

A Narrado Vídeo is built on its Narração, and its picture is rendered in parts. `plano` checks its shot list against the locked Narração (`plano-narrado.mjs`: every shot on a word of it, the shots end to end from 0 to its last second, the template's shots per minute, archive first and AI second), `mixar-audio` pre-mixes the Narração and the music bed into `construcao/audio.wav` at the Kit's target loudness, `partes-do-render "<projeto>" "<vídeo>" "<ffmpeg>" "<ffprobe>" ['<json>']` plans the muted parts the template's `NarradoLongo` composition is rendered in (9000 frames each, or `quadrosPorParte`), refuses a shot with no file or no record in the Registro de licenças, refuses `modelo-desatualizado` when the Estúdio's `src/_shared` differs from the plugin's (`atualizar-modelo` copies the newer files, `plugin/estudio/scripts/lib/modelo.mjs`, `tests/modelo.test.mjs`), and draws a render copy of each photo that a copy at twice the frame's long side would shrink by at least 10% (`plugin/estudio/scripts/lib/fotos-de-render.mjs`: a copy 3840 px on its long side, so photos from 4267 px up, enlarged when the photo's shape or the shot's `zoom` in `construcao/enquadramento.json` needs more to keep the detail of the deepest zoom, which is the template's `KEN_BURNS_DRIFT` plus `KEN_BURNS_ZOOM`; the EXIF orientation is applied; JPEG stays JPEG at quality 2, anything else becomes PNG), once per file, in `construcao/fotos/<sha256 prefix>-<width>x<height>.<ext>`: the original, its hash and its licence entry are never touched, a copy no plan needs is deleted, and `construcao/props-do-render.json` holds the props (the Plano's shots with the copies' `ativo`) that `comandos-de-render` passes to every part and still instead of the inline props, so an Estúdio scaffolded earlier draws the copies too. A photo replaced after the plan makes the plan `stale-partes`, and a still asked for with props of its own, or while no plan is current, is drawn from the originals. `tests/fotos-de-render.test.mjs` plans fixture Vídeos with 24 MP photos, compares a still at the deepest zoom drawn from the copy with one drawn from the original (PSNR at least 38 dB, measured 39.8 dB; a 2112 px copy gives 32.8 dB) and renders parts from a copy, and `juntar-render` joins the parts with `-c copy` and muxes the mixed audio in one ffmpeg command (no picture-only file in between) and deletes the result when a frame is off the 30 fps clock or the audio is more than a frame from the picture. `qc` and `entregar` hold a Narrado render against the Narração and the Kit target instead of a Master. `tests/plano-narrado.test.mjs`, `tests/audio-narrado.test.mjs` and `tests/qc-narrado.test.mjs` drive the commands with fixture Estúdios and synthetic ffmpeg files; `tests/narrado-composicao.test.mjs` renders stills of `NarradoLongo` and `tests/render-narrado.test.mjs` renders real chunks, joins them and measures the boundary with ffmpeg as a second instrument (they skip without `node_modules` or ffmpeg, as the other render tests do).

A Narrado topic's three Shorts are Vídeos of their own that name the long one (`videoLongo` in `video.md`, shown by `estado` and `historico`). `novo-curto "<projeto>" "<vídeo longo>" "<curto>" '{"inicio": {"indice", "palavra"}, "fim": {"indice", "palavra"}, "gancho"?}'` (`plugin/estudio/scripts/lib/curto.mjs`) is for a long Vídeo whose Narração is locked and intact: it cuts the stretch from the locked audio (10 ms fades, the cut half way into the silence before and after the words, at most 0.15 s), times its words from 0 (the first word opens the Short), writes the Short's own `narracao/narracao.wav`, `narracao/narracao.json` (the lock) and `transcricao/palavras.json`, keeps the stretch and the long Narração's fingerprint in `narracao/curto.json`, copies the Kit the long Vídeo follows into the Short's `kit.json`, copies the files of the long Plano's shots over the stretch into the Short's folder (adding the Short as a placement of their licence entries), and starts the Short at `Planejamento`, so `plano`, `mixar-audio`, `partes-do-render`, `qc`, `prova` and `entregar` read it as they read any Narrado Vídeo. It refuses a stretch outside the Narração, a stretch that makes a Short shorter than 45 s or longer than 60 s, a long Narração not locked or changed, a Short of a Short, a fourth Short (an `Arquivado` one frees its place) and a hook line (`gancho`) that looks factual without restating a claim of the long Dossiê. With a `gancho` the Short waits at `Planejamento` for its extra narrated line (`narracao/gancho.wav`, written by the server's `narrate`); `montar-curto` has the speech model align the line, joins it before the stretch, checks 45 to 60 s and locks. `partes-do-render` renders a Short with the `NarradoCurto` composition (1080 by 1920; text inside the Área livre, a card's title shrunk to fit it and kept clear of the captions). `tests/curto.test.mjs` drives both commands with fixture Estúdios and a stand-in Python, `tests/curto-render.test.mjs` plans and renders a chunk of a Short, `tests/narrado-curto-composicao.test.mjs` renders stills of `NarradoCurto` and measures where the text lands, and `tests/prova-curto.test.mjs` proves vertical renders of a Short with one known flaw each.

A Narrado Vídeo's Ideia stage is three commands: `ler-outliers` reads the vidIQ data she pasted (or the rows the Diretor read off her Print) from a file and refuses malformed rows, `conferir-temas` flags topics the channel history already covers, and `escolher-tema` is the topic Gate that moves the Vídeo from Ideia to Pesquisa. `tests/ideia.test.mjs` drives all three as processes; the brainstorm itself is in the [novo-video skill](../plugin/estudio/skills/novo-video/SKILL.md).

A Narrado Projeto's third-party assets are recorded in `licencas.json` (the Registro de licenças) by `registrar-licenca`, `receber-lista-de-arquivo` (a whole concluded Lista de arquivo at once) and `importar-musica`, which refuse a licence that forbids commercial use or lets an asset only be linked and, for a new entry that is not a music track, a licence outside `licencasPermitidas` and an address (`urls.pagina`, `urls.arquivo`, `urlDaLicenca`) outside the `hosts` of its `fonte` (`recordabilityRefusal` in `licencas.mjs` is the one entry point that decides it); `bloco-de-creditos` generates a Vídeo's credits block and `escolher-musica` picks a track of the Projeto's music folder by mood. `plugin/estudio/fontes-de-midia.json` holds the free-licence sources, the closed list of allowed licences, their search order and the music search link; `tests/licencas.test.mjs` drives the commands with fixture Estúdio folders.

A long Narrado Vídeo is delivered with its Folha de publicação: `folha-de-publicacao` writes `entrega/folha-de-publicacao.md` (three titles; the description with the summary, the Dossiê's sources, the credits block and the chapters placed by the locked Narração's word timings; the three thumbnails; the "AI use" reminder) and refuses a claim with no complete source or an asset with no credit; `miniatura` fits a generated image or a treated archive photograph to `entrega/miniatura-<N>.jpg` (1280 by 720, under 2 MB), and the server's `generate_thumbnails` draws up to three text-free variants. `entregar` refuses such a Vídeo with no current sheet (`no-folha`, `stale-folha`) or while a Short that names it in `videoLongo` is not yet delivered (`shorts-not-ready`), and its answer carries the sheet, the thumbnails and each Short with its files and its Texto do post. `tests/folha-de-publicacao.test.mjs`, `tests/miniatura.test.mjs` and `tests/entrega-narrado.test.mjs` drive them with fixture Estúdios (the last two need ffmpeg).

A Narrado Vídeo's money is counted in dollars, apart from the Higgsfield credits: `aprovar-custo` records her approval of the Plano's `custoEstimado`, `gastar-custo` clears and records each payment in the Vídeo's `custo.json`
and stops ~20% over the estimate or at the Kit's ceilings, and `custo` reports the Projeto's month. They share the stop margin and the input checks with the credit commands in `plugin/estudio/scripts/lib/creditos.mjs`;
the dated price table is `plugin/estudio/mcp/prices.mjs`, whose staleness (`lib/precos.mjs`) `estado` and `custo` report. `tests/custo.test.mjs` drives all of it with fixture Estúdio folders.

A render is proved before it is called ready: `estudio.mjs prova` writes the Pacote de provas beside the render (`prova/<render>/pacote.json`, its frames and contact sheet, the frames pulled by the heavy-processor steps of the scheduler of the Prova, two at a time, one below eight logical processors) and `abrir-revisao` and `entregar` refuse a render with no current, passing Pacote. `tests/prova.test.mjs` runs it on renders with one known flaw each (silent track, skipped speech, clipping, a missing scene, a long silence) and stands in only for the speech model with a fake `python`; `tests/prova-narrado.test.mjs` does the same for a Narrado Vídeo (a sentence skipped from the approved script, a shot shown as another shot's still, a shot lost to black, an insert late or early against its word, a voice late against the Narração) and stands in for both recognizers, the speech model (`transcrever.py`) and Vosk (`transcrever-vosk.py`, the second instrument of the sync check); the gate tests of `tests/revisao.test.mjs`, `tests/qc-interno.test.mjs` and `tests/entrega.test.mjs` make a Pacote with the real command and no tools, which leaves every check inconclusive. A Narrado Kit can turn on a second opinion that joins the Pacote: the services server's `review_video` tool has Gemini watch the whole MP4, through a reduced copy when the render is above 1080 px on its short side or above about 2.2 Mbps (`plugin/estudio/mcp/review-copy.mjs`: 1080 px, constant quality with the video capped at 2 Mbps (`h264CappedArgs` in `codificador.mjs`), AAC 128 kbps, NVENC when the card opens and libx264 otherwise, deleted when the review ends; a render the copy would not make lighter, or one ffmpeg cannot measure, goes up as it is, and the answer's `upload` says which; the Pacote still names the original's sha256) (`tests/mcp-review-video.test.mjs` runs it against a fake Gemini endpoint and probes the bytes it receives), and `estudio.mjs segunda-opiniao` records a Claude Crítico's verdict when there is no key (`tests/segunda-opiniao.test.mjs`).

A rendered file is measured once (spec #79): `plugin/estudio/scripts/lib/medidas.mjs` runs one ffprobe read, one picture pass (black and frozen stretches) and one audio pass (integrated loudness and true peak, sample peak, flat factor, silences, and a 16 kHz mono copy of the first audio track that the second listener reads) and keeps the answer in `medidas/<file name>/` beside the file (`medidas.json`, which records the sha256 it was made for, and `<file name without extension>.wav` for a file with a picture and audio). The picture pass of a Narrado render (`qc` and `prova` ask for it, ticket #133) is one ffmpeg decode with a split filter graph that also finds the hard cuts the sync check needs (`select='gt(scene,0.1)'`, kept as `picture.cortes` in `medidas.json`) and draws every frame at 32 by 32 pixels in gray at 30 fps, which `prova` reads to find where a gradual arrival starts (kept gzipped as `cinza.gz`: 6 to 99 KB for 12 s of video against 369 KB raw, the larger for dissolves over a drifting picture); a Gravado render and a Master are measured as before, without them. `qc`, `prova`, `entregar` and `mixar-audio` read those measures; `juntar-render` reads its parts and the joined file's streams through the same module. An entry is read only when its sha256 is the file's current one and its 16 kHz copy still exists (and, when the caller needs the changes of picture, `picture.cortes` and `cinza.gz` are there), so a file with no entry, a changed file and an entry that lost a copy are measured again. A file with no entry of its own is looked up by its sha256 in the stores of its Vídeo (the Vídeo folder and two folder levels down, as the Pacote is): `qc`, `prova` and `entregar` pass the Vídeo folder, and a byte-for-byte copy in another folder, or a twin under another name, takes the stored measures and gets its own `medidas/<its name>/` with its own 16 kHz copy and its own `cinza.gz`, made by copying the files, not by decoding. `tests/medidas.test.mjs` puts a stand-in `ffmpeg` that logs its calls in front of the real one and counts the whole-file reads of a render (a seek such as `-ss` for a frame is not one): `qc`, `prova` and `entregar` on one render read its picture once and its audio once (and so do `qc` and `prova` on a Narrado render whose sync check needs hard cuts and a gradual arrival: `tests/prova-narrado.test.mjs`), the same three again read nothing, a file changed by one byte is read again, a Gravado Master is read once across `qc` runs on different renders, a byte-for-byte copy in another folder of the Vídeo is read by `qc` without a decode (and `tests/entrega-narrado.test.mjs` shows `entregar` on a copied Narrado render calls `ffmpeg` on the copy zero times), a copy changed by one byte is read again in one picture pass and one audio pass, and two identical files with different names in one folder each keep their own 16 kHz copy (`tests/prova-narrado.test.mjs` hears each through its own copy, and proves a byte-identical copy of a proved Narrado render without a read of its picture or its audio).

A Pacote de provas belongs to the bytes it observed (spec #79, ADR 0012): `plugin/estudio/scripts/lib/pacote.mjs` owns its schema, its reading and writing, the merge of the second opinion (the services server's `review_video` and `estudio.mjs segunda-opiniao` both go through it) and its identity, the sha256 of the observed file. `abrir-revisao`, `entregar`, `segunda-opiniao` and `review_video` look for the Pacote beside the file first, then for any Pacote of the same Vídeo whose sha256 is the file's (the Vídeo folder, `revisao/*/` and `entrega/`, two folder levels down), the latest one winning. A byte-for-byte copy of a proved render, the Narrado Entrega, is therefore delivered without a Prova and `entregar` answers `pacotesHerdados`; a copy that differs by one byte is refused as `no-prova` until it is proved. The Críticos' and the Prova's checks read the file's content only: `tests/prova.test.mjs` proves one render under two folders and names and expects the same checks. `tests/entrega-narrado.test.mjs` copies a proved render into `entrega/` (as it is, and with one byte changed) and `tests/segunda-opiniao.test.mjs` records a second opinion through a copy.

A good test drives one of these public entry points and asserts only on observable output (JSON,
files, exit codes), never on prompt wording.

## Conventions the structure check enforces

- **Personas** (`plugin/estudio/agents/*.md`) pin a full model ID (`claude-…`) and an explicit
  `effort`, declare a `tools` allowlist, and declare a display `color` (one of `red`, `blue`,
  `green`, `yellow`, `purple`, `orange`, `pink`, `cyan`). Colors group the Esteira stages: cyan
  ingest and Pré-corte, purple Plano and Quadros de estilo, blue the Remotion build, orange the two
  personas that spend Higgsfield credits, green render and Entrega (and the Pesquisador de arquivo, which searches the archive for the Construção), and one warm color per Crítico
  (red QC técnico, yellow Guardião da marca, pink Revisor de plataforma, orange Verificador de fatos), because the three
  version Críticos run side by side. The Verificador judges the script before any credit is spent, so it shares orange with
  the two credit spenders without ever running beside them. The package must ship the Social media (`agents/social-media.md`) and the Pesquisador de arquivo (`agents/pesquisador-de-arquivo.md`), whose model, effort, tools and color the structure check pins.
- **Skills** (`plugin/estudio/skills/*/SKILL.md`) pin the same way: `model: claude-opus-5-5` and
  `effort: medium`, the spec's setting for the Diretor and the Entrevistador on the main thread.
- **Críticos** (`qc-tecnico`, `guardiao-da-marca`, `revisor-de-plataforma`, `verificador-de-fatos`) hold no editing tool, and no two of them share a color. The package must ship the Verificador de fatos
  (`agents/verificador-de-fatos.md`).
- **Self-contained package**: every relative link resolves inside `plugin/estudio/`; skills call
  scripts through `${CLAUDE_PLUGIN_ROOT}`.
- **Notion is read-only**: only `notion-fetch`, no Notion server, no persona with a Notion tool.
- **No Higgsfield API-key path** (`HF_KEY`, `HF_API_KEY`, `HF_API_SECRET`, `hf_api.py`).
- **No upstream leftovers**: the package never names the upstream `edicoes/`, `guias/` or
  `tools/*.py` paths, `npm run instalar`, or a `ticket #N` marker. It describes the plugin, not
  the repo it was forked from.
- **Delivery render without `--crf`**: no text file of the package passes `--crf` to a render, because it silently disables hardware encoding on a Mac; the bitrate is set instead, and prose names the option as "CRF" without the dashes.
- **Render flags only in the answered commands**: no file of `agents/` or `skills/` (personas, skills, references) spells `--hardware-acceleration`, `--concurrency`, `--video-bitrate` or `--rspack`. They are built in `scripts/lib/render-comandos.mjs` and answered by `estudio.mjs comandos-de-render`, where the hardware flag is the one `estudio.mjs aceleracao` answers (never a fixed `--hardware-acceleration=if-possible`, which fails on Linux and Windows without an NVIDIA card); instructions run what it answers and name an option in words.
- **Remotion attribution and version**: the `description` of `plugin/estudio/template/package.json` says "Built with Remotion" and links https://www.remotion.dev/docs/license/pricing; its Remotion packages and the repo's own share one exact version, 4.0.540 or later (`tests/remotion-pin.test.mjs`). An Estúdio scaffolded before that version keeps its old pins, because `criar` never overwrites her files: `verificar` reports it `outdated`, and the Preparação's `remotion` step (`scripts/alinhar-remotion.mjs`, then `npm install`) updates them (`tests/preparar.test.mjs`).
- **Preparação host list**: every literal https host in `scripts/instalar.sh`, `scripts/instalar.ps1`
  and the `vendor.json` file URLs is in `plugin/estudio/hosts.json`, and no Hugging Face host is: the speech model, the free offline voice and the second listener's model are mirrored on this repository's GitHub Releases, and the package hosts (`pypi.org`, `files.pythonhosted.org`) carry a measurement from installing the free voice's runtime and `vosk` (`tests/plugin-structure.test.mjs`).
  The Diretor hands that list to the Criadora when a download is blocked by her cloud workspace. The hosts yt-dlp reaches to download a reference video (`www.youtube.com`, `*.googlevideo.com`) are not literal in the installers: they are listed by hand, each measured with a logging proxy (`tests/plugin-structure.test.mjs`). Every host of `fontes-de-midia.json` (the media sources and the music search page) is in the list too, each probed with a descriptive User-Agent, and the structure check rejects one the list lacks. A source's `hosts` are its API and file hosts and the host of its asset pages (`images.nasa.gov`, `www.pexels.com`, `www.metmuseum.org`, `*.si.edu`), because the licence module accepts an address only on a host of its `fonte`; a page host that answers a script with 403 or 429 is still recorded, with the status as the measurement.
- **Platform reference provenance**: the file must exist, and every rule of `skills/estudio/references/platform-rules.md`
  (a top-level bullet) carries a source label (`[official]`, `[study]` or `[marketing]`), a
  `sourced: YYYY-MM-DD` date and an https URL, and the file links nothing outside the package.
- **Local services server** (`plugin/estudio/mcp/`, ADR 0009): the manifest declares sensitive `userConfig` keys and
  the server that runs a file of `mcp/` on the Preparação's portable Node, `${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node` (no shell, issue #74); each key reaches the server through its `env` only, never its command line; a
  `userConfig` option named like a key (`*_key`, `*_token`, `*_secret`, `*_password`) must be `sensitive`; no key id or
  environment variable name appears in any text file outside `mcp/` and the manifest; every literal host in `mcp/`
  (a templated one such as Azure's regional host as `*.host`) is in `hosts.json`.
- Size cap: 5,000 files and 200 MB.

## Quarterly refresh of the platform reference

The Social media follows the rules in `plugin/estudio/skills/estudio/references/platform-rules.md`
(ADR 0008): bundled, dated, never researched live. Nothing updates it, so refresh it every quarter.
`estudio.mjs estado` reports `referenciaDePlataforma.desatualizada: true` once the file's newest
`sourced:` date is more than 6 months old, so the warning to the Criadora appears before the rules
drift too far, but the refresh itself is yours.

1. Re-check each rule against its URL. Start with the values that move: Instagram's hashtag cap (5),
   YouTube's hashtag threshold (60), TikTok's caption limit (4,000), TikTok's Community Guidelines,
   and the filler-tag list.
2. Change the text of a rule that moved and move its `sourced:` date to the day you re-checked it.
   Leave the date of a rule you did not re-check. Keep each rule's label: a claim is `[official]`
   only when the platform or a named executive said it; counts and lengths from blogs stay
   `[marketing]`.
3. Run `node scripts/check-plugin.mjs .` (it rejects a rule missing its label, date or URL) and the
   full test suite, then bump the plugin version and push.

## Refreshing the price table

The cost ledger prices every voice and image from `plugin/estudio/mcp/prices.mjs`: bundled, dated by
`PRICE_DATE`, never looked up live. `estudio.mjs estado` (`tabelaDePrecos`) and every cost command
(`precos`) report `desatualizada: true` once that date is more than 3 months old, so the Criadora is
told that every estimate is approximate, but the refresh itself is yours.

1. Re-check each list price on its provider's pricing page: Chirp 3 HD, Azure Speech (neural and
   HD), the ElevenLabs API, Gemini text-to-speech (its rate doubles on 2027-01-01, already in the
   table) and the Gemini image sizes.
2. Change the rate in `prices.mjs`, move `PRICE_DATE` to the day you re-checked, and change the
   prices that `tests/mcp-narrate.test.mjs`, `tests/mcp-generate-image.test.mjs` and `tests/mcp-generate-thumbnails.test.mjs` assert.
3. Run those tests and `tests/custo.test.mjs`, then `node scripts/check.mjs`, then bump the plugin
   version and push.

## Language

Conversation with the Criadora and every file she reads are pt-BR; skill bodies, agent prompts,
code, tests, ADRs and the wiki are English; command names are pt-BR (`/estudio:novo-video`).
The template's `_shared/` helpers use English names, keeping only glossary terms and the
component names built from them (`Edicao`, `Kit`, `Formato`, `Gerado`, ...). Each old Portuguese name is still exported as a `@deprecated` alias of its
new name, so a Vídeo composition written before the rename keeps compiling; the aliases go in a later
breaking release (`tests/template-names.test.mjs` guards both halves). The Preparação and
computer-check scripts already use English identifiers, keeping only glossary terms.

## Project knowledge and tracking

- Issues and specs: GitHub issues in `rodrigorjsf/studio` (`gh`), see
  [docs/agents/issue-tracker.md](agents/issue-tracker.md) and
  [docs/agents/triage-labels.md](agents/triage-labels.md).
- Domain docs: one `CONTEXT.md` plus `docs/adr/`, see [docs/agents/domain.md](agents/domain.md).
- The project wiki is `wiki/` (schema `wiki/SCHEMA.md`), maintained with the `llm-wiki` skill;
  immutable sources live in `raw/`.

## Upstream

This repo is a fork of [mackswendhell/studio](https://github.com/mackswendhell/studio) (MIT) and
diverges freely; upstream fixes are ported by hand. What the package carries from upstream and from
other third parties is listed in `plugin/estudio/THIRD_PARTY.md`.
