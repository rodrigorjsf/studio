---
title: Studio personas
type: entity
updated: 2026-12-17
sources: [../sources/estudio-profissional-de-video-report.md, ../sources/modelos-opus-sonnet-5-5.md, ../sources/grilling-estudio-plugin-2026-09-29.md, ../sources/grilling-channel-strategy-and-painel-2026-12-14.md]
---

# Studio personas

Roles of a professional post-production studio and their compressed solo-creator chain, as the plugin's persona set.

| Family | Roles |
|---|---|
| Creative | creative director, art director, strategist, scriptwriter/copywriter |
| Execution | assistant editor, editor, motion designer, colorist, sound designer/mixer, captioner, thumbnail designer |
| Evaluative | creative review (CD/AD), QC |
| Review / coordination | producer/account lead (consolidates feedback, owns revision budget), post supervisor, client (final sign-off) |

Compressed chain for a solo creator: **Director** (producer + CD + client liaison) → Strategist → Writer → Assistant Editor → Editor/Motion → Finishing (color, sound, captions) → **QC critic** → Delivery. Specialists join only when the format needs them. The critic must never be the maker.

Current repo: one "diretor de vídeo" persona in `CLAUDE.md` wears all hats; producer/intake persists nothing and no evaluator is independent.

Related: [approval-gate](../concepts/approval-gate.md), [qc-technical-vs-editorial](../concepts/qc-technical-vs-editorial.md), [plugin-architecture](../concepts/plugin-architecture.md).

## Adopted cast (grilling 2026-09-29)

| Persona | Runs as | Model · effort |
|---|---|---|
| Diretor | main-thread skill | Opus 5.5 · medium |
| Entrevistador | main-thread skill | Opus 5.5 · medium |
| Roteirista-estrategista | subagent | Opus 5.5 · medium |
| Diretor de arte | subagent | Opus 5.5 · medium |
| Motion designer | subagent | Opus 5.5 · medium |
| Assistente de edição | subagent | Sonnet 5.5 · high |
| Editor de pré-corte | subagent | Sonnet 5.5 · high |
| Artista generativo | subagent | Sonnet 5.5 · high |
| Finalizador | subagent | Sonnet 5.5 · high |
| QC técnico (Crítico) | subagent (`plugin/estudio/agents/qc-tecnico.md`, built in ticket #12: runs `qc`, tools Bash/Read) | Sonnet 5.5 · high |
| Revisor de plataforma (Crítico) | subagent (`plugin/estudio/agents/revisor-de-plataforma.md`, built in ticket #13: Área livre, hook, caption readability; Texto do post mode added in ticket #45; tools Bash/Read) | Sonnet 5.5 · high |
| Guardião da marca (Crítico) | subagent (`plugin/estudio/agents/guardiao-da-marca.md`, built in ticket #13: frames against the Kit; tools Bash/Read) | Sonnet 5.5 · xhigh |

Who calls whom, what each persona hands back, what it does on approval and on rejection, the top-down call-chain diagram and the table of every Gate are documented once, in pt-BR, in the [README section "Quem trabalha em cada etapa"](../../README.md#quem-trabalha-em-cada-etapa) (ticket #36). This page keeps only the cast and its models; it does not repeat those tables.

Added after the grilling: **Montador Higgsedit** (subagent, Sonnet 5.5 · high, `plugin/estudio/agents/montador-higgsedit.md`, ticket #16). It montages a stretch or the whole Vídeo in Higgsedit only on her explicit request, behind its own cost Gate; the cast is now 13 personas.

**Social media** (subagent, Sonnet 5.5 · medium, `plugin/estudio/agents/social-media.md`, ticket #44; cast now 14). The Diretor spawns it from the edicao skill beside the Finalizador once the Vídeo is Aprovado. It writes the [Texto do post](../concepts/post-copy.md) into `entrega/texto-do-post.md`, reruns the `texto-do-post` check until it passes (three rounds at most) and has no Gate; the Revisor de plataforma judges it (Texto do post mode, ticket #45) before she sees it, and the Social media fixes what it rejects, three turns at most. She may also ask for the text of a Vídeo already Entregue or Arquivado, which leaves its Status unchanged. Every persona may also originate [Caderno](../concepts/caderno.md) entries in its report ([source](../sources/grilling-caderno-and-social-media-2026-09-30.md)).

**Verificador de fatos** (Crítico, subagent, Sonnet 5.5 · high, `plugin/estudio/agents/verificador-de-fatos.md`, ticket #61 of spec #48; the fourth Crítico, color orange, tools Bash/Read/WebFetch). It judges a Narrado Vídeo's script against its Dossiê de fontes before anything is narrated: first the `dossie` command, then its own reading of every source and of the drama rules (ADR 0011), and it escalates judgment calls to the Criadora through the Diretor. The Diretor is the Autor of the Dossiê and the script ([plugin architecture](../concepts/plugin-architecture.md)).

**Crítico de roteiro** (Crítico, subagent, Sonnet 5.5 · high, `plugin/estudio/agents/critico-de-roteiro.md`, ticket #180 of spec #175, ADR 0016; the fifth Crítico, color blue, tool Read only, listed among the Críticos and pinned to Sonnet 5.5 by `scripts/check-plugin.mjs`). It judges whether a Narrado script holds a viewer, beside the Verificador de fatos, on the same text: the Diretor starts both in one message and sends the new text to both again after each fix, and where they conflict the fact wins over the hook. Three failures reject, each reason starting with its code and quoting the sentence (`sem-gancho`, `sem-promessa`, `promessa-nao-paga`); rhythm and new hooks along the way are comments and never reject, and it never judges facts, with or without a measured template. It has a count of its own: its first rejection blocks, its second in a row yields and the script goes on with the open point recorded (shown with the script at the Gate, and under Autonomia `alta` listed in "Decisões que tomei"), while the Verificador never yields. Ticket #181 added the Short with a script of its own: it judges that script by a Short's rules (a hook in the first 2 seconds, one idea, an ending that pays off) under the same three codes, and `montar-curto` refuses to lock the Short's narration without both Críticos' verdicts on its current text. It writes everything outside the sentences it quotes in English, whatever the language of the script (found live in ticket #188: two of four fixed-script verdicts and the comments of a journey came back in pt-BR before the instruction; evidence `tests/critico-de-roteiro.test.mjs`). A live **Painel** showing every persona at work is planned (ADR 0018, proposed) ([2026-12-14 grilling](../sources/grilling-channel-strategy-and-painel-2026-12-14.md)).

**Estrategista de embalagem** (Autor, subagent, Opus 5.5 · medium, `plugin/estudio/agents/estrategista-de-embalagem.md`, ticket #228 of spec #225, ADR 0023; color purple, tools Bash/Read, listed among the required personas and pinned to Opus 5.5 by `scripts/check-plugin.mjs`; not a Crítico). The Diretor starts it from the novo-video skill at Ideia, once the outliers, the history check and the demand she confirmed are in. It writes, for each topic of the shortlist that has good packaging, the **Aposta**: the promise of the Vídeo in one sentence, two or three titles, the thumbnail's phrase and its scene in words, each with the reason it is recommended and what it rests on; a topic with no good packaging is left out, and the shortlist holds at most three (`APOSTAS_NA_LISTA_MAX` in `scripts/lib/limites.mjs`). It checks its list with `conferir-apostas` until it passes, never judges its own work, never draws a thumbnail and never talks to the Criadora; the Diretor shows the Apostas at the topic Gate, says that an Aposta is a bet and not a forecast, and `escolher-tema` keeps the one she chose on the Vídeo. Later tickets of the spec give it the description, the keywords and the packaging at the Entrega ([spec #225](https://github.com/rodrigorjsf/studio/issues/225); evidence `plugin/estudio/scripts/lib/aposta.mjs`, `tests/aposta.test.mjs`, `tests/plugin-structure.test.mjs`).

**Pesquisador de arquivo** (subagent, Sonnet 5.5 · medium, `plugin/estudio/agents/pesquisador-de-arquivo.md`, ticket #116 of spec #113, ADR 0014; color green, tools Bash/Read/Write/WebFetch/WebSearch, pinned by `scripts/check-plugin.mjs`). It finds, for each `arquivo` shot of an approved Plano, a free-licence photograph or clip read on the source's own page and answers with a Lista de arquivo, one entry per shot, either the file found or `nenhum` with every catalogue source tried, one after another in the shot's `ordem`, the source order the services server computes and hands it with each shot. A licence counts only when the asset's own page, or the source's record of that asset, states it or links to it; a general terms page never does. It never generates an image, edits the Plano, records a licence or talks to the Criadora, and writes only inside its work folder. Its body is also the prompt the services server gives the Antigravity CLI when `agy` is ready; otherwise, or when `agy` failed twice on a range (`afterAgyFailed`), the Diretor spawns it as a Claude agent on the same folder, in the background, and tells her as it starts the shots, the runs, the instrument and that it spends her Claude window (a hook holds both). A refused Lista is corrected in the same folder (`refusedRunId` for an `agy` run), keeping the files already found. Its Lista is not trusted as written: `conclude_archive_search` (ticket #117) checks it deterministically and moves the files into the Vídeo only when every shot, file, clip length, hash and licence check passes ([plugin architecture](../concepts/plugin-architecture.md)). Since ticket #119 the Diretor runs it through the Construção step of the edicao skill: at most three contiguous ranges at once, each concluded on its own, the licence page of five shots of each Lista re-read, then `receber-lista-de-arquivo`; a shot with no free source becomes a card, with no Gate, whose text is only the name, place or date from the Narração's words of that shot (at most 8 words), listed with its reason in the closing message; an AI image for it is a Plano change she approves (ADR 0014, `docs/adr/0014-archive-search-runs-on-agy-without-a-time-limit.md`). Like every persona it carries the shared "The Caderno" section and the `caderno-proposto` and `evolucao-proposta` report fields (`tests/caderno.test.mjs`, `tests/rascunho-issue.test.mjs` hold every agent file to them); as a Claude agent it reads the two Cadernos the Diretor names, and on the Antigravity CLI, which names none, it reads none. Since spec #175 (ticket #185) it does not run alone: the Diretor starts it with the Artista generativo (Gemini images, behind the cost Gate) and the audio mix in the same turn, once the Plano and its cost are approved, and the Motion designer starts only when all three are in; if one stops the other two keep their work, and only the Diretor writes the Plano ([plugin architecture](../concepts/plugin-architecture.md)).
