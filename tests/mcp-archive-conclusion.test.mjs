import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession as openAnySession, startProvider } from './support/mcp-session.mjs';
import {
  DOSSIE, FILMED, KIT, NO_CLIP_ATTEMPTS, NO_SOURCE_ENTRY, PHOTO_ENTRY, SHOTS, resultOf, untilAsked, untilSettled,
} from './support/archive-search.mjs';
import { standInAgy, withoutAgy } from './support/fake-review.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import {
  ffmpeg, needsFfmpeg, texturedImage, tools,
} from './support/tools.mjs';

const SERVER_TEMPORARY_FOLDER = newTemporaryFolder('estudio-conclude-tmp-');
const FIXTURES = newTemporaryFolder('estudio-conclude-files-');

const CLIP_ENTRY = {
  cena: 5,
  status: 'encontrado',
  tipo: 'video',
  arquivo: 'cena-5.mp4',
  fonte: 'internet-archive',
  urls: { pagina: 'https://archive.org/details/ash-cloud-1980', arquivo: 'https://archive.org/download/ash-cloud-1980/ash-cloud-1980.mp4' },
  autor: 'US Geological Survey',
  licenca: 'Public-Domain',
  urlDaLicenca: null,
  textoDaLicenca: 'Work of the United States government, in the public domain.',
  credito: 'US Geological Survey, ash cloud, 1980, public domain, via Internet Archive',
  usoComercial: true,
  somenteHotlink: false,
  modificado: true,
  filmagem: FILMED,
  porQueServe: 'A column of ash rising over a mountain.',
};
const filmed = (changes) => [PHOTO_ENTRY, { ...CLIP_ENTRY, filmagem: { ...FILMED, ...changes } }];
const EVENT = { registro: 'acontecimento', gravadoEm: '1980-05-18', comprova: 'Mount St. Helens, 18 May 1980' };
const LISTA = [PHOTO_ENTRY, CLIP_ENTRY];
const REFUSED_LISTA = [PHOTO_ENTRY, { ...CLIP_ENTRY, licenca: 'GFDL-1.2' }];

function makeClip(name, seconds, ...outputArguments) {
  return makeClipOf('1280x720', name, seconds, ...outputArguments);
}

function makeClipOf(size, name, seconds, ...outputArguments) {
  const file = path.join(FIXTURES, name);
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=${size}:r=25:d=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...outputArguments, file);
  return file;
}

function makePhoto(name, size) {
  const file = path.join(FIXTURES, name);
  texturedImage(file, size);
  return file;
}

const garbage = (name) => {
  const file = path.join(FIXTURES, name);
  fs.writeFileSync(file, 'These bytes are neither a picture nor a film.');
  return file;
};

const CUT_OFF_SHARE = 0.6;

function cutOffClip(name, seconds) {
  const whole = makeClip(`whole-${name}`, seconds, '-movflags', '+faststart');
  const file = path.join(FIXTURES, name);
  const bytes = fs.readFileSync(whole);
  fs.writeFileSync(file, bytes.subarray(0, Math.floor(bytes.length * CUT_OFF_SHARE)));
  return file;
}

const files = needsFfmpeg.skip ? {} : {
  photo: makePhoto('photo.jpg', '1280x720'),
  otherPhoto: makePhoto('other-photo.jpg', '1024x768'),
  clip: makeClip('clip.mp4', 4.6),
  shortClip: makeClip('short-clip.mp4', 2),
  smallClip: makeClipOf('640x360', 'small-clip.mp4', 4.6),
  tinyClip: makeClipOf('426x240', 'tiny-clip.mp4', 4.6),
  garbage: garbage('garbage.bin'),
};
if (!needsFfmpeg.skip) files.cutOffClip = cutOffClip('cut-off-clip.mp4', 4.6);

function pluginDataWithFfmpeg() {
  const data = newTemporaryFolder('estudio-conclude-data-');
  const folder = path.join(data, 'runtime', 'ffmpeg');
  fs.mkdirSync(folder, { recursive: true });
  if (tools.ffmpeg) fs.symlinkSync(tools.ffmpeg, path.join(folder, 'ffmpeg'));
  if (tools.ffprobe) fs.symlinkSync(tools.ffprobe, path.join(folder, 'ffprobe'));
  return data;
}

const openSession = (environment) => openAnySession({
  ...withoutAgy(), TMPDIR: SERVER_TEMPORARY_FOLDER, CLAUDE_PLUGIN_DATA: pluginDataWithFfmpeg(), ...environment,
});
const videoFolder = () => newTemporaryFolder('estudio-video-');
const startArguments = (folder) => ({
  folder, range: { from: 4, to: 5 }, shots: SHOTS, kit: KIT, dossie: DOSSIE,
});

const pollOf = (server) => async (runId) => resultOf(await callTool(server, 'poll_archive_search', { runId }));

async function finishedAgyRun({ lista = LISTA, copies = { 'cena-4.jpg': files.photo, 'cena-5.mp4': files.clip }, ...behaviour } = {}) {
  const agy = standInAgy({ copies, opinion: { lista }, ...behaviour });
  const { server } = await openSession(agy.environment);
  const video = videoFolder();
  const started = resultOf(await callTool(server, 'start_archive_search', startArguments(video)));
  assert.equal(started.instrumento, 'agy');
  assert.equal((await untilSettled({ poll: pollOf(server) }, started.runId)).status, 'finished');
  const [asked] = agy.tasks();
  return {
    agy, server, video, runId: started.runId, workFolder: asked.folder,
  };
}

async function claudeFolder({ lista = LISTA, copies = { 'cena-4.jpg': files.photo, 'cena-5.mp4': files.clip }, listaText } = {}) {
  const { server } = await openSession(withoutAgy());
  const video = videoFolder();
  const started = resultOf(await callTool(server, 'start_archive_search', startArguments(video)));
  assert.equal(started.instrumento, 'claude');
  for (const [name, source] of Object.entries(copies)) fs.copyFileSync(source, path.join(started.folder, name));
  fs.writeFileSync(path.join(started.folder, 'lista.json'), listaText ?? JSON.stringify({ lista }));
  return { server, video, workFolder: started.folder };
}

const concludeRun = ({ server, video, runId }) => callTool(server, 'conclude_archive_search', { folder: video, runId });
const concludeFolder = ({ server, video, workFolder }) => callTool(server, 'conclude_archive_search', { folder: video, workFolder });
const bytesOf = (file) => fs.readFileSync(file);

test('concluding a finished agy run whose Lista passes moves the files into ativos, points the answered Lista at them and deletes the run folder', needsFfmpeg, async () => {
  const run = await finishedAgyRun();
  assert.equal(fs.existsSync(path.join(run.workFolder, 'cena-4.jpg')), true);

  const result = await concludeRun(run);

  assert.equal(result.isError, undefined, result.content[0].text);
  const answer = resultOf(result);
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.range, { from: 4, to: 5 });
  assert.deepEqual(answer.lista.map((entry) => entry.arquivo), ['ativos/cena-4.jpg', 'ativos/cena-5.mp4']);
  assert.deepEqual(answer.lista.map((entry) => entry.cena), [4, 5]);
  assert.deepEqual(bytesOf(path.join(run.video, 'ativos', 'cena-4.jpg')), bytesOf(files.photo));
  assert.deepEqual(bytesOf(path.join(run.video, 'ativos', 'cena-5.mp4')), bytesOf(files.clip));
  assert.equal(fs.existsSync(run.workFolder), false, 'the run folder is deleted');
  assert.deepEqual(fs.readdirSync(run.video).sort(), ['ativos', 'construcao']);
  assert.equal(answer.listaFile, path.join(run.video, 'construcao', 'lista-de-arquivo-4-5.json'));
  assert.deepEqual(JSON.parse(fs.readFileSync(answer.listaFile, 'utf8')), { lista: answer.lista });
});

test('concluding the work folder of a Claude fallback, with its Lista and files written by hand, does the same', needsFfmpeg, async () => {
  const fallback = await claudeFolder();

  const result = await concludeFolder(fallback);

  assert.equal(result.isError, undefined, result.content[0].text);
  const answer = resultOf(result);
  assert.deepEqual(answer.lista.map((entry) => entry.arquivo), ['ativos/cena-4.jpg', 'ativos/cena-5.mp4']);
  assert.deepEqual(bytesOf(path.join(fallback.video, 'ativos', 'cena-4.jpg')), bytesOf(files.photo));
  assert.deepEqual(bytesOf(path.join(fallback.video, 'ativos', 'cena-5.mp4')), bytesOf(files.clip));
  assert.equal(fs.existsSync(fallback.workFolder), false, 'the work folder is deleted');
});

const photoAndClip = (overrides = {}) => ({ 'cena-4.jpg': files.photo, 'cena-5.mp4': files.clip, ...overrides });
const secondPhotoEntry = {
  ...PHOTO_ENTRY, cena: 5, arquivo: 'cena-5.jpg', tentativas: NO_CLIP_ATTEMPTS,
};

const REFUSED_LISTAS = [
  ['a shot the Lista leaves unanswered', { lista: [PHOTO_ENTRY] }, [[5, 'unanswered']]],
  ['a shot answered twice', { lista: [PHOTO_ENTRY, PHOTO_ENTRY, CLIP_ENTRY] }, [[4, 'answered-twice']]],
  ['a shot the run did not ask for', { lista: [...LISTA, { ...PHOTO_ENTRY, cena: 9 }] }, [[9, 'not-asked']]],
  ['a file that is not in the folder', { copies: photoAndClip({ 'cena-5.mp4': undefined }) }, [[5, 'file-missing']]],
  ['a file name that leaves the folder', { lista: [{ ...PHOTO_ENTRY, arquivo: '../cena-4.jpg' }, CLIP_ENTRY] }, [[4, 'file-missing']]],
  ['a file that does not decode as an image', { copies: photoAndClip({ 'cena-4.jpg': files.garbage }) }, [[4, 'file-not-decoded']]],
  ['a clip whose download was cut off, which still announces its whole length', { copies: photoAndClip({ 'cena-5.mp4': files.cutOffClip }) }, [[5, 'file-not-decoded']]],
  ['a clip the Lista calls a photograph', { lista: [PHOTO_ENTRY, { ...CLIP_ENTRY, tipo: 'imagem', tentativas: NO_CLIP_ATTEMPTS }] }, [[5, 'tipo-mismatch']]],
  ['a photograph the Lista calls a clip', { lista: [{ ...PHOTO_ENTRY, tipo: 'video', filmagem: { ...FILMED, filmadoPor: PHOTO_ENTRY.autor } }, CLIP_ENTRY] }, [[4, 'tipo-mismatch']]],
  ['a file that does not decode as a video', { copies: photoAndClip({ 'cena-5.mp4': files.garbage }) }, [[5, 'file-not-decoded']]],
  ['a clip shorter than its shot', { copies: photoAndClip({ 'cena-5.mp4': files.shortClip }) }, [[5, 'clip-too-short']]],
  [
    'one file answering two shots',
    { lista: [PHOTO_ENTRY, secondPhotoEntry], copies: { 'cena-4.jpg': files.photo, 'cena-5.jpg': files.photo } },
    [[4, 'file-shared'], [5, 'file-shared']],
  ],
  ['a licence outside the allowed list', { lista: [{ ...PHOTO_ENTRY, licenca: 'GFDL-1.2' }, CLIP_ENTRY] }, [[4, 'licence-not-allowed']]],
  ['a licence that is not for commercial use', { lista: [{ ...PHOTO_ENTRY, usoComercial: false }, CLIP_ENTRY] }, [[4, 'non-commercial-licence']]],
  ['a licence that only lets the file be hotlinked', { lista: [PHOTO_ENTRY, { ...CLIP_ENTRY, somenteHotlink: true }] }, [[5, 'hotlink-only-licence']]],
  [
    'an address outside the source',
    { lista: [{ ...PHOTO_ENTRY, urls: { ...PHOTO_ENTRY.urls, pagina: 'https://photos.example.org/vesuvius' } }, CLIP_ENTRY] },
    [[4, 'url-outside-source']],
  ],
  [
    'a shot answered nenhum while sources of the catalogue were never searched',
    { lista: [PHOTO_ENTRY, { ...NO_SOURCE_ENTRY, tentativas: NO_SOURCE_ENTRY.tentativas.slice(0, NO_CLIP_ATTEMPTS.length + 4) }], copies: { 'cena-4.jpg': files.photo } },
    [[5, 'sources-not-searched']],
  ],
  [
    'a shot answered nenhum after searching every source out of its order',
    { lista: [PHOTO_ENTRY, { ...NO_SOURCE_ENTRY, tentativas: NO_SOURCE_ENTRY.tentativas.toReversed() }], copies: { 'cena-4.jpg': files.photo } },
    [[5, 'sources-out-of-order'], [5, 'sources-out-of-order']],
  ],
  [
    'a shot that asks for a clip answered with a photograph before the sources of footage were searched',
    { lista: [PHOTO_ENTRY, { ...secondPhotoEntry, tentativas: undefined }], copies: { 'cena-4.jpg': files.photo, 'cena-5.jpg': files.otherPhoto } },
    [[5, 'clip-not-searched']],
  ],
  ['a clip that does not say what was filmed and by whom', { lista: [PHOTO_ENTRY, { ...CLIP_ENTRY, filmagem: undefined }] }, [[5, 'footage-not-described']]],
  ['a clip its publisher credits to somebody else, with no permission of theirs', { lista: filmed({ filmadoPor: 'MPF-MG' }) }, [[5, 'footage-owner-unproven']]],
  ['a clip whose licence nobody reviewed yet', { lista: filmed({ revisaoPendente: true }) }, [[5, 'licence-review-pending']]],
  ['footage called the event whose page never says what it shows', { lista: filmed({ ...EVENT, comprova: null }) }, [[5, 'footage-not-described']]],
  ['an illustration smaller than 720p', { copies: photoAndClip({ 'cena-5.mp4': files.smallClip }) }, [[5, 'clip-too-small']]],
  ['footage of the event smaller than 360p', { lista: filmed(EVENT), copies: photoAndClip({ 'cena-5.mp4': files.tinyClip }) }, [[5, 'clip-too-small']]],
  [
    'a shot answered nenhum with no source tried',
    { lista: [PHOTO_ENTRY, { cena: 5, status: 'nenhum', motivo: 'Nothing found.' }], copies: { 'cena-4.jpg': files.photo } },
    [[5, 'clip-not-searched'], [5, 'sources-not-searched']],
  ],
  ['an entry that is not a photograph or a clip', { lista: [{ ...PHOTO_ENTRY, tipo: 'musica' }, CLIP_ENTRY] }, [[4, 'invalid-request']]],
  ['an entry missing a field of the licence', { lista: [{ ...PHOTO_ENTRY, credito: undefined }, CLIP_ENTRY] }, [[4, 'invalid-request']]],
];

for (const [label, options, expected] of REFUSED_LISTAS) {
  test(`concluding refuses ${label}, names the shot and the problem, moves no file and keeps the run folder`, needsFfmpeg, async () => {
    const run = await finishedAgyRun(options);
    const before = fs.readdirSync(run.workFolder).sort();

    const result = await concludeRun(run);

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.ok, false);
    assert.equal(result.structuredContent.reason, 'lista-refused');
    assert.deepEqual(result.structuredContent.problems.map(({ cena, problem }) => [cena, problem]), expected);
    for (const [cena, problem] of expected) assert.match(result.content[0].text, new RegExp(`cena ${cena}: `), `${problem} is named in the text`);
    assert.deepEqual(fs.readdirSync(run.video), [], 'nothing was written into the Vídeo folder');
    assert.deepEqual(fs.readdirSync(run.workFolder).sort(), before, 'the run folder is as it was');
  });
}

test('a refused Lista answers every problem at once, not the first one', needsFfmpeg, async () => {
  const run = await finishedAgyRun({
    lista: [{ ...PHOTO_ENTRY, licenca: 'GFDL-1.2' }, { ...CLIP_ENTRY, urls: { pagina: 'https://video.example.org/ash', arquivo: null } }, { ...PHOTO_ENTRY, cena: 9 }],
    copies: photoAndClip({ 'cena-5.mp4': files.shortClip }),
  });

  const result = await concludeRun(run);

  assert.deepEqual(
    result.structuredContent.problems.map(({ cena, problem }) => [cena, problem]),
    [[4, 'licence-not-allowed'], [5, 'url-outside-source'], [5, 'clip-too-short'], [9, 'not-asked']],
  );
});

test('a problem names the field and the values that make it a refusal', needsFfmpeg, async () => {
  const run = await finishedAgyRun({
    lista: [{ ...PHOTO_ENTRY, licenca: 'GFDL-1.2' }, { ...CLIP_ENTRY, urls: { pagina: 'https://video.example.org/ash', arquivo: null } }],
  });

  const [notAllowed, outside] = (await concludeRun(run)).structuredContent.problems;

  assert.equal(notAllowed.campo, 'licenca');
  assert.ok(notAllowed.permitidas.includes('CC0-1.0'));
  assert.equal(outside.campo, 'urls.pagina');
  assert.equal(outside.fonte, 'internet-archive');
  assert.equal(outside.url, 'https://video.example.org/ash');
});

test('a shot answered nenhum too early names the sources left, in the order of the first search category that holds its source and then of the catalogue', needsFfmpeg, async () => {
  const tried = ['nasa', 'wikimedia-commons', 'internet-archive', 'smithsonian'].map((fonte) => ({ fonte, resultado: 'sem-resultado' }));
  const { server } = await openSession(withoutAgy());
  const video = videoFolder();
  const shot = { ...SHOTS[1], fonte: 'nasa', midia: 'imagem' };
  const started = resultOf(await callTool(server, 'start_archive_search', { ...startArguments(video), shots: [shot] }));
  fs.writeFileSync(path.join(started.folder, 'lista.json'), JSON.stringify({ lista: [{ ...NO_SOURCE_ENTRY, tentativas: tried }] }));

  const [left] = (await concludeFolder({ server, video, workFolder: started.folder })).structuredContent.problems;

  assert.deepEqual(left.fontes, ['esa-eso', 'pexels', 'pixabay', 'the-met', 'natural-earth']);
});

async function concludedShots(shots, lista, copies, video = videoFolder()) {
  const { server } = await openSession(withoutAgy());
  const started = resultOf(await callTool(server, 'start_archive_search', { ...startArguments(video), shots }));
  for (const [name, source] of Object.entries(copies)) fs.copyFileSync(source, path.join(started.folder, name));
  fs.writeFileSync(path.join(started.folder, 'lista.json'), JSON.stringify({ lista }));
  return { inputs: JSON.parse(fs.readFileSync(path.join(started.folder, 'inputs.json'), 'utf8')), result: await concludeFolder({ server, video, workFolder: started.folder }) };
}

const problemsOf = ({ result }) => result.structuredContent.problems.map(({ cena, problem }) => [cena, problem]);

test('footage of the event is taken at 360p, and with the permission of whoever filmed it when its publisher is another', needsFfmpeg, async () => {
  const shot = { ...SHOTS[1], registro: 'acontecimento' };
  const entry = { ...CLIP_ENTRY, filmagem: { ...FILMED, ...EVENT, filmadoPor: 'Fire Department', cessao: 'Footage released by the Fire Department under CC BY 3.0, https://fire.example.org/licence' } };

  const { result } = await concludedShots([shot], [entry], { 'cena-5.mp4': files.smallClip });

  assert.equal(result.isError, undefined, result.content[0].text);
});

test('a shot that asks for footage of the event does not take an illustration for it', needsFfmpeg, async () => {
  const refused = await concludedShots([{ ...SHOTS[1], registro: 'acontecimento' }], [CLIP_ENTRY], { 'cena-5.mp4': files.clip });

  assert.deepEqual(problemsOf(refused), [[5, 'footage-not-the-event']]);
});

test('two shots of one Lista never show the same illustration, even as two cuts of it', needsFfmpeg, async () => {
  const shots = [SHOTS[1], { ...SHOTS[1], cena: 4 }];
  const lista = [CLIP_ENTRY, { ...CLIP_ENTRY, cena: 4, arquivo: 'cena-4.mp4' }];

  const refused = await concludedShots(shots, lista, { 'cena-5.mp4': files.clip, 'cena-4.mp4': makeClip('another-cut.mp4', 4.8) });

  assert.deepEqual(problemsOf(refused), [[4, 'clip-already-shown'], [5, 'clip-already-shown']]);
});

function channelShowing(placement, { tipo = 'video', videoLongo } = {}) {
  const projeto = newTemporaryFolder('estudio-projeto-');
  const video = path.join(projeto, 'videos', 'Vulcão');
  fs.mkdirSync(video, { recursive: true });
  if (videoLongo) fs.writeFileSync(path.join(video, 'video.md'), `---\nvideoLongo: ${videoLongo}\n---\n`);
  fs.writeFileSync(path.join(projeto, 'licencas.json'), JSON.stringify({
    schemaVersion: 1, entradas: [{ id: 'L001', arquivo: 'videos/x/ativos/x.mp4', hash: 'x', tipo, urls: CLIP_ENTRY.urls, colocacoes: [placement] }],
  }));
  return video;
}

test('an illustration another Vídeo of the channel shows is named to the search and refused when it comes back', needsFfmpeg, async () => {
  const video = channelShowing({ video: 'Pompeia', onde: 'cena 12' });

  const { inputs, result } = await concludedShots([SHOTS[1]], [CLIP_ENTRY], { 'cena-5.mp4': files.clip }, video);

  assert.deepEqual(inputs.clipesUsados, [CLIP_ENTRY.urls.pagina]);
  const [{ problem, message }] = result.structuredContent.problems;
  assert.equal(problem, 'clip-already-shown');
  assert.match(message, /Pompeia, cena 12/);
});

test('the clip a Short shares with its long Vídeo, and the one already placed on the same shot, are not repetitions', needsFfmpeg, async () => {
  const folders = [
    channelShowing({ video: 'Pompeia', onde: 'cena 12' }, { videoLongo: 'Pompeia' }),
    channelShowing({ video: 'Vulcão', onde: 'cena 5' }),
    channelShowing({ video: 'Vulcão', onde: 'reaproveitado de Pompeia, cena 12' }, { videoLongo: 'Pompeia' }),
  ];
  for (const video of folders) {
    const { inputs, result } = await concludedShots([SHOTS[1]], [CLIP_ENTRY], { 'cena-5.mp4': files.clip }, video);
    assert.deepEqual(inputs.clipesUsados, []);
    assert.equal(result.isError, undefined, result.content[0].text);
  }
});

test('a clip in a file the edit cannot play as one is refused', needsFfmpeg, async () => {
  const refused = await concludedShots([SHOTS[1]], [{ ...CLIP_ENTRY, arquivo: 'cena-5.mkv' }], { 'cena-5.mkv': makeClip('other-container.mkv', 4.8) });

  assert.deepEqual(problemsOf(refused), [[5, 'clip-format']]);
});

test('a refused agy run is corrected by a new run in the same folder, which gets the Lista and its problems and keeps the good files', needsFfmpeg, async () => {
  const run = await finishedAgyRun({ lista: REFUSED_LISTA });
  const refusal = await concludeRun(run);
  assert.match(refusal.structuredContent.message, /refusedRunId/);

  const corrected = resultOf(await callTool(run.server, 'start_archive_search', { ...startArguments(run.video), refusedRunId: run.runId }));
  assert.equal((await untilSettled({ poll: pollOf(run.server) }, corrected.runId)).status, 'finished');

  assert.notEqual(corrected.runId, run.runId);
  const asked = run.agy.tasks()[1];
  assert.equal(asked.folder, run.workFolder);
  assert.ok(asked.files.includes('cena-4.jpg'), 'the good file is still there');
  const { correcao } = JSON.parse(fs.readFileSync(path.join(run.workFolder, 'inputs.json'), 'utf8'));
  assert.deepEqual(correcao.lista, REFUSED_LISTA);
  assert.deepEqual(correcao.problemas.map(({ cena, problem }) => [cena, problem]), [[5, 'licence-not-allowed']]);
  assert.equal((await concludeRun(run)).structuredContent.reason, 'unknown-run', 'the refused run is replaced');
});

test('a refused agy run is handed to the Claude agent on its own folder when agy is skipped, and the Lista written there is the one concluded', needsFfmpeg, async () => {
  const run = await finishedAgyRun({ lista: REFUSED_LISTA });
  await concludeRun(run);

  const handed = resultOf(await callTool(run.server, 'start_archive_search', { ...startArguments(run.video), refusedRunId: run.runId, afterAgyFailed: 'unreadable' }));
  assert.equal(handed.instrumento, 'claude');
  assert.equal(handed.folder, run.workFolder);
  fs.writeFileSync(path.join(handed.folder, 'lista.json'), JSON.stringify({ lista: LISTA }));
  const result = await concludeFolder({ ...run, workFolder: handed.folder });

  assert.equal(result.isError, undefined, result.content[0].text);
  assert.deepEqual(fs.readdirSync(path.join(run.video, 'ativos')).sort(), ['cena-4.jpg', 'cena-5.mp4']);
});

async function failedCorrection() {
  const run = await finishedAgyRun({ lista: REFUSED_LISTA });
  await concludeRun(run);
  run.agy.failFromNowOn();
  const correcting = resultOf(await callTool(run.server, 'start_archive_search', { ...startArguments(run.video), refusedRunId: run.runId }));
  assert.equal((await untilSettled({ poll: pollOf(run.server) }, correcting.runId)).status, 'failed');
  return { ...run, runId: correcting.runId };
}

for (const [label, options, instrumento] of [
  ['on agy', {}, 'agy'],
  ['by the Claude agent when agy is skipped', { afterAgyFailed: 'failed' }, 'claude'],
]) {
  test(`a correction that failed in agy is taken up again ${label}, with the same folder, Lista, problems and good files`, needsFfmpeg, async () => {
    const run = await failedCorrection();
    const refusal = (await concludeRun(run)).structuredContent;
    assert.equal(refusal.reason, 'run-failed');
    assert.match(refusal.message, /refusedRunId/);

    const again = resultOf(await callTool(run.server, 'start_archive_search', { ...startArguments(run.video), refusedRunId: run.runId, ...options }));

    assert.equal(again.instrumento, instrumento, JSON.stringify(again));
    if (instrumento === 'agy') await untilSettled({ poll: pollOf(run.server) }, again.runId);
    else assert.equal(again.folder, run.workFolder);
    assert.equal(fs.existsSync(path.join(run.workFolder, 'cena-4.jpg')), true);
    const { correcao } = JSON.parse(fs.readFileSync(path.join(run.workFolder, 'inputs.json'), 'utf8'));
    assert.deepEqual(correcao.lista, REFUSED_LISTA);
    assert.deepEqual(correcao.problemas.map(({ cena, problem }) => [cena, problem]), [[5, 'licence-not-allowed']]);
    assert.ok(run.agy.tasks().every((call) => call.folder === run.workFolder));
  });
}

test('a correction that finished is concluded, not corrected again, until its own Lista is refused', needsFfmpeg, async () => {
  const run = await finishedAgyRun({ lista: REFUSED_LISTA });
  await concludeRun(run);
  const correct = (refusedRunId) => callTool(run.server, 'start_archive_search', { ...startArguments(run.video), refusedRunId });
  const { runId } = resultOf(await correct(run.runId));
  await untilSettled({ poll: pollOf(run.server) }, runId);

  assert.equal((await correct(runId)).structuredContent.reason, 'invalid');
  assert.equal((await concludeRun({ ...run, runId })).structuredContent.reason, 'lista-refused');
  assert.equal(resultOf(await correct(runId)).instrumento, 'agy');
});

test('a run whose Lista was not refused cannot be corrected, and an unknown one is answered unknown-run', needsFfmpeg, async () => {
  const run = await finishedAgyRun();
  const correct = async (refusedRunId) => (await callTool(run.server, 'start_archive_search', { ...startArguments(run.video), refusedRunId })).structuredContent.reason;

  assert.equal(await correct(run.runId), 'invalid');
  assert.equal(await correct('never-started'), 'unknown-run');
  assert.equal((await concludeRun(run)).isError, undefined);
});

test('a refused Claude fallback says to correct lista.json in the same folder, which then concludes', needsFfmpeg, async () => {
  const fallback = await claudeFolder({ lista: REFUSED_LISTA });
  const refusal = await concludeFolder(fallback);
  assert.match(refusal.structuredContent.message, /correct lista\.json in the same work folder/);

  fs.writeFileSync(path.join(fallback.workFolder, 'lista.json'), JSON.stringify({ lista: LISTA }));

  assert.equal((await concludeFolder(fallback)).isError, undefined);
});

test('a Lista that was refused can be concluded again as it stands, with the same answer', needsFfmpeg, async () => {
  const run = await finishedAgyRun({ lista: [PHOTO_ENTRY] });

  const first = (await concludeRun(run)).structuredContent;
  const second = (await concludeRun(run)).structuredContent;

  assert.deepEqual(second, first);
});

test('a clip that lasts as long as its shot is accepted, and one a few hundredths of a second short of it is refused', needsFfmpeg, async () => {
  const longEnough = makeClip('long-enough-clip.mp4', 4.12);
  const nearlyLongEnough = makeClip('nearly-long-enough-clip.mp4', 4.06);
  const accepted = await finishedAgyRun({ copies: photoAndClip({ 'cena-5.mp4': longEnough }) });
  const refused = await finishedAgyRun({ copies: photoAndClip({ 'cena-5.mp4': nearlyLongEnough }) });

  assert.equal((await concludeRun(accepted)).isError, undefined);
  assert.deepEqual((await concludeRun(refused)).structuredContent.problems.map(({ cena, problem }) => [cena, problem]), [[5, 'clip-too-short']]);
});

for (const range of [{ from: 4, to: '/../../../outside/victim' }, { from: '/../../../outside/victim', to: 5 }, { from: 5, to: 4 }]) {
  test(`a work folder whose inputs.json was rewritten to the range ${JSON.stringify(range)} is refused and nothing is written`, needsFfmpeg, async () => {
    const root = newTemporaryFolder('estudio-conclude-range-');
    const video = path.join(root, 'projeto', 'video');
    const victim = path.join(root, 'outside', 'victim.json');
    fs.mkdirSync(video, { recursive: true });
    fs.mkdirSync(path.dirname(victim));
    fs.writeFileSync(victim, 'her own file');
    const fallback = await claudeFolder({ lista: [{ ...NO_SOURCE_ENTRY, cena: 4 }, NO_SOURCE_ENTRY] });
    const inputsFile = path.join(fallback.workFolder, 'inputs.json');
    fs.writeFileSync(inputsFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(inputsFile, 'utf8')), range }));

    const result = await concludeFolder({ ...fallback, video });

    assert.equal(result.structuredContent?.reason, 'invalid', result.content[0].text);
    assert.equal(fs.readFileSync(victim, 'utf8'), 'her own file');
    assert.deepEqual(fs.readdirSync(video), []);
  });
}

test('a Claude fallback folder is refused for the same problems, and a file that is a link out of the folder counts as missing', needsFfmpeg, async () => {
  const fallback = await claudeFolder({ lista: LISTA, copies: { 'cena-5.mp4': files.shortClip } });
  fs.symlinkSync(files.photo, path.join(fallback.workFolder, 'cena-4.jpg'));

  const result = await concludeFolder(fallback);

  assert.deepEqual(result.structuredContent.problems.map(({ cena, problem }) => [cena, problem]), [[4, 'file-missing'], [5, 'clip-too-short']]);
  assert.deepEqual(fs.readdirSync(fallback.video), []);
  assert.equal(fs.existsSync(path.join(fallback.workFolder, 'lista.json')), true);
});

test('shots that became cards are answered nenhum and need no file: a Lista of found and nenhum entries concludes', needsFfmpeg, async () => {
  const run = await finishedAgyRun({ lista: [PHOTO_ENTRY, NO_SOURCE_ENTRY], copies: { 'cena-4.jpg': files.photo } });

  const result = await concludeRun(run);

  assert.equal(result.isError, undefined, result.content[0].text);
  const { lista } = resultOf(result);
  assert.deepEqual(lista[1], NO_SOURCE_ENTRY);
  assert.deepEqual(fs.readdirSync(path.join(run.video, 'ativos')), ['cena-4.jpg']);
});

test('a Lista that cannot be written into the Vídeo leaves no file in ativos and keeps the run folder', needsFfmpeg, async () => {
  const run = await finishedAgyRun();
  fs.writeFileSync(path.join(run.video, 'construcao'), 'a file where the folder goes');

  const result = await concludeRun(run);

  assert.equal(result.structuredContent.reason, 'unwritable');
  assert.deepEqual(fs.readdirSync(path.join(run.video, 'ativos')), []);
  assert.equal(fs.existsSync(path.join(run.workFolder, 'cena-4.jpg')), true);
});

test('a name already taken in ativos is kept: the new file gets a numbered name and the Lista points at it', needsFfmpeg, async () => {
  const run = await finishedAgyRun();
  fs.mkdirSync(path.join(run.video, 'ativos'));
  fs.writeFileSync(path.join(run.video, 'ativos', 'cena-4.jpg'), 'an earlier asset');

  const answer = resultOf(await concludeRun(run));

  assert.equal(answer.lista[0].arquivo, 'ativos/cena-4-2.jpg');
  assert.equal(fs.readFileSync(path.join(run.video, 'ativos', 'cena-4.jpg'), 'utf8'), 'an earlier asset');
  assert.deepEqual(bytesOf(path.join(run.video, 'ativos', 'cena-4-2.jpg')), bytesOf(files.photo));
});

test('concluding a run twice answers unknown-run the second time, and polling it agrees', needsFfmpeg, async () => {
  const run = await finishedAgyRun();
  assert.equal((await concludeRun(run)).isError, undefined);

  const again = await concludeRun(run);

  assert.equal(again.isError, true);
  assert.equal(again.structuredContent.reason, 'unknown-run');
  assert.equal(resultOf(await callTool(run.server, 'poll_archive_search', { runId: run.runId })).status, 'unknown-run');
});

test('a file that is a playlist naming a web address is not fetched and does not decode', needsFfmpeg, async () => {
  const provider = await startProvider((request, response) => {
    response.writeHead(200, { 'content-type': 'video/mp2t' });
    response.end('segment');
  });
  const playlist = path.join(FIXTURES, 'playlist.bin');
  fs.writeFileSync(playlist, `#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\n${provider.url}/segment.ts\n#EXT-X-ENDLIST\n`);
  const run = await finishedAgyRun({ copies: photoAndClip({ 'cena-4.jpg': playlist }) });

  const result = await concludeRun(run);

  assert.deepEqual(result.structuredContent.problems.map(({ cena, problem }) => [cena, problem]), [[4, 'file-not-decoded']]);
  assert.deepEqual(provider.requests, []);
});

test('with no ffmpeg on the computer concluding is refused as no-ffmpeg and moves nothing', needsFfmpeg, async () => {
  const agy = standInAgy({ copies: photoAndClip(), opinion: { lista: LISTA } });
  const { server } = await openSession({ ...agy.environment, CLAUDE_PLUGIN_DATA: newTemporaryFolder('estudio-conclude-empty-data-') });
  const video = videoFolder();
  const started = resultOf(await callTool(server, 'start_archive_search', startArguments(video)));
  await untilSettled({ poll: pollOf(server) }, started.runId);
  const [asked] = agy.tasks();

  const result = await concludeRun({ server, video, runId: started.runId });

  assert.equal(result.structuredContent.reason, 'no-ffmpeg');
  assert.deepEqual(fs.readdirSync(video), []);
  assert.equal(fs.existsSync(path.join(asked.folder, 'cena-4.jpg')), true);
});

test('concluding a run that is still running is refused and leaves the run alone', async () => {
  const agy = standInAgy({ holdUntilReleased: true, opinion: { lista: LISTA } });
  try {
    const { server } = await openSession(agy.environment);
    const video = videoFolder();
    const started = resultOf(await callTool(server, 'start_archive_search', startArguments(video)));

    const result = await concludeRun({ server, video, runId: started.runId });

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'still-running');
    assert.deepEqual(fs.readdirSync(video), []);
    assert.equal(resultOf(await callTool(server, 'poll_archive_search', { runId: started.runId })).status, 'running');
  } finally {
    agy.release();
  }
});

test('concluding the work folder of a run that is still running is refused the same way', async () => {
  const agy = standInAgy({ holdUntilReleased: true, opinion: { lista: LISTA } });
  try {
    const { server } = await openSession(agy.environment);
    const video = videoFolder();
    const started = resultOf(await callTool(server, 'start_archive_search', startArguments(video)));
    await untilAsked(agy, 1);
    const [asked] = agy.tasks();

    const result = await concludeFolder({ server, video, workFolder: asked.folder });

    assert.equal(result.structuredContent.reason, 'still-running');
    assert.equal(fs.existsSync(asked.folder), true);
    assert.equal(started.instrumento, 'agy');
  } finally {
    agy.release();
  }
});

test('concluding a run the server never started is refused as unknown-run, with the advice to relaunch', async () => {
  const { server } = await openSession({});

  const result = await callTool(server, 'conclude_archive_search', { folder: videoFolder(), runId: 'never-started' });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'unknown-run');
  assert.match(result.structuredContent.message, /relaunched with start_archive_search/);
});

test('concluding a run that failed is refused as run-failed with the reason agy stopped, and moves nothing', async () => {
  const agy = standInAgy({ review: 'fails' });
  const { server } = await openSession(agy.environment);
  const video = videoFolder();
  const started = resultOf(await callTool(server, 'start_archive_search', startArguments(video)));
  assert.equal((await untilSettled({ poll: pollOf(server) }, started.runId)).status, 'failed');

  const result = await concludeRun({ server, video, runId: started.runId });

  assert.equal(result.structuredContent.reason, 'run-failed');
  assert.equal(result.structuredContent.failure, 'failed');
  assert.match(result.structuredContent.message, /quota exhausted for this plan/);
  assert.match(result.structuredContent.message, /afterAgyFailed/);
  assert.deepEqual(fs.readdirSync(video), []);
});

test('a run lost with its session cannot be concluded by its id in a new session', needsFfmpeg, async () => {
  const run = await finishedAgyRun();
  await run.server.stop();
  const { server } = await openSession(run.agy.environment);

  const result = await concludeRun({ server, video: run.video, runId: run.runId });

  assert.equal(result.structuredContent.reason, 'unknown-run');
  assert.deepEqual(fs.readdirSync(run.video), []);
});

const INVALID_CONCLUSIONS = [
  ['a Vídeo folder that is not absolute', () => ({ folder: 'videos/pompeia', runId: 'run' })],
  ['a Vídeo folder that does not exist', () => ({ folder: path.join(videoFolder(), 'nowhere'), runId: 'run' })],
  ['neither a run id nor a work folder', () => ({ folder: videoFolder() })],
  ['both a run id and a work folder', () => ({ folder: videoFolder(), runId: 'run', workFolder: '/tmp' })],
  ['an empty run id', () => ({ folder: videoFolder(), runId: '' })],
];

for (const [label, argumentsOf] of INVALID_CONCLUSIONS) {
  test(`concluding refuses ${label}`, async () => {
    const { server } = await openSession({});

    const result = await callTool(server, 'conclude_archive_search', argumentsOf());

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'invalid');
  });
}

test('a folder that is not a work folder of the search is refused and never deleted or read: the Vídeo folder, a folder inside it named like a work folder, one of the temporary folder with another name, and a missing one', async () => {
  const { server } = await openSession({});
  const video = videoFolder();
  fs.writeFileSync(path.join(video, 'plano.json'), '{}');
  fs.writeFileSync(path.join(video, 'inputs.json'), '{}');
  const lookalike = path.join(SERVER_TEMPORARY_FOLDER, 'other-work');
  fs.mkdirSync(lookalike);
  fs.writeFileSync(path.join(lookalike, 'inputs.json'), '{}');

  const namedLikeOne = path.join(video, 'estudio-arquivo-inside');
  fs.mkdirSync(namedLikeOne);
  fs.writeFileSync(path.join(namedLikeOne, 'inputs.json'), '{}');

  for (const workFolder of [video, namedLikeOne, lookalike, path.join(SERVER_TEMPORARY_FOLDER, 'estudio-arquivo-nowhere'), 'estudio-arquivo-relative']) {
    const result = await callTool(server, 'conclude_archive_search', { folder: video, workFolder });

    assert.equal(result.structuredContent.reason, 'invalid', workFolder);
  }
  assert.equal(fs.existsSync(path.join(video, 'plano.json')), true);
  assert.equal(fs.existsSync(path.join(lookalike, 'inputs.json')), true);
  assert.equal(fs.existsSync(path.join(namedLikeOne, 'inputs.json')), true);
});

test('a work folder with no lista.json, or one that is not a Lista, is refused as lista-unreadable and kept', async () => {
  for (const listaText of [undefined, 'not json at all', '{"lista": "none"}', '{"lista": [{"cena": 4}]}', '[]']) {
    const fallback = await claudeFolder({ copies: {}, listaText });
    if (listaText === undefined) fs.rmSync(path.join(fallback.workFolder, 'lista.json'));

    const result = await concludeFolder(fallback);

    assert.equal(result.structuredContent.reason, 'lista-unreadable', String(listaText));
    assert.equal(fs.existsSync(path.join(fallback.workFolder, 'inputs.json')), true);
    assert.deepEqual(fs.readdirSync(fallback.video), []);
  }
});

test('a work folder whose inputs.json lists no shots is refused, because the shots the run asked for are unknown', needsFfmpeg, async () => {
  const fallback = await claudeFolder();
  const inputs = path.join(fallback.workFolder, 'inputs.json');
  fs.writeFileSync(inputs, '{"range": {"from": 4, "to": 5}}');

  const result = await concludeFolder(fallback);

  assert.equal(result.structuredContent.reason, 'invalid');
  assert.deepEqual(fs.readdirSync(fallback.video), []);
});
