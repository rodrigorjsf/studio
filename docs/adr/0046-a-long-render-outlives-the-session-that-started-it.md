# A long render outlives the session that started it, and its record says how it ended

Six times in December a render on the maintainer's computer stopped with the session that had started it: the session was closed, reached its plan limit or timed out, and the next one found a half-drawn folder and no word of what had happened. Hours passed before anyone looked. A render of parts already goes on from the frame where it stopped, so what was missing was that nothing outlived the session and nothing said how it ended.

We decided:

- **A Trabalho.** `iniciar-trabalho` starts a render (`comandos-de-render` with parts, a version or the Entrega) or an animation (`animar`) in a process of its own and answers at once. A keeper (`scripts/trabalho.mjs`) runs the command, writes what it prints to files and marks the end.
- **Dead is never read as running.** The record keeps the keeper's process and when it started. `trabalhos` and `estado` look for that process: a record with no end and no process is `parou`, which is what a restart, a sleep or a closed window leaves.
- **Whoever started it follows it, or leaves a check.** `trabalhos` with an `id` waits up to 570 s and answers how it ended. A session that may end first schedules a check for when the last one of that kind took, plus a tenth.
- **One at a time.** A second render in the same Estúdio is refused `render-running`, with the one that is there.
- **Stills, the Prévia and an animation's rehearsal stay as they were.** They take seconds or a few minutes.

Considered and rejected:

- **The harness's own background commands.** They end with the session, which is the failure this fixes.
- **A service or a scheduler of the system** (systemd, the Windows Task Scheduler). It survives a restart too, but it installs something on the person's computer and differs on each platform; a restart is read as `parou` and the same request goes on from where it was.

Costs:

- The person can close everything and still have a render using the computer. `estado` lists it and `parar-trabalho` stops it and everything it opened.
- Windows was not measured: the tests run on Linux, and the detached process follows Node's documentation there.
