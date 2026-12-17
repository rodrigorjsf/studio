import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, run, runWithEnv,
} from './support/narrado.mjs';
import {
  PROJETO, VIDEO, gravadoWithRecording, ingestStandIns,
} from './support/ingestao.mjs';
import { mostAtOnce, namedIn, overlap } from './support/step-log.mjs';
import { FLOOR, TARGET } from './support/profiles.mjs';

after(cleanup);

const read = (folder, relative) => fs.readFileSync(path.join(folder, ...relative.split('/')), 'utf8');
const exists = (folder, relative) => fs.existsSync(path.join(folder, ...relative.split('/')));

function ingest(profile, extraEnv = {}) {
  const standIns = ingestStandIns();
  const { dir, folder } = gravadoWithRecording(standIns);
  const { out } = runWithEnv({ ...profile, ...extraEnv }, 'ingerir', dir, PROJETO, VIDEO, standIns.ffmpeg, standIns.ffprobe, standIns.python, standIns.modelos);
  return { out, folder, dir, standIns, steps: standIns.steps() };
}

test('one report holds the output of every step and the files they leave in the Vídeo', () => {
  const { out, folder, standIns } = ingest(TARGET);

  assert.equal(out.ingested, true, JSON.stringify(out));
  assert.deepEqual(Object.keys(out.passos), ['transcricao', 'visaoGeral', 'zonaDoRosto', 'deteccao']);
  assert.equal(out.passos.transcricao.done, true);
  assert.equal(out.passos.transcricao.palavras, 3);
  assert.equal(out.passos.transcricao.dispositivo, 'cuda');
  assert.equal(out.passos.visaoGeral.done, true);
  assert.equal(out.passos.visaoGeral.quadros, 2);
  assert.equal(out.passos.visaoGeral.meta.duration_seconds, 3.5);
  assert.equal(out.passos.zonaDoRosto.done, true);
  assert.equal(out.passos.zonaDoRosto.quadros, 4);
  assert.equal(out.passos.deteccao.done, true);
  assert.equal(out.passos.deteccao.quadrosComRosto, 4);
  assert.deepEqual(out.passos.deteccao.folhas, [path.join(folder, 'frames', 'zona-do-rosto', 'folha-de-contato.jpg')]);
  assert.deepEqual(out.passos.deteccao.revisar, []);

  assert.deepEqual(JSON.parse(read(folder, 'transcricao/palavras.json')).map(({ w }) => w), ['olá', 'tudo', 'bem']);
  assert.equal(exists(folder, 'transcricao/transcript.md'), true);
  assert.equal(JSON.parse(read(folder, 'frames/visao-geral/amostras.json')).modo, 'visao-geral');
  assert.equal(JSON.parse(read(folder, 'frames/zona-do-rosto/amostras.json')).frames.length, 4);
  assert.equal(JSON.parse(read(folder, 'frames/zona-do-rosto/medicoes.json')).length, 4);
  assert.equal(standIns.steps().length, 4);
});

test('each program is run by the paths it was given, on the Master of the Vídeo and the Kit it follows', () => {
  const { steps, standIns, folder, dir } = ingest(TARGET);
  const argumentsOf = (name) => namedIn(steps, name).map(({ args }) => args.slice(2));
  const kit = path.join(dir, 'projetos', PROJETO, 'kit.json');
  const original = path.join(folder, 'original', path.basename(standIns.recording));

  assert.deepEqual(argumentsOf('speech'), [[original, path.join(folder, 'transcricao'), '--modelos', standIns.modelos, '--kit', kit]]);
  const [overview] = argumentsOf('overview');
  assert.deepEqual(overview, [original, path.join(folder, 'frames', 'visao-geral'), '--modo', 'visao-geral', '--ffmpeg', standIns.ffmpeg, '--ffprobe', standIns.ffprobe]);
  const [zone] = argumentsOf('zone');
  assert.deepEqual(zone, [original, path.join(folder, 'frames', 'zona-do-rosto'), '--modo', 'zona-do-rosto', '--ffmpeg', standIns.ffmpeg, '--ffprobe', standIns.ffprobe]);
  const [detection] = argumentsOf('detection');
  assert.deepEqual(detection, [path.join(folder, 'frames', 'zona-do-rosto', 'amostras.json'), '--modelos', standIns.modelos, '--ffmpeg', standIns.ffmpeg]);
});

test('the Zona do rosto is measured from what ingerir left, with no step in between', () => {
  const { dir, out } = ingest(TARGET);
  assert.equal(out.ingested, true);

  const zone = run('zona-do-rosto', dir, PROJETO, VIDEO).out;

  assert.equal(zone.measured, true, JSON.stringify(zone));
  assert.equal(zone.quadros, 4);
  assert.equal(zone.quadrosComRosto, 4);
});

test('on a target profile the speech model on the card runs beside the sampling and the detection', () => {
  const { out, steps } = ingest(TARGET, { INGESTAO_FALA_DEMORA: 'until:detection' });

  assert.equal(out.ingested, true, JSON.stringify(out));
  const [speech] = namedIn(steps, 'speech');
  const [overview] = namedIn(steps, 'overview');
  const [zone] = namedIn(steps, 'zone');
  const [detection] = namedIn(steps, 'detection');
  assert.deepEqual([overlap(speech, overview), overlap(speech, zone), overlap(speech, detection)], [true, true, true]);
  assert.ok(mostAtOnce(steps) >= 3, JSON.stringify(steps.map(({ name, start, end }) => [name, start, end])));
});

test('on a floor profile the speech model and the detection run one after the other and never more than two steps run at once', () => {
  const { out, steps } = ingest(FLOOR, { INGESTAO_FALA_DEMORA: '800' });

  assert.equal(out.ingested, true, JSON.stringify(out));
  const [speech] = namedIn(steps, 'speech');
  const [zone] = namedIn(steps, 'zone');
  const [detection] = namedIn(steps, 'detection');
  assert.ok(detection.start >= speech.end, `the detection started at ${detection.start - speech.start} ms of the speech model, which ended at ${speech.end - speech.start} ms`);
  assert.ok(detection.start >= zone.end, 'the detection waits for the face-zone sampling');
  assert.ok(mostAtOnce(steps) <= 2, JSON.stringify(steps.map(({ name, start, end }) => [name, start, end])));
});

test('the profile changes when the steps run and never what ingerir answers', () => {
  const normalized = ({ out, folder }) => JSON.parse(JSON.stringify(out).replaceAll(folder, '<vídeo>'));

  assert.deepEqual(normalized(ingest(FLOOR)), normalized(ingest(TARGET)));
});

test('a step that fails is reported with its reason while the outputs of the others stay', () => {
  const { out, folder } = ingest(TARGET, { INGESTAO_FALHA: 'transcrever.py:1:the speech model ran out of memory' });

  assert.equal(out.ingested, false);
  assert.deepEqual(out.passos.transcricao, { done: false, reason: 'transcription-failed', message: 'the speech model ran out of memory' });
  assert.equal(out.passos.visaoGeral.done, true);
  assert.equal(out.passos.zonaDoRosto.done, true);
  assert.equal(out.passos.deteccao.done, true);
  assert.equal(exists(folder, 'frames/visao-geral/amostras.json'), true);
  assert.equal(exists(folder, 'frames/zona-do-rosto/medicoes.json'), true);
});

test('a speech model that is not prepared and a face detector that is not prepared are named so the Diretor offers the Preparação', () => {
  const speech = ingest(TARGET, { INGESTAO_FALHA: 'transcrever.py:3:the model is not prepared' }).out;
  const detector = ingest(TARGET, { INGESTAO_FALHA: 'detectar-rosto.py:3:the face detector is not prepared' }).out;

  assert.equal(speech.passos.transcricao.reason, 'speech-model-missing');
  assert.equal(detector.passos.deteccao.reason, 'face-detector-missing');
  assert.equal(speech.passos.deteccao.done, true);
  assert.equal(detector.passos.transcricao.done, true);
});

test('a face-zone sampling that fails leaves the overview and the transcript and the detection says why it did not run', () => {
  const { out, steps } = ingest(TARGET, { INGESTAO_FALHA: 'amostrar.py:1:ffmpeg could not read the video' });

  assert.equal(out.ingested, false);
  assert.equal(out.passos.transcricao.done, true);
  assert.equal(out.passos.visaoGeral.done, false);
  assert.equal(out.passos.zonaDoRosto.done, false);
  assert.equal(out.passos.zonaDoRosto.reason, 'sampling-failed');
  assert.equal(out.passos.zonaDoRosto.message, 'ffmpeg could not read the video');
  assert.deepEqual(out.passos.deteccao, { done: false, reason: 'no-samples', message: 'the face-zone sampling did not finish' });
  assert.equal(namedIn(steps, 'detection').length, 0);
});

test('a step that cannot write what it measured is reported like a failed step and the others finish', () => {
  const standIns = ingestStandIns();
  const { dir, folder } = gravadoWithRecording(standIns);
  fs.mkdirSync(path.join(folder, 'frames', 'visao-geral', 'amostras.json'), { recursive: true });

  const { out } = runWithEnv(TARGET, 'ingerir', dir, PROJETO, VIDEO, standIns.ffmpeg, standIns.ffprobe, standIns.python, standIns.modelos);

  assert.equal(out.ingested, false);
  assert.equal(out.passos.visaoGeral.done, false);
  assert.equal(out.passos.visaoGeral.reason, 'sampling-failed');
  assert.match(out.passos.visaoGeral.message, /EISDIR/);
  assert.equal(out.passos.transcricao.done, true);
  assert.equal(out.passos.deteccao.done, true);
});

test('a Vídeo whose Master is no longer a file is refused and nothing runs', () => {
  const standIns = ingestStandIns();
  const { dir, folder } = gravadoWithRecording(standIns);
  fs.rmSync(path.join(folder, 'original', path.basename(standIns.recording)));

  const { out } = runWithEnv(TARGET, 'ingerir', dir, PROJETO, VIDEO, standIns.ffmpeg, standIns.ffprobe, standIns.python, standIns.modelos);

  assert.deepEqual(out, {
    ingested: false,
    reason: 'master-not-found',
    projeto: PROJETO,
    video: VIDEO,
    message: `the Vídeo's Master is not a file any more: original/${path.basename(standIns.recording)}`,
  });
  assert.equal(standIns.steps().length, 0);
});

test('a Projeto or a Vídeo that is not there and a Narrado Vídeo are refused as the other commands refuse them', () => {
  const standIns = ingestStandIns();
  const { dir } = gravadoWithRecording(standIns);
  const ask = (projeto, video, folder = dir) => run('ingerir', folder, projeto, video, standIns.ffmpeg, standIns.ffprobe, standIns.python, standIns.modelos).out;
  const narrado = canalAprovado('Minutos Finais');
  assert.equal(run('novo-video', narrado, 'Minutos Finais', 'Pompeia').out.created, true);

  assert.deepEqual(ask(PROJETO, 'Não existe'), { ingested: false, reason: 'unknown-video', projeto: PROJETO });
  assert.deepEqual(ask('Outra empresa', VIDEO), { ingested: false, reason: 'unknown-projeto' });
  assert.deepEqual(ask('Minutos Finais', 'Pompeia', narrado), {
    ingested: false, reason: 'narrado-has-no-recording', projeto: 'Minutos Finais', video: 'Pompeia',
  });
  assert.equal(standIns.steps().length, 0);
});
