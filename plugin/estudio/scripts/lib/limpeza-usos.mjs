// Who else needs a file the cleanup of one Vídeo would delete: a Vídeo still in production, of any
// Projeto, a Projeto's Kit, or an edit in `src/`. The search errs on the side of keeping: every text
// document is read whole, a path counts however it is written (relative, escaped, as a web address,
// with Windows separators, in another case, inside a sentence), and a named folder keeps what it holds.
import fs from 'node:fs';
import path from 'node:path';
import { nfc, subfolders } from './estado.mjs';
import { inProductionOf, recordedVideosOf } from './limpeza-etapas.mjs';
import {
  CONSTRUCAO, ENTREGA, GERADOS, HIGGSEDIT, KIT, MASTER, NARRACAO, ORIGINAL, PREVIA, PRINTS, PROJETOS, QUADROS, REGISTRO_DE_LICENCAS, REVISAO,
} from './layout.mjs';
import { isObject } from './valores.mjs';

const DOCUMENTS = new Set(['.json', '.md', '.txt', '.html']);
const SOURCES = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.json']);
const SOURCE_FOLDER = 'src';
const FOLDERS_OF_ONE_VIDEO = ['videos', 'quadro'];
const NAMES_EVERY_VIDEO = /^src\/(Root|index)\.tsx?$/;
const MEDIA_FOLDERS = ['ativos', 'frames', CONSTRUCAO, ENTREGA, GERADOS, HIGGSEDIT, MASTER, NARRACAO, ORIGINAL, PREVIA, PRINTS, QUADROS, REVISAO];
const LONGEST_PATH = 1024;
const FOLDER_ENDS = /^\/?(?:$|[\s"'`,;:)\]}<>|$*{]|\.(?:\s|$))/;
const QUOTED_PATH = /["'`]([^"'`\n]*\/[^"'`\n]*)["'`]/g;

const decodedRun = (run) => {
  try {
    return decodeURIComponent(run);
  } catch {
    return run;
  }
};

const folded = (text) => nfc(text.replaceAll('\\', '/')).toLowerCase();
const spellingsOf = (text) => [...new Set([text, text.replace(/(?:%[0-9a-f]{2})+/gi, decodedRun)].map(folded))];

function* filesOf(dir, extensions) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* filesOf(file, extensions);
    else if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) yield file;
  }
}

const parsed = (file, text) => {
  if (path.extname(file).toLowerCase() !== '.json') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const childrenOf = (value) => (value !== null && typeof value === 'object' ? Object.entries(value).flat() : []);
const stringsIn = (value) => (typeof value === 'string' ? [value] : childrenOf(value).flatMap(stringsIn));
const objectsIn = (value) => [...(isObject(value) ? [value] : []), ...childrenOf(value).flatMap(objectsIn)];

// A document as the search reads it: {spellings, objects}. JSON is read through its strings, so an
// escaped letter is the letter it stands for.
function documentOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const value = parsed(file, text);
  return value === undefined
    ? { spellings: spellingsOf(text), objects: [] }
    : { spellings: spellingsOf(stringsIn(value).join('\n')), objects: objectsIn(value) };
}

function pathsAfter(text, prefix) {
  const paths = [];
  for (let at = text.indexOf(prefix); at !== -1; at = text.indexOf(prefix, at + 1)) {
    paths.push(text.slice(at + prefix.length, at + prefix.length + LONGEST_PATH));
  }
  return paths;
}

const pathsUnder = ({ spellings }, name) => spellings.flatMap((text) => pathsAfter(text, `${name}/`));

// {"video": "Pompeia", "arquivo": "gerados/cidade.png"}: the Vídeo and the file named side by side.
// `videoLongo` is not such a pair: a Short names its long Vídeo beside its own files.
function pathsBeside({ objects }, name) {
  return objects.flatMap(({ videoLongo, ...fields }) => {
    const values = Object.values(fields).flat().filter((value) => typeof value === 'string').flatMap(spellingsOf);
    return values.includes(name) ? values.filter((value) => value !== name) : [];
  });
}

const slugOf = (...names) => names.join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const slugsOf = ({ projeto, video }) => [slugOf(projeto, video), slugOf(video)];

// What an edit says of a Vídeo: the paths beside its name or, when it names the Vídeo and none of its
// folders, `everything`, because which files it draws cannot be told.
function sourceUse(relative, document, name) {
  const under = pathsUnder(document, name);
  const isNamed = document.spellings.some((text) => ['"', "'", '`'].some((quote) => text.includes(`${quote}${name}${quote}`)));
  if (!isNamed) return { paths: under };
  const beside = document.spellings.flatMap((text) => [...text.matchAll(QUOTED_PATH)].map(([, written]) => written));
  const paths = [...under, ...beside];
  const namesAFolder = paths.some((written) => MEDIA_FOLDERS.some((folder) => written.startsWith(`${folder}/`)));
  return { paths, everything: !namesAFolder && !NAMES_EVERY_VIDEO.test(relative) };
}

const foldersOf = (arquivo) => arquivo.split('/').slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join('/'));
const namesFile = (written, arquivo, folders) => written.startsWith(arquivo)
  || folders.some((folder) => written.startsWith(folder) && FOLDER_ENDS.test(written.slice(folder.length)));

const once = (compute) => {
  let kept;
  return () => {
    kept ??= compute();
    return kept;
  };
};

// Reads the Estúdio at most once, and only when somebody asks: `usersOf({projeto, video, dir})`
// answers the function that says who uses a file of that Vídeo, or null.
export function usesIn(folder, now) {
  const projetosDir = path.join(folder, PROJETOS);
  const everyone = once(() => subfolders(projetosDir).flatMap((name) => {
    const videos = recordedVideosOf(path.join(projetosDir, name));
    const inProduction = new Set(inProductionOf(videos, now));
    return videos.map((video) => ({ ...video, projeto: nfc(name), emProducao: inProduction.has(video) }));
  }));
  const videoDocuments = once(() => everyone().filter(({ emProducao }) => emProducao)
    .map((video) => ({ ...video, documents: [...filesOf(video.dir, DOCUMENTS)].map(documentOf) })));
  const projetoDocuments = once(() => subfolders(projetosDir).map((name) => {
    const [kit, licences] = [KIT, REGISTRO_DE_LICENCAS].map((file) => path.join(projetosDir, name, file)).map((file) => (fs.existsSync(file) ? documentOf(file) : null));
    return { projeto: nfc(name), kit, licences };
  }));
  const sources = once(() => {
    const working = new Set(everyone().filter(({ emProducao }) => emProducao).flatMap(slugsOf));
    const finished = new Set(everyone().filter(({ emProducao }) => !emProducao).flatMap(slugsOf).filter((slug) => !working.has(slug)));
    return [...filesOf(path.join(folder, SOURCE_FOLDER), SOURCES)]
      .map((file) => ({ file, relative: path.relative(folder, file).split(path.sep).join('/') }))
      .filter(({ relative }) => {
        const [, group, owner] = relative.split('/');
        return !(FOLDERS_OF_ONE_VIDEO.includes(group) && finished.has(owner));
      })
      .map(({ file, relative }) => ({ relative, document: documentOf(file) }));
  });

  return function usersOf({ projeto, video, dir }) {
    const name = folded(video);
    const nameFrom = (other) => (other.projeto === projeto ? other.video : `${other.projeto}/${other.video}`);
    const uses = once(() => [
      ...videoDocuments().filter((other) => path.resolve(other.dir) !== path.resolve(dir)).map((other) => ({
        usadoPor: nameFrom(other),
        paths: other.documents.flatMap((document) => [...pathsUnder(document, name), ...pathsBeside(document, name)]),
      })),
      ...projetoDocuments().filter(({ kit }) => kit).map((other) => ({
        usadoPor: `${other.projeto}/${KIT}`, paths: [...pathsUnder(other.kit, name), ...pathsBeside(other.kit, name)],
      })),
      ...projetoDocuments().filter(({ licences }) => licences).flatMap((other) => licencedUses(other, name, everyone(), nameFrom)),
      ...sources().map(({ relative, document }) => ({ usadoPor: relative, ...sourceUse(relative, document, name) })),
    ].filter(({ paths, everything }) => everything || paths.length > 0));
    const byFolder = new Map();
    return (arquivo) => {
      const written = folded(arquivo);
      const folders = foldersOf(written);
      const key = folders.at(-1) ?? '';
      if (!byFolder.has(key)) byFolder.set(key, uses().filter(({ paths, everything }) => everything || paths.some((one) => folders.some((folder) => one.startsWith(folder)))));
      return byFolder.get(key).find(({ paths, everything }) => everything || paths.some((one) => namesFile(one, written, folders)))?.usadoPor ?? null;
    };
  };
}

// The Registro de licenças names every Vídeo an asset was placed in: it is in use while one of them
// is in production.
function licencedUses({ projeto, licences }, name, videos, nameFrom) {
  return licences.objects.filter(({ arquivo, colocacoes }) => typeof arquivo === 'string' && Array.isArray(colocacoes)).flatMap(({ arquivo, colocacoes }) => {
    const paths = spellingsOf(arquivo).flatMap((text) => pathsAfter(text, `${name}/`));
    if (paths.length === 0) return [];
    const placed = new Set(colocacoes.map((place) => (typeof place?.video === 'string' ? nfc(place.video) : null)));
    return videos.filter((other) => other.emProducao && other.projeto === projeto && placed.has(other.video)).map((other) => ({ usadoPor: nameFrom(other), paths }));
  });
}
