import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_SOURCE_ENTRY, PHOTO_ENTRY } from './support/archive-search.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import { cleanup, projetoDir, run } from './support/narrado.mjs';

after(cleanup);

const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const CARD_TEXT = 'Pompeia, 79 d.C.';
const ARCHIVE_SHOT = 1;
const NO_SOURCE_SHOT = 2;
const AI_SHOT = 5;
const AI_SHOT_FILE = 'gerados/05_porto.jpg';

const planoFile = (video) => path.join(video, 'plano.json');
const planoOf = (video) => JSON.parse(fs.readFileSync(planoFile(video), 'utf8'));
const registroOf = (dir) => JSON.parse(fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'), 'utf8'));

function videoComPlano() {
  const prepared = videoPlanejando();
  const plano = { ...planoNarrado(prepared), aprovadoEm: APPROVED_AT, quadrosAprovadosEm: APPROVED_AT };
  writePlano(prepared.video, plano);
  return { ...prepared, plano };
}

function writeInto(video, file, content = `conteúdo de ${file}`) {
  const target = path.join(video, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function receberLista(prepared) {
  writeInto(prepared.video, 'ativos/cena-1.jpg');
  const listaFile = path.join(path.dirname(prepared.dir), 'lista.json');
  fs.writeFileSync(listaFile, JSON.stringify({
    lista: [
      { ...PHOTO_ENTRY, cena: ARCHIVE_SHOT, arquivo: 'ativos/cena-1.jpg' },
      { ...NO_SOURCE_ENTRY, cena: NO_SOURCE_SHOT },
    ],
  }));
  return run('receber-lista-de-arquivo', prepared.dir, PROJETO, VIDEO, listaFile, JSON.stringify({ [NO_SOURCE_SHOT]: CARD_TEXT }));
}

function receberImagens(prepared, imagens = { [AI_SHOT]: AI_SHOT_FILE }, { write = true } = {}) {
  if (write) Object.values(imagens).forEach((file) => writeInto(prepared.video, file));
  return run('receber-imagens-geradas', prepared.dir, PROJETO, VIDEO, JSON.stringify(imagens));
}

const withShot = (cenas, shot, changes) => cenas.map((cena, index) => (index === shot - 1 ? { ...cena, ...changes } : cena));

test('the archive files and the generated images, recorded in either order, leave the same Plano with neither lost', () => {
  const archiveFirst = videoComPlano();
  const imagesFirst = videoComPlano();
  assert.equal(archiveFirst.plano.cenas[AI_SHOT - 1].tipo, 'ia');

  assert.equal(receberLista(archiveFirst).out.received, true);
  assert.equal(receberImagens(archiveFirst).out.received, true);
  assert.equal(receberImagens(imagesFirst).out.received, true);
  assert.equal(receberLista(imagesFirst).out.received, true);

  const expected = {
    ...archiveFirst.plano,
    cenas: withShot(
      withShot(
        withShot(archiveFirst.plano.cenas, ARCHIVE_SHOT, { ativo: 'ativos/cena-1.jpg', fonte: 'wikimedia-commons', busca: 'vesuvio 1944' }),
        NO_SOURCE_SHOT,
        { tipo: 'cartao', texto: CARD_TEXT },
      ),
      AI_SHOT,
      { ativo: AI_SHOT_FILE },
    ),
  };
  assert.deepEqual(planoOf(archiveFirst.video), expected);
  assert.deepEqual(planoOf(imagesFirst.video), expected);
  assert.equal(registroOf(archiveFirst.dir).entradas.length, 1);
  assert.equal(registroOf(imagesFirst.dir).entradas.length, 1);
});

test('receber-imagens-geradas writes only the ativo of each generated shot and names what it wrote', () => {
  const prepared = videoComPlano();

  const { code, out } = receberImagens(prepared);

  assert.equal(code, 0);
  assert.deepEqual(out, {
    received: true, projeto: PROJETO, video: VIDEO, escritas: [{ cena: AI_SHOT, ativo: AI_SHOT_FILE }],
  });
  assert.deepEqual(planoOf(prepared.video), { ...prepared.plano, cenas: withShot(prepared.plano.cenas, AI_SHOT, { ativo: AI_SHOT_FILE }) });
});

test('receiving the same images again changes nothing, and a redo under a new name replaces the ativo', () => {
  const prepared = videoComPlano();
  receberImagens(prepared);
  const before = fs.readFileSync(planoFile(prepared.video), 'utf8');

  const again = receberImagens(prepared);
  assert.deepEqual(again.out.escritas, []);
  assert.equal(fs.readFileSync(planoFile(prepared.video), 'utf8'), before);

  const redone = receberImagens(prepared, { [AI_SHOT]: 'gerados/05_porto_v2.jpg' });
  assert.deepEqual(redone.out.escritas, [{ cena: AI_SHOT, ativo: 'gerados/05_porto_v2.jpg' }]);
  assert.equal(planoOf(prepared.video).cenas[AI_SHOT - 1].ativo, 'gerados/05_porto_v2.jpg');
});

test('a shot that is not an ia shot is refused, naming it, and nothing is written', () => {
  const prepared = videoComPlano();
  const before = fs.readFileSync(planoFile(prepared.video), 'utf8');

  const { code, out } = receberImagens(prepared, { [AI_SHOT]: AI_SHOT_FILE, [ARCHIVE_SHOT]: 'gerados/01_porto.jpg' });

  assert.equal(code, 0);
  assert.equal(out.received, false);
  assert.equal(out.reason, 'not-ia-shot');
  assert.deepEqual(out.recusas.map(({ cena, reason, tipo }) => [cena, reason, tipo]), [[ARCHIVE_SHOT, 'not-ia-shot', 'arquivo']]);
  assert.equal(fs.readFileSync(planoFile(prepared.video), 'utf8'), before);
});

test('a file that is not there, or is not directly inside gerados, is refused and nothing is written', () => {
  const prepared = videoComPlano();
  const before = fs.readFileSync(planoFile(prepared.video), 'utf8');
  writeInto(prepared.video, 'ativos/05_porto.jpg');

  const missing = receberImagens(prepared, { [AI_SHOT]: 'gerados/05_ausente.jpg' }, { write: false });
  const elsewhere = receberImagens(prepared, { [AI_SHOT]: 'ativos/05_porto.jpg' }, { write: false });
  const outside = receberImagens(prepared, { [AI_SHOT]: '../05_porto.jpg' }, { write: false });

  assert.deepEqual([missing, elsewhere, outside].map(({ out }) => [out.received, out.reason]), [
    [false, 'asset-not-found'], [false, 'not-generated'], [false, 'not-generated'],
  ]);
  assert.equal(fs.readFileSync(planoFile(prepared.video), 'utf8'), before);
});

test('receber-imagens-geradas refuses images that are not an object of scene numbers and file paths', () => {
  const prepared = videoComPlano();
  for (const imagens of ['[]', '{"x": "gerados/a.jpg"}', `{"${AI_SHOT}": 3}`, '{}', 'not json']) {
    const { out } = run('receber-imagens-geradas', prepared.dir, PROJETO, VIDEO, imagens);
    assert.equal(out.received, false, imagens);
    assert.equal(out.reason, 'invalid-imagens', imagens);
  }
});

test('receber-imagens-geradas refuses a Vídeo that does not exist, and one with no Plano', () => {
  const prepared = videoPlanejando();

  assert.equal(run('receber-imagens-geradas', prepared.dir, PROJETO, 'Outro', '{"5": "gerados/05_porto.jpg"}').out.reason, 'unknown-video');
  writeInto(prepared.video, AI_SHOT_FILE);
  assert.equal(run('receber-imagens-geradas', prepared.dir, PROJETO, VIDEO, JSON.stringify({ [AI_SHOT]: AI_SHOT_FILE })).out.reason, 'no-plano');
});

test('a generated image shown again is paid once and given to both shots, and a later redo of one does not stop the build', () => {
  const prepared = videoComPlano();
  const [first, again] = [AI_SHOT, AI_SHOT + 1];
  const check = () => run('plano', prepared.dir, PROJETO, VIDEO).out;
  const noticesOfTheReuse = () => check().avisos.filter((aviso) => aviso.startsWith(`cena ${again}:`));
  const paid = check().imagensDeIa;
  const drawn = prepared.plano.cenas[first - 1];
  const cenas = withShot(prepared.plano.cenas, again, { tipo: 'ia', semRegistro: drawn.semRegistro, visual: drawn.visual, reaproveitamento: first });
  writePlano(prepared.video, { ...prepared.plano, cenas });
  assert.deepEqual(check().imagensDeIa, paid);

  assert.equal(receberImagens(prepared, { [first]: AI_SHOT_FILE, [again]: AI_SHOT_FILE }).out.received, true);
  assert.deepEqual(noticesOfTheReuse(), []);

  assert.equal(receberImagens(prepared, { [first]: 'gerados/05_porto_2.jpg' }).out.received, true);
  assert.deepEqual(noticesOfTheReuse(), [`cena ${again}: reaproveitamento names shot ${first}, but the two hold different files`]);
});
