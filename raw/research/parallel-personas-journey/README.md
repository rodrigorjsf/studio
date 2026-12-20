# Parallel personas journey

A Narrado Vídeo of 25 s driven from its approved Plano to its first version through the real plugin with `verify-estudio`, to show which steps run at the same time, how long each takes and how much waiting that saves. Measured on 2026-12-20 on the maintainer's computer, for spec #175, ticket #189.

- [report.md](report.md) holds the headline numbers, the steps of each run, what is not proved, the limits of the estimate, the findings and the stand-ins.
- [t189-a.json](t189-a.json) is the first run, from an approved Plano with the real archive search, as `node scripts/journey-parallel-steps.mjs <run folder>` prints it.
- [t189-b.json](t189-b.json) is the second run, stopped after 4 minutes, in which the Shorts did not start.
- [t189-c.json](t189-c.json) is the third run, in which the Shorts started only when the creator asked why they had not.
- [t189-d.json](t189-d.json) is the fourth run, with the Shorts and the thumbnails made during the build.

The evidence the tables come from (the turns, the session and persona transcripts, the Estúdios, the stand-ins of each run) stays in `.git/verify-estudio/runs/` of the checkout that ran it, never in git: runs `t189-a`, `t189-b`, `t189-c` and `t189-d`.
