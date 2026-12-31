// `registro`, `gravar-registro` and `aprovar-registro`: the settings a Perspectiva keeps on disk so the
// next Vídeo follows the same pattern. Every record behaves alike: an edit holds only what changes, her
// decisions and the studio's suggestions never mix, what is still open is named, and her approval of an
// item keeps a digest, so a later change of it asks for her again. What a record holds is the business of
// its own module; adding one is an entry in RECORDS and a line in the `configura` of a Perspectiva.
import fs from 'node:fs';
import path from 'node:path';
import {
  APPROVAL_STATES, approvalState, lineField, onlyKeys, problemList,
} from './conferencia.mjs';
import { merge } from './editar.mjs';
import { estado, nfc } from './estado.mjs';
import { fichasOf } from './ficha.mjs';
import { FORMAS } from './formas-dos-registros.mjs';
import { kitOfVideo } from './kit.mjs';
import { KIT, PROJETOS } from './layout.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { findProjeto } from './projeto.mjs';
import { holding, writeRecord } from './registro-compartilhado.mjs';
import { GERACAO_RECORDS } from './registros-de-geracao.mjs';
import { HISTORIA_RECORDS } from './registros-de-historia.mjs';
import { TRILHA_RECORDS } from './registros-de-trilha.mjs';
import { readScript } from './roteiro-de-ficcao.mjs';
import { seriesOf } from './serie.mjs';
import { digestOf } from './turnos.mjs';
import {
  isFile, isLine, isObject, nowOf, parseJson, parseJsonObject, readJson,
} from './valores.mjs';
import { findVideoOfAnyKind } from './video.mjs';

const RECORDS = { ...HISTORIA_RECORDS, ...TRILHA_RECORDS, ...GERACAO_RECORDS };
export const RECORD_NAMES = Object.keys(RECORDS);

const SHARED_FIELDS = ['schemaVersion', 'propostas', 'aprovacoes'];
const SUGGESTION_FIELDS = ['campo', 'valor', 'motivo'];
const LOCKED = ['schemaVersion', 'aprovacoes'];
const NOTHING_APPROVED = {};

function withoutNulls(value) {
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null).map(([key, entry]) => [key, withoutNulls(entry)]));
}

function suggestionsField(say, value) {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    say('propostas', 'must be a list');
    return;
  }
  value.forEach((item, index) => {
    if (!onlyKeys(say, `propostas[${index}]`, item, SUGGESTION_FIELDS)) return;
    lineField(say, `propostas[${index}].campo`, item.campo);
    lineField(say, `propostas[${index}].motivo`, item.motivo);
  });
}

function problemsOf(name, content, context) {
  const { problems, say } = problemList();
  if (!onlyKeys(say, name, content, [...SHARED_FIELDS, ...RECORDS[name].campos])) return problems;
  suggestionsField(say, content.propostas);
  RECORDS[name].conferir(say, content, context);
  return problems;
}

// Where a Perspectiva's records live and what they are held against: the Projeto, its series and
// characters, and, for a Vídeo, its script. `ler` reads another record of the same Projeto or Vídeo.
export function contextOf(folder, projetoNome, videoNome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(projetoNome));
  if (!projeto) return { refusal: { reason: 'unknown-projeto' } };
  const projetoDir = path.join(folder, PROJETOS, findProjeto(folder, projetoNome));
  const context = { projeto: projeto.id, tipo: projeto.tipo, projetoDir, kit: readJson(path.join(projetoDir, KIT)) ?? null };
  if (videoNome !== undefined) {
    const found = findVideoOfAnyKind(folder, projetoNome, videoNome);
    if (found.refusal) return { refusal: found.refusal };
    Object.assign(context, { video: found.video, videoDir: found.dir, roteiro: readScript(found.dir).script ?? null, kit: kitOfVideo(found.dir) ?? context.kit });
  }
  context.series = seriesOf(projetoDir);
  context.fichas = fichasOf(projetoDir, context.series.map(({ nome }) => nome));
  context.ler = (name) => readRecord(name, context).content;
  return context;
}

const folderOf = (name, context) => (RECORDS[name].doVideo ? context.videoDir : context.projetoDir);
export const fileOf = (name, context) => path.join(folderOf(name, context), RECORDS[name].arquivo);
// The files a record names are inside its own folder, unless it says they are inside the Projeto's.
const filesFolderOf = (name, context) => (RECORDS[name].arquivosDoProjeto ? context.projetoDir : folderOf(name, context));

// A record as it is on disk: `content` is its shape with nothing in it when the file does not exist yet.
export function readRecord(name, context) {
  const file = fileOf(name, context);
  const empty = { schemaVersion: 1, ...structuredClone(RECORDS[name].vazio) };
  if (!fs.existsSync(file)) return { file, content: empty, exists: false, problems: [] };
  const { value, problem } = parseJson(fs.readFileSync(file, 'utf8'));
  if (problem || !isObject(value)) return { file, content: empty, exists: true, damaged: true, problems: [problem ?? 'must be a JSON object'] };
  return { file, content: { ...empty, ...withoutNulls(value) }, exists: true, problems: [] };
}

function fingerprintOf({ conteudo, arquivos = [] }, dir) {
  const files = arquivos.map((arquivo) => {
    const file = path.join(dir, ...arquivo.split('/'));
    return [arquivo, isFile(file) ? digestOf(fs.readFileSync(file).toString('base64')) : null];
  });
  return digestOf(JSON.stringify([conteudo, files]));
}

// The items of a record she approves one by one, each with what is still open in it and whether her
// approval still covers it as it is now.
export function itemsOf(name, context) {
  const { content } = readRecord(name, context);
  const dir = filesFolderOf(name, context);
  return RECORDS[name].itens(content, context).map((item) => {
    const impressao = fingerprintOf(item, dir);
    return {
      item: item.item, abertos: item.abertos, impressao, situacao: approvalState((content.aprovacoes ?? NOTHING_APPROVED)[item.item], impressao),
    };
  });
}

export const isCurrent = ({ situacao }) => situacao === APPROVAL_STATES.current;

function located(folder, projetoNome, name, videoNome) {
  const definition = Object.hasOwn(RECORDS, name) ? RECORDS[name] : null;
  if (!definition) return { refusal: { reason: 'unknown-registro', message: `the records are: ${RECORD_NAMES.join(', ')}` } };
  const context = contextOf(folder, projetoNome, definition.doVideo ? videoNome : undefined);
  if (context.refusal) return context;
  const { projeto, tipo, video } = context;
  if (!tem(tipo, definition.recurso)) return { refusal: { reason: semRecurso(tipo, definition.recurso), projeto, tipo } };
  if (definition.doVideo && videoNome === undefined) return { refusal: { reason: 'needs-video', projeto, message: `${name} belongs to one Vídeo: name it` } };
  return { definition, context, answer: { projeto, ...(definition.doVideo && { video }), registro: name } };
}

const publicItems = (name, context) => itemsOf(name, context).map(({ impressao, ...item }) => item);
const noticesOf = (definition, content, context) => definition.avisos?.(content, context) ?? [];

export function registro(folder, projetoNome, name, videoNome) {
  const { refusal, definition, context, answer } = located(folder, projetoNome, name, videoNome);
  if (refusal) return { read: false, ...refusal };
  const { content, damaged, exists, problems } = readRecord(name, context);
  if (damaged) return { read: false, reason: 'damaged', ...answer, arquivo: definition.arquivo, errors: problems };
  const { aprovacoes, ...conteudo } = content;
  return {
    read: true,
    ...answer,
    arquivo: definition.arquivo,
    existe: exists,
    forma: FORMAS[name],
    conteudo,
    itens: publicItems(name, context),
    errors: problemsOf(name, content, context),
    avisos: noticesOf(definition, content, context),
  };
}

export function gravarRegistro(folder, projetoNome, name, editText, videoNome) {
  const { value: edit, problem } = parseJsonObject(editText, 'only the fields that change');
  if (problem) return { saved: false, reason: 'invalid-edit', message: problem };
  const { refusal, definition, context, answer } = located(folder, projetoNome, name, videoNome);
  if (refusal) return { saved: false, ...refusal };
  const locked = Object.keys(edit).find((key) => LOCKED.includes(key));
  const reserved = locked ? `${locked} is written by the studio only` : definition.reservado?.(edit);
  if (reserved) return { saved: false, reason: 'invalid-edit', ...answer, message: reserved };
  return holding(fileOf(name, context), () => {
    const { file, content: before, damaged, problems } = readRecord(name, context);
    if (damaged) return { saved: false, reason: 'damaged', ...answer, errors: problems };
    const content = withoutNulls(merge(before, edit));
    const errors = problemsOf(name, content, context);
    if (errors.length > 0) return { saved: false, reason: 'invalid', ...answer, errors };
    writeRecord(file, content);
    return {
      saved: true, ...answer, arquivo: definition.arquivo, itens: publicItems(name, context), avisos: noticesOf(definition, content, context),
    };
  });
}

const ALL = 'todos';
const NEEDS_ITEMS = `needs itens: a list of the items \`registro\` names, or "${ALL}"`;

// Her approval of the items she was shown. The answer to `open-fields` is to ask her, never to fill a
// field so the command passes.
export function aprovarRegistro(folder, projetoNome, name, requestText, videoNome) {
  const { value: request, problem } = parseJsonObject(requestText, 'itens');
  const asked = request?.itens;
  if (problem || !(asked === ALL || (Array.isArray(asked) && asked.length > 0 && asked.every(isLine)))) return { approved: false, reason: 'invalid-request', message: problem ?? NEEDS_ITEMS };
  const { refusal, context, answer } = located(folder, projetoNome, name, videoNome);
  if (refusal) return { approved: false, ...refusal };
  return holding(fileOf(name, context), () => {
    const { file, content, damaged, problems } = readRecord(name, context);
    const errors = damaged ? problems : problemsOf(name, content, context);
    if (errors.length > 0) return { approved: false, reason: 'invalid', ...answer, errors };
    const items = itemsOf(name, context);
    const unknown = asked === ALL ? [] : asked.filter((wanted) => !items.some(({ item }) => item === nfc(wanted)));
    if (unknown.length > 0 || items.length === 0) return { approved: false, reason: 'unknown-item', ...answer, desconhecidos: unknown, itens: items.map(({ item }) => item) };
    const chosen = items.filter((entry) => (asked === ALL || asked.some((wanted) => nfc(wanted) === entry.item)) && !isCurrent(entry));
    if (chosen.length === 0) return { approved: false, reason: 'already-approved', ...answer };
    const open = chosen.filter(({ abertos }) => abertos.length > 0).map(({ item, abertos }) => ({ item, abertos }));
    if (open.length > 0) return { approved: false, reason: 'open-fields', ...answer, abertos: open };
    const em = nowOf().toISOString();
    const aprovacoes = { ...content.aprovacoes, ...Object.fromEntries(chosen.map(({ item, impressao }) => [item, { em, impressao }])) };
    writeRecord(file, { ...content, aprovacoes });
    return { approved: true, ...answer, itens: chosen.map(({ item }) => item), aprovadoEm: em };
  });
}
