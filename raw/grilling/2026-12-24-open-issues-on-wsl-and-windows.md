# Grilling 2026-12-24: the open issues that WSL and Windows can settle

Source request: maintainer, pt-BR — plan a spec that absorbs every issue labelled `needs-info`, `ready-for-human` or `needs-triage`, and decide their gaps so they can become `ready-for-agent`, looking only at what Linux (WSL) and Windows can settle.
Baseline: `origin/main` at `1894b84`, plugin 0.9.0. 24 issues read in full.
Recorded in: `CONTEXT.md` (O que muda do Kit, Reaproveitamento, Texto do post), ADR 0024, and a comment on each issue.

Real Vídeos of a Narrado Projeto were read for the numbers below. They are private: only counts are kept here, with no channel name, title or path.

## Findings

- Two blockers named by the issues are gone: the face detector's Release was published on 2026-12-17, and BtbN's `latest` ffmpeg answers 200 again.
- `macos.yml` is active on the default branch and no run of it is recorded.
- Silence after the last word: at most 0.22 s in 11 of 12 Shorts, 0.39 s and 0.08 s in the two long Vídeos, so a one-second closing fade falls over the voice.
- Captions under 0.3 s a word: 333 of 2,497 groups (13%); merged up to 5 words, 101 of 2,319 (4%).
- Pictures shown more than once: 58 (33 archive, 25 generated) in 11 of 14 Vídeos. Of 73 later appearances, 56 change the framing, 17 do not, 12 come back in under 10 s.
- Cards: 127; every word spoken in the shot in 46, some in 76, none in 5. Titles 105, numbers 10, stamps 7, dossiers 5.
- `atualizar-kit-video` copies the whole Kit over the Vídeo's own, so it would erase a change approved for that Vídeo.
- **New defect:** in PowerShell, `echo "installer-exit=$?"` prints `True` or `False`, and the estudio skill waits for `installer-exit=0`. Its wait for the Node uses `timeout` and `bash`. A Windows computer without Git Bash can read a finished installation as failed.
- **New defect:** the Texto do post of a Short carries no licence credit, and its check never mentions one. 9 of 12 Shorts use a CC BY picture; none of the 6 with a Texto do post credits it. The command that builds the credits block already works for a Short (317 to 1,463 characters in the 12).

Not verified: the accent of the LibriVox readers, whether the desktop app turns a plugin on for one folder only, and the throttle messages of a search that runs on the Antigravity CLI.

## Decisions

Answers as given: round 1 `A,A,A,b,a,A,a,a,a,a,a,a,a,a,a`; round 2, the recommendation (A) in all 11.

### Scope

1. **Two specs**: the quality of Narrado Vídeos (#168, #169, #170, #262, #263), then Windows and missing evidence (#104, #205, #211, #213, #215, #219, #265).
2. **Closed as settled**: #78 (ADR 0021 and #210) and #203 (spec #113; its time limit contradicted ADR 0014).
3. **Closed as `wontfix`**: #206, #207, #208 and #209 (they need a restarted or idle Windows host), #202 (the same obstacle) and #21 (no writing back to Notion).
4. **#212 gathers every check that needs a Mac**, from #202, #213 and #265.
5. **#253 is done by hand**, in its own pull request, before either spec runs, with a launcher option that hides Node.
6. **#234 and #248 stay in spec #225.**

### The end of a Vídeo

7. A Short ends with no fade to black, since it loops; its music still goes down over the last 3 seconds. A long Vídeo gets about one second after the last word, with the fade there.

### Framing, captions and cards

8. Two new framing fields, the zoom's centre and the starting scale; `foco` keeps its meaning.
9. A caption group under 0.3 s a word is merged up to 5 words, and never shows a word before it is said.
10. Each word of a title card enters when it is said; a word nobody says enters with the spoken one before it; a card with no spoken word stays as it is. A number and a stamp enter whole when said; a dossier starts typing at its first spoken word.

### Pictures shown again

11. A Plano may reuse a picture when the shot says which shot it reuses, for archive and generated pictures. The framing has to change; the same framing is refused.
12. The Crítico do espectador does not reject a declared reuse, with another framing and new information in the words, for that alone.

### A look approved for one Vídeo

13. A command records it for the Vídeo and never touches the channel's Kit.
14. It stays on top when the Vídeo takes a newer Kit.
15. Only colors, fonts, captions and motion can change (ADR 0024).

### Credits

16. The Texto do post carries the credits its pictures and music require; this enters the Narrado spec.

### Windows and evidence

17. #104 is measured on real Narrações with the voice Puck, 5,556 words in two long Vídeos; only numbers enter the repository.
18. #211 uses a public-domain LibriVox reading in Brazilian Portuguese.
19. #219 fixes the PowerShell defect and drives three real first sessions: WSL without Node, a Narrado while the installer runs, and Windows without Git Bash.
20. #265 is checked in the app's window with a throwaway folder that turns the plugin on for itself; if the app does not allow it, the maintainer decides again.
21. #215 may download about 3 GB to the Windows host's temporary folder and deletes it at the end.

### Proof and order

22. The Narrado spec is proved with tests, a before-and-after clip the maintainer watches, and one live session from the Plano to the Prévia.
23. Order: the recipe's pull request, the Narrado spec, then Windows and evidence.
24. No delivered Vídeo changes.
