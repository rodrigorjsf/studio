# From an approved script to generated shots

The two paid stages of a **Ficção** Vídeo. Everything here follows one idea: **a story closed on paper costs nothing to change, and a generated one is paid for twice.** So the voices, the music, the sketch and every shot are settled and approved first, the **Crítico de ficção** reads the whole, and only then is the first clip paid for.

Two rules hold in both stages, whatever her Autonomia:

- **Nothing is paid for without her yes to that expense.** A yes covers the targets it names and nothing else: a yes to three shots is not a yes to the fourth, and a yes to go on is not a yes to spend. Every payment passes [the money](#the-money).
- **Nothing is chosen for her.** What was "recommended" and never answered is open. `prontidao` counts it as missing, and so do you.

Run `prontidao` at the start of every session on such a Vídeo, and before you say to her that anything is ready:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" prontidao "." "<projeto>" "<nome do vídeo>"
```

`itens` has one line for each thing that must be closed (`roteiro`, `fichas`, `continuidade`, `vozes`, `falas`, `trilha`, `trilha-do-video`, `esboco`, `geracao`, `decupagem`, `parecer`), its `situacao` (`pronto`, `falta`, `desatualizado`, `nao-se-aplica`) and what is missing. `estimativa` is what the shots cost by the prices in `geracao`; `tomadas`, how many are accepted. Tell her in plain words the two or three things that come next, never the whole list.

The records and how to read, change and approve them are in [ficcao.md](ficcao.md#the-records). `registro` answers the shape of each one in `forma`: read it before the first time you write that record.

## Pré-produção

The order below is the order in which one thing decides the next. Steps 1 to 3 belong to the Projeto: the second Vídeo finds them done, and only what is new is asked.

1. **The pictures of the characters.** Every character of the script has an approved sheet with an official `rosto` and `corpo`: they are what keeps a face the same from shot to shot. A picture she does not have is drawn by the Artista generativo as `imagem:<name>`, once step 3 is approved, through the money; it is `estudo` until she says it is the one.
2. **The voices** (`vozes`). One voice for each character that speaks, and no voice for two. Write two or three `candidatas` under the character, have the same line said by each (`voz:<personagem>/<candidata>`, one yes to `voz:<personagem>` covers them) and give her the samples together, saying the service and what each cost. The one she chooses fills the character's own `servico`, `modelo`, `voz`, `parametros` and `amostra`; the others are judged `recusada` with her words. `direito` says why she may use it, and never a real person's voice without that person's consent.
3. **How it is generated** (`geracao`). Look at what she already has before you ask: the keys registered in the plugin serve every Projeto ([chaves.md](../../estudio/references/chaves.md)), and Higgsfield is a connector she signs in to, with no key. Ask her which service she uses and read the models there, on Higgsfield as [its page](../../estudio/references/higgsfield-na-ficcao.md) says: `papeis` names each job by what it is for (the main shots, the simple ones, the still, the `acabamento` that lifts an accepted take), with the model, the limits, the price and `conferidoEm`, the day you read them on the service's own page. `estilo.prefixo` is the fixed description of the drawing, in English, taken from the series' style, and `estilo.evitar` what no request may bring, `text` among it: the studio puts both in every request it clears. Test the style with one still before she approves it. `metodo` starts with the studio's own numbers (drafts up to 10 s, shots of at least 3 s, three tries, 1280x720 at 24 frames): change them when she says so. A price older than 30 days is read again before anything is paid.
4. **The lines** (`falas`). Record every line of the script in its character's voice, one file each in `falas/`, and write its real length. A line longer than its time in the script (`line-longer-than-its-time`) is settled now: a shorter line, with her yes, or more time. **The voice sets the time of the story**: scenes, music and shots are timed on the recorded lines, never the reverse. She hears them in order and approves.
5. **The music** (`trilha`). The `compositor` agent writes the identity first (`<tarefa>` `identidade`), which she approves with the service (`motor`), then the themes and versions this Vídeo needs (`temas`). For each version: the `critico-de-ficcao` judges the request (`<olhar>` `trilha`, `<alvo>` `<tema>/<versão>`), she says yes to the money, [the piece is made](#a-piece-of-music), measured, heard by her and approved. A version approved in an earlier Vídeo is used again as it is.
6. **The cue sheet** (`trilha-do-video`). The `compositor` places each version, with its strength, and names each silence and why (`<tarefa>` `trilha-do-video`). When her Kit says `sem-musica`, steps 5 and 6 do not exist.
7. **The shots** (`decupagem`). The `artista-generativo` agent, told that it is a **Ficção** Vídeo and that the work is the shot list, cuts the script into shots: one action each, what it receives and leaves, the pictures it is sent with the job of each, and the whole request. `errors`, `avisos` and `abertos` say what does not hold.
8. **The sketch** (`esboco`). The whole story in time, with the drawings, the recorded lines and the music in place:

   ```bash
   "<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" montar-esboco "." "<projeto>" "<nome do vídeo>" "<ffmpeg>" "<ffprobe>"
   ```

   For each shot it takes a drawing of hers or of the studio in the Vídeo's `esboco/` folder, named by the shot (`P001.png`, `.jpg` or `.webp`), or its first frame, or a picture it references, and a grey card when there is none (`semDesenho`). Rough drawings are enough: it is for rhythm, story and music, and it costs nothing to redo. It writes a new file each time (`esboco/esboco-01.mp4`) and records it. **Give her the file and ask her to watch it whole**, with sound, before any answer. What she changes goes to its place (the script, a line, a cue, a shot) and the sketch is built again. Build it with silent lines and no music as early as step 4 when she is unsure of the story.
9. **The reading before the money.** The `critico-de-ficcao` with `<olhar>` `prontidao` and `<alvo>` `tudo` reads every shot, the sketch and the cues. What it rejects goes back to who made it, then a new verdict. It is the look that saves the most.
10. **Her approval of the shots.** Show her the shots with their pictures, in order, in plain words, and what they cost together, and approve in `decupagem` what she says yes to, `sequencia` included.

When `prontidao` answers `pronto: true`, tell her so in one line, with the price, and move on: `registrar-video` with `{"status": "Geração"}`.

## Geração

1. **Ask for the money in small steps.** Propose first the one or two shots that would teach the most (the main character's face, the hardest movement), with their price and what a second try would cost. When they come out right, propose the rest in groups she can follow. Each group is one yes.
2. **Each shot**, by the `artista-generativo` agent, told the shots, the id of the approval and that it works take by take: it clears the take, generates, saves, and hands it back. Then the `critico-de-ficcao` with `<olhar>` `tomada` and the take's id. Then you record the judgment with what the service really charged and the id it gave the generation, which a finish asks for:

   ```bash
   "<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" avaliar-tomada "." "<projeto>" '{"tomada": "T012", "veredito": "aceita" | "recusada" | "falhou", "cobrado": <what her account shows>, "idNoServico": "<the id of the generation>", "nota": "<what is wrong>"}'
   ```

   A refused take goes back with its `nota`, and the next one changes **one thing**. Shots that do not touch each other may be made side by side; one that goes on from another (`continuaDe`) waits for its accepted take and for the last frame of it, saved beside the file as `<name of the take>_ultimo.png`. When she refuses a take that another shot goes on from, that other shot was made from a picture she no longer uses: say so and settle both. A shot accepted at a low resolution is lifted at the end, all of them together, as `acabamento:<id>` under a yes that names it.
3. **Show her as it grows.** After each group, build a run-through with the accepted shots in place of their drawings and give it to her:

   ```bash
   "<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" montar-esboco "." "<projeto>" "<nome do vídeo>" "<ffmpeg>" "<ffprobe>" previa
   ```

   It never touches the sketch she approved. She judges the scenes there, moving and with sound: a shot she refuses is judged again as `recusada`, with what she said as the `nota`, and the new take needs a yes that still has room for it.
4. **A change of the story now** (the script, a line, a cue, a shot) makes what depends on it `desatualizado`, and `gastar-tomada` refuses until it is closed again. That is on purpose: say what it reopens before you make it. The words of a request alone reopen nothing.
5. **When every shot is accepted**, build the run-through once more, tell her what was spent (`gastos`) and what the studio does not do yet: the final montage, the mix and the delivery. The clips are in the Vídeo's `gerados/` folder, the lines in `falas/`, the music in the Projeto's `trilha/`, and `trilha-do-video` says where each piece goes. `registrar-video` with `{"status": "Arquivado"}` closes the Vídeo when she is done with it.
6. **Leave the next one better off.** Write in `continuidade` how each character ended; keep in `geracao` and `trilha` what worked; note in the Projeto's Caderno what she liked.

## The money

Three commands, always in this order. The amounts are in the currency of `geracao` (`creditos` or `dolares`), or of the music or voice service.

**Her yes.** Say what is paid for, how much, how many tries that covers, and what is left of her balance. Then, with her words:

```bash
"<node>" "${CLAUDE_PLUGIN_ROOT}/scripts/estudio.mjs" aprovar-gasto "." "<projeto>" '{"para": "os planos 1 e 2", "alvos": ["plano:P001", "plano:P002"], "estimado": 50, "moeda": "creditos", "tentativas": 1, "palavrasDela": "<her yes>"}' "<nome do vídeo>"
```

A target is `plano:<id>`, `tema:<tema>/<versão>`, `voz:<personagem>` (each voice she is to hear for it, and every line it says), `imagem:<name>`, `teste:<name>` (a draft) or `acabamento:<id>` (the accepted take of that shot, lifted by a role of `geracao` whose `faz` is `acabamento`). A `plano`, an `acabamento` and the lines of a character (`voz:<personagem>/<fala>`) are of one Vídeo: give its name in the command, or the lines are refused later as `unknown-target`. `tentativas` is how many tries of **each** target she said yes to, and the studio holds you to it, also when a try costs nothing; a take that never came and was not charged is not a try. `below-estimate` means the total does not cover the price of those shots; `over-budget`, that it passes the Kit's budget in that currency (`creditos` or `dolares`): both are for her to settle. The notice `no-ceiling` means her Kit has no budget in that currency: ask her once for one, and write it with `editar-kit`.

**Each take**, before it is paid for: `gastar-tomada`. It holds the take against that yes and against everything that must be closed, and answers the whole request to send (`pedido`) and where to save it (`destino`). Only `authorized: true` allows it.

| Refusal | What to do |
|---|---|
| `not-covered`, `no-approval` | Her yes does not reach this. Ask her for this expense. |
| `not-ready` | `faltas` says what is still open or changed. Close it first. |
| `take-not-judged` | The last take of this target has no judgment. Judge it. |
| `already-accepted` | It has an accepted take. When she refuses that one, judge it again (`recusada`, with her words as the `nota`); otherwise there is nothing to pay for. |
| `needs-mudou` | Say the one thing that changes since the last take. |
| `no-tries-left` | The tries she said yes to are used (`feitas` of `tentativas`). Tell her what came and ask for another one. |
| `no-quote` | `valor` is 0 and `geracao` gives this a price (`noRegistro`). Ask the service what this call costs. When her plan covers it, write `preco` 0 in that role and have her approve it. |
| `too-many-takes` | Three refused. Stop and take it to her: another way of showing it. |
| `over-limit`, `insufficient-balance` | The next take passes her yes by more than 20%, or her balance. Stop and ask. |
| `duplicate-file` | Name the file by its try: `P001_2.mp4`. |

**The judgment**: `avaliar-tomada`, with what was charged, read in her account and not supposed. `charged-more` means the service took more than it quoted: tell her. `falhou` is for a take that never came: `cobrado` says whether it was charged.

`gastos "." "<projeto>" ["<nome do vídeo>"]` shows every yes, every take, what changed in each and what it cost. Read it before you propose an amount: it is the only honest estimate of how many tries a shot takes.

### A piece of music

The `compositor` writes the request; you have it made. When the service is Higgsfield, for a piece of music or for a voice, its price, its charge and a refusal are read as [its page](../../estudio/references/higgsfield-na-ficcao.md#7-after-each-paid-call) says.

1. Clear it: `gastar-tomada` with `{"aprovacao", "alvo": "tema:<tema>/<versão>", "arquivo": "trilha/<tema>-<versão>_1.wav", "valor"}`, the extension the service gives. When her monthly plan already covers the piece, her yes still comes first, with `estimado` and `valor` 0: a charge then stops at `over-limit`.
2. **`rota` `conector`**: call the service's own tool in her account with `pedido` exactly as answered, and save the file in `destino`. **`rota` `site`**: give her the request in one block to copy, the fields it goes in, and the folder to drop the file in; she may bring more than one, and you save the one she wants to hear first.
3. The `compositor` measures it (`<tarefa>` `medir`). Give her the file with what to listen for, at most three things.
4. Her answer is the judgment: `avaliar-tomada`, then, on her yes, `aprovar-registro` of `<tema>/<versão>` in `trilha`. A refusal, with her words as the `nota`, goes back to the `compositor`.

The voices follow the same road, with the words to be said in `pedido`: `voz:<personagem>/<candidata>` for each sample she chooses by, `voz:<personagem>/<fala>` for each line of the script. A yes to `voz:<personagem>` covers them all, within its total: the character must already be in `vozes`.
