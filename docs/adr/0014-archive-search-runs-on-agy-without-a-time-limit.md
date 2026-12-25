# Archive search is the Pesquisador de arquivo's, runs on agy without a time limit, and a shot with no free source becomes a card

The first real Narrado Vídeo (27:46, 218 scenes) had 152 `arquivo` shots. The edicao skill left their search to the Diretor, and no persona owned it, so the Diretor split it across three generic subagents. They found 135 files, but under no written rules, with an ad-hoc list the Diretor re-checked by hand before recording licences, and on the Claude usage window, for work that is mostly looking at images. Seventeen shots had no free source, and the skill's only answer was to send each back to the Roteirista as an `ia` shot, a new Plano Gate per shot.

We decided:

- **The Pesquisador de arquivo owns the search.** One persona, whose rules live in `agents/pesquisador-de-arquivo.md`, searches photos and clips for the `arquivo` shots of an approved Plano and answers with a Lista de arquivo: one entry per shot, shaped like the `registrar-licenca` payload, or `nenhum` with every source tried. It never generates images, edits the Plano or records licences.
- **It runs on the Antigravity CLI (`agy`) with Gemini whenever `agy` is ready**, because Gemini reads images well and this spares the Claude window. The services server owns the run as an asynchronous job (start, poll, conclude), with the persona file's body as the prompt, in a temporary folder of its own: `agy` never sees the Vídeo folder, so it cannot touch the Plano or the Registro de licenças.
- **No time limit.** Unlike the second opinion ([0012](0012-every-render-is-watched-and-heard-before-ready.md)), the search ends when `agy` finishes or fails, never on a clock. That is why it is a job polled by the Diretor and not one long tool call.
- **When `agy` is absent, not signed in or offers no Gemini model, the same persona runs as a Claude agent** on the same temporary folder and the same contract. Never a generic subagent.
- **A deterministic check stands between the list and the licences.** Concluding a run checks that every shot is answered, every file exists and decodes, every licence is in the allowed list, every URL belongs to the source it names, and no file answers two shots. Only then are the files moved into the Vídeo. The Diretor still re-reads the licence page of five shots per list, because the check cannot read a licence page.
- **A shot with no free source becomes a card, without a Gate.** The Diretor writes its text from the Narração's words for that shot and lists every such card when her review opens and at the close, for the Criadora to change. An AI image for it is made when she asks for it, or when the preview of the first minute needs another picture there, never because the search found nothing. (Amended 2026-12-25: the Plano's Gate is closed once the build starts, so such a change never goes back to it, and the only approval it can still take is the cost of the image.) When the file came from a different source than the Plano named, the Diretor updates the shot's `fonte` and `busca` with its `ativo`: they record provenance, not editorial content.

Considered and rejected:

- **Generic subagents**, as on the first Vídeo: no rules on file, no checkable answer.
- **The Diretor calling `agy` from a shell.** Simpler, but which instrument runs is then prose in a skill, with no test.
- **A fixed or scaled time limit, as the second opinion has.** A long search would be cut off part-way, and its partial work lost.
- **Sending a shot with no source back to the Roteirista**, as before. One Gate per shot: seventeen on the first Vídeo.

Costs:

- A run lives only as long as the services server: when the Claude session ends, the range in flight is lost and runs again. Each range is concluded on its own, so finished ranges stay.
- `agy` spends the Criadora's Antigravity quota with no cost Gate (it costs no dollars); the fallback spends the Claude window.
- At most three runs at a time, split by contiguous scene ranges, because sources rate-limit automated requests.
- A clip plays from its first frame, so the persona cuts the useful stretch and records the file as modified.

Builds on [0011](0011-narrated-scripts-rest-on-a-source-dossier.md) (a real person appears through a real photograph, never an AI face) and on the second opinion's way of detecting `agy` ([0012](0012-every-render-is-watched-and-heard-before-ready.md)).
