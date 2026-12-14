# Grilling 2026-12-14: channel strategy of Narrado Projetos, and the live Painel

Source request: maintainer, pt-BR — evaluate the plugin against a YouTube video on channel strategy (<https://youtu.be/ZOq-Lgxr7zo>: one topic per channel, validated ideas, a script with hook, loops and payoff, learning from the numbers), then settle how to close the gaps; during round 2 the maintainer added a live visual representation of the personas, based on <https://github.com/pixel-agents-hq/pixel-agents>.
Baseline: `origin/main` at `cc0fd1e`, plugin 0.6.20. The first evaluation read a stale 0.4.2 copy; every finding below was run again on 0.6.20.
Recorded in: `CONTEXT.md` (Crítico de roteiro, Validação do tema, Hipótese de desempenho, Painel), ADR 0016, 0017, 0018, and an amendment to ADR 0015.

## Findings on 0.6.20 (commands run in a throwaway Estúdio)

- A channel on "Tragédias do século XX" accepted "Como investir em renda fixa" through `escolher-tema`, with no warning.
- `escolher-tema` refuses to record which outlier inspired a topic, and `ler-outliers` drops a subscribers column.
- With no measured template (the step may be skipped), a ten-word script with no hook and no claim passed `dossie` and `aprovar-roteiro`.
- `aprovar-roteiro` checks the Status and the Dossiê only: not even the Verificador de fatos' verdict is held by code.
- `registrar-desempenho` stores the numbers and refuses a reason. Nothing reads them: the history feeds the brainstorm only to avoid repeats, although spec #48 (story 94) promised that "the brainstorm learns what works on my channel". A Vídeo published over 70 days earlier with no numbers raises nothing in `estado`.
- ADR 0015 lets the Diretor approve the topic and the script under Autonomia `alta`, so nobody but the script's Autor judges its hook and structure before narration and render are paid.

Not tested: a whole Vídeo, or the Diretor's behaviour in conversation.

## Decisions

Answers as given: round 1 `b,a,a,a,a,a` (with the request to evaluate parallel personas); round 2 `b,a,a,a,a,a,a`; rounds 3 and 4 all `a`; closing round `a,a`.

### Scope

1. **All four gaps** enter the channel spec: topic, idea validation, script, performance (Q1 b).
2. **Narrado Projetos only** (Q13 a): a Gravado has no topic or script stage in the plugin, so the numbers would have no use there.
3. **The Painel is a spec of its own** (Q17 a), settled in this grilling.
4. **Queue** (Q29 a): #113, channel, Painel, #120.

### Topic

5. **Niche class** (Q10 a): the Diretor classes each topic as inside, on the edge of or outside the niche, with the reason. "Outside" needs the Criadora's confirmation, and `alta` never chooses one alone. `escolher-tema` records the class and refuses an unconfirmed "outside".
6. **Validation** (Q9 a, Q22 a): a topic records its source outlier, search volume, competition and the size of the reference channel, all optional and all from what she pastes (the spec #48 rule). **Validado**: source outlier, volume and competition. **Parcial**: some of them. **Sem validação**: none. It never blocks. The reference channel's size is shown with no fixed cut-off.

### Script

7. **A new Crítico de roteiro** (Q2 a, Q24 a), separate from the Verificador de fatos, on Sonnet 5.5 like the other Críticos; the Diretor, who writes the script, runs on Opus 5.5.
8. **Three blocking failures** (Q19 a): an opening with no hook, a missing promise, a promise the ending does not pay. Rhythm and loops are comments.
9. **A fixed minimum with no template** (Q4 a): hook, clear promise and payoff are judged; no length is required.
10. **Shorts with a script of their own are judged too** (Q20 a): hook in the first 2 seconds, one idea, an ending that pays off.
11. **Both Críticos judge the same text together** (Q8 a): the Diretor merges the two verdicts into one fix and both judge the new text. In a conflict, the fact wins over the hook.
12. **Separate counts** (Q3 a, Q31 a): after two rejections the Crítico de roteiro only comments and the open point is recorded; the Verificador never yields, and after three rejections the Diretor stops and asks her, as today.
13. **The open point** (Q25 a): with `baixa` or `média` it is shown with the script at the Gate; with `alta` it goes to "Decisões que tomei".
14. **The verdicts are held by code** (Q30 a): a command records each verdict against the exact text it judged, and `aprovar-roteiro` refuses a script without both, or changed after them.

### Performance

15. **Reminders** (Q5 a) at 7 and 28 days after publication, once per mark, when she opens the Estúdio. The numbers stay pasted; the YouTube API stays out.
16. **The measure** (Q23 a) is views at 28 days; until they exist, views at 7 days, compared only with other 7-day views. Retention and CTR help explain. No combined score.
17. **Comparison with the channel's own median** (Q6 a): below 5 measured Vídeos everything is a hypothesis; from 5 on the numbers may weigh in the recommended topic.
18. **The why** (Q11 a): the Diretor proposes a hypothesis and she confirms or corrects it in one question. It stays marked as a hypothesis.
19. **Shorts** (Q12 a) are compared only with Shorts; one reminder asks for the long Vídeo and its Shorts together.
20. **The Kit** (Q21 a): a pattern in at least 3 measured Vídeos becomes a proposed Kit change, applied only with her approval.

### Parallel personas (Q7 b: all four, each in its own ticket)

Already parallel: the Críticos of the Plano, of the Quadros and of each version; the Finalizador and the Social media; the ingest and the briefing.

21. Verificador de fatos and Crítico de roteiro, on the same text.
22. Archive search, AI images and the audio mix, once the Plano is approved. An archive shot with no source can still send the Plano back. Depends on #113.
23. Thumbnails and titles while the long Vídeo is built.
24. The scripts of the three Shorts, and their checks, while the long Vídeo is built.

Not parallel: the Plano with the Narração (it needs every word's time), and renders with each other (spec #120 forbids it for memory). The time saved was not measured.

### Painel

25. **A local page** served by the plugin, live, opened in the browser or the app's Browser pane (Q14 a). A published artifact cannot reach her computer, so it would show only milestones and spend tokens on each.
26. **Own small panel with copied art** (Q15 a): pixel-agents' art, credited, not its server or its interface.
27. **Each character** (Q16 a): a fixed look per persona, its state (free, reading, writing, rendering, waiting for her), the Vídeo, for how long, and one plain sentence. No file names or commands.
28. **A video studio** (Q26 a) with one area per stage: research, script, narration, art, build, the Críticos' room, delivery.
29. **One Painel per Estúdio** (Q27 a) with every Vídeo; the same persona may appear twice, each with its Vídeo's name.
30. **After the work** (Q28 a): the result in a balloon and a short list of recent events, cleared when the Painel closes.
31. **Opening** (Q18 a): the Diretor offers it once, keeps the answer in the Perfil, then opens it by himself.

## Facts checked for the Painel

- pixel-agents 1.7.0 at `746663c` is MIT; its characters are based on JIK-A-4's MetroCity pack, whose page gives "Creative Commons Zero v1.0 Universal" (read at <https://jik-a-4.itch.io/metrocity-free-topdown-character-pack> on 2026-12-14). Its source was read, never run.
- It receives Claude Code hooks and shows each subagent by `agent_type`; as shipped it installs its hooks in `~/.claude`.
- Claude Code's documentation lists `SubagentStart`, `SubagentStop`, `PreToolUse` and `PostToolUse` for plugin hooks, with `agent_id` and `agent_type` inside a subagent, and `async` command hooks. A plugin agent's own `hooks` frontmatter is ignored.

The first Painel ticket is a spike on what is not proven: plugin hooks firing in a WSL session of the app, the exact `agent_type` of a plugin persona, how the Diretor (the main thread, not a subagent) gets a character, how an event names its Vídeo, several sessions on one Painel, and a Windows browser reaching the page in WSL. Fallback for the hooks: the session transcripts, as pixel-agents does.

## Adversarial review (advisor, 2026-12-14)

- The findings were all "instructed, not enforced", and the first 29 answers repeated the pattern. Decision 14 answers it; the specs must name the command or field that holds each other decision.
- The two counters could contradict each other. Decision 12 answers it.
- The limits of 2 rejections, 3 Vídeos and 5 Vídeos rest on no measurement: they are adjustable defaults.
- The strongest case against a script Crítico: structure does not guarantee views. In the 2026-11-30 grilling, one template on one channel gave 2 videos above 1M views and 13 below 330k. The Crítico names problems and promises no result.

## Found in passing

- `spec/113-…` starts at 0.5.3. A simulated merge with `cc0fd1e` conflicts in `docs/developer-guide.md`, `plugin/estudio/mcp/video-review.mjs`, `wiki/concepts/plugin-architecture.md` and `wiki/log.md`. It must land before the channel spec runs.
- Spec #120's tickets reserve ADR numbers 0014 to 0017, already taken here and on `main`; they need new numbers before #120 runs.
- Decisions 22 to 24 and spec #120 change the same steps of the edicao skill, so #120 must be read again after the channel spec lands.
