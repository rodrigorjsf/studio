import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot } from './support/narrado.mjs';
import { driverEstudio } from './support/driver-estudio.mjs';

const DRIVER = path.join(pluginRoot, 'scripts', 'render-driver.mjs');
const COMPOSITION = 'minha-empresa-dica-rapida';
const BUNDLE_FOLDER = '.bundles';

const stillOf = (video, label, frame, extra = {}) => ({
  arquivo: `revisao/v01/${label}.png`, destino: path.join(video, 'revisao', 'v01', `${label}.png`), composicao: COMPOSITION, quadro: frame, ...extra,
});

function driveBatch(estudio, batch, { environment = {}, cwd = estudio } = {}) {
  const finished = spawnSync(process.execPath, [DRIVER, `--lote=${JSON.stringify({ estudio, ...batch })}`], { cwd, encoding: 'utf8', env: { ...process.env, ...environment } });
  const lines = finished.stdout.split('\n').filter(Boolean);
  return {
    code: finished.status, signal: finished.signal, events: lines.map((line) => JSON.parse(line)), stdout: finished.stdout, stderr: finished.stderr,
  };
}

const drive = (estudio, quadros, options) => driveBatch(estudio, { quadros }, options);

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

const CODIFICATION = { aceleracao: 'if-possible', bitrate: '8M', narrado: true };
const partFile = (number) => `parte-0${number}.mp4`;
const partOf = (video, number, intervalo, extra = {}) => ({
  arquivo: `construcao/partes/${partFile(number)}`,
  destino: path.join(video, 'construcao', 'partes', partFile(number)),
  composicao: 'NarradoLongo',
  codec: 'h264',
  mudo: true,
  intervalo,
  parte: number,
  ...extra,
});
const threeParts = (video) => [partOf(video, 1, [0, 59]), partOf(video, 2, [60, 119]), partOf(video, 3, [120, 149])];
const versionOf = (video, extra = {}) => ({
  arquivo: 'revisao/v01/Dica rápida 9x16.mp4', destino: path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4'), composicao: COMPOSITION, codec: 'h264', ...extra,
});
const eventNames = (run) => run.events.map(({ evento }) => evento);
const FAIL_AT_SECOND_PART = { ESTUDIO_STAND_IN_FAIL_OUTPUT: partFile(2) };

test('every part of a Narrado Vídeo is rendered one after another, in its frame range, in one browser from one bundle', () => {
  const { estudio, video, remotion } = driverEstudio();

  const run = driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION });

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(eventNames(run), ['lote', 'bundle', 'render', 'render', 'render', 'fim']);
  assert.deepEqual(eventsNamed(run, 'render').map(({ arquivo, parte }) => [arquivo, parte]), [1, 2, 3].map((number) => [`construcao/partes/${partFile(number)}`, number]));
  assert.deepEqual([remotion.calls('bundle').length, remotion.calls('openBrowser').length, remotion.calls('selectComposition').length], [1, 1, 1]);
  const renders = remotion.calls('renderMedia');
  assert.deepEqual(renders.map(({ frameRange }) => frameRange), [[0, 59], [60, 119], [120, 149]]);
  assert.ok(renders.every(({ codec, muted, videoBitrate, hardwareAcceleration, browserGiven, overwrite, id }) => codec === 'h264' && muted && videoBitrate === '8M' && hardwareAcceleration === 'if-possible' && browserGiven && overwrite && id === 'NarradoLongo'));
  assert.equal(fs.readFileSync(path.join(video, 'construcao', 'partes', partFile(2)), 'utf8'), 'render of NarradoLongo frames [60,119]');
  assert.deepEqual(eventsNamed(run, 'fim').map(({ videos }) => videos), [3]);
});

test('a render starts only when the one before it has finished, never several at once', () => {
  const { estudio, video, remotion } = driverEstudio();

  driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION });

  assert.deepEqual(remotion.allCalls().filter(({ call }) => call.startsWith('renderMedia')).map(({ call }) => call), ['renderMedia', 'renderMediaDone', 'renderMedia', 'renderMediaDone', 'renderMedia', 'renderMediaDone']);
});

for (const [label, narrado, processors, freeRam, concurrency] of [
  ['a part on 16 threads with plenty of RAM', true, '16', '12000', 4],
  ['a part on 16 threads with 2.2 GB free', true, '16', '2200', 2],
  ['a part on 16 threads with 1.9 GB free', true, '16', '1900', 1],
  ['a version on 16 threads with plenty of RAM', false, '16', '12000', 4],
  ['a version on 16 threads with 2.5 GB free', false, '16', '2500', 1],
  ['a version on 4 threads with plenty of RAM', false, '4', '16000', 2],
]) {
  test(`${label} renders with --concurrency=${concurrency}, read from the computer when the batch starts`, () => {
    const { estudio, video, remotion } = driverEstudio();
    const environment = { ESTUDIO_PROCESSADORES: processors, ESTUDIO_FREE_RAM_MB: freeRam };

    const run = driveBatch(estudio, { videos: [versionOf(video)], codificacao: { ...CODIFICATION, narrado } }, { environment });

    assert.equal(run.code, 0, run.stderr);
    assert.equal(remotion.calls('renderMedia')[0].concurrency, concurrency);
    assert.equal(eventsNamed(run, 'lote')[0].concorrencia, concurrency);
  });
}

test('a version is rendered and then its edit fingerprint is recorded, and the answer of that record is a line of the batch', () => {
  const { estudio, video, remotion } = driverEstudio();
  const registro = {
    projeto: 'Minha Empresa', video: 'Dica rápida', versao: 'v01', composicao: COMPOSITION,
  };

  const run = driveBatch(estudio, { videos: [versionOf(video)], codificacao: { ...CODIFICATION, narrado: false }, registro });

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(eventNames(run), ['lote', 'bundle', 'render', 'registro', 'fim']);
  assert.equal(remotion.calls('renderMedia')[0].id, COMPOSITION);
  const [recorded] = eventsNamed(run, 'registro');
  assert.equal(recorded.registered, false);
  assert.equal(typeof recorded.reason, 'string');
});

test('a version that fails to render is not recorded, and the failure line names the file', () => {
  const { estudio, video } = driverEstudio();
  const registro = {
    projeto: 'Minha Empresa', video: 'Dica rápida', versao: 'v01', composicao: COMPOSITION,
  };

  const run = driveBatch(estudio, { videos: [versionOf(video)], codificacao: { ...CODIFICATION, narrado: false }, registro }, { environment: { ESTUDIO_STAND_IN_FAIL_OUTPUT: 'Dica rápida 9x16.mp4' } });

  assert.equal(run.code, 1);
  assert.deepEqual(eventNames(run), ['lote', 'bundle', 'falha']);
  assert.deepEqual(eventsNamed(run, 'falha'), [{
    evento: 'falha', etapa: 'render', arquivo: 'revisao/v01/Dica rápida 9x16.mp4', composicao: COMPOSITION, erro: 'the encoder stopped at Dica rápida 9x16.mp4',
  }]);
});

test('the overlay is rendered with the ProRes profile, the pixel format and the image format it carries, and a version with none of them', () => {
  const { estudio, video, remotion } = driverEstudio();
  const overlay = versionOf(video, {
    arquivo: 'entrega/Dica rápida sobreposição.mov',
    destino: path.join(video, 'entrega', 'Dica rápida sobreposição.mov'),
    codec: 'prores',
    mudo: true,
    perfilProres: '4444',
    formatoPixel: 'yuva444p10le',
    formatoImagem: 'png',
    props: { sobreposicao: true },
  });

  const run = driveBatch(estudio, { videos: [versionOf(video), overlay], codificacao: { ...CODIFICATION, narrado: false } });

  assert.equal(run.code, 0, run.stderr);
  const [version, drawn] = remotion.calls('renderMedia');
  assert.deepEqual([version.codec, version.pixelFormat, version.proResProfile, version.imageFormat, version.muted], ['h264', null, null, null, false]);
  assert.deepEqual([drawn.codec, drawn.pixelFormat, drawn.proResProfile, drawn.imageFormat, drawn.muted], ['prores', 'yuva444p10le', '4444', 'png', true]);
  assert.deepEqual(drawn.inputProps, { sobreposicao: true });
  assert.deepEqual(remotion.calls('selectComposition').map(({ inputProps }) => inputProps), [{}, { sobreposicao: true }]);
});

test('files to copy are copied byte for byte with no Remotion at all, so an Estúdio without it can still deliver a copy', () => {
  const { estudio, video, remotion } = driverEstudio();
  fs.rmSync(path.join(estudio, 'node_modules', '@remotion', 'renderer'), { recursive: true });
  const source = path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 10, 13, 10]);
  fs.writeFileSync(source, bytes);
  const target = path.join(video, 'entrega', 'Dica rápida 9x16.mp4');

  const run = driveBatch(estudio, { copias: [{ arquivo: 'entrega/Dica rápida 9x16.mp4', de: source, destino: target }] });

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(eventNames(run), ['lote', 'copia', 'fim']);
  assert.deepEqual(eventsNamed(run, 'copia').map(({ arquivo }) => arquivo), ['entrega/Dica rápida 9x16.mp4']);
  assert.ok(fs.readFileSync(target).equals(bytes));
  assert.deepEqual(remotion.allCalls(), []);
});

test('a copy whose source is gone stops the batch before anything is rendered', () => {
  const { estudio, video, remotion } = driverEstudio();

  const run = driveBatch(estudio, {
    copias: [{ arquivo: 'entrega/a.mp4', de: path.join(video, 'revisao', 'sumiu.mp4'), destino: path.join(video, 'entrega', 'a.mp4') }],
    videos: [versionOf(video)],
    codificacao: { ...CODIFICATION, narrado: false },
  });

  assert.equal(run.code, 1);
  assert.deepEqual(eventNames(run), ['lote', 'falha']);
  assert.deepEqual([run.events[1].etapa, run.events[1].arquivo], ['copia', 'entrega/a.mp4']);
  assert.deepEqual(remotion.allCalls(), []);
});

test('an Entrega batch copies what it copies and renders the rest in the same process and browser, then records nothing', () => {
  const { estudio, video, remotion } = driverEstudio();
  const source = path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, 'the approved render');
  const other = versionOf(video, { arquivo: 'entrega/Dica rápida 16x9.mp4', destino: path.join(video, 'entrega', 'Dica rápida 16x9.mp4'), props: { formato: '16:9' } });

  const run = driveBatch(estudio, {
    copias: [{ arquivo: 'entrega/Dica rápida 9x16.mp4', de: source, destino: path.join(video, 'entrega', 'Dica rápida 9x16.mp4') }],
    videos: [other],
    codificacao: { ...CODIFICATION, narrado: false },
  });

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(eventNames(run), ['lote', 'copia', 'bundle', 'render', 'fim']);
  assert.equal(fs.readFileSync(path.join(video, 'entrega', 'Dica rápida 9x16.mp4'), 'utf8'), 'the approved render');
  assert.deepEqual([remotion.calls('openBrowser').length, remotion.calls('renderMedia').length], [1, 1]);
});

test('the stills and the version of one request are drawn in one browser, the stills first', () => {
  const { estudio, video, remotion } = driverEstudio();

  const run = driveBatch(estudio, { quadros: [stillOf(video, 'a', 3), stillOf(video, 'b', 9)], videos: [versionOf(video)], codificacao: { ...CODIFICATION, narrado: false } });

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(eventNames(run), ['lote', 'bundle', 'quadro', 'quadro', 'render', 'fim']);
  assert.deepEqual([remotion.calls('bundle').length, remotion.calls('openBrowser').length, remotion.calls('selectComposition').length], [1, 1, 1]);
});

test('a batch interrupted after part 1 by a failure resumes at part 2 and does not render part 1 again', () => {
  const { estudio, video, remotion } = driverEstudio();
  const first = driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION }, { environment: FAIL_AT_SECOND_PART });
  const partOne = path.join(video, 'construcao', 'partes', partFile(1));
  const renderedAt = fs.statSync(partOne).mtimeMs;

  const second = driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION });

  assert.equal(first.code, 1);
  assert.deepEqual(eventsNamed(first, 'falha').map(({ etapa, arquivo, parte }) => [etapa, arquivo, parte]), [['render', `construcao/partes/${partFile(2)}`, 2]]);
  assert.equal(second.code, 0, second.stderr);
  assert.deepEqual(eventsNamed(second, 'render').map(({ parte, retomado }) => [parte, retomado ?? false]), [[1, true], [2, false], [3, false]]);
  assert.deepEqual(remotion.calls('renderMedia').map(({ frameRange }) => frameRange[0]), [0, 60, 60, 120]);
  assert.equal(fs.statSync(partOne).mtimeMs, renderedAt);
});

test('a batch whose process was killed in the middle of part 2 resumes at part 2, and the half-written file is replaced', () => {
  const { estudio, video, remotion } = driverEstudio();
  const killed = driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION }, { environment: { ESTUDIO_STAND_IN_KILL_OUTPUT: partFile(2) } });
  const half = path.join(video, 'construcao', 'partes', partFile(2));
  assert.equal(fs.readFileSync(half, 'utf8'), 'half of a render');

  const resumed = driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION });

  assert.equal(killed.signal, 'SIGKILL');
  assert.equal(resumed.code, 0, resumed.stderr);
  assert.deepEqual(eventsNamed(resumed, 'render').map(({ parte, retomado }) => [parte, retomado ?? false]), [[1, true], [2, false], [3, false]]);
  assert.equal(fs.readFileSync(half, 'utf8'), 'render of NarradoLongo frames [60,119]');
  assert.deepEqual(remotion.calls('renderMedia').map(({ frameRange }) => frameRange[0]), [0, 60, 60, 120]);
});

test('a batch of parts run again after it ended well renders every part again', () => {
  const { estudio, video, remotion } = driverEstudio();
  driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION }, { environment: FAIL_AT_SECOND_PART });
  driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION });

  const third = driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION });

  assert.deepEqual(eventsNamed(third, 'render').map(({ retomado }) => retomado ?? false), [false, false, false]);
  assert.equal(remotion.calls('renderMedia').length, 2 + 2 + 3);
});

test('parts asked for again with another encoder are all rendered again, so the join never mixes encoders', () => {
  const { estudio, video, remotion } = driverEstudio();
  driveBatch(estudio, { videos: threeParts(video), codificacao: CODIFICATION }, { environment: FAIL_AT_SECOND_PART });

  const other = driveBatch(estudio, { videos: threeParts(video), codificacao: { ...CODIFICATION, aceleracao: 'disable' } });

  assert.deepEqual(eventsNamed(other, 'render').map(({ retomado }) => retomado ?? false), [false, false, false]);
  assert.deepEqual(remotion.calls('renderMedia').map(({ hardwareAcceleration }) => hardwareAcceleration), ['if-possible', 'if-possible', 'disable', 'disable', 'disable']);
});

for (const [label, batch] of [
  ['renders without the way to encode them', { videos: [{ arquivo: 'a.mp4', destino: '/tmp/a.mp4', composicao: 'X', codec: 'h264' }] }],
  ['a render with an unknown codec', { videos: [{ arquivo: 'a.mp4', destino: '/tmp/a.mp4', composicao: 'X', codec: 'divx' }], codificacao: CODIFICATION }],
  ['a render with a frame range that is not two frames', { videos: [{ arquivo: 'a.mp4', destino: '/tmp/a.mp4', composicao: 'X', codec: 'h264', intervalo: [3] }], codificacao: CODIFICATION }],
  ['a copy without its source', { copias: [{ arquivo: 'a.mp4', destino: '/tmp/a.mp4' }] }],
  ['a record without the version', { videos: [{ arquivo: 'a.mp4', destino: '/tmp/a.mp4', composicao: 'X', codec: 'h264' }], codificacao: CODIFICATION, registro: { projeto: 'P', video: 'V' } }],
]) {
  test(`a batch with ${label} is refused with a failure line and nothing is bundled`, () => {
    const { estudio, remotion } = driverEstudio();

    const run = driveBatch(estudio, batch);

    assert.equal(run.code, 1);
    assert.deepEqual(run.events.map(({ evento, etapa }) => [evento, etapa]), [['falha', 'lote']]);
    assert.deepEqual(remotion.allCalls(), []);
  });
}

const HOUR_MS = 3600 * 1000;

function keptBundle(estudio, key, hoursAgo) {
  const folder = path.join(estudio, BUNDLE_FOLDER, key);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'index.html'), '<html></html>');
  fs.symlinkSync(path.join(estudio, 'projetos'), path.join(folder, 'public'), 'junction');
  const when = new Date(Date.now() - hoursAgo * HOUR_MS);
  fs.utimesSync(folder, when, when);
  return folder;
}

const deadProcessId = () => spawnSync(process.execPath, ['-e', '']).pid;
const bundlesIn = (estudio) => fs.readdirSync(path.join(estudio, BUNDLE_FOLDER)).filter((name) => /^[0-9a-f]{16}$/.test(name)).sort();

test('only the three most recent bundles are kept, the one in use among them, and her files are never touched', () => {
  const { estudio, video } = driverEstudio();
  const keys = ['a', 'b', 'c', 'd', 'e'].map((letter) => letter.repeat(16));
  keys.forEach((key, index) => keptBundle(estudio, key, 50 - index));
  fs.writeFileSync(path.join(video, 'master.mp4'), 'her recording');

  const run = driveBatch(estudio, { quadros: [stillOf(video, 'a', 0)] });

  const [made] = eventsNamed(run, 'bundle');
  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(bundlesIn(estudio), [keys[3], keys[4], made.chave].sort());
  assert.equal(fs.readFileSync(path.join(video, 'master.mp4'), 'utf8'), 'her recording');
});

test('a bundle in use is the most recent however old it is, so a template that goes back to an old look keeps it', () => {
  const { estudio, video } = driverEstudio();
  const first = eventsNamed(driveBatch(estudio, { quadros: [stillOf(video, 'a', 0)] }), 'bundle')[0].chave;
  const old = new Date(Date.now() - 400 * HOUR_MS);
  fs.utimesSync(path.join(estudio, BUNDLE_FOLDER, first), old, old);
  const keys = ['a', 'b', 'c'].map((letter) => letter.repeat(16));
  keys.forEach((key, index) => keptBundle(estudio, key, 30 - index));

  const run = driveBatch(estudio, { quadros: [stillOf(video, 'b', 0)] });

  assert.equal(eventsNamed(run, 'bundle')[0].reaproveitado, true);
  assert.deepEqual(bundlesIn(estudio), [first, keys[1], keys[2]].sort());
});

test('a staging folder of a driver that is gone is deleted, one of a driver that is still running is not, and neither is anything else in the folder', () => {
  const { estudio, video } = driverEstudio();
  const cache = path.join(estudio, BUNDLE_FOLDER);
  fs.mkdirSync(path.join(cache, `.montando-${'f'.repeat(16)}-${deadProcessId()}`), { recursive: true });
  fs.mkdirSync(path.join(cache, `.montando-${'f'.repeat(16)}-${process.pid}`), { recursive: true });
  fs.mkdirSync(path.join(cache, 'minhas-notas'), { recursive: true });

  const run = driveBatch(estudio, { quadros: [stillOf(video, 'a', 0)] });

  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual(fs.readdirSync(cache).filter((name) => !/^[0-9a-f]{16}$/.test(name)).sort(), [`.montando-${'f'.repeat(16)}-${process.pid}`, 'minhas-notas'].sort());
});

const RENDER_LOCK = path.join(BUNDLE_FOLDER, 'render.lock');

function startSlowRender(estudio, batch) {
  const child = spawn(process.execPath, [DRIVER, `--lote=${JSON.stringify({ estudio, ...batch })}`], {
    cwd: estudio, env: { ...process.env, ESTUDIO_STAND_IN_BUNDLE_MS: '4000' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const started = new Promise((resolve) => {
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes('"evento":"lote"')) resolve();
    });
  });
  const ended = new Promise((resolve) => { child.on('close', (code) => resolve({ code, output })); });
  return { started, ended };
}

test('a render is refused while another render of the same Estúdio is running, a batch of stills is not, and the lock goes when the render ends', async () => {
  const { estudio, video } = driverEstudio();
  const first = startSlowRender(estudio, { videos: [versionOf(video)], codificacao: CODIFICATION });
  await first.started;

  const second = driveBatch(estudio, { videos: [versionOf(video, { arquivo: 'revisao/v02/Dica rápida 9x16.mp4', destino: path.join(video, 'revisao', 'v02', 'Dica rápida 9x16.mp4') })], codificacao: CODIFICATION });
  assert.equal(second.code, 1);
  assert.deepEqual(second.events.map(({ evento, etapa }) => [evento, etapa]), [['falha', 'lote']]);
  assert.match(second.events[0].erro, /another render is running on this Estúdio/);
  assert.equal(fs.existsSync(path.join(video, 'revisao', 'v02')), false);

  const stills = drive(estudio, [stillOf(video, 'a', 0)]);
  assert.equal(stills.code, 0, stills.stderr);

  const finished = await first.ended;
  assert.equal(finished.code, 0, finished.output);
  assert.equal(fs.existsSync(path.join(estudio, RENDER_LOCK)), false);
  const third = driveBatch(estudio, { videos: [versionOf(video)], codificacao: CODIFICATION });
  assert.equal(third.code, 0, third.stderr);
});

test('a render that failed or was killed leaves no lock behind that stops the next one', () => {
  const { estudio, video } = driverEstudio();
  const failed = driveBatch(estudio, { videos: [versionOf(video)], codificacao: CODIFICATION }, { environment: { ESTUDIO_STAND_IN_FAIL_OUTPUT: 'Dica rápida 9x16.mp4' } });
  assert.equal(failed.code, 1);
  assert.equal(fs.existsSync(path.join(estudio, RENDER_LOCK)), false);

  fs.mkdirSync(path.join(estudio, BUNDLE_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(estudio, RENDER_LOCK), `${deadProcessId()}\n`);
  const afterKill = driveBatch(estudio, { videos: [versionOf(video)], codificacao: CODIFICATION });
  assert.equal(afterKill.code, 0, afterKill.stderr);
  assert.equal(fs.existsSync(path.join(estudio, RENDER_LOCK)), false);
});
