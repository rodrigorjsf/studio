// The money of a Ficção Vídeo: what one yes of hers covers, how many tries it pays for, what is sent for
// each take, and the ledger that keeps it all.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  cleanup, projetoDir, run, runAside,
} from './support/narrado.mjs';
import {
  PROJETO, VIDEO, ok,
} from './support/ficcao.mjs';
import {
  TODOS, aprovar, aprovarGasto, avaliar, gastar, gravar, ler, noProjeto, parecer, prontidao, prontoParaGerar, roteiroAprovado,
} from './support/producao.mjs';
import { finalTakeOf, ledgerOf } from '../plugin/estudio/scripts/lib/tomadas.mjs';

after(cleanup);

test('a refused take says what is wrong, the next one what changed, and three refusals or the limit stop it', () => {
  const dir = prontoParaGerar();
  const { aprovacao } = aprovarGasto(dir, { alvos: ['plano:P002'], estimado: 100, tentativas: 4 }, VIDEO);
  const tentar = (n, extra = {}) => gastar(dir, { aprovacao, alvo: 'plano:P002', arquivo: `videos/${VIDEO}/gerados/P002_${n}.mp4`, valor: 25, ...extra });
  const recusar = ({ tomada }) => {
    assert.equal(avaliar(dir, { tomada, veredito: 'recusada', cobrado: 25 }).reason, 'invalid-input');
    assert.equal(avaliar(dir, { tomada, veredito: 'recusada', cobrado: 25, nota: 'o bicho tem cinco patas' }).judged, true);
  };
  recusar(tentar(1));
  assert.equal(tentar(2).reason, 'needs-mudou');
  // A better wording of the request is not a new shot, so her approval still stands.
  ok(gravar(dir, 'decupagem', { planos: { P002: { pedido: 'One action: the grey dog, four legs, runs to the door.' } } }, VIDEO), 'saved');
  const segunda = tentar(2, { mudou: 'o pedido diz quatro patas' });
  assert.equal(segunda.authorized, true, JSON.stringify(segunda));
  assert.equal(segunda.tentativa, 2);
  assert.match(segunda.pedido.pedido, /four legs/);
  recusar(segunda);
  recusar(tentar(3, { mudou: 'outra pose' }));
  assert.equal(tentar(4, { mudou: 'outra luz' }).reason, 'too-many-takes');

  const novo = aprovarGasto(dir, { alvos: ['plano:P002'], estimado: 25 }, VIDEO).aprovacao;
  assert.equal(gastar(dir, { aprovacao: novo, alvo: 'plano:P002', arquivo: `videos/${VIDEO}/gerados/P002_5.mp4`, valor: 31, mudou: 'outro começo' }).reason, 'over-limit');
});

test('a yes pays for the number of tries she was told, even when they cost nothing, and one that never came is not a try', () => {
  const dir = prontoParaGerar();
  const { aprovacao } = aprovarGasto(dir, { para: 'as falas dela', alvos: ['voz:Jurema'], estimado: 0, tentativas: 2 }, VIDEO);
  const falar = (n) => gastar(dir, {
    aprovacao, alvo: 'voz:Jurema/F01', arquivo: `falas/F01_${n}.mp3`, valor: 0, pedido: 'Tem alguém aí?', mudou: 'mais devagar',
  });
  const julgar = ({ tomada }, veredito) => assert.equal(avaliar(dir, { tomada, veredito, cobrado: 0, nota: 'não é ela' }).judged, true);
  julgar(falar(1), 'falhou');
  julgar(falar(2), 'recusada');
  julgar(falar(3), 'recusada');
  const { reason, feitas, tentativas } = falar(4);
  assert.deepEqual({ reason, feitas, tentativas }, { reason: 'no-tries-left', feitas: 2, tentativas: 2 });
  // Another line of hers has its own tries under the same yes.
  assert.equal(gastar(dir, { aprovacao, alvo: 'voz:Jurema', arquivo: 'vozes/jurema_1.mp3', valor: 0, pedido: 'Oi' }).authorized, true);

  const plano = aprovarGasto(dir, { alvos: ['plano:P001'], estimado: 100 }, VIDEO).aprovacao;
  const filmar = (n, valor) => gastar(dir, { aprovacao: plano, alvo: 'plano:P001', arquivo: `videos/${VIDEO}/gerados/P001_${n}.mp4`, valor, mudou: 'outra pose' });
  assert.deepEqual([filmar(1, 0)].map(({ reason: why, noRegistro }) => [why, noRegistro]), [['no-quote', 25]]);
  const paga = filmar(1, 25);
  assert.equal(avaliar(dir, { tomada: paga.tomada, veredito: 'falhou', cobrado: 25, nota: 'nada chegou' }).judged, true);
  assert.equal(filmar(2, 25).reason, 'no-tries-left');
});

test('a shot that goes on from another is approved with it, and starts from the last frame of the take she accepted', () => {
  const dir = prontoParaGerar();
  const ligar = (edit) => gravar(dir, 'decupagem', { planos: { P002: edit } }, VIDEO);
  assert.deepEqual(ligar({ continuaDe: 'P003' }).out.errors, ['planos.P002.continuaDe must be a shot of this list that comes before this one']);
  assert.match(ligar({ continuaDe: 'P001', quadroInicial: 'a.png' }).out.errors[0], /starts from one picture/);
  ok(ligar({ continuaDe: 'P001' }), 'saved');
  ok(aprovar(dir, 'decupagem', ['P002'], VIDEO), 'approved');
  ok(parecer(dir, { olhar: 'prontidao', alvo: 'tudo' }, VIDEO), 'registered');
  const { aprovacao } = aprovarGasto(dir, { alvos: TODOS, estimado: 70 }, VIDEO);
  const pedir = (id) => gastar(dir, { aprovacao, alvo: `plano:${id}`, arquivo: `videos/${VIDEO}/gerados/${id}_1.mp4`, valor: 25 });
  assert.deepEqual(pedir('P002').faltas, ['P001, which this shot goes on from, has no accepted take']);

  const { tomada } = pedir('P001');
  noProjeto(dir, `videos/${VIDEO}/gerados/P001_1.mp4`);
  ok(parecer(dir, { olhar: 'tomada', alvo: tomada }), 'registered');
  assert.equal(avaliar(dir, { tomada, veredito: 'aceita', cobrado: 25 }).judged, true);
  const quadro = `videos/${VIDEO}/gerados/P001_1_ultimo.png`;
  assert.deepEqual(pedir('P002').faltas, [`${quadro}: save there the last frame of ${tomada}`]);
  noProjeto(dir, quadro);
  assert.equal(prontidao(dir).pronto, true);
  const segundo = pedir('P002');
  assert.equal(segundo.authorized, true, JSON.stringify(segundo));
  assert.equal(segundo.pedido.quadroInicial, quadro);
});

test('a command waits for the one that is writing the ledger, and adds to what that one kept', async () => {
  const dir = roteiroAprovado();
  const ledger = path.join(projetoDir(dir, PROJETO), 'gastos.json');
  const pedido = (para) => ({
    para, alvos: ['teste:luz'], estimado: 1, moeda: 'dolares', palavrasDela: 'pode',
  });
  // Another agent is between reading the ledger and writing it back.
  fs.writeFileSync(`${ledger}.trava`, '');
  const waiting = runAside(['aprovar-gasto', dir, PROJETO, JSON.stringify(pedido('o segundo'))]);
  assert.equal(await Promise.race([waiting, delay(1500, 'still waiting')]), 'still waiting');
  fs.writeFileSync(ledger, JSON.stringify({ schemaVersion: 1, aprovacoes: { G001: { ...pedido('o primeiro'), tentativas: 1, em: new Date().toISOString() } }, tomadas: [] }));
  fs.rmSync(`${ledger}.trava`);
  assert.equal((await waiting).aprovacao, 'G002');
  assert.deepEqual(Object.values(ledgerOf(projetoDir(dir, PROJETO)).aprovacoes).map(({ para }) => para), ['o primeiro', 'o segundo']);
  assert.deepEqual(fs.readdirSync(projetoDir(dir, PROJETO)).filter((name) => /trava|parcial/.test(name)), []);
});

test('a lock left behind by a command that was killed is taken over', () => {
  const dir = roteiroAprovado();
  const lock = path.join(projetoDir(dir, PROJETO), 'gastos.json.trava');
  fs.writeFileSync(lock, '');
  fs.utimesSync(lock, new Date(0), new Date(0));
  assert.equal(aprovarGasto(dir, { alvos: ['teste:luz'], estimado: 1 }).approved, true);
  assert.equal(fs.existsSync(lock), false);
});

test('her ceiling holds in the currency she pays in, and one she never set is said', () => {
  const dir = roteiroAprovado();
  const pedir = (extra) => aprovarGasto(dir, { alvos: ['teste:luz'], estimado: 6, moeda: 'dolares', ...extra });
  assert.deepEqual(pedir().avisos, [{ code: 'no-ceiling', moeda: 'dolares' }]);
  const file = path.join(projetoDir(dir, PROJETO), 'kit.json');
  const kit = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...kit, dolares: { porVideo: null, porMes: 10 } }));
  assert.deepEqual(run('estado', dir).out.errors, []);
  assert.equal(pedir().reason, 'over-budget');
  assert.deepEqual(pedir({ estimado: 4 }).avisos, []);
});

test('a yes to the voice of a character covers its sample and each of its lines, and nobody else', () => {
  const dir = prontoParaGerar();
  const { aprovacao, limite } = aprovarGasto(dir, { para: 'as falas dela', alvos: ['voz:Jurema'], estimado: 0 }, VIDEO);
  assert.equal(limite, 0);
  const falar = (alvo, extra = {}) => gastar(dir, {
    aprovacao, alvo, arquivo: `${alvo.replace(/\W/g, '-')}.mp3`, valor: 0, pedido: 'Tem alguém aí?', ...extra,
  });
  const amostra = falar('voz:Jurema');
  assert.equal(amostra.authorized, true, JSON.stringify(amostra));
  assert.equal(amostra.pedido.voz, 'voz-jurema');
  noProjeto(dir, 'voz-Jurema.mp3');
  assert.equal(avaliar(dir, { tomada: amostra.tomada, veredito: 'aceita', cobrado: 0 }).judged, true);
  assert.equal(falar('voz:Jurema').reason, 'already-accepted');
  assert.equal(falar('voz:Jurema/F01', { valor: 1 }).reason, 'over-limit');
  assert.equal(falar('voz:Jurema/F01').authorized, true);
  assert.equal(falar('voz:Jurema/F02').reason, 'unknown-target');
  assert.equal(falar('voz:Voz do rádio/F02').reason, 'not-covered');
  // A line belongs to one Vídeo, and a yes that names none says so.
  const semVideo = aprovarGasto(dir, { para: 'as falas dela', alvos: ['voz:Jurema'], estimado: 0 }).aprovacao;
  const recusada = gastar(dir, { aprovacao: semVideo, alvo: 'voz:Jurema/F01', arquivo: 'falas/F01_9.mp3', valor: 0, pedido: 'Oi' });
  assert.equal(recusada.reason, 'unknown-target');
  assert.match(recusada.message, /of one Vídeo: aprovar-gasto must name it/);
});

test('she hears the candidate voices side by side, and the ones left out change nothing she approved', () => {
  const dir = prontoParaGerar();
  const candidatas = { a: { servico: 'serviço de voz', voz: 'voz-a' }, b: { servico: 'serviço de voz', voz: 'voz-b', parametros: { velocidade: 0.9 } } };
  assert.equal(gravar(dir, 'vozes', { vozes: { Jurema: { candidatas } } }).out.saved, true);
  assert.equal(ler(dir, 'vozes').itens.find(({ item }) => item === 'Jurema').situacao, 'aprovado');
  const { aprovacao } = aprovarGasto(dir, { para: 'ouvir as vozes', alvos: ['voz:Jurema'], estimado: 2, tentativas: 2 });
  const takes = ['a', 'b'].map((name) => gastar(dir, {
    aprovacao, alvo: `voz:Jurema/${name}`, arquivo: `vozes/jurema-${name}.mp3`, valor: 1, pedido: 'Tem alguém aí?',
  }));
  assert.deepEqual(takes.map(({ authorized, pedido }) => [authorized, pedido?.voz]), [[true, 'voz-a'], [true, 'voz-b']], JSON.stringify(takes));
  assert.deepEqual(takes[1].pedido.parametros, { velocidade: 0.9 });
  assert.equal(aprovarGasto(dir, { para: 'outra voz', alvos: ['voz:Jurema/c'], estimado: 1 }).reason, 'unknown-target');
});

test('the take she accepted is lifted under its own yes, and the lifted file stands for the shot until that take is refused', () => {
  const dir = prontoParaGerar();
  const file = (name) => `videos/${VIDEO}/gerados/${name}.mp4`;
  const sim = aprovarGasto(dir, { alvos: ['plano:P001', 'acabamento:P001'], estimado: 54, tentativas: 2 }, VIDEO).aprovacao;
  const pedir = (extra) => gastar(dir, { aprovacao: sim, alvo: 'acabamento:P001', arquivo: file('P001_1_final'), valor: 2, papel: 'final', ...extra });
  const aceitar = (tomada, relative, extra = {}) => {
    noProjeto(dir, relative);
    ok(parecer(dir, { olhar: 'tomada', alvo: tomada }), 'registered');
    return avaliar(dir, { tomada, veredito: 'aceita', cobrado: 2, ...extra });
  };
  assert.equal(pedir().reason, 'invalid-input');
  ok(gravar(dir, 'geracao', { papeis: { final: { faz: 'acabamento', modelo: 'subir', quando: 'a tomada aceita', resolucao: '1080p', preco: 0.4, unidade: 'segundo', conferidoEm: '2026-12-31', parametros: { detail: 'low' } } } }), 'saved');
  assert.deepEqual(pedir().faltas, ['final of geracao.json is not approved']);
  ok(aprovar(dir, 'geracao', ['papel:final']), 'approved');
  assert.deepEqual(pedir().faltas, ['P001 has no accepted take to lift']);

  const tomada = gastar(dir, { aprovacao: sim, alvo: 'plano:P001', arquivo: file('P001_1'), valor: 25 });
  assert.equal(aceitar(tomada.tomada, file('P001_1'), { idNoServico: 'job-7' }).judged, true);
  const final = pedir();
  assert.deepEqual(final.pedido, { modelo: 'subir', papel: 'final', resolucao: '1080p', parametros: { detail: 'low' }, de: { tomada: tomada.tomada, arquivo: file('P001_1'), idNoServico: 'job-7' } });
  assert.deepEqual(final.original, tomada.pedido);
  assert.deepEqual(final.avisos, []);
  noProjeto(dir, file('P001_1_final'));
  assert.equal(avaliar(dir, { tomada: final.tomada, veredito: 'aceita', cobrado: 2 }).reason, 'not-reviewed');
  assert.equal(aceitar(final.tomada, file('P001_1_final')).judged, true);
  assert.equal(pedir({ arquivo: file('P001_2_final') }).reason, 'already-accepted');
  const shown = () => finalTakeOf(ledgerOf(projetoDir(dir, PROJETO)), { id: 'P001', video: VIDEO })?.arquivo ?? null;
  assert.equal(shown(), file('P001_1_final'));

  assert.equal(avaliar(dir, { tomada: tomada.tomada, veredito: 'recusada', cobrado: 25, nota: 'ela mudou de ideia' }).judged, true);
  assert.equal(shown(), null);
  assert.deepEqual(pedir({ arquivo: file('P001_2_final') }).faltas, ['P001 has no accepted take to lift']);
});

test('a ledger that cannot be read is reported and never written over', () => {
  const dir = prontoParaGerar();
  const file = path.join(projetoDir(dir, PROJETO), 'gastos.json');
  fs.writeFileSync(file, '{"aprovacoes":');
  assert.equal(aprovarGasto(dir, { alvos: ['teste:luz'], estimado: 5 }).reason, 'damaged');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"aprovacoes":');
  assert.match(run('estado', dir).out.errors[0].file, /gastos\.json$/);
  for (const broken of ['{"aprovacoes": {}, "tomadas": null}', '{"aprovacoes": [], "tomadas": []}', 'null']) {
    fs.writeFileSync(file, broken);
    const { errors } = run('estado', dir).out;
    assert.deepEqual(errors.map(({ file: at }) => path.posix.basename(at)), ['gastos.json'], broken);
    assert.equal(aprovarGasto(dir, { alvos: ['teste:luz'], estimado: 5 }).reason, 'damaged');
    assert.equal(fs.readFileSync(file, 'utf8'), broken);
  }
});
