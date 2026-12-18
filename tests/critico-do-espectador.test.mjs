import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import {
  CODIGOS_DO_ESPECTADOR, CUSTO_DO_ESPECTADOR, ESPECTADOR, aprovarPlanoDe, changePlano, espectadorAprova, espectadorReprova,
  markAsShort, motivo, planoOf, registrarDoEspectador, registroDoPlano, statusDoPlano, turnoDoEspectador, turnosDoPlano, videoComPlano, withShots,
} from './support/espectador.mjs';
import {
  CRITICO_DE_ROTEIRO, DOSSIE, MOTIVOS_DO_FATO, ROTEIRO, SEM_GANCHO, VERIFICADOR, comAutonomiaDe, critico, documento, dossieFile, folderOf, verificador,
} from './support/roteiro.mjs';
import { CRITICO_DO_ESPECTADOR_MAX_REJEICOES } from '../plugin/estudio/scripts/lib/limites.mjs';

after(cleanup);

const SHORT_SHOTS = 15;

const nothingRecorded = (fixture, antes) => {
  assert.equal(fs.existsSync(registroDoPlano(fixture)), false, 'no verdict was written');
  assert.equal(documento(fixture.dir), antes, 'the Vídeo document is as it was');
};

test('an approval is recorded with its cost, counted in the Vídeo, and answers to approve', () => {
  const fixture = videoComPlano();
  const out = espectadorAprova(fixture.dir, { comentarios: ['a abertura mostra o arquivo cedo'] });
  assert.deepEqual(out, {
    recorded: true,
    projeto: PROJETO,
    video: VIDEO,
    critico: ESPECTADOR,
    etapa: 'plano',
    veredito: 'aprovado',
    motivos: [],
    comentarios: ['a abertura mostra o arquivo cedo'],
    semAssistir: false,
    rejeicoesSeguidas: 0,
    escalado: false,
    cedeu: false,
    pontoEmAberto: [],
    proximo: 'aprovar',
    status: 'Planejamento',
    gate: null,
    turnosInternos: 1,
    tokensInternos: CUSTO_DO_ESPECTADOR.tokens,
    segundosInternos: CUSTO_DO_ESPECTADOR.segundos,
  });
  assert.deepEqual(turnosDoPlano(fixture).map((turn) => [turn.critico, turn.etapa, turn.veredito]), [[ESPECTADOR, 'plano', 'aprovado']]);
});

test('a verdict with a code outside the closed list is refused and nothing is recorded', () => {
  const fixture = videoComPlano();
  const antes = documento(fixture.dir);
  const withCode = ['tedioso', 'sem-gancho', 'Trecho-Parado', ''].map((codigo) => motivo(codigo));
  const withoutCode = { cena: 3, motivo: 'a cena fica parada' };
  for (const reason of [...withCode, withoutCode]) {
    const out = espectadorReprova(fixture.dir, [reason]);
    assert.equal(out.recorded, false, JSON.stringify(reason));
    assert.equal(out.reason, 'invalid-turn', JSON.stringify(reason));
    assert.match(out.message, /trecho-parado, promessa-atrasada, repeticao, sem-valor/);
    assert.match(out.message, /comentarios/);
  }
  nothingRecorded(fixture, antes);
});

test('a rejection with no scene is refused, and so is one about a scene the Plano does not have', () => {
  const fixture = videoComPlano();
  const antes = documento(fixture.dir);
  const cenas = planoOf(fixture).cenas.length;
  for (const cena of [undefined, null, 0, -1, 2.5, '3', cenas + 1]) {
    const out = espectadorReprova(fixture.dir, [{ codigo: 'trecho-parado', cena, motivo: 'parado' }]);
    assert.equal(out.recorded, false, String(cena));
    assert.equal(out.reason, 'invalid-turn', String(cena));
    assert.match(out.message, /cena/);
  }
  nothingRecorded(fixture, antes);
});

test('a rejection needs its reasons, each with its text, and an approval carries none', () => {
  const fixture = videoComPlano();
  const antes = documento(fixture.dir);
  const refusals = [
    turnoDoEspectador('reprovado', []),
    turnoDoEspectador('reprovado', [{ codigo: 'sem-valor', cena: 2 }]),
    turnoDoEspectador('reprovado', [{ codigo: 'sem-valor', cena: 2, motivo: '  ' }]),
    turnoDoEspectador('reprovado', ['trecho-parado: cena 3']),
    turnoDoEspectador('aprovado', [motivo()]),
    turnoDoEspectador('duvidas', [motivo()]),
    turnoDoEspectador('reprovado', [motivo()], { comentarios: 'solto' }),
    turnoDoEspectador('aprovado', [], { semAssistir: 'sim' }),
  ];
  for (const text of refusals) {
    const out = registrarDoEspectador(fixture.dir, text);
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], text);
  }
  nothingRecorded(fixture, antes);
});

test('the turn names the stage, and takes no input of another name', () => {
  const fixture = videoComPlano();
  const antes = documento(fixture.dir);
  const base = { critico: ESPECTADOR, veredito: 'aprovado', motivos: [], custo: CUSTO_DO_ESPECTADOR };
  for (const input of [base, { ...base, etapa: 'render' }, { ...base, etapa: 'plano', opiniao: 'x' }, { ...base, etapa: 'plano', custo: { tokens: -1, segundos: 3 } }]) {
    const out = registrarDoEspectador(fixture.dir, JSON.stringify(input));
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], JSON.stringify(input));
  }
  nothingRecorded(fixture, antes);
});

test('each of the four codes rejects, and the reason is kept with its scene', () => {
  for (const codigo of CODIGOS_DO_ESPECTADOR) {
    const fixture = videoComPlano();
    const reason = motivo(codigo, 4, `texto de ${codigo}`);
    const out = espectadorReprova(fixture.dir, [reason]);
    assert.deepEqual([out.recorded, out.veredito, out.motivos, out.proximo], [true, 'reprovado', [reason], 'corrigir'], codigo);
    assert.deepEqual(turnosDoPlano(fixture).at(-1).motivos, [reason]);
  }
});

test('the first rejection blocks the approval of the Plano, which stays in Planejamento', () => {
  const fixture = videoComPlano();
  const rejected = espectadorReprova(fixture.dir, [motivo('promessa-atrasada', 5, 'a promessa só aparece aos 40 segundos')]);
  assert.deepEqual([rejected.rejeicoesSeguidas, rejected.cedeu, rejected.proximo, rejected.pontoEmAberto], [1, false, 'corrigir', []]);

  const refused = aprovarPlanoDe(fixture);
  assert.deepEqual(refused, {
    approved: false,
    reason: 'verdict-rejected',
    projeto: PROJETO,
    video: VIDEO,
    critico: ESPECTADOR,
    motivos: ['promessa-atrasada (cena 5): a promessa só aparece aos 40 segundos'],
  });
  assert.equal(statusDoPlano(fixture), 'Planejamento');
  assert.equal(planoOf(fixture).aprovadoEm, null);
});

test('a verdict on an older Plano no longer approves, whatever it said', () => {
  const approved = videoComPlano();
  espectadorAprova(approved.dir);
  changePlano(approved, (plano) => { plano.cenas[1].visual = 'outra fotografia de arquivo'; });
  assert.deepEqual(aprovarPlanoDe(approved), {
    approved: false, reason: 'verdict-outdated', projeto: PROJETO, video: VIDEO, critico: ESPECTADOR, mudou: ['plano'],
  });

  const rejected = videoComPlano();
  espectadorReprova(rejected.dir);
  changePlano(rejected, (plano) => { plano.cenas[1].visual = 'outra fotografia de arquivo'; });
  assert.equal(aprovarPlanoDe(rejected).reason, 'verdict-outdated');
  assert.equal(statusDoPlano(rejected), 'Planejamento');
});

test('only the shot list is judged: a change of the Quadros or the stamps leaves the verdict current', () => {
  const fixture = videoComPlano();
  espectadorAprova(fixture.dir);
  changePlano(fixture, (plano) => { plano.quadros[0].rotulo = 'A — outra abertura'; plano.tempoEstimadoMin = 120; });
  const approved = aprovarPlanoDe(fixture);
  assert.equal(approved.approved, true, JSON.stringify(approved));
});

test('a verdict on the current Plano lets it be approved, with an empty open point', () => {
  const fixture = videoComPlano();
  espectadorAprova(fixture.dir);
  const approved = aprovarPlanoDe(fixture);
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.deepEqual([approved.status, approved.pontoEmAberto], ['Construção', []]);
});

test('its second rejection in a row yields: the Plano goes on with the open point in the answer and in the record', () => {
  assert.equal(CRITICO_DO_ESPECTADOR_MAX_REJEICOES, 2);
  const fixture = videoComPlano();
  const first = espectadorReprova(fixture.dir, [motivo('trecho-parado', 3)]);
  assert.deepEqual([first.rejeicoesSeguidas, first.cedeu, first.proximo], [1, false, 'corrigir']);
  changePlano(fixture, (plano) => { plano.cenas[2].visual = 'mapa animado'; });

  const second = espectadorReprova(fixture.dir, [motivo('repeticao', 6, 'as cenas 6 e 7 mostram a mesma fotografia')]);
  assert.deepEqual(
    [second.rejeicoesSeguidas, second.escalado, second.cedeu, second.proximo, second.pontoEmAberto],
    [2, false, true, 'seguir', ['repeticao (cena 6): as cenas 6 e 7 mostram a mesma fotografia']],
  );
  const turn = turnosDoPlano(fixture).at(-1);
  assert.deepEqual([turn.cedeu, turn.motivos], [true, [motivo('repeticao', 6, 'as cenas 6 e 7 mostram a mesma fotografia')]]);

  const approved = aprovarPlanoDe(fixture);
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.deepEqual(approved.pontoEmAberto, ['repeticao (cena 6): as cenas 6 e 7 mostram a mesma fotografia']);
  assert.equal(statusDoPlano(fixture), 'Construção');
});

test('once it yielded, a later rejection is a comment, and a Plano changed after the yield needs it to judge again', () => {
  const fixture = videoComPlano();
  espectadorReprova(fixture.dir);
  espectadorReprova(fixture.dir);
  const third = espectadorReprova(fixture.dir, [motivo('sem-valor', 2, 'nada a levar daqui')]);
  assert.deepEqual([third.rejeicoesSeguidas, third.cedeu, third.proximo], [3, true, 'seguir']);

  changePlano(fixture, (plano) => { plano.cenas[0].visual = 'a mesma cena, de outro ângulo'; });
  assert.equal(aprovarPlanoDe(fixture).reason, 'verdict-outdated');
  assert.equal(espectadorAprova(fixture.dir).proximo, 'aprovar');
  const approved = aprovarPlanoDe(fixture);
  assert.deepEqual([approved.approved, approved.pontoEmAberto], [true, []]);
});

test('an approval starts the count again', () => {
  const fixture = videoComPlano();
  espectadorReprova(fixture.dir);
  assert.equal(espectadorAprova(fixture.dir).rejeicoesSeguidas, 0);
  const again = espectadorReprova(fixture.dir);
  assert.deepEqual([again.rejeicoesSeguidas, again.cedeu, again.proximo], [1, false, 'corrigir']);
  assert.equal(aprovarPlanoDe(fixture).reason, 'verdict-rejected');
});

test('a verdict marked sem assistir never blocks, whatever it says, and moves no count', () => {
  const fixture = videoComPlano();
  const advice = espectadorReprova(fixture.dir, [motivo('sem-valor', 4)], { semAssistir: true });
  assert.deepEqual(
    [advice.recorded, advice.semAssistir, advice.rejeicoesSeguidas, advice.escalado, advice.cedeu, advice.proximo, advice.pontoEmAberto],
    [true, true, 0, false, false, 'seguir', []],
  );
  espectadorReprova(fixture.dir, [motivo('sem-valor', 4)], { semAssistir: true });
  const approved = aprovarPlanoDe(fixture);
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.deepEqual(approved.pontoEmAberto, []);
  assert.deepEqual(turnosDoPlano(fixture).map((turn) => [turn.semAssistir, turn.rejeicoesSeguidas, turn.cedeu]), [[true, 0, false], [true, 0, false]]);
});

test('advice never counts toward the yield, and never undoes a rejection of the Crítico that watched', () => {
  const fixture = videoComPlano();
  espectadorReprova(fixture.dir);
  const advice = espectadorAprova(fixture.dir, { semAssistir: true });
  assert.deepEqual([advice.rejeicoesSeguidas, advice.proximo], [1, 'corrigir']);
  assert.equal(aprovarPlanoDe(fixture).reason, 'verdict-rejected');
  const second = espectadorReprova(fixture.dir);
  assert.deepEqual([second.rejeicoesSeguidas, second.cedeu], [2, true]);
});

test('advice on the Plano as it stands lets it go on after the Plano changed since a verdict that watched', () => {
  const fixture = videoComPlano();
  espectadorAprova(fixture.dir);
  changePlano(fixture, (plano) => { plano.cenas[3].visual = 'um mapa antigo'; });
  assert.equal(aprovarPlanoDe(fixture).reason, 'verdict-outdated');
  espectadorReprova(fixture.dir, [motivo('sem-valor', 4)], { semAssistir: true });
  assert.equal(aprovarPlanoDe(fixture).approved, true);
});

test('a shot list changed after a verdict that watched needs a new judgment, though advice on the older shot list followed it', () => {
  const watchers = [(dir) => espectadorAprova(dir), (dir) => espectadorReprova(dir)];
  for (const watched of watchers) {
    const fixture = videoComPlano();
    watched(fixture.dir);
    espectadorAprova(fixture.dir, { semAssistir: true });
    changePlano(fixture, (plano) => { plano.cenas[3].visual = 'um mapa antigo'; });
    assert.equal(aprovarPlanoDe(fixture).reason, 'verdict-outdated');
    assert.equal(statusDoPlano(fixture), 'Planejamento');
  }
});

test('advice alone on an older shot list lets a Vídeo from before the Aposta go on, and does not let one with an Aposta', () => {
  const before = videoComPlano();
  espectadorReprova(before.dir, [motivo()], { semAssistir: true });
  changePlano(before, (plano) => { plano.cenas[3].visual = 'um mapa antigo'; });
  assert.equal(aprovarPlanoDe(before).approved, true);

  const withAposta = videoComPlano({ comAposta: true });
  espectadorAprova(withAposta.dir, { semAssistir: true });
  changePlano(withAposta, (plano) => { plano.cenas[3].visual = 'um mapa antigo'; });
  assert.equal(aprovarPlanoDe(withAposta).reason, 'verdict-outdated');
});

test('its count never moves another Crítico\'s, and theirs never move its own', () => {
  const fixture = videoComPlano();
  fs.writeFileSync(path.join(folderOf(fixture.dir), 'roteiro.md'), ROTEIRO);
  fs.writeFileSync(dossieFile(fixture.dir), JSON.stringify(DOSSIE));

  assert.equal(verificador(fixture.dir, 'reprovado', MOTIVOS_DO_FATO).rejeicoesSeguidas, 1);
  assert.equal(critico(fixture.dir, 'reprovado', [SEM_GANCHO]).rejeicoesSeguidas, 1);
  assert.equal(espectadorReprova(fixture.dir).rejeicoesSeguidas, 1);
  assert.equal(espectadorReprova(fixture.dir).rejeicoesSeguidas, 2);
  assert.equal(verificador(fixture.dir, 'reprovado', MOTIVOS_DO_FATO).rejeicoesSeguidas, 2);
  const roteiro = critico(fixture.dir, 'reprovado', [SEM_GANCHO]);
  assert.deepEqual([roteiro.rejeicoesSeguidas, roteiro.cedeu], [2, true]);
  assert.equal(espectadorAprova(fixture.dir).rejeicoesSeguidas, 0);
  assert.equal(verificador(fixture.dir, 'reprovado', MOTIVOS_DO_FATO).rejeicoesSeguidas, 3);

  const script = JSON.parse(fs.readFileSync(path.join(folderOf(fixture.dir), 'roteiro-vereditos.json'), 'utf8')).turnos;
  assert.deepEqual([...new Set(script.map((turn) => turn.critico))].sort(), [CRITICO_DE_ROTEIRO, VERIFICADOR]);
  assert.deepEqual(new Set(turnosDoPlano(fixture).map((turn) => turn.critico)), new Set([ESPECTADOR]));
});

test('a Vídeo already past the Plano is not asked for a verdict', () => {
  const fixture = videoComPlano({ status: 'Construção' });
  const antes = documento(fixture.dir);
  const out = espectadorAprova(fixture.dir);
  assert.deepEqual(out, { recorded: false, reason: 'not-planejamento', projeto: PROJETO, video: VIDEO, status: 'Construção' });
  nothingRecorded(fixture, antes);
});

test('a Vídeo that has no Plano yet, or is not a long Narrado Vídeo, is not asked for a verdict', () => {
  const sem = videoComPlano();
  fs.rmSync(path.join(sem.video, 'plano.json'));
  assert.deepEqual(espectadorAprova(sem.dir), { recorded: false, reason: 'no-plano', projeto: PROJETO, video: VIDEO });

  const curto = videoComPlano();
  markAsShort(curto);
  assert.deepEqual(espectadorAprova(curto.dir), { recorded: false, reason: 'short-video', projeto: PROJETO, video: VIDEO });

  assert.equal(registrarDoEspectador(sem.dir, turnoDoEspectador('aprovado'), 'Não existe').reason, 'unknown-video');
});

test('the turn\'s cost is added to the Vídeo\'s counters, and every verdict counts, advice included', () => {
  const fixture = videoComPlano();
  espectadorReprova(fixture.dir, [motivo()], { custo: { tokens: 1200, segundos: 30 } });
  const advice = espectadorAprova(fixture.dir, { semAssistir: true, custo: { tokens: 800, segundos: 12 } });
  assert.deepEqual([advice.turnosInternos, advice.tokensInternos, advice.segundosInternos], [2, 2000, 42]);
  assert.match(documento(fixture.dir), /turnosInternos: 2/);
});

test('a damaged record is refused, by the command and by the approval, and never rewritten or erased', () => {
  const fixture = videoComPlano();
  espectadorReprova(fixture.dir);
  const file = registroDoPlano(fixture);
  fs.writeFileSync(file, '{"turnos": "not a list"}');

  const recorded = espectadorAprova(fixture.dir);
  assert.deepEqual([recorded.recorded, recorded.reason], [false, 'invalid-turns']);
  const approved = aprovarPlanoDe(fixture);
  assert.deepEqual([approved.approved, approved.reason], [false, 'invalid-turns']);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"turnos": "not a list"}');
});

test('earlier turns are never erased: each verdict adds to the record', () => {
  const fixture = videoComPlano();
  espectadorReprova(fixture.dir, [motivo('trecho-parado', 3)]);
  const before = turnosDoPlano(fixture);
  espectadorAprova(fixture.dir);
  assert.deepEqual(turnosDoPlano(fixture).slice(0, 1), before);
  assert.equal(turnosDoPlano(fixture).length, 2);
});

test('a Vídeo with an Aposta needs a verdict on its Plano, one from before the Aposta reads as before', () => {
  const withAposta = videoComPlano({ comAposta: true });
  assert.deepEqual(aprovarPlanoDe(withAposta), {
    approved: false, reason: 'no-verdict', projeto: PROJETO, video: VIDEO, critico: ESPECTADOR,
  });
  espectadorAprova(withAposta.dir);
  assert.equal(aprovarPlanoDe(withAposta).approved, true);

  const before = videoComPlano();
  assert.equal(aprovarPlanoDe(before).approved, true);
});

test('the Plano of a Short is not held by this Crítico', () => {
  const curto = videoComPlano({ comAposta: true });
  markAsShort(curto);
  withShots(curto, SHORT_SHOTS);
  const approved = aprovarPlanoDe(curto);
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.equal('pontoEmAberto' in approved, false);
});

test('at two Gates, the verdict is asked for the Plano and not again for the Quadros', () => {
  const fixture = videoComPlano({ kit: { canal: { template: { planosPorMinuto: 9, loudnessLufs: -16 } } }, comAposta: true });
  assert.equal(aprovarPlanoDe(fixture, 'plano').reason, 'no-verdict');
  espectadorReprova(fixture.dir);
  assert.equal(aprovarPlanoDe(fixture, 'plano').reason, 'verdict-rejected');
  espectadorAprova(fixture.dir);
  const plano = aprovarPlanoDe(fixture, 'plano');
  assert.deepEqual([plano.approved, plano.pontoEmAberto], [true, []]);
  const quadros = aprovarPlanoDe(fixture, 'quadros');
  assert.equal(quadros.approved, true, JSON.stringify(quadros));
  assert.equal('pontoEmAberto' in quadros, false);
});

test('under alta the open point is in the list of automatic decisions that estado reports', () => {
  const fixture = videoComPlano({ comAposta: true });
  comAutonomiaDe(fixture.dir, 'alta');
  espectadorReprova(fixture.dir, [motivo('sem-valor', 5, 'a cena 5 não ensina nada')]);
  assert.equal(run('aprovar-automatico', fixture.dir, PROJETO, VIDEO, 'plano-e-quadros').out.reason, 'verdict-rejected');
  espectadorReprova(fixture.dir, [motivo('sem-valor', 5, 'a cena 5 não ensina nada')]);

  const approved = run('aprovar-automatico', fixture.dir, PROJETO, VIDEO, 'plano-e-quadros').out;
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.deepEqual(approved.pontoEmAberto, ['sem-valor (cena 5): a cena 5 não ensina nada']);
  const { aprovacoesAutomaticas } = run('estado', fixture.dir).out.projetos[0].videos[0];
  assert.deepEqual(
    aprovacoesAutomaticas.map((entry) => [entry.gate, entry.autonomia, entry.pontoEmAberto]),
    [['plano-e-quadros', 'alta', ['sem-valor (cena 5): a cena 5 não ensina nada']]],
  );
});
