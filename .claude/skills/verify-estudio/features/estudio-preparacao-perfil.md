# First session: computer check, Preparação, Estúdio and Perfil

The first time a creator types `/estudio:estudio` in an empty folder, the Diretor checks the computer, asks one question before downloading anything (the Preparação), offers to turn the folder into her Estúdio, and runs the seven-question Perfil Grilling. Every later session starts with the same check and resumes from `estado`'s `nextStep`.

## Sub-features

- `check` runs `verificar.sh --json` against the plugin data folder before the first reply.
- `preparacao` asks "Posso preparar seu computador para editar vídeos? (~2 GB, ~15 min, grátis)" and, on "sim", runs `instalar.sh <step>` once per missing item.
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

- `verify-estudio launch --fresh` printed a run id (its `plugin-data.txt` reads `fresh: --fresh`) and `verify-estudio doctor <run>` ends `doctor: OK`. Without `--fresh` the plugin data folder is seeded and the Preparação has nothing to do.
- The Estúdio folder (`$WORK`, named `Meu Estúdio` to exercise spaces and accents) is empty and outside any git repo.
- Network to every host of `plugin/estudio/hosts.json` the installer uses (GitHub Releases, nodejs.org or the ffmpeg host, astral.sh, pypi.org, registry.npmjs.org).

- **Check and ask.** Run `verify-estudio turn <run> --new --timeout 900 -- "/estudio:estudio"`. The transcript holds `command-name>/estudio:estudio` and a Bash call to `verificar.sh --json "<CONFIG>/plugins/data/estudio-studio" "."`. The Diretor's text ends with the Preparação question, in plain text (no `AskUserQuestion` exists in a headless session).
- **Preparação.** Run `verify-estudio turn <run> --timeout 3600 -- "sim"` in the background (the harness's own background runner; it takes 10 to 40 minutes on a slow link). The transcript shows one `instalar.sh <step> "<data>" "."` call per missing item, in the skill's order. `verify-estudio doctor <run>` afterwards prints a computer check whose `missing` is empty except `remotion` (`not-an-estudio` until the folder is an Estúdio).
- **Create the Estúdio and answer the Perfil at once.** Run `verify-estudio turn <run> -- "Sim, pode criar o Estúdio aqui. Sobre mim: <quem-sou>; crio <trabalho>; <rotina>; tenho <tempo> por dia para aprovar; nível iniciante; prefiro que você explique mais; autonomia média."`. The Perfil skill harvests answers she already gave; expect one confirmation turn at most. The transcript shows `estudio.mjs criar "."`, the `remotion` installer step (asked again only if she had not said "sim"), and `perfil.md` written.
- **Second view.** Run `verify-estudio estado <run> perfil`. `perfil.present` is `true` with `autonomia: "média"`, and `nextStep.action` is `novo-projeto`.

## Gotchas

- The session's `${CLAUDE_PLUGIN_ROOT}` is the repo's `plugin/estudio` working tree (the marketplace is a directory source), not the copy under `$CONFIG/plugins/cache`. Uncommitted edits there are what the Diretor runs.
- `${CLAUDE_PLUGIN_DATA}` is `$CONFIG/plugins/data/estudio-studio`; it exists, empty, after the first turn.
- Headless sessions do not offer `AskUserQuestion`; the skills fall back to plain-text questions, one at a time for the Perfil. The question UI itself is not exercised by this harness.
- The speech model is about 1.6 GB. On a slow link the `modelo` step times out at 10 minutes and the Diretor reruns it (it resumes). A run that seeds the model files by hand must list that in its stand-ins.
- The `remotion` step runs `npm install` inside the Estúdio folder with the first `node` found; the plugin data folder does not get a private Node when the computer already has one. On 2026-12-01 it succeeded with the box's own `npm` (it fell back to `npm` on `PATH` because the found Node has no bundled `npm-cli.js`).
- Run `20261201-134834`: turns 01 to 03 took 9 s, 6 min and 2 min; the Perfil was harvested from one front-loaded message with no follow-up question.
