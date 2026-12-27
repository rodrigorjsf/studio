# What an approved shot taught is kept as a piece of the stage

The first `realista` shot, a boat struck at night by a wave of 1.5 m, took nine drafts and more than nine hours. Most of it went to four things: a sea that is not a pattern, foam that runs instead of lighting up in place, water in the air that is not a cloud of dots, and wood that looks wet and not like plastic. The code that solved them was in the scripts of that Vídeo, tied to the measures of that hull. The next shot with water would have started from nothing. The maintainer asked for these pieces to be ready.

We decided:

- **Four pieces join the stage, in three files beside `palco.py`**: the sea and its foam (`kit_mar.py`: `sea`, `breaker`, `ride`, `opensea`), the spray (`kit_borrifo.py`: `spray`), and wet wood (`kit_molhado.py`: `boards`, `wet`). `softlight`, the wide lamp that shot was lit with, joins `palco.py`.
- **Their defaults are the numbers of the approved shot**, so that a first draft starts where the ninth ended.
- **A piece knows no boat.** The shape of a hull, once a formula of that model, is read from any object: a box of distances to its skin, worked out once and carried with it. From it come where the water is cut, where foam gathers, where the crest climbs, what is in the lee and where a drop ends. A boat, a pier and a rock are the same to it.
- **White never comes from a clock.** A stretch of the crest whitens when the break, which runs at 10 m/s, arrives there. What it leaves only fades. This is the defect that refused a whole draft, so it is in the piece and not in the care of who uses it.
- **Everything is worked out from the second, before the first frame.** Any frame can be drawn alone, a stopped clip goes on, and a rehearsal shows what the clip will have. The drops of a spray come from its name, so adding a lamp does not change them.
- **The files are named `kit_…`.** The scripts of a Vídeo sit in the same search path, and `mar.py` or `agua.py` is what a persona would call its own: the approved shot had a `mar.py`.
- **A piece is a start and approves nothing.** The shot goes through its drafts, its looks and its measures like any other.

Considered and rejected:

- **Copying the scripts of that shot as an example.** 1,964 lines tied to one hull, to be read and adapted each time by a persona whose reading is paid by the token.
- **A file of the approved water, to be appended.** The sea depends on the camera, on what stands in it and on the second of the word: it has to be made in each shot.
- **Blender's own fluid simulation.** It needs hours and gigabytes for a sea of this size, and it cannot be told to strike on a word.
- **Keeping the water that stays on the deck and runs off its edge.** Both were tied to the deck of that hull, and neither was what the look of the shot rested on. They stay in the scripts of that Vídeo.

Costs:

- About half a minute to prepare the sea at each request and about 3 s for each frame, on the processor, before the card draws it. The approved shot had both.
- The pieces were held against the approved shot by drawing the same scene with them, small and on the processor. Nobody but the author looked, the wet wood was seen only on a test hull, and no Vídeo has used them.
- The foam that is born in place measures 0.3% there as a rehearsal, where the approved shot has 0 and the refused draft 0.5. It is thin foam of the wind close to the camera, and the break has none; a shot whose near foreground is water should look at it first.
