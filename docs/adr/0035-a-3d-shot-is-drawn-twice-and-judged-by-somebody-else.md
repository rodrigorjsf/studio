# A 3D shot is drawn twice and judged by somebody else before it enters the Vídeo

A tragedy has a centre nobody filmed: the dam giving way, the ferry rolling over, the smoke climbing the stairs. A Narrado Vídeo showed it with a generated picture, which costs money and gets shapes, sizes and quantities wrong, or with a photograph of the day after. The maintainer's computer has Blender, which is free and draws in real measures, and a first test on two published themes showed that Claude can write such a scene. It also showed that the first result is never good enough, and that whoever drew it does not see why. The maintainer asked for a specialist in Blender and a separate, strict critic, both on Opus 5.6 at its highest usual effort: a draft, the judgement of somebody else, another complete execution, and at the end a word on what is still weak and what nobody could check. The bar he set is the best 3D that Opus has shown. Later the same day he relaxed it for a maquette that explains: there, Claude judges what a viewer accepts, and more of them with a plainer finish is fine.

We decided:

- **A new kind of shot, `animacao`**, a muted clip drawn by the Blender of her computer from Python the studio's persona writes. It names its `modelo`, what the viewer understands after it (`entende`) and its `medidas` with their sources, as a maquette does ([0031](0031-drawings-and-maquettes-are-stages-that-shots-share.md)). It is there to place, show or explain, and never to prove or to be felt ([0029](0029-the-look-of-a-shot-follows-from-what-it-is-there-to-do.md)), and it lasts at most 12 seconds.
- **Two levels, stated in the Plano.** `realista` is for the one or two main moments of a Vídeo and is always drawn with Cycles on the graphics card. `explicativa` is for a place, a height, a distance or an order, may be plain, and is drawn with EEVEE unless Cycles is asked for. A wrong fact, measure or era rejects at both.
- **Two personas that never do each other's work.** The Animador 3D draws and never judges. The Crítico de 3D judges and has no tool to draw with. It has three looks, `movimento`, `fatos` and `luz`, each a separate agent, because one reader asked for everything finds the largest defect and stops. A `realista` shot gets the three, an `explicativa` only `fatos`.
- **The order is held by code, not by the skill's text.** `animacoes.json` keeps every draft, judgement and clip with the sha256 of the file that was watched and the digest of what it was drawn from, the scripts and what the Plano asks of the shot, and `animacao-rodadas.mjs` works out from it what comes next. A `realista` shot needs two judged drafts at least, and its clip is drawn from the very files of a draft with no grave point; an `explicativa` one needs one judged draft and then a new execution. `animar` refuses to draw out of order, and `receber-imagens-geradas` refuses a clip that was not judged.
- **Critics come when they have something new to say.** They cost 200 to 250 thousand tokens each. The three watch the first draft and the clip; in between, only the look that still has a grave point does.
- **Six rounds at most.** After them a shot whose only grave points are of finish goes on, and the Diretor tells her which ones; a shot that still says something false is given another look. After two rounds with no gain the Animador changes the approach, not the detail. A note of hers on a finished clip starts the count again.
- **One model, many shots.** The object is built once in `modelo.py` and every shot opens the same one, so it is identical in every scene and a new shot costs only its movement.
- **The scripts talk to a stage, not to Blender alone.** `palco.py` gives them materials with the relief of the real thing, land, water, trees, light, a camera that eases and the second at which each word is said. What the test needed eight rounds to learn is in it, so the next shot starts from there.
- **The studio finds Blender and never installs it.** Version 4.2 or newer, on Windows also when Claude runs in WSL, always asking for the graphics card. Without a Blender the Plano has no such shot, and a computer with no graphics card is refused a `realista` one, because the processor would take hours.
- **It is said to be an illustration.** A `realista` shot carries a notice on the frame, and it counts in the line about AI use of the publication sheet: YouTube asks for that label on a realistic scene that did not happen.

Considered and rejected:

- **The Blender connector.** It works on the window she has open, needs an add-on server started by hand, and leaves nothing that can be drawn again. A script run with no window is the same on every computer and is kept with the Vídeo.
- **One persona that draws and judges itself.** It was how the first test began: the same defects came back in each version, described as fixed.
- **One round for everything.** Cheaper, and enough for a plain maquette, which is why that level has only one; for the main moment every version of the test up to the seventh had something a viewer would notice.
- **Only the realistic level.** Forty minutes of render and several critics for a shot whose job is to say "the ladder reached this floor" would leave a Vídeo with one of them.
- **Three.js, or the quick maquette with more detail.** The quick one stays for what is understood at first sight, several a Vídeo, and draws in the template. It does not become realistic by having more pieces.
- **Models from asset libraries.** Their licences differ from file to file, many forbid monetised use or only allow a link, and none has the dam or the ferry of the story.

Costs:

- On the maintainer's computer (an RTX 3060) a draft of eight seconds takes about 6 minutes and its clip, at 1080p and 96 samples, about 36. No other render runs meanwhile, and it needs free memory: `animar` refuses with less than it needs.
- A `realista` shot uses well over a million tokens with its critics, all on the plan she already has. That is why there are one or two of them.
- The Vídeo waits for its 3D shots before its preview, though they are drawn while the archive, the images and the sound go on.
- Two more personas, one of them a seventh Crítico, and a folder of drafts for each Vídeo, which the cleanup after publishing takes away.
