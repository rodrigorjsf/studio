---
status: accepted
---

# A long Vídeo asks once for the like, the subscription and the bell

The maintainer asked for the animation many channels use, the like, the subscription and the bell, in the long Vídeos of a Narrado Projeto, during the narration, near the middle or wherever research says it works better. The published Vídeos had none. The channel's subject is tragedy, so where it falls matters more than how it looks.

We decided:

- **The template draws it, the Motion designer places it.** The Convite is a panel at the foot of the picture for 5.5 seconds, in the Kit's colours and font: a pointer presses like, "Inscreva-se" and the bell, each with a soft click made by calculation ([0033](0033-sound-effects-are-made-by-calculation.md)). The Narração says nothing about it, never stops and is not made again. Its moment is one word, `convite` in `construcao/enquadramento.json`.
- **The whole of it falls between 50% and 80% of the Vídeo**, on the start of a sentence, over shots that are neither a card nor `sentir` and whose `clima` is `calmo`. `momentos-do-convite` lists what is left, and says which ones open a chapter.
- **The words are read by a persona.** The brief says the first calm stretch after the climax, and never death, victims, a rescue, mourning or a survivor's account. No command can tell those, and the Guardião da marca rejects one that got through.
- **It is asked for, and can be refused.** The full render of a 16:9 Vídeo of three minutes or more is refused with `missing-convite` while it has neither a moment nor `false`, because a step that is only advised gets forgotten. A Vídeo with no moment left goes on without one. `canal.convite` `false` in the Kit turns it off for the channel, `"convite": false` for one Vídeo.
- **A Short has none**, and neither has a Gravado Vídeo.

## What the numbers rest on

No study was found that measured this on YouTube, and the channel's own retention was not at hand. What was read on 2026-12-30:

- vidIQ advises 60 to 80% of a video for the subscription, "after you've delivered the main value", with no data behind it (<https://vidiq.com/blog/post/youtube-cta/>).
- Wistia, over 80 million videos, found that calls in the middle converted 20.6%, at the start 17% and at the end 11.9%. They are business videos that ask for an address, on another player (<https://www.mediapost.com/publications/article/383025/middle-most-message-where-to-put-ctas-in-videos.html>).
- YouTube's policy allows it: "You're allowed to encourage viewers to subscribe, hit the like button, share, or leave a comment." Rewards and exchanges are what it forbids (<https://support.google.com/youtube/answer/3399767?hl=en>).

The two agree on the second half and not the end. The limits are in `template/src/_shared/convite.json`, read by the template and the studio, so that the channel's own numbers can move them.

## Considered options

- **The exact middle of every Vídeo.** In a tragedy it is often the climax.
- **A spoken line.** YouTube lights its real button up when somebody says the words, which a silent panel does not get. It changes a locked Narração and costs a new one, and the maintainer asked for an animation. It can be added to a script later.
- **A sticker file with a transparent background.** It has a licence, a colour and a language of its own.
- **The first minute.** vidIQ also advises the like there. A viewer has been given nothing yet, and that minute is held to a rule of its own ([0034](0034-what-loses-a-viewer-is-measured-and-advises.md)).

## Consequences

- A Vídeo built before this and rendered again is asked for its Convite.
- The clicks are in the mix: a Convite written or moved after it makes it stale. The preview ends before any Convite starts, so it stays as it is.
- Nobody has judged the clicks by ear, and no Vídeo has been published with it. The retention around its second is what will say if it stays where it is.
