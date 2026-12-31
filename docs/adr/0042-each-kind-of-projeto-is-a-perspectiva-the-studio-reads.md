# Each kind of Projeto is a Perspectiva the studio reads

A kind of Projeto used to be a word that about thirty modules asked for: `if (tipo === 'narrado')`. What a kind is was therefore written nowhere: its stages in one list, its Kit defaults in another, its interview in a third, the commands that serve it in the tests, the personas that work for it only in the prose of the skills. Adding Ficção as the third kind (plugin 0.15.0) changed 37 files, and nothing said which persona a Ficção Vídeo does not use, or why.

We make each kind a **Perspectiva**: one file in `plugin/estudio/perspectivas/`, named by its `tipo`, that holds its stages in order (with who makes, who judges, what she approves and the guide of each), the personas out of its flow with the reason, its **Recursos**, its folders, its Kit defaults, the sections of its interview and the records that hold its configuration. `comum.json` holds what they share: the list of Status values, and the Recursos, each with the commands it serves and the code it refuses with. `lib/perspectiva.mjs` is the only module that reads them, and a command asks it for a Recurso, never for a kind.

## Considered options

- **Leave the kinds in the code and document them.** A document would be the fourth place to keep in step, and the first to be forgotten.
- **One set of skills and commands per kind.** It separates them completely, and it triples what they do have in common: a Gate, a Rodada and a Crítico are the same thing in the three.
- **A plugin per kind.** The same, and she would have to install three.
- **Configuration of hers, in the Estúdio folder.** A Perspectiva names commands, personas and guides that ship with the plugin, so it changes with the plugin. What is hers (the Kit, the records) is already in her folder.

## Consequences

- `scripts/check-plugin.mjs` holds the files against the package: every persona is in a stage or out of the flow with a reason, only a Crítico judges, every command belongs to one Recurso, every guide and heading exists, every Status is known. What a new kind forgets is an error before any Vídeo of it exists.
- A new persona cannot be added without every Perspectiva saying whether it works there. That is the price, and the point.
- `fluxo` answers the flow of a Projeto and the stage a Vídeo is in, so the Diretor asks the studio instead of remembering; `perspectivas` answers the kinds, so the question she is asked has no list of its own.
- The refusal codes and the Status values that existed are unchanged: Gravado and Narrado behave as before, and an Estúdio needs no migration.
- The prose of `edicao` and `novo-video` still tells the kinds apart inside one text. Splitting it is not done here.
