# Two hardware profiles, and every size is read from the computer when it is needed

The studio runs on computers it does not choose. The maintainer's has 8 cores, 16 threads, 16 GB of RAM and an NVIDIA RTX 3060; a Criadora may have 4 cores, 8 threads, 8 GB and integrated graphics, or an 8 GB Apple Silicon Mac. Remotion's `--concurrency`, the number of browser tabs that draw frames at once, was a quarter of the logical processors, at least 2 and at most 4, whatever memory was free. A version render of the Gravado benchmark Vídeo held 2.4 GB at one tab and 5.1 GB at four with the software encoder (measured 2026-12-15, below), so on an 8 GB computer with a browser open the rule could ask for more than was free, and nothing in it knew. The performance programme (spec #120) needs one reference for "fast enough" and "must not fail", and one place that measures the computer.

We decided:

- **Two profiles.** The **floor** profile is 4 cores and 8 threads, 8 GB of RAM and no NVIDIA card (integrated graphics, or an 8 GB Apple Silicon Mac): every step must finish on it without the computer running out of memory, slower is accepted. The **target** profile is 8 cores and 16 threads, 16 GB and an NVIDIA card with 8 GB of VRAM or more: gains are measured there. No size, count or batch is a constant of a profile: it is computed from what the computer reports when the step runs.
- **One module measures the computer.** `plugin/estudio/scripts/lib/hardware.mjs` answers four numbers, each read when asked: the logical processors the program may run on, the physical cores, the free RAM and the free VRAM. On Linux it reads `/proc/cpuinfo` (distinct physical id and core id pairs), `/proc/meminfo` (`MemAvailable`) and `nvidia-smi`; on macOS `sysctl -n hw.physicalcpu` and `vm_stat` (free and inactive pages at the page size it prints), and it looks for no NVIDIA card; on Windows PowerShell's `Win32_Processor` cores, the operating system's available memory and `nvidia-smi`. A measure that cannot be read answers `null` (physical cores and VRAM) or, for RAM, what the operating system reports free. `CUDA_VISIBLE_DEVICES=-1` is no card. A test states each measure with an environment variable, which wins over the computer and is ignored when it is not a count: `ESTUDIO_PROCESSADORES`, `ESTUDIO_PHYSICAL_CORES`, `ESTUDIO_FREE_RAM_MB` and `ESTUDIO_FREE_VRAM_MB` (`none` states a computer with no card).
- **The render concurrency is the smaller of two terms, never below 1.** The processor term is a quarter of the logical processors, at least 2 and at most 4. The RAM term is the free RAM minus 1,600 MB for the render's own processes, divided by what a tab holds, rounded down: 900 MB for a Gravado render, which decodes her Master, and 300 MB for a part of a Narrado Vídeo, which draws pictures. `comandos-de-render` answers the result as `--concurrency` and `concorrencia`.
- **No macOS-only branch ships without a green run on the `macos-15` runner.** The maintainer has no Mac; the job that runs the real-tool tests and the benchmark in floor mode is spec #120's ticket #123, and a change with a branch that only a Mac takes waits for it.

What the numbers say, from the benchmark's own commands on a quiet computer (the maintainer's, inside WSL2: 6 physical cores shown as 12 threads, 7.9 GB, RTX 3060; one run each, the version render of the 60 s Gravado Master at 1080 by 1920; RAM is the peak sum of the resident sizes of the render's process tree, an upper bound where processes share pages):

| Tabs | NVENC: wall | CPU time | peak RAM | libx264: wall | CPU time | peak RAM |
|---|---|---|---|---|---|---|
| 1 | | | | 110.3 s | 164.9 s | 2,450 MB |
| 2 | 80.8 s | 136.1 s | 2,350 MB | 82.0 s | 205.7 s | 2,943 MB |
| 3 | 64.8 s | 170.8 s | 3,092 MB | 66.6 s | 249.6 s | 3,701 MB |
| 4 | 64.8 s and 64.5 s | 220.2 s and 218.6 s | 4,158 and 4,303 MB | 67.0 s | 306.5 s | 5,087 MB |
| 5 | 67.5 s | 275.8 s | 5,337 MB | | | |
| 6 | 72.2 s | 322.2 s | 4,908 MB | | | |

The wall time of a version stops improving at three tabs, a quarter of the 12 threads, and more tabs only add CPU time and memory: four tabs took the same time as three for 29% more CPU, and six took 11% longer than four for 46% more. So the processor term stays what it was, and the memory line, 1,600 MB plus 900 MB per tab, is drawn above every measured peak, software encoder included (the floor profile has no NVENC).

The three 1920 by 1080 parts of the benchmark's Narrado Vídeo (180 frames each, rendered one after another, same computer, quiet):

| Tabs | NVENC: wall | peak RAM | libx264: wall | peak RAM |
|---|---|---|---|---|
| 1 | 38.6 s | 1,209 MB | 38.0 s | 1,812 MB |
| 2 | 22.7 s | 1,476 MB | 22.1 s | 2,057 MB |
| 3 | 17.5 s | 1,703 MB | 17.0 s | 2,314 MB |
| 4 | 15.1 s | 1,967 MB | 14.6 s | 2,573 MB |

A part holds about 255 MB a tab, against about 800 for a version, so it gets its own line, 1,600 MB plus 300 MB per tab, above every peak of the table. With the version's 900 MB a floor computer with 2.5 GB free would have rendered the parts one tab at a time, 38 s where the same RAM allows three tabs and 17 s.

On a floor profile computer the rule answers 2 tabs at 3,400 MB free or more for a version and 1 below it, and 2 tabs at 2,200 MB free or more for the parts of a Narrado Vídeo. A computer with almost no free RAM still renders, one tab at a time: a render cannot run on fewer. On the target profile it answers 4, as the old rule did, as long as 5,200 MB are free for a version and 2,800 MB for the parts: the command is the same as before, so a before and after there is the same measurement. The benchmark of the maintainer's WSL2 slice (12 threads, 7.9 GB, 6.9 GB free) answered 3 tabs under both rules and measured the same version render (67.5 s before, 68.1 s after) and the same Narrado parts (17.6 s and 17.5 s); with 2.5 GB free stated, the new rule answered 1 tab for the version, 1.9 GB of peak RAM where the old rule's 3 tabs held 3.0 GB, in 110 s against 67 s, and 3 tabs for the parts, unchanged at 17.5 s.

Considered and rejected:

- **A table of sizes per profile.** It would be wrong on a 16 GB computer with a video editor open and on an 8 GB one with nothing running; the two profiles say what must hold, not what to run.
- **Total RAM instead of free RAM.** It would size a render for 16 GB on a computer whose other programs already hold 13 of them.
- **Remotion's own default, half the logical processors up to 8.** It asks for 6 tabs on the 12-thread slice, which measured slower than 4 and heavier, and it ignores memory.
- **More than a quarter of the processors, or a ceiling above 4.** Nothing measured here gains from it. The target profile's 16 threads give 4 either way. A computer above 16 threads, or one without hyperthreading, is not measured, and the ceiling stays where it was until a benchmark on one shows a gain.

Costs and what is open:

- The constants come from one computer and the two compositions of its benchmark. They are the maintainer's to revisit with `scripts/bench.mjs` whenever a profile is measured; the sweep that produced them is `render-da-versao` and `narrado-partes` at different `--concurrency` values.
- The size is read when `comandos-de-render` answers and again when the render driver starts its batch (ticket #132, `render-concurrency.mjs`): the answer reports the first, and the driver renders with the second, so a computer that filled its RAM in between renders with what it has left.
- A computer without hyperthreading, such as an Apple Silicon Mac (8 logical processors are 8 cores), gets a quarter of its cores. The `macos-15` run is the first measurement that can say whether that is too few. The sweeps on the target profile's own host, on a computer without hyperthreading and above 16 threads are issue #202.
- The free VRAM has no reader yet: the batched speech model (spec #120, ticket #135) sizes its batch from it. The physical cores and the free RAM already size the maintainer's test runner (`scripts/test-each.mjs`, ticket #126): light test files run in parallel on the cores minus one, and render test files run as many at a time as 5,200 MB of free RAM and four cores each allow, which is the memory line of a version render at four tabs. The free voice (ticket #137) sets its threads from the physical cores.
