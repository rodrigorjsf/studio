# Names in the narration

Read this before you write `narracao/pronuncia.json`, the list that says how the names of one Narrado Vídeo sound. `narracao` says which names are missing (`pronuncia.faltam`), and `narrate` refuses to spend anything until each one is there. The script keeps every name as it is spelled; only the voice receives the sound.

## The rule

**The person's nationality decides, not where the name comes from.**

- **A Brazilian** is read the Brazilian way, even with an English name: Wesley Izabel is "uéslei izabél".
- **A foreigner** keeps the pronunciation of the name's own language, never adapted to Portuguese: Francesco Schettino is said in Italian.
- **When you know how the person says it** (an interview, the family, the press that covered the case), that wins over the tables below. Write it in `fonte`.
- **Anything else** (a company, a ship, a foreign word) is read the way Brazilian news reads it: `brasileira` for Volkswagen, `original` for a title nobody adapts.

Take the nationality from the Dossiê's sources. If they do not say it, look it up before you narrate; never guess it from the name.

## The list

```json
{
  "schemaVersion": 1,
  "nomes": [
    {
      "nome": "Wesley Izabel",
      "tipo": "pessoa",
      "quem": "pai de uma das vítimas",
      "nacionalidade": "brasileira",
      "som": "uéslei izabél",
      "fonte": "nome inglês de um brasileiro: W com som de U"
    },
    {
      "nome": "Francesco Schettino",
      "tipo": "pessoa",
      "quem": "comandante do navio",
      "nacionalidade": "italiana",
      "idioma": "italiano",
      "fonte": "Dossiê, afirmação a12"
    },
    {
      "nome": "Volkswagen",
      "tipo": "outro",
      "quem": "montadora",
      "leitura": "brasileira",
      "som": "fólquisváguen",
      "fonte": "como a imprensa brasileira diz"
    }
  ],
  "comuns": ["Minas Gerais", "Bento Rodrigues", "Ministério Público"]
}
```

| Field | What it holds |
|---|---|
| `nome` | The name exactly as the script writes it. The whole name also covers a part of it said alone ("Izabel"), never the same word in another name: "Wesley Snipes" is missing until it has an entry of its own. When a word said alone belongs to two names that sound different, `faltam` asks for that word: give it an entry with the person meant there. |
| `tipo` | `pessoa` or `outro`. |
| `quem` | Who or what it is, in one line. |
| `nacionalidade` | Only a person, and required: it decides the reading. A person takes no `leitura`. |
| `leitura` | Only `outro`: `brasileira` or `original`. |
| `idioma` | Required when the name is read in its own language: that language. |
| `som` | Required when it is read the Brazilian way: what is heard, spelled as a Brazilian would write it, in lower case, with an accent on the stressed vowel and **one word for each word of the name**, so a part said alone finds its sound. For a name read in its own language it is an approximation, and the file does not require it: give it whenever the language is not one the voice hears every day in Brazil. In a blind test a Dutch name (Jacob van Zanten) came out almost right with the language alone and right with its sound ("iácob fan zânten"); an English and an Italian name were right without it. |
| `trocarNoTexto` | `true` writes `som` in place of the name in what the voice receives. Use it when you narrated the name with the instruction and it still came out wrong. |
| `fonte` | Where the reading comes from: a URL, a Dossiê claim, or the rule below you applied. |

`faltam` can carry a word that is no part of the name, because it opens the sentence ("Morreu Paula"): put that word alone in `comuns` ("Morreu") and list the name as it is ("Paula"). It can also join two things that are not one name ("Itália Schettino", "Capitão Schettino"). Never list the joined words, or the voice is told to read both that way: list each word alone, the surname in `nomes` with its person's reading ("Schettino") and the other word in `comuns` or `nomes`.

`comuns` lists the names any Brazilian reads right from the spelling, with nothing to add. A foreign person never goes there, and neither does a name with W, K, Y or a spelling Portuguese does not have (`grafiaEstrangeira: true` in `faltam`): the list refuses it. The studio cannot see every foreign word: one with no capital letter and no W, K or Y ("design", "cockpit de voo"), or a French or Spanish name spelled with ordinary letters ("Bateau Mouche"), is yours to notice and put in `nomes`.

## How the letters sound in Brazil

Weigh every reading of the letter before you choose one, and say in `fonte` why you chose it.

| Letters | Readings | How to choose |
|---|---|---|
| W | **V**: Wagner (vágner), Walter (válter), Waldir (valdír), Oswaldo (osváldo). **U**: Washington (uóxinton), Wellington (uélinton), William (uíliam), Wilson (uílson), Wesley (uéslei) | V in names of German origin or long at home in Brazil; U in names of English origin. Some are heard both ways (Wanderson, Weverton, Wallace): look for how the person or the press says it. |
| K | "c" of casa, "qu" of quilo: Kátia (cátia), Kelly (quéli) | One reading. |
| Y | **i**: Yara (iára), Pitanguy (pitanguí), Evelyn (évelin). **ai**: Ryan (ráian), Bryan (bráian) | i, except in English names whose Y is "ai". |
| H | **silent**: Helio (élio), Hélder (élder). **strong r**: Hamilton (râmilton), Harrison (rérrisson) | Silent in Portuguese names, strong r in names of English origin. |
| J | **j**: Jorge, Jamile. **dj**: Jackson (djéquisson), Jonathan (djônatan) | "dj" in names of English origin. |
| CH, SH | "x": Sheila (xêila), Charles (xárles). CH is also "c": Christian (crístian) | "c" before R and in Greek or Italian names. |
| TH, PH | t, f: Ruth (rúti), Raphael (rafaél) | One reading. |
| Consonant at the end | a short "i" after it: Robert (róberti), David (dêividi or davíd) | Ask which one the person uses. |
| L at the end | "u": Izabel, Randal | Write the l, the voice does the rest. |
| Double letters | one sound: Mello, Anna | Read as a single letter. |

For a foreigner the same letters follow the person's language, which is why `idioma` is required: W is "v" in German and Polish; SCH is "sk" in Italian and "x" in German; J is "i" in German and Dutch and "rr" in Spanish; CH is "k" in Italian and "tch" in Spanish and English.

## What the voice receives

- **Gemini** takes an instruction with each stretch, naming only the names that stretch says. The text it reads is the script, word for word. It says most names right by itself, so the instruction is a guard for the rare ones, and a take can still miss: the names to hear are for that.
- **The other voices take no instruction.** They receive a name that has a `som` already written by its sound, and a foreign name with no `som` as it is spelled.
- `narrate` answers `nomes` for each stretch: `como` is `instrucao`, `texto` (written by its sound) or `sem-indicacao` (the voice got nothing, so listen to it first).

The alignment and the Prova compare the audio with the script, never with what the voice received, so writing a name by its sound breaks neither.
