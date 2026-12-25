---
status: accepted
---

# What would stop or waste a paid call is checked before it

Making four long Narrado Vídeos stopped halfway more than once for reasons that could be known before the work went on: the Gemini balance ran out during a narration (HTTP 402), the images of a Vídeo stopped at 31 of 50 when the monthly spend cap of the Google project was reached, and the studio then told the owner that the key was wrong, because the cap came as HTTP 403. A day's narrations also run out: this studio was seen to get about 100 a day, and one long Vídeo takes 55 to 70.

The other waste was in the pictures. An image that showed the wrong era or the wrong number of people was found by the Guardião da marca after it was paid for, and drawn again.

We decided:

- **One check before the paid work.** The services server's `check_before_spending` runs before a Gemini narration and before the images. It answers whether Gemini takes a paid request now, how many narrations are left today and how much the Vídeo may still spend, which is the room her monthly cap needs.
- **The check is itself a paid request**, the smallest there is (16 output tokens, under USD 0.001). Google has no call that reads the balance or the cap, and the free call behind `test_key` also passes with an empty balance. A bad key, or a project with its billing or its access off, refuses it too, and stops the work; a refusal of the check's own request says nothing and stops nothing.
- **It says what it does not prove.** A pass means the money is not over, never that it is enough. The Diretor tells her the room the work needs under the cap, because only she can see the cap in Google AI Studio. The number is what the studio would still let the Vídeo spend, not the whole cap: Google counts every use of the project, and the ledgers do not.
- **The narrations of the day are counted from the ledgers** of every Vídeo of the Estúdio, by Google's day (midnight, Pacific time). The daily limit is a constant of the studio (`NARRACOES_GEMINI_POR_DIA`, 100), since Google shows the real one only inside AI Studio. So the count warns and never stops: a batch still ends at Google's own refusal, and keeps what it made.
- **A reached spend cap is its own class of limit.** `no-balance` carries `limite` `saldo` (empty balance), `teto` (the project's cap, which she raises) or `teto-da-conta` (the cap Google sets on the billing account by its tier, which she cannot raise herself), from a key test, a narration, an image or a review alike. The caps are read from the message of the refusal ("Spend cap breached"), because no field of the answer is known to name them. What each asks of her is written once, in the novo-projeto skill.
- **Every image request says three facts**: the era (`era`), what did not exist yet in it (`absent`) and exactly how many people are in the picture (`people`). The server refuses, before anything is paid, a request that misses one, a prompt that names what the list excludes and a prompt that counts another number of people, and writes the facts into the request. The list may be empty only for the present and the last 15 years. A thumbnail that is a before and after of two eras gives each half its own era and list. The prompt sheet for Google Flow asks for the same.
- **The list goes in as part of the scene** ("with no sign of anything newer, such as …"), and the persona says in the prompt what stood there instead: Gemini's guide asks for the scene described as it is and not for prohibitions.

Considered and rejected:

- **Asking her for the balance or the cap** before each Vídeo. It is one more question, and the answer is old by the time the work ends.
- **Refusing to start when the count says that the narrations do not fit.** The limit is what was observed, not a published number, and stopping early would waste a day when it is higher.
- **A journal of every request, kept by the server.** It would count auditions and lost calls too, at the price of one more file in the Estúdio. The ledger already holds what each Vídeo paid.
- **Three new fields in the Plano.** Its `visual` already names the era, the place, the object and the quantity. The persona that asks for the image turns them into the request, and the critics judge the result against the words.

Costs:

- An audition of voices, or narration made with the same Google project outside the studio, is not in the count.
- If Google changes the words of the refusal, a reached cap reads as a bad key again, with Google's own words after it. The wording of the 429 cases comes from what people report in Google's forum, not from a Vídeo of ours.
- The three facts are what a model says of its scene. The server holds that they are there and refuses only the contradictions with the prompt that it can read (a counted group, a person where there is nobody, an excluded thing by its name): the persona compares the rest, and whether the picture kept them is still looked at after it is drawn. A list of English words finds the people, so an unusual one passes, and a refusal that misread the prompt costs a rewording and no money.
- Whether the three facts lower the number of images drawn twice is not measured yet: the first Vídeo made with them will say.

Builds on [0011](0011-narrated-scripts-rest-on-a-source-dossier.md).
