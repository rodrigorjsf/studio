// A Perspectiva is one way of making a Vídeo: what it is able to do, the stages it goes through, who
// works and who judges in each, and what has to be configured. Each one is a file of `perspectivas/`,
// named by its `tipo`; `comum.json` beside them holds what they share: the Status values and the
// Recursos, each with the commands it serves.
//
// The rest of the studio never compares a `tipo` with a name. It asks here whether the Perspectiva has
// a Recurso, so a new Perspectiva is a new file and changes none of the others.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PERSPECTIVAS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'perspectivas');
export const COMUM = 'comum.json';

const read = (name) => JSON.parse(fs.readFileSync(path.join(PERSPECTIVAS_DIR, name), 'utf8'));

const { status: STATUS, recursos: RECURSOS } = read(COMUM);
const PERSPECTIVAS = new Map(fs.readdirSync(PERSPECTIVAS_DIR)
  .filter((name) => name.endsWith('.json') && name !== COMUM)
  .map(read)
  .sort((a, b) => a.ordem - b.ordem)
  .map((perspectiva) => [perspectiva.tipo, perspectiva]));

export const TIPOS = [...PERSPECTIVAS.keys()];
export const DEFAULT_TIPO = [...PERSPECTIVAS.values()].find(({ padrao }) => padrao).tipo;

export const perspectivaDe = (tipo) => PERSPECTIVAS.get(tipo) ?? null;

export function tem(tipo, recurso) {
  if (!Object.hasOwn(RECURSOS, recurso)) throw new Error(`${recurso} is not a Recurso of ${COMUM}`);
  return perspectivaDe(tipo)?.recursos.includes(recurso) === true;
}

const TIPO_DESCONHECIDO = 'invalid-tipo';

// Why a command that needs `recurso` refuses a Projeto of this `tipo`, or null when it does not.
export function semRecurso(tipo, recurso) {
  if (tem(tipo, recurso)) return null;
  return perspectivaDe(tipo) ? RECURSOS[recurso].recusa.replace('{tipo}', tipo) : TIPO_DESCONHECIDO;
}

export const recursosDe = (tipo) => perspectivaDe(tipo).recursos.map((id) => ({ id, descricao: RECURSOS[id].descricao }));

// Which commands need which Recurso, and which serve every Projeto.
export const recursoDoComando = (comando) => Object.keys(RECURSOS).find((id) => RECURSOS[id].comandos.includes(comando)) ?? null;

const STATUS_BY_NAME = new Map(STATUS.map((entry) => [entry.nome, entry]));

// The Status values of a Perspectiva in the order it goes through them; with no valid `tipo`, all of them.
export const statusNames = (tipo) => (perspectivaDe(tipo)?.etapas ?? STATUS).map(({ status, nome }) => status ?? nome);

// Delivered or archived: the Vídeo's work is done.
export const isFinished = (status) => STATUS_BY_NAME.get(status)?.terminada === true;

// Her turn by nature. In any other Status a Vídeo waits for her only while its Gate is open.
export const waitsForHer = (status) => STATUS_BY_NAME.get(status)?.esperaPorEla === true;

export const firstStatus = (tipo) => statusNames(tipo)[0];
