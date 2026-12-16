import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot } from './support/narrado.mjs';
import { installRemotionApiStandIn } from './support/remotion-api-stand-in.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const DRIVER = path.join(pluginRoot, 'scripts', 'render-driver.mjs');
const COMPOSITION = 'minha-empresa-dica-rapida';
const BUNDLE_FOLDER = '.bundles';

function driverEstudio() {
  const estudio = path.join(newTemporaryFolder('estúdio driver '), 'Meu Estúdio');
  fs.mkdirSync(path.join(estudio, 'src'), { recursive: true });
  fs.mkdirSync(path.join(estudio, 'projetos', 'Minha Empresa', 'videos', 'Dica rápida'), { recursive: true });
  fs.writeFileSync(path.join(estudio, 'package.json'), JSON.stringify({ name: 'estudio', dependencies: { '@remotion/cli': '4.0.547', remotion: '4.0.547', react: '19.2.4' } }));
  fs.writeFileSync(path.join(estudio, 'tsconfig.json'), '{}');
  fs.writeFileSync(path.join(estudio, 'remotion.config.ts'), 'export {};\n');
  fs.writeFileSync(path.join(estudio, 'src', 'index.ts'), "registerRoot(Root);\n");
  fs.writeFileSync(path.join(estudio, 'src', 'Root.tsx'), 'export const Root = () => null;\n');
  const remotion = installRemotionApiStandIn(estudio);
  const video = path.join(estudio, 'projetos', 'Minha Empresa', 'videos', 'Dica rápida');
  return { estudio, video, remotion };
}

const stillOf = (video, label, frame, extra = {}) => ({
  arquivo: `revisao/v01/${label}.png`, destino: path.join(video, 'revisao', 'v01', `${label}.png`), composicao: COMPOSITION, quadro: frame, ...extra,
});

function drive(estudio, quadros, { environment = {}, cwd = estudio } = {}) {
  const batch = JSON.stringify({ estudio, quadros });
  const finished = spawnSync(process.execPath, [DRIVER, `--lote=${batch}`], { cwd, encoding: 'utf8', env: { ...process.env, ...environment } });
  const lines = finished.stdout.split('\n').filter(Boolean);
  return { code: finished.status, events: lines.map((line) => JSON.parse(line)), stdout: finished.stdout, stderr: finished.stderr };
}

const eventsNamed = (run, name) => run.events.filter(({ evento }) => evento === name);

test('a batch of stills draws every one of them in a single browser from a single bundle', () => {
  const { estudio, video, remotion } = driverEstudio();

  const run = drive(estudio, [stillOf(video, '01-abertura', 0), stillOf(video, '02-numero', 45), stillOf(video, '03-chamada', 89)]);

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(run.events.map(({ evento }) => evento), ['lote', 'bundle', 'quadro', 'quadro', 'quadro', 'fim']);
  assert.deepEqual(eventsNamed(run, 'quadro').map(({ arquivo, quadro }) => [arquivo, quadro]), [['revisao/v01/01-abertura.png', 0], ['revisao/v01/02-numero.png', 45], ['revisao/v01/03-chamada.png', 89]]);
  assert.deepEqual(eventsNamed(run, 'fim').map(({ quadros }) => quadros), [3]);
  assert.deepEqual([remotion.calls('bundle').length, remotion.calls('openBrowser').length, remotion.calls('renderStill').length], [1, 1, 3]);
  assert.deepEqual(remotion.calls('close').map(({ silent }) => silent), [true]);
  assert.equal(fs.readFileSync(path.join(video, 'revisao', 'v01', '02-numero.png'), 'utf8'), `still of ${COMPOSITION} at frame 45`);
  assert.ok(remotion.calls('renderStill').every(({ browserGiven, imageFormat, overwrite }) => browserGiven && imageFormat === 'png' && overwrite === true));
});

test('a composition is selected once for every set of props it is asked with', () => {
  const { estudio, video, remotion } = driverEstudio();
  const titulo = { projeto: 'Minha Empresa', video: 'Dica rápida', titulo: 'A' };

  const run = drive(estudio, [
    stillOf(video, 'a', 0, { props: titulo }),
    stillOf(video, 'b', 30, { props: { ...titulo } }),
    stillOf(video, 'c', 60, { props: { ...titulo, titulo: 'B' } }),
    stillOf(video, 'd', 90, { composicao: 'QuadroDeEstilo', props: titulo }),
    stillOf(video, 'e', 91, { props: titulo }),
  ]);

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(remotion.calls('selectComposition').map(({ id, inputProps }) => [id, inputProps.titulo]), [[COMPOSITION, 'A'], [COMPOSITION, 'B'], ['QuadroDeEstilo', 'A']]);
  assert.deepEqual(remotion.calls('renderStill').map(({ inputProps }) => inputProps.titulo), ['A', 'A', 'B', 'A', 'A']);
  assert.equal(remotion.calls('openBrowser').length, 1);
});

test('props kept in a file are read when the still is drawn', () => {
  const { estudio, video, remotion } = driverEstudio();
  const propsFile = path.join(video, 'construcao', 'props-do-render.json');
  fs.mkdirSync(path.dirname(propsFile), { recursive: true });
  fs.writeFileSync(propsFile, JSON.stringify({ projeto: 'Minha Empresa', cenas: [{ ativo: 'fotos-de-render/a.jpg' }] }));

  const run = drive(estudio, [stillOf(video, 'a', 12, { propsArquivo: propsFile })]);

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(remotion.calls('renderStill')[0].inputProps, { projeto: 'Minha Empresa', cenas: [{ ativo: 'fotos-de-render/a.jpg' }] });
});

test('a second batch with an unchanged template reuses the bundle the first one made', () => {
  const { estudio, video, remotion } = driverEstudio();

  const first = drive(estudio, [stillOf(video, 'a', 0)]);
  const second = drive(estudio, [stillOf(video, 'b', 10), stillOf(video, 'c', 20)]);

  const [firstBundle] = eventsNamed(first, 'bundle');
  const [secondBundle] = eventsNamed(second, 'bundle');
  assert.deepEqual([firstBundle.reaproveitado, secondBundle.reaproveitado], [false, true]);
  assert.equal(secondBundle.chave, firstBundle.chave);
  assert.match(firstBundle.chave, /^[0-9a-f]{16}$/);
  assert.equal(remotion.calls('bundle').length, 1);
  assert.deepEqual(fs.readdirSync(path.join(estudio, BUNDLE_FOLDER)), [firstBundle.chave]);
  assert.ok(remotion.calls('renderStill').every(({ serveUrl }) => serveUrl === path.join(estudio, BUNDLE_FOLDER, firstBundle.chave)));
});

test('a changed template file makes a new bundle and the old one stays', () => {
  const { estudio, video, remotion } = driverEstudio();
  const first = drive(estudio, [stillOf(video, 'a', 0)]);

  fs.writeFileSync(path.join(estudio, 'src', 'Root.tsx'), 'export const Root = () => "another look";\n');
  const second = drive(estudio, [stillOf(video, 'b', 0)]);
  fs.writeFileSync(path.join(estudio, 'src', 'Root.tsx'), 'export const Root = () => null;\n');
  const third = drive(estudio, [stillOf(video, 'c', 0)]);

  const [firstBundle, secondBundle, thirdBundle] = [first, second, third].map((run) => eventsNamed(run, 'bundle')[0]);
  assert.deepEqual([firstBundle.reaproveitado, secondBundle.reaproveitado, thirdBundle.reaproveitado], [false, false, true]);
  assert.notEqual(secondBundle.chave, firstBundle.chave);
  assert.equal(thirdBundle.chave, firstBundle.chave);
  assert.deepEqual(fs.readdirSync(path.join(estudio, BUNDLE_FOLDER)).sort(), [firstBundle.chave, secondBundle.chave].sort());
  assert.equal(remotion.calls('bundle').length, 2);
});

test('a file added under src, a new file in a subfolder, and a changed dependency version each make a new bundle', () => {
  const { estudio, video } = driverEstudio();
  const keyAfter = (change) => {
    change();
    return eventsNamed(drive(estudio, [stillOf(video, 'a', 0)]), 'bundle')[0].chave;
  };
  const original = keyAfter(() => {});

  const withNewFile = keyAfter(() => fs.writeFileSync(path.join(estudio, 'src', 'Nova.tsx'), 'export {};\n'));
  const withNestedFile = keyAfter(() => {
    fs.mkdirSync(path.join(estudio, 'src', 'estilos'), { recursive: true });
    fs.writeFileSync(path.join(estudio, 'src', 'estilos', 'Novo.tsx'), 'export {};\n');
  });
  const withNewReact = keyAfter(() => fs.writeFileSync(path.join(estudio, 'node_modules', 'react', 'package.json'), JSON.stringify({ name: 'react', version: '19.3.0' })));

  assert.equal(new Set([original, withNewFile, withNestedFile, withNewReact]).size, 4);
});

test('a file in her projetos folder is not part of the bundle: the bundle serves the live folder', () => {
  const { estudio, video, remotion } = driverEstudio();
  const first = drive(estudio, [stillOf(video, 'a', 0)]);
  const bundleFolder = path.join(estudio, BUNDLE_FOLDER, eventsNamed(first, 'bundle')[0].chave);
  assert.equal(remotion.calls('bundle')[0].publicFolderExists, false);

  fs.writeFileSync(path.join(video, 'master.mp4'), 'a recording added after the bundle was made');
  const second = drive(estudio, [stillOf(video, 'b', 0)]);

  assert.equal(second.code, 0, second.stderr);
  assert.equal(fs.readFileSync(path.join(bundleFolder, 'public', 'Minha Empresa', 'videos', 'Dica rápida', 'master.mp4'), 'utf8'), 'a recording added after the bundle was made');
  assert.ok(remotion.calls('renderStill').every(({ publicLink }) => path.resolve(publicLink) === path.join(estudio, 'projetos')));
});

test('a bundle that travels to another Estúdio folder serves the projetos folder of the folder it is used from', () => {
  const first = driverEstudio();
  drive(first.estudio, [stillOf(first.video, 'a', 0)]);
  const second = driverEstudio();

  fs.renameSync(path.join(first.estudio, BUNDLE_FOLDER), path.join(second.estudio, BUNDLE_FOLDER));
  const run = drive(second.estudio, [stillOf(second.video, 'b', 0)]);

  assert.equal(run.code, 0, run.stderr);
  assert.equal(eventsNamed(run, 'bundle')[0].reaproveitado, true);
  assert.equal(second.remotion.calls('bundle').length, 0);
  assert.equal(path.resolve(second.remotion.calls('renderStill').at(-1).publicLink), path.join(second.estudio, 'projetos'));
});

test('the bundler gets the Estúdio entry point, the faster bundler and no public folder to copy', () => {
  const { estudio, video, remotion } = driverEstudio();

  drive(estudio, [stillOf(video, 'a', 0)]);

  const [call] = remotion.calls('bundle');
  assert.deepEqual([call.entryPoint, call.rootDir, call.rspack], [path.join(estudio, 'src', 'index.ts'), estudio, true]);
  assert.equal(call.publicFolderExists, false);
  assert.ok(call.outDir.startsWith(path.join(estudio, BUNDLE_FOLDER)), call.outDir);
});

test('a still that fails stops the batch with one failure line that names it, and the earlier stills stay', () => {
  const { estudio, video, remotion } = driverEstudio();

  const run = drive(estudio, [stillOf(video, '01-abertura', 10), stillOf(video, '02-numero', 20), stillOf(video, '03-chamada', 30)], { environment: { ESTUDIO_STAND_IN_FAIL_FRAME: '20' } });

  assert.equal(run.code, 1);
  assert.deepEqual(run.events.map(({ evento }) => evento), ['lote', 'bundle', 'quadro', 'falha']);
  assert.deepEqual(eventsNamed(run, 'falha'), [{
    evento: 'falha', etapa: 'quadro', arquivo: 'revisao/v01/02-numero.png', composicao: COMPOSITION, quadro: 20, erro: 'the browser stopped answering at frame 20',
  }]);
  assert.ok(fs.existsSync(path.join(video, 'revisao', 'v01', '01-abertura.png')));
  assert.equal(fs.existsSync(path.join(video, 'revisao', 'v01', '03-chamada.png')), false);
  assert.deepEqual(remotion.calls('close').length, 1);
});

const FAIL_AT_SECOND = { ESTUDIO_STAND_IN_FAIL_FRAME: '20' };
const threeStills = (video) => [stillOf(video, '01-abertura', 10), stillOf(video, '02-numero', 20), stillOf(video, '03-chamada', 30)];
const framesDrawn = (remotion) => remotion.calls('renderStill').map(({ frame }) => frame);

test('a batch run again after it failed does not draw the stills it already drew', () => {
  const { estudio, video, remotion } = driverEstudio();
  const first = drive(estudio, threeStills(video), { environment: FAIL_AT_SECOND });
  const drawnFile = path.join(video, 'revisao', 'v01', '01-abertura.png');
  const drawnAt = fs.statSync(drawnFile).mtimeMs;

  const second = drive(estudio, threeStills(video));

  assert.equal(first.code, 1);
  assert.equal(second.code, 0, second.stderr);
  assert.deepEqual(eventsNamed(second, 'quadro').map(({ arquivo, retomado }) => [arquivo, retomado ?? false]), [['revisao/v01/01-abertura.png', true], ['revisao/v01/02-numero.png', false], ['revisao/v01/03-chamada.png', false]]);
  assert.deepEqual(framesDrawn(remotion), [10, 20, 20, 30]);
  assert.equal(fs.statSync(drawnFile).mtimeMs, drawnAt);
  assert.equal(eventsNamed(second, 'fim')[0].quadros, 3);
});

test('a batch run again after it succeeded draws every still again', () => {
  const { estudio, video, remotion } = driverEstudio();
  drive(estudio, threeStills(video), { environment: FAIL_AT_SECOND });
  drive(estudio, threeStills(video));

  const third = drive(estudio, threeStills(video));

  assert.deepEqual(eventsNamed(third, 'quadro').map(({ retomado }) => retomado ?? false), [false, false, false]);
  assert.deepEqual(framesDrawn(remotion), [10, 20, 20, 30, 10, 20, 30]);
});

test('a different batch after a failure draws all its stills', () => {
  const { estudio, video, remotion } = driverEstudio();
  drive(estudio, threeStills(video), { environment: FAIL_AT_SECOND });

  const other = drive(estudio, [stillOf(video, '01-abertura', 10), stillOf(video, '02-numero', 21)]);

  assert.deepEqual(eventsNamed(other, 'quadro').map(({ retomado }) => retomado ?? false), [false, false]);
  assert.deepEqual(framesDrawn(remotion), [10, 20, 10, 21]);
});

test('a still whose file changed after the failed batch is drawn again', () => {
  const { estudio, video, remotion } = driverEstudio();
  drive(estudio, threeStills(video), { environment: FAIL_AT_SECOND });
  fs.writeFileSync(path.join(video, 'revisao', 'v01', '01-abertura.png'), 'she replaced it by hand');

  const second = drive(estudio, threeStills(video));

  assert.deepEqual(eventsNamed(second, 'quadro').map(({ retomado }) => retomado ?? false), [false, false, false]);
  assert.deepEqual(framesDrawn(remotion), [10, 20, 10, 20, 30]);
});

test('a props file that is gone fails the batch at the still that needs it, in the composition step', () => {
  const { estudio, video, remotion } = driverEstudio();

  const run = drive(estudio, [stillOf(video, 'a', 1), stillOf(video, 'b', 2, { propsArquivo: path.join(video, 'construcao', 'sumiu.json') })]);

  assert.equal(run.code, 1);
  assert.deepEqual(run.events.map(({ evento }) => evento), ['lote', 'bundle', 'quadro', 'falha']);
  const [failure] = eventsNamed(run, 'falha');
  assert.deepEqual([failure.etapa, failure.arquivo, failure.quadro], ['composicao', 'revisao/v01/b.png', 2]);
  assert.match(failure.erro, /sumiu\.json/);
  assert.equal(remotion.calls('renderStill').length, 1);
});

test('stdout holds only JSON lines: what Remotion prints goes to stderr', () => {
  const { estudio, video } = driverEstudio();

  const run = drive(estudio, [stillOf(video, 'a', 0)]);

  assert.equal(run.code, 0, run.stderr);
  assert.ok(run.stdout.trim().split('\n').every((line) => JSON.parse(line).evento));
  assert.match(run.stderr, /Downloading the browser/);
});

test('an Estúdio without the Remotion renderer is refused with a failure line that says so', () => {
  const { estudio, video } = driverEstudio();
  fs.rmSync(path.join(estudio, 'node_modules', '@remotion', 'renderer'), { recursive: true });

  const run = drive(estudio, [stillOf(video, 'a', 0)]);

  assert.equal(run.code, 1);
  assert.deepEqual(run.events.map(({ evento, etapa }) => [evento, etapa]), [['falha', 'remotion']]);
  assert.match(run.events[0].erro, /@remotion\/renderer/);
});

for (const [label, argument] of [
  ['no batch', ['--outra=coisa']],
  ['a batch that is not JSON', ['--lote=não é json']],
  ['a batch with no stills', [`--lote=${JSON.stringify({ estudio: '.', quadros: [] })}`]],
  ['a still without its frame', [`--lote=${JSON.stringify({ estudio: '.', quadros: [{ arquivo: 'a.png', destino: '/tmp/a.png', composicao: 'X' }] })}`]],
]) {
  test(`${label} is refused with a failure line and nothing is bundled`, () => {
    const { estudio, remotion } = driverEstudio();

    const finished = spawnSync(process.execPath, [DRIVER, ...argument], { cwd: estudio, encoding: 'utf8' });

    assert.equal(finished.status, 1);
    assert.deepEqual(finished.stdout.trim().split('\n').map((line) => [JSON.parse(line).evento, JSON.parse(line).etapa]), [['falha', 'lote']]);
    assert.deepEqual(remotion.allCalls(), []);
  });
}
