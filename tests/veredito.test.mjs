import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanup, gravadoAprovado, pluginRoot, projetoDir, run,
} from './support/narrado.mjs';
import { videoNarrando } from './support/narracao.mjs';
import {
  CUSTO, PROJETO, VERIFICADOR, VIDEO, folderOf, registrarVeredito, turno, videoComDossie,
} from './support/roteiro.mjs';

after(cleanup);

const registroDe = (dir) => path.join(folderOf(dir), 'roteiro-vereditos.json');
const turnosDe = (dir) => JSON.parse(fs.readFileSync(registroDe(dir), 'utf8')).turnos;
const documento = (dir) => fs.readFileSync(path.join(folderOf(dir), 'video.md'), 'utf8');

test('the Verificador de fatos approval is recorded with its cost, counted in the Vídeo, and answers to approve', () => {
  const dir = videoComDossie();
  const { code, out } = run('registrar-veredito', dir, PROJETO, VIDEO, turno('aprovado'));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    recorded: true,
    projeto: PROJETO,
    video: VIDEO,
    critico: VERIFICADOR,
    veredito: 'aprovado',
    motivos: [],
    rejeicoesSeguidas: 0,
    escalado: false,
    proximo: 'aprovar',
    status: 'Roteiro',
    gate: null,
    turnosInternos: 1,
    tokensInternos: CUSTO.tokens,
    segundosInternos: CUSTO.segundos,
  });
  assert.equal(turnosDe(dir).length, 1);
});

const MOTIVOS = ['fonte-nao-sustenta: "Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio." a fonte não diz isso'];
const seguir = (dir, ...vereditos) => vereditos.map((veredito) => {
  const out = registrarVeredito(dir, turno(veredito, veredito === 'aprovado' ? [] : MOTIVOS));
  assert.equal(out.recorded, true, JSON.stringify(out));
  return [out.rejeicoesSeguidas, out.proximo];
});

test('the third rejection in a row answers to stop and ask her, and an approval starts the count again', () => {
  const dir = videoComDossie();
  assert.deepEqual(seguir(dir, 'reprovado', 'reprovado', 'reprovado'), [[1, 'corrigir'], [2, 'corrigir'], [3, 'escalar']]);
  assert.deepEqual(seguir(dir, 'reprovado'), [[1, 'corrigir']]);

  const depoisDeAprovar = videoComDossie();
  assert.deepEqual(seguir(depoisDeAprovar, 'reprovado', 'reprovado', 'aprovado', 'reprovado', 'reprovado'), [
    [1, 'corrigir'], [2, 'corrigir'], [0, 'aprovar'], [1, 'corrigir'], [2, 'corrigir'],
  ]);
});

test('doubts are recorded as doubts, answer to respond, and are not a rejection nor an approval', () => {
  const dir = videoComDossie();
  assert.deepEqual(seguir(dir, 'reprovado', 'reprovado', 'duvidas', 'reprovado'), [
    [1, 'corrigir'], [2, 'corrigir'], [0, 'responder'], [1, 'corrigir'],
  ]);
  const saved = turnosDe(dir);
  assert.deepEqual(saved.map((t) => t.veredito), ['reprovado', 'reprovado', 'duvidas', 'reprovado']);
  assert.equal(saved[2].escalado, false);
});

test('every turn adds its count, its tokens and its seconds to the Vídeo, and none moves the Status or the Gate', () => {
  const dir = videoComDossie();
  run('registrar-video', dir, PROJETO, VIDEO, '{"gate": "aberto"}');
  seguir(dir, 'reprovado', 'reprovado', 'aprovado');
  const out = registrarVeredito(dir, turno('aprovado'));
  assert.deepEqual([out.turnosInternos, out.tokensInternos, out.segundosInternos], [4, 4 * CUSTO.tokens, 4 * CUSTO.segundos]);
  assert.deepEqual([out.status, out.gate], ['Roteiro', 'aberto']);
  assert.match(documento(dir), /^turnosInternos: 4$/m);
});

const nothingRecorded = (dir, antes) => {
  assert.equal(fs.existsSync(registroDe(dir)), false);
  assert.equal(documento(dir), antes);
};

test('a rejection or doubts without reasons are refused, and nothing is recorded', () => {
  const dir = videoComDossie();
  const antes = documento(dir);
  for (const [veredito, motivos] of [['reprovado', []], ['reprovado', ['  ', '']], ['duvidas', []], ['duvidas', ['']]]) {
    const out = registrarVeredito(dir, turno(veredito, motivos));
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], `${veredito} ${JSON.stringify(motivos)}`);
    assert.match(out.message, /reasons|motivos/);
  }
  assert.equal(registrarVeredito(dir, turno('aprovado', 'sem lista')).reason, 'invalid-turn');
  assert.equal(registrarVeredito(dir, turno('aprovado', [3])).reason, 'invalid-turn');
  nothingRecorded(dir, antes);
});

test('a cost that is not two whole numbers, 0 or more, is refused, and nothing is recorded', () => {
  const dir = videoComDossie();
  const antes = documento(dir);
  for (const custo of [undefined, null, [], { tokens: 10 }, { segundos: 10 }, { tokens: -1, segundos: 10 }, { tokens: 10, segundos: 1.5 }, { tokens: '10', segundos: 10 }]) {
    const out = registrarVeredito(dir, turno('aprovado', [], { custo }));
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], JSON.stringify(custo));
  }
  nothingRecorded(dir, antes);
});

test('a turn that is not JSON, names an unknown Crítico or verdict or carries an input of its own is refused', () => {
  const dir = videoComDossie();
  const antes = documento(dir);
  const bad = [
    'não é json',
    '[]',
    turno('aprovado', [], { critico: 'qc-tecnico' }),
    turno('aprovado', [], { critico: undefined }),
    turno('talvez'),
    turno('aprovado', [], { impressao: { roteiro: 'x', dossie: 'y' } }),
  ];
  for (const text of bad) assert.equal(registrarVeredito(dir, text).reason, 'invalid-turn', text);
  nothingRecorded(dir, antes);
});

test('a verdict cannot be recorded for a Vídeo it cannot bind to: unknown, with no script, no Dossiê or not Narrado', () => {
  const semRoteiro = videoComDossie({ roteiro: null });
  assert.deepEqual(registrarVeredito(semRoteiro, turno('aprovado')), { recorded: false, reason: 'no-roteiro', projeto: PROJETO, video: VIDEO });
  const semDossie = videoComDossie({ dossie: null });
  assert.deepEqual(registrarVeredito(semDossie, turno('aprovado')), { recorded: false, reason: 'no-dossie', projeto: PROJETO, video: VIDEO });
  nothingRecorded(semRoteiro, documento(semRoteiro));
  nothingRecorded(semDossie, documento(semDossie));

  const dir = videoComDossie();
  assert.deepEqual(run('registrar-veredito', dir, PROJETO, 'Inexistente', turno('aprovado')).out, { recorded: false, reason: 'unknown-video', projeto: PROJETO });
  assert.deepEqual(run('registrar-veredito', dir, 'Sem Projeto', VIDEO, turno('aprovado')).out, { recorded: false, reason: 'unknown-projeto' });

  gravadoAprovado(dir);
  fs.mkdirSync(path.join(projetoDir(dir, 'Minha Empresa'), 'videos', 'Dica rápida'), { recursive: true });
  fs.writeFileSync(path.join(projetoDir(dir, 'Minha Empresa'), 'videos', 'Dica rápida', 'video.md'), '---\nstatus: Briefing\nnivel: 1\n---\n# Dica rápida\n');
  assert.deepEqual(run('registrar-veredito', dir, 'Minha Empresa', 'Dica rápida', turno('aprovado')).out, {
    recorded: false, reason: 'not-narrado', projeto: 'Minha Empresa', video: 'Dica rápida',
  });
});

test('a damaged record is refused and never rewritten, and a refused turn never erases an earlier one', () => {
  const dir = videoComDossie();
  seguir(dir, 'reprovado', 'reprovado');
  const guardado = fs.readFileSync(registroDe(dir), 'utf8');
  const antes = documento(dir);
  assert.equal(registrarVeredito(dir, turno('reprovado', [])).reason, 'invalid-turn');
  assert.equal(fs.readFileSync(registroDe(dir), 'utf8'), guardado);

  for (const damaged of ['{"turnos": [', '', '{}', '{"turnos": {}}', '{"turnos": [{"critico": "verificador-de-fatos"}]}', '{"turnos": [null]}']) {
    fs.writeFileSync(registroDe(dir), damaged);
    const out = registrarVeredito(dir, turno('aprovado'));
    assert.deepEqual([out.recorded, out.reason, out.projeto, out.video], [false, 'invalid-turns', PROJETO, VIDEO], damaged);
    assert.equal(fs.readFileSync(registroDe(dir), 'utf8'), damaged);
    assert.equal(documento(dir), antes);
  }

  fs.writeFileSync(registroDe(dir), guardado);
  assert.equal(registrarVeredito(dir, turno('aprovado')).recorded, true);
  const turnos = turnosDe(dir);
  assert.equal(turnos.length, 3);
  assert.deepEqual(turnos.slice(0, 2), JSON.parse(guardado).turnos);
});

const dossieFile = (dir) => path.join(folderOf(dir), 'dossie.json');
const aprovar = (dir) => run('aprovar-roteiro', dir, PROJETO, VIDEO).out;
const aprovarSozinho = (dir) => run('aprovar-automatico', dir, PROJETO, VIDEO, 'roteiro').out;
const statusDe = (dir) => /^status: (.*)$/m.exec(documento(dir))[1];

function comAutonomia(autonomia, dir = videoComDossie()) {
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace(/^autonomia: .*$/m, `autonomia: ${autonomia}`));
  return dir;
}

function staysInRoteiro(dir) {
  assert.equal(statusDe(dir), 'Roteiro');
  assert.equal(JSON.parse(fs.readFileSync(dossieFile(dir), 'utf8')).aprovadoEm, undefined);
  assert.equal(fs.existsSync(path.join(folderOf(dir), 'aprovacoes-automaticas.json')), false);
}

test('approval is refused with no verdict, with a rejection and with open doubts, and each leaves the Vídeo in Roteiro', () => {
  const casos = [
    [null, { reason: 'no-verdict', critico: VERIFICADOR }],
    ['reprovado', { reason: 'verdict-rejected', critico: VERIFICADOR, motivos: MOTIVOS }],
    ['duvidas', { reason: 'verdict-doubts', critico: VERIFICADOR, motivos: MOTIVOS }],
  ];
  for (const [veredito, refusal] of casos) {
    const dir = comAutonomia('alta');
    if (veredito) assert.equal(registrarVeredito(dir, turno(veredito, MOTIVOS)).recorded, true);
    assert.deepEqual(aprovar(dir), { approved: false, projeto: PROJETO, video: VIDEO, ...refusal }, String(veredito));
    assert.deepEqual(aprovarSozinho(dir), { approved: false, projeto: PROJETO, video: VIDEO, ...refusal }, `${veredito} by the automatic approval`);
    staysInRoteiro(dir);
  }
});

test('the verdict of the latest turn is the one that counts: a rejection after an approval refuses, and an approval after it lets the Vídeo go on', () => {
  const dir = videoComDossie();
  seguir(dir, 'aprovado', 'reprovado');
  assert.equal(aprovar(dir).reason, 'verdict-rejected');
  seguir(dir, 'aprovado');
  assert.equal(aprovar(dir).approved, true);
});

test('a verdict on an older script or an older Dossiê is refused, naming what changed, until the current text is judged again', () => {
  const dir = videoComDossie();
  seguir(dir, 'aprovado');
  const roteiro = path.join(folderOf(dir), 'roteiro.md');
  const original = fs.readFileSync(roteiro, 'utf8');

  fs.writeFileSync(roteiro, `${original}\nA baía esperava.`);
  assert.deepEqual(aprovar(dir), {
    approved: false, reason: 'verdict-outdated', projeto: PROJETO, video: VIDEO, critico: VERIFICADOR, mudou: ['roteiro'],
  });
  assert.equal(statusDe(dir), 'Roteiro');

  seguir(dir, 'aprovado');
  const dossie = JSON.parse(fs.readFileSync(dossieFile(dir), 'utf8'));
  dossie.afirmacoes[0].fontes[0].titulo = 'Carta de Plínio, o Jovem, a Tácito (edição crítica)';
  fs.writeFileSync(dossieFile(dir), JSON.stringify(dossie));
  assert.deepEqual(aprovar(dir).mudou, ['dossie']);

  fs.writeFileSync(roteiro, original);
  assert.deepEqual(aprovar(dir).mudou, ['roteiro', 'dossie']);
  staysInRoteiro(dir);

  seguir(dir, 'aprovado');
  assert.equal(aprovar(dir).approved, true);
});

test('a script that only changes its line endings is still the text that was judged', () => {
  const dir = videoComDossie();
  seguir(dir, 'aprovado');
  const roteiro = path.join(folderOf(dir), 'roteiro.md');
  fs.writeFileSync(roteiro, fs.readFileSync(roteiro, 'utf8').replaceAll('\n', '\r\n'));
  assert.equal(aprovar(dir).approved, true);
});

test('approval goes through with the Verificador approval of the current text under every Autonomia and through the automatic approval', () => {
  for (const autonomia of ['baixa', 'média']) {
    const dir = comAutonomia(autonomia);
    seguir(dir, 'reprovado', 'aprovado');
    run('registrar-video', dir, PROJETO, VIDEO, '{"gate": "aberto"}');
    const out = aprovar(dir);
    assert.equal(out.approved, true, `${autonomia} ${JSON.stringify(out)}`);
    assert.deepEqual([out.status, out.gates], ['Narração', 1]);
    assert.equal(statusDe(dir), 'Narração');
  }
  const alta = comAutonomia('alta');
  seguir(alta, 'aprovado');
  const out = aprovarSozinho(alta);
  assert.deepEqual([out.approved, out.automatica, out.autonomia, out.status], [true, true, 'alta', 'Narração']);
  assert.equal(statusDe(alta), 'Narração');
});

test('approval refuses a damaged record of verdicts and changes nothing', () => {
  const dir = videoComDossie();
  seguir(dir, 'aprovado');
  fs.writeFileSync(registroDe(dir), '{"turnos": [');
  const out = aprovar(dir);
  assert.deepEqual([out.approved, out.reason, out.projeto, out.video], [false, 'invalid-turns', PROJETO, VIDEO]);
  assert.equal(fs.readFileSync(registroDe(dir), 'utf8'), '{"turnos": [');
  staysInRoteiro(dir);
});

test('a Vídeo already past Roteiro goes on without a verdict', () => {
  const dir = videoNarrando();
  assert.equal(fs.existsSync(registroDe(dir)), false);
  assert.equal(run('narracao', dir, PROJETO, VIDEO).out.checked, true);
  assert.deepEqual(run('estado', dir).out.errors, []);
  assert.equal(statusDe(dir), 'Narração');

  const comDossie = videoComDossie({ status: 'Narração' });
  assert.deepEqual(aprovar(comDossie), { approved: false, reason: 'not-roteiro', projeto: PROJETO, video: VIDEO, status: 'Narração' });
  assert.equal(fs.existsSync(registroDe(comDossie)), false);
});

const shipped = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');

test('the Roteiro stage records every Verificador verdict with the command, follows its answer and names each refusal of the Gate', () => {
  const stage = shipped('skills', 'novo-video', 'SKILL.md').split('### Pesquisa and Roteiro: the Dossiê and the script\n')[1]?.split('\n### ')[0] ?? '';
  const tokens = [
    'registrar-veredito', VERIFICADOR, 'roteiro-vereditos.json',
    'aprovar', 'corrigir', 'responder', 'escalar',
    'no-verdict', 'verdict-outdated', 'verdict-rejected', 'verdict-doubts', 'invalid-turns',
  ];
  for (const token of tokens) assert.ok(stage.includes(token), `the Roteiro stage never names ${token}`);
});

test('the Autonomia reference ties the automatic script approval to the recorded verdict', () => {
  const reference = shipped('skills', 'estudio', 'references', 'autonomia.md');
  for (const token of ['registrar-veredito', 'no-verdict', 'verdict-outdated', 'verdict-rejected', 'verdict-doubts']) {
    assert.ok(reference.includes(token), `the Autonomia reference never names ${token}`);
  }
});
