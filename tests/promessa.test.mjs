import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addVideo, cleanup, gravadoAprovado, run, runWithEnv,
} from './support/narrado.mjs';
import {
  entradaDoHistorico, lerPromessasAnteriores, MOTIVO, NOVA_APOSTA, promessasAnterioresFile, trocar, trocarPor, videoComAposta,
} from './support/promessa.mjs';
import {
  aprovar, aprovarSozinho, criticoDeRoteiroAprova, criticosAprovam, documento, folderOf, PROJETO, refused, registroDe, staysInRoteiro,
  statusDe, turnosDe, verificadorAprova, VERIFICADOR, VIDEO, videoComDossie, CRITICO_DE_ROTEIRO,
} from './support/roteiro.mjs';
import { pluginText, sectionOf } from './support/shipped.mjs';
import { APOSTA, json, perfilComAutonomia } from './support/tema.mjs';
import { PROMESSAS_ANTERIORES } from '../plugin/estudio/scripts/lib/layout.mjs';
import { APOSTA_DELA, APOSTA_DO_ESTUDIO } from '../plugin/estudio/scripts/lib/perfil.mjs';

after(cleanup);

const TROCADA_EM = '2026-12-18T09:30:00.000Z';
const SEGUNDA_APOSTA = {
  promessa: 'Você vai ouvir o que Plínio escreveu vinte e cinco anos depois da erupção.',
  titulos: ['Plínio lembra Pompeia', 'A segunda carta de Plínio'],
  frase: 'Vinte e cinco anos',
  cena: 'Um escriba de toga escreve à luz de uma lamparina, com o Vesúvio pequeno na janela.',
};
const SEGUNDO_MOTIVO = 'A carta também cai: ela foi escrita décadas depois e não é testemunho do dia.';

const trocarEm = (dir, entrada) => runWithEnv({ ESTUDIO_NOW: TROCADA_EM }, 'trocar-promessa', dir, PROJETO, VIDEO, json(entrada)).out;
const semFrontmatter = (text) => text.replace(/^---[\s\S]*?\n---\n/, '');

function assertRefusedAndNothingChanged(dir, entrada, reason, name) {
  const before = documento(dir);
  const antes = fs.existsSync(promessasAnterioresFile(dir));
  const out = trocar(dir, entrada);
  assert.equal(out.replaced, false, json(entrada));
  assert.equal(out.reason, reason, json(out));
  if (name) assert.ok(out.message.includes(name), `${name}: ${out.message}`);
  assert.equal(documento(dir), before);
  assert.equal(fs.existsSync(promessasAnterioresFile(dir)), antes);
  return out;
}

test('replacing the promise in Pesquisa records the new Aposta, keeps the earlier one with the reason and the time, and leaves the Vídeo where it was', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  const before = documento(dir);
  const out = trocarEm(dir, { aposta: NOVA_APOSTA, motivo: MOTIVO });
  const anterior = { ...APOSTA, motivo: MOTIVO, trocadaEm: TROCADA_EM };
  assert.deepEqual(out, {
    replaced: true, projeto: PROJETO, video: VIDEO, status: 'Pesquisa', aposta: NOVA_APOSTA, anterior, anteriores: 1,
  });
  assert.equal(statusDe(dir), 'Pesquisa');
  const entry = entradaDoHistorico(dir);
  assert.deepEqual([entry.aposta, entry.promessasAnteriores], [NOVA_APOSTA, [anterior]]);
  assert.deepEqual(lerPromessasAnteriores(dir), { promessas: [anterior] });
  assert.ok(documento(dir).includes(NOVA_APOSTA.promessa));
  assert.ok(!documento(dir).includes(APOSTA.promessa));
  assert.equal(semFrontmatter(documento(dir)), semFrontmatter(before));
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('replacing the promise in Roteiro is accepted too, and every replacement keeps every earlier promise, in order', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  const first = trocarPor(dir);
  assert.deepEqual([first.replaced, first.status, first.anteriores], [true, 'Roteiro', 1]);
  const second = trocarPor(dir, SEGUNDA_APOSTA, SEGUNDO_MOTIVO);
  assert.deepEqual([second.replaced, second.anteriores, second.anterior.promessa], [true, 2, NOVA_APOSTA.promessa]);
  const { promessas } = lerPromessasAnteriores(dir);
  assert.deepEqual(promessas.map((entry) => entry.promessa), [APOSTA.promessa, NOVA_APOSTA.promessa]);
  const entry = entradaDoHistorico(dir);
  assert.deepEqual(entry.aposta, SEGUNDA_APOSTA);
  assert.deepEqual(entry.promessasAnteriores.map((earlier) => earlier.motivo), [MOTIVO, SEGUNDO_MOTIVO]);
  assert.equal(statusDe(dir), 'Roteiro');
});

test('a Vídeo whose promise was never replaced has no earlier promise in the history and no file for them', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  assert.deepEqual(entradaDoHistorico(dir).promessasAnteriores, []);
  assert.equal(fs.existsSync(promessasAnterioresFile(dir)), false);
});

test('the promise is refused when the new Aposta breaks a rule, naming the part, and nothing changes', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  for (const parte of ['promessa', 'titulos', 'frase', 'cena']) {
    const { [parte]: omitted, ...resto } = NOVA_APOSTA;
    assertRefusedAndNothingChanged(dir, { aposta: resto, motivo: MOTIVO }, 'invalid-input', `aposta.${parte}`);
  }
  assertRefusedAndNothingChanged(dir, { aposta: { ...NOVA_APOSTA, titulos: ['Só um'] }, motivo: MOTIVO }, 'invalid-input', 'aposta.titulos');
  assertRefusedAndNothingChanged(dir, { aposta: { ...NOVA_APOSTA, frase: 'Eles' }, motivo: MOTIVO }, 'invalid-input', 'aposta.frase');
  assertRefusedAndNothingChanged(dir, { aposta: { ...NOVA_APOSTA, frase: NOVA_APOSTA.titulos[0] }, motivo: MOTIVO }, 'invalid-input', 'aposta.frase');
  assertRefusedAndNothingChanged(dir, { aposta: { ...NOVA_APOSTA, titulos: ['a'.repeat(101), 'Outro'] }, motivo: MOTIVO }, 'invalid-input', 'aposta.titulos');
  assertRefusedAndNothingChanged(dir, { aposta: { ...NOVA_APOSTA, extra: 'x' }, motivo: MOTIVO }, 'invalid-input', 'aposta.extra');
  assertRefusedAndNothingChanged(dir, { aposta: 'uma promessa', motivo: MOTIVO }, 'invalid-input', 'aposta');
  assertRefusedAndNothingChanged(dir, { motivo: MOTIVO }, 'invalid-input', 'aposta');
});

test('the promise is refused with no reason, with a reason on more than one line, with an unknown input or with text that is not JSON, and nothing changes', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  assertRefusedAndNothingChanged(dir, { aposta: NOVA_APOSTA }, 'invalid-input', 'motivo');
  assertRefusedAndNothingChanged(dir, { aposta: NOVA_APOSTA, motivo: '   ' }, 'invalid-input', 'motivo');
  assertRefusedAndNothingChanged(dir, { aposta: NOVA_APOSTA, motivo: 'a fonte cai\ne a outra também' }, 'invalid-input', 'motivo');
  assertRefusedAndNothingChanged(dir, { aposta: NOVA_APOSTA, motivo: MOTIVO, status: 'Narração' }, 'invalid-input', 'status');
  const notJson = run('trocar-promessa', dir, PROJETO, VIDEO, 'não é JSON').out;
  assert.deepEqual([notJson.replaced, notJson.reason], [false, 'invalid-input']);
  assert.equal(documento(dir).includes(NOVA_APOSTA.promessa), false);
});

test('the promise is replaced only in Pesquisa and Roteiro: any other Status is refused with the Status it is in', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  for (const status of ['Ideia', 'Narração', 'Planejamento', 'Revisão']) {
    assert.equal(run('registrar-video', dir, PROJETO, VIDEO, json({ status })).out.recorded, true);
    const out = assertRefusedAndNothingChanged(dir, { aposta: NOVA_APOSTA, motivo: MOTIVO }, 'not-pesquisa-roteiro');
    assert.deepEqual([out.projeto, out.video, out.status], [PROJETO, VIDEO, status]);
  }
});

test('a Vídeo with no Aposta has no promise to replace, and a Vídeo that does not exist or is not of a Narrado Projeto is refused', () => {
  const antigo = videoComDossie({ status: 'Pesquisa' });
  const out = assertRefusedAndNothingChanged(antigo, { aposta: NOVA_APOSTA, motivo: MOTIVO }, 'no-aposta');
  assert.deepEqual([out.projeto, out.video], [PROJETO, VIDEO]);

  const dir = videoComAposta({ status: 'Pesquisa' });
  assert.equal(trocar(dir, { aposta: NOVA_APOSTA, motivo: MOTIVO }, 'Inexistente').reason, 'unknown-video');
  assert.equal(run('trocar-promessa', dir, 'Outro Projeto', VIDEO, json({ aposta: NOVA_APOSTA, motivo: MOTIVO })).out.reason, 'unknown-projeto');

  gravadoAprovado(dir);
  addVideo(dir, 'Minha Empresa', 'Dica', 'Briefing');
  const naoNarrado = run('trocar-promessa', dir, 'Minha Empresa', 'Dica', json({ aposta: NOVA_APOSTA, motivo: MOTIVO })).out;
  assert.deepEqual([naoNarrado.replaced, naoNarrado.reason], [false, 'not-narrado']);
});

test('a damaged file of earlier promises is refused, never rewritten, and reported by estado', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  trocarPor(dir);
  fs.writeFileSync(promessasAnterioresFile(dir), '{"promessas": [');
  const before = documento(dir);
  const out = trocar(dir, { aposta: SEGUNDA_APOSTA, motivo: SEGUNDO_MOTIVO });
  assert.deepEqual([out.replaced, out.reason], [false, 'invalid-record']);
  assert.ok(out.message.includes(PROMESSAS_ANTERIORES));
  assert.equal(fs.readFileSync(promessasAnterioresFile(dir), 'utf8'), '{"promessas": [');
  assert.equal(documento(dir), before);
  const { errors } = run('estado', dir).out;
  assert.deepEqual(errors.map((error) => error.file.endsWith(PROMESSAS_ANTERIORES)), [true]);
  assert.deepEqual(entradaDoHistorico(dir).promessasAnteriores, []);
});

test('registrar-video cannot write the confirmation or the earlier promises, which only the commands that own them record', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  for (const key of ['promessaConfirmadaEm', 'promessasAnteriores']) {
    const out = run('registrar-video', dir, PROJETO, VIDEO, json({ [key]: '2026-12-18T09:30:00.000Z' })).out;
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-record'], key);
  }
});

test('a verdict given before the promise changed no longer approves the script, and the refusal says the promise changed', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  criticosAprovam(dir);
  assert.equal(trocarPor(dir).replaced, true);
  const expected = refused({
    reason: 'verdict-outdated', critico: VERIFICADOR, mudou: ['promessa'],
  });
  assert.deepEqual(aprovar(dir), expected);
  staysInRoteiro(dir);
  assert.equal(statusDe(dir), 'Roteiro');
});

test('after the promise changed, both Críticos must judge again: one verdict is not enough, and with both the script is approved', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  criticosAprovam(dir);
  trocarPor(dir);
  verificadorAprova(dir);
  assert.deepEqual(aprovar(dir), refused({ reason: 'verdict-outdated', critico: CRITICO_DE_ROTEIRO, mudou: ['promessa'] }));
  criticoDeRoteiroAprova(dir);
  assert.equal(aprovar(dir).approved, true);
});

test('the automatic approval of the script refuses a verdict given before the promise changed, as the approval by her does', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace(/^autonomia: .*$/m, 'autonomia: alta'));
  criticosAprovam(dir);
  trocarPor(dir);
  const out = aprovarSozinho(dir);
  assert.deepEqual([out.approved, out.reason, out.critico, out.mudou], [false, 'verdict-outdated', VERIFICADOR, ['promessa']]);
  criticosAprovam(dir);
  assert.equal(aprovarSozinho(dir).approved, true);
});

test('a change to the script and a change to the promise are named together, the promise last', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  criticosAprovam(dir);
  fs.appendFileSync(path.join(folderOf(dir), 'roteiro.md'), '\nA baía esperava.');
  trocarPor(dir);
  assert.deepEqual(aprovar(dir).mudou, ['roteiro', 'promessa']);
});

test('each verdict records the promise it judged, and a Vídeo with no Aposta records none', () => {
  const com = videoComAposta({ status: 'Roteiro' });
  verificadorAprova(com);
  const [turno] = turnosDe(com);
  assert.match(turno.impressao.promessa, /^[0-9a-f]{64}$/);
  trocarPor(com);
  verificadorAprova(com);
  assert.notEqual(turnosDe(com).at(-1).impressao.promessa, turno.impressao.promessa);

  const sem = videoComDossie();
  verificadorAprova(sem);
  assert.equal(turnosDe(sem)[0].impressao.promessa, null);
});

test('a Vídeo with no Aposta is judged and approved as before, and a verdict recorded before the promise was bound still counts for it', () => {
  const dir = videoComDossie();
  criticosAprovam(dir);
  const turnos = JSON.parse(fs.readFileSync(registroDe(dir), 'utf8'));
  for (const turno of turnos.turnos) delete turno.impressao.promessa;
  fs.writeFileSync(registroDe(dir), JSON.stringify(turnos));
  const out = aprovar(dir);
  assert.deepEqual([out.approved, out.status], [true, 'Narração']);
  assert.equal('promessaConfirmadaEm' in out, false);
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, null);
});

test('a verdict recorded before the promise was bound does not approve a Vídeo that has an Aposta', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  criticosAprovam(dir);
  const turnos = JSON.parse(fs.readFileSync(registroDe(dir), 'utf8'));
  for (const turno of turnos.turnos) delete turno.impressao.promessa;
  fs.writeFileSync(registroDe(dir), JSON.stringify(turnos));
  assert.deepEqual(aprovar(dir).mudou, ['promessa']);
});

test('approving the script confirms the promise, and the answer, the Vídeo document and the history show when', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, null);
  criticosAprovam(dir);
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, null);
  const out = aprovar(dir);
  assert.equal(out.approved, true);
  assert.match(out.promessaConfirmadaEm, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, out.promessaConfirmadaEm);
  assert.ok(documento(dir).includes(`promessaConfirmadaEm: ${out.promessaConfirmadaEm}`));
  assert.equal(JSON.parse(fs.readFileSync(path.join(folderOf(dir), 'dossie.json'), 'utf8')).aprovadoEm, out.promessaConfirmadaEm);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a script that was refused leaves the promise provisional', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  verificadorAprova(dir);
  assert.equal(aprovar(dir).approved, false);
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, null);
  assert.ok(!documento(dir).includes('promessaConfirmadaEm'));
});

test('changing the promise after it was confirmed takes the confirmation away and asks for both verdicts again, like a change to the script', () => {
  const dir = videoComAposta({ status: 'Roteiro' });
  criticosAprovam(dir);
  assert.equal(aprovar(dir).approved, true);
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, json({ status: 'Roteiro' })).out.recorded, true);

  assert.equal(trocarPor(dir).replaced, true);
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, null);
  assert.ok(!documento(dir).includes('promessaConfirmadaEm'));
  assert.equal(aprovar(dir).reason, 'verdict-outdated');

  criticosAprovam(dir);
  const again = aprovar(dir);
  assert.equal(again.approved, true);
  assert.equal(entradaDoHistorico(dir).promessaConfirmadaEm, again.promessaConfirmadaEm);
});

const DECISAO = 'Troquei a promessa que a pesquisa derrubou pela do relato de Plínio; a alternativa era voltar ao tema.';
const escolhaDaTroca = { aposta: NOVA_APOSTA, motivo: MOTIVO };
const aprovarTroca = (dir, input) => run('aprovar-automatico', dir, PROJETO, VIDEO, 'promessa', json(input)).out;
const aprovacoesDe = (dir) => run('estado', dir).out.projetos[0].videos.find((video) => video.id === VIDEO).aprovacoesAutomaticas;

test('with Autonomia alta and the option turned off the Diretor replaces the promise himself, and the replacement is listed among his decisions', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const out = aprovarTroca(dir, { escolha: escolhaDaTroca, decisao: DECISAO });
  assert.deepEqual([out.approved, out.automatica, out.gate, out.aposta, out.anteriores], [true, true, 'promessa', NOVA_APOSTA, 1]);
  assert.deepEqual(entradaDoHistorico(dir).aposta, NOVA_APOSTA);
  assert.deepEqual(entradaDoHistorico(dir).promessasAnteriores.map((earlier) => [earlier.promessa, earlier.motivo]), [[APOSTA.promessa, MOTIVO]]);
  assert.deepEqual(aprovacoesDe(dir).map((a) => [a.gate, a.autonomia, a.decisao]), [['promessa', 'alta', DECISAO]]);
});

test('with Autonomia alta and the Aposta hers the Diretor cannot replace the promise: it is refused, and nothing changes', () => {
  for (const option of [null, APOSTA_DELA, 'talvez']) {
    const dir = videoComAposta({ status: 'Pesquisa' });
    perfilComAutonomia(dir, 'alta', option);
    const before = documento(dir);
    const out = aprovarTroca(dir, { escolha: escolhaDaTroca, decisao: DECISAO });
    assert.deepEqual([out.approved, out.reason, out.gate], [false, 'aposta-is-hers', 'promessa'], String(option));
    assert.equal(documento(dir), before);
    assert.equal(fs.existsSync(promessasAnterioresFile(dir)), false);
    assert.deepEqual(aprovacoesDe(dir), []);
  }
});

test('under baixa and média the replacement of the promise is hers whatever the option says', () => {
  for (const autonomia of ['baixa', 'média']) {
    const dir = videoComAposta({ status: 'Pesquisa' });
    perfilComAutonomia(dir, autonomia, APOSTA_DO_ESTUDIO);
    const out = aprovarTroca(dir, { escolha: escolhaDaTroca, decisao: DECISAO });
    assert.deepEqual([out.approved, out.reason], [false, 'not-eligible'], autonomia);
    assert.equal(fs.existsSync(promessasAnterioresFile(dir)), false);
  }
});

test('the automatic replacement of the promise needs the decision and the replacement, and an Aposta that breaks a rule is refused as by hand', () => {
  const dir = videoComAposta({ status: 'Pesquisa' });
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const semDecisao = aprovarTroca(dir, { escolha: escolhaDaTroca });
  assert.deepEqual([semDecisao.approved, semDecisao.reason], [false, 'invalid-input']);
  assert.ok(semDecisao.message.includes('decisao'));
  const semEscolha = aprovarTroca(dir, { decisao: DECISAO });
  assert.deepEqual([semEscolha.approved, semEscolha.reason], [false, 'invalid-input']);
  assert.ok(semEscolha.message.includes('escolha'));
  const invalida = aprovarTroca(dir, { escolha: { aposta: { ...NOVA_APOSTA, frase: 'Eles' }, motivo: MOTIVO }, decisao: DECISAO });
  assert.deepEqual([invalida.approved, invalida.reason], [false, 'invalid-input']);
  assert.ok(invalida.message.includes('aposta.frase'));
  assert.deepEqual(aprovacoesDe(dir), []);
  assert.deepEqual(entradaDoHistorico(dir).aposta, APOSTA);
});

test('the automatic replacement of the promise is refused outside Pesquisa and Roteiro and is never listed', () => {
  const dir = videoComAposta({ status: 'Narração' });
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const out = aprovarTroca(dir, { escolha: escolhaDaTroca, decisao: DECISAO });
  assert.deepEqual([out.approved, out.reason, out.status], [false, 'not-pesquisa-roteiro', 'Narração']);
  assert.deepEqual(aprovacoesDe(dir), []);
});

const roteiroStage = () => sectionOf(pluginText('skills', 'novo-video', 'SKILL.md'), 'Pesquisa and Roteiro: the Dossiê and the script');
const REFUSALS_OF_THE_COMMAND = ['invalid-input', 'not-pesquisa-roteiro', 'no-aposta', 'not-narrado', 'invalid-record', 'invalid-document'];

test('the Roteiro stage says when a promise falls, who writes and who chooses the next one, what is kept and what the approval confirms, before the script is written', () => {
  const stage = roteiroStage();
  const order = [
    'When the sources do not hold the promise', 'estrategista-de-embalagem', 'estudio.mjs" trocar-promessa', 'aprovar-automatico', '**Roteiro**:', 'estudio.mjs" aprovar-roteiro',
  ];
  const positions = order.map((needle) => stage.indexOf(needle));
  assert.ok(positions.every((position) => position >= 0), `a step is missing from the Roteiro stage: ${positions}`);
  assert.ok(positions[0] < positions[1] && positions[1] < positions[4] && positions[4] < positions[5], `the steps are out of order: ${positions}`);
  const tokens = [
    'perfil.aposta', '`do estúdio`', '`minha`', '`promessa`', 'Decisões que tomei', 'promessas-anteriores.json', 'promessasAnteriores', 'promessaConfirmadaEm', '`mudou`',
    ...REFUSALS_OF_THE_COMMAND,
  ];
  for (const token of tokens) assert.ok(stage.includes(token), `the Roteiro stage never names ${token}`);
});

test('the Roteiro stage hands the Aposta to the Crítico de roteiro, and a Short is judged with none', () => {
  const stage = roteiroStage();
  assert.ok(stage.includes('`<aposta>`'), 'the stage never hands the Aposta to the Crítico de roteiro');
  const shorts = sectionOf(pluginText('skills', 'novo-video', 'SKILL.md'), 'Shorts: three linked Vídeos from one long Vídeo');
  assert.ok(shorts.includes('give it no Aposta'), 'the Shorts section never says a Short is judged with no Aposta');
});

test('the Crítico de roteiro receives the Aposta and judges its two codes against it, and a Vídeo with none as before, without a tool to edit anything', () => {
  const agent = pluginText('agents', 'critico-de-roteiro.md');
  for (const token of ['`<aposta>`', '`nenhuma`', '`sem-promessa`', '`promessa-nao-paga`', 'never the Aposta']) assert.ok(agent.includes(token), `the agent never says ${token}`);
  assert.match(agent, /^tools: Read$/m);
});

test('the Estrategista de embalagem writes the replacement of a promise the research killed, and the Autonomia reference lists the choice with the others', () => {
  const persona = pluginText('agents', 'estrategista-de-embalagem.md');
  for (const token of ['`<promessa-que-caiu>`', '`<motivo>`', 'dossie.json']) assert.ok(persona.includes(token), `the persona never says ${token}`);
  const reference = pluginText('skills', 'estudio', 'references', 'autonomia.md');
  for (const token of ['`promessa`', 'trocar-promessa', 'aposta-is-hers']) assert.ok(reference.includes(token), `the Autonomia reference never says ${token}`);
});
