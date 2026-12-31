# Getting started

> Translated from the upstream studio guide `1-primeiros-passos.md`. Talk to the Criadora in pt-BR; this reference is for you.
>
> Paths are relative to her Estúdio folder: the `estudio` skill scaffolds the Remotion template there (`package.json`, `src/`, `remotion.config.ts`), and each Vídeo lives in `projetos/<projeto>/videos/<vídeo>/`. Run `npm` and `npx` with the Node the computer check prints (`tools.node`), from the Estúdio folder. The Criadora never runs these commands herself: you run them, or you tell her in one plain sentence what is missing.

This tutorial takes you from zero to the first edit. It takes about 20 minutes, most of it waiting on installs.

---

## 1. What you need

| Item | What for | Required? |
|---|---|---|
| **Claude** with Claude Code access (Pro or Max plan) | it is your video director | yes |
| **Node.js** (LTS version) | runs Remotion | yes |
| **Python** 3.10 or newer | transcription and the frame sampler | yes |
| **FFmpeg** | reads and converts video | yes |
| **Higgsfield** account with credits | Nível 2 only | no |

You can use Claude in three ways. All of them run the plugin:

- **Claude Desktop, Code tab** (simplest, no terminal);
- **Claude Code in VS Code** (extension);
- **Claude Code in the terminal** (`claude` command).

> The studio **does not work in Cowork or in the regular Claude chat**: it runs programs on her computer. Always use a **Code** session.

## 2. Prepare the computer (the plugin's installer)

She installs the plugin from the `studio` marketplace; she never clones a repository, opens a terminal or uses a package manager. The programs and the speech model it needs come from its own no-admin installer, the **Preparação**. The `estudio` skill starts it, once and in the background (`instalar.sh tudo`), only after the Criadora answers "sim" to one question, "Posso preparar seu computador para editar vídeos? (~2 GB, ~15 min, grátis)"; see *The preparation question* and *Checking on the installer* in the skill: the Perfil and the Projeto go on while it downloads, and the Diretor reads its output (which ends with `installer-exit=<code>`) only right before a step that needs a tool it prepares, such as the ingest of the first recording; when it still runs, the Diretor writes the Criadora one sentence that says what she waits for and ends its turn until the harness wakes it at the installer's end. **Every download the studio needs happens here, once per computer**, whatever the number of Estúdios and Projetos she opens on it, with one exception: the reference videos she pastes for a Narrado Projeto's template, which yt-dlp downloads to a temporary folder when she pastes them and the studio deletes as soon as they are measured. Nothing else is downloaded in the middle of an edit, and transcribing a video afterwards needs no internet.

| What | Where it goes | Size (download) |
|---|---|---|
| Portable Node (official build, pinned version), installed even when the computer has its own Node, because the local services server always runs on it | plugin data folder, `runtime/node/bin/` | ~30–50 MB |
| Static ffmpeg + ffprobe | plugin data folder, `runtime/ffmpeg/` | ~30–200 MB, by system |
| Python through `uv`, with faster-whisper in its own environment | plugin data folder, `runtime/uv/`, `runtime/uv-python/`, `runtime/python/` | ~150 MB |
| yt-dlp (pinned version), in the same environment: it downloads, for a moment, only the reference videos she pastes when a Narrado Projeto's template is measured | plugin data folder, `runtime/python/` | ~20 MB |
| The speech model (`large-v3-turbo`, five files, each checked against its sha256) | plugin data folder, `modelos/large-v3-turbo/` | ~1.6 GB |
| The second listener, for the Prova of a Narrado Vídeo (`vosk`, pinned, in the same environment, and its Portuguese model, fourteen files each checked against its sha256) | plugin data folder, `runtime/python/` and `modelos/vosk-model-small-pt-0.3/` | ~40 MB |
| The face detector, which measures where her face is in every image of a recording (`onnxruntime` and `numpy` pinned in the same environment, and the YuNet model with its `LICENSE`, each file checked against its sha256) | plugin data folder, `runtime/python/` and `modelos/rosto/` | ~40 MB |
| Remotion and its packages (`npm install` of what the Estúdio's `package.json` asks for), one copy for every Estúdio that asks for the same versions | plugin data folder, `runtime/remotion/<version>-…/`; the Estúdio's `node_modules` is a link to it | ~250 MB, once |
| Optional, only when a Narrado Projeto has no key: the free offline voice (the Kokoro runtime `onnxruntime`, `numpy`, `phonemizer` and `espeakng-loader` pinned in the same environment, with the Kokoro model, the `pm_alex` vector and their `LICENSE`; each file checked against its sha256) | plugin data folder, `runtime/python/` and `modelos/voz/` | ~390 MB |
| Optional, only when she says yes during a build: the depth of a photo, for the living photos of a Narrado Vídeo (`onnxruntime` and `numpy` of the face detector, with the MiDaS model, checked against its sha256) | plugin data folder, `runtime/python/` and `modelos/profundidade/` | ~65 MB |

About **2 GB in all**, the figure the preparation question states (the offline voices are not in it: the Projeto Grilling offers them, and runs `instalar.sh voz`, only when she has no key). The model comes from a GitHub Release of the plugin's own repository (see *the speech model* below), so no other website is involved.

- Nothing needs an admin password or opens a system window: every file lands in a folder she owns, and download caches stay in the plugin data folder too.
- Claude Code deletes the plugin data folder when the plugin is uninstalled, so the runtimes and the Remotion packages leave with it; her Estúdio folders stay, with her videos, and the next Preparação links them again.
- `tudo` (every step above except the free offline voice's, in one run) downloads at most three things at once: the speech model; the private Python with its packages and, on a computer with an NVIDIA card, the card's libraries; and Node, ffmpeg, the second listener's model and Remotion. Each file keeps its resume and its sha256 check. A download that fails ends the run with the message its step gives alone, after the other two finish what they were doing, and running `tudo` again fetches only what is missing. The steps run one by one download one thing at a time.
- **One Remotion for every Estúdio.** The `remotion` step looks first for a copy with the versions the Estúdio asks for. When there is one it only makes the link, in about a second and with no download, and the check says so before (`remotionOnComputer: true`). When there is none it downloads one into the plugin data folder, whole, before anything of the Estúdio is touched. An Estúdio from before this rule keeps the packages it has inside its folder until its Remotion is updated; then it moves to the shared copy and its old `node_modules` is deleted. A copy of an older version leaves the disk when the last Estúdio that used it is updated. The browser Remotion draws with is downloaded at the first render, into the same copy, so it also comes once.
- **Windows and WSL are two computers.** Each has its own plugin data folder, its own programs and its own keys, so an Estúdio opened inside WSL does not use what the Windows app downloaded.
- Every step is safe to repeat: a program that already works — the studio's own or one already on the computer — is not downloaded again.
- The programs the studio downloads are **not** on the computer's PATH. Run them by the full path the computer check prints (`tools.node`, `tools.ffmpeg`, `tools.ffprobe`, `tools.python`, `tools.ytdlp`).
- **The speech model.** `instalar.sh modelo` (Windows: `instalar.ps1 -Step modelo`) reads the file list from the plugin's `vendor.json` (source `speech-model`), downloads each file, checks its sha256, and deletes and reports any file that fails. A file that is already there and verified is skipped, so a re-run downloads nothing and an interrupted run resumes with the missing files. The computer check reports `speech-model` in `missing` when any file is absent; it never downloads.
- **The second listener.** `instalar.sh vosk` (Windows: `instalar.ps1 -Step vosk`) is part of `tudo` and is in `missing` as `vosk` when the `vosk` package is absent from the Python of `tools.python` or any file of its model is absent. It makes the private Python first (with faster-whisper) when `python` was not there, installs the pinned `vosk` into it, then downloads the model's fourteen files listed in `vendor.json` (source `local-listener`) from this repository's GitHub Release into `modelos/vosk-model-small-pt-0.3/` (the `ivector/` files go into their folder), with the same sha256 check, resume and no-op re-run as the speech model. Without it the sync check of the Prova answers inconclusive on every Narrado Vídeo.
- **The face detector.** `instalar.sh rosto` (Windows: `instalar.ps1 -Step rosto`) is part of `tudo` and is in `missing` as `face-detector` when `onnxruntime` or `numpy` is absent from the Python of `tools.python` or any file of its model is absent. It makes the private Python first (with faster-whisper) when `python` was not there, installs the pinned `onnxruntime` (the version the free voice pins) and `numpy` into it, then downloads the model `face_detection_yunet_2026may.onnx` and its MIT `LICENSE` listed in `vendor.json` (source `face-detector`) from this repository's GitHub Release into `modelos/rosto/`, with the same sha256 check, resume and no-op re-run as the speech model. It is not part of the free offline voice step: a Gravado Vídeo needs the detector and never runs that one.
- **The free offline voice.** `instalar.sh voz` (Windows: `instalar.ps1 -Step voz`) is not part of `tudo` and is never in `missing`. It first says how much it will download in all (about 390 MB when nothing is there yet, and only what is still missing on a re-run). Then it installs into the private Python the pinned `onnxruntime` (1.23.2 on a Mac, the newest version that has a wheel there), `numpy`, `phonemizer` and `espeakng-loader` (the GPL-3 phonemizer and espeak-ng, fetched and run only as a separate process), and downloads the model `kokoro-v1.0.onnx`, the `pm_alex.npy` vector and the Apache-2.0 `LICENSE` listed in `vendor.json` (source `kokoro-voice`) from this repository's GitHub Release into `modelos/voz/kokoro/`. On a Mac, where the free voice has not yet been run for real, it also installs Piper, the earlier offline voice, as before (the `piper-tts` engine and the `pt_BR-cadu-medium` voice of the `local-voice` source, about 115 MB more), and keeps it. On Linux and Windows, last, once the Kokoro voice is whole, it removes what an earlier Preparação left of Piper, the retired offline voice: it uninstalls its engine from the private Python and deletes its voice folder and any half-downloaded file of it from the plugin data folder, and says so; a computer that never had Piper hears nothing of it. Every file has the same sha256 check, resume and no-op re-run as the speech model, and every download of both installers retries a dropped connection. The services server's `narrate` tool then offers provider `kokoro` (voice `pm_alex`); Piper is retired and `narrate` refuses it, except on a Mac, where `narrate` still speaks with `piper` and `estado` does not flag it.
- **The depth of a photo.** `instalar.sh profundidade` (Windows: `instalar.ps1 -Step profundidade`) is not part of `tudo` and is never in `missing`: the edicao skill asks her about it when a Plano has a living photo. It installs the pinned `onnxruntime` and `numpy` of the face detector when they are absent, then downloads `model-small.onnx` listed in `vendor.json` (source `photo-depth`, about 64 MB) from the release of its authors, isl-org/MiDaS, into `modelos/profundidade/`, with the same sha256 check, resume and no-op re-run as the speech model. The program runs on her computer and no photo leaves it. Without it, `profundidade` answers `depth-model-missing` and the living photos are drawn flat.
- **The NVIDIA graphics card.** On a computer where `nvidia-smi` answers, `instalar.sh python` (Windows: `instalar.ps1 -Step python`, and `tudo` on both) also installs the pinned `nvidia-cublas-cu12` 12.9.2.10, `nvidia-cudnn-cu12` 9.28.1.4 and `nvidia-cuda-nvrtc-cu12` 12.9.86 (about 1.3 GB, from PyPI, under the NVIDIA licence: see `THIRD_PARTY.md` section 6) into the private Python, and `transcrever.py` loads them, so the speech model runs on the card (`dispositivo: "cuda"` in its summary) instead of the processor. A computer without an NVIDIA card never downloads them. The computer check reports `speech-gpu` in `missing` while the card is there and the libraries are not. If they cannot be installed, or the card still fails to open, the transcription runs on the processor, where it hands the speech model half of the computer's logical threads (at least 4, the engine's own default), which are its cores on a processor with two threads per core, and reports the count as `threads` in its summary (the summary of a transcription on the card has no `threads`). macOS has no NVIDIA card and is not affected.
- **If the model is missing when a transcription starts,** `transcrever.py` stops with exit 3 and writes nothing: it never downloads. Offer the Preparação again (it fetches only what is missing).
- Nothing else is installed: no other plugin, marketplace or skill. What the studio needs from third-party skills ships inside the plugin (section 3).

### If a Preparação download is blocked

Some Criadoras run the studio in Claude's cloud workspace, where the domains a session may reach are an account setting, so a Preparação download can fail because the workspace does not let the session reach that address. On her own computer nothing is blocked.

**Give this guidance only after a Preparação download has failed** (a step of `instalar.sh` or `instalar.ps1` ends with "Não consegui baixar…" and the internet itself works), **never up front**: on her own Mac or PC she must not read instructions she does not need, and do not describe the setting while the Preparação is running fine.

When it fails, tell her in plain pt-BR, in **one message with the whole list** (so she does not come back three times):

1. Open Claude (claude.ai or the app) → **Settings → Capabilities** (pt-BR screen: **Configurações → Recursos**).
2. Find the network access section, the one about the domains Claude may reach ("Acesso à rede" / allowed domains).
3. Add every host in the plugin's `hosts.json` (`${CLAUDE_PLUGIN_ROOT}/hosts.json`, the `hosts` list; each entry says in English what it is for, say it in a few plain pt-BR words). Do not shorten the list to the host that failed: the next step would need another one.
4. Come back and say "tenta de novo". Run the failed step again: what was already downloaded and verified is kept.

**On a Team or Enterprise plan only an admin can change this list**, in **Admin settings → Capabilities**. Tell her she cannot see the setting herself, and give her the message to send: the admin adds the hosts from the list, in the same place. Then wait; do not try workarounds.

The list has no Hugging Face host: the speech model and the offline voice come from this repository's own GitHub Releases (see *the speech model* above), so transcribing never needs one. If a session asks her to allow a Hugging Face address, something in the plugin is wrong; do not ask her to add it.

## 3. What ships inside the plugin

The plugin carries what the studio needs from two third-party skills, one to watch videos and one with Remotion best practices, so the Criadora installs only `estudio`:

- **The frame sampler** (`scripts/frames/amostrar.py`): samples frames of her video in two modes, an overview and a face-zone pass over the whole clip. It needs only the Python and ffmpeg from section 2, runs locally, sends nothing anywhere and asks for no key. How to use it: [watching a video](watching-a-video.md).
- **The Remotion rules** ([references/remotion/](remotion/index.md)): short rulebooks per topic, written for the Remotion version the Estúdio template pins.
- **Transcription** stays local and free with faster-whisper and the speech model from section 2; no cloud transcription service or API key is used, and no network is needed once the Preparação is done.

Where each piece comes from, with its license, is in the plugin's `THIRD_PARTY.md`.

## 4. (Nível 2 only) Connect Higgsfield

Follow the section [Connect Higgsfield to Claude](level-2-higgsfield.md#1-connect-higgsfield-to-claude). Summary: in Claude Desktop, **Configurações → Conectores → Adicionar conector personalizado** (Settings → Connectors → Add custom connector), URL `https://mcp.higgsfield.ai/mcp`, and log in to your account.

---

## 5. Understanding the folders

Her Estúdio is any folder she chooses and opens in the Code tab. The `estudio` skill sets it up on first run; everything of hers lives there, never inside the plugin (the plugin's own folder is replaced on every update).

```text
<her Estúdio>/
├─ estudio.json        the marker: "this folder is an Estúdio"
├─ perfil.md           her Perfil (who she is, her Autonomia)
├─ projetos/
│  └─ <projeto>/       one per domain (her company, her personal account…)
│     ├─ projeto.md    the Projeto briefing
│     ├─ kit.json      the Kit de marca (colors, fonts, captions, Formato…)
│     ├─ kit/          the Kit's logos, fonts and reference images
│     └─ videos/
│        └─ <vídeo>/
│           ├─ video.md      the Vídeo document: Status, Rodada, Nível, metrics
│           ├─ original/     her recording, never altered
│           ├─ prints/       screenshots of what she wants animated
│           ├─ transcricao/  (generated) text with the timing of each word
│           ├─ frames/       (generated) frames sampled from the video
│           ├─ plano.json    (generated) the edit plan she approves
│           ├─ revisao/      (generated) the stills of each version she reviews
│           ├─ gerados/      (Nível 2) images and clips generated on Higgsfield
│           └─ entrega/      ← the finished video COMES OUT HERE
├─ src/                the Remotion template: the code of each Vídeo's edit
└─ package.json, remotion.config.ts, node_modules    what Remotion needs (node_modules is a link to the computer's copy)
```

Rule of thumb: **she only touches `prints/`** (to hand in material) **and `entrega/`** (to pick up the result). The rest is the studio's work.

## 6. Her first edit

1. She opens her Estúdio folder in Claude (Desktop → **Code** → choose folder) and types `/estudio:estudio`.
2. The Diretor offers to prepare her computer and to set up the folder, then interviews her once about herself (Perfil) and once per domain (Projeto), and she approves the Kit de marca.
3. For each new Vídeo she hands in the recording and answers only what the Kit does not already answer (`/estudio:novo-video`).
4. She approves (or adjusts) the edit plan and the Quadros de estilo.
5. She checks the review stills of each version and decides.
6. She picks up the video in the Vídeo's `entrega/` folder; the Diretor opens it for her.

Does she not know what to ask for? She can ask the Diretor itself: "o que dá para fazer com esse vídeo?" (what can be done with this video?). It was instructed to suggest options.

## 7. Quick glossary

| Term | Meaning |
|---|---|
| **Master** | your recorded, cut video, the basis of everything |
| **Inserção** (insert) | any element that goes on top of, or in place of, the camera |
| **Overlay** | an insert with a transparent background, sitting on top of the video |
| **B-roll** | supporting full-screen images while you keep talking |
| **Split / tela dividida** | content on one side, camera on the other |
| **PiP** (picture-in-picture) | small camera in a corner |
| **Push-in / punch-in** | slow zoom / quick zoom on the camera |
| **Gatilho** (trigger) | the spoken word that makes an insert appear |
| **Render** | generating the final video file |
| **Still** | a frozen frame exported as an image, used for review |
| **MCP** | the "cable" that connects Claude to an external service, such as Higgsfield |
| **Skill** | a package of instructions that teaches Claude to do a task |
