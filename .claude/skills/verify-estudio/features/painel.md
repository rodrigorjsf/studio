# The Painel: a live view of the personas at work

The Painel is a page on the creator's own computer that shows the studio as a small pixel-art video studio: each persona is a character that walks to the area of its stage when it starts, says in one pt-BR sentence what it does, names the Vídeo it is on and shows its result when it ends; the Diretor is there too, and the studio waiting for her stands out. The Diretor offers it once, keeps her answer in the Perfil and, on a yes, opens it by himself at the start of a session. It reads only the hooks of the session, spends no tokens, sends nothing outside the computer and changes nothing the studio does.

## Sub-features

- `painel-oferta` the estudio skill offers the Painel once, after the Perfil exists and before the first long work, only where her browser can reach the computer (`estado` answers `painel.reachable`) and the studio's own Node is there; her answer is recorded with `registrar-painel` as `sim` or `não`, and a `não` is never asked again.
- `painel-abertura` on `sim` the Diretor runs `painel "." "<plugin data folder>"` at the start of a session, always gives her the address, and runs the command's own `abrir` only when no page already watches (`watching`).
- `painel-reporter` the plugin's hooks append what each persona does to the logs of the open Painel and leave at once when no Painel is open for the Estúdio.
- `painel-comparacao` the proof of the journey: each persona of the transcript beside what the Painel showed of it, and the token use with the Painel open and closed, from `scripts/journey-painel.mjs`.

## How to get to it (user POV)

- Answer "sim" when the Diretor offers the Painel (once, after the Perfil); from then on it opens at each session start, and the Diretor gives the link every time.
- Ask "me dá o link do Painel" at any time to get the address of the open Painel again, and say "não quero mais o Painel" (or "quero o Painel de novo") to change the answer.
- Leave the page open beside the conversation while the studio works: it lists each persona with its Vídeo, its sentence and its time, and its title says when she is needed.

## Driving it with verify-estudio

Preconditions:

- The Estúdio and Perfil exist ([estudio-preparacao-perfil.md](./estudio-preparacao-perfil.md)); the computer check lists nothing missing in `missing` (the offer waits while `node` is there).
- The journey has personas to show: two Vídeos at `Roteiro` with a script and a Dossiê, as in [narrado-roteiro-narracao.md](./narrado-roteiro-narracao.md), judged by the `verificador-de-fatos` and the `critico-de-roteiro`.
- A seeded Perfil: `estudio.mjs registrar-painel "<Estúdio>" "sim"` for the run with the Painel open and `"não"` for the run with it closed (a stand-in for her answer to the offer, recorded in `stand-ins.md`).

- **Open run.** `verify-estudio launch <run>`, seed the Estúdio, then start `node scripts/journey-painel.mjs observe <evidence> <plugin data folder>` in the background before the first turn (record its pid; it stands for the page she keeps open and waits for the Painel to appear). The first turn is `/estudio:estudio`: the transcript shows `estudio.mjs painel "." "<plugin data folder>"` answering `open: true` and the address, and `opened.log` holds one line with the opener stand-in and that address. Register the pid in the Painel's `painel.json` (`<plugin data folder>/painel/<key>/`) as well: the server is a detached process of the Diretor's Bash call.
- **The journey.** One message asks for both Críticos on the first Vídeo and one on the second ("o Verificador de fatos e o Crítico de roteiro para o Piloto da estratégia, e só o Crítico de roteiro para o Segundo piloto"), then answers the Verificador's `duvidas`, asks for a flat opening, and asks to approve. Each persona shows in `turns/NN.jsonl` as a `task_started` and a `task_notification` event with its `subagent_type`, its prompt (which names the Vídeo folder) and its last message (its verdict).
- **Evidence.** After the last turn: copy `<plugin data folder>/painel/<key>/sessoes/` and `motivos.jsonl` into `painel/logs/` of the evidence, save the state the address answers at `/<token>/estado` as `painel/estado-final.json`, run `verify-estudio estado <run> final` and `verify-estudio evidence <run>`, then `node scripts/journey-painel.mjs compare <evidence> --markdown`: one row for each persona of the transcript with the Vídeo, the end and the verdict it said, beside the name, Vídeo, end and result the Painel showed and how long after its start it appeared, and the word that names each miss (not shown, wrong persona, wrong Vídeo, wrong end, wrong result, only in the Painel).
- **Stop.** Stop the observer and the Painel's server by the pids recorded (`kill` only while `ps -o args= -p <pid>` still prints what was recorded) before `verify-estudio cleanup <run>`: `cleanup` stops the groups of the turns, and the server left them.
- **Closed run.** Seed `"não"`, drive the same messages and start no observer. The transcript shows no `painel` command, `opened.log` has no line (the file may not exist), and the plugin data folder has no `painel` folder at all: the reporter left at once on every event. `node scripts/journey-painel.mjs results <evidence>` lists the personas and where each Vídeo stood, and `node scripts/journey-painel.mjs tokens open=<run> closed=<run> closed=<run>` totals each run's tokens and says whether the difference between the Painel open and closed is inside the spread of the two closed runs, which is the noise.

## Gotchas

- The Diretor's own choices vary between runs of the same messages (whether it calls the Verificador for the second Vídeo, how many rounds the Críticos need, whether it answers once or each time a persona ends), so two runs never have the same persona list. Compare the first round of the same request, and read the token use against the spread of two runs with the same Painel, never against one run.
- Headless sessions have no `AskUserQuestion`, so the Diretor never waits for her by a question: the Painel shows him waiting for her only for a Vídeo `estado` reports as waiting, or a permission request.
- A `claude -p` process ends with each turn, so the Painel's session ends there too: the Diretor leaves the state between two turns and a persona still running at the end of a turn shows as cut off. An evidence taken between turns is not the end of the journey.
- The Painel's server outlives every turn and `cleanup` does not stop it. Left alone it stops by itself five quiet minutes after the last session, only when no page holds its stream; the observer holds it, so stop both.
- A helper the Diretor starts in the foreground (the web-fetch agent) may never send its start or its stop; the Painel ends it when the call that started it answers `completed`.
- The headless browser of the Remotion template may not be installed (`npx remotion browser ensure`), so a picture of the page is not part of this journey; the stills of the drawing are `docs/painel-stills/`.
