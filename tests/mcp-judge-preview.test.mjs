import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession } from './support/mcp-session.mjs';
import { AGY_MODEL, providerReviewing, standInAgy, withoutAgy } from './support/fake-review.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import { cleanup } from './support/narrado.mjs';
import { CODIGOS_DO_ESPECTADOR } from './support/espectador.mjs';
import {
  PREVIA_FILE, PREVIA_SECONDS, changePlano, fakeMutedPreview, heavyMutedPreview, inVideo, joinPreview, longVideo, planPreview, previaMotivo, previewMade,
} from './support/previa.mjs';
import { needsFfmpeg, withFfmpeg } from './support/tools.mjs';
import {
  answerOf, argumentOf, noAgy, personaBody, personaText,
} from './support/viewer-judge.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const GEMINI = SERVICE_ACCESS.gemini;
const GOOD_KEY = 'good-key-123';
const SERVER_TEMPORARY_FOLDER = newTemporaryFolder('estudio-viewer-preview-tmp-');
const FRAME_EVERY_SECONDS = 3;
const AGY_OPENS_AT_MOST_BYTES = 20_000_000;

const APPROVED = {
  veredito: 'aprovado', resumo: 'A viewer would stay.', motivos: [], comentarios: [], watched: true,
};
const REJECTED = {
  veredito: 'reprovado',
  resumo: 'The first scene hangs.',
  motivos: [previaMotivo('trecho-parado', 23, 'the picture does not change for eleven seconds'), previaMotivo('promessa-atrasada', 8, 'the promise comes after eight seconds')],
  comentarios: [],
  watched: true,
};


async function judgePreview(agy, { fixture = previewMade(), environment = {}, arguments_ = {} } = {}) {
  const provider = await providerReviewing(GOOD_KEY);
  const { server } = await openSession({
    ...withoutAgy(), ...environmentOf(GEMINI, GOOD_KEY, provider.url), TMPDIR: SERVER_TEMPORARY_FOLDER, ...agy.environment, ...environment,
  });
  const result = await callTool(server, 'judge_as_viewer', { folder: fixture.video, etapa: 'previa', ...arguments_ });
  return { result, answer: result.isError ? null : answerOf(result), provider, fixture };
}


test('agy watches the preview file itself, in its work folder, and its verdict names seconds of the preview', needsFfmpeg, async () => {
  const agy = standInAgy({ opinion: REJECTED });
  const fixture = previewMade();
  const before = fs.readdirSync(fixture.video).sort();

  const { answer, provider } = await judgePreview(agy, { fixture });

  assert.deepEqual([answer.ok, answer.instrumento, answer.etapa, answer.semAssistir, answer.model], [true, 'agy', 'previa', false, AGY_MODEL]);
  assert.deepEqual([answer.veredito, answer.motivos], [REJECTED.veredito, REJECTED.motivos]);
  assert.equal(answer.cost.usd, 0);
  const [task] = agy.tasks();
  assert.equal(task.video, fs.readFileSync(inVideo(fixture.video, PREVIA_FILE)).toString('base64'));
  assert.equal(argumentOf(task, '--mode'), 'plan');
  assert.equal(fs.existsSync(task.folder), false, 'the work folder is deleted when agy answered');
  assert.deepEqual(fs.readdirSync(fixture.video).sort(), before);
  assert.equal(provider.requests.length, 0);
});

test('a preview above what agy can open reaches agy as a copy under that, and the preview itself is untouched', needsFfmpeg, async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const fixture = previewMade({ draw: heavyMutedPreview });
  const previewFile = inVideo(fixture.video, PREVIA_FILE);
  const original = fs.readFileSync(previewFile);
  assert.ok(original.length > AGY_OPENS_AT_MOST_BYTES, `the preview of the test is only ${original.length} bytes`);

  const { answer } = await judgePreview(agy, { fixture, environment: withFfmpeg(agy) });

  assert.deepEqual([answer.instrumento, answer.semAssistir, answer.veredito], ['agy', false, 'aprovado']);
  const sent = Buffer.from(agy.tasks()[0].video, 'base64');
  assert.ok(sent.length <= AGY_OPENS_AT_MOST_BYTES, `agy got ${sent.length} bytes, above the ${AGY_OPENS_AT_MOST_BYTES} it opens`);
  assert.equal(sent.equals(original), false);
  assert.equal(fs.readFileSync(previewFile).equals(original), true);
});

test('agy is asked for a verdict whose reasons carry a whole second and whose answer says whether it watched', needsFfmpeg, async () => {
  const agy = standInAgy({ opinion: APPROVED });

  await judgePreview(agy);

  const schema = JSON.parse(argumentOf(agy.tasks()[0], '--json-schema'));
  assert.deepEqual(schema.required, ['veredito', 'resumo', 'motivos', 'comentarios', 'watched']);
  const reason = schema.properties.motivos.items;
  assert.deepEqual(reason.required, ['codigo', 'segundo', 'motivo']);
  assert.deepEqual(reason.properties.codigo.enum, CODIGOS_DO_ESPECTADOR);
  assert.equal(reason.properties.segundo.type, 'integer');
});

for (const [label, agy, reason] of [
  ['agy that says it could not open the video', () => standInAgy({ opinion: { ...APPROVED, watched: false } }), 'unwatched'],
  ['agy that names a second after the end of the preview', () => standInAgy({ opinion: { ...REJECTED, motivos: [previaMotivo('sem-valor', PREVIA_SECONDS)] } }), 'unreadable'],
  ['agy that names a scene and no second', () => standInAgy({ opinion: { ...REJECTED, motivos: [{ codigo: 'sem-valor', cena: 3, motivo: 'nada' }] } }), 'unreadable'],
  ['agy that stops without an answer', () => standInAgy({ review: 'fails' }), 'failed'],
  ['no agy program on the computer', noAgy, 'absent'],
]) {
  test(`${label}: Claude judges the same minute "sem assistir" from frames, the words and the sound, and the Gemini API hears nothing`, needsFfmpeg, async () => {
    const chosen = agy();
    const { answer, provider } = await judgePreview(chosen, { environment: withFfmpeg(chosen) });

    assert.deepEqual([answer.ok, answer.instrumento, answer.semAssistir, answer.reason, answer.etapa], [true, 'claude', true, reason, 'previa']);
    assert.equal(provider.requests.length, 0);
    const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
    assert.equal(inputs.etapa, 'previa');
    assert.equal(inputs.duracaoSeg, PREVIA_SECONDS);
    assert.equal(fs.existsSync(path.join(answer.folder, 'video.mp4')), false, 'Claude cannot read a video: it gets frames');
    assert.deepEqual(inputs.quadros.map(({ segundo }) => segundo), Array.from({ length: PREVIA_SECONDS / FRAME_EVERY_SECONDS }, (_, index) => index * FRAME_EVERY_SECONDS));
    for (const { arquivo } of inputs.quadros) assert.ok(fs.statSync(path.join(answer.folder, arquivo)).size > 0, arquivo);
    assert.deepEqual(Object.keys(inputs.medidas).sort(), ['congelados', 'loudnessIntegrado', 'pretos', 'silencios']);
    assert.deepEqual(inputs.cenas.map(({ cena }) => cena), [1, 2, 3], 'only the shots that start inside the preview');
    assert.match(inputs.cenas[0].narracao, /^palavra0 palavra1 /);
    assert.ok(Array.isArray(inputs.paradas), 'the still stretches measured when the preview was joined');
  });
}

test('the preview stage is refused before agy is started when there is no preview, it is not joined yet, or the first minute changed since', needsFfmpeg, async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const none = longVideo();
  assert.equal((await judgePreview(agy, { fixture: none })).result.structuredContent.reason, 'no-previa');

  const planned = planPreview(none.dir);
  assert.equal((await judgePreview(agy, { fixture: none })).result.structuredContent.reason, 'previa-not-ready');

  fakeMutedPreview(none, planned);
  assert.equal(joinPreview(none.dir).joined, true);
  changePlano(none, (plano) => { plano.cenas[1].texto = 'Dia dois'; });
  assert.equal((await judgePreview(agy, { fixture: none })).result.structuredContent.reason, 'stale-previa');
  assert.equal(agy.calls().length, 0);
});

test('the preview stage is asked only of a Vídeo being built, and the Plano stage only of one in Planejamento', needsFfmpeg, async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const planning = previewMade();
  const record = inVideo(planning.video, 'video.md');
  fs.writeFileSync(record, fs.readFileSync(record, 'utf8').replace(/^status: .*$/m, 'status: Planejamento'));
  const early = await judgePreview(agy, { fixture: planning });
  assert.deepEqual([early.result.structuredContent.reason, early.result.structuredContent.status], ['not-building', 'Planejamento']);

  const short = previewMade();
  const shortRecord = inVideo(short.video, 'video.md');
  fs.writeFileSync(shortRecord, fs.readFileSync(shortRecord, 'utf8').replace(/^status: /m, 'videoLongo: Outro Vídeo\nstatus: '));
  assert.equal((await judgePreview(agy, { fixture: short })).result.structuredContent.reason, 'short-video');

  const building = await judgePreview(agy, { fixture: previewMade(), arguments_: { etapa: 'plano' } });
  assert.deepEqual([building.result.structuredContent.reason, building.result.structuredContent.status], ['not-planejamento', 'Construção']);
  assert.equal(agy.calls().length, 0);
});

test('the persona names every input the preview run gives it, so the rules and the inputs never drift apart', needsFfmpeg, async () => {
  const chosen = noAgy();
  const { answer } = await judgePreview(chosen, { environment: withFfmpeg({ environment: { PATH: newTemporaryFolder('estudio-no-agy-') } }) });
  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
  const names = [...Object.keys(inputs), ...Object.keys(inputs.cenas[0]), ...Object.keys(inputs.quadros[0]), ...Object.keys(inputs.medidas), 'video'];

  for (const name of names) assert.ok(personaText().includes(`\`${name}\``), `the persona names ${name}`);
  assert.ok(personaBody().includes('segundo'));
});
