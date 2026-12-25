import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { forgetOldMaps } from '../plugin/estudio/scripts/lib/profundidade.mjs';
import { changePlano, PROJETO, RENDER_CENAS, VIDEO, videoComRender } from './support/construcao.mjs';
import { cleanup, pluginRoot, run } from './support/narrado.mjs';
import { stub, tempRoot } from './support/stand-in-programs.mjs';

after(cleanup);

const onPosix = process.platform === 'win32' ? { skip: 'the stand-in programs are shell scripts' } : {};
const hasPython = spawnSync('python3', ['-c', '']).status === 0;
const MAPS = ['construcao', 'profundidade'];
const UNSEEN = { 'verde.png': 'unseen', 'azul.png': 'unseen' };
const living = (cena) => ({ ...cena, tratamento: 'viva' });

// A Python that writes, for each photo asked of it, a map holding the photo's own bytes.
const DRAWS_MAPS = `"${process.execPath}" -e '
const fs = require("node:fs");
const asked = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
fs.appendFileSync(process.argv[2], asked.length + "\\n");
for (const { foto, mapa } of asked) fs.writeFileSync(mapa, "map of " + fs.readFileSync(foto, "utf8"));
' "$2" "$0.log"`;

function living2Of3(script = DRAWS_MAPS) {
  const fixture = videoComRender({ cenas: [living(RENDER_CENAS[0]), RENDER_CENAS[1], living(RENDER_CENAS[2])], assets: UNSEEN });
  const python = path.join(tempRoot(), 'python');
  stub(python, script);
  const measure = () => run('profundidade', fixture.dir, PROJETO, VIDEO, 'ffmpeg', python, '/modelos').out;
  const calls = () => (fs.existsSync(`${python}.log`) ? fs.readFileSync(`${python}.log`, 'utf8').trim().split('\n').map(Number) : []);
  const maps = () => JSON.parse(fs.readFileSync(path.join(fixture.video, ...MAPS, 'mapas.json'), 'utf8')).mapas;
  return { ...fixture, python, measure, calls, maps };
}

test('each living photo gets its map once, and a photo that did not change is not measured again', onPosix, () => {
  const { measure, calls, maps, video } = living2Of3();

  const first = measure();
  assert.deepEqual([first.mapped, first.feitos, first.prontos, first.semArquivo], [true, 2, 0, []]);
  assert.deepEqual(Object.keys(maps()).sort(), ['ativos/azul.png', 'ativos/verde.png']);
  assert.equal(fs.readFileSync(path.join(video, maps()['ativos/azul.png'].arquivo), 'utf8'), 'map of azul.png');

  const again = measure();
  assert.deepEqual([again.feitos, again.prontos], [0, 2]);
  assert.deepEqual(calls(), [2]);
});

test('a replaced photo is measured again and the map of the old one is thrown away', onPosix, () => {
  const { measure, calls, maps, video } = living2Of3();
  measure();
  const old = maps()['ativos/azul.png'].arquivo;
  fs.writeFileSync(path.join(video, 'ativos', 'azul.png'), 'another picture');

  assert.equal(measure().feitos, 1);

  assert.deepEqual(calls(), [2, 1]);
  assert.equal(fs.existsSync(path.join(video, old)), false);
  assert.equal(fs.readFileSync(path.join(video, maps()['ativos/azul.png'].arquivo), 'utf8'), 'map of another picture');
});

test('a living shot whose picture is not there yet is named, and the others are measured', onPosix, () => {
  const fixture = living2Of3();
  changePlano(fixture, (plano) => { delete plano.cenas[2].ativo; });
  const { feitos, semArquivo } = fixture.measure();
  assert.deepEqual([feitos, semArquivo], [1, [3]]);
});

test('before any picture is there the answer already says whether the model is on this computer', onPosix, () => {
  const fixture = living2Of3();
  changePlano(fixture, (plano) => plano.cenas.forEach((cena) => { delete cena.ativo; }));
  const modelos = path.join(tempRoot(), 'modelos');
  const measure = () => run('profundidade', fixture.dir, PROJETO, VIDEO, 'ffmpeg', fixture.python, modelos).out;

  assert.deepEqual([measure().modelo, measure().feitos], [false, 0]);

  const file = path.join(modelos, 'profundidade', 'model-small.onnx');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'the model');
  assert.equal(measure().modelo, true);
});

test('without the model on the computer the answer says so, so the Diretor can ask once', onPosix, () => {
  const { measure, video } = living2Of3('echo "a profundidade das fotos ainda não está preparada" >&2; exit 3');
  const { mapped, reason, modelo, message } = measure();
  assert.deepEqual([mapped, reason, modelo], [false, 'depth-model-missing', false]);
  assert.match(message, /ainda não está preparada/);
  assert.deepEqual(fs.readdirSync(path.join(video, ...MAPS)), [], 'nothing half made is left');
});

test('a picture that cannot be read is named and keeps no map, and the others are still measured', onPosix, () => {
  const skipsBlue = DRAWS_MAPS.replace('of asked)', 'of asked.filter(({ foto }) => !foto.endsWith("azul.png")))');
  const { measure, maps } = living2Of3(skipsBlue);
  const first = measure();
  assert.deepEqual([first.mapped, first.feitos, first.semMapa], [true, 1, [3]]);
  assert.deepEqual(Object.keys(maps()), ['ativos/verde.png']);
  assert.deepEqual(measure().semMapa, [3], 'it is tried again');
});

test('the map of a picture that was replaced leaves the list the render reads', onPosix, () => {
  const { measure, maps, video } = living2Of3();
  measure();
  forgetOldMaps(video);
  assert.equal(Object.keys(maps()).length, 2);
  fs.writeFileSync(path.join(video, 'ativos', 'azul.png'), 'another picture');
  forgetOldMaps(video);
  assert.deepEqual(Object.keys(maps()), ['ativos/verde.png']);
});

test('a program that breaks is a failure with its last words, not a missing model', onPosix, () => {
  const { reason, message } = living2Of3('echo "ran out of memory" >&2; exit 1').measure();
  assert.deepEqual([reason, message], ['depth-failed', 'ran out of memory']);
});

test('the depth program itself leaves with 3 and writes nothing when the model was never downloaded', hasPython ? {} : { skip: 'no python3 on this computer' }, () => {
  const folder = tempRoot();
  const pedido = path.join(folder, 'pedido.json');
  fs.writeFileSync(pedido, JSON.stringify([{ foto: 'a.png', mapa: path.join(folder, 'mapa.png') }]));
  const program = path.join(pluginRoot, 'scripts', 'frames', 'profundidade.py');
  const done = spawnSync('python3', [program, pedido, '--modelos', path.join(folder, 'modelos'), '--ffmpeg', 'ffmpeg'], { encoding: 'utf8' });
  assert.equal(done.status, 3, done.stderr);
  assert.match(done.stderr, /ainda não está preparada/);
  assert.equal(fs.existsSync(path.join(folder, 'mapa.png')), false);
});
