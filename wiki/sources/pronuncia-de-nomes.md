---
title: Blind test — how a name is asked for
type: source
updated: 2026-12-25
sources: [../../raw/research/pronuncia-de-nomes/README.md, ../../raw/research/pronuncia-de-nomes/chave-e-notas.json]
---

# Blind test — how a name is asked for

On 2026-12-25 the maintainer heard 28 short clips of the Gemini voice `Puck` without knowing which was which: seven phrases with names, each sent in four ways ([README](../../raw/research/pronuncia-de-nomes/README.md)). It decided what the [narration](../concepts/narration-tts.md) sends for a name.

## Key claims

- **The voice says most names right by itself** [verified: one listener, one take each]. The W of Wagner and of Washington, Wesley Izabel, Randal Fonseca, Andrew Robertson and Francesco Schettino were right in all four versions, with nothing asked too.
- **A rare name needs its sound** [verified, one name]. Jacob van Zanten was wrong with nothing asked, almost right with the language named, and right with the sound given, in the style or written in the text.
- **The instruction does no harm** [verified]. No clip reads it aloud and none is more than 0.4 s longer.
- **A transcription cannot judge a pronunciation** [verified]. The speech model wrote "Wagner" for a text that said "Vágner".

## What it decided

The plugin keeps sending a Brazilian name with its sound and a foreign one with its language in the style, the guide asks for the sound of a foreign name in a language Brazil does not hear every day, and writing the name by its sound in the text stays as the repair ([ADR 0025](../../docs/adr/0025-a-name-is-read-by-who-the-person-is-before-it-is-paid.md)).

## Limits

One take of each is not a rate of success, the phrases are short, and only `Puck` was heard. The two doubts that started the work did not come back in short sentences, so they may belong to those takes.
