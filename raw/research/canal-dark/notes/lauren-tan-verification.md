# Lauren Tan (poteto) on agent verification and review

Research date: 2026-11-30. Scope: primary sources by Lauren Tan (GitHub/X `poteto`) on how an agent proves its own output works and is correct before it claims "done", and how that maps to checking a rendered video.

Labels:

- **[verified]**: read on the primary page or file in this session.
- **[sourced]**: from a secondary page, a third-party re-upload, or machine captions.
- **[unverified]**: not read. The source is named, but its content was not checked.

## 0. Bottom line

- **[verified]** The name she uses is **"Prove It Works"**: a principle, shipped as a skill. No source found uses a bare "prove it" as a name.
- **[verified]** She writes these ideas down as **skills and principles in her repositories**, not as blog posts.
- No blog post and no X thread on this topic was found. Her GitHub profile lists no blog URL (`gh api users/poteto` returns an empty `blog`). `poteto.github.io` holds only a README. Her X timeline could not be searched, so a thread may exist that this research missed.
- **[verified]** Her current GitHub bio reads "Software Engineer @xai-org & @react compiler core team" (https://github.com/poteto).
- **[verified]** The pstack README says she worked at "Meta, Netflix, and Cursor".

## 1. Sources

| # | Source | URL | Date | Label |
|---|---|---|---|---|
| S1 | `brainmaxxing` repo, `brain/principles/prove-it-works.md` (plus `fix-root-causes.md`, `outcome-oriented-execution.md`, `.agents/skills/review/SKILL.md`). MIT. | https://github.com/poteto/brainmaxxing/blob/main/brain/principles/prove-it-works.md | single commit `7874118`, 2026-02-27 | [verified] |
| S2 | **pstack**, her plugin. It sits in Cursor's org repo `cursor/plugins` under `pstack/`; it is not a standalone repo (`poteto/pstack` returns 404). Her authorship rests on the first-person README ("i'm poteto") and on commit history: README has 64 of 67 commits by `poteto`, the other 3 by `cursoragent` and `lab1207`. MIT. Pinned at `cursor/plugins` commit `837719080a`. | https://github.com/cursor/plugins/tree/main/pstack | 2026-05-23 to 2026-11-29 | [verified] |
| S2a | pstack principle `principle-prove-it-works/SKILL.md` | https://github.com/cursor/plugins/blob/main/pstack/skills/principle-prove-it-works/SKILL.md | first 2026-05-23, last 2026-11-16, all commits by poteto | [verified] |
| S2b | pstack guide, chapter 6, "Verify the result and open a PR" (`06-verify-and-ship.md`) | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md | first 2026-07-22, last 2026-11-29; 12 commits by poteto, 1 by `cursoragent` | [verified] |
| S2c | pstack guide, chapter 7, "Run work while you sleep" (`07-overnight.md`) | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/07-overnight.md | first 2026-07-22, last 2026-11-16, all commits by poteto | [verified] |
| S2d | pstack guide, chapter 8, "Steer with principle names" (`08-principles.md`) | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/08-principles.md | first 2026-07-22, last 2026-10-17, all commits by poteto | [verified] |
| S2e | `/create-verification-skill` | https://github.com/cursor/plugins/blob/main/pstack/skills/create-verification-skill/SKILL.md | first 2026-07-12, last 2026-10-12, all commits by poteto | [verified] |
| S2f | `/ketchup-video`, a skill in which the agent renders a video and must check it before showing it | https://github.com/cursor/plugins/blob/main/pstack/skills/ketchup-video/SKILL.md | first commit 2026-10-23, all commits by poteto | [verified] |
| S2g | `/interrogate`, adversarial review | https://github.com/cursor/plugins/blob/main/pstack/skills/interrogate/SKILL.md | first 2026-05-23, last 2026-10-27, all commits by poteto | [verified] |
| S2h | Principles: Sequence Verifiable Units, Test Behavior Not Implementation, Explain the Number | https://github.com/cursor/plugins/tree/main/pstack/skills (`principle-sequence-verifiable-units`, `principle-test-behavior-not-implementation`, `principle-explain-the-number`) | first commits 2026-06-06, 2026-09-07 and 2026-10-03; last 2026-11-16 | [verified] |
| S2i | `poteto-mode` playbooks "Shipping" and "Eval" | https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-mode/playbooks/shipping.md and https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-mode/playbooks/eval.md | no separate commit check (HEAD `837719080a`) | [verified] |
| S3 | `verification-skill-example` repo: a fictionalized verify skill plus a feature map ("Atlas") | https://github.com/poteto/verification-skill-example | created and pushed 2026-07-30 | [verified] |
| S4 | X post "here's how i shipped 2,500 PRs last month to production", with an attached video of about 38 min (2281.984 s) | https://x.com/poteto/status/2102050467505430555 | 2026-09-21 | Post text [verified], read through the `api.fxtwitter.com` mirror. Video content [unverified]: not watched or transcribed. |
| S5 | YouTube re-upload "SpaceX AI engineer, Lauren Tan" by channel "Ai insider". It runs 3330 s and has an interviewer and audience. | https://www.youtube.com/watch?v=I_oMJk6barY | uploaded 2026-09-26; original title, venue and date unknown | [sourced], from YouTube auto-captions |
| S6 | Secondary write-ups: redreamality "Trust First, Then Parallel", the sozai.app transcript, and theneuron.ai "pstack explained" | https://redreamality.com/blog/lauren-tan-poteto-trust-before-parallel/, https://sozai.app/transcript/spacex-ai-engineer-lauren-tan-part-1/, https://www.theneuron.ai/explainer-articles/pstack-explained-lauren-tans-system-for-trustworthy-ai-agents/ | 2026-10 | [sourced]. theneuron returned HTTP 403 and was not read. |

S4 and S5 are probably **different recordings**: they differ in length (2282 s against 3330 s), and S5 has an interviewer and applause. Do not merge quotes from them.

## 2. Principles, quoted verbatim

### 2.1 Prove It Works: check the real thing, not a proxy

- **[verified] S1**: "Every task output must be verified by checking the real thing directly — not by inferring from proxies, self-reports, or \"it compiles.\""
- **[verified] S1**: "**Why:** Unverified work has unknown correctness. Indirect verification (file mtimes, output freshness, agent self-reports, cached screenshots) feels cheaper than direct observation, but acting on a wrong inference costs far more than checking the source."
- **[verified] S1**: "**Pattern:** After completing any task, ask: \"How do I prove this actually works?\""
- **[verified] S1**: "When verification fails, suspect the observation method before suspecting the system"
- **[verified] S1**: "Build it (necessary but not sufficient)" / "Run it and exercise the actual feature path" / "Check the full chain: does data flow from input to output?"
- **[verified] S1**: "When verifying delegated work, inspect the actual output artifact (git diff, file contents, runtime behavior) — never the delegate's summary. Agents report what they intended, not always what happened."
- **[verified] S2a**, the current form: "Apply after completing a task, before declaring done. Verify against the real artifact (run the feature, read the actual value, inspect the diff), not a proxy, self-report, or 'it compiles.'"
- **[verified] S2a**: "Script the check when you can. A deterministic script that reruns the comparison beats a one-time look."

### 2.2 State the finish condition and show evidence (guide chapter 6)

- **[verified] S2b**: "\"It compiles\" is not evidence."
- **[verified] S2b**: "Verification is the slowest step in most agent work, because it's the step that usually waits on a human. Make the agent able to do it, and you stop being the bottleneck. Skip it, and running more agents only gets you more unchecked work to review."
- **[verified] S2b**: "Now the agent has three checks it can run, not a mood to satisfy. When the reply comes back, it should carry the exact commands and outputs. If a check couldn't run, a good reply says \"inconclusive\". A confident reply without evidence is a warning sign."
- **[verified] S2b**: "Ask for the proof as an artifact you can inspect yourself: the failing test and then the passing one, a before-and-after video, the trace, the screenshot. ... An artifact beats a plausible explanation, because you can challenge it without replaying the whole run."
- **[verified] S2b**: "When it must match a reference pixel for pixel, the [Visual parity playbook] diffs screenshots against a frozen baseline instead of judging by eye."
- **[verified] S2b**, on formal checks: "a check you've never seen fail proves nothing."

### 2.3 Proof bar: the user path, the trigger and the end state, side effects

- **[verified] S3** (`verify-atlas/SKILL.md`, section "Proof bar"): "Do not submit \"look, it opens\" captures. A proof must exercise the production user path and show the observable result a skeptical reviewer would accept."
- **[verified] S3**: "Run `doctor` first. A video against a stale bundle is not evidence."
- **[verified] S3**: "Show the trigger and the stable end state in the same recording." / "Verify side effects, not just pixels: DOM attributes, clipboard, network/RPC log, file contents, or a reload / switch-away round trip."
- **[verified] S3** (`features/README.md`): "When a path is unreachable, name it, say whether account, OS, entitlement, or native driver blocks it, and cover the closest real path that remains."
- **[verified] S2e**: "capture the action and the resulting state, not just the final screen; verify side effects (files written, rows inserted, messages sent) alongside what's visible"
- **[verified] S2e**: "Never weaken the journey to make it pass." / "A generated skill that was never executed is a draft, not a deliverable." / "a cleanup that eats the proof fails this step."

### 2.4 Independent review: the author does not judge its own work

- **[verified] S2i** (Shipping): "Only a verdict from an agent that did not write the code counts, because an author checks what it meant to build. Green CI and an approving bot review are not verdicts, because neither runs the change as a user would."
- **[verified] S2b**: "One fresh agent per PR proves the behavior live, and the agent that judges a change is never the one that wrote it."
- **[verified] S2g** (Interrogate): "Adversaries try to break a change or a design. A finding survives only when a run proves it."
- **[verified] S2i** (Eval): the judge runs "on a different model family" and sees outputs "by sanitized label" only. The orchestrator must then "**Read every candidate output yourself** end to end. Compare to the judge's verdict."

### 2.5 Verification in a loop: trust before scale

- **[verified] S2c**: "An agent you can trust to verify its own work is an agent you can leave alone with a hard task."
- **[verified] S2c**: "Every stage proves its work and can stop the line when the work misses the bar."
- **[verified] S2c**: "One change, one check, one log row, every iteration. ... the finish condition never quietly relaxes to declare victory."
- **[verified] S2h** (Sequence Verifiable Units): "Order work as small units that each end in a state you can check, and do not advance until the current one is green."
- **[verified] S2h** (Explain the Number), for eval scores: "ask whether every run did the task, whether the gap holds across trials and models, and whether the scenario matters."

### 2.6 Spoken (talk re-upload S5, auto-captions; ASR errors kept as captioned)

- **[sourced] S5**, about 00:05:28: "the most important skill that you should have in your toolbox when you work with agents is verification. Uh and by verification I mean the ability for an agent to actually run the code uh or take CPU traces or heap snapshots or uh you know open an iOS simulator ... run it for real and actually test and verify it don't work because that's the thing that really closes the loop. uh it doesn't guarantee your agent writes good code uh but it allows them to at least write correct code". "verify it don't work" is an ASR error, probably for "verify it works".
- **[sourced] S5**, about 00:08:19: "where you don't have a verification skill you are the verifier right you you're the bottleneck".
- **[sourced] S5**, about 00:21:24, on evals: "you can have a judge agent of a different model to uh kind of cross reference and make sure that the first model is not being biased"; and on looping an eval "until everything is 10 out of 10".
- **[sourced] S5**, about 00:26:25: "You have to trust it first right before you you get to this point." In the captions, "PAC" means pstack.

## 3. Named practices and terms (use these names)

| Term | Kind | Source |
|---|---|---|
| **Prove It Works** | principle (verification group) | S1, S2a |
| **Fix Root Causes** ("Reproduce first") | principle | S1, S2 |
| **Sequence Work into Verifiable Units** | principle | S2h |
| **Test Behavior, Not Implementation** | principle | S2h |
| **Explain the Number** (plus `/benchmark-checklist`) | principle | S2h, S2b |
| **Build the Lever**: script the check so a reviewer can rerun it | principle | S2, S2d |
| **Outcome-Oriented Execution** ("Final verification is non-negotiable") | principle | S1 |
| **verification skill** (`verify-<app>`), with sections Launch / Doctor / Drive / Evidence / Cleanup / Helpers | practice | S2e, S3 |
| **feature map**, with H2s `Sub-features` / `How to get to it (user POV)` / `Driving it with <harness>` / `Gotchas` | practice | S2e, S3 |
| **Proof bar** | section name in a verify skill | S3 |
| **doctor**: a read-only check that answers "is this instance worth driving?" | step | S2e, S3 |
| `/create-verification-skill`, `/maintain-verification-skill` | skills | S2, S2b |
| **finish condition** ("State the finish condition up front") | practice | S2b, S2c |
| **inconclusive**, for a check that could not run | verdict word | S2b |
| `PASS` / `PASS+NOTES` / `FAIL` from an independent verifier | verdict words | S2i |
| `/interrogate`: adversarial multi-model review, keeping only findings a run proves | skill | S2g |
| **Visual parity** playbook: diff screenshots against a frozen baseline | playbook | S2b |
| **decision log** (`/show-me-your-work`, `decisions.tsv`) | practice | S2c |
| "Earn the trust before the loop" | heading | S2c |

## 4. Her own rule for checking a rendered video [verified]

`/ketchup-video` (S2f) is the one place where she writes rules for checking a **rendered video** before showing it. Quoted verbatim:

> "Before you embed the video, check the rendered file. Look at one frame from each slide at chat size, and check that its subtitle is readable and covers nothing. Measure each hold by matching the file's frames to the slide, not with a still-frame detector, which counts the faint ends of a fade as still. Count the words each slide adds against its measured hold. Fix any slide you cannot read in that time, render again, and check again."

Also from S2f: "Hold each slide long enough to read the words it adds, at least one second for each three words." / "Draw only from facts you have. Never invent a number, and never draw a screen you did not capture." / "If the render fails, say so in one line and give only the calls."

Scope limit: that video is **silent** ("Render one silent landscape video"). She gives no audio checks. Everything about audio below is inference.

## 5. Applying this to a rendered video (INFERENCE, not her words)

Everything in this section is **inference**: these principles mapped onto a video-production plugin. She wrote none of it.

1. **The real artifact is the rendered file**, not the composition source, the render log, or "render exited 0". "It compiles" maps to "it rendered". Before claiming "ready", the agent opens the output (`.mp4`) and observes it. Reading its own plan or its own summary does not count. Sources: S1, S2a.
2. **Watch it: sample frames from every scene at delivery size.** Extract at least one frame per scene or cut (ketchup-video's "one frame from each slide at chat size"). The agent looks at each frame for text legibility, cropping, overlap, a correct image for the narration beat, and no placeholder or blank frames. Measure timing from the file's frames, not from the timeline config. Source: S2f.
3. **Listen to it: the audio is a separate observable that needs its own direct check.** This is inference; she gives no audio rules.
   - Decode the actual audio stream: confirm it exists, that the duration matches the video, and check loudness or peaks (for example ffmpeg `ebur128` / `volumedetect`).
   - Detect long silences and clipping.
   - Transcribe the rendered audio (ASR) and diff it against the approved script, to catch truncated, skipped or mispronounced lines.
   - Check A/V sync at a few anchors: caption onset against speech onset.
   - The TTS call returning success is a proxy. The waveform in the final file is the real thing.
4. **Check the full chain** (S1, "does data flow from input to output?"): script, then TTS, then timeline, then mux, then the file. Every script beat should appear in both the audio and the picture of the output.
5. **Prove the check itself can fail** (S2b: "a check you've never seen fail proves nothing"). Seed one broken render, such as a muted track or a missing scene, and confirm the checker flags it.
6. **Independent reviewer** (S2i, S2b): a reviewer agent that did not build the video, ideally another model family, watches the frames and transcript against a rubric (for example accuracy, legibility, pacing, audio quality, brand or licence compliance). It returns `PASS` / `PASS+NOTES` / `FAIL`. The orchestrator still reads the evidence itself.
7. **Evidence in the reply**: the "ready" message carries the artifacts — a frame contact sheet, the ASR-vs-script diff, loudness numbers, file probe output. A check that could not run is reported as **inconclusive**, never as passed. Source: S2b.
8. **Script the checks** (Build the Lever, S2a "Script the check when you can"): one rerunnable command produces the evidence bundle, so the human can rerun it.
9. **Limit, carried over from her own claim**: verification proves **correct**, not **good**. In S5 she says verification "doesn't guarantee your agent writes good code" but allows "correct code". For video, automated checks can prove "every scene renders, the audio matches the script, the text is legible". They do not prove the video is engaging. Editorial and taste judgment stays with the human, or with a separately framed rubric review.

## 6. What was not found

- No dedicated blog post, essay or X thread by her on verification or review was found. The ideas live in skill and principle files (S1, S2, S3) and in talks (S4, S5).
- The X talk video (S4) was not watched or transcribed, so its content is [unverified].
- No source in this research attributes the exact phrase "prove it" to her as a name. Her term is "Prove It Works".
