import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { nfc } from './estado.mjs';
import {
  MEDIA_CATALOGUE, MOOD_SEARCH_TERMS, isAudioFile, moodKey, openProjeto, parseEntryRequest, recordAsset, recordedReport, saveRegistro,
} from './licencas.mjs';

export function importarMusica(folder, projetoNome, requestText) {
  const { request, refusal } = parseEntryRequest(requestText, { tipo: 'musica' });
  if (refusal) return { imported: false, ...refusal };
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return { imported: false, ...context.refusal };
  const { projeto, dir, entradas, musicFolder } = context;
  const source = path.resolve(request.arquivo);
  if (!fs.statSync(source, { throwIfNoEntry: false })?.isFile()) return { imported: false, reason: 'file-not-found', projeto, arquivo: source };
  if (!isAudioFile(source)) return { imported: false, reason: 'not-audio', projeto, arquivo: request.arquivo };
  const hash = sha256Of(source);
  const arquivo = entradas.find((entry) => entry.hash === hash)?.arquivo ?? `${musicFolder}/${nfc(path.basename(source))}`;
  const destination = path.join(dir, ...arquivo.split('/'));
  const present = fs.existsSync(destination);
  if (present && sha256Of(destination) !== hash) return { imported: false, reason: 'name-taken', projeto, arquivo };
  const recording = recordAsset(context, { ...request, arquivo }, hash);
  if (recording.refusal) return { imported: false, ...recording.refusal };
  if (!present) fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
  saveRegistro(dir, recording.entradas);
  return { imported: true, ...recordedReport(projeto, recording), copied: !present };
}

function trackState(dir, entry) {
  const file = path.join(dir, ...entry.arquivo.split('/'));
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return 'missing';
  return sha256Of(file) === entry.hash ? 'available' : 'changed';
}

function filesWithoutRecord(dir, musicFolder, entradas) {
  const folder = path.join(dir, ...musicFolder.split('/'));
  if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) return [];
  const recorded = new Set(entradas.map((entry) => nfc(entry.arquivo)));
  return fs.readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isAudioFile(entry.name))
    .map((entry) => `${musicFolder}/${entry.name}`)
    .filter((arquivo) => !recorded.has(nfc(arquivo)))
    .sort();
}

export function escolherMusica(folder, projetoNome, humorText) {
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return { picked: false, ...context.refusal };
  const { projeto, dir, entradas, musicFolder } = context;
  const humor = moodKey(humorText);
  if (!Object.hasOwn(MOOD_SEARCH_TERMS, humor)) return { picked: false, reason: 'unknown-humor', projeto, humor: humorText, humores: Object.keys(MOOD_SEARCH_TERMS) };
  const states = entradas
    .filter((entry) => entry.tipo === 'musica' && entry.humores.includes(humor))
    .map((entry) => ({ entry, state: trackState(dir, entry) }));
  const usable = states.filter(({ state }) => state === 'available').map(({ entry }) => entry);
  const report = {
    semRegistro: filesWithoutRecord(dir, musicFolder, entradas),
    indisponiveis: states.filter(({ state }) => state !== 'available').map(({ entry, state }) => ({ id: entry.id, motivo: state })),
  };
  if (usable.length > 0) {
    const [{ id, arquivo, humores, credito }] = usable;
    return {
      picked: true, projeto, humor, faixa: { id, arquivo, humores, credito }, candidatas: usable.map((entry) => entry.id), ...report,
    };
  }
  const termoDeBusca = MOOD_SEARCH_TERMS[humor];
  return {
    picked: false,
    reason: 'no-track-for-mood',
    projeto,
    humor,
    termoDeBusca,
    busca: MEDIA_CATALOGUE.musica.busca.replace('{termo}', encodeURIComponent(termoDeBusca)),
    pasta: musicFolder,
    ...report,
  };
}
