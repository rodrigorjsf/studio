import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, pluginRoot, run } from './support/narrado.mjs';
import {
  CRITICO_DE_ROTEIRO, CUSTO, PROJETO, VERIFICADOR, VIDEO, aprovar, aprovarSozinho, comAutonomia, criticoDeRoteiroAprova, criticosAprovam, documento,
  folderOf, registrarVeredito, registroDe, staysInRoteiro, statusDe, turno, turnoDoCritico, turnosDe, verificadorAprova, videoComDossie,
} from './support/roteiro.mjs';
import { CRITICO_DE_ROTEIRO_MAX_REJEICOES, VERIFICADOR_MAX_REJEICOES } from '../plugin/estudio/scripts/lib/limites.mjs';

after(cleanup);

const SEM_GANCHO = 'sem-gancho: "A manhã de 24 de outubro de 79 começou como qualquer outra." nada na abertura diz por que ficar';
const SEM_PROMESSA = 'sem-promessa: "Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio." a abertura não diz o que se vai saber no fim';
const PROMESSA_NAO_PAGA = 'promessa-nao-paga: "Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio." o final não responde o que a abertura prometeu';
const CODIGOS = ['sem-gancho', 'sem-promessa', 'promessa-nao-paga'];
const MOTIVOS_DO_FATO = ['fonte-nao-sustenta: "Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio." a fonte não diz isso'];

const critico = (dir, veredito, motivos = [SEM_GANCHO]) => registrarVeredito(dir, turnoDoCritico(veredito, veredito === 'aprovado' ? [] : motivos));
const verificador = (dir, veredito, motivos = MOTIVOS_DO_FATO) => registrarVeredito(dir, turno(veredito, veredito === 'aprovado' ? [] : motivos));
const refused = (extra) => ({ approved: false, projeto: PROJETO, video: VIDEO, ...extra });

test('the Crítico de roteiro approval is recorded with its cost and its comments, counted in the Vídeo, and answers to approve', () => {
  const dir = videoComDossie();
  const comentarios = ['ritmo: a terceira frase repete a segunda'];
  const { code, out } = run('registrar-veredito', dir, PROJETO, VIDEO, turnoDoCritico('aprovado', comentarios));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    recorded: true,
    projeto: PROJETO,
    video: VIDEO,
    critico: CRITICO_DE_ROTEIRO,
    veredito: 'aprovado',
    motivos: comentarios,
    rejeicoesSeguidas: 0,
    escalado: false,
    cedeu: false,
    pontoEmAberto: [],
    proximo: 'aprovar',
    status: 'Roteiro',
    gate: null,
    turnosInternos: 1,
    tokensInternos: CUSTO.tokens,
    segundosInternos: CUSTO.segundos,
  });
  assert.deepEqual(turnosDe(dir).map((t) => [t.critico, t.veredito, t.motivos]), [[CRITICO_DE_ROTEIRO, 'aprovado', comentarios]]);
});

test('each of the three codes rejects, and the reason is kept word for word', () => {
  for (const motivo of [SEM_GANCHO, SEM_PROMESSA, PROMESSA_NAO_PAGA]) {
    const dir = videoComDossie();
    const out = critico(dir, 'reprovado', [motivo]);
    assert.deepEqual([out.recorded, out.veredito, out.motivos, out.proximo], [true, 'reprovado', [motivo], 'corrigir'], motivo);
    assert.deepEqual(turnosDe(dir).at(-1).motivos, [motivo]);
  }
});

test('a rejection without the code of one of the three failures on every reason is refused as a rejection, and nothing is recorded', () => {
  const dir = videoComDossie();
  const antes = documento(dir);
  const sem = [
    ['o ritmo está lento no meio'],
    ['ritmo: a segunda metade arrasta'],
    MOTIVOS_DO_FATO,
    [`"${SEM_GANCHO}"`],
    ['sem-gancho sem dois pontos'],
    [SEM_GANCHO, 'o ritmo está lento no meio'],
  ];
  for (const motivos of sem) {
    const out = registrarVeredito(dir, turnoDoCritico('reprovado', motivos));
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], JSON.stringify(motivos));
    for (const codigo of CODIGOS) assert.ok(out.message.includes(codigo), `${out.message} never names ${codigo}`);
  }
  assert.equal(fs.existsSync(registroDe(dir)), false);
  assert.equal(documento(dir), antes);
});

test('the Crítico de roteiro has no doubts to record, and the Verificador keeps its reasons free of the three codes', () => {
  const dir = videoComDossie();
  const out = registrarVeredito(dir, turnoDoCritico('duvidas', [SEM_GANCHO]));
  assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn']);
  assert.equal(verificador(dir, 'reprovado', ['o fato não tem fonte']).recorded, true);
});

test('its first rejection blocks, and its second in a row yields: the script goes on with the open point in the answer and in the record', () => {
  const dir = comAutonomia('média');
  verificadorAprova(dir);

  const first = critico(dir, 'reprovado', [SEM_GANCHO]);
  assert.deepEqual([first.rejeicoesSeguidas, first.cedeu, first.pontoEmAberto, first.proximo], [1, false, [], 'corrigir']);
  assert.deepEqual(aprovar(dir), refused({ reason: 'verdict-rejected', critico: CRITICO_DE_ROTEIRO, motivos: [SEM_GANCHO] }));
  staysInRoteiro(dir);

  const second = critico(dir, 'reprovado', [SEM_PROMESSA]);
  assert.deepEqual([second.rejeicoesSeguidas, second.cedeu, second.escalado, second.proximo], [2, true, false, 'seguir']);
  assert.deepEqual(second.pontoEmAberto, [SEM_PROMESSA]);
  const saved = turnosDe(dir).filter((turn) => turn.critico === CRITICO_DE_ROTEIRO);
  assert.deepEqual(saved.map((turn) => [turn.veredito, turn.cedeu, turn.motivos]), [['reprovado', false, [SEM_GANCHO]], ['reprovado', true, [SEM_PROMESSA]]]);

  const approved = aprovar(dir);
  assert.equal(approved.approved, true);
  assert.deepEqual(approved.pontoEmAberto, [SEM_PROMESSA]);
  assert.equal(statusDe(dir), 'Narração');
});

test('approving the script needs both verdicts on the current text: either one missing is refused by name', () => {
  const soVerificador = verificadorAprova(comAutonomia('baixa'));
  assert.deepEqual(aprovar(soVerificador), refused({ reason: 'no-verdict', critico: CRITICO_DE_ROTEIRO }));
  assert.deepEqual(aprovarSozinho(comAutonomia('alta')), refused({ reason: 'no-verdict', critico: VERIFICADOR }));
  staysInRoteiro(soVerificador);

  const soCritico = criticoDeRoteiroAprova(comAutonomia('alta'));
  assert.deepEqual(aprovarSozinho(soCritico), refused({ reason: 'no-verdict', critico: VERIFICADOR }));
  assert.deepEqual(aprovar(soCritico), refused({ reason: 'no-verdict', critico: VERIFICADOR }));
  staysInRoteiro(soCritico);
});

test('a verdict of either Crítico on an older text is refused by name, until both judge the current text', () => {
  const dir = criticosAprovam(videoComDossie());
  const roteiro = path.join(folderOf(dir), 'roteiro.md');
  fs.appendFileSync(roteiro, '\nA baía esperava.');
  assert.deepEqual(aprovar(dir), refused({ reason: 'verdict-outdated', critico: VERIFICADOR, mudou: ['roteiro'] }));

  verificadorAprova(dir);
  assert.deepEqual(aprovar(dir), refused({ reason: 'verdict-outdated', critico: CRITICO_DE_ROTEIRO, mudou: ['roteiro'] }));
  assert.deepEqual(aprovarSozinho(comAutonomia('alta')), refused({ reason: 'no-verdict', critico: VERIFICADOR }));
  staysInRoteiro(dir);

  criticoDeRoteiroAprova(dir);
  assert.equal(aprovar(dir).approved, true);
});

test('a rejection of the Crítico de roteiro that did not yield refuses the approval at any Autonomia, and the Verificador is asked first', () => {
  for (const autonomia of ['baixa', 'média', 'alta']) {
    const dir = comAutonomia(autonomia);
    verificadorAprova(dir);
    critico(dir, 'reprovado', [PROMESSA_NAO_PAGA]);
    const expected = refused({ reason: 'verdict-rejected', critico: CRITICO_DE_ROTEIRO, motivos: [PROMESSA_NAO_PAGA] });
    assert.deepEqual(aprovar(dir), expected, autonomia);
    if (autonomia === 'alta') assert.deepEqual(aprovarSozinho(dir), expected);
    staysInRoteiro(dir);
  }
});

test('each Crítico has its own count: the rejections and the approvals of one never move the other', () => {
  const dir = videoComDossie();
  const rounds = [
    [verificador(dir, 'reprovado'), 1, 'corrigir'],
    [critico(dir, 'reprovado'), 1, 'corrigir'],
    [verificador(dir, 'reprovado'), 2, 'corrigir'],
    [critico(dir, 'reprovado'), 2, 'seguir'],
    [verificador(dir, 'reprovado'), 3, 'escalar'],
  ];
  assert.deepEqual(rounds.map(([out]) => [out.rejeicoesSeguidas, out.proximo]), rounds.map(([, count, proximo]) => [count, proximo]));

  const between = videoComDossie();
  critico(between, 'reprovado');
  verificador(between, 'aprovado');
  assert.deepEqual([critico(between, 'reprovado').rejeicoesSeguidas, turnosDe(between).at(-1).cedeu], [2, true]);
});

test('an approval of the Crítico de roteiro starts its own count again', () => {
  const dir = videoComDossie();
  const rounds = [critico(dir, 'reprovado'), critico(dir, 'aprovado'), critico(dir, 'reprovado'), critico(dir, 'reprovado')];
  assert.deepEqual(rounds.map((out) => [out.rejeicoesSeguidas, out.cedeu, out.proximo]), [
    [1, false, 'corrigir'], [0, false, 'aprovar'], [1, false, 'corrigir'], [2, true, 'seguir'],
  ]);
});

test('the Verificador still blocks after the Crítico de roteiro yielded, and never yields: its third rejection in a row stops', () => {
  const dir = comAutonomia('alta');
  critico(dir, 'reprovado');
  critico(dir, 'reprovado');
  for (const [count, proximo] of [[1, 'corrigir'], [2, 'corrigir'], [3, 'escalar']]) {
    const out = verificador(dir, 'reprovado');
    assert.deepEqual([out.rejeicoesSeguidas, out.cedeu, out.escalado, out.proximo], [count, false, count === 3, proximo]);
    const expected = refused({ reason: 'verdict-rejected', critico: VERIFICADOR, motivos: MOTIVOS_DO_FATO });
    assert.deepEqual(aprovar(dir), expected);
    assert.deepEqual(aprovarSozinho(dir), expected);
  }
  staysInRoteiro(dir);

  const doubts = videoComDossie();
  critico(doubts, 'reprovado');
  critico(doubts, 'reprovado');
  verificador(doubts, 'duvidas', ['"Plínio viu a nuvem" é fato ou cena?']);
  assert.equal(aprovar(doubts).reason, 'verdict-doubts');

  verificador(dir, 'aprovado');
  assert.equal(aprovarSozinho(dir).approved, true);
});

test('once it yielded the Crítico de roteiro only comments: a later rejection never blocks, and an approval closes the open point', () => {
  const dir = comAutonomia('média');
  verificadorAprova(dir);
  critico(dir, 'reprovado', [SEM_GANCHO]);
  critico(dir, 'reprovado', [SEM_PROMESSA]);

  const third = critico(dir, 'reprovado', [PROMESSA_NAO_PAGA]);
  assert.deepEqual([third.rejeicoesSeguidas, third.cedeu, third.escalado, third.proximo, third.pontoEmAberto], [3, true, false, 'seguir', [PROMESSA_NAO_PAGA]]);

  const approvedLater = critico(dir, 'aprovado');
  assert.deepEqual([approvedLater.cedeu, approvedLater.proximo, approvedLater.pontoEmAberto], [true, 'aprovar', []]);
  const lateRejection = critico(dir, 'reprovado', [SEM_GANCHO]);
  assert.deepEqual([lateRejection.rejeicoesSeguidas, lateRejection.cedeu, lateRejection.proximo], [1, true, 'seguir']);
  critico(dir, 'aprovado');
  assert.deepEqual(aprovar(dir).pontoEmAberto, []);
});

test('after a yield a changed text needs the Crítico de roteiro to judge it again, and its comments still never block', () => {
  const dir = comAutonomia('média');
  critico(dir, 'reprovado', [SEM_GANCHO]);
  critico(dir, 'reprovado', [SEM_GANCHO]);
  verificadorAprova(dir);
  fs.appendFileSync(path.join(folderOf(dir), 'roteiro.md'), '\nA baía esperava.');
  verificadorAprova(dir);
  assert.deepEqual(aprovar(dir), refused({ reason: 'verdict-outdated', critico: CRITICO_DE_ROTEIRO, mudou: ['roteiro'] }));

  const out = critico(dir, 'reprovado', [PROMESSA_NAO_PAGA]);
  assert.equal(out.proximo, 'seguir');
  const approved = aprovar(dir);
  assert.deepEqual([approved.approved, approved.pontoEmAberto], [true, [PROMESSA_NAO_PAGA]]);
});

test('under alta the open point is in the list of automatic decisions that estado reports', () => {
  const dir = comAutonomia('alta');
  verificadorAprova(dir);
  critico(dir, 'reprovado', [SEM_GANCHO]);
  critico(dir, 'reprovado', [SEM_PROMESSA]);
  const out = aprovarSozinho(dir);
  assert.deepEqual([out.approved, out.automatica, out.pontoEmAberto], [true, true, [SEM_PROMESSA]]);

  const { aprovacoesAutomaticas } = run('estado', dir).out.projetos[0].videos[0];
  assert.deepEqual(aprovacoesAutomaticas.map((a) => [a.gate, a.autonomia, a.pontoEmAberto]), [['roteiro', 'alta', [SEM_PROMESSA]]]);
});

test('with no open point the automatic decision of the script carries none', () => {
  const dir = criticosAprovam(comAutonomia('alta'));
  const out = aprovarSozinho(dir);
  assert.deepEqual([out.approved, out.pontoEmAberto], [true, []]);
  const { aprovacoesAutomaticas } = run('estado', dir).out.projetos[0].videos[0];
  assert.deepEqual(aprovacoesAutomaticas.map((a) => [a.gate, 'pontoEmAberto' in a]), [['roteiro', false]]);
});

test('the limits of two and three rejections are named in one module, and the command follows them', () => {
  assert.deepEqual([CRITICO_DE_ROTEIRO_MAX_REJEICOES, VERIFICADOR_MAX_REJEICOES], [2, 3]);
  const veredito = fs.readFileSync(path.join(pluginRoot, 'scripts', 'lib', 'veredito.mjs'), 'utf8');
  assert.doesNotMatch(veredito, /limite:\s*\d/);

  const dir = videoComDossie();
  const criticoYields = Array.from({ length: CRITICO_DE_ROTEIRO_MAX_REJEICOES }, () => critico(dir, 'reprovado').cedeu);
  assert.deepEqual(criticoYields, [...Array(CRITICO_DE_ROTEIRO_MAX_REJEICOES - 1).fill(false), true]);
  const verificadorStops = Array.from({ length: VERIFICADOR_MAX_REJEICOES }, () => verificador(dir, 'reprovado').proximo);
  assert.deepEqual(verificadorStops, [...Array(VERIFICADOR_MAX_REJEICOES - 1).fill('corrigir'), 'escalar']);
});

const shipped = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');
const roteiroStage = () => shipped('skills', 'novo-video', 'SKILL.md').split('### Pesquisa and Roteiro: the Dossiê and the script\n')[1]?.split('\n### ')[0] ?? '';

test('the Roteiro stage starts both Críticos in the same message, follows each answer and shows the open point at the Gate', () => {
  const stage = roteiroStage();
  const tokens = [
    'critico-de-roteiro', 'verificador-de-fatos', 'in the same message', 'seguir', 'pontoEmAberto', 'Decisões que tomei',
    ...CODIGOS, 'the fact wins',
  ];
  for (const token of tokens) assert.ok(stage.includes(token), `the Roteiro stage never names ${token}`);
});

test('the Autonomia reference lists the open point among what she finds in the decisions', () => {
  const reference = shipped('skills', 'estudio', 'references', 'autonomia.md');
  for (const token of ['Crítico de roteiro', 'pontoEmAberto', 'critico']) assert.ok(reference.includes(token), `the Autonomia reference never names ${token}`);
});
