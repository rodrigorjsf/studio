import { run, runWithEnv } from './narrado.mjs';
import { dayShifted } from '../../plugin/estudio/scripts/lib/valores.mjs';
import { json } from './publicado.mjs';
import {
  PROJETO, READ_AT, VIDEO, historyEntry, publishedNarrado,
} from './retencao.mjs';

export {
  PROJETO, READ_AT, VIDEO, historyEntry, publishedNarrado,
};

export const FIRST_DAY = '2026-11-30';
export const LAST_DAY = '2026-12-29';
export const REPORTS_UNTIL = '2026-12-27T08:00:00.000Z';

export const dayAt = (offset, from = FIRST_DAY) => dayShifted(from, offset);

export const dayOfNumbers = (dia, impressoes, ctr) => ({ dia, impressoes, ctr });

export const daysFrom = (from, numbers) => numbers.map(([impressoes, ctr], index) => dayOfNumbers(dayAt(index, from), impressoes, ctr));

export const reachInput = (dias, extra = {}) => ({
  de: FIRST_DAY, ate: LAST_DAY, dias, relatoriosAte: REPORTS_UNTIL, em: READ_AT, ...extra,
});

export const registrarAlcance = (dir, input, video = VIDEO, environment = {}) => runWithEnv(environment, 'registrar-alcance', dir, PROJETO, video, json(input)).out;

export const registrarMudanca = (dir, input, video = VIDEO) => run('registrar-mudanca', dir, PROJETO, video, json(input)).out;
