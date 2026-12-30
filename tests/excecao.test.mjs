// Seam 1: the deterministic CLI, for a defect she accepts. `registrar-excecao` lets a version the
// Revisor de plataforma rejected go to her review only with her own words, for that one reason and
// on that one render; `abrir-revisao` holds everything else as before.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { videoParaEmbalar, PROJETO, VIDEO } from './support/folha.mjs';

after(cleanup);

const REVISOR = 'revisor-de-plataforma';
const CURTA = 'legenda-legivel: at 12.4 s "COM A MÃO" is on screen for 0.43 s, 0.14 s per word';
const PALAVRAS = 'Aprovo os Shorts 16 e 17 com a legenda curta no 16';
const PERGUNTA = 'A legenda "COM A MÃO" fica 0,43 s na tela. Deixo assim?';
const APROVADO = { veredito: 'aprovado', motivos: [] };
const reprovado = (...motivos) => ({ veredito: 'reprovado', motivos });

const julgar = (dir, vereditos) => {
  const { out } = run('qc-interno', dir, PROJETO, VIDEO, JSON.stringify({
    vereditos: { 'qc-tecnico': APROVADO, 'guardiao-da-marca': APROVADO, [REVISOR]: APROVADO, ...vereditos }, custo: { tokens: 0, segundos: 0 },
  }));
  assert.equal(out.recorded, true, JSON.stringify(out));
  return out;
};
const aceitar = (dir, pedido = {}) => run('registrar-excecao', dir, PROJETO, VIDEO, JSON.stringify({
  critico: REVISOR, motivo: CURTA, palavras: PALAVRAS, pergunta: PERGUNTA, ...pedido,
})).out;
const abrir = (dir) => run('abrir-revisao', dir, PROJETO, VIDEO).out;
const provar = (dir) => assert.equal(run('prova', dir, PROJETO, VIDEO, 'revisao/v01/render.mp4', '', '', '', '').out.veredito, 'inconclusivo');

function versaoReprovada(vereditos = { [REVISOR]: reprovado(CURTA) }) {
  const { dir, video } = videoParaEmbalar({ status: 'Construção' });
  const { out } = run('nova-versao', dir, PROJETO, VIDEO);
  assert.equal(out.versao, 'v01', JSON.stringify(out));
  const render = path.join(out.pasta, 'render.mp4');
  fs.writeFileSync(path.join(out.pasta, '01-abertura.png'), 'still');
  fs.writeFileSync(render, 'render');
  provar(dir);
  julgar(dir, vereditos);
  return {
    dir, video, render, turnos: path.join(out.pasta, 'qc-interno.json'),
  };
}
const turnosDe = (file) => JSON.parse(fs.readFileSync(file, 'utf8')).turnos;

test('a short caption she accepts in her own words opens the review after one rejected turn, and the record keeps who said what', () => {
  const { dir, turnos } = versaoReprovada();
  assert.equal(abrir(dir).reason, 'not-reviewed');

  const out = aceitar(dir);
  assert.equal(out.recorded, true, JSON.stringify(out));
  assert.deepEqual([out.versao, out.faltam, out.proximo], ['v01', [], 'abrir-revisao']);

  const [turno] = turnosDe(turnos);
  assert.equal(turno.aprovado, false, 'the Crítico keeps its rejection');
  const [excecao] = turno.excecoes;
  assert.deepEqual([excecao.critico, excecao.motivo, excecao.palavras], [REVISOR, CURTA, PALAVRAS]);
  assert.equal(excecao.pergunta, PERGUNTA);
  assert.equal(excecao.renders[0].arquivo, 'render.mp4');
  assert.ok(excecao.registradaEm && excecao.versaoDoPlugin);

  const review = abrir(dir);
  assert.equal(review.opened, true, JSON.stringify(review));
  assert.deepEqual(review.excecoes, [{ critico: REVISOR, motivo: CURTA, palavras: PALAVRAS, pergunta: PERGUNTA }]);
  assert.equal(run('decidir-revisao', dir, PROJETO, VIDEO, '{"decisao": "aprovar"}').out.status, 'Aprovado');
});

test('without her words nothing is accepted, and no Autonomia gives them for her', () => {
  const { dir, turnos } = versaoReprovada();
  for (const palavras of [undefined, null, '', '   ']) assert.equal(aceitar(dir, { palavras }).reason, 'no-words');
  assert.equal(run('aprovar-automatico', dir, PROJETO, VIDEO, 'excecao', '{"decisao": "aceito a legenda curta"}').out.reason, 'never-automatic');
  assert.equal(turnosDe(turnos)[0].excecoes, undefined);
  assert.equal(abrir(dir).reason, 'not-reviewed');
});

test('an exception covers the one reason it names: another reason, of any Crítico, still holds the version', () => {
  const baixa = 'area-livre: at 3 s the title ends at y=1620 px';
  const cor = 'cores: the title is #FF0000, not in the Kit';
  const { dir } = versaoReprovada({ [REVISOR]: reprovado(CURTA, baixa), 'guardiao-da-marca': reprovado(cor) });
  const first = aceitar(dir);
  assert.deepEqual([first.faltam, first.proximo], [[{ critico: 'guardiao-da-marca', motivo: cor }, { critico: REVISOR, motivo: baixa }], 'corrigir']);
  const held = abrir(dir);
  assert.deepEqual([held.opened, held.reason, held.faltam.length], [false, 'not-reviewed', 2]);

  assert.deepEqual(aceitar(dir, { motivo: baixa }).faltam, [{ critico: 'guardiao-da-marca', motivo: cor }]);
  assert.equal(aceitar(dir, { critico: 'guardiao-da-marca', motivo: cor }).reason, 'not-exceptable');
  assert.equal(aceitar(dir, { critico: 'qc-tecnico', motivo: 'duration: 1 frame short' }).reason, 'not-exceptable');
  assert.equal(abrir(dir).reason, 'not-reviewed');
});

test('an exception falls when the render changes, and does not pass to the next turn or the next version', () => {
  const { dir, render } = versaoReprovada();
  assert.equal(aceitar(dir).recorded, true);
  fs.writeFileSync(render, 'another render');
  provar(dir);
  const changed = abrir(dir);
  assert.deepEqual([changed.reason, changed.motivo], ['not-reviewed', 'render-changed']);
  assert.equal(aceitar(dir).reason, 'render-changed');
  julgar(dir, { [REVISOR]: reprovado(CURTA) });
  assert.equal(abrir(dir).reason, 'not-reviewed');
  assert.equal(aceitar(dir, { palavras: 'Nesta versão também pode ficar', pergunta: null }).recorded, true);
  assert.equal(abrir(dir).opened, true);

  assert.equal(run('decidir-revisao', dir, PROJETO, VIDEO, '{"decisao": "pedir-mudancas", "notas": ["Outra trilha"]}').out.decided, true);
  const { pasta, versao } = run('nova-versao', dir, PROJETO, VIDEO).out;
  assert.equal(versao, 'v02');
  fs.writeFileSync(path.join(pasta, '01-abertura.png'), 'still');
  fs.writeFileSync(path.join(pasta, 'render.mp4'), 'another render');
  julgar(dir, { [REVISOR]: reprovado(CURTA) });
  assert.equal(abrir(dir).reason, 'not-reviewed');
});

test('a render made after the Críticos judged is theirs to judge first, and a turn from before the renders were named is still accepted', () => {
  const { dir, render, turnos } = versaoReprovada();
  fs.writeFileSync(render, 'a render nobody judged');
  provar(dir);
  assert.equal(aceitar(dir).reason, 'render-changed');

  const old = turnosDe(turnos).map(({ renders, ...turno }) => turno);
  fs.writeFileSync(turnos, JSON.stringify({ turnos: old }));
  assert.equal(aceitar(dir).recorded, true);
  assert.equal(abrir(dir).opened, true);
});

test('what cannot be accepted is refused and changes nothing', () => {
  const { dir, turnos } = versaoReprovada();
  const before = fs.readFileSync(turnos, 'utf8');
  const unknown = aceitar(dir, { motivo: 'legenda-legivel: another caption' });
  assert.deepEqual([unknown.reason, unknown.motivos], ['unknown-reason', [CURTA]]);
  assert.equal(aceitar(dir, { motivo: ' ' }).reason, 'invalid-input');
  for (const pergunta of [undefined, '', 3]) assert.equal(aceitar(dir, { pergunta }).reason, 'invalid-input');
  assert.match(aceitar(dir, { todos: true }).message, /todos is not an input/);
  assert.equal(fs.readFileSync(turnos, 'utf8'), before);

  assert.equal(aceitar(dir).recorded, true);
  assert.equal(aceitar(dir).reason, 'already-accepted');
  julgar(dir, {});
  assert.equal(aceitar(dir).reason, 'not-rejected');
  assert.equal(abrir(dir).opened, true);
  assert.equal(aceitar(dir).reason, 'not-building');
});

test('a reason two Críticos gave in the same words, and one written in another Unicode form, are told apart by who gave them and not by the form', () => {
  const { dir } = versaoReprovada({ [REVISOR]: reprovado(CURTA), 'guardiao-da-marca': reprovado(CURTA) });
  assert.deepEqual(aceitar(dir, { motivo: CURTA.normalize('NFD') }).faltam, [{ critico: 'guardiao-da-marca', motivo: CURTA }]);
  assert.equal(aceitar(dir).reason, 'already-accepted');
  assert.equal(abrir(dir).reason, 'not-reviewed');
});

test('a version with two renders holds the exception to both of them', () => {
  const { dir, render } = versaoReprovada();
  const second = path.join(path.dirname(render), 'Versão 16x9.mp4'.normalize('NFD'));
  fs.writeFileSync(second, 'second render');
  assert.equal(aceitar(dir).reason, 'render-changed', 'the Críticos saw one render');
  julgar(dir, { [REVISOR]: reprovado(CURTA) });
  const { recorded } = aceitar(dir);
  assert.equal(recorded, true);

  fs.writeFileSync(second, 'second render, drawn again');
  assert.equal(abrir(dir).motivo, 'render-changed');
  fs.rmSync(second);
  assert.equal(abrir(dir).motivo, 'render-changed');
});

test('on the third rejected turn an exception answers the escalation, and one given on another render is not shown as hers', () => {
  const baixa = 'area-livre: at 3 s the title ends at y=1620 px';
  const { dir, render } = versaoReprovada();
  julgar(dir, { [REVISOR]: reprovado(CURTA) });
  assert.equal(julgar(dir, { [REVISOR]: reprovado(CURTA, baixa) }).proximo, 'escalar');
  assert.deepEqual([aceitar(dir).proximo, aceitar(dir, { motivo: baixa }).proximo], ['escalar', 'abrir-revisao']);

  fs.writeFileSync(render, 'another render');
  provar(dir);
  const review = abrir(dir);
  assert.deepEqual([review.opened, review.excecoes], [true, []], 'an escalated version still opens, with nothing accepted on this render');
});

test('a damaged record never reads as a version with nothing left to accept', () => {
  const { dir, turnos } = versaoReprovada();
  assert.equal(aceitar(dir).recorded, true);
  const [turno] = turnosDe(turnos);
  const { vereditos, ...semVereditos } = turno;
  const semMotivos = { ...turno, vereditos: { ...vereditos, [REVISOR]: { veredito: 'reprovado' } } };
  const outraPalavra = { ...turno, vereditos: { ...vereditos, 'guardiao-da-marca': { veredito: 'Reprovado', motivos: ['cores: not in the Kit'] } } };
  const semRenders = { ...turno, excecoes: turno.excecoes.map(({ renders, ...excecao }) => excecao) };
  for (const damaged of [{ ...turno, excecoes: {} }, { ...turno, aprovado: true, excecoes: {} }, { ...turno, excecoes: [null] }, semVereditos, semMotivos, outraPalavra, semRenders]) {
    fs.writeFileSync(turnos, JSON.stringify({ turnos: [damaged] }));
    assert.equal(abrir(dir).reason, 'invalid-turns', JSON.stringify(damaged));
    assert.equal(aceitar(dir).reason, 'invalid-turns', JSON.stringify(damaged));
  }
  const { excecoes, ...neverAccepted } = semMotivos;
  fs.writeFileSync(turnos, JSON.stringify({ turnos: [neverAccepted] }));
  assert.equal(aceitar(dir).reason, 'invalid-turns');
  assert.equal(abrir(dir).reason, 'not-reviewed');
});
