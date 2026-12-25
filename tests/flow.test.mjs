import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  answerBriefing, answerChannel, cleanup, estudio, pluginRoot, projetoDir, run,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';
const VIDEO = 'Pompeia';
// The facts every shot carries, as in generate_image.
const ROMA = { era: 'the year 79', absent: ['electric lights', 'modern boats'], people: 0 };
const ROMA_NO_PEDIDO = 'The scene is set in the year 79: every building, vehicle, object, device and garment in it already existed then, with no sign of anything newer, such as electric lights or modern boats.';
const NO_TEXT = 'Absolutely no text, no letters, no numbers, no logos, no watermark.';

function canalComEstilo() {
  const dir = estudio();
  assert.equal(run('novo-projeto', dir, PROJETO, 'narrado').out.created, true);
  answerBriefing(dir, PROJETO);
  answerChannel(dir, PROJETO, { visual: { receita: 'C', estilo: 'sepia engraving', ancoras: [] } });
  assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  return dir;
}

const videoDir = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);
const folha = (dir, planos) => run('folha-do-flow', dir, PROJETO, VIDEO, JSON.stringify({ planos }));
const ingerir = (dir, request) => run('ingerir-flow', dir, PROJETO, VIDEO, JSON.stringify(request));

function download(dir, name, bytes = 'flow image bytes') {
  const file = path.join(path.dirname(dir), name);
  fs.writeFileSync(file, bytes);
  return file;
}

test('the Google Flow prompt sheet gives each shot its prompt with the Kit style and the no-text clause, under the name it will have in gerados', () => {
  const dir = canalComEstilo();

  const { code, out } = folha(dir, [
    { nome: '03_porto.png', mostra: 'place', ...ROMA, prompt: 'A Roman harbour at dawn, ash in the sky' },
    { nome: '04_fuga.mp4', mostra: 'crowd', era: ROMA.era, absent: ROMA.absent, prompt: 'People running through a narrow street' },
  ]);

  assert.equal(code, 0);
  assert.deepEqual(out, {
    written: true,
    projeto: PROJETO,
    video: VIDEO,
    folha: [
      { nome: '03_porto.png', prompt: `A Roman harbour at dawn, ash in the sky ${ROMA_NO_PEDIDO} The place is empty of people, near and far. sepia engraving ${NO_TEXT}` },
      { nome: '04_fuga.mp4', prompt: `People running through a narrow street ${ROMA_NO_PEDIDO} sepia engraving ${NO_TEXT}` },
    ],
    pasta: 'gerados',
  });
});

test('the prompt sheet refuses a document or a real face under the same truth rules as the generated images, and writes nothing', () => {
  const dir = canalComEstilo();

  const document = folha(dir, [
    { nome: '01_ok.png', mostra: 'place', ...ROMA, prompt: 'A quiet harbour' },
    { nome: '02_jornal.png', mostra: 'object', ...ROMA, prompt: 'The front page of a newspaper announcing the eruption' },
  ]).out;
  const face = folha(dir, [{ nome: '05_plinio.png', mostra: 'real-person', prompt: 'Pliny the Elder' }]).out;

  assert.equal(document.written, false);
  assert.equal(document.reason, 'forbidden');
  assert.equal(document.nome, '02_jornal.png');
  assert.match(document.message, /never generates a document/);
  assert.equal(face.reason, 'forbidden');
  assert.match(face.message, /face of a real person/);
  assert.equal(fs.existsSync(path.join(videoDir(dir), 'flow.json')), false);
});

test('a download from Google Flow is ingested into gerados under the name the sheet gave it, and the sheet says what is still missing', () => {
  const dir = canalComEstilo();
  folha(dir, [
    { nome: '03_porto.png', mostra: 'place', ...ROMA, prompt: 'A Roman harbour at dawn' },
    { nome: '04_fuga.mp4', mostra: 'crowd', era: ROMA.era, absent: ROMA.absent, prompt: 'People running' },
  ]);
  const baixado = download(dir, 'Flow_2026-11-30 harbour.png');

  const { code, out } = ingerir(dir, { nome: '03_porto.png', baixado });

  assert.equal(code, 0);
  assert.deepEqual(out, {
    ingested: true, projeto: PROJETO, video: VIDEO, arquivo: 'gerados/03_porto.png', faltam: ['04_fuga.mp4'],
  });
  assert.equal(fs.readFileSync(path.join(videoDir(dir), 'gerados', '03_porto.png'), 'utf8'), 'flow image bytes');
  assert.equal(fs.existsSync(baixado), true);
});

test('an ingest is refused without a sheet, for a name not on it, for a clip given as an image, and over a file already in gerados', () => {
  const dir = canalComEstilo();
  const baixado = download(dir, 'harbour.png');

  assert.equal(ingerir(dir, { nome: '03_porto.png', baixado }).out.reason, 'no-folha');
  folha(dir, [{ nome: '03_porto.png', mostra: 'place', ...ROMA, prompt: 'A Roman harbour at dawn' }]);
  assert.equal(ingerir(dir, { nome: '09_outro.png', baixado }).out.reason, 'not-in-folha');
  assert.equal(ingerir(dir, { nome: '03_porto.png', baixado: download(dir, 'harbour.mp4') }).out.reason, 'wrong-kind');
  assert.equal(ingerir(dir, { nome: '03_porto.png', baixado: path.join(path.dirname(dir), 'absent.png') }).out.reason, 'file-not-found');
  assert.equal(ingerir(dir, { nome: '03_porto.png', baixado }).out.ingested, true);
  const again = ingerir(dir, { nome: '03_porto.png', baixado: download(dir, 'other.png', 'other bytes') }).out;
  assert.equal(again.ingested, false);
  assert.equal(again.reason, 'exists');
  assert.equal(fs.readFileSync(path.join(videoDir(dir), 'gerados', '03_porto.png'), 'utf8'), 'flow image bytes');
});

test('a sheet written for a redo keeps the shots of the earlier sheet still to ingest', () => {
  const dir = canalComEstilo();
  folha(dir, [
    { nome: '03_porto.png', mostra: 'place', ...ROMA, prompt: 'A Roman harbour at dawn' },
    { nome: '04_fuga.mp4', mostra: 'crowd', era: ROMA.era, absent: ROMA.absent, prompt: 'People running' },
  ]);
  assert.equal(ingerir(dir, { nome: '03_porto.png', baixado: download(dir, 'harbour.png') }).out.ingested, true);

  const redo = folha(dir, [{ nome: '03_porto_b.png', mostra: 'place', ...ROMA, prompt: 'A Roman harbour at dusk' }]).out;
  const later = ingerir(dir, { nome: '04_fuga.mp4', baixado: download(dir, 'fuga.mp4', 'clip bytes') }).out;

  assert.deepEqual(redo.folha.map(({ nome }) => nome), ['03_porto_b.png']);
  assert.equal(later.ingested, true);
  assert.deepEqual(later.faltam, ['03_porto_b.png']);
});

test('the Nível 2 reference of the Diretor describes the Google Flow route with both commands', () => {
  const text = fs.readFileSync(path.join(pluginRoot, 'skills', 'estudio', 'references', 'level-2-higgsfield.md'), 'utf8').replace(/\r\n/g, '\n');
  const section = text.split('### Google Flow by hand')[1]?.split('\n## ')[0] ?? '';

  assert.match(section, /folha-do-flow/);
  assert.match(section, /ingerir-flow/);
});
