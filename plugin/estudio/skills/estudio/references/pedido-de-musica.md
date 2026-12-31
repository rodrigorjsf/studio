# How to ask an AI for music

The craft behind each version of a theme in `trilha.json`. The **Compositor** writes by it and the **Crítico de ficção** judges by it. It holds what is true of every service first, then what each service does on its own. Which service a Projeto uses is in `motor` of `trilha.json`, never here: when `motor` and this page disagree about a limit, `motor` wins, because it carries the day it was read. Everything below about a service was read on **2026-12-31** at the address given; read it again when it is older than two months or when a request is refused for a limit.

## Before the words

1. **What is it for?** One line: whose theme, in which state, doing what the picture does not do. If that line is not there, no request will fix it.
2. **Is somebody speaking over it?** Then it is instrumental, thin in the middle of the range (where a voice lives), with few attacks.
3. **How long?** The scene plus 3 to 5 seconds of tail. A piece that ends on its own is worth more than one that is faded.
4. **What has to be the same as in the other versions?** The tune, the key, one instrument. Write these three first and in the same words every time.

## The request, part by part

Write it in English, as one paragraph a musician could play from, in this order:

| Part | Say | Not |
|---|---|---|
| Kind and place | `Sparse chamber piece for a coastal story, recorded close in a small wooden room` | `epic emotional soundtrack` |
| Who leads and who supports | `nylon-string guitar leads; low flute answers; soft hand drum, no other instruments` | `beautiful instruments` |
| Tempo, key, metre | `84 BPM, in A minor, 4/4` | `medium speed` |
| The tune | `a three-note motif that rises and falls back to where it began, heard alone in the first bar` | `a memorable melody` |
| Movement in time | `starts with guitar alone; flute enters at 12 seconds; everything stops at 24 seconds; the motif returns once, slower` | `builds up` |
| Voice | `instrumental only`, or the fixed description of the singer and the language of the words | the name of a singer |
| The ending | `ends on one held note that rings out` | nothing |

- **One mood for each stretch.** Two opposite moods in the same sentence average into neither. Give each its own stretch and its own second.
- **Physical words beat adjectives**: bowed, plucked, breathy, close, distant, muffled, dry, ringing.
- **A silence is an instrument.** Ask for it with its second: `complete silence from 24 to 26 seconds`.
- **Few negatives, and in their own field** (`evitar`) when the service has one: naming an instrument in the request, even to forbid it, can bring it in.
- **Nobody's name**: no artist, band, composer, film, game, label or song. Services refuse it, and it copies what is not hers. Say the instrument, the room, the decade and the feeling.
- **Sung words** are hers or the studio's own, in the language of the story, one idea a line, with vowels that can be held at the end of a line.

## The versions of a theme

A viewer recognises a tune, not a key signature. Keep the motif, and change one or two of these for each state:

| State | Usually changes |
|---|---|
| First meeting | the motif alone, one instrument, slow |
| Everyday | tempo up, light rhythm |
| Danger | the motif in pieces, low register, a drone under it, no cadence |
| Loss | the motif with its last note missing, or played by the wrong instrument |
| Return | the whole motif for the first time with everyone playing |

When the service takes a piece of audio as a reference, send **the approved first version**, never somebody else's music: it holds a theme together better than any words.

## One change at a time

Judge a piece against its version, name the one thing that is most wrong, change only that and keep the rest word for word. Three tries that did not get closer mean the version is wrong, not the wording: go back to what it is for. What came good stays in the record with its request and its parameters, and the next version starts from there.

## Each service

### ElevenLabs Music
Sources: [best practices](https://elevenlabs.io/docs/overview/capabilities/music/best-practices.md), [composition plans](https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans.md).

- Follows tempo and key written as `130 BPM`, `in A minor`; understands musical and plain words.
- `instrumental only` for no voice; for a voice, its delivery, and when it starts (`lyrics begin at 15 seconds`).
- Lengths in seconds; the arrangement told in the order it happens.
- A **composition plan** takes the piece in sections of 3 to 120 seconds each, up to 30, 3 seconds to 10 minutes in all, each with its own styles to have and styles to avoid (up to 50 of each, in English). Use `secoes` for it: it is the surest way to put a silence or an entrance where the picture needs it.
- A copyrighted name in a plan is refused (`bad_composition_plan`) with a suggested plan without it.

### Lyria (Google)
Sources: [prompt guide](https://ai.google.dev/gemini-api/docs/lyria-prompt-guide), [Lyria 3 Pro guide](https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-lyria-3-pro).

- Order that works: genre, mood, instruments, tempo, voice, words. Tempo as BPM, key by name.
- Section tags (`[Intro]`, `[Verse]`, `[Chorus]`, `[Bridge]`, `[Outro]`) and times to place an entrance; `Instrumental` for no voice.
- The Pro model makes up to about 3 minutes. Every piece carries an inaudible mark that says an AI made it.

### Suno
Source: [a user's guide](https://www.blakecrosley.com/guides/suno), not the maker's own page: check what matters on hers.

- Made on its site: `rota` is `site`, and she pastes the request.
- The style field works best with **4 to 7 descriptors**, the most important first. It does not follow an exact BPM (`aceitaBpm: false`: say `slow`, `walking pace`, `driving`), and a negative there tends to call what it forbids.
- Structure goes in the words field, with tags in brackets (`[Intro]`, `[Instrumental]`, `[Silence]`, `[Outro]`).
- The right to publish depends on the plan she had **on the day the piece was made**.

### Another service
Fill `motor` from its own documentation: longest piece, sections, tempo, language of the request, parameters, right to publish, and the day. Then make one short, cheap piece whose answer is known (one instrument, 90 BPM, 20 seconds) and measure it: what comes shows what the service follows.

## What the studio can and cannot check

`medir-musica` reads length, loudness, peak, how much the level moves, silences and pulse. It does not know whether the tune is there, whether a note is wrong or whether it moves anybody: her ear does. The pulse of a free, breathing piece may be reported as none, and a tempo as its half or its double: neither is a fault by itself.
