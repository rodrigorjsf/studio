import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTool, openSession } from './support/mcp-session.mjs';
import { AGY_MODEL, providerReviewing, standInAgy, withoutAgy } from './support/fake-review.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import { cleanup } from './support/narrado.mjs';
import { CODIGOS_DO_ESPECTADOR } from './support/espectador.mjs';
import {
  LENGTH_SECONDS, inVideo, point, recordOpinion,
} from './support/opiniao.mjs';
import { realRender, videoWithRender } from './support/render-judged.mjs';
import { personaBodyOf, shipped } from './support/shipped.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const GEMINI = SERVICE_ACCESS.gemini;
const GOOD_KEY = 'good-key-123';
const SERVER_TEMPORARY_FOLDER = newTemporaryFolder('estudio-viewer-render-tmp-');
const FRAME_EVERY_SECONDS = 3;
const MOST_FRAMES = 100;

const NOTHING_TO_SAY = {
  resumo: 'A viewer would stay to the end.', pontos: [], comentarios: [], watched: true,
};
const LEAVES = {
  resumo: 'Two stretches lose a viewer.',
  pontos: [point('trecho-parado', 23, 'the picture does not change for eleven seconds'), point('sem-valor', 62, 'filler before the end')],
  comentarios: ['the middle is quick'],
  watched: true,
};

const personaText = () => shipped('plugin', 'estudio', 'agents', 'critico-do-espectador.md');
const argumentOf = (call, flag) => call.args[call.args.indexOf(flag) + 1];
const answerOf = (result) => JSON.parse(result.content[0].text);
const withFfmpeg = (agy) => ({ PATH: [agy.environment.PATH, path.dirname(tools.ffmpeg)].join(path.delimiter) });
const noAgy = () => ({ environment: { PATH: newTemporaryFolder('estudio-no-agy-') }, calls: () => [], tasks: () => [] });
const agyCopyFolders = () => fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('estudio-agy-copy-'));

async function judgeRender(agy, { fixture = videoWithRender(), environment = {}, arguments_ = {} } = {}) {
  const provider = await providerReviewing(GOOD_KEY);
  const { server } = await openSession({
    ...withoutAgy(), ...environmentOf(GEMINI, GOOD_KEY, provider.url), TMPDIR: SERVER_TEMPORARY_FOLDER, ...agy.environment, ...environment,
  });
  const result = await callTool(server, 'judge_as_viewer', {
    folder: fixture.video, etapa: 'render', render: fixture.render, ...arguments_,
  });
  return {
    result, answer: result.isError ? null : answerOf(result), provider, fixture,
  };
}

const inputsOf = (answer) => JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));

test('agy watches the render file itself, in its work folder, and its answer names the seconds where a viewer would leave, with no verdict', async () => {
  const agy = standInAgy({ opinion: LEAVES });
  const fixture = videoWithRender();
  const before = fs.readdirSync(path.join(fixture.video, 'revisao', fixture.versao)).sort();

  const { answer, provider } = await judgeRender(agy, { fixture });

  assert.deepEqual([answer.ok, answer.instrumento, answer.etapa, answer.semAssistir, answer.model, answer.render], [true, 'agy', 'render', false, AGY_MODEL, fixture.render]);
  assert.deepEqual([answer.pontos, answer.comentarios], [LEAVES.pontos, LEAVES.comentarios]);
  assert.equal('veredito' in answer || 'motivos' in answer, false, 'the opinion on a render never rejects');
  assert.equal(answer.cost.usd, 0);
  assert.equal(answer.custo.tokens, 0);
  const [task] = agy.tasks();
  assert.equal(task.video, fs.readFileSync(inVideo(fixture.video, fixture.render)).toString('base64'));
  assert.equal(argumentOf(task, '--mode'), 'plan');
  assert.equal(fs.existsSync(task.folder), false, 'the work folder is deleted when agy answered');
  assert.deepEqual(fs.readdirSync(path.join(fixture.video, 'revisao', fixture.versao)).sort(), before);
  assert.equal(provider.requests.length, 0);
});

test('agy is asked for points that carry a whole second and for whether it watched, and the Vídeo\'s whole shot list goes with the render', async () => {
  const agy = standInAgy({ opinion: NOTHING_TO_SAY });

  await judgeRender(agy);

  const [task] = agy.tasks();
  const schema = JSON.parse(argumentOf(task, '--json-schema'));
  assert.deepEqual(schema.required, ['resumo', 'pontos', 'comentarios', 'watched']);
  const item = schema.properties.pontos.items;
  assert.deepEqual(item.required, ['codigo', 'segundo', 'motivo']);
  assert.deepEqual(item.properties.codigo.enum, CODIGOS_DO_ESPECTADOR);
  assert.equal(item.properties.segundo.type, 'integer');
  const prompt = argumentOf(task, '-p');
  assert.match(prompt, /"etapa": ?"render"/);
  assert.equal([...prompt.matchAll(/"cena": ?\d+/g)].length, 4, 'every shot of the Plano, not only a first minute');
});

test('agy has two minutes and ten seconds for each second of the render, and the environment can set another limit', async () => {
  const agy = standInAgy({ opinion: NOTHING_TO_SAY });

  await judgeRender(agy);
  await judgeRender(agy, { environment: { ESTUDIO_AGY_TIMEOUT_MS: '45000' } });

  const [scaled, configured] = agy.tasks().map((task) => argumentOf(task, '--print-timeout'));
  assert.deepEqual([scaled, configured], [`${120 + LENGTH_SECONDS * 10}s`, '45s']);
});

test('an answer with no points is an opinion, and a Vídeo that is fine gets one too', async () => {
  const { answer } = await judgeRender(standInAgy({ opinion: NOTHING_TO_SAY }));

  assert.deepEqual([answer.instrumento, answer.pontos], ['agy', []]);
});

for (const [label, agy, reason] of [
  ['agy that says it could not open the video', () => standInAgy({ opinion: { ...NOTHING_TO_SAY, watched: false } }), 'unwatched'],
  ['agy that names a second after the end of the Vídeo', () => standInAgy({ opinion: { ...LEAVES, pontos: [point('sem-valor', LENGTH_SECONDS)] } }), 'unreadable'],
  ['agy that names a scene and no second', () => standInAgy({ opinion: { ...LEAVES, pontos: [{ codigo: 'sem-valor', cena: 3, motivo: 'nada' }] } }), 'unreadable'],
  ['agy that answers with a verdict and reasons, as it does for the Plano and the preview', () => standInAgy({
    opinion: {
      veredito: 'reprovado', resumo: 'Two stretches lose a viewer.', motivos: LEAVES.pontos, comentarios: [], watched: true,
    },
  }), 'unreadable'],
  ['agy that stops without an answer', () => standInAgy({ review: 'fails' }), 'failed'],
  ['no agy program on the computer', noAgy, 'absent'],
]) {
  test(`${label}: Claude judges the same render "sem assistir" from frames, the words and the sound, and the Gemini API hears nothing`, needsFfmpeg, async () => {
    const chosen = agy();
    const fixture = videoWithRender({ bytes: realRender(LENGTH_SECONDS) });

    const { answer, provider } = await judgeRender(chosen, { fixture, environment: withFfmpeg(chosen) });

    assert.deepEqual([answer.ok, answer.instrumento, answer.semAssistir, answer.reason, answer.etapa], [true, 'claude', true, reason, 'render']);
    assert.equal(provider.requests.length, 0);
    const inputs = inputsOf(answer);
    assert.equal(inputs.etapa, 'render');
    assert.equal(inputs.duracaoSeg, LENGTH_SECONDS);
    assert.equal(fs.existsSync(path.join(answer.folder, 'video.mp4')), false, 'Claude cannot read a video: it gets frames');
    assert.deepEqual(inputs.quadros.map(({ segundo }) => segundo), Array.from({ length: LENGTH_SECONDS / FRAME_EVERY_SECONDS }, (_, index) => index * FRAME_EVERY_SECONDS));
    for (const { arquivo } of inputs.quadros) assert.ok(fs.statSync(path.join(answer.folder, arquivo)).size > 0, arquivo);
    assert.deepEqual(Object.keys(inputs.medidas).sort(), ['congelados', 'loudnessIntegrado', 'pretos', 'silencios']);
    assert.deepEqual(inputs.cenas.map(({ cena }) => cena), [1, 2, 3, 4], 'the whole shot list');
    assert.match(inputs.cenas[0].narracao, /^palavra0 palavra1 /);
  });
}

test('a long render gets no more than a hundred frames, spaced further apart', needsFfmpeg, async () => {
  const chosen = noAgy();
  const seconds = 1000;
  const fixture = videoWithRender({ duracao: seconds, bytes: realRender(seconds, { size: '64x64', rate: 1 }) });

  const { answer } = await judgeRender(chosen, { fixture, environment: withFfmpeg(chosen) });

  const { quadros } = inputsOf(answer);
  assert.equal(quadros.length, MOST_FRAMES);
  assert.deepEqual(quadros.slice(0, 3).map(({ segundo }) => segundo), [0, 10, 20]);
});

test('a render larger than agy can open reaches agy as a copy under its limit, and the render itself is untouched', needsFfmpeg, async () => {
  const seconds = 10;
  const original = realRender(seconds, { size: '640x360', rate: 30, noise: 2 });
  const limit = Math.floor(original.length / 3);
  const agy = standInAgy({ opinion: { ...LEAVES, pontos: [point('trecho-parado', 3), point('sem-valor', 8)] } });
  const fixture = videoWithRender({ duracao: seconds, bytes: original });
  const before = agyCopyFolders();

  const { answer } = await judgeRender(agy, { fixture, environment: { ...withFfmpeg(agy), ESTUDIO_AGY_MAX_BYTES: String(limit) } });

  assert.deepEqual([answer.instrumento, answer.semAssistir], ['agy', false]);
  const [task] = agy.tasks();
  const sent = Buffer.from(task.video, 'base64');
  assert.ok(sent.length <= limit, `agy got ${sent.length} bytes, above its limit of ${limit}`);
  assert.equal(sent.equals(original), false);
  assert.equal(fs.readFileSync(inVideo(fixture.video, fixture.render)).equals(original), true);
  assert.deepEqual(agyCopyFolders(), before);
});

test('a render too long to fit even as a copy never reaches agy: Claude judges it from frames, and says why', needsFfmpeg, async () => {
  const agy = standInAgy({ opinion: LEAVES });
  const fixture = videoWithRender({ bytes: realRender(LENGTH_SECONDS) });

  const { answer } = await judgeRender(agy, { fixture, environment: { ...withFfmpeg(agy), ESTUDIO_AGY_MAX_BYTES: '1000' } });

  assert.deepEqual([answer.instrumento, answer.semAssistir, answer.reason], ['claude', true, 'too-large']);
  assert.match(answer.message, /larger than the \d+ MB the Antigravity CLI \(agy\) can open/);
  assert.equal(agy.tasks().length, 0);
});

test('an opinion that watched, on the same bytes, is not asked for again; one that did not watch is, and so is a render that changed', async () => {
  const agy = standInAgy({ opinion: LEAVES });
  const fixture = videoWithRender();
  assert.equal(recordOpinion(fixture.dir, fixture.render, [point('trecho-parado', 5)]).recorded, true);

  const kept = (await judgeRender(agy, { fixture })).answer;
  assert.deepEqual([kept.ok, kept.jaJulgado, kept.semAssistir, kept.herdadaDe, kept.pontos.map(({ segundo }) => segundo)], [true, true, false, null, [5]]);
  assert.equal(agy.tasks().length, 0);

  assert.equal(recordOpinion(fixture.dir, fixture.render, [point('trecho-parado', 5)], { semAssistir: true }).recorded, true);
  assert.equal((await judgeRender(agy, { fixture })).answer.instrumento, 'agy');

  assert.equal(recordOpinion(fixture.dir, fixture.render, [point('trecho-parado', 5)]).recorded, true);
  fs.writeFileSync(inVideo(fixture.video, fixture.render), 'the render was drawn again');
  assert.equal((await judgeRender(agy, { fixture })).answer.instrumento, 'agy');
  assert.equal(agy.tasks().length, 2);
});

test('the render stage is refused before agy is started when the render is missing, outside a version folder or not given, or the Vídeo is not being built', async () => {
  const agy = standInAgy({ opinion: NOTHING_TO_SAY });
  const fixture = videoWithRender();
  fs.mkdirSync(inVideo(fixture.video, 'entrega'));
  fs.writeFileSync(inVideo(fixture.video, 'entrega/final.mp4'), 'final');
  const refusal = async (arguments_) => (await judgeRender(agy, { fixture, arguments_ })).result;

  assert.equal((await refusal({ render: undefined })).isError, true);
  assert.equal((await refusal({ render: 'revisao/v01/ausente.mp4' })).structuredContent.reason, 'no-render');
  assert.equal((await refusal({ render: '../fora.mp4' })).structuredContent.reason, 'invalid');
  assert.equal((await refusal({ render: 'entrega/final.mp4' })).structuredContent.reason, 'invalid');

  const record = inVideo(fixture.video, 'video.md');
  fs.writeFileSync(record, fs.readFileSync(record, 'utf8').replace(/^status: .*$/m, 'status: Revisão'));
  const reviewing = await refusal({});
  assert.deepEqual([reviewing.structuredContent.reason, reviewing.structuredContent.status], ['not-building', 'Revisão']);
  assert.equal(agy.calls().length, 0);
});

test('a Short is not judged on its render, and agy is never started', async () => {
  const agy = standInAgy({ opinion: NOTHING_TO_SAY });
  const fixture = videoWithRender();
  const record = inVideo(fixture.video, 'video.md');
  fs.writeFileSync(record, fs.readFileSync(record, 'utf8').replace(/^status: /m, 'videoLongo: Outro Vídeo\nstatus: '));

  const short = await judgeRender(agy, { fixture });

  assert.equal(short.result.structuredContent.reason, 'short-video');
  assert.equal(agy.calls().length, 0);
});

test('the tool lists the render stage and the render it takes, and the persona names every input of the render run', async () => {
  const { server } = await openSession({ ...withoutAgy() });
  const listed = (await server.request('tools/list', {})).result.tools.find((tool) => tool.name === 'judge_as_viewer');
  assert.deepEqual(listed.inputSchema.properties.etapa.enum, ['plano', 'previa', 'curto', 'render']);
  assert.equal(listed.inputSchema.properties.render.type, 'string');
  assert.deepEqual(listed.inputSchema.required, ['folder', 'etapa']);
  assert.match(listed.description, /never the Gemini API/);

  const chosen = noAgy();
  const fixture = videoWithRender({ bytes: realRender(LENGTH_SECONDS) });
  const { answer } = await judgeRender(chosen, { fixture, environment: withFfmpeg(chosen) });
  const inputs = inputsOf(answer);
  const names = [...Object.keys(inputs), ...Object.keys(inputs.cenas[0]), ...Object.keys(inputs.quadros[0]), ...Object.keys(inputs.medidas), 'video', 'pontos'];

  for (const name of names) assert.ok(personaText().includes(`\`${name}\``), `the persona names ${name}`);
  assert.ok(personaBodyOf(personaText()).includes('the render'));
});
