# Drawings and maquettes are stages that shots share

A tragedy is mostly explained by what nobody photographed: why the stairs filled with smoke, how far the ladder reached, what stood between the dam and the refectory. A Narrado Vídeo had a photograph, a generated picture or a card for that, and none of them explains: the photograph shows one instant, the picture invents, the card is read and not seen. The maintainer saw an explanatory drawing and a small three-dimensional model in the prototypes of the same 31 seconds, liked both, and asked for them where they fit. On quality he first asked for the best a maquette can have, then let us judge what a viewer accepts, if using it more holds attention better.

We decided:

- **Two new kinds of shot, `desenho` and `maquete`**, for the purposes `situar` and `explicar` only ([0029](0029-the-look-of-a-shot-follows-from-what-it-is-there-to-do.md)). They never show, prove or make felt: an explanation is not a record.
- **The Plano states the understanding before the file exists.** Each one says what the viewer understands after it (`entende`), and a maquette lists its measures with their sources (`medidas`, an assumed one marked `suposto:`). Without them `plano` refuses the shot.
- **The file is a stage, and shots share it.** A drawing is an SVG, a maquette a JSON of pieces in metres. Shots with the same `ativo` share one stage, which stays as the shot before left it, with no cut between two in a row. What happens on each word is a list of steps (`passos`) in the framing file, beside the marks: a part rises, takes the accent, is named, measured, struck out, moved, set on fire, and the camera goes to what is said.
- **The template draws both, on the processor.** The drawing is traced line by line on paper and trembles; the maquette has its own small renderer, with sun, shadow, windows, smoke and people for size. No new package and no graphics card, so `atualizar-modelo` brings it to an Estúdio already created and every computer draws the same frame. A still of such a shot is refused (`modelo-desatualizado`) until it did.
- **A still is judged by the shots it draws.** The Quadros of the Plano and the first drawings come while other stages have no steps yet, so `comandos-de-render` holds a still against its own shot and those that share its stage; a render of the parts holds all of them.
- **The pieces are a closed vocabulary.** A maquette is made of buildings, houses, walls, water, roads, trees, people, vehicles, boats, smoke; a drawing of plain SVG shapes in the Kit's colours. Everything is checked before a frame is drawn (`invalid-enquadramento`): a step that names no part, a word not said in the shot, a measure whose line in the maquette has another length, a step that cannot act on its part, a text too small for a phone.
- **Two levels of maquette.** This is the quick one: several a Vídeo, understood at first sight on a phone. The one made in Blender is another kind of shot, `animacao`, with its own process and its own decision ([0035](0035-a-3d-shot-is-drawn-twice-and-judged-by-somebody-else.md)): `realista` for one or two main moments a Vídeo, `explicativa` when what must be understood needs more than this one can draw. At all of them, a wrong measure, era or fact rejects, whatever the picture looks like; only the finish differs.

Considered and rejected:

- **three.js inside Remotion.** Better light for free, but one more package in every Estúdio already created, and a render that depends on the graphics card.
- **Blender for every maquette.** Eight seconds take about forty minutes on the maintainer's computer: a Vídeo would have one, not six.
- **A generated picture of the explanation.** It costs money, and gets quantities, floors and distances wrong, which is what the shot is there to teach.
- **Free code for each drawing (one component a shot).** It is what the prototypes did. Nothing could check it, each one started from zero, and the template's guard forbids colours and fonts written by hand.
- **Letting a stage move with no word.** Every shot of a stage has a step, and the first has one on a word, so the picture answers the voice and is not decoration.

Costs:

- A maquette takes about 20 seconds of render for each second of video on four cores, a few minutes a Vídeo.
- The Motion designer writes one more file for each stage, and looks at stills until they say what `entende` says; after three tries it reports, and the shot goes back to a photograph with marks or a card.
- The quick maquette looks like a model, not like the place. That is said to the viewer by how it looks, and it is never used as proof.
