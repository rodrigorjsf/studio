import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APOSTA_DO_ESTUDIO } from '../plugin/estudio/scripts/lib/perfil.mjs';
import {
  cleanup, projetoDir, run, runWithEnv,
} from './support/narrado.mjs';
import {
  documento, ESCOLHA, json, NO_ORIGEM, perfilComAutonomia, PROJETO, videoEm, videoEmIdeia,
} from './support/tema.mjs';

after(cleanup);

const OUTLIER = {
  titulo: 'Pompeia: o último dia', canal: 'Minutos Finais', multiplicador: 16.5, inscritos: 45000,
};
const READ_AT = '2026-12-18T09:30:00.000Z';
const VIDIQ = { fonte: 'vidiq', em: READ_AT };
const PASTED = { fonte: 'colada', em: '2026-12-17' };
const ORIGIN_WRITTEN = /^(outlier|volume|concorrencia)(Origem|Em): +\S/m;

const liberar = (dir, pergunta = 'volume-e-concorrencia') => run('liberar-consulta-vidiq', dir, PROJETO, 'Pompeia', json({ pergunta }));
const escolher = (dir, escolha) => run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, ...escolha })).out;
const historyEntry = (dir) => run('historico', dir, PROJETO).out.videos.find((entry) => entry.video === 'Pompeia');

test('volume and competition read from vidIQ enter the evidence with their origin and date, and the topic is validado by the same rules', () => {
  const dir = videoEmIdeia();
  assert.equal(liberar(dir).out.cleared, true);
  const out = escolher(dir, {
    outlier: OUTLIER, volume: 12000, concorrencia: 35, origem: { volume: VIDIQ, concorrencia: VIDIQ, outlier: PASTED },
  });
  assert.deepEqual(
    [out.chosen, out.validacao, out.faltam, out.volume, out.concorrencia, out.origem],
    [true, 'validado', [], 12000, 35, { outlier: PASTED, volume: VIDIQ, concorrencia: VIDIQ }],
  );
  const entry = historyEntry(dir);
  assert.deepEqual(
    [entry.validacao, entry.faltam, entry.volume, entry.concorrencia, entry.origem],
    ['validado', [], 12000, 35, { outlier: PASTED, volume: VIDIQ, concorrencia: VIDIQ }],
  );
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('an origin with no date carries the day it was recorded, and a pasted number needs no vidIQ query', () => {
  const dir = videoEmIdeia();
  const { code, out } = runWithEnv(
    { ESTUDIO_NOW: '2026-12-18T14:00:00.000Z' },
    'escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, volume: 800, origem: { volume: { fonte: 'colada' } } }),
  );
  assert.equal(code, 0);
  assert.deepEqual(
    [out.chosen, out.validacao, out.faltam, out.origem],
    [true, 'parcial', ['outlier', 'concorrencia'], { ...NO_ORIGEM, volume: { fonte: 'colada', em: '2026-12-18T14:00:00.000Z' } }],
  );
  assert.deepEqual(historyEntry(dir).origem, out.origem);
});

test('a number with no origin stays as before, and its origin reads as null in the answer and in the history', () => {
  const dir = videoEmIdeia();
  const out = escolher(dir, { volume: 800, concorrencia: 20 });
  assert.deepEqual([out.chosen, out.volume, out.concorrencia, out.origem], [true, 800, 20, NO_ORIGEM]);
  assert.deepEqual(historyEntry(dir).origem, NO_ORIGEM);
  assert.doesNotMatch(documento(dir, 'Pompeia'), ORIGIN_WRITTEN);
});

test('an origin of vidIQ is refused while no query is counted on the Vídeo, also after the only one was given back, and nothing changes', () => {
  const dir = videoEmIdeia();
  const before = documento(dir, 'Pompeia');
  const evidence = { volume: 12000, origem: { volume: VIDIQ } };
  const withNone = escolher(dir, evidence);
  assert.deepEqual([withNone.chosen, withNone.reason], [false, 'no-vidiq-query']);
  assert.equal(typeof withNone.message, 'string');

  liberar(dir);
  assert.equal(run('devolver-consulta-vidiq', dir, PROJETO, 'Pompeia').out.returned, true);
  assert.equal(escolher(dir, evidence).reason, 'no-vidiq-query');
  assert.equal(documento(dir, 'Pompeia').replace(/^consultasVidiq: 0\n/m, ''), before);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');

  liberar(dir);
  assert.equal(escolher(dir, evidence).chosen, true);
});

const BAD_ORIGINS = [
  ['an origin that is not an object', 'vidiq', 'origem'],
  ['an origin of a list', ['volume'], 'origem'],
  ['a piece that is not one of the three', { titulo: VIDIQ }, 'origem.titulo'],
  ['a piece the request does not carry', { concorrencia: VIDIQ }, 'origem.concorrencia'],
  ['a piece that is not an object', { volume: 'vidiq' }, 'origem.volume'],
  ['a piece with no source', { volume: { em: READ_AT } }, 'origem.volume.fonte'],
  ['a source that is not one of the two', { volume: { fonte: 'semrush', em: READ_AT } }, 'origem.volume.fonte'],
  ['a source written with another case', { volume: { fonte: 'Vidiq', em: READ_AT } }, 'origem.volume.fonte'],
  ['a date that is not a date', { volume: { fonte: 'colada', em: 'ontem' } }, 'origem.volume.em'],
  ['a date that is null', { volume: { fonte: 'colada', em: null } }, 'origem.volume.em'],
  ['a field that is not one of the two', { volume: { fonte: 'colada', quem: 'ela' } }, 'origem.volume.quem'],
];

for (const [name, origem, field] of BAD_ORIGINS) {
  test(`the topic Gate refuses ${name} by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    const before = documento(dir, 'Pompeia');
    const out = escolher(dir, { volume: 12000, origem });
    assert.equal(out.chosen, false, json(origem));
    assert.equal(out.reason, 'invalid-input', json(origem));
    assert.ok(out.message.includes(field), `${field}: ${out.message}`);
    assert.equal(documento(dir, 'Pompeia'), before);
    assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
  });
}

test('an origin is asked of the outlier too, and only for an outlier the request carries', () => {
  const dir = videoEmIdeia();
  assert.equal(escolher(dir, { origem: { outlier: PASTED } }).reason, 'invalid-input');
  const out = escolher(dir, { outlier: OUTLIER, origem: { outlier: PASTED } });
  assert.deepEqual([out.chosen, out.validacao, out.origem], [true, 'parcial', { ...NO_ORIGEM, outlier: PASTED }]);
});

test('a Vídeo sent back to Ideia that chooses again keeps none of the earlier origins, and the count of queries stays', () => {
  const dir = videoEmIdeia();
  liberar(dir);
  assert.equal(escolher(dir, { volume: 12000, concorrencia: 35, origem: { volume: VIDIQ, concorrencia: VIDIQ } }).chosen, true);
  run('registrar-video', dir, PROJETO, 'Pompeia', json({ status: 'Ideia' }));
  const out = escolher(dir, { volume: 800, origem: { volume: PASTED } });
  assert.deepEqual([out.validacao, out.concorrencia, out.origem], ['parcial', null, { ...NO_ORIGEM, volume: PASTED }]);
  assert.deepEqual(historyEntry(dir).origem, { ...NO_ORIGEM, volume: PASTED });
  assert.match(documento(dir, 'Pompeia'), /^consultasVidiq: 1$/m);
});

test('the origin is written only by the topic Gate: registrar-video refuses every origin field', () => {
  const dir = videoEmIdeia();
  for (const record of [{ volumeOrigem: 'vidiq' }, { volumeEm: READ_AT }, { concorrenciaOrigem: 'vidiq' }, { outlierOrigem: 'colada' }]) {
    const out = run('registrar-video', dir, PROJETO, 'Pompeia', json(record)).out;
    assert.equal(out.recorded, false, json(record));
    assert.equal(out.reason, 'invalid-record', json(record));
  }
  assert.doesNotMatch(documento(dir, 'Pompeia'), ORIGIN_WRITTEN);
});

test('a damaged origin in the Vídeo document is reported by estado and read as no origin by the history', () => {
  const dir = videoEmIdeia();
  liberar(dir);
  escolher(dir, { volume: 12000, origem: { volume: VIDIQ } });
  const file = path.join(projetoDir(dir, PROJETO), 'videos', 'Pompeia', 'video.md');
  fs.writeFileSync(file, documento(dir, 'Pompeia').replace(/^volumeOrigem: vidiq$/m, 'volumeOrigem: semrush'));

  assert.match(run('estado', dir).out.errors[0].message, /volumeOrigem "semrush" must be one of vidiq, colada/);
  const entry = historyEntry(dir);
  assert.deepEqual([entry.volume, entry.origem.volume], [12000, null]);
});

test('with Autonomia alta the Diretor chooses a topic whose volume came from vidIQ, and the origin is kept', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  liberar(dir);
  const out = run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({
    escolha: {
      ...ESCOLHA,
      nicho: 'dentro',
      nichoMotivo: 'É uma tragédia do século XX, o nicho do canal.',
      volume: 12000,
      origem: { volume: VIDIQ },
    },
    decisao: 'Escolhi Pompeia: o vidIQ mostrou o volume e o canal ainda não cobriu o tema.',
  })).out;
  assert.deepEqual([out.approved, out.status, out.validacao, out.origem], [true, 'Pesquisa', 'parcial', { ...NO_ORIGEM, volume: VIDIQ }]);
  assert.deepEqual(historyEntry(dir).origem, { ...NO_ORIGEM, volume: VIDIQ });
});
