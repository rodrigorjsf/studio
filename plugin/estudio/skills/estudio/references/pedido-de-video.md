# How to ask an AI for video

The craft behind each shot of `decupagem.json` when a Vídeo is made whole of generated clips. The **Artista generativo** writes by it and the **Crítico de ficção** judges by it. Which model does which job is in `papeis` of `geracao.json`, with its limits, its price and the day they were read: when that and this page disagree about a limit, the record wins. What is said here about a model was read on **2026-12-31** at the address given; read it again when it is older than two months.

## Before the words

- **One shot, one action, one camera move.** It is the rule that saves the most money. "She stands up, crosses the room and opens the door" is three shots. Combining a push, a turn and a pan in one shot makes the picture unstable.
- **The state at the start and at the end.** `recebe` and `deixa` of the shot, written so that somebody could draw both. The next shot starts from the end of this one.
- **Time for it.** At least the seconds of `segundosPorPlanoMin`. Two spoken words and a turn of the head need 3 seconds; a line needs its recording plus half a second before and after.
- **What must be the same as always goes as a picture**, not as words: the face, the clothes, the place, the object.

## The references, one by one

Bind each picture to one job, in words, and say what **not** to take from it:

> `@Image1 defines Jurema's face and hair. @Image2 defines her yellow raincoat only; do not use its background. @Image3 is the lighthouse room.`

- Never "images 1 to 4 are the characters": each on its own line, each with its name, the same name in every shot.
- For a face, a clean close-up and one full body do better than a sheet with many views on one picture.
- The most important picture first. Few pictures and clear jobs beat many: past four or five, a model starts to choose for itself. More than two or three characters acting at once is where faces get swapped: split the shot, or let the others be still or away.
- A first frame fixes composition, light and drawing better than any words. A last frame fixes where it ends; both must have the same shape as the clip.
- For a movement that is hard to say, a short clip of the movement as reference, when the model takes one.

## The request, part by part

In English, one paragraph, in this order. `estilo.prefixo` of `geracao.json` always comes first, word for word, so every shot is drawn by the same hand:

1. **the style**, the fixed words of the Projeto: line, colour, light, how it moves (`hand-drawn 2D animation, clean ink line, flat colours with one soft shadow, animated on twos`). Say what the drawing is, never whose it is like;
2. **who**, by the name bound to the picture, with two things that never change;
3. **the one action**, with its speed and its force (`slowly`, `with her whole weight`), and how it ends;
4. **where and in what light**;
5. **the framing and the one camera move**, by its plain name (wide, medium, close-up; locked camera, slow push in, pan left to right, follows her);
6. **what is heard**, when the model makes sound: the line in quotes in its own language, saying the language before it (`In Brazilian Portuguese, tired and low, she says: "…"`), then sounds. When the voice comes from the recorded lines, `no dialogue, no music`;
7. **what must not appear**: the words of `estilo.evitar`, in the field the model has for it when there is one, and always `no text, no letters, no logos, no watermark, no subtitles`.

- **A feeling is two or three visible things**: her hand stops, she breathes out, she does not look up. "Sad" alone is a guess.
- **Say what is there, not what is not.** Beyond the last line, a list of prohibitions puts the forbidden things in the picture.
- **No brand, work, studio or artist**, not even as "like".
- Times inside a clip ("at 0–3 seconds") are a hope, not a cut. When the moment matters, cut the shot there.

## Cheap first

1. A **still** of the shot, when a model for pictures is in `papeis`: it costs a fraction and shows framing, face and light. It then serves as the first frame.
2. A **short draft**, up to `rascunhoSegMax`, on the cheap role and the low resolution, for a movement nobody has tried.
3. The **final**, on the role the shot names.

A draft proves a movement, never a model: another model does something else with the same words.

## One change at a time

Look at the take, name the worst thing, change **one** thing for the next one and say which in `mudou`:

| What came | Change first |
|---|---|
| another face | the pictures: a cleaner close-up, first in the list; fewer characters |
| the action did not happen | cut the action to its last movement; a first frame closer to it |
| two actions melted into one | split the shot |
| the camera wandered | `locked camera`, and take every other camera word out |
| limbs melt in fast movement | slower movement, wider framing, or cut before the fast part |
| the drawing turned into 3D or photo | the style words first and shorter; a first frame in the right drawing |
| letters on things | take the object that carries them out of the shot |
| it does not join the last shot | the last frame of that take as this one's first frame |

Three takes that did not get closer mean the shot is wrong, not the wording: split it, frame it another way, or show the thing before and after instead of during.

Extending a clip over and over loses quality each time: prefer a new shot from its last frame.

## Models read so far

- **Seedance** ([maker's guide for 2.0](https://docs.byteplus.com/docs/en/modelark/seedance-2-0-prompt-guide.md), [guide for 2.5](https://higgsfield.ai/enterprise-help-center/platform/seedance-prompt-guides)): references named `@Image 1`, `@Video 1`, `@Audio 1`, each bound on its own; the guide for 2.5 allows up to 30 images, and the one for 2.0 advises four or five pieces in all. Slow, continuous movement comes best. Marks: `{}` for a line, `<>` for a sound, `()` for music. Subtitles cannot be fully prevented: ask for none and check.
- **Kling 4.0** ([maker's guide](https://kling.ai/quickstart/kling-4-model-user-guide?lang=en)): 3 to 30 seconds; first and last frame, or up to 10 keyframes, or references (up to 15), the last two never together; it splits a clip into shots by itself unless told it is **one shot**. Speaks Portuguese, with the line in quotes. Few negatives: `no subtitles` and `no background music` are the ones worth writing.
- Any other: read its own page, put the limits and the price in `papeis` with the day, and make one draft whose answer is known.

Models change every few weeks, and a name here is no advice to use it. Which role takes which model is her decision, shown with its price.
