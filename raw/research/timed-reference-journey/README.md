# Timed reference journey

One Gravado Vídeo and one Narrado Vídeo driven end to end through the real plugin with `verify-estudio` (a headless Claude Code session, one `claude -p` turn per creator message), timed per phase and split into model and orchestration time and command time, with the tool calls and model turns of each phase. It sizes how much of a Vídeo is the conversation, for the performance programme (spec #120, ticket #124). Measured on 2026-12-15 at commit `b2811b4`.

- [report.md](report.md) holds the headline numbers, how they were measured, the phase, persona and command tables of both journeys, and the stand-ins and deviations of the runs.
- [gravado.json](gravado.json) is the Gravado journey's table as `node scripts/journey-timing.mjs <run folder> --kind gravado` prints it.
- [narrado.json](narrado.json) is the Narrado journey's table, from the same command with `--kind narrado`.

The evidence the tables come from (the turns, the session and persona transcripts, the Estúdios) stays in `.git/verify-estudio/runs/` of the checkout that ran it, never in git: runs `t124-gravado-b` (Gravado), `t124-narrado` (Narrado) and the discarded first attempt `t124-gravado`.
