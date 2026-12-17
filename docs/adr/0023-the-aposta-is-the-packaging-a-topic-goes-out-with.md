# The Aposta is the packaging a topic goes out with, and one persona writes it

A Narrado Vídeo can be proved correct and still be one that few people click or watch to the end. The rejections that cost most were found after the money was spent: attraction and value. Nobody owned the click: the Diretor wrote the titles while running everything else, the Artista generativo invented the thumbnail's scene, and the packaging came after the script, so the Vídeo's promise was never what the script was written to keep.

We decided, for the Aposta ([spec #225](https://github.com/rodrigorjsf/studio/issues/225), ticket #228):

- **A topic goes out as an Aposta.** It is the topic and its angle plus the promise in one sentence, two or three different titles of at most 100 characters (YouTube's limit), the thumbnail's phrase (two to four words, never equal to a title) and the thumbnail's scene in words.
- **A new persona writes it: the Estrategista de embalagem, an Autor.** It reads the evidence of each topic and writes its Aposta, with the reason it is recommended and what it rests on. It never judges its own work, never draws a thumbnail and never talks to the Criadora; only the Diretor does.
- **A topic with no good packaging does not enter the shortlist, which holds at most three Apostas.** The Diretor shows them at the topic Gate that already exists, with the reason for his recommendation, and says that an Aposta is a bet and never a forecast. There is no new Gate: she chooses topic and packaging in one stop, before anything is spent on voice or images.
- **The command holds the rules.** `escolher-tema` requires the four parts and refuses each by its name, a title over 100 characters, two equal titles, a phrase outside two to four words and a phrase equal to a title; `conferir-apostas` applies the same rules to the persona's list and refuses a list over the limit. A prompt cannot hold a number, so the persona runs the check on its own work.
- **The Vídeo keeps the Aposta and the history returns it.** The four parts are fields of the Vídeo document, written by `escolher-tema` alone: `registrar-video` refuses them, so a later command can guard a change to the promise. A Vídeo from before this decision reads without an error, has no Aposta in the history and is never asked for one. No Estúdio is migrated.
- **Every number lives with the other limits of the spec** in `scripts/lib/limites.mjs`: the three Apostas, the two or three titles, the 100 characters and the two to four words.

Considered and rejected:

- **The Diretor keeps writing the titles.** He runs everything else, and nobody owns the click; the packaging would stay last.
- **A Gate of its own for the Aposta.** It costs her a stop to decide what she already decides when she picks the topic.
- **Rules only in the persona's prompt.** A count or a length held by prose is a count nobody checks, and the same rule would live in two places.
- **Requiring an Aposta of every Vídeo, old ones included.** It would block work in progress after an update.

Costs:

- One more persona call between her confirming the demand and the topic Gate, and more words on the Gate.
- The command can measure a title's length and a phrase's words, never whether a promise is true or a title is good: that stays with the persona and with her.
- The limits rest on no measurement: they are adjustable defaults.

Builds on [0017](0017-the-channel-learns-from-pasted-numbers-as-hypotheses.md): the niche class, the evidence and the repeated-topic refusal of the topic Gate work as before. The option to keep the Aposta hers under Autonomia `alta` amends [0015](0015-autonomia-alta-is-result-first.md) and comes with the ticket that builds it; the thumbnail layouts and the variety check of the same spec are added to this record by the tickets that build them.
