# Coding standards

For whoever **reviews** a change to this repo, before it merges. Everything a machine can hold is a check of `node scripts/check.mjs`, so it is not repeated here. When a line below turns out to be mechanical, write the check and delete the line.

Report each finding with the file and line, what goes wrong for the person who edits a video, and the command that shows it.

## A change to a skill, a persona or a refusal message

- **Walk the route, do not read it.** Run every command the new text names through the CLI on a temporary Estúdio, in the order the text gives, each refusal included. Reading alone missed four dead ends that walking found.
- **Resume it halfway.** Stop after each step and ask `estado` what a new conversation would do next. The route must go on from there without the lost conversation.
- **Look for a second owner of the rule.** Search the other skills, `references/` and the personas for the same rule in other words. One place states it, the others point there.
- **Read it as the agent that runs it**, with the `writing-for-agents` skill: each step ends on a condition the agent can check, and each pointer says when to follow it.

## A new check that refuses something

- **Try it on what is right.** Run it on about 40 real, correct examples (the fixtures, the scripts and prompts of past Vídeos) before you believe it. The first version of one prompt rule refused 14 of 41 correct prompts.
- **Spare what is closed.** A version already approved, a Vídeo already delivered and a record written by an older plugin keep working. Name the test that holds each.
- **The refusal says what to do next**, and the next step exists.

## Any change to the studio's behaviour

- **Every kind and both lengths.** Ask what it does to a Gravado, a Narrado, a Ficção, a long Vídeo and a Short. Silence about one of them is a finding.
- **The test fails without the change.** Undo the fix and run the test. A test that stays green proves nothing.
- **A claim about the picture or the sound needs the picture or the sound.** A render test that was skipped does not count as passed: read the skip lines, or the `render` check of the PR.
- **Nothing of hers leaves.** The repo is public: no title, script, name or path of a real Vídeo in code, tests, docs or the PR.
