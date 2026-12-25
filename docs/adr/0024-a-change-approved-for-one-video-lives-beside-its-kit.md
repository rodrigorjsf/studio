---
status: accepted, not built
---

# A change approved for one Vídeo lives beside its Kit, not inside it

She can approve, for one Vídeo, a look the channel's Kit de marca does not have (dark cards over a Kit with a white background, for example). Until now that was one line of prose in `video.md`, "O que muda do Kit", which personas read and no render did: the Vídeo came out with the channel's look, and the only fix offered was to change the whole channel ([#263](https://github.com/rodrigorjsf/studio/issues/263)). We decided that the approved change is data of its own, kept beside the Vídeo's Kit and laid over it.

- **The Vídeo's own Kit stays the one file every reader opens.** A command records the change, checks the result as it checks any Kit, and writes the Vídeo's own Kit with the change already in it. The renders and the Críticos need no second place to look.
- **The change is also kept apart, holding only the fields she approved.** When the Vídeo takes a newer Kit, the newer Kit comes in whole and the change is laid over it again. Where both touch the same field, the Vídeo's change wins: she approved it for this Vídeo, and the channel's change was never about it.
- **Only the look can change for one Vídeo**: colors, fonts, captions and motion. The voice, the platforms, the credit budget and the channel's identity are the channel's.
- **A Short made after the change starts with it**, since it copies its long Vídeo's Kit.

## Considered options

- **Editing the Vídeo's own Kit and keeping nothing else.** The file already exists and it is the smallest change, but the Kit then cannot say which fields she approved for this Vídeo and which came from the channel, so taking a newer Kit would erase her choice in silence.
- **Taking a newer Kit replaces everything, with a warning.** It is simple, and it asks her to remember and approve again what she had already approved.
- **Every reader lays the change over the Kit itself.** No copy could go stale, but dozens of readers open the Vídeo's Kit today, and one that forgot the second step would draw or judge the wrong look.
- **Any field of the Kit.** A Vídeo with another voice or other platforms is another channel's Vídeo, and the QC, the Texto do post and the Shorts read those fields.

## Consequences

- Two files have to agree, so one command writes both and nothing else writes either.
- A change laid over a newer Kit can break it (a title that no longer reads over a new background). The check runs again at that moment and refuses, and she decides.
- `video.md` keeps "O que muda do Kit" for what she said in words; the look in it stops being only words.
