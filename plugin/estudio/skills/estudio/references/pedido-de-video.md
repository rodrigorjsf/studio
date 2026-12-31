# How to ask an AI for video

The craft behind each shot of `decupagem.json` when a Vídeo is made whole of generated clips. The **Artista generativo** writes by it and the **Crítico de ficção** judges by it. Which model does which job is in `papeis` of `geracao.json`, with its limits, its price and the day they were read: when that and this page disagree about a limit, the record wins. What is said here about a model was read on **2026-12-31** at the address given; read it again when it is older than two months. When the service is Higgsfield, [how to spend there](higgsfield-na-ficcao.md) goes with this page.

## Before the words

- **One shot, one action, one camera move.** It is the rule that saves the most money. "She stands up, crosses the room and opens the door" is three shots. Combining a push, a turn and a pan in one shot makes the picture unstable.
- **The state at the start and at the end.** `recebe` and `deixa` of the shot, written so that somebody could draw both. The next shot starts from the end of this one.
- **Time for it.** At least the seconds of `segundosPorPlanoMin`. Two spoken words and a turn of the head need 3 seconds; a line needs its recording plus half a second before and after.
- **What must be the same as always goes as a picture**, not as words: the face, the clothes, the place, the object.

Then answer these for the shot. One with no answer is a choice left to the model:

1. Where does the light come from, by the name of the thing that gives it?
2. Who is where, which way does each one move, and on which side of them does the camera stay?
3. What is the size of things, next to something else in the same picture?
4. How many of each: people, animals, vehicles, the object that matters?
5. What causes the event, and what does it leave changed?
6. What is each one looking at?
7. What is in the first frame, and what is in the last?

## The shots as a sequence

- **Something is already happening in the first frame** of the Vídeo and of each scene: a threat, a gesture, a sound with its cause. An empty landscape or a slow reveal first loses the viewer, and the first event the story turns on is on screen within about 4 seconds.
- **Two neighbours never repeat** the same size, height and move. Wide for where we are and for the largest event, close for everything felt: a story told only in medium shots has no faces.
- **Each cut lands on something under way**, and the next shot carries it on. It also says how somebody got from one place to the other: a person who appears elsewhere with no step in between reads as a mistake.
- **The second half goes up.** Look at the shots after the middle: each few seconds something is larger, closer or faster than before, with one breath of quiet just before the climax. The usual fault of a generated story is a middle that repeats itself.
- **End on a face or a detail**, on a thing done. A last frame said in words keeps the model from inventing an ending.

## The references, one by one

Bind each picture to one job, in words, and say what **not** to take from it:

> `@Image1 defines Jurema's face and hair. @Image2 defines her yellow raincoat only; do not use its background. @Image3 is the lighthouse room.`

- Never "images 1 to 4 are the characters": each on its own line, each with its name, the same name in every shot. The number is the picture's place in `referencias`: send them in that order. The notice `picture-without-a-job` names one the request never mentions.
- For a face, a clean close-up and one full body do better than a sheet with many views on one picture. **One thing in each picture**: a group photograph brings copies of people, a board of objects loses their shapes, and two nearly equal pictures melt into one.
- The most important picture first. Few pictures and clear jobs beat many: past four or five, a model starts to choose for itself. More than two or three characters acting at once is where faces get swapped: split the shot, or let the others be still or away.
- **The picture wins over the words.** Describe the character as the picture shows it, seen now and not from memory. A coat of another colour, a scar, a cup in the hand or a logo is corrected **in the picture**, never by insisting in the request. A chair or a small figure left in a reference sets the size of everything beside it.
- **An object the story depends on has a picture of its own**, with one line for its size against a hand. Its shape is then not described again: the words would fight the picture.
- **The place** gives its architecture and its colours; the framing is the shot's. Say so, or its angle comes back in every shot.
- A sheet lit flat, as in a studio, gives its light too: say that the light on the character comes from the place.
- A character whose look changes in the story (wet, torn, older) has a picture for each look, and the shot sends the right one.
- A first frame fixes composition, light and drawing better than any words. A last frame fixes where it ends; both must have the same shape as the clip, and differ in size or place, so that the shot has somewhere to go.
- For a movement that is hard to say, a short clip of the movement as reference, when the model takes one: it is followed almost to the letter, faults included.

## The request, part by part

In English, one paragraph, in this order. The first part is the studio's: when it clears a take it puts `estilo.prefixo` of `geracao.json` in front of your words and joins `estilo.evitar` to the shot's `evitar`, so every shot is drawn by the same hand. Leave both out of `pedido`:

1. **the style**, the fixed words of the Projeto, written once in `geracao`: line, colour, light, how it moves (`hand-drawn 2D animation, clean ink line, flat colours with one soft shadow, animated on twos`). Say what the drawing is, never whose it is like;
2. **who**, by the name bound to the picture, with two things that never change;
3. **the one action**, from its first movement to what it leaves (`she leans back, throws her whole weight on the lever, and the lamp turns one notch and stops`), with its speed and its force. A blow with no result is drawn as a miss;
4. **where and in what light**, the light as a thing of the place (`the lamp behind her, the window to her left`), beside or behind the people, never "well lit";
5. **the framing and the one camera move**, by its plain name (wide, medium, close-up; locked camera, slow push in, pan left to right, follows her). For an unusual angle, say **where the camera is**, as a place somebody could reach (`at the height of the step, looking up the stairs`);
6. **what is heard**, when the model makes sound: the line in quotes in its own language, saying the language and the way before it (`In Brazilian Portuguese, tired and low, she says: "…"`), then sounds, each with what makes it. When the voice comes from the recorded lines, `no dialogue, no music`;
7. **what must not appear**: the list the studio answers in `evitar`, sent in the field the model has for it, or as the last line of the request when it has none. Text is always in it (`text-not-forbidden`): `no text, no letters, no logos, no watermark, no subtitles`.

- **A feeling is two or three visible things**: her hand stops, she breathes out, she does not look up. "Sad" alone is a guess, and "terrified" is a grimace. Each has its cause, and the cause comes first: the noise, then the head that turns. In a wide shot the feeling is in the body, because a small face melts.
- **Say what is there, not what is not.** Beyond the last line, a list of prohibitions puts the forbidden things in the picture. Name what stands in its place: `the shelf holds only the radio`, never `no books`.
- **Each one looks at something of the story.** Any mention of the camera beside a face, even to forbid it, pulls the eyes to the lens (`eyes-on-camera`).
- **Never name what carries the camera** (a drone, a crane, a tripod): it is drawn (`names-camera-gear`). Say the path.
- **Praise says nothing**: `epic`, `cinematic`, `masterpiece`, `4k` (`empty-praise`). Say what is seen.
- **A comparison is a drawing.** "Like a carpet" can put a carpet in the shot: compare only with what is already in the scene.
- **Numbers at each mention**: `exactly two boats`, and again `the two boats`, in every shot that shows them. The size of a crowd is not kept: say how deep it goes and on which side.
- **No brand, work, studio or artist**, not even as "like".
- Times inside a clip ("at 0–3 seconds") are a hope, not a cut. When the moment matters, cut the shot there.

## Drawn animation

- **Every picture that goes in is in the drawing of the Projeto.** One photograph or one 3D render among the references is enough to change the look of the shot.
- No words of a photographic lens (anamorphic, bokeh, film grain, focal length): they pull towards a filmed look. Say line, flat colour, shadow, paper, how many drawings a second, and the devices of the drawing (a held pose and then a burst, a single-colour background on an impact).
- The drawing slips into 3D most in very close shots and in shots near the ground: there, repeat the words of the line and of the colour beside the action.
- Colours by name and by share: what covers most of the frame, what comes second, and the one accent and which object carries it.

## What breaks most, and how to stage it

| The scene wants | Stage it as |
|---|---|
| somebody throws, something flies, somebody catches | three shots: the hand that lets go; the thing arriving, with no hand in the frame; the catch, close. In the middle one do not even name what was thrown from |
| an object that changes (whole, broken, wet, in another hand) | its states in order, in `recebe` and `deixa`, in the **same words** in every shot; what broke is not called by its whole name again |
| something huge touches somebody small | the piece of the giant that fits at the edge of the frame, and the effect: the ground that sinks, the person thrown. The whole giant only from far, against something of known size |
| a transformation | before and after, with the change hidden (a flash, smoke, a turn of the body) or in stages that each keep one clear shape |
| a fight | one blow in each shot, described by the body (from the hips, forearm against forearm), its hit and what it does to the other |
| two people alike | three opposite marks for each (hair, build, colour of the clothes), and a gap of air between them |
| destruction | which things break, in order and counted, and large pieces of irregular shape |
| a hand that does something fine | the hand alone in the frame, or the result alone |
| something carried in or out of a vehicle or a room | one shot outside, one inside |
| lights that change | the event that changes them, in a shot of its own |

A thing that melts is not cured with more description: take out what causes it (the object stuck to the body, the word repeated many times, the second action).

## One request with cuts inside

Some models make several cuts in one request, and the drawing, the light and the place hold better across them than between two requests. The rule stays one shot for each request. A single `plano` with cuts inside is worth it only when **all** of this is true: the cuts are in the same scene, with the same people and pictures; the model of its role says that it follows cuts; each cut has at least 2 seconds; and a fault in one of them is worth paying for all again. Then:

- write in `acao` how many cuts and the one action of each, and in `pedido` the number of cuts and the total in the first line after the style, then each with its time (`Cut 2 (3.0–6.5 s)`), from zero to the exact end with no gap;
- say once what holds for all of them (who, where, light, counts), and in each only what is new;
- a moment that must fall on an exact second starts a cut;
- make it as a draft first. The Crítico judges each cut as a shot.

## Lines said by the model

Only when the voice does not come from the recorded lines, which is the rule of a Ficção Vídeo.

- The exact words, once, in quotes; who says it and how come **before** the quotes, or they are said aloud.
- Up to two and a half words a second, and a breath between two people. Three or four short lines are the most a long clip keeps right.
- Say who is silent, with the mouth closed. A creature's voice is said by what it is made of (`low, hoarse, from a large chest`), never by a human word such as scream or cry.

## Before it is paid for

Read the request as the model will, from the first word, and check, with the notices of `gravar-registro` in hand:

1. each picture opened **now**, in its order, and nothing in the words against it;
2. the counts, the sides and the states equal to those of the shot before;
3. nothing asked for that nobody decided: a person, an object, a rule;
4. every parameter written out (model, seconds, resolution, shape, sound): what is left out is chosen by the service;
5. the last frame joins the first one of the next shot.

## Cheap first

1. A **still** of the shot, when a model for pictures is in `papeis`: it costs a fraction and shows framing, face and light. It then serves as the first frame.
2. A **short draft**, up to `rascunhoSegMax`, on the cheap role and the low resolution, for a movement nobody has tried.
3. The **final**, on the role the shot names. When a role of `geracao` is an `acabamento`, the accepted take can be lifted instead of made again.

A draft proves a movement, never a model: another model does something else with the same words. Judge in it only what a small picture shows: the camera, the timing, the action, the count.

## One change at a time

Look at the take from the first second to the last, beside the shot, and write **all** that is wrong with it. Then name the worst thing, change **one** thing for the next take and say which in `mudou`. Start from the words of the best take so far, whole: a request written again from nothing loses what already worked. When corrections pile up and the takes get worse, go back to that one.

| What came | Change first |
|---|---|
| another face | the pictures: a cleaner close-up, first in the list; fewer characters |
| two of the same person or object | the count beside each mention; take group pictures, mirrors and crowds out |
| something from a picture that nobody asked for | that picture: cut it out or draw it again |
| the action did not happen | cut the action to its last movement; a first frame closer to it |
| the action has no weight or hits nothing | where the force starts, what it touches, what the hit leaves |
| two actions melted into one | split the shot |
| the camera wandered | `locked camera`, and take every other camera word out |
| the camera is lifeless | one move with its cause, its start and where it stops |
| everyone looks at the viewer | take every mention of the camera beside faces out; what each one looks at |
| the light is flat | one source with a name, beside or behind the people |
| limbs melt in fast movement | slower movement, wider framing, or cut before the fast part |
| the drawing turned into 3D or photo | the style words first and shorter; a first frame in the right drawing; the reference that is not a drawing |
| letters on things | take the object that carries them out of the shot |
| it does not join the last shot | the last frame of that take as this one's first frame (`continuaDe`, which she approves with the shot) |

The same fault twice, with the words changed, is not a fault of the words: put the camera elsewhere, change the size of the shot, or show the thing before and after instead of during. Three takes that did not get closer mean the shot is wrong: split it or take it to the Diretor.

A take with one bad second may still serve: say in the report which seconds are good. Extending a clip over and over loses quality each time: prefer a new shot from its last frame.

## Models read so far

- **Seedance** ([maker's guide for 2.0](https://docs.byteplus.com/docs/en/modelark/seedance-2-0-prompt-guide.md), [guide for 2.5](https://higgsfield.ai/enterprise-help-center/platform/seedance-prompt-guides)): references named `@Image 1`, `@Video 1`, `@Audio 1`, each bound on its own; the guide for 2.5 allows up to 30 images, and the one for 2.0 advises four or five pieces in all. Slow, continuous movement comes best. Marks: `{}` for a line, `<>` for a sound, `()` for music. Subtitles cannot be fully prevented: ask for none and check.
- **Kling 4.0** ([maker's guide](https://kling.ai/quickstart/kling-4-model-user-guide?lang=en)): 3 to 30 seconds; first and last frame, or up to 10 keyframes, or references (up to 15), the last two never together; it splits a clip into shots by itself unless told it is **one shot**. Speaks Portuguese, with the line in quotes. Few negatives: `no subtitles` and `no background music` are the ones worth writing.
- **Happy Wan** ([Higgsfield's guide](https://higgsfield.ai/blog/happy-wan-prompt-guide), [maker's guide](https://help.aliyun.com/en/model-studio/happywan-video-generation-prompt-guide)): 2 to 45 seconds, 480p to 1080p, up to 50 images, 10 videos and 10 audios, or a first and last frame. Follows cuts with their times, to a tenth of a second in the maker's words. Pictures numbered in the order they are sent, each with what to keep and what to ignore. Guides written before its launch call it Wan 4 or [Black Falcon](https://www.yottalabs.ai/post/black-falcon-happywan-wan-4-0-specs-pricing), and what they say is about this model.
- **MiniMax H3** ([Higgsfield's page](https://higgsfield.ai/blog/how-to-access-minimax-h3)): up to 15 seconds, 2K, a first and last frame, and up to 9 images, 3 videos and 3 audios. A usual choice for drawn and stylised shots.
- Any other: read its own page, put the limits and the price in `papeis` with the day, and make one draft whose answer is known.

Models change every few weeks, and a name here is no advice to use it. Which role takes which model is her decision, shown with its price.
