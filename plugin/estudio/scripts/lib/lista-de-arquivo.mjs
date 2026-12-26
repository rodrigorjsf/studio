import fs from 'node:fs';
import path from 'node:path';
import { clipShownRefusal, footageRefusals } from './filmagens.mjs';
import {
  clipsAlreadyShown, openProjeto, parseEntryRequest, recordShotFile, saveRegistro,
} from './licencas.mjs';
import {
  FOUND, NOTHING_FOUND, SHOT_MEDIA, isLista,
} from './lista.mjs';
import { readPlano, receivedPlano, savePlano } from './plano.mjs';
import {
  isObject, isText, parseJsonObject, readJson,
} from './valores.mjs';
import { findVideo } from './video.mjs';
import { purposeAsCard } from './visuais.mjs';

const MAX_CARD_WORDS = 8;
const RECORDED_FIELDS = ['tipo', 'fonte', 'urls', 'licenca', 'urlDaLicenca', 'textoDaLicenca', 'credito', 'usoComercial', 'somenteHotlink', 'modificado'];
const FOOTAGE_SHOT_FIELDS = ['midia', 'registro', 'pagina', 'gravadoEm'];
// What only a shot with a picture says: a card that took its place keeps none of it.
const FIELDS_OF_A_PICTURE = ['ativo', 'tratamento', 'mudanca', 'reaproveitamento', ...FOOTAGE_SHOT_FIELDS];
const WRITTEN_FIELDS = ['ativo', 'fonte', 'busca', ...FOOTAGE_SHOT_FIELDS];

const videoFolderOf = (video) => `videos/${video}`;

function readLista(folder, listaFile) {
  const file = path.resolve(folder, listaFile);
  if (!fs.existsSync(file)) return { problem: `there is no file at ${file}: give the Lista by its absolute path, the listaFile that conclude_archive_search answered, or by its path from the Estúdio folder` };
  const content = readJson(file);
  if (!isLista(content)) {
    return { problem: `the Lista must be a JSON file holding {"lista": [...]}, with a whole-number cena and a status of ${FOUND} or ${NOTHING_FOUND} in every entry` };
  }
  const entries = content.lista;
  const repeated = entries.find((entry, index) => entries.findIndex((other) => other.cena === entry.cena) !== index);
  return repeated ? { problem: `the Lista answers cena ${repeated.cena} more than once` } : { entries };
}

const notArquivoShot = (cena, shot) => ({
  reason: 'not-arquivo-shot',
  cena,
  tipo: shot?.tipo ?? null,
  message: `cena ${cena} is not an arquivo shot of the Plano, so the Lista cannot answer it`,
});

// The ranges of a Vídeo are concluded side by side and the Diretor may edit a concluded Lista, so
// a clip is held here to the rules it was concluded with. A Lista concluded before clips said who
// filmed them has no filmagem.
function clipRefusal(entry, context) {
  if (entry.tipo !== 'video' || !isObject(entry.filmagem)) return null;
  return footageRefusals({ ...entry, filmagem: { revisaoPendente: false, ...entry.filmagem } })[0] ?? clipShownRefusal(entry, context.clipsShown);
}

function recordFound(entry, context, video) {
  const { cena } = entry;
  if (!SHOT_MEDIA.includes(entry.tipo)) return { refusal: { reason: 'invalid-request', cena, message: `tipo must be one of: ${SHOT_MEDIA.join(', ')}` } };
  const refusal = clipRefusal(entry, context);
  if (refusal) return { refusal: { cena, ...refusal } };
  const recorded = {
    ...Object.fromEntries(RECORDED_FIELDS.map((field) => [field, entry[field]])),
    ...(entry.tipo === 'video' && isObject(entry.filmagem) && { filmagem: entry.filmagem }),
  };
  const parsed = parseEntryRequest(
    JSON.stringify({ ...recorded, arquivo: `${videoFolderOf(video)}/${entry.arquivo}` }),
    { colocacoes: [{ video, onde: `cena ${cena}` }] },
  );
  if (parsed.refusal) return { refusal: { cena, ...parsed.refusal } };
  const recording = recordShotFile(context, parsed.request, videoFolderOf(video));
  if (recording.refusal) return { refusal: { cena, ...recording.refusal } };
  const { id, arquivo } = recording.entry;
  return {
    arquivo,
    entradas: recording.entradas,
    registrada: recording.changed ? { cena, id, arquivo, updated: recording.updated } : null,
  };
}

const withoutFields = (shot, fields) => Object.fromEntries(Object.entries(shot).filter(([field]) => !fields.includes(field)));

// What the shot says about its clip, as the file found really is: a photograph found for a shot
// that asked for a clip leaves an ordinary photograph shot.
function footageFieldsOf({ tipo, filmagem }) {
  if (tipo !== 'video' || !isObject(filmagem)) return {};
  return { midia: 'video', registro: filmagem.registro, ...(isText(filmagem.gravadoEm) && { gravadoEm: filmagem.gravadoEm.trim() }) };
}

function receiveFound(entry, shot, context, video) {
  if (shot?.tipo !== 'arquivo') return { refusal: notArquivoShot(entry.cena, shot) };
  const recorded = recordFound(entry, context, video);
  if (recorded.refusal) return recorded;
  const written = {
    ativo: path.posix.relative(videoFolderOf(video), recorded.arquivo),
    fonte: entry.fonte,
    busca: isText(entry.busca) ? entry.busca.trim() : shot.busca,
    ...footageFieldsOf(entry),
  };
  const changed = WRITTEN_FIELDS.some((field) => shot[field] !== written[field]);
  return {
    shot: changed ? { ...withoutFields(shot, [...FOOTAGE_SHOT_FIELDS, ...(written.midia ? ['tratamento'] : [])]), ...written } : shot,
    escrita: changed ? { cena: entry.cena, ...written } : null,
    registrada: recorded.registrada,
    entradas: recorded.entradas,
  };
}

function receiveNothing(entry, shot, textos) {
  const { cena } = entry;
  const texto = typeof textos[cena] === 'string' ? textos[cena].trim() : '';
  if (texto === '') return { refusal: { reason: 'card-text-missing', cena, message: `cena ${cena} is a nenhum shot: give its card text in the map of texts, under "${cena}"` } };
  const palavras = texto.split(/\s+/).length;
  if (palavras > MAX_CARD_WORDS) {
    return { refusal: { reason: 'card-text-too-long', cena, palavras, limite: MAX_CARD_WORDS, message: `the card text of cena ${cena} has ${palavras} words; a card holds at most ${MAX_CARD_WORDS}` } };
  }
  const card = { ...withoutFields(shot ?? {}, FIELDS_OF_A_PICTURE), ...purposeAsCard(shot ?? {}), tipo: 'cartao', texto };
  const sameCard = shot?.tipo === 'cartao' && shot.texto === texto;
  if (sameCard && shot.ativo === undefined) return { shot, cartao: null };
  if (!sameCard && shot?.tipo !== 'arquivo') return { refusal: notArquivoShot(cena, shot) };
  return { shot: card, cartao: { cena, texto, motivo: entry.motivo ?? null } };
}

function receiveAll(entries, {
  cenas, context, textos, video,
}) {
  const received = {
    cenas: [...cenas], entradas: context.entradas, registradas: [], escritas: [], cartoes: [], recusas: [],
  };
  for (const entry of entries) {
    const index = entry.cena - 1;
    const result = entry.status === FOUND
      ? receiveFound(entry, received.cenas[index], { ...context, entradas: received.entradas }, video)
      : receiveNothing(entry, received.cenas[index], textos);
    if (result.refusal) {
      received.recusas.push(result.refusal);
      continue;
    }
    received.cenas[index] = result.shot;
    received.entradas = result.entradas ?? received.entradas;
    if (result.registrada) received.registradas.push(result.registrada);
    if (result.escrita) received.escritas.push(result.escrita);
    if (result.cartao) received.cartoes.push(result.cartao);
  }
  return received;
}

export function receberListaDeArquivo(folder, projetoNome, videoNome, listaFile, textosText) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { received: false, ...found.refusal };
  const { projeto, video } = found;
  const refuse = (reason, details = {}) => ({
    received: false, reason, projeto, video, ...details,
  });
  const lista = readLista(folder, listaFile);
  if (lista.problem) return refuse('invalid-lista', { message: lista.problem });
  const textos = parseJsonObject(textosText, 'the card text of each nenhum shot, under its number');
  if (textos.problem) return refuse('invalid-textos', { message: textos.problem });
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return { received: false, ...context.refusal };
  const { data, reason } = readPlano(found.dir);
  if (reason) return refuse(reason);

  const received = receiveAll(lista.entries, {
    cenas: Array.isArray(data.cenas) ? data.cenas : [], context: { ...context, clipsShown: clipsAlreadyShown(found.dir) }, textos: textos.value, video,
  });
  const checked = receivedPlano(found, data, received);
  if (checked.reason) return refuse(checked.reason, checked.details);
  const { registradas, escritas, cartoes } = received;
  if (registradas.length > 0) saveRegistro(context.dir, received.entradas);
  if (escritas.length + cartoes.length > 0) savePlano(found.dir, checked.resulting);
  return {
    received: true, projeto, video, registradas, escritas, cartoes,
  };
}
