import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { journeyEvidence } from './support/journey-evidence.mjs';
import {
  agentOf, bashOf, callOf, creatorQueuedOf, creatorSaysOf, noticeOf, resultOf, sayOf, servicesCallOf,
} from './support/transcript-events.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const parallelSteps = path.join(repoRoot, 'scripts', 'journey-parallel-steps.mjs');

const ESTUDIO = '"/node" "/plugin/scripts/estudio.mjs"';
const command = (name, ...rest) => `${ESTUDIO} ${name} "." "Projeto" "Vídeo" ${rest.join(' ')}`.trim();

const measured = (root, ...flags) => spawnSync(process.execPath, [parallelSteps, root, ...flags], { encoding: 'utf8' });
const reportOf = (root) => {
  const run = measured(root);
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
};
const stepOf = (report, name) => report.steps.find((step) => step.step === name);

function backgroundCommand(start, end, message, text, extra = {}) {
  const call = bashOf(start, message, text, { run_in_background: true, ...extra });
  return [call, resultOf(start + 1, call, 'Command running in background'), noticeOf(end, call)];
}

function startOfTheBuild() {
  const search = servicesCallOf(0, 'm1', 'start_archive_search', { folder: '/video', range: { from: 1, to: 4 } });
  return [
    search, resultOf(1, search, '{"instrumento":"agy"}'),
    ...backgroundCommand(2, 12, 'm2', command('mixar-audio')),
  ];
}

function archiveSearchEndingAt(seconds) {
  const poll = servicesCallOf(seconds - 20, 'm5', 'poll_archive_search', { runId: 'run-1' });
  const conclude = servicesCallOf(seconds - 10, 'm6', 'conclude_archive_search', { folder: '/video' });
  const receive = bashOf(seconds - 5, 'm7', command('receber-lista-de-arquivo', '"/lista.json"'));
  return [
    poll, resultOf(seconds - 19, poll, '{"finished":true}'),
    conclude, resultOf(seconds - 9, conclude),
    receive, resultOf(seconds, receive, '{"registradas":4}'),
  ];
}

function theBuild(from, to) {
  const version = bashOf(from, 'm10', command('nova-versao'));
  const join = bashOf(to - 10, 'm11', command('juntar-render'));
  return [version, resultOf(from + 1, version), join, resultOf(to, join)];
}

function packagingPersonas() {
  return [
    {
      name: 'packaging-1',
      agentType: 'estudio:estrategista-de-embalagem',
      description: 'Write the packaging',
      events: [
        creatorSaysOf(5, 'Write the packaging of a long Narrado Vídeo'),
        sayOf(65, 'p1', 'packaging written'),
      ],
    },
    {
      name: 'packaging-2',
      agentType: 'estudio:revisor-de-plataforma',
      description: 'Judge the packaging',
      events: [
        creatorSaysOf(70, 'Packaging mode: judge the registered packaging of a long Narrado Vídeo'),
        sayOf(100, 'p2', 'aprovado'),
      ],
    },
  ];
}

test('each step has its start, end and duration, and the time saved is the sum of the durations minus the time that passed', () => {
  const root = journeyEvidence({
    main: [
      creatorSaysOf(-5, '/estudio:estudio Pode montar'),
      ...startOfTheBuild(),
      ...archiveSearchEndingAt(300),
      ...theBuild(305, 600),
    ],
    personas: packagingPersonas(),
  });

  const report = reportOf(root);

  assert.deepEqual(report.steps.map(({ step, startedAtMs, endedAtMs, durationMs }) => [step, startedAtMs, endedAtMs, durationMs]), [
    ['archive search', 0, 300000, 300000],
    ['audio mix', 2000, 12000, 10000],
    ['packaging and thumbnails', 5000, 100000, 95000],
    ['first version', 305000, 600000, 295000],
  ]);
  assert.equal(report.passedMs, 600000);
  assert.equal(report.sumMs, 700000);
  assert.equal(report.savedMs, 100000);
  assert.deepEqual(report.notRun, ['AI images', '3D shots', "Shorts' scripts"]);
});

test('steps that ran one after the other save nothing', () => {
  const root = journeyEvidence({
    main: [
      ...backgroundCommand(0, 10, 'm1', command('mixar-audio')),
      ...theBuild(10, 110),
    ],
  });

  const report = reportOf(root);

  assert.equal(report.passedMs, 110000);
  assert.equal(report.sumMs, 110000);
  assert.equal(report.savedMs, 0);
});

test('the overlap of two steps is the time both were running', () => {
  const root = journeyEvidence({
    main: [
      ...startOfTheBuild(),
      ...archiveSearchEndingAt(300),
    ],
    personas: packagingPersonas(),
  });

  const { overlaps } = reportOf(root);

  assert.deepEqual(overlaps, [
    { steps: ['archive search', 'audio mix'], ms: 10000 },
    { steps: ['archive search', 'packaging and thumbnails'], ms: 95000 },
    { steps: ['audio mix', 'packaging and thumbnails'], ms: 7000 },
  ]);
});

test('a folder that is not a journey evidence folder is refused in one line', () => {
  const run = measured('/nowhere');

  assert.equal(run.status, 2);
  assert.match(run.stderr, /is not a verify-estudio evidence folder/);
});

test('a render that overlaps another is reported and renders one after the other are not', () => {
  const first = bashOf(100, 'r1', 'cd "/estudio" && "/node" "node_modules/@remotion/cli/remotion-cli.js" render src/index.ts NarradoLongo "/out/v01.mp4"', { run_in_background: true });
  const overlapping = bashOf(150, 'r2', command('miniatura', '1'));
  const later = bashOf(400, 'r3', command('miniatura', '2'));
  const root = journeyEvidence({
    main: [
      first, resultOf(101, first), noticeOf(300, first),
      overlapping, resultOf(200, overlapping),
      later, resultOf(420, later),
      callOf(500, 'r4', 'Read', { file_path: '/x' }),
    ],
  });

  const { renders } = reportOf(root);

  assert.equal(renders.count, 3);
  assert.deepEqual(renders.overlapping, [{ from: 0, to: 50000, ms: 50000 }]);
});

test('an agent call of the Diretor never counts as a step by itself', () => {
  const call = agentOf(0, 'm1', 'estudio:estrategista-de-embalagem', 'Write the packaging');
  const root = journeyEvidence({ main: [call, resultOf(1, call)] });

  assert.deepEqual(reportOf(root).steps, []);
});

test('the markdown report is a table of the steps and the saving', () => {
  const root = journeyEvidence({
    main: [...startOfTheBuild(), ...archiveSearchEndingAt(300), ...theBuild(305, 600)],
  });

  const run = measured(root, '--markdown');

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /\| archive search \| 0:00 \| 5:00 \| 5:00 \|/);
  assert.match(run.stdout, /Time that passed: 10:00/);
  assert.match(run.stdout, /Steps not run: AI images, 3D shots, packaging and thumbnails, Shorts' scripts/);
  assert.match(run.stdout, /Renders: 0, overlapping: 0/);
  assert.match(run.stdout, /Spending calls: 0, before their Gate: 0/);
});

test('a message of the creator while a step ran is answered and tells which steps were running', () => {
  const question = creatorSaysOf(30, 'O que está rodando agora?');
  const root = journeyEvidence({
    main: [
      creatorSaysOf(-5, '/estudio:estudio Pode montar'),
      ...startOfTheBuild(),
      question,
      sayOf(43, 'm4', 'Duas coisas rodam ao mesmo tempo.'),
      ...archiveSearchEndingAt(300),
      creatorSaysOf(400, 'Obrigada'),
      sayOf(402, 'm8', 'De nada.'),
    ],
    personas: packagingPersonas(),
  });

  const { conversation } = reportOf(root);

  assert.deepEqual(conversation, [
    {
      atMs: 30000, sinceTheTurnEndedMs: null, runningSteps: ['archive search', 'packaging and thumbnails'], answeredAfterMs: 13000,
    },
    {
      atMs: 400000, sinceTheTurnEndedMs: null, runningSteps: [], answeredAfterMs: 2000,
    },
  ]);
});

test('the skill text a slash command loads is not a message of the creator', () => {
  const skill = { ...creatorSaysOf(10, 'Base directory for this skill: /plugin/skills/edicao'), isMeta: true };
  const root = journeyEvidence({
    main: [creatorSaysOf(-5, '/estudio:estudio Pode montar'), ...startOfTheBuild(), skill, sayOf(11, 'm4', 'Lendo a skill.')],
  });

  assert.deepEqual(reportOf(root).conversation, []);
});

test('nothing is paid in a journey that spent nothing', () => {
  const voice = bashOf(20, 'm4', command('gastar-custo', `'{"categoria": "voz", "servico": "kokoro", "usd": 0}'`));
  const root = journeyEvidence({ main: [...startOfTheBuild(), voice, resultOf(21, voice, '{"authorized":true}')] });

  assert.deepEqual(reportOf(root).payments, { spending: [], gates: { custo: null, creditos: null }, beforeTheGate: [] });
});

test('an image generated after the cost Gate was approved was not paid before its Gate', () => {
  const gate = bashOf(0, 'm1', command('aprovar-custo'));
  const image = servicesCallOf(30, 'm2', 'generate_image', { prompt: 'a tank' });
  const root = journeyEvidence({ main: [gate, resultOf(1, gate), image, resultOf(40, image)] });

  const { payments } = reportOf(root);

  assert.deepEqual(payments.spending, [{ kind: 'custo', atMs: 0, call: 'generate_image' }]);
  assert.equal(payments.gates.custo, -30000);
  assert.deepEqual(payments.beforeTheGate, []);
});

test('an image generated before any Gate is reported as paid before its Gate', () => {
  const image = servicesCallOf(5, 'm1', 'generate_image', { prompt: 'a tank' });
  const gate = bashOf(60, 'm2', command('aprovar-custo'));
  const root = journeyEvidence({ main: [image, resultOf(10, image), gate, resultOf(61, gate)] });

  const { payments } = reportOf(root);

  assert.deepEqual(payments.beforeTheGate, [{ kind: 'custo', atMs: 0, call: 'generate_image' }]);
});

test('credits are cleared against the credit Gate and a paid voice against the cost Gate', () => {
  const credits = bashOf(0, 'm1', command('gastar-creditos', `'{"arquivo": "gerados/1.png", "creditos": 12}'`));
  const voice = bashOf(10, 'm2', command('gastar-custo', `'{"categoria": "voz", "servico": "azure", "usd": 0.4}'`));
  const root = journeyEvidence({ main: [credits, resultOf(1, credits), voice, resultOf(11, voice)] });

  const { payments } = reportOf(root);

  assert.deepEqual(payments.beforeTheGate.map(({ kind, call }) => [kind, call]), [['creditos', 'gastar-creditos'], ['custo', 'gastar-custo']]);
});

function shortScriptPersonas() {
  return [
    {
      name: 'short-1',
      agentType: 'estudio:critico-de-roteiro',
      description: 'Judge the script of the Short Chamada',
      events: [creatorSaysOf(310, 'The script is a Short\'s: judge its hook in the first two seconds'), sayOf(380, 'q1', 'aprovado')],
    },
    {
      name: 'long-script',
      agentType: 'estudio:critico-de-roteiro',
      description: 'Judge the long script',
      events: [creatorSaysOf(0, 'Judge the script of the long Vídeo'), sayOf(9000, 'q2', 'aprovado')],
    },
  ];
}

test("the Shorts' scripts are the creation of each Short, its Críticos and its verdicts, and never the long script's Críticos", () => {
  const created = bashOf(305, 'm20', command('novo-curto', '"Chamada"', `'{"promessa": "x", "entrega": "y"}'`));
  const viewer = servicesCallOf(381, 'm21', 'judge_as_viewer', { folder: '/video/Chamada', etapa: 'curto' });
  const verdict = bashOf(430, 'm22', command('registrar-veredito', '"Chamada"', `'{"critico": "critico-do-espectador"}'`));
  const root = journeyEvidence({
    main: [
      ...startOfTheBuild(),
      created, resultOf(306, created),
      viewer, resultOf(420, viewer),
      verdict, resultOf(431, verdict),
    ],
    personas: shortScriptPersonas(),
  });

  const shorts = stepOf(reportOf(root), "Shorts' scripts");

  assert.deepEqual([shorts.startedAtMs, shorts.endedAtMs, shorts.durationMs], [305000, 431000, 126000]);
});

test('the first version ends when its first render is joined and the fixes of the internal review after it are not part of it', () => {
  const preview = bashOf(100, 'm30', command('previa-do-render'));
  const join = bashOf(300, 'm31', command('juntar-render'));
  const fixJoin = bashOf(500, 'm32', command('juntar-render'));
  const root = journeyEvidence({
    main: [
      preview, resultOf(101, preview),
      join, resultOf(310, join),
      fixJoin, resultOf(520, fixJoin),
    ],
    personas: [{
      name: 'motion', agentType: 'estudio:motion-designer', description: 'Build v01', events: [creatorSaysOf(200, 'Build v01'), sayOf(260, 'p1', 'built'), creatorSaysOf(450, 'Fix v01'), sayOf(515, 'p2', 'fixed')],
    }],
  });

  const version = stepOf(reportOf(root), 'first version');

  assert.deepEqual([version.startedAtMs, version.endedAtMs], [0, 210000]);
});

test('the preview of the first minute and the viewer who judges it belong to the first version', () => {
  const viewerOfThePreview = servicesCallOf(10, 'm40', 'judge_as_viewer', { folder: '/video', etapa: 'previa' });
  const viewerOfTheRender = servicesCallOf(900, 'm41', 'judge_as_viewer', { folder: '/video', etapa: 'render' });
  const root = journeyEvidence({
    main: [viewerOfThePreview, resultOf(200, viewerOfThePreview), viewerOfTheRender, resultOf(1000, viewerOfTheRender)],
  });

  const version = stepOf(reportOf(root), 'first version');

  assert.deepEqual([version.startedAtMs, version.endedAtMs], [0, 190000]);
});

test('a message of the creator says how long after the Diretor ended its turn it was sent', () => {
  const root = journeyEvidence({
    turns: [[0, 100], [101, 130]],
    main: [
      creatorSaysOf(-5, '/estudio:estudio Pode montar'),
      ...startOfTheBuild(),
      creatorSaysOf(145, 'Fico com a (c)'),
      sayOf(150, 'm9', 'Seguindo.'),
    ],
  });

  const { conversation } = reportOf(root);

  assert.deepEqual(conversation.map(({ atMs, sinceTheTurnEndedMs }) => [atMs, sinceTheTurnEndedMs]), [[145000, 15000]]);
});

test('the first version is ready when its build ends, and one step after the other the steps it needs would have taken their durations added', () => {
  const root = journeyEvidence({
    main: [...startOfTheBuild(), ...archiveSearchEndingAt(300), ...theBuild(305, 600)],
    personas: packagingPersonas(),
  });

  const { firstVersion } = reportOf(root);

  assert.deepEqual(firstVersion, { readyAtMs: 600000, oneAfterTheOtherMs: 605000, savedMs: 5000 });
});

test('a journey that never built a version has no first version', () => {
  const root = journeyEvidence({ main: startOfTheBuild() });

  assert.equal(reportOf(root).firstVersion, null);
});

test('a message the creator sent while the Diretor was working, which reaches it as a queued command, is a message of the creator too', () => {
  const root = journeyEvidence({
    main: [
      creatorSaysOf(-5, '/estudio:estudio Pode montar'),
      ...startOfTheBuild(),
      creatorQueuedOf(60, 'Uma dúvida enquanto isso: qual título é mais forte?'),
      sayOf(70, 'm9', 'O segundo.'),
      ...backgroundCommand(80, 90, 'm10', command('mixar-audio')),
    ],
  });

  const { conversation } = reportOf(root);

  assert.deepEqual(conversation.map(({ atMs, answeredAfterMs }) => [atMs, answeredAfterMs]), [[60000, 10000]]);
});

test('a render the Diretor or a persona asks of the render driver is a render, and two of them that overlap are reported', () => {
  const driver = (seconds, message) => bashOf(seconds, message, 'cd "/estudio" && "/node" "/plugin/scripts/render-driver.mjs" --lote=\'{"videos":[{"composicao":"NarradoLongo"}]}\'');
  const preview = driver(100, 'r1');
  const parts = driver(150, 'r2');
  const root = journeyEvidence({ main: [preview, resultOf(300, preview), parts, resultOf(400, parts)] });

  const { renders } = reportOf(root);

  assert.equal(renders.count, 2);
  assert.deepEqual(renders.overlapping, [{ from: 50000, to: 200000, ms: 150000 }]);
});

test('a saving that is below zero is written with its sign in front of the whole time', () => {
  const root = journeyEvidence({
    main: [...backgroundCommand(0, 10, 'm1', command('mixar-audio')), ...theBuild(40, 100)],
  });

  const run = measured(root, '--markdown');

  assert.match(run.stdout, /First version ready: 1:40; the steps it needs one after the other: 1:10; saved: -0:30/);
});

test('a render the Motion designer asks for and then runs from the script the studio wrote is a render', () => {
  const parts = bashOf(100, 'r1', `${command('comandos-de-render', `'{"partes": true}'`)} > /scratch/p.json; "/node" -e 'x' /scratch/p.json > /scratch/pcmd.sh && bash /scratch/pcmd.sh`);
  const planning = bashOf(110, 'r2', command('partes-do-render'));
  const root = journeyEvidence({ main: [parts, resultOf(300, parts), planning, resultOf(111, planning)] });

  const { renders } = reportOf(root);

  assert.equal(renders.count, 1);
});
