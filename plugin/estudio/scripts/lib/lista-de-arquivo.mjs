import fs from 'node:fs';
import path from 'node:path';
import { PLANO } from './layout.mjs';
import {
  openProjeto, parseEntryRequest, recordFile, saveRegistro,
} from './licencas.mjs';
import {
  FOUND, NOTHING_FOUND, SHOT_MEDIA, isLista,
} from './lista.mjs';
import { checkedPlano, readPlano } from './plano.mjs';
import { isText, parseJsonObject, readJson } from './valores.mjs';
import { findVideo } from './video.mjs';

const MAX_CARD_WORDS = 8;
const RECORDED_FIELDS = ['tipo', 'fonte', 'urls', 'licenca', 'urlDaLicenca', 'textoDaLicenca', 'credito', 'usoComercial', 'somenteHotlink', 'modificado'];
const WRITTEN_FIELDS = ['ativo', 'fonte', 'busca'];

const videoPrefix = (video) => `videos/${video}/`;

function readLista(folder, listaFile) {
  const content = readJson(path.resolve(folder, listaFile));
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

function recordedFile(context, request, video) {
  const recording = recordFile(context, request);
  const { refusal } = recording;
  if (refusal?.reason !== 'record-differs' || refusal.campo !== 'arquivo') return { recording, request };
  const { arquivo } = context.entradas.find((entry) => entry.id === refusal.id);
  if (!arquivo.startsWith(videoPrefix(video))) return { recording, request };
  const reused = { ...request, arquivo };
  return { recording: recordFile(context, reused), request: reused };
}

function recordFound(entry, context, video) {
  const { cena } = entry;
  if (!SHOT_MEDIA.includes(entry.tipo)) return { refusal: { reason: 'invalid-request', cena, message: `tipo must be one of: ${SHOT_MEDIA.join(', ')}` } };
  const recorded = Object.fromEntries(RECORDED_FIELDS.map((field) => [field, entry[field]]));
  const parsed = parseEntryRequest(
    JSON.stringify({ ...recorded, arquivo: `${videoPrefix(video)}${entry.arquivo}` }),
    { colocacoes: [{ video, onde: `cena ${cena}` }] },
  );
  if (parsed.refusal) return { refusal: { cena, ...parsed.refusal } };
  const { recording, request } = recordedFile(context, parsed.request, video);
  const { refusal } = recording;
  if (refusal && refusal.reason !== 'already-recorded') return { refusal: { cena, ...refusal } };
  return {
    request,
    entradas: refusal ? context.entradas : recording.entradas,
    registrada: refusal ? null : {
      cena, id: recording.entry.id, arquivo: request.arquivo, updated: recording.updated,
    },
  };
}

function receiveFound(entry, shot, context, video) {
  if (shot?.tipo !== 'arquivo') return { refusal: notArquivoShot(entry.cena, shot) };
  const recorded = recordFound(entry, context, video);
  if (recorded.refusal) return recorded;
  const { request } = recorded;
  const written = {
    ativo: request.arquivo.slice(videoPrefix(video).length),
    fonte: request.fonte,
    busca: isText(entry.busca) ? entry.busca.trim() : shot.busca,
  };
  const changed = WRITTEN_FIELDS.some((field) => shot[field] !== written[field]);
  return {
    shot: changed ? { ...shot, ...written } : shot,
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
  if (shot?.tipo === 'cartao' && shot.texto === texto) return { shot, cartao: null };
  if (shot?.tipo !== 'arquivo') return { refusal: notArquivoShot(cena, shot) };
  return { shot: { ...shot, tipo: 'cartao', texto }, cartao: { cena, texto, motivo: entry.motivo ?? null } };
}

function receiveAll(entries, {
  cenas, context, textos, video,
}) {
  const received = {
    cenas: [...cenas], entradas: context.entradas, registradas: [], escritas: [], cartoes: [],
  };
  for (const entry of entries) {
    const index = entry.cena - 1;
    const result = entry.status === FOUND
      ? receiveFound(entry, received.cenas[index], { ...context, entradas: received.entradas }, video)
      : receiveNothing(entry, received.cenas[index], textos);
    if (result.refusal) return { refusal: result.refusal };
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
    cenas: Array.isArray(data.cenas) ? data.cenas : [], context, textos: textos.value, video,
  });
  if (received.refusal) return refuse(received.refusal.reason, received.refusal);
  const resulting = { ...data, cenas: received.cenas };
  const check = checkedPlano(found, resulting);
  if (!check.checked) return refuse(check.reason);
  if (!check.pronto.plano) return refuse('not-ready', { problemas: check.problemas.plano });
  const { registradas, escritas, cartoes } = received;
  if (registradas.length > 0) saveRegistro(context.dir, received.entradas);
  if (escritas.length + cartoes.length > 0) fs.writeFileSync(path.join(found.dir, PLANO), `${JSON.stringify(resulting, null, 2)}\n`);
  return {
    received: true, projeto, video, registradas, escritas, cartoes,
  };
}
