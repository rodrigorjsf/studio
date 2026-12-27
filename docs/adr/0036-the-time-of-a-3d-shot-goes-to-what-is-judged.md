# The time of a 3D shot goes to what is judged

The first Vídeo with 3D shots made by the rounds of [0035](0035-a-3d-shot-is-drawn-twice-and-judged-by-somebody-else.md) took 16 hours and 22 minutes of the maintainer's computer and 4.84 million tokens for nine shots. Eight maquettes took about seven hours; the one `realista` shot, 4.8 seconds of a hull and a wave, took more than nine and 2.7 million tokens of Críticos. The rounds did their work, and the picture was approved. What was measured afterwards is where the time went without anybody judging anything:

- the bottom of the hull was the wrong colour, copied from an illustration, while a claim of the Dossiê gave the right one: seven clips drawn again, 115 minutes and 450 thousand tokens;
- five of the nine drafts of the `realista` shot were never shown to a Crítico: 78 minutes to look at a change of one second in a whole shot;
- three maquettes had their clip drawn twice, because what was wrong was first seen in the clip: 66 minutes;
- none of it could be read from the studio's own record, only from the times of the files.

We decided:

- **The model is held against the Dossiê before it moves.** `conferencia.json`, beside the model, has one item for each visible part and aspect (colour, size, quantity, era): what the claim says and what the model has. `animar` draws no draft and no clip without it, compares the numbers itself (5% on a size, none on a quantity), looks for each colour in the scripts, refuses one that is far from the colour the claim names (a hull the claim calls white is not orange), and names every claim on colour, material, size or number that no item answers. That list is made from the words of the claim, and it is long on purpose: a claim that is not in the picture is dismissed in one line. The look `fatos` receives the file and goes through it on the picture.
- **The clip of a maquette comes after a draft of the same scripts.** The first draft is judged, as before. The next ones are the Animador's own look, a minute or two each, and `animar` refuses the clip (`draft-first`) until there is one.
- **A rehearsal, `ensaio`, shows the stretch that changed**: a piece of one shot, from its first to its last second, at half size, one frame in three. It is never judged and is no round. A `realista` shot whose last whole draft nobody judged gets no other whole draft before a rehearsal of the scripts as they are (`rehearse-first`).
- **Cycles starts the clip at 48 samples**, not 96. The shot of that Vídeo was approved with 48, in 61 minutes where 96 would have taken 78. Grain in a still, or a clip rejected for its noise, still raises it.
- **At most one `realista` shot in a Vídeo**, by the maintainer's word. `plano` refuses a second while the Plano is being written; an approved Plano keeps what it has, and the clip a Short takes from its long Vídeo does not count.
- **The registry keeps what everything cost.** Each still, rehearsal, draft and clip that ended has the seconds it took, each judgement and each run of the Animador 3D its tokens and seconds (`registrar-animador-3d`), and `andamento-das-animacoes` adds them up in `gasto`.

A registry written before this goes on: the three new lists are optional, and a shot in the middle of its rounds only needs its `conferencia.json`, which is no part of the model and leaves a judged draft as it was.

Considered and rejected:

- **Asking the persona, in the manual, to read the Dossiê more carefully.** It had been asked. The claim was in the file it had read.
- **Holding the colour of the picture against the Dossiê by measuring pixels.** A white hull at night is not white in the picture. The colour the persona says the part has is compared with the claim, and the eye of the look `fatos` judges how it reaches the viewer.
- **Refusing every draft that would not be judged.** The persona needs to see its whole shot once in a while; what it does not need is to see it whole for a change of one second.
- **A rehearsal for the maquettes too.** Their whole draft takes less than two minutes, and opening Blender is a good part of it. They may ask for one, and are never made to.

Costs:

- The Animador 3D writes one more file for each model, and the look `fatos` reads it.
- A maquette corrected in one word is drawn as a draft again before its clip, 100 seconds or so.
- The scan of the claims knows Portuguese words for colours, materials and units. A claim it does not recognise is only as safe as the reading of the persona. It compares what the persona wrote: an item that misquotes the claim, or gives a colour another part has, passes the command and is left to the look `fatos`, which receives the file.
- A drawing that was stopped midway leaves only the time of the run that ended it.
- The savings are what that one Vídeo wasted. They are not measured on another one yet, and the `gasto` of the next is what will tell.
