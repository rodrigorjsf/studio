# First session: computer check, Preparação, Estúdio and Perfil

The first time a creator types `/estudio:estudio` in an empty folder, the Diretor checks the computer, asks one question before downloading anything (the Preparação), offers to turn the folder into her Estúdio, and runs the seven-question Perfil Grilling. Every later session starts with the same check and resumes from `estado`'s `nextStep`.

## Sub-features

- `check` runs `verificar.sh --json` against the plugin data folder before the first reply.
- `preparacao` asks "Posso preparar seu computador para editar vídeos? (~2 GB, ~15 min, grátis)" and, on "sim", starts `instalar.sh tudo` once in the background, goes on to the Estúdio, the Perfil and the Projeto while it runs, and reads its output only before a step that needs a tool it prepares; `remotion` runs alone only when `tudo` left it.
- `criar-estudio` asks before running `estudio.mjs criar "."` and never overwrites her files.
- `perfil` asks the seven Perfil questions and writes `perfil.md`; `/estudio:perfil` reopens it.
- `resume` reads `estado` and acts on `nextStep` at the start of every later session.

## How to get to it (user POV)

- Type `/estudio:estudio` in a new, empty folder.
- Type `/estudio:novo-projeto` in that folder: it redirects to `/estudio:estudio` while the folder is not an Estúdio.
- Type `/estudio:perfil` to change an answer later.
- Say "prepara meu computador" after answering "agora não".

## Driving it with verify-estudio

Preconditions:

- `verify-estudio launch --fresh` printed a run id (its `plugin-data.txt` reads `fresh: --fresh`) and `verify-estudio doctor <run>` ends `doctor: OK` (on a fresh run the computer check's `missing` is information, not a failure). Without `--fresh` the plugin data folder is seeded and the Preparação has nothing to do.
- The Estúdio folder (`$WORK`, named `Meu Estúdio` to exercise spaces and accents) is empty and outside any git repo.
- Network to every host of `plugin/estudio/hosts.json` the installer uses (GitHub Releases, nodejs.org or the ffmpeg host, astral.sh, pypi.org, registry.npmjs.org).

- **Check and ask.** Run `verify-estudio turn <run> --new --timeout 900 -- "/estudio:estudio"`. The transcript holds `command-name>/estudio:estudio` and a Bash call to `verificar.sh --json "<CONFIG>/plugins/data/estudio-studio" "."`. The Diretor's text ends with the Preparação question, in plain text (no `AskUserQuestion` exists in a headless session).
- **Preparação.** Run `verify-estudio turn <run> --timeout 3600 -- "sim"` in the background (the harness's own background runner); it ends only after the installer ended (see Gotchas), so to see the Perfil and the Projeto start while the installer runs, send the messages with `verify-estudio stream` instead. The Diretor makes one background Bash call, `sh ".../instalar.sh" tudo "<data>" "."; echo "installer-exit=$?"` (the transcript line reads `Bash [bg]`), tells her in one sentence that her computer is being prepared while they talk, and goes on to the Estúdio and the Perfil. It reads the installer's output only before a step that needs a tool it prepares (the Node when `tools.node` is `null`, the ingest, the template step, the free voice's download, a render) and writes no line of text before the read. The `installer-exit=<code>` line is the only place the installer's real exit code is, because the harness reports the exit code of the last command of the line, which is `echo`'s. When the output has no such line yet, the Diretor writes her one pt-BR sentence that says what she waits for and ends its turn on it, with no tool call after it and no command that waits; the harness's notice wakes it when the installer ends, and it reads the output again and goes on from the step it was about to run. The one wait command left is the Node's, a `timeout 90` loop on a line that starts `Node: ` or `installer-exit=`, when `tools.node` is `null`. It runs `remotion` alone only when `tudo` left it. The step's `"sim"` turn therefore no longer ends with the computer prepared. `node scripts/journey-installer-overlap.mjs <evidence>` reads the installer's times, the conversation steps that started before it ended, and whether the first `ingerir` started after it ended. `verify-estudio doctor <run>` afterwards prints a computer check whose `missing` is empty once the installer ended with `installer-exit=0`; `remotion` reads `not-an-estudio` until the folder is an Estúdio.
- **Create the Estúdio and answer the Perfil at once.** Run `verify-estudio turn <run> -- "Sim, pode criar o Estúdio aqui. Sobre mim: <quem-sou>; crio <trabalho>; <rotina>; tenho <tempo> por dia para aprovar; nível iniciante; prefiro que você explique mais; autonomia média."`. The Perfil skill harvests answers she already gave; expect one confirmation turn at most. The transcript shows `estudio.mjs criar "."`, the `remotion` installer step (asked again only if she had not said "sim"), and `perfil.md` written.
- **Second view.** Run `verify-estudio estado <run> perfil`. `perfil.present` is `true` with `autonomia: "média"`, and `nextStep.action` is `novo-projeto`.

## Gotchas

- The session's `${CLAUDE_PLUGIN_ROOT}` is the repo's `plugin/estudio` working tree (the marketplace is a directory source), not the copy under `$CONFIG/plugins/cache`. Uncommitted edits there are what the Diretor runs.
- `${CLAUDE_PLUGIN_DATA}` is `$CONFIG/plugins/data/estudio-studio`; it exists, empty, after the first turn.
- Headless sessions do not offer `AskUserQuestion`; the skills fall back to plain-text questions, one at a time for the Perfil. The question UI itself is not exercised by this harness.
- A print process does not exit while a background command runs, so `verify-estudio turn <run> -- "sim"` blocks until the installer ended and the creator's next message can only follow it. `verify-estudio stream <run> <inbox>` (SKILL.md, "Messages while a background command runs") keeps one session open and sends each message file when the Diretor ends its turn: drop `01.txt` with the Estúdio's and the Perfil's answers, `02.txt` with `sim`, then the Projeto's message while the installer runs. `END.txt` closes stdin, but the session ends only when the Diretor's own work and every persona it started ended: run `t217-first` went on from the ingest to the Plano, two Críticos and the Diretor de arte, about USD 2 of session cost, until `cleanup` killed the run's groups. A journey that stops at the ingest runs `verify-estudio evidence <run>` and then `verify-estudio cleanup <run>` itself.
- `launch --fresh` cannot complete a first session without stand-ins while BtbN's `latest` ffmpeg release answers 404 and the face detector's Release is unpublished (#215): `tudo` ends `installer-exit=1` and `missing` is not empty afterwards. Copy `runtime/ffmpeg` and `modelos/rosto` from the prepared test folder into the run's plugin data folder and list it in `stand-ins.md`, as runs `t143-first` and `t143-success` did.
- The speech model is about 1.6 GB. On a slow link the `modelo` step times out at 10 minutes and the Diretor reruns it (it resumes). A run that seeds the model files by hand must list that in its stand-ins.
- The `remotion` step runs `npm install` inside the Estúdio folder with the first `node` found; the plugin data folder does not get a private Node when the computer already has one. On 2026-12-01 it succeeded with the box's own `npm` (it fell back to `npm` on `PATH` because the found Node has no bundled `npm-cli.js`).
- Run `20261201-134834`: turns 01 to 03 took 9 s, 6 min and 2 min; the Perfil was harvested from one front-loaded message with no follow-up question.
