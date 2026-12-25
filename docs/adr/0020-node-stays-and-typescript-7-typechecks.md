# Node stays the runtime and the language of the studio, and TypeScript 7 typechecks

The performance programme (spec #120) asked where the time of a Vídeo goes and whether the language and the runtime of the studio's own code are part of it. The studio's own code is the CLI (`plugin/estudio/scripts/estudio.mjs` and its modules), the local services server (`plugin/estudio/mcp/`), about 13,000 lines of JavaScript with 103 test files of about 26,000 lines pinning what they do, and the Remotion template. The programme also asked about the one slow tool that is the studio's own choice: the TypeScript compiler that checks the template, which the Motion designer runs on each version and on Ajustes, and which the maintainer measured at about 9 s warm and 43 s cold on 2026-12-06. TypeScript 7, the native compiler, has been generally available since 2026-07-08.

We decided:

- **Node stays.** The CLI, the services server and every Remotion command keep running on the Node the Preparação installs (ADR 0004; 22.23.3 today). No part of the studio is rewritten in Rust, Go or another language, and no part moves to Bun.
- **TypeScript 7.0.2, pinned exactly, in the repo and in the template, for typechecking only.** The done-gate and an Estúdio's `npm run typecheck` both run `tsc --noEmit` from `node_modules/typescript/bin/tsc`, which the new package still provides. Remotion transpiles the compositions with its own bundler (swc and rspack) and never calls `tsc`, so the compiler's version changes what the check says and how fast it says it, never what a render draws. `tests/typescript-pin.test.mjs` keeps the repo's `package.json`, the template's and the installed package on one version, from 7 on. Both `tsconfig.json` files compile unchanged and no source file needed an edit.
- **An Estúdio scaffolded earlier is aligned by the Preparação.** The check that reports `remotion` as `missing` or `outdated` (`pinned_packages_state` in `ferramentas.sh`, `PinnedPackagesState` in `ferramentas.ps1`, called `remotion_state` and `RemotionState` until this change) now reads the installed `typescript` as well as `remotion` and `@remotion/cli`, so an Estúdio on 5.9.3 reads `outdated`. The `remotion` step (`scripts/alinhar-remotion.mjs`) sets `typescript`, with every Remotion package, to the template's versions by editing only those version strings of her `package.json`, says so in one plain line, and runs `npm install`. The step keeps its name: it is the one that installs an Estúdio's dependencies.

What the numbers say, from the maintainer's computer on 2026-12-15, each a median of runs after one that is thrown away (15 on Linux, 5 on the Windows host), on a scaffolded Estúdio with its own `node_modules` (`criar`, then `npm install`). The cold column drops the Estúdio's `node_modules` from the page cache before each run (`fsync`, then `posix_fadvise(DONTNEED)`), which is cold for the operating system but not for the host under it (a call after the drop took 0.03 s longer than a warm one on 7.0.2 and 0.2 s longer on 5.9.3, so the cold column of the Linux rows says little):

| Command | TypeScript 5.9.3, warm / cold | TypeScript 7.0.2, warm / cold | Warm gain |
|---|---|---|---|
| `tsc --noEmit` in an Estúdio, Linux (the WSL2 slice, Node 22.23.3) | 1.92 s / 2.14 s | 0.23 s / 0.26 s | 8.3 times |
| `tsc --noEmit` at the repo root, Linux (also checks the template's `src/`) | 1.89 s / 2.11 s | 0.23 s / 0.26 s | 8.2 times |
| `tsc --noEmit` in an Estúdio, Windows 11 host (Node 24.13.1) | 2.41 s, first call after the install 2.64 s | 0.46 s, first call 0.68 s | 5.2 times |
| `npm run typecheck` in an Estúdio (`tsc` and the guard), Windows 11 host | 3.11 s, first call 3.57 s | 0.83 s, first call 0.83 s | 3.7 times |

- **The old baseline was not reproduced.** The same template, in the temporary folder of the Windows host, typechecked in 2.41 s with 5.9.3, not 9 s, and 3.11 s through `npm run typecheck`. The ratios are the result; the absolute 9 s and 43 s belong to the day and the folder they were taken in. The 43 s is the first call after a restart of the computer, which a running session cannot reproduce: that number was not measured (issue #209, closed as not planned on 2026-12-24).
- **What it is worth in a journey.** The timed Gravado journey of ticket #124 ran the typecheck four times for 11 s of its 26:31, 0.7% of the wall. At the ratios above that is 1.3 to 2.1 s. The programme's other steps are worth more; this one costs a version number.
- **The install grows by about 8 MB.** 5.9.3 is 23 MB; 7.0.2 is a 4 MB package plus one 27 to 28 MB native binary (`@typescript/typescript-linux-x64`, `@typescript/typescript-win32-x64`). The package lists 20 platform binaries as optional dependencies filtered by operating system and processor, so a computer installs one; the Windows host installed only `typescript-win32-x64`. `package-lock.json` holds all 20.

What the numbers say about the runtime, on the same computer, the CLI as it is after the lazy imports of ticket #127, median of 30 calls in turn:

| Program | Empty script or program | `estudio.mjs` usage text | `estudio.mjs estado` |
|---|---|---|---|
| Node 22.23.3 | 25.7 ms | 32.2 ms | 49.9 ms |
| Bun 1.3.14 | 13.4 ms | 24.8 ms | 39.3 ms |
| Go 1.26.0 (an empty program, nothing else) | 2.1 ms | not applicable | not applicable |

- **The CLI is a rounding error of a Vídeo.** In the two timed journeys of ticket #124, taken before the lazy imports, the 38 calls of `estudio.mjs` of the Gravado journey took 10 s of its 26:31 and the 55 calls of the Narrado journey 26 s of its 108:07, together with the work each call does (reading files, a `ffprobe`). Even a call that cost only what an empty Go program costs would save, by arithmetic from the table, at most 38 and 55 times the 47.8 ms between `estado` on Node and the empty program: 1.8 s and 2.6 s. It is an upper bound, because most calls are not as heavy as `estado`. The spec's estimate of up to about 12 s per Vídeo was made on the 125 ms start-up that the lazy imports have since more than halved.
- **What takes the time is not the CLI.** The same journeys put the Remotion renders and stills at 2:28 and 11:48, `qc` and `prova` at 0:21 and 2:16, and the model and orchestration at 80% and 40% of the wall. They are programs the studio runs, or the conversation, and a rewrite of the CLI touches none of them.
- **Bun saves 10.6 ms a call on `estado`** and 7.4 ms on the usage text, which is about 0.4 s and 0.6 s over the 38 and 55 calls of the journeys.

Considered and rejected:

- **A rewrite in Rust or Go.** At most 1.8 to 2.6 s per Vídeo, against rewriting the 13,000 lines and the 26,000 lines of tests that pin them; against shipping a binary per operating system and processor through a git marketplace whose package is capped at 200 MB and 5,000 files and updates by a push (ADR 0005), or building on her computer, where the Preparação has no admin rights to install a toolchain (ADR 0004); and against losing a codebase the maintainer reads and changes with Claude. The measured gain does not pay for any of the three.
- **Bun.** About 0.4 to 0.6 s per Vídeo. Every Remotion command that `comandos-de-render` answers starts the Preparação's Node, the services server starts on `${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node`, and every render test of this repo runs on it; Bun would be a second runtime for the Preparação to download and install in `instalar.sh` and in `instalar.ps1`, and one more version to keep honest, for the CLI alone. Only the CLI's start-up was measured under Bun, not a render.
- **A pre-release of TypeScript.** The registry's `latest` is 7.0.2; `7.1.1-rc` and the `7.2.0-dev` builds are not what an Estúdio should be pinned to.
- **A range instead of an exact pin.** The template pins Remotion exactly and the alignment compares versions for equality; a range would make `outdated` mean nothing.

Costs and what is open:

- The compiler's JavaScript API is not in the `typescript` package any more: `require('typescript')` answers the version. Nothing of the repo or of the template calls it, and in an Estúdio's install the only package that names `typescript` is `cosmiconfig`, in a loader that runs only when a `.ts` configuration file is searched for. A tool that needs the API, such as a codemod, installs its own 5.x.
- Nothing here ran on a Mac. `@typescript/typescript-darwin-arm64` and `-x64` exist and the lockfile holds them; the first `npm ci` of the `macos-15` job after this change is the check, and a red run there is a finding.
- The cold typecheck after a restart of the Windows host, where the programme saw 43 s, is unmeasured (issue #209, closed as not planned). TypeScript 7 loads one native binary where 5.9.3 loads its JavaScript compiler, so the cold number should fall at least as far as the warm one; that is an expectation, not a measurement.
- The constants are one computer's. The ratio, 3.7 to 8 times warm depending on the row, is the part to trust: the first Linux measurement of this ticket, taken while the computer was still busy with a test run, gave 0.35 s and 0.39 s for 7.0.2 and the re-measurement on an idle computer 0.23 s and 0.26 s, so the absolute times move by a third between runs.
