# A published Vídeo frees the disk in three stages, one shown list at a time

A finished Narrado Vídeo leaves gigabytes behind: the versions she reviewed, the parts of the render, review stills, then its images, its narration and the final file. On the first channel, three published families of Vídeos held about 20 GB and less than 20 MB of it was record. The maintainer asked for the studio to free that space once a publication is confirmed, keeping only what serves as log and history. Until now nothing of hers was ever deleted by the studio (`arquivar` only lists the old renders), and a deletion cannot be undone, so we decided what may go, when, and who says yes.

- **One command deletes, and it deletes only what it recognizes.** `limpar-publicado` sorts the files of the Vídeo's folder by the places the studio itself writes. Media in a folder it does not know is named and stays, also when the folder's name only resembles one of the studio's, and in `revisao/` only a version's folder is the studio's. The recording, the Prints, the Kit, the music and the Projeto's own files are never in the list.
- **Three stages, each released by what can still need the files.** The working files go when the Vídeo is on air. The images and the narration go when the long Vídeo and all its Shorts are published, since a Short is still made from them; a Gravado Vídeo has no Shorts, but another Formato can still be asked for, so its images wait 28 days. The delivered files go after the 28-day numbers, when the retention curve has been set against the published one.
- **In use is searched widely, and doubt keeps the file.** Every Vídeo in production of every Projeto, every Kit and every edit in `src/` is read for the path, however it is written. An edit that names the Vídeo without writing whole which file it draws keeps all of them, and a Vídeo whose document cannot be read, which may be a Short of the family, keeps the images and the narration.
- **A Short archived without ever being delivered goes with its long Vídeo**, always with her own yes: it has no link of its own and its versions exist nowhere else.
- **Two steps: a list, then exactly that list.** Without a confirmation the command only looks. The confirmation is the fingerprint of the list it showed, so a file that appears or changes in between is never deleted unseen.
- **On air is checked, not believed.** A recorded link is a claim. The command asks YouTube's public embed description, with no key and no account; with no clear answer only her word replaces the check.
- **Her standing yes is an answer of its own, not her Autonomia.** The Perfil's `limpeza` (`perguntar` or `automática`) covers the first two stages of what she publishes from that day on; an older Vídeo is covered only after she says yes to one cleanup of it, because the answer was given in front of another one. The delivered files are asked for every time: after them, the only copy is the one on YouTube, and another Formato or an overlay is not even there. That she said yes is the Diretor's word to the command, as in every Gate; the code cannot see it, so it holds what does not depend on it: the stage, the list and the record.
- **The history keeps working without the files.** `limpeza.json` keeps the name, the size and, for media, the sha256 of each file that left. What compares a hash (the retention curve, the calibration of the Crítico do espectador, the Folha de publicação) reads the recorded one; what needs the media itself (a new Short) refuses with `media-cleaned`. A small sheet of every image is drawn before they go.

## Considered options

- **Delete everything at the publication.** It frees the most at once, and it takes away the images and the narration while Shorts of the same topic are still to be made, so they would be paid for again.
- **Move the files to the system's trash or to a folder of their own.** Reversible, and it frees nothing until she empties it, which is the step she asked not to have.
- **Let `alta` delete by itself.** Her Autonomia says which decisions about a Vídeo she delegates, and each of them can be taken back in a Rodada. A deletion cannot, so a yes given to the first must not be read as a yes to the second.
- **Delete by hand from the skill, with the list `arquivar` gives.** No new command, but then a prompt decides which paths leave her computer, and nothing in code protects the only copy of a final file.
- **Keep a compressed copy of the images instead of a sheet.** It keeps them usable at lower quality, and nobody reuses them: the prompts and the licences already say how each was made or where it came from.

## Consequences

- After the second stage the Vídeo cannot be re-edited and a new Short of it starts from new images and a new narration. The skill says so before she answers.
- Every reader of a media file of a published Vídeo has to accept that it may be gone, and says `media-cleaned` instead of reading it as damaged.
- On Windows with WSL the freed space stays inside the Linux virtual disk until it is compacted. The studio says so and never compacts it: that stops everything running in WSL.
