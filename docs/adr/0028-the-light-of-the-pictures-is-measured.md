---
status: accepted
---

# The light of the pictures is chosen by name and measured, and a Short has captions of its own

The published Vídeos of the first channel averaged a brightness of 33 to 49 of 255: the grade of `enquadramento.json` was free numbers, the ones in use halved the light and took about nine tenths of the colour, and nobody checked the finished frame. Its Shorts inherited the captions of the long Vídeo, and the spoken word was red on gray at 1.1 to 2.7:1. We decided that what a viewer cannot see is a number the studio measures, and that the bright look is the default.

- **A look has a name.** `tom` takes `"claro"` or `"sombrio"`, for the whole Vídeo and for one shot, or numbers as before. The dark look stays, as a choice made where the words ask for it. Both looks live in one file the template and the Prova read (`tons.json`).
- **The Prova measures the finished frame, not the setting.** A mild grade over a dark picture is still dark, so the check reads the render: the pictures average at least 65, and one that is not marked `"sombrio"` is at least 40. `claridade` estimates the same from the files, before hours of render.
- **A channel or a Vídeo can still be dark.** `canal.visual.tom` `"sombrio"` in the Kit, or `"sombrio"` at the top of a Vídeo's framing file, is a choice, and the check stands aside and says who made it. Dark numbers are not: they are how the problem came in.
- **A Short's captions are not the long Vídeo's.** They are read on a phone, so the studio gives them a style of its own (large outlined capitals, the spoken word in yellow), which the Kit's `legendas.curtos` changes or turns off.
- **An outline makes captions readable over any picture.** With `legendas.contorno` the contrast is a property of the Kit, checked once. Without it the Prova holds the colours against the picture behind them and leaves the check inconclusive when it is low: the measure does not see the captions' shadow, and a Kit approved before this must not stop a render. A new Narrado Projeto starts with the outline.

## Considered options

- **Better numbers in the Motion designer's example.** It is what failed: the numbers were already a persona's choice, and nothing said when they were wrong.
- **A brighter filter over everything.** It would wash out the pictures that came well lit and hide the ones that came dark.
- **Asking a Crítico to judge the light.** Two Críticos approved those Vídeos. A mean is cheap, repeatable and does not get used to the dark.
- **Changing the Kit's caption style for the whole channel.** A long Vídeo is often watched with the player's own captions, and the size a phone needs covers a horizontal frame.

## Consequences

- A Vídeo already being built with dark numbers fails the Prova until its `tom` is changed or the dark look is asked for by name.
- The limits (65, 40) were set between the published Vídeos (33 to 49) and four prototype looks the owner approved (99 to 192). They live in `limites.mjs`.
- A Short made before this keeps the captions it had. A caption change approved for one long Vídeo (ADR 0024) reaches its Shorts only where the Short style does not set the field.
