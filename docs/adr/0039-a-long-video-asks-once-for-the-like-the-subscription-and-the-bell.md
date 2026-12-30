---
status: accepted
---

# A long Vídeo asks once for the like, the subscription and the bell

The maintainer asked for the animation many channels use, the like, the subscription and the bell, in the long Vídeos of a Narrado Projeto, during the narration, near the middle or wherever research says it works better. The published Vídeos had none. The channel's subject is tragedy, so where it falls matters more than how it looks.

We decided:

- **The template draws it, the Motion designer places it.** The Convite is a panel at the lower part of the picture for 5.5 seconds, in the Kit's colours and font, above the captions when the Kit burns them. The Narração says nothing about it, never stops and is not made again. Its moment is one word, `convite` in `construcao/enquadramento.json`.
- **Only the subscription is clicked.** The maintainer saw a first version, where a pointer pressed the three one after the other, and asked for a better click on the one thing that grows the channel most. A pointer comes for "Inscreva-se" alone, the button gives way, springs back and turns into "Inscrito", with one soft click made by calculation ([0033](0033-sound-effects-are-made-by-calculation.md)). The like and the bell light up by themselves, with no pointer and no sound.
- **The whole of it falls between 50% and 80% of the Vídeo**, over shots that are neither a card nor `sentir`, whose `clima` is `calmo` and whose own look is not `sombrio`. A shot that goes on with a drawing, a maquette or a collage has the `clima` of the one that opened it. `momentos-do-convite` lists the sentences that are left, every shot each one covers and the sides with no mark, and says which ones open a chapter. The list offers starts of sentences; a word inside one is accepted too, because only a person knows when a pause matters less than the picture.
- **The words are read by a persona.** The brief says the first calm stretch after the climax, and never death, victims, a rescue, mourning or a survivor's account. No command can tell those, and the Guardião da marca rejects one that got through.
- **It is asked for, and can be refused.** The full render of a 16:9 Vídeo of three minutes or more is refused with `missing-convite` while it has neither a moment nor `false`, because a step that is only advised gets forgotten. A Vídeo with no moment left goes on without one, and the answer says so (`semConvite`). `canal.convite` `false` in the Kit turns it off for the channel, `"convite": false` for one Vídeo.
- **A Short has none**, however long it is, and neither has a Gravado Vídeo.

## What the numbers rest on

No study was found that measured this on YouTube, and the channel's own retention was not at hand. What was read on 2026-12-30:

- vidIQ advises 60 to 80% of a video for the subscription, "after you've delivered the main value", with no data behind it (<https://vidiq.com/blog/post/youtube-cta/>).
- Wistia, over 80 million videos, found that calls in the middle converted 20.6%, at the start 17% and at the end 11.9%. They are business videos that ask for an address, on another player (<https://www.mediapost.com/publications/article/383025/middle-most-message-where-to-put-ctas-in-videos.html>).
- YouTube's policy allows it: "You're allowed to encourage viewers to subscribe, hit the like button, share, or leave a comment." Rewards and exchanges are what it forbids (<https://support.google.com/youtube/answer/3399767?hl=en>).

vidIQ points at the second half, and Wistia at the middle over the start and the end. Both leave the end out. The limits are in `template/src/_shared/convite.json`, read by the template and the studio, so that the channel's own numbers can move them.

Why the subscription, of the three (read on 2026-12-30):

- It is the one a channel is measured by: "Get 1,000 subscribers with 4,000 qualified watch hours in the last 12 months" is what lets it earn from ads, and neither likes nor bells are asked for (<https://support.google.com/youtube/answer/72851?hl=en>).
- It goes on working after the Vídeo: "The YouTube channels you've subscribed to help to recommend other videos you may like." A like also counts there, for what it says of one video (<https://support.google.com/youtube/answer/16089387?hl=en>).
- The bell depends on it: "To get all notifications from a subscribed channel, tap the Notification bell" (<https://support.google.com/youtube/answer/4489286?hl=en>).

None of these pages measures the three against each other. That the subscription weighs most is our reading of them.

## Considered options

- **The exact middle of every Vídeo.** In a tragedy it is often the climax.
- **Three clicks, one on each.** It was the first version. Three equal clicks say that the three weigh the same, and take the whole 5.5 seconds.
- **A spoken line.** YouTube lights its real button up when somebody says the words, which a silent panel does not get. It changes a locked Narração and costs a new one, and the maintainer asked for an animation. It can be added to a script later.
- **A sticker file with a transparent background.** It has a licence, a colour and a language of its own.
- **The first minute.** vidIQ also advises the like there. A viewer has been given nothing yet, and that minute is held to a rule of its own ([0034](0034-what-loses-a-viewer-is-measured-and-advises.md)).

## Consequences

- A Vídeo built before this and rendered again is asked for its Convite.
- The click is in the mix: a Convite written or moved after it makes it stale. The preview ends before any Convite starts, so it stays as it is.
- The studio knows where a mark was drawn and refuses the side it is on. What a picture, a drawing or a collage shows in that corner is for the Motion designer and the Guardião da marca to look at, in every shot the Convite runs into.
- A judge from outside the studio is told of it: the brief of the second opinion names its second, or that judge rejects a panel nobody spoke of.
- Nobody has judged the click by ear, and no Vídeo has been published with it. The retention around its second is what will say if it stays where it is.
