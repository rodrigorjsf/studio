import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { PLANO } from './layout.mjs';
import {
  isRegularFileInside, openProjeto, parseEntryRequest, recordAsset, saveRegistro,
} from './licencas.mjs';
import { checkedPlano, readPlano } from './plano.mjs';
import {
  isObject, isText, parseJsonObject, readJson,
} from './valores.mjs';
import { findVideo } from './video.mjs';

const FOUND = 'encontrado';
const NOTHING_FOUND = 'nenhum';
const FILE_KINDS = ['imagem', 'video'];
const MAX_CARD_WORDS = 8;
const RECORDED_FIELDS = ['tipo', 'fonte', 'urls', 'licenca', 'urlDaLicenca', 'textoDaLicenca', 'credito', 'usoComercial', 'somenteHotlink', 'modificado'];
const WRITTEN_FIELDS = ['ativo', 'fonte', 'busca'];

function readLista(folder, listaFile) {
  const content = readJson(path.resolve(folder, listaFile));
  if (!isObject(content) || !Array.isArray(content.lista)) return { problem: 'the Lista must be a JSON file holding {"lista": [...]}' };
  const entries = content.lista;
  if (!entries.every((entry) => isObject(entry) && Number.isInteger(entry.cena) && [FOUND, NOTHING_FOUND].includes(entry.status))) {
    return { problem: `every entry of the Lista needs a cena, a whole number, and a status of ${FOUND} or ${NOTHING_FOUND}` };
  }
  const repeated = entries.find((entry, index) => entries.findIndex((other) => other.cena === entry.cena) !== index);
  return repeated ? { problem: `the Lista answers cena ${repeated.cena} more than once` } : { entries };
}

const notArquivoShot = (cena, shot) => ({
  reason: 'not-arquivo-shot',
  cena,
  tipo: shot?.tipo ?? null,
  message: `cena ${cena} is not an arquivo shot of the Plano, so the Lista cannot answer it`,
});

function receiveFound(entry, shot, context, video) {
  const { cena } = entry;
  if (shot?.tipo !== 'arquivo') return { refusal: notArquivoShot(cena, shot) };
  if (!FILE_KINDS.includes(entry.tipo)) return { refusal: { reason: 'invalid-request', cena, message: `tipo must be one of: ${FILE_KINDS.join(', ')}` } };
  const recorded = Object.fromEntries(RECORDED_FIELDS.map((field) => [field, entry[field]]));
  const { request, refusal } = parseEntryRequest(
    JSON.stringify({ ...recorded, arquivo: `videos/${video}/${entry.arquivo}` }),
    { colocacoes: [{ video, onde: `cena ${cena}` }] },
  );
  if (refusal) return { refusal: { cena, ...refusal } };
  if (!isRegularFileInside(context.dir, request.arquivo)) {
    return { refusal: { reason: 'asset-not-found', cena, arquivo: entry.arquivo, message: 'arquivo must be a file inside the Vídeo folder, written from it' } };
  }
  const recording = recordAsset(context, request, sha256Of(path.join(context.dir, ...request.arquivo.split('/'))));
  if (recording.refusal && recording.refusal.reason !== 'already-recorded') return { refusal: { cena, ...recording.refusal } };
  const written = { ativo: entry.arquivo, fonte: request.fonte, busca: isText(entry.busca) ? entry.busca.trim() : shot.busca };
  const changed = WRITTEN_FIELDS.some((field) => shot[field] !== written[field]);
  return {
    shot: changed ? { ...shot, ...written } : shot,
    escrita: changed ? { cena, ...written } : null,
    registrada: recording.refusal ? null : {
      cena, id: recording.entry.id, arquivo: request.arquivo, updated: recording.updated,
    },
    entradas: recording.refusal ? context.entradas : recording.entradas,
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

  const cenas = Array.isArray(data.cenas) ? structuredClone(data.cenas) : [];
  let { entradas } = context;
  const registradas = [];
  const escritas = [];
  const cartoes = [];
  for (const entry of lista.entries) {
    const shot = cenas[entry.cena - 1];
    const received = entry.status === FOUND
      ? receiveFound(entry, shot, { ...context, entradas }, video)
      : receiveNothing(entry, shot, textos.value);
    if (received.refusal) return refuse(received.refusal.reason, received.refusal);
    cenas[entry.cena - 1] = received.shot;
    if (received.registrada) registradas.push(received.registrada);
    if (received.escrita) escritas.push(received.escrita);
    if (received.cartao) cartoes.push(received.cartao);
    if (received.entradas) ({ entradas } = received);
  }

  const resulting = { ...data, cenas };
  const check = checkedPlano(found, resulting);
  if (!check.checked) return refuse(check.reason);
  if (!check.pronto.plano) return refuse('plano-invalid', { problemas: check.problemas.plano });
  if (registradas.length > 0) saveRegistro(context.dir, entradas);
  if (escritas.length + cartoes.length > 0) fs.writeFileSync(path.join(found.dir, PLANO), `${JSON.stringify(resulting, null, 2)}\n`);
  return {
    received: true, projeto, video, registradas, escritas, cartoes,
  };
}
