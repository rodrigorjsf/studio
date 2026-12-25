# The look of a shot follows from what it is there to do

Every shot of a Narrado Vídeo was drawn the same way: a picture with a slow move, or a card. Asked whether the published Vídeos would hold a viewer, the honest answer was that the story does and the picture does not: over thirteen minutes the eye gets the same treatment some 130 times. Five versions of the same 31 seconds were made with other looks, and the maintainer liked all of them, the present one included, and asked the plugin to learn them all and to use each where it makes sense for what the scene must represent or explain, so that a Vídeo holds attention and carries both the emotion and the knowledge.

A look chosen for its own sake would make a Vídeo restless, and on a channel about real deaths it would be wrong. So the choice needs a reason that can be written down and checked.

We decided:

- **The Plano says what each shot is there to do** (`funcao`): `situar`, `mostrar`, `explicar`, `provar` or `sentir`. The look follows from it, from a closed table (`LOOKS_OF_PURPOSE`). `plano` refuses a look that cannot do the purpose: a card does not show what happened, and a shot there to be felt takes no depth, no moving smoke and no mark.
- **Rhythm advises, purpose decides.** `plano` answers how the looks share the Vídeo and warns where they stop changing (`visuais.avisos`). A warning never refuses a Plano: a long quiet stretch can be right.
- **The first new look is the living photo** (`tratamento: "viva"`): a depth map of the picture lets the camera move into it. It is drawn pixel by pixel on a canvas, with no graphics card and no new package, so every Estúdio gets it with the shared template code and every computer draws the same frame.
- **An archive photograph keeps what its record shows.** The camera may move into it, and nothing in it moves. Only a generated picture may have fire, smoke or water in motion (`vivo`).
- **A mark is drawn on the word that names the thing**, on the point of the picture it names, and follows the picture. What cannot be drawn where it is asked stops the render with the reason (`invalid-enquadramento`).
- **The depth model is optional and asked for once.** It runs on her computer, about 65 MB, fetched from its authors' release and pinned by its sha256. Without it a living photo is drawn flat, as before, and nothing stops.

A Plano written before this has no `funcao` and stays valid; once one shot states it, all must.

Considered and rejected:

- **A fixed look for each kind of asset, or a rotation.** The same photograph proves in one sentence and mourns in another.
- **Refusing a Plano whose looks do not vary.** It would push effects into the quiet stretches, which are the ones that must stay still.
- **three.js for the depth effect.** It gives the same picture, needs a package in every Estúdio already created and depends on the graphics card of the render.
- **AI video of the pictures.** It costs money for each shot and invents what happened between two instants.
- **A mirror of the depth model on our own Release, as the other models have.** Worth doing later; the pinned sha256 already holds the file to the one we tested.

Costs:

- Two more fields in each shot, and one more judgment for the Roteirista-estrategista and the Críticos.
- A living photo takes longer to draw than a still one, by a few hundredths of a second a frame on the computer it was measured on.
- The depth of a picture is a guess. It can bend a straight line near the camera, and the Motion designer lowers `profundidade` when it does.

Builds on [0027](0027-a-clip-proves-who-filmed-it-before-it-is-used.md): real footage wins over a living photo when both can show the same thing.
