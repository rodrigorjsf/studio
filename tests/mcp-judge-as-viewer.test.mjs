import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession as openAnySession } from './support/mcp-session.mjs';
import {
  AGY_MODEL, providerReviewing, standInAgy, withoutAgy,
} from './support/fake-review.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import { cleanup } from './support/narrado.mjs';
import {
  CODIGOS_DO_ESPECTADOR, markAsShort, motivo, planoOf, videoComPlano,
} from './support/espectador.mjs';
import { APOSTA } from './support/tema.mjs';
import {
  answerOf, argumentOf, noAgy, personaBody, personaText,
} from './support/viewer-judge.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const GEMINI = SERVICE_ACCESS.gemini;
const GOOD_KEY = 'good-key-123';
const SERVER_TEMPORARY_FOLDER = newTemporaryFolder('estudio-viewer-tmp-');

const APPROVED = { veredito: 'aprovado', resumo: 'A viewer would stay: something new comes up every few seconds.', motivos: [], comentarios: ['a cena 2 podia abrir mais cedo'] };
const REJECTED = {
  veredito: 'reprovado',
  resumo: 'The promise comes late.',
  motivos: [motivo('promessa-atrasada', 3, 'the promise of the Aposta is made only in shot 3'), motivo('repeticao', 5, 'shot 5 shows what shot 4 showed')],
  comentarios: [],
};


async function judge(agy, { environment = {}, arguments_ = {}, fixture = videoComPlano({ comAposta: true }), withGeminiKey = true } = {}) {
  const provider = await providerReviewing(GOOD_KEY);
  const access = withGeminiKey ? environmentOf(GEMINI, GOOD_KEY, provider.url) : {};
  const { server } = await openAnySession({
    ...withoutAgy(), ...access, TMPDIR: SERVER_TEMPORARY_FOLDER, ...agy.environment, ...environment,
  });
  const result = await callTool(server, 'judge_as_viewer', { folder: fixture.video, etapa: 'plano', ...arguments_ });
  return { result, answer: result.isError ? null : answerOf(result), provider, fixture, server };
}


test('with agy ready and answering, the verdict is agy\'s, at no API charge, and the Vídeo is left as it was', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const fixture = videoComPlano({ comAposta: true });
  const before = fs.readdirSync(fixture.video).sort();

  const { answer } = await judge(agy, { fixture });

  assert.equal(answer.ok, true);
  assert.equal(answer.instrumento, 'agy');
  assert.equal(answer.model, AGY_MODEL);
  assert.equal(answer.semAssistir, false);
  assert.deepEqual([answer.veredito, answer.resumo, answer.motivos, answer.comentarios], [APPROVED.veredito, APPROVED.resumo, [], APPROVED.comentarios]);
  assert.equal(answer.cost.usd, 0);
  assert.deepEqual(Object.keys(answer.custo).sort(), ['segundos', 'tokens']);
  assert.equal(answer.custo.tokens, 0);
  assert.ok(Number.isInteger(answer.custo.segundos) && answer.custo.segundos >= 0);
  assert.deepEqual(fs.readdirSync(fixture.video).sort(), before);
});

test('a rejection of agy keeps its codes and scenes, each reason about a scene of the Plano', async () => {
  const { answer } = await judge(standInAgy({ opinion: REJECTED }));

  assert.deepEqual([answer.instrumento, answer.veredito, answer.motivos], ['agy', 'reprovado', REJECTED.motivos]);
});

test('agy is asked once, in plan mode, with the persona\'s rules and the Plano, in a work folder outside the Vídeo that is deleted afterwards', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const fixture = videoComPlano({ comAposta: true });

  await judge(agy, { fixture });

  const asked = agy.tasks();
  assert.equal(asked.length, 1);
  const [task] = asked;
  const prompt = argumentOf(task, '-p');
  assert.ok(prompt.startsWith(personaBody()), 'the prompt opens with the persona body');
  assert.ok(prompt.includes(APOSTA.promessa), 'the promise of the Aposta is in the prompt');
  assert.ok(prompt.includes('palavra0'), 'the Narração\'s words are in the prompt');
  assert.equal(argumentOf(task, '--model'), AGY_MODEL);
  assert.equal(argumentOf(task, '--mode'), 'plan');
  assert.ok(!prompt.includes(fixture.video), 'the prompt never names the Vídeo folder');
  assert.ok(!task.folder.startsWith(fixture.video), 'the work folder is outside the Vídeo');
  assert.equal(fs.existsSync(task.folder), false, 'the work folder is deleted when agy answered');
});

test('agy is asked for a verdict made of the two verdicts, the four codes and a whole scene number', async () => {
  const agy = standInAgy({ opinion: APPROVED });

  await judge(agy);

  const schema = JSON.parse(argumentOf(agy.tasks()[0], '--json-schema'));
  assert.deepEqual(schema.required, ['veredito', 'resumo', 'motivos', 'comentarios']);
  assert.deepEqual(schema.properties.veredito.enum, ['aprovado', 'reprovado']);
  const reason = schema.properties.motivos.items.properties;
  assert.deepEqual(reason.codigo.enum, CODIGOS_DO_ESPECTADOR);
  assert.equal(reason.cena.type, 'integer');
});

test('the inputs hold the Plano\'s shots with the words spoken over each, the topic and the Aposta', async () => {
  const agy = standInAgy({ review: 'fails' });
  const fixture = videoComPlano({ comAposta: true });

  const { answer } = await judge(agy, { fixture });

  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
  const plano = planoOf(fixture);
  assert.equal(inputs.etapa, 'plano');
  assert.deepEqual(inputs.aposta, { promessa: APOSTA.promessa, titulos: APOSTA.titulos, frase: APOSTA.frase });
  assert.equal(inputs.tema, 'A erupção do Vesúvio em Pompeia');
  assert.equal(inputs.cenas.length, plano.cenas.length);
  assert.deepEqual(inputs.cenas.map((cena) => cena.cena), plano.cenas.map((_, index) => index + 1));
  const [first] = inputs.cenas;
  assert.deepEqual([first.inicio, first.fim, first.tipo, first.visual], [plano.cenas[0].inicio, plano.cenas[0].fim, plano.cenas[0].tipo, plano.cenas[0].visual]);
  assert.match(first.narracao, /^palavra0 palavra1 /);
  assert.equal(inputs.duracaoSeg, 60);
  assert.ok(inputs.cenas.every((cena) => !('funcao' in cena) && !('aparencia' in cena)), 'a Plano with no funcao says nothing about looks');
});

test('the viewer is told what a drawing or a maquette is meant to make clear', async () => {
  const agy = standInAgy({ review: 'fails' });
  const fixture = videoComPlano({ comAposta: true });
  const plano = planoOf(fixture);
  const cenas = plano.cenas.map((cena, index) => ({
    ...cena, funcao: 'explicar', ...(index === 0 ? { tipo: 'desenho', entende: 'a lava desce pelo lado da cidade', ativo: 'construcao/desenhos/vulcao.svg' } : {}),
  }));
  fs.writeFileSync(path.join(fixture.video, 'plano.json'), JSON.stringify({ ...plano, cenas }));

  const { answer } = await judge(agy, { fixture });

  const [drawn, ...others] = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8')).cenas;
  assert.deepEqual([drawn.aparencia, drawn.entende], ['desenho', 'a lava desce pelo lado da cidade']);
  assert.ok(others.every((cena) => !('entende' in cena)));
});

test('the viewer is told what each shot is there to do and how it looks, when the Plano says it', async () => {
  const agy = standInAgy({ review: 'fails' });
  const fixture = videoComPlano({ comAposta: true });
  const plano = planoOf(fixture);
  const cenas = plano.cenas.map((cena) => (cena.tipo === 'cartao' ? { ...cena, funcao: 'provar' } : { ...cena, funcao: 'mostrar', tratamento: 'viva' }));
  fs.writeFileSync(path.join(fixture.video, 'plano.json'), JSON.stringify({ ...plano, cenas }));

  const { answer } = await judge(agy, { fixture });

  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
  assert.deepEqual(
    inputs.cenas.map(({ funcao, aparencia }) => [funcao, aparencia]),
    cenas.map(({ tipo, funcao }) => [funcao, tipo === 'cartao' ? 'cartao' : 'viva']),
  );
  for (const name of ['funcao', 'aparencia', 'entende']) assert.ok(personaText().includes(`\`${name}\``), `the persona names ${name}`);
});

test('the persona names every input the run gives it, so the rules and the inputs never drift apart', async () => {
  const { answer } = await judge(noAgy(), { withGeminiKey: false });
  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
  const names = [...Object.keys(inputs), ...Object.keys(inputs.cenas[0]), ...Object.keys(inputs.aposta)];

  for (const name of names) assert.ok(personaText().includes(`\`${name}\``), `the persona names ${name}`);
});

test('a Vídeo from before the Aposta is judged on its topic and angle, with no Aposta', async () => {
  const fixture = videoComPlano();
  const { answer } = await judge(noAgy(), { fixture, withGeminiKey: false });

  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
  assert.equal(inputs.aposta, null);
});

for (const [label, agy, extraEnvironment, reason] of [
  ['agy that stops without an answer', () => standInAgy({ review: 'fails' }), {}, 'failed'],
  ['agy that runs out of time', () => standInAgy({ review: 'hangs' }), { ESTUDIO_AGY_TIMEOUT_MS: '300' }, 'timed-out'],
  ['agy that answers with no verdict the studio can read', () => standInAgy({ review: 'unreadable' }), {}, 'unreadable'],
  ['agy that answers a code outside the closed list', () => standInAgy({ opinion: { ...REJECTED, motivos: [motivo('tedioso', 3)] } }), {}, 'unreadable'],
  ['agy that answers a scene the Plano does not have', () => standInAgy({ opinion: { ...REJECTED, motivos: [motivo('sem-valor', 999)] } }), {}, 'unreadable'],
  ['agy that rejects with no reasons', () => standInAgy({ opinion: { ...REJECTED, motivos: [] } }), {}, 'unreadable'],
  ['agy that is not signed in', () => standInAgy({ signedIn: false }), {}, 'not-signed-in'],
  ['no agy program on the computer', noAgy, {}, 'absent'],
]) {
  test(`${label} gives its own result, Claude judges "sem assistir" on the same inputs, and no request reaches the Gemini API`, async () => {
    const { answer, provider } = await judge(agy(), { environment: extraEnvironment });

    assert.equal(answer.ok, true);
    assert.equal(answer.instrumento, 'claude');
    assert.equal(answer.semAssistir, true);
    assert.equal(answer.reason, reason);
    assert.equal(typeof answer.message, 'string');
    assert.ok(fs.existsSync(path.join(answer.folder, 'inputs.json')), 'Claude reads the same inputs.json');
    assert.equal(provider.requests.length, 0, 'the Gemini API heard nothing');
  });
}

test('no request reaches the Gemini API when agy answers either, and agy never receives the key', async () => {
  const agy = standInAgy({ opinion: APPROVED });

  const { provider } = await judge(agy);

  assert.equal(provider.requests.length, 0);
  assert.equal(agy.tasks()[0].keys.includes(GEMINI.keyVariable), false);
});

test('the time-out is the one the plugin\'s configuration sets, and agy is told it as its print timeout', async () => {
  const agy = standInAgy({ opinion: APPROVED });

  await judge(agy, { environment: { ESTUDIO_AGY_TIMEOUT_MS: '45000' } });

  assert.equal(argumentOf(agy.tasks()[0], '--print-timeout'), '45s');
});

test('a Vídeo with no Plano, a folder that is not a Vídeo\'s and an unknown stage are refused, and agy is never started', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const fixture = videoComPlano();
  fs.rmSync(path.join(fixture.video, 'plano.json'));

  const noPlano = await judge(agy, { fixture });
  assert.equal(noPlano.result.structuredContent.reason, 'no-plano');
  const relative = await judge(agy, { arguments_: { folder: 'relative/folder' } });
  assert.equal(relative.result.structuredContent.reason, 'invalid');
  const stage = await judge(agy, { arguments_: { etapa: 'render' } });
  assert.equal(stage.result.structuredContent.reason, 'invalid');
  assert.equal(agy.calls().length, 0);
});

test('a Vídeo past the Plano, a Short and a Vídeo with no Narração are not asked for a verdict, and agy is never started', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const past = await judge(agy, { fixture: videoComPlano({ comAposta: true, status: 'Construção' }) });
  assert.deepEqual([past.result.structuredContent.reason, past.result.structuredContent.status], ['not-planejamento', 'Construção']);

  const short = videoComPlano();
  markAsShort(short);
  assert.equal((await judge(agy, { fixture: short })).result.structuredContent.reason, 'short-video');

  const recorded = videoComPlano();
  fs.rmSync(path.join(recorded.video, 'narracao', 'narracao.json'));
  assert.equal((await judge(agy, { fixture: recorded })).result.structuredContent.reason, 'not-narrado');
  assert.equal(agy.calls().length, 0);
});

test('a folder with a Plano but no document of a Vídeo is refused, and agy is never started', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const fixture = videoComPlano();
  fs.rmSync(path.join(fixture.video, 'video.md'));

  const { result } = await judge(agy, { fixture });

  assert.equal(result.structuredContent.reason, 'invalid-document');
  assert.equal(agy.calls().length, 0);
});

test('the tool is listed, names the Crítico and says it never uses the Gemini API', async () => {
  const { server } = await openAnySession({ ...withoutAgy() });

  const listed = (await server.request('tools/list', {})).result.tools.find((tool) => tool.name === 'judge_as_viewer');

  assert.ok(listed, 'judge_as_viewer is not listed');
  assert.match(listed.description, /critico-do-espectador|Crítico do espectador/);
  assert.match(listed.description, /never the Gemini API/);
  assert.deepEqual(listed.inputSchema.required, ['folder', 'etapa']);
});
