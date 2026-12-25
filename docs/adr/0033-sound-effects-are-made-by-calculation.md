---
status: accepted
---

# The sound effects are made by calculation, and each falls on a word

The Kit has asked for a level of sound effects since the first Projeto (`som.efeitos`) and no code played one. The published Vídeos have voice and music alone; the prototypes the owner approved had nine to sixteen effects in half a minute. We decided that the studio makes its effects itself, in Node, and that a shot asks for them on a word.

- **Six recipes, no file.** `sons-sintese.mjs` calculates a passing of air, a rise, a hit, a key, a run of keys and a shutter. The plugin ships no sound, downloads none and needs no licence entry or credit for them. The same place in a Vídeo always gets the same samples, so a mix can be made again.
- **Asked for in the framing, played in the mix.** `sons` sits in the shot of `construcao/enquadramento.json`, on a `gatilho` (the word) or on the start of the shot, because the Motion designer decides it together with the camera and the card it goes with. `mixar-audio` lays it under the voice.
- **The voice stays on top.** Each sound's peak is set over the measured loudness of the voice, below the voice's own peaks, so levelling the mix never lowers the voice. The Kit chooses between none, subtle and striking.
- **The mix knows what it played.** `audio.json` records the sounds; a framing that asks for others makes the mix stale before a render, and `manterMusica` mixes again with the same track.

## Considered options

- **Free sound libraries.** Pixabay forbids handing its files on by themselves, which is what a plugin does. Freesound and others mix licences per file, and a CC0 file still has to be checked, stored and trusted. For short, plain sounds a recipe is less work than a ledger.
- **A paid generator.** The owner's rule is that only narration and images may cost money.
- **An effect on every cut.** It is easy to calculate from the Plano and tires in a minute. A persona chooses, with a limit of four a shot and a density written in its brief.

## Consequences

- The recipes are plain. A sound with a texture of its own (a crowd, rain, an engine) is not among them, and would come as a recorded file through the Registro de licenças, as music does.
- They were levelled by measure against an approved prototype and not by ear.
- A Vídeo mixed before this has no `sons`, and its mix stays current.
- Levelling the mix moves every sample when one sound changes, so the preview of the first minute is held to what that minute was mixed from and not to its samples. A sound after the minute leaves an approved preview as it is.
