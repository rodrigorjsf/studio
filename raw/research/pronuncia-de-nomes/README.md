# Research: how a name is asked for, heard blind

Made and heard on 2026-12-25. Question: what should the studio send the Gemini voice so a name is said right: nothing, the person's origin, the sound of the name, or the text with the name written by its sound? The rule the names follow is the maintainer's: a foreigner's name keeps its original pronunciation, and a Brazilian's name is read the Brazilian way even when it came from English.

| File | What it holds |
|---|---|
| [chave-e-notas.json](chave-e-notas.json) | The letter of each version in each phrase and the maintainer's rating of each letter |

## How it was made

- Voice `Puck` of `gemini-3.8-flash-tts`, through the plugin's own provider code, one take for each of 28 clips: seven phrases, four versions. Estimated cost: US$ 0.0258, from the list price of the audio.
- Every clip had the channel's delivery in the style: "Sóbrio e investigativo, como a narração de um documentário, com tensão crescente e respeito; ritmo calmo, voz firme."
- **v1** sends only that. **v2** adds the origin and the language. **v3** adds the sound, in the plugin's own sentence. **v4** leaves the style alone and writes the name by its sound in the text.
- For the listening each clip was trimmed, matched in loudness inside its phrase and padded to one length (MP3, mono, 64 kbit/s, no tags), with letters drawn at random for each phrase after the last clip existed.
- The decision rule was written before the listening: certa 2, quase 1, errada 0; Brazilian names (phrases 1 to 4) and foreign names (5 to 7) decided apart; within one point of the best, the version the plugin already sends wins, because it keeps the text equal to the script. The plugin sends a Brazilian name with its sound (v3), and a foreign one with its language and, when the list has it, its sound (v2 or v3).

## Verdict

| | Brazilian names (of 8) | Foreign names (of 6) |
|---|---|---|
| v1, nothing | 8 | 4 |
| v2, origin | 8 | 5 |
| v3, sound in the style | 8 | 6 |
| v4, sound in the text | 8 | 6 |

- **Six of the seven phrases were right in every version**, with nothing asked of the voice: the W of Wagner and of Washington, Wesley Izabel as one person, Randal, Andrew Robertson and Francesco Schettino.
- **Jacob van Zanten was the one that failed.** With nothing asked it was wrong, with the language named it was almost right, and with the sound given, in the style or in the text, it was right.
- **The instruction was never read aloud.** No transcription has a word of it, and no clip is more than 0.4 s longer than its v1.
- **The transcription cannot judge a pronunciation.** `large-v3-turbo` wrote "Wagner, Waldir e Walter" for a text that said "Vágner, Valdír e Válter". For Francesco Schettino, all four rated right, it wrote "Aschettino" for v1 only.

## What it does not show

- One take for each version and phrase, by one listener: it says the instruction does no harm and helped once, not how often each version works.
- The names are in short sentences. The two doubts that started this ("Randal" and "Wesley Izabel" in a full Narração) did not come back here, so they may be of those takes, not of the names.
- Only `Puck` was heard. The other voices were not.

## The clips

`Letter` is the one heard. The first 16 digits of the SHA-256 are of the WAV as the provider answered it. The audio is not published: it is on the maintainer's computer and in a private page of his account.

| Phrase | Version | Letter | Rating | Text sent | Added to the style | Seconds | Heard by the speech model | SHA-256 |
|---|---|---|---|---|---|---|---|---|
| 1 | v1 | A | certa | Wagner, Waldir e Walter moravam na mesma rua. | (none) | 5.27 | Wagner, Waldir e Walter moravam na mesma rua. | `9203bab593338190` |
| 1 | v2 | B | certa | Wagner, Waldir e Walter moravam na mesma rua. | Pronúncia: Wagner, Waldir e Walter são nomes de brasileiros, lidos à brasileira. | 4.69 | Wagner, Waldir e Walter moravam na mesma rua. | `cd28c75d2058ce41` |
| 1 | v3 | C | certa | Wagner, Waldir e Walter moravam na mesma rua. | Pronúncia dos nomes neste trecho: "Wagner" soa "vágner"; "Waldir" soa "valdír"; "Walter" soa "válter". | 5.35 | Wagner, Waldir e Walter moravam na mesma rua. | `55165c464b51bc55` |
| 1 | v4 | D | certa | Vágner, Valdír e Válter moravam na mesma rua. | (none) | 4.16 | Wagner, Waldir e Walter moravam na mesma rua. | `eef11535f40462d8` |
| 2 | v1 | D | certa | Washington, Wellington e William trabalhavam juntos. | (none) | 4.65 | Washington, Wellington e William trabalhavam juntos. | `eaa6fe580f216a84` |
| 2 | v2 | B | certa | Washington, Wellington e William trabalhavam juntos. | Pronúncia: Washington, Wellington e William são nomes de brasileiros, lidos à brasileira. | 4.39 | Washington, Wellington e William trabalhavam juntos. | `b62d29a2ff0a0077` |
| 2 | v3 | C | certa | Washington, Wellington e William trabalhavam juntos. | Pronúncia dos nomes neste trecho: "Washington" soa "uóxinton"; "Wellington" soa "uélinton"; "William" soa "uíliam". | 4.15 | Washington, Wellington e William trabalhavam juntos. | `1015e1a83dea134c` |
| 2 | v4 | A | certa | Uóxinton, Uélinton e Uíliam trabalhavam juntos. | (none) | 4.66 | Washington, Wellington e William trabalhavam juntos. | `8cf9c7dc2c9b5802` |
| 3 | v1 | A | certa | Um pai, Wesley Izabel, procurava a filha em Bento Rodrigues. | (none) | 4.83 | Um pai, Wesley Isabel, procurava a filha em Bento Rodrigues. | `0f4ce7e97815d6cb` |
| 3 | v2 | D | certa | Um pai, Wesley Izabel, procurava a filha em Bento Rodrigues. | Pronúncia: Wesley Izabel é um homem brasileiro, um nome só, lido à brasileira. | 4.74 | Um pai, Wesley Isabel, procurava a filha em Bento Rodrigues. | `c05d0f071a375c3a` |
| 3 | v3 | C | certa | Um pai, Wesley Izabel, procurava a filha em Bento Rodrigues. | Pronúncia dos nomes neste trecho: "Wesley Izabel" soa "uéslei izabél". | 5.06 | Um pai, Wesley Isabel, procurava filha em Bento Rodrigues. | `505283a903162cbe` |
| 3 | v4 | B | certa | Um pai, Uéslei Izabél, procurava a filha em Bento Rodrigues. | (none) | 4.98 | Um pai, Wesley Isabel, procurava a filha em Bento Rodrigues. | `0811025ca77bb50a` |
| 4 | v1 | D | certa | Quem conta é o consultor Randal Fonseca. | (none) | 3.37 | Quem conta é o consultor Randall Fonseca. | `fc330146b64d1eec` |
| 4 | v2 | A | certa | Quem conta é o consultor Randal Fonseca. | Pronúncia: Randal Fonseca é brasileiro, lido à brasileira. | 2.93 | Quem conta é o consultor Randall Fonseca. | `8abbf7d07c171018` |
| 4 | v3 | B | certa | Quem conta é o consultor Randal Fonseca. | Pronúncia dos nomes neste trecho: "Randal Fonseca" soa "rândal fonsêca". | 3.34 | Quem conta é o consultor Randall Fonseca. | `229f5d7f7743d433` |
| 4 | v4 | C | certa | Quem conta é o consultor Rândal Fonsêca. | (none) | 3.21 | Quem conta é o consultor Randall Fonseca. | `6ad4d8913b3b2d20` |
| 5 | v1 | B | certa | O engenheiro Andrew Robertson assinou o relatório. | (none) | 3.61 | O engenheiro Andrew Robertson assinou o relatório. | `1e74f29729181c1a` |
| 5 | v2 | A | certa | O engenheiro Andrew Robertson assinou o relatório. | Pronúncia: Andrew Robertson é escocês; diga o nome na pronúncia original em inglês, sem aportuguesar. | 3.57 | O engenheiro Andrew Robertson assinou o relatório. | `b7098854b04456e5` |
| 5 | v3 | D | certa | O engenheiro Andrew Robertson assinou o relatório. | Pronúncia dos nomes neste trecho: "Andrew Robertson" é dito na pronúncia original em inglês, sem aportuguesar; soa aproximadamente "éndru róbertson". | 3.81 | O engenheiro Andrew Robertson assinou o relatório. | `3c99fd679613f6b4` |
| 5 | v4 | C | certa | O engenheiro Éndru Róbertson assinou o relatório. | (none) | 3.80 | O engenheiro Andrew Robertson assinou o relatório. | `9600f87a9bfac049` |
| 6 | v1 | B | certa | O comandante Francesco Schettino deixou o navio. | (none) | 3.65 | O comandante Francesco Aschettino deixou o navio. | `c391ccfc9893dc67` |
| 6 | v2 | C | certa | O comandante Francesco Schettino deixou o navio. | Pronúncia: Francesco Schettino é italiano; diga o nome na pronúncia original em italiano, sem aportuguesar. | 3.85 | O comandante Francesco Schettino deixou o navio. | `0d05b5f5091448bb` |
| 6 | v3 | A | certa | O comandante Francesco Schettino deixou o navio. | Pronúncia dos nomes neste trecho: "Francesco Schettino" é dito na pronúncia original em italiano, sem aportuguesar; soa aproximadamente "frantchésco squetíno". | 3.34 | O comandante Francesco Schettino deixou o navio. | `4d5b9dbc964a2300` |
| 6 | v4 | D | certa | O comandante Frantchésco Squetíno deixou o navio. | (none) | 4.05 | O comandante Francesco Schettino deixou o navio. | `916a352e6b95b5cf` |
| 7 | v1 | B | errada | O comandante Jacob van Zanten acelerou na pista. | (none) | 3.96 | O comandante Jacob Van Zanten acelerou na pista. | `158b06c5cfe41b10` |
| 7 | v2 | C | quase | O comandante Jacob van Zanten acelerou na pista. | Pronúncia: Jacob van Zanten é holandês; diga o nome na pronúncia original em holandês, sem aportuguesar. | 3.95 | O comandante Jacob Van Zanten acelerou na pista. | `e8d430ff0bd92942` |
| 7 | v3 | A | certa | O comandante Jacob van Zanten acelerou na pista. | Pronúncia dos nomes neste trecho: "Jacob van Zanten" é dito na pronúncia original em holandês, sem aportuguesar; soa aproximadamente "iácob fan zânten". | 3.58 | o comandante Jakob Van Zanten acelerou na pista. | `3c452d38f138b8a0` |
| 7 | v4 | D | certa | O comandante Iácob Fan Zânten acelerou na pista. | (none) | 3.70 | O comandante Jakob van Zanten acelerou na pista. | `4d20523c2f93cb96` |
