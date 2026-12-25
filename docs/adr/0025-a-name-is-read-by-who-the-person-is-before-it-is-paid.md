---
status: accepted
---

# A name is read by who the person is, and the reading is settled before the Narração is paid

The channel's voice reads a Portuguese script, and a name in it may be Portuguese, Portuguese with an English origin, or foreign. The same letters have several sounds: W is a V in Wagner and a U in Wellington. One Vídeo came out with "Randal" sounding "Randáu" and "Wesley Izabel" sounding like two people, and both doubts appeared only after the whole Narração was paid. The maintainer set the rule on 2026-12-25: a foreigner's name keeps its original pronunciation and is never made Portuguese, and a Brazilian's name is read the Brazilian way even when it came from English. We decided that the reading of every name is written down before anything is narrated, that it follows the person and not the spelling, and that the narration waits until the list is complete.

- **The list says who the person is; the studio derives the reading.** An entry holds the person's nationality, and a Brazilian's name needs its sound written in Portuguese syllables while a foreigner's needs the language. Asking directly for "native or Brazilian" would leave the decision to the spelling, which is where it went wrong.
- **The studio finds the names, and the paid call refuses a stretch with one that is not listed.** A list that depends on someone remembering to write it misses exactly the name nobody noticed. The check is in the server's `narrate`, before any call to a provider, for every folder inside a Vídeo.
- **A listed name decides its own words and nobody else's.** "Wesley" alone is the listed Wesley Izabel, and "Wesley Snipes" is someone the list does not have, or an American would be read the Brazilian way.
- **The script keeps its spelling.** The Dossiê, the captions, the alignment and the Prova all read the script. How a name sounds is told to the voice beside the text, or by a text only the voice receives.
- **A voice hears only the names of the stretch it is reading**, so a long list never becomes a long instruction in every call.
- **Only an ear approves a name.** The speech model writes "Wagner" whatever the voice said, so the transcription cannot judge a pronunciation. The studio answers the short list of names to hear, each with its minute, and a doubt found there reopens one stretch.

## Considered options

- **Write the names by their sound in the script.** It works in any voice, and it corrupts the text that the captions, the Dossiê and the reviews read.
- **One fixed instruction for the whole channel** ("read foreign names in the original pronunciation"). It is one line in the Kit, and it says nothing about which names are of Brazilians, which is the case the rule is about.
- **A phoneme markup (SSML, IPA).** The Gemini speech API has no field for it, and its guide describes the text as an exact transcript and the style as delivery.
- **Check by transcription.** Free, and blind to the problem: in the same test the speech model wrote the name it knows whatever the voice was asked to say.

## Consequences

- One more file per Vídeo, and one more step before the narration; a Vídeo with no unusual name lists its names as `comuns` and goes on.
- The finder reads capital letters, so it asks about places and organisations too, and it can miss a name that only ever opens a sentence and has no W, K or Y.
- The Gemini guide warns against names in the style, so the instruction was heard blind before this shipped ([test](../../raw/research/pronuncia-de-nomes/README.md)): 28 clips, seven phrases sent in four ways. Six phrases were right in every way, with nothing asked too; the seventh, a Dutch name, was wrong with nothing asked, almost right with its language and right with its sound. The instruction did no harm and was never read aloud, so it stays, and the name written by its sound stays as the repair. One take of each is not a rate of success.
