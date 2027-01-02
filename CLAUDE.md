# Estúdio plugin — maintainer guide

This repo is the Claude plugin marketplace that ships one plugin, `estudio`, from `plugin/estudio/`.
The video-director persona lives inside the plugin (`plugin/estudio/skills/estudio/`), not here.

- Talk to the maintainer in pt-BR; write code, comments, commits, issues, ADRs and wiki pages in English.
- Start with [docs/developer-guide.md](docs/developer-guide.md): layout, commands, packaging rules, how to release.
- Vocabulary: [CONTEXT.md](CONTEXT.md). Decisions: [docs/adr/](docs/adr/). User-facing overview: [README.md](README.md); the Criadora is its example persona, not the only user.
- Edit only what ships under `plugin/estudio/`; the package must not reference repo docs outside it.
- In a cloud container, run `node scripts/cloud-setup.mjs` before anything else; what fails there and is not your change: [docs/cloud-container.md](docs/cloud-container.md).
- Before you create or change a document an agent reads (this file, a skill, a persona, a reference, a guide), load `writing-for-agents`, the maintainer's personal skill.
- Reviewing a change: hold it against [CODING_STANDARDS.md](CODING_STANDARDS.md).
- Before a push: `node scripts/check.mjs --quick` (under a minute).
- Before calling work done: what `node scripts/ci-plan.mjs origin/main` asks for is green. `gate=full` is `node scripts/check.mjs` (tests, typecheck, plugin structure, wiki and raw integrity), `gate=quick` is the quick check plus the test files it lists. CI runs the same on the PR.
  A PR that changes a file under `plugin/estudio/` raises `version` in its `plugin.json`, at least the patch: an installed copy updates only when it changes. Any other PR leaves it alone.
  A change confined to `raw/` and `wiki/` is done when `node scripts/check-wiki.mjs .` passes.

## Agent skills

### Issue tracker

Issues live as GitHub issues in `rodrigorjsf/studio` (use the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## LLM wiki

Project knowledge lives in `wiki/` (schema: `wiki/SCHEMA.md`, which wins over the skill's defaults), maintained with the personal `llm-wiki` skill; immutable sources live in `raw/`.

## Applied Learning

When something fails repeatedly, when User has to re-explain, or when a workaround is found for a platform/tool limitation, add a one-line bullet here. Keep each bullet under 15 words. No explanations. Only add things that will save time in future sessions.

- Tickets editing `CLAUDE.md` or deleting root folders: run in main session, not subagents.
- `core.autocrlf=true` here: tests reading repo files must normalize CRLF to LF.
- `npm` broken on the WSL box: run script bodies with `node` directly.
- New `.claude/skills/<name>` is gitignored: add `!.claude/skills/<name>/` to `.gitignore`.
- `agy --mode auto` refused on this account; default mode searches web and writes files.
- Testing marketplace `#ref` pins: `file://` refused; serve the repo via git smart-HTTP locally.
- Desktop account `estudio` plugin shadows local installs: disable it to test a branch.
- Desktop-launched WSL and `powershell.exe` see new AppData folders redirected into Claude's MSIX cache.
