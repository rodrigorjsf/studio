---
title: Brand kit per front
type: concept
updated: 2026-12-25
sources: [../sources/estudio-profissional-de-video-report.md, ../sources/grilling-estudio-plugin-2026-09-29.md, ../sources/grilling-open-issues-wsl-windows-2026-12-24.md]
---

# Brand kit per front

A persisted, machine-readable identity per creator "front" (e.g. company account vs personal Instagram), loaded by the director before every plan — enforced, not merely available (Descript users complain its AI ignores stored layouts).

Proposed layout: `marcas/<front>/` with files (logos, fonts, LUT, end card, sonic logo) and a spec: color tokens, type scale, motion tokens, caption style, pacing target, default format (9:16), face-zone defaults per recording setup, credit budget, do/don't list, transcription glossary for `transcrever.py`. Projects reference their front.

Why: the repo's guide 5 names "identidade permanente" vs per-video "dialeto" but stores neither; the demo re-supplied references per project and captions drifted between runs.

Related: [grilling-catalogue](grilling-catalogue.md).

> **Settled (grilling 2026-09-29):** the research's "front" is called **Projeto**; the kit lives at `projetos/<slug>/marca/` (`tokens.json` + `assets/`), not `marcas/<front>/`.

## Built: Kit de marca schema and approval Gate (ticket #6)

- As built, the Kit lives at `projetos/<projeto>/kit.json` with its assets in `projetos/<projeto>/kit/`. This supersedes the `marca/tokens.json` layout above, which ticket #3's layout contract (`plugin/estudio/scripts/lib/layout.mjs`) had already changed.
- The schema is enforced in code by `plugin/estudio/scripts/lib/kit.mjs`. `estado` reports each bad field, for example `cores.destaque must be a color like "#1A2B3C"`. Asset paths must exist inside `kit/`. The field-by-field description the Entrevistador follows is `plugin/estudio/skills/novo-projeto/references/kit-schema.md`. Since 2026-12-01 the Kit refuses a palette where neither `primaria` nor `texto` reaches 3:1 contrast against `fundo` (titles on the background use `primaria`, or `texto` when `primaria` would vanish), and a `legendas.tamanho` under 40; sizes are px on the frame's short side at 1080 in every Formato, the same unit the Revisor de plataforma judges captions in, so the brand and platform Críticos no longer deadlock on 16:9 captions (`plugin/estudio/scripts/lib/kit.mjs`, `tests/editar-projeto.test.mjs`). Since plugin 0.9.7 three optional fields say what a viewer can see: `legendas.contorno` (the outline, refused under 3:1 against a caption color), `legendas.curtos` (the captions of the Shorts) and `canal.visual.tom` (`claro` or `sombrio`) ([ADR 0028](../../docs/adr/0028-the-light-of-the-pictures-is-measured.md), `tests/legenda-dos-curtos.test.mjs`).
- Defaults are written by `novo-projeto`: Formato `9:16` and `musica.politica: "no-app"` (she adds the music in the app).
- Approval Gate: a valid Kit reads `aguardando-aprovacao` in `estado` until `aprovar-kit` stamps `aprovadoEm`, which refuses an invalid Kit. Only then is the Kit `ok` and the Projeto usable. Tests: `tests/projeto.test.mjs`.

## Built: editing an approved Kit, and each Vídeo's own Kit (ticket #7)

- `/estudio:editar-projeto` changes a Projeto's briefing (edited in place) or its Kit. A Kit change goes only through `editar-kit "<folder>" "<projeto>" '<json>'`: the JSON holds only the changed fields (objects merge, anything else replaces). The command re-validates the merged Kit with `validateKit`, refuses a broken one without writing anything, and stamps `aprovadoEm` afresh, because the Criadora confirmed the change first.
- Kit snapshot: before the Projeto's `kit.json` changes, every existing Vídeo without one gets `videos/<vídeo>/kit.json`, a copy of the Kit it started with. A Vídeo reads its own Kit when present, else the Projeto's. `atualizar-kit-video` moves one Vídeo to the current Kit on her opt-in; delivered or archived Vídeos are refused. Assets in `kit/` are never overwritten, so an older Kit's paths stay valid.
- `/estudio:projetos` lists Projetos and Vídeos only from `estado`. Tests: `tests/editar-projeto.test.mjs`.

## Built: the Kit reaches the frame (ticket #8)

- Every Vídeo composition of the Estúdio's Remotion template reads the Projeto's `kit.json` through `plugin/estudio/template/src/_shared/kit.ts`: `calculateKitMetadata` loads the Kit from the public folder (`projetos/`), sets the frame size from the Formato and hands the Kit to the component as its `kit` prop.
- Formato: `formato: null` renders the Kit's Formato (9:16 by default, 1080×1920); `"16:9"` (1920×1080) or `"1:1"` is a variant on request, same composition.
- Brand pieces in `plugin/estudio/template/src/_shared/marca.tsx`: fonts (family, weight, optional font file under `kit/`), the entrance motion (`movimento.entradaMs`) and the caption style (`legendas`: grouping, highlight, position, case). `PreviaDoKit` ("Prévia do Kit") draws a Kit on one frame and is the worked example.
- The default Kit has one source, `plugin/estudio/template/src/_shared/kit-padrao.json`, read by both `novo-projeto` (`lib/kit.mjs`) and the template (Prévia without a Projeto).
- The gallery examples in `plugin/estudio/template/src/estilos/` keep their own palettes: they show a style, not a Projeto's brand.
- Proof (Seam 2): `tests/template.test.mjs` scaffolds an Estúdio, renders stills from two fixture Kits and checks frame size and background color.

## Built: Kit learnings after each Vídeo (ticket #17)

After the Entrega the Diretor proposes at most three learnings from the Vídeo (her notes, requests, what she changed from the Kit, the Críticos' rejections) as Kit changes, and she approves each one. `arquivar` applies only the approved ones through `editar-kit`, so the Kit is re-validated and existing Vídeos keep their Kit, records every proposal in the Vídeo's `aprendizados.json`, and archives the Vídeo (`plugin/estudio/scripts/lib/arquivar.mjs`, `plugin/estudio/skills/edicao/SKILL.md` step 6).

## Built: the Kit records the Projeto's platforms (ticket #41, spec #39)

The Kit gained an optional `plataformas` field, a non-empty list without repeats of `reels`, `tiktok` and `shorts`, validated in `plugin/estudio/scripts/lib/kit.mjs`; a Kit without it reads as all three (`plataformasDoKit`). New Projetos get all three from `kit-padrao.json`. The Projeto Grilling asks it after the topic catalogue (`plugin/estudio/skills/novo-projeto/SKILL.md`) and `editar-kit` changes it, reporting the effective list as `plataformas`. Vídeos in progress keep their Kit as with any edit. Proof: `tests/plataformas.test.mjs`. The Social media persona that reads it is a later ticket of the same spec.

## Built: the Narrado kind and the channel block of its Kit (ticket #53, spec #48)

A Projeto is Gravado or Narrado (ADR 0010). The kind is `tipo` in the frontmatter of `projeto.md`, written by `novo-projeto "<folder>" "<projeto>" ["<tipo>"]`; a briefing without it reads as `gravado`, so no Estúdio is migrated, and `estado` reports `tipo` on each Projeto (`plugin/estudio/scripts/lib/tipo.mjs`, `estado.mjs`). A different kind on an existing Projeto is refused (`tipo-differs`), and `editar-kit` refuses to edit `tipo`.

A Narrado Kit carries a validated `canal` block (`plugin/estudio/scripts/lib/kit.mjs`): niche, sub-niche, language (`pt-BR` default), cadence, the template measured from reference videos (filled by the Grilling's template step, ticket #59) and the voice (provider, voice name and style, filled by the Grilling's voice step through `escolher-voz`, ticket #57; the provider is one of `google-tts`, `azure-speech`, `elevenlabs`, `gemini`, and a voice is set together with its provider), visual recipe A/B/C with style and anchor images, the music folder (`musica/`, created by `novo-projeto`), cost ceilings in dollars per Vídeo and per month, and the Gemini second-opinion flag, and, optionally, a thumbnail style `canal.miniatura` (font, colors, box, frame, tilt, dark area and approved layouts, ticket #231 of spec #225; the layouts are `colagem`, `objeto-gigante`, `antes-e-depois`, `documento` and `mapa`, and every one but the collage enters only after she approves an example drawn with her font and colors, ticket #232, [plugin architecture](plugin-architecture.md)). A Gravado Kit must not have the block. `novo-projeto` also defaults a Narrado Kit to 16:9, deliverables `16:9` and `9:16`, `plataformas: ["shorts"]` and `musica.politica: "arquivo-dela"`. `aprovar-kit` and `editar-kit` refuse an empty niche or sub-niche; `editar-kit` merges `canal` field by field and Vídeos already started keep the Kit they began with. Field list: `plugin/estudio/skills/novo-projeto/references/kit-schema.md`. Proof: `tests/projeto-narrado.test.mjs`.

## Planned: a look approved for one Vídeo (ADR 0024, not built)

What she approves for one Vídeo only (colors, fonts, captions, motion) becomes data kept beside the Vídeo's own Kit and laid over it, instead of one line of prose in `video.md`. `atualizar-kit-video` copies the whole Kit today and would erase it; under the decision the newer Kit comes in and the approved change stays on top. The voice, the platforms and the channel's identity never change for one Vídeo. Evidence: [grilling record](../sources/grilling-open-issues-wsl-windows-2026-12-24.md), `docs/adr/0024-a-change-approved-for-one-video-lives-beside-its-kit.md`, `plugin/estudio/scripts/lib/editar.mjs`.
