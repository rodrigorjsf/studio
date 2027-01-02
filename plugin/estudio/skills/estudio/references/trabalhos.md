# Trabalho: a long render that outlives the session

A render started in the foreground or in the background of a session dies with that session, and nobody is told. A **Trabalho** runs on its own: closing the session leaves it drawing, and its record says how it ended. Every full render (`partes`, `versao`, `entrega` with something to render) and every draft and clip of an animation is a Trabalho. Stills, the preview of the first minute and a rehearsal take seconds or a few minutes: run their `comando` as it is.

## Start it

```bash
"<node>" "<plugin>/scripts/estudio.mjs" iniciar-trabalho "<estudio>" '{"tipo": "render", "projeto": "<projeto>", "video": "<nome do vídeo>", "pedido": {"partes": true}}'
"<node>" "<plugin>/scripts/estudio.mjs" iniciar-trabalho "<estudio>" '{"tipo": "animar", "projeto": "<projeto>", "video": "<nome do vídeo>", "ffmpeg": "<ffmpeg>", "ffprobe": "<ffprobe>", "pedido": {"cenas": [12], "rascunho": true}}'
```

`pedido` is what `comandos-de-render` or `animar` takes. The answer comes at once: `id`, `arquivos` (a render's files, in order), `pasta` and `minutosDoUltimo`, how long the last one of the same `tipo` took (`null` for the first). What the render itself would refuse is refused here with the same `reason`, and nothing starts; an animation's refusal comes as its end (`falhou`, with the reason in `saida`). `render-running` names the one that is running: wait for it. `did-not-start`: read `pasta` and report it.

## Follow it to its end

```bash
"<node>" "<plugin>/scripts/estudio.mjs" trabalhos "<estudio>" '{"id": "<id>", "esperarSegundos": 540}'
```

It answers when the Trabalho ends, or after that many seconds (give the tool ten minutes). Ask again while `estado` is `rodando`. Your work on a render is done only on one of the others:

| `estado` | What it means, and what you do |
|---|---|
| `terminou` | It is all drawn. `saida` holds the end of its answer: the JSON lines of the render, or the whole answer of `animar`. |
| `falhou` | `saida` and `erros` say where. Report the `falha` line or the `reason` word for word. |
| `parou` | Its process ended with no mark: the computer restarted, slept or closed it. Start the same request again: it goes on from the file, or the frame, where it was. |
| `cancelado` | Somebody stopped it with `parar-trabalho`. |

With no request, `trabalhos "<estudio>"` lists the last ones. `estado` shows in `trabalhos` the ones still running and the ones of the last week that ended badly.

`parar-trabalho "<estudio>" "<id>"` stops one and everything it opened. What it finished is kept, so the same request goes on from there.

## When nobody will be there at the end

The session may end before the render does: a scheduled task, a remote session, or she is closing the computer's window. Then, before your turn ends, schedule the check with what this session offers (a wake-up, a reminder, a scheduled task), for now plus `minutosDoUltimo` and a tenth of it, or 30 minutes when it is `null`. The check runs `trabalhos` with the `id` and goes on from the table above. With nothing to schedule with, tell her the time to come back and that the render goes on by itself.
