// The version of the plugin this copy of the studio is, and the record each Vídeo keeps of the
// versions it was worked on. A Vídeo takes days and the plugin can change under it:
// Claude Code updates a marketplace on its own when she turned that on, and a session keeps the
// copy it loaded until `/reload-plugins` or its next start. The plugin cannot hold its version, so
// it notices a change and says so.
//
//   versoes-do-plugin.json   {"schemaVersion": 1, "versoes": [{versao, desde, avisadaEm?}]}
//
// The first entry is the version the Vídeo started on; each later one is a version it was worked
// on afterwards, `desde` the moment a command or `estado` first saw it on this Vídeo. `avisadaEm`
// marks a change `estado` has reported, so each change is reported once. A Vídeo from before the
// record has no file: `estado` never starts one, and the Vídeo's next command does.
import fs from 'node:fs';
import path from 'node:path';
import { PROJETOS, VERSOES_DO_PLUGIN, VIDEO_DOC, VIDEOS } from './layout.mjs';
import { isObject, nowOf } from './valores.mjs';

const SCHEMA_VERSION = 1;
const MANIFEST = new URL('../../.claude-plugin/plugin.json', import.meta.url);
// The plugin version a test or the maintainer can stand in for the manifest's, as ESTUDIO_NOW stands in for the clock.
const VERSION_OVERRIDE = 'ESTUDIO_VERSAO_DO_PLUGIN';

let shippedVersion;

function manifestVersion() {
  try {
    const { version } = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    return typeof version === 'string' && version !== '' ? version : null;
  } catch {
    return null;
  }
}

// The version of the plugin that runs: plugin.json's, or null when it cannot be read.
export function pluginVersion(environment = process.env) {
  const override = environment[VERSION_OVERRIDE]?.trim();
  if (override) return override;
  if (shippedVersion === undefined) shippedVersion = manifestVersion();
  return shippedVersion;
}

const isEntry = (entry) => isObject(entry) && typeof entry.versao === 'string' && typeof entry.desde === 'string';

// The record in the Vídeo folder `dir`: {versoes} when it is there and sound, {absent} when it
// is not there yet, {damaged} when it cannot be read (it is then left alone, never rewritten).
function readRecord(dir) {
  const file = path.join(dir, VERSOES_DO_PLUGIN);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { absent: true };
  }
  try {
    const saved = JSON.parse(text);
    if (Array.isArray(saved?.versoes) && saved.versoes.length > 0 && saved.versoes.every(isEntry)) return { versoes: saved.versoes };
  } catch {
    // damaged below
  }
  return { damaged: true };
}

// A record that cannot be written (a folder she made read-only) costs the notice, never the step.
function writeRecord(dir, versoes) {
  try {
    fs.writeFileSync(path.join(dir, VERSOES_DO_PLUGIN), `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, versoes }, null, 2)}\n`);
  } catch {
    // the next command or estado tries again
  }
}

// Records the running version on the Vídeo folder `dir` when it differs from the last one
// recorded. `start` is false for `estado`, which never starts a record a Vídeo does not have.
export function recordVersion(dir, { start = true, environment = process.env } = {}) {
  const versao = pluginVersion(environment);
  if (versao === null) return;
  const record = readRecord(dir);
  if (record.damaged || (record.absent && !start)) return;
  const versoes = record.versoes ?? [];
  if (versoes.at(-1)?.versao === versao) return;
  writeRecord(dir, [...versoes, { versao, desde: nowOf(environment).toISOString() }]);
}

// `estado`'s side: records the running version on a Vídeo in progress, then returns each change
// not reported yet ({de, para}) and marks it reported, so the Diretor tells her of it once.
export function untoldVersionChanges(dir, environment = process.env) {
  recordVersion(dir, { start: false, environment });
  const { versoes } = readRecord(dir);
  if (!versoes) return [];
  const avisadaEm = nowOf(environment).toISOString();
  const mudancas = [];
  const marked = versoes.map((entry, index) => {
    if (index === 0 || entry.avisadaEm) return entry;
    mudancas.push({ de: versoes[index - 1].versao, para: entry.versao });
    return { ...entry, avisadaEm };
  });
  if (mudancas.length > 0) writeRecord(dir, marked);
  return mudancas;
}

// The folder of the Vídeo `video` of the Projeto `projeto` in the Estúdio `estudio`, matched with
// the names composed (a Mac may store them decomposed), or null when it is not a Vídeo. Not
// findVideo of video.mjs: that one runs the whole estado() and video.mjs imports this module,
// and the CLI calls this after every command on a Vídeo, so it reads two folders and no more.
export function videoFolderOf(estudio, projeto, video) {
  const named = (dir, name) => {
    try {
      const found = fs.readdirSync(dir).find((entry) => entry.normalize('NFC') === name.normalize('NFC'));
      return found ? path.join(dir, found) : null;
    } catch {
      return null;
    }
  };
  const projetoDir = named(path.join(estudio, PROJETOS), projeto);
  const videoDir = projetoDir && named(path.join(projetoDir, VIDEOS), video);
  return videoDir && fs.existsSync(path.join(videoDir, VIDEO_DOC)) ? videoDir : null;
}

// The CLI's side: after a command on a Vídeo, record the version it ran on.
export function recordVersionOfVideo(estudio, projeto, video) {
  const dir = videoFolderOf(estudio, projeto, video);
  if (dir) recordVersion(dir);
}
