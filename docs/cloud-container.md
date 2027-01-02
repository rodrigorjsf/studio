# Working on this repo in a cloud container

For a Claude Code session whose checkout is in Anthropic's cloud (`CLAUDE_CODE_REMOTE=true`).

## First command

```bash
node scripts/cloud-setup.mjs
```

It installs the packages, links the headless browser the container already has to where Remotion looks for it, and turns on the quick check before each push. Done when it prints three lines with no `FAILED`. A second run changes nothing. `tests/cloud-setup.test.mjs` covers it.

Without it, every test that draws with Remotion fails with `Could not download Chrome Headless Shell`: the container's network blocks that download.

## What fails or skips here and is not your change

Measured on `main` on 2027-01-02, 270 files in about 55 minutes:

| Red or skipped here | Why |
|---|---|
| `preparar`, `preparar-parallel`, `verificar-cache` (their output says `rm: command not found`) | This session's `rm` is a guard script, and it breaks when a test builds a `PATH` of its own. Leave the guard alone: `check` on the PR runs the three |
| `verificar-cache`, the two Python probe tests | The container's Python has `onnxruntime` and `numpy` |
| `verify-estudio-doctor`, the test that names every missing tool | The container has an `ffmpeg` of its own |
| Skipped: the speech models, Vosk, the face detector, the voice, the graphics card, `ESTUDIO_TESTE_REDE` | None of them is installed; see below |
| Skipped: a file that cannot be read | The session is `root`, which reads everything |

Any other red test is yours until the same file is red on `main`: `git worktree add --detach /tmp/base origin/main`, link `node_modules` into it and run only that file there.

## What the container does not have

- **The Criadora's computer.** No Estúdio, no Blender, no graphics card, no `agy` and no signed-in browser. Work on those needs a Remote Control session on that computer.
- **The studio's own programs** (`node scripts/test-env.mjs prepare`, about 2 GB). Leave them to the nightly run of the `render` workflow, unless your change is about the speech model or the voice.
- **Hosts outside the allowed list.** A refused host answers `403` from the proxy. Ask for it once, together with every other host the work needs: the free media sources are the `hosts` of `plugin/estudio/fontes-de-midia.json`.
