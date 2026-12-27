# A 3D shot is adjusted in numbers

The points of the first Vídeo with 3D shots were words: "it looks like a cloudy day", "the tanks disappear against the sea", "the foam lights up in place". Each one was right, and each left the Animador 3D to guess how much. The same light was looked for again in every shot, and six of the seventeen points that sent a shot back could have been read from the pictures before anybody judged them: a night as bright as a day (106 of 255, where the approved night has 63), a highlight that differs from what is behind it by 7 where the approved ones differ by 20 or more. The maintainer asked for the opposite: keep the parameters that worked as the standard of the project, as numbers, and adjust by numbers.

We decided:

- **The standards of a Projeto are a file, `projetos/<projeto>/padroes-3d.json`.** Each one has a parameter, its unit, the shots it holds in (`nivel`, `luz`, `plano`, `assunto`, `motor`), the value to start from, the lowest and highest already approved, the refused ones with their code and words, and the shots it comes from. The Animador 3D reads them before it models and the Crítico de 3D before it judges, both with `numeros-da-cena`, which gives only those that hold in the shot.
- **Only a clip that entered the Plano gives a value to the approved range**, when `receber-imagens-geradas` accepts it, and a parameter the last judgement still has a point on is left out. A grave point with a `parametro` puts its value among the refused ones at once.
- **`numeros-NN.json`, beside the scripts of the shot, says its light, its framing and what must stand out**, with the second. `animar` draws no draft and no clip without it (`numbers-not-written`). It is no part of the model, like `conferencia.json`.
- **The studio measures every drawing by itself.** Blender says the lens, the distance, the height and the speed of the camera, the sun and the sky, and which part of the picture each highlight covers, found by lines of sight from the camera and not by a box somebody drew. The pictures say the mean brightness, the burnt and the black area, how far each highlight stands out from a ring around it, and, in a `realista` shot, the white that is born where nothing white was near a tenth of a second before.
- **A measure advises and never refuses.** It says `dentro`, `nunca-usado` or `reprovado`. The approved range is what was tried, not where the limit is, and four pairs of colours are no law.
- **A grave point of a code that can be measured has `medido`, `alvo` and `unidade`**, or says in `semMedida` why it has none. Whether the shot is understood, whether the fact is right, whether water behaves like water stay in words. When the point names a `parametro` the studio measures, `medido` is the studio's number, every later drawing says whether the point is closed, and a closed point is not asked again with another target.

Considered and rejected:

- **Refusing a draft whose measures are out of the range.** One approved night shot reads 20 in the contrast of its tanks, one refused reads 25 by another ruler. A refusal would have stopped the approved one.
- **Boxes written by hand for the highlights.** The first measurement used them. They move with every change of the camera, and the persona would draw them where the answer is good. The name of an object does not move. A place is still accepted, for what is no object.
- **One standard for everything.** A lens for the whole boat says nothing of a camera inside the hull: a value holds only in shots whose context it has.
- **Reading the pictures after the channel's colour.** The finish is the same for every shot and is added at the render. The limits of `limites.mjs`, which are measured after it, are not comparable with these.
- **A minimum for the brightness of a `realista` shot.** All nine drafts of the only one measure 30 to 35, good and bad. What told them apart was a measure of one part of the picture.

Costs:

- One more small file for each shot. A shot in the middle of its rounds when the plugin is updated needs it before its next drawing.
- Measuring opens the scene at two or three more moments: a few seconds in a maquette, up to half a minute in a scene that builds its water again for every frame.
- The measure of white born in place was tried on two drafts of one shot, drawn again small: 1.2% in the one refused for it, in the place the Crítico named, and none in the one approved. Its threshold of white (150 of 255) comes from that night scene.
- The contrast of a highlight is that of all of it that is seen. A pair read by hand on the lit side of the same tanks gives more, so the values of the first review are kept under their own name (`destaque.diferencaDeCor`) and the studio's under `destaque.contraste`.
