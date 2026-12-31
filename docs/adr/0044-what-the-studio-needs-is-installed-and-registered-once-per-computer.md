# What the studio needs is installed and registered once per computer

The person opened a second Estúdio, in another folder, on a computer where the studio already worked. Two things came back as if the computer were new: Remotion was downloaded again (about 250 MB), and the studio asked for the Gemini key that was already in the plugin's settings. For whoever uses the plugin both belong to the plugin, not to a folder.

They had different causes. The runtimes were already shared, in `${CLAUDE_PLUGIN_DATA}`; Remotion was not, because ADR 0004 put it in each Estúdio's `node_modules`. The keys were shared all along: Claude Code keeps `userConfig` by plugin, whatever the folder. It was the Grilling that asked before looking, and it could not look, because its only check was a paid-service call that answered for one key at a time.

**Remotion.** The `remotion` step keeps one copy for each set of versions in `runtime/remotion/<version>-<system>-<digest>/node_modules`, downloaded whole before the Estúdio is touched, and makes the Estúdio's `node_modules` a link to it (a symbolic link; on Windows a junction, which needs no admin rights and crosses disks). The digest is of the dependency sections with the template's pins in place, so two Estúdios that ask for the same thing share, and one that asks for more gets its own copy. Remotion still finds its packages beside the compositions, which is why ADR 0004 had put them there. The check answers `remotionOnComputer`, and the skill then links without asking: nothing is downloaded, so there is nothing to consent to.

**Keys.** The services server gains `key_status`: free, with no network, it says which services have a key and never a value. The skills call it before they name a key, test the registered ones and say in one line that they serve this Projeto too. When the server is not in the session, the studio does not know, and says which of three cases it is instead of asking for a key.

This amends [0004](0004-installer-without-admin-rights.md) (where Remotion lives; uninstalling now removes it) and [0009](0009-api-keys-through-plugin-config-and-a-local-mcp-server.md) (the server answers what is registered).

## Considered options

- **`npm install --global`, or pnpm's shared store.** The first needs a place on the computer that is not the plugin's and does not go away with it; the second needs one more program, and its links from one disk to another fall back to copies.
- **Remotion in the plugin data folder and `NODE_PATH` or a bundler alias.** Remotion's bundler, `tsc` and the editor each resolve packages from the Estúdio's folder. A link is the one change that all of them already understand.
- **A key file of the studio, readable from any session.** Rejected again, as in ADR 0009: it would be a plain file within reach of the model. A conversation of a project or Cowork does not hand the plugin's settings to the plugin's server, and that is for the Desktop app to change; the studio says so and points to a session that can.
- **Moving an existing Estúdio's packages at once.** It would download again for no gain on the day. An Estúdio changes to the shared copy the next time its versions change.

## Consequences

- An Estúdio whose `package.json` has install scripts, workspaces or packages from a folder of hers keeps its own copy, because those write into `node_modules` or point outside it. So does one on a disk that takes no links.
- An `npm install` by hand inside a linked Estúdio replaces the link with a real folder and leaves the shared copy as it was (measured with npm 10). The next `remotion` step links it again.
- A copy of an older version is deleted when no Estúdio the studio knows uses it. When a known Estúdio is on a disk that is not there, nothing is deleted.
- Uninstalling the plugin leaves each Estúdio with a link to nowhere, and the next Preparação mends it.
- Windows and WSL stay two computers: two data folders and two sets of keys.
- Measured on Linux on 2026-12-31 with the real npm: 12.8 s and 291 MB for the first Estúdio, 0.14 s and nothing downloaded for the second. The PowerShell scripts ran on Linux with PowerShell 7; on a real Windows, with 5.1 and the Estúdio on another disk, it is not proved yet.
