// Who else needs a file the cleanup of one Vídeo would delete: a Vídeo of any Projeto that is still
// in production or whose own images still wait, a Projeto's Kit, or an edit in `src/`. The search
// errs on the side of keeping: every text document is read whole, a path counts however it is written
// (relative, escaped, as a web address, with Windows separators, in another case, inside a sentence),
// and a named folder keeps what it holds.
import fs from 'node:fs';
import path from 'node:path';
import { nfc, subfolders } from './estado.mjs';
import {
  inProductionOf, longVideoOf, recordedVideosOf, waitingForMoreOf,
} from './limpeza-etapas.mjs';
import { KIT, PROJETO_DOC, PROJETOS, REGISTRO_DE_LICENCAS } from './layout.mjs';
import { briefingTipo } from './tipo.mjs';
import { isObject } from './valores.mjs';

const DOCUMENTS = new Set(['.json', '.md', '.txt', '.html']);
const SOURCES = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.json']);
const SOURCE_FOLDER = 'src';
const FOLDERS_OF_ONE_VIDEO = ['videos', 'quadro'];
const NAMES_EVERY_VIDEO = /^src\/(Root|index)\.tsx?$/;
const LONGEST_PATH = 1024;
const FOLDER_ENDS = /^\/?(?:$|[\s"'`,;:)\]}<>|$*{]|\.(?:\s|$))/;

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

// `videoLongo` names no use: a Short says its long Vídeo beside its own files.
const ownValues = ({ videoLongo, ...fields }) => Object.values(fields).filter((value) => typeof value === 'string').flatMap(spellingsOf);

// A document as the search reads it: its text in every spelling and, of a JSON, each object with the
// strings it holds directly. JSON is read through its strings, so an escaped letter is the letter.
function documentOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const value = parsed(file, text);
  if (value === undefined) return { spellings: spellingsOf(text), objects: [] };
  return {
    spellings: spellingsOf(stringsIn(value).join('\n')),
    objects: objectsIn(value).map((object) => ({ object, values: ownValues(object) })),
  };
}

function pathsAfter(text, prefix) {
  const paths = [];
  for (let at = text.indexOf(prefix); at !== -1; at = text.indexOf(prefix, at + 1)) {
    paths.push(text.slice(at + prefix.length, at + prefix.length + LONGEST_PATH));
  }
  return paths;
}

const pathsUnder = ({ spellings }, name) => spellings.flatMap((text) => pathsAfter(text, `${name}/`));

// {"video": "Pompeia", "arquivo": "gerados/cidade.png"}, or {"base": "videos/Pompeia", "cenas": […]}:
// an object that names the Vídeo by itself, and every string it holds.
const pathsBeside = ({ objects }, name) => objects
  .filter(({ values }) => values.some((value) => value === name || value.endsWith(`/${name}`)))
  .flatMap(({ object }) => stringsIn(object).flatMap(spellingsOf));

const usesOf = (document, name) => (document.spellings.some((text) => text.includes(name)) ? [...pathsUnder(document, name), ...pathsBeside(document, name)] : []);

const slugOf = (...names) => names.join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const slugsOf = ({ projeto, video }) => [slugOf(projeto, video), slugOf(video)];

// The Vídeo each composition belongs to, as `src/Root.tsx` registers it: {<id>: <folded name>}.
function registeredIn(root) {
  if (!fs.existsSync(root)) return new Map();
  return new Map(fs.readFileSync(root, 'utf8').split('<Composition').slice(1).flatMap((block) => {
    const id = /\bid=\{?["'`]([^"'`]+)["'`]/.exec(block)?.[1];
    const video = /\bvideo:\s*["'`]([^"'`]+)["'`]/.exec(block)?.[1];
    return id && video ? [[id, folded(video)]] : [];
  }));
}

const importsFrom = ({ spellings }, slug) => spellings.some((text) => pathsAfter(text, `/${folded(slug)}`).some((rest) => /^["'`/.]/.test(rest)));

const isLetter = (character) => character !== undefined && /[\p{L}\p{N}]/u.test(character);
const WHOLE_FILE_PATH = /^\/[^\s"'`${}<>*]*[^\s"'`${}<>*/]\.[a-z0-9]+(?=["'`)\s]|$)/;

// What an edit says of a Vídeo. A path written whole keeps that file; any other mention of the name
// keeps `everything`, because which files it draws cannot be told from the text.
function sourceUse(relative, { spellings }, name) {
  const paths = spellings.flatMap((text) => pathsAfter(text, `${name}/`));
  if (NAMES_EVERY_VIDEO.test(relative)) return { paths };
  const everything = spellings.some((text) => {
    for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
      const rest = text.slice(at + name.length, at + name.length + LONGEST_PATH);
      if (!isLetter(text[at - 1]) && !isLetter(rest[0]) && !WHOLE_FILE_PATH.test(rest)) return true;
    }
    return false;
  });
  return { paths, everything };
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

const remembering = (compute) => {
  const kept = new Map();
  return (key) => {
    if (!kept.has(key)) kept.set(key, compute(key));
    return kept.get(key);
  };
};

const familyOf = (projeto, { video, record }) => `${projeto}/${longVideoOf(video, record)}`;

// Reads the Estúdio at most once, and only when somebody asks: `usersOf({projeto, video, dir})`
// answers the function that says who uses a file of that Vídeo, or null.
export function usesIn(folder, now) {
  const projetosDir = path.join(folder, PROJETOS);
  const everyone = once(() => subfolders(projetosDir).flatMap((name) => {
    const dir = path.join(projetosDir, name);
    const videos = recordedVideosOf(dir);
    const inProduction = new Set(inProductionOf(videos, now));
    const waiting = new Set(waitingForMoreOf(videos, briefingTipo(path.join(dir, PROJETO_DOC)), now));
    return videos.map((video) => ({
      ...video, projeto: nfc(name), familia: familyOf(nfc(name), video), emProducao: inProduction.has(video), esperaMais: waiting.has(video),
    }));
  }));
  // Whether a Vídeo may still draw the files of a family: every one in production and, of the other
  // families, a published one that waits. The images of one family are released together, so its own
  // published Vídeos, the one being cleaned among them, hold nothing of it.
  const drawsFrom = (familia) => (other) => other.emProducao || (other.esperaMais && other.familia !== familia);
  const videoDocuments = remembering((dir) => [...filesOf(dir, DOCUMENTS)].map(documentOf));
  const projetoDocuments = once(() => subfolders(projetosDir).map((name) => {
    const [kit, licences] = [KIT, REGISTRO_DE_LICENCAS].map((file) => path.join(projetosDir, name, file)).map((file) => (fs.existsSync(file) ? documentOf(file) : null));
    return { projeto: nfc(name), kit, licences };
  }));
  const allSources = once(() => {
    const registered = registeredIn(path.join(folder, SOURCE_FOLDER, 'Root.tsx'));
    const ownerOf = (relative) => {
      const [, group, owner, ...inside] = relative.split('/');
      if (!FOLDERS_OF_ONE_VIDEO.includes(group) || owner === undefined) return null;
      return inside.length > 0 ? owner : owner.replace(/\.[^.]+$/, '');
    };
    return [...filesOf(path.join(folder, SOURCE_FOLDER), SOURCES)].map((file) => {
      const relative = path.relative(folder, file).split(path.sep).join('/');
      const slug = ownerOf(relative);
      return { file, relative, slug, owner: registered.get(slug) ?? slug };
    });
  });
  const sourceDocument = remembering(documentOf);
  const importsOf = remembering((file) => remembering((slug) => importsFrom(sourceDocument(file), slug)));
  const sourcesFor = remembering((familia) => {
    const draws = drawsFrom(familia);
    const isDrawing = new Map();
    everyone().forEach((video) => [...slugsOf(video), folded(video.video)].forEach((key) => isDrawing.set(key, draws(video) || isDrawing.get(key) === true)));
    const isFinished = ({ slug, owner }) => slug !== null && isDrawing.get(owner) === false;
    const read = allSources().filter((source) => !isFinished(source));
    // The edit of a finished Vídeo needs nothing, unless one that is still read takes a part of it.
    let unread = allSources().filter(isFinished);
    for (let found = read; found.length > 0;) {
      const importers = found.filter(({ relative }) => !NAMES_EVERY_VIDEO.test(relative));
      const imported = new Set(unread.map(({ slug }) => slug).filter((slug) => importers.some(({ file }) => importsOf(file)(slug))));
      found = unread.filter(({ slug }) => imported.has(slug));
      unread = unread.filter(({ slug }) => !imported.has(slug));
      read.push(...found);
    }
    return read;
  });

  return function usersOf({ projeto, video, dir }) {
    const name = folded(video);
    const nameFrom = (other) => (other.projeto === projeto ? other.video : `${other.projeto}/${other.video}`);
    const isItself = (other) => path.resolve(other.dir) === path.resolve(dir);
    const familia = once(() => everyone().find(isItself)?.familia ?? null);
    const drawing = once(() => everyone().filter(drawsFrom(familia())).filter((other) => !isItself(other)));
    const uses = once(() => [
      ...drawing().map((other) => ({
        usadoPor: nameFrom(other),
        paths: videoDocuments(other.dir).flatMap((document) => usesOf(document, name)),
      })),
      ...projetoDocuments().filter(({ kit }) => kit).map((other) => ({
        usadoPor: `${other.projeto}/${KIT}`, paths: usesOf(other.kit, name),
      })),
      ...projetoDocuments().filter(({ licences }) => licences).flatMap((other) => licencedUses(other, name, drawing(), nameFrom)),
      ...sourcesFor(familia()).map(({ file, relative }) => ({ usadoPor: relative, ...sourceUse(relative, sourceDocument(file), name) })),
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
// may still draw it.
function licencedUses({ projeto, licences }, name, drawing, nameFrom) {
  return licences.objects.map(({ object }) => object).filter(({ arquivo, colocacoes }) => typeof arquivo === 'string' && Array.isArray(colocacoes)).flatMap(({ arquivo, colocacoes }) => {
    const paths = spellingsOf(arquivo).flatMap((text) => pathsAfter(text, `${name}/`));
    if (paths.length === 0) return [];
    const placed = new Set(colocacoes.map((place) => (typeof place?.video === 'string' ? nfc(place.video) : null)));
    return drawing.filter((other) => other.projeto === projeto && placed.has(other.video)).map((other) => ({ usadoPor: nameFrom(other), paths }));
  });
}
