// The records of the Trabalhos (trabalhos.mjs): where each one is kept and how it stands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAlive } from './render-bundle.mjs';
import { isObject, readJson } from './valores.mjs';

const TRABALHOS = '.trabalhos';
const RECORD = 'trabalho.json';
const MINUTE_MS = 60_000;
const TOLD_FOR_MS = 7 * 24 * 60 * MINUTE_MS;
const ID = /^\d{8}-\d{6}-(render|animar)(-\d+)?$/;

export const jobsFolder = (estudio) => path.join(estudio, TRABALHOS);
export const recordFile = (folder) => path.join(folder, RECORD);

// Written whole and then renamed, so a reader never finds half a record.
export function writeRecord(folder, record) {
  const file = recordFile(folder);
  const beside = `${file}.${process.pid}`;
  fs.writeFileSync(beside, `${JSON.stringify(record, null, 2)}\n`);
  fs.renameSync(beside, file);
}

// The process of a job started before this computer last started belongs to somebody else now.
const startedSinceBoot = ({ iniciadoEm }) => Date.parse(iniciadoEm) > Date.now() - os.uptime() * 1000;
export const isRunning = (record) => !record.fim && startedSinceBoot(record) && isAlive(record.processo);

export const recordsOf = (estudio) => (fs.existsSync(jobsFolder(estudio)) ? fs.readdirSync(jobsFolder(estudio)) : [])
  .filter((id) => ID.test(id))
  .sort()
  .reverse()
  .map((id) => ({ id, folder: path.join(jobsFolder(estudio), id) }))
  .map((job) => ({ ...job, record: readJson(recordFile(job.folder)) }))
  .filter(({ record }) => isObject(record));

const minutesBetween = (from, to) => Math.round((to - Date.parse(from)) / MINUTE_MS * 10) / 10;

export function standingOf({ id, folder, record }) {
  const rodando = isRunning(record);
  const estado = record.fim?.estado ?? (rodando ? 'rodando' : 'parou');
  const until = record.fim ? Date.parse(record.fim.em) : Date.now();
  return {
    id,
    tipo: record.tipo,
    projeto: record.projeto,
    video: record.video,
    pedido: record.pedido,
    estado,
    iniciadoEm: record.iniciadoEm,
    ...(record.fim && { terminouEm: record.fim.em }),
    ...((rodando || record.fim) && { minutos: minutesBetween(record.iniciadoEm, until) }),
    pasta: folder,
  };
}

// What a session that opens the Estúdio has to know: the jobs still running, and the ones of the last
// week that ended badly with no later one of the same Vídeo that ended well.
export function jobsToTell(estudio) {
  const finished = new Set();
  return recordsOf(estudio).map(standingOf).filter(({
    video, projeto, tipo, estado, iniciadoEm,
  }) => {
    if (Date.now() - Date.parse(iniciadoEm) > TOLD_FOR_MS) return false;
    const of = JSON.stringify([projeto, video, tipo]);
    if (estado === 'terminou' || estado === 'cancelado') finished.add(of);
    return estado === 'rodando' || (['falhou', 'parou'].includes(estado) && !finished.has(of));
  });
}
