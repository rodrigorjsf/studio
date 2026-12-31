# Keys: registered once, used by every Projeto

A key she pastes in the plugin's own settings (in Claude Desktop, the Estúdio's page in the plugins menu; in the Claude Code terminal, `/plugin configure`) belongs to **the plugin on that computer**, not to a Projeto or a folder. Every Estúdio and every Projeto she opens there uses the same key. **Before you name a key to her, for any kind of Projeto, look at what is registered.** Asking for a key she already gave is a defect of the studio, not a formality.

## Look first

Call the services server's `key_status` (`mcp__plugin_estudio_services__key_status`), with no arguments. It is free, calls nobody and never shows a key. `services` says, for each one, whether a key is `registered`; `lacks: "region"` means that the Azure Speech key is there and its region is not.

- **Registered**: never ask her for it. Test it (`test_key`, `{"service": "<service>"}`) the first time this Projeto is going to use it, and tell her in one line that the key already in the plugin serves this Projeto too, for example "A sua chave do Gemini já está cadastrada no plugin e funciona; este projeto usa a mesma."
- **Not registered**: ask only when this Projeto needs that service, one at a time, as [the keys step](../../novo-projeto/SKILL.md#the-channels-keys-narrado-only) says, and say that she does it once for all her Projetos.
- **Higgsfield, and any other connector** (a music service, Notion): there is no key. She signs in to the connector with her own account ([level-2-higgsfield.md](level-2-higgsfield.md#1-connect-higgsfield-to-claude)), and `key_status` does not know them. Never write "chave do Higgsfield".

## When the tool is not in the session

The `services` server is not running here, so **you do not know what is registered**. Never conclude that she has no key, and never ask her to register one. Find out which case it is:

| What you see | What it is | What to do |
|---|---|---|
| the computer check lists `node` in `missing` | The server runs on the studio's own Node, which is not here yet. | Do the Preparação, then ask her to close and reopen Claude (or `/reload-plugins`), and look again. |
| `node` is there and the session is a conversation of a Claude project, Cowork or the chat | These sessions do not hand the plugin's settings to the plugin's programs, so the server does not start. Her keys are still saved. | Tell her in one line: "As suas chaves continuam guardadas no plugin, mas esta conversa não alcança elas. Abra esta pasta em uma sessão de Código do Claude Desktop e a gente continua dali." Go on with what needs no key. |
| `node` is there and the session is a Claude Code one | The server failed to start, or the plugin was updated in the middle of the session. | Ask her to close and reopen Claude (or `/reload-plugins`) and look again. |

**Windows and WSL are two computers to the plugin.** Each has its own installation, its own programs and its own keys: a key pasted in the Windows app is not seen by a Claude that runs inside WSL, and the other way round. When she says that the key is registered and `key_status` says that it is not, that is the first thing to check. The same holds for the plugin installed twice from two places: each installation has its own settings.
