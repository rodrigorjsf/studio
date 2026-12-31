# Spending on Higgsfield in a Ficção Vídeo

How to get the best shot for the least credit when the service of `geracao.json` is Higgsfield. The **Artista generativo** makes pictures and shots by it, the **Crítico de ficção** uses its table of finishes, and the Diretor uses it when a voice or a piece of music is made there. The words of a request are in [how to ask an AI for video](pedido-de-video.md); the yes for the money and its commands, in the [guide of the kind](../../novo-video/references/producao-de-ficcao.md#the-money). She signs in with her account and there is no key ([level-2-higgsfield.md](level-2-higgsfield.md#1-connect-higgsfield-to-claude)).

**What a shot really costs is its price times its tries.** A cheap model that needs five takes is dearer than a good one that needs one. `gastos` says how many takes each kind of shot took in this Projeto: trust it over any table.

## 1. Settle the quality before the model

Say what each shot has to stand, and give each level a role in `papeis`, with its `quando`:

| Level | For | Typical role |
|---|---|---|
| what she shows people | faces that act, the turn, the first and the last shot | the best model she accepts paying for |
| what carries the story | passages, wide shots, simple movement | a model that costs much less and holds the drawing |
| what nobody will see | a test of movement or framing | the lowest resolution of the **same** model as the final |

Two or three roles for the whole episode, not one for each shot: neighbouring shots made by different models do not look drawn by the same hand. She chooses, with the price of the whole episode in each option.

## 2. Read, never remember

- `models_explore` gives a model's own card: its exact id, seconds, resolutions, what it takes as input, and what cannot go together (in several, a first frame and references). Look it up by its id: the list has more than one page, and names on a page and ids differ.
- The price comes from the connector's own estimate for **that** call, with the same model, seconds, resolution and inputs (`estimate_video_cost`, `estimate_image_cost`, `estimate_audio_cost`, when it lists them). It changes from one account to another and from one week to the next: a price on a web page or in this guide is never `valor`.
- A model she sees on the site and the connector does not list: check that the connector is on the same account, ask her to reconnect it once, and only then say that it is not available here. Never price it by another of a similar name.
- An offer or free generations on her account is good news to tell her, never something to count on in the estimate.

## 3. The steps of a shot, from the cheapest

Go down only when the step before is right. Each is a take of its own, under a yes that names it:

1. **The words and the sketch**: no cost. `prontidao` closes here.
2. **The pictures** (`imagem:<name>`): the character's official face and body, the place, the object. Made once and well, and used in every shot.
3. **The first frame** (`imagem:<name>`): the shot as a still, with the pictures of who is in it and of the place, saying that the light is the one of the scene. Wrong framing is found here, for the price of a picture.
4. **The cheap take**: the same model as the final, from that first frame, at its lowest resolution or in its draft mode. As `teste:<name>` when the question is a movement, or as the `plano:<id>` itself when the plan is to keep the take and lift it.
5. **The finish** (`acabamento:<id>`): the accepted take, lifted.

A simple shot that this model has already made right skips the fourth step: a draft in front of a take that would come out right is only one more expense. A long shot, a new movement or a character never seen moving does not skip it.

## 4. The finish

A role of `geracao` with `faz` `acabamento` lifts the take she accepted, and is cleared like any other: `gastar-tomada` with `{"aprovacao", "alvo": "acabamento:P001", "papel": "<role>", "arquivo", "valor"}`. The answer gives in `pedido.de` the take to lift and its id in the service, and in `original` the request it was made with. The Crítico looks at it as at any take, and the lifted file then stands for the shot.

| What the frame shows | Finish |
|---|---|
| wide shots, flat drawing, large shapes | an **upscale** of the cheap take: a small part of the price of a new one |
| a face near the camera, fine lines, a small object that matters | a take already made at 720p or more, then an upscale. What came broken in a small picture (eyes, teeth, fingers) is only larger after an upscale |
| a take with exactly the acting she wants | the **final of its own draft**, on a model that has one: the same take, made again at full quality |

- Look at a piece of the frame at full size **before** choosing: if the face is broken there, no finish mends it.
- Keep the frame rate of the source. After a finish compare a face with the same second of the take: some upscalers redraw the skin and the line.
- Asking again with the same words at a higher resolution is **another shot**, not the same one. Only a first frame, a draft of the same model or an upscale keeps what she accepted.
- Seedance 2.5 on Higgsfield makes drafts at 480p for 3 credits a second and their final at 1080p for 16 or at 4K for 28, up to seven days later ([page read on 2026-12-31](https://higgsfield.ai/ko/@chinaapawpaw/blogs/seedance-2-5-playbook-draft-first-render-once)): with those numbers, drafts pay off from the second try on. The final asks for the same request as the draft, and for its id: hand both back with the take.

## 5. Which kind of model for which shot

Reasons, not names: the names change every few weeks. Two models fit? One draft of the same shot in each, with her yes, settles it for the whole Projeto.

| The shot | Look for |
|---|---|
| drawn, flat, stylised | a model known for drawing at a low price; a dear model of filmed look adds cost and pulls away from the drawing. MiniMax H3 was the usual one on 2026-12-31 |
| several people acting, many pictures, what one shot leaves to the next | a model that takes many references and keeps them; one with a draft mode is worth more |
| a long scene in one take, or cuts inside one request | a model that goes past 15 seconds and follows times (Happy Wan, up to 45) |
| a dance, a fight, a precise gesture | a movement taken from a reference clip, instead of words tried over and over. The clip has to be hers or free to use |
| letters, numbers, a map, a diagram | none: it is made at the montage |

## 6. Mend before paying again

When most of the take is right, in this order: use only its good seconds; correct the one thing with an edit of that clip, when the model has it; make again only the piece that failed, from its last good frame; make the whole again last. Quote each one: editing or extending can cost more for a second than making it new.

Two takes with one good half each are a cut, not a third take.

## 7. After each paid call

1. **What was charged** is in the list of transactions of her account, on the line of that generation, and never in the difference between two balances. It goes back as `cobrado`. When it is not what was quoted, stop before the next one and say so.
2. **What was delivered**: the seconds, the resolution and the shape of the file, measured. A call without its parameters written out comes back with the service's own choice.
3. **The id of the generation**, which goes back with the take (`idNoServico` of `avaliar-tomada`): the finish, the edit and the extension of it all ask for that id.

**A refusal by the service's moderation is the end of that request.** Never write it another way to get past, change models or take a picture out so that it goes through. Report what was refused, word for word. When the reason is clearly a word with two meanings, the Diretor may have that word changed **once**; refused again, the shot is staged in another way, decided with her.

## 8. When the Vídeo is made

Hand back with the last take: the takes and the credits of each kind of shot, how many shots came right at the first try, what the finishes cost, and what should be used again (the pictures, the first frames, the words that worked). It is what makes the estimate of the next episode honest.
