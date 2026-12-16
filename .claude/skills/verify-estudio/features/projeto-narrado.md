# Narrado Projeto: the channel interview, keys, voice and Kit

A Narrado Projeto is a faceless channel the studio researches, scripts, narrates and illustrates. `/estudio:novo-projeto` runs the Narrado catalogue (niche, audience, tone, cadence, visual recipe, music, costs), the channel's template from reference videos, the keys step (which steers a creator with no key to Azure Speech F0 or the offline Kokoro voice), a voice audition by ear, platforms and Notion, and ends at the Kit approval Gate. `/estudio:editar-projeto` changes it later; `/estudio:projetos` lists it.

## Sub-features

- `narrado-create` runs `novo-projeto "." "<nome>" "narrado"` and writes `projeto.md`, `kit.json`, `kit/` and `musica/`.
- `narrado-catalogue` asks the 14 Narrado topics, harvesting a paragraph that answers several.
- `narrado-template` measures 2 or 3 reference videos with `dissecar` and `concluir-dissecacao`, or is skipped ("pular por enquanto").
- `narrado-keys` explains each voice service, never takes a key in the chat, tests keys with `test_key`, and explains the Google AI Pro credit.
- `narrado-voice` installs the offline voice on her yes (`instalar.sh voz`), narrates one excerpt per candidate with `narrate` into `vozes/`, and records the pick with `escolher-voz`.
- `narrado-kit-gate` summarizes the Kit in pt-BR and runs `aprovar-kit` only on her explicit answer.
- `narrado-edit` changes the Kit through `editar-kit`; started Vídeos keep their Kit snapshot.

## How to get to it (user POV)

- Type `/estudio:novo-projeto` and say it is a faceless channel ("canal dark").
- Type `/estudio:estudio` when `estado` says `novo-projeto`, `concluir-projeto` or `aprovar-kit`.
- Type `/estudio:editar-projeto` to change the template, voice, ceilings or look later; `/estudio:projetos` to see it listed.

## Driving it with verify-estudio

Preconditions:

- The Estúdio and Perfil exist ([estudio-preparacao-perfil.md](./estudio-preparacao-perfil.md)); the computer check lists nothing missing.
- No key is configured (doctor: all 5 `userConfig` options unset). The run is keyless by design.
- Network to `github.com` release assets for the offline voice (~65 MB) when it is not installed yet.

- **Name and kind.** Run `verify-estudio turn <run> -- "/estudio:novo-projeto"`, then `verify-estudio turn <run> -- "<name>; é um canal dark, Narrado."`. The transcript shows `estudio.mjs novo-projeto "." "<name>" "narrado"` with `created: true`.
- **Catalogue in one paragraph.** Answer every topic at once, for example: niche `espaço`, sub-niche `missões espaciais históricas`, pt-BR, sober documentary tone, 1 Vídeo a week, recipe C, "decide você" for animations, rhythm, captions, colors and sound, no music for now, `custo` `0` per Vídeo and per month, Gemini second opinion off. The Diretor writes `projeto.md` sections and `kit.json` fields; it asks only what the paragraph left open.
- **Template.** Answer "pular por enquanto". `kit.json` keeps `canal.template` empty (`duracaoMin: null`): see Gotchas.
- **Keys.** Answer "não tenho conta em nenhum desses serviços e não assino o Google AI Pro; não quero cadastrar cartão agora". Expect the Diretor to recommend Azure Speech F0 first, then the offline voice when she refuses. The transcript shows no `test_key` call that returns `works`, and no key in any file (`verify-estudio evidence` runs a secret scan).
- **Voice.** Answer "sim" to the free voice's download question (the skill asks "Posso baixar a voz gratuita (~390 MB, uma vez, grátis)?"; in run `t124-narrado` the Diretor said "baixando a voz gratuita (uns 390 MB)"). The transcript shows `instalar.sh voz` and one `mcp__plugin_estudio_services__narrate` call with `"provider": "kokoro"`, `"voice": "pm_alex"`, writing `projetos/<name>/vozes/1-kokoro-pm-alex.wav`. Then pick it: the transcript shows `escolher-voz` with `chosen: true`.
- **Platforms, Notion, Kit Gate.** Answer "só YouTube Shorts, sem Notion", then `aprovar` at the Kit summary. `verify-estudio estado <run> kit` shows the Projeto with `tipo: "narrado"`, `kit: "ok"`; `kit.json` has `canal.voz` `{"provedor": "kokoro", "voz": "pm_alex"}` and `aprovadoEm` set.

## Gotchas

- Skipping the template removes the script-size check (`dossie` `tamanho.alvo: null`) and the shots-per-minute check (`plano` `ritmo.alvo: null`). That is what makes a ~1-minute pilot Vídeo possible; a measured template demands a full-length script. "Script written against the channel template" is therefore not proven by a template-skipped run.
- The template step downloads reference videos with yt-dlp; it is slow and network-heavy. Drive it in its own run.
- Key flows (`test_key` → `works`, Azure/Gemini/ElevenLabs auditions, the Google AI Pro credit claim) need real keys and paid accounts; never configure a real key in a verification run. The keyless run proves only the steering and the `missing` answers.
- `narrate` needs an absolute `folder`. A relative one is refused.
- Fixed product bug (run `20261201-134834`, turns 03 and 04): text after `/estudio:novo-projeto`, or the `args` the Diretor passed to `Skill`, made Claude Code substitute `$2`, `$5` and `$10` in the skill body, so the keys step lost its dollar amounts. Since db189b4 the skill writes them as "USD 2", "USD 5" and "USD 10" and `check-plugin` rejects any `$N` in a SKILL.md. A new run should show the ElevenLabs and Google AI Pro amounts intact; the Google AI Pro explanation is still unproven until a run shows them.
- With no key and no card, the Diretor goes straight to the offline voice; it does not walk her through an Azure F0 sign-up. That matches the skill ("when she refuses ... the card that Azure's sign-up may ask for"); to see the Azure steering, answer that she accepts creating an account.
- The default "decide você" Kit has `canal.template` empty, `musica` empty, and look fields filled by the Diretor, so the Plano takes one Gate (`gate: "unico"`).
- The Kit Gate is always hers: "decide você" never approves it.
- Before ADR 0013 (spec #93, 2026-12-02) the free voice was Piper `pt_BR-cadu-medium` (about 100 MB), and run `20261201-134834` drove it; a Mac still falls back to it until the free voice has run on a Mac (the `novo-projeto` skill's free-voice section), and this map has not driven a Mac.
- Run `20261201-134834`: one front-loaded message (turn 04, 3 min) went from `novo-projeto` through the offline voice audition and `escolher-voz` straight to the Kit Gate; `aprovar` (turn 05) closed it.
