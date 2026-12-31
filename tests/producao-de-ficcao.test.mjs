// A Ficção Vídeo from its approved script to its last paid shot: what has to be closed first, what one
// yes of hers covers, and what each paid take leaves for the next.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, projetoDir, run,
} from './support/narrado.mjs';
import {
  PROJETO, SERIE, VIDEO, ficcaoAprovada, ok, roteiro, videoDir, videoEmRoteiro, writeScript,
} from './support/ficcao.mjs';
import {
  GERACAO, PLANOS, aprovar, aprovarGasto, avaliar, gastar, gravar, ler, noProjeto, parecer, prontidao, prontoParaGerar, roteiroAprovado, situacaoDe, trilhaPronta,
} from './support/producao.mjs';
import { finalTakeOf, ledgerOf } from '../plugin/estudio/scripts/lib/tomadas.mjs';

after(cleanup);

const TODOS = ['plano:P001', 'plano:P002', 'plano:P003'];

test('nothing is ready after the script alone, and every line says what is missing', () => {
  const dir = roteiroAprovado();
  const { pronto, itens, estimativa } = prontidao(dir);
  assert.equal(pronto, false);
  assert.deepEqual(itens.map(({ item }) => item), ['roteiro', 'fichas', 'continuidade', 'vozes', 'falas', 'trilha', 'trilha-do-video', 'esboco', 'geracao', 'decupagem', 'parecer']);
  assert.deepEqual(itens.filter(({ situacao }) => situacao === 'pronto').map(({ item }) => item), ['roteiro']);
  for (const { item, faltas } of itens.slice(1)) assert.ok(faltas.length > 0, item);
  assert.equal(estimativa.total, 0);
  assert.deepEqual(aprovarGasto(dir, { alvos: ['plano:P001'], estimado: 10 }, VIDEO).reason, 'unknown-target');
});

test('with everything closed the Vídeo is ready, and the first shot is cleared, judged and accepted', () => {
  const dir = prontoParaGerar();
  const { pronto, itens, estimativa, tomadas } = prontidao(dir);
  assert.equal(pronto, true, JSON.stringify(itens.filter(({ faltas }) => faltas.length > 0)));
  // 5 s and 5 s, and the 2 s shot is made and charged as the 4 s the model gives at least.
  assert.deepEqual(estimativa, { moeda: 'creditos', total: 70, semPreco: [], porPlano: { P001: 25, P002: 25, P003: 20 } });
  assert.deepEqual(tomadas, { planos: 3, aceitos: 0, faltam: ['P001', 'P002', 'P003'], gasto: 0 });

  assert.equal(aprovarGasto(dir, { alvos: TODOS, estimado: 60 }, VIDEO).reason, 'below-estimate');
  assert.equal(aprovarGasto(dir, { alvos: TODOS, estimado: 70, palavrasDela: ' ' }, VIDEO).reason, 'invalid-input');
  const sim = aprovarGasto(dir, { alvos: ['plano:P001', 'plano:P002'], estimado: 50 }, VIDEO);
  assert.equal(sim.approved, true, JSON.stringify(sim));
  assert.equal(sim.limite, 60);

  const arquivo = `videos/${VIDEO}/gerados/P001_1.mp4`;
  assert.equal(gastar(dir, { aprovacao: sim.aprovacao, alvo: 'plano:P003', arquivo, valor: 20 }).reason, 'not-covered');
  const tomada = gastar(dir, { aprovacao: sim.aprovacao, alvo: 'plano:P001', arquivo, valor: 25, saldo: 400 });
  assert.equal(tomada.authorized, true, JSON.stringify(tomada));
  assert.equal(tomada.pedido.modelo, 'v-pro');
  assert.equal(tomada.pedido.pedido, PLANOS.P001.pedido);
  assert.equal(gastar(dir, { aprovacao: sim.aprovacao, alvo: 'plano:P001', arquivo: `videos/${VIDEO}/gerados/P001_2.mp4`, valor: 25 }).reason, 'take-not-judged');

  assert.equal(avaliar(dir, { tomada: tomada.tomada, veredito: 'aceita', cobrado: 25 }).reason, 'no-file');
  noProjeto(dir, arquivo);
  assert.equal(avaliar(dir, { tomada: tomada.tomada, veredito: 'aceita', cobrado: 25 }).reason, 'not-reviewed');
  ok(parecer(dir, { olhar: 'tomada', alvo: tomada.tomada }), 'registered');
  assert.equal(avaliar(dir, { tomada: tomada.tomada, veredito: 'aceita', cobrado: 25 }).judged, true);
  assert.equal(gastar(dir, { aprovacao: sim.aprovacao, alvo: 'plano:P001', arquivo: `videos/${VIDEO}/gerados/P001_2.mp4`, valor: 25 }).reason, 'already-accepted');
  assert.deepEqual(prontidao(dir).tomadas, { planos: 3, aceitos: 1, faltam: ['P002', 'P003'], gasto: 25 });
  assert.deepEqual(run('gastos', dir, PROJETO).out.total, { creditos: 25, dolares: 0 });
});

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

test('a change to what she approved asks for her again, and stops the money', () => {
  const dir = prontoParaGerar();
  const { aprovacao } = aprovarGasto(dir, { alvos: TODOS, estimado: 70 }, VIDEO);
  ok(gravar(dir, 'decupagem', { planos: { P002: { acao: 'o bicho se esconde' } } }, VIDEO), 'saved');
  assert.equal(situacaoDe(dir, 'decupagem'), 'desatualizado');
  assert.equal(situacaoDe(dir, 'parecer'), 'desatualizado');
  const parado = gastar(dir, { aprovacao, alvo: 'plano:P001', arquivo: `videos/${VIDEO}/gerados/P001_1.mp4`, valor: 25 });
  assert.equal(parado.reason, 'not-ready');
  assert.match(parado.faltas[0], /P002: changed after she approved it/);
  ok(aprovar(dir, 'decupagem', ['P002'], VIDEO), 'approved');
  ok(parecer(dir, { olhar: 'prontidao', alvo: 'tudo' }, VIDEO), 'registered');
  assert.equal(prontidao(dir).pronto, true);

  const script = JSON.parse(fs.readFileSync(path.join(videoDir(dir), 'roteiro-de-ficcao.json'), 'utf8'));
  script.cenas[1].imagem = 'O bicho dorme';
  writeScript(dir, script);
  for (const item of ['roteiro', 'esboco', 'decupagem']) assert.equal(situacaoDe(dir, item), 'desatualizado', item);
});

test('the shot list names every gap, a shot too long for its model and a line no shot carries', () => {
  const dir = prontoParaGerar();
  const errado = run('gravar-registro', dir, PROJETO, 'decupagem', JSON.stringify({ planos: { P009: { inicio: 0, fim: 9, papel: 'principal', cena: 'C09', personagens: ['Ninguém'] } } }), VIDEO).out;
  assert.equal(errado.reason, 'invalid');
  assert.deepEqual(errado.errors, [
    'planos.P009 lasts 9 s and principal makes at most 8 s: split it',
    'planos.P009.personagens names "Ninguém", who has no character sheet',
    'planos.P009.cena C09 is not a scene of the script',
  ]);
  ok(gravar(dir, 'decupagem', { planos: { P001: { falas: [] }, P002: null } }, VIDEO), 'saved');
  const { itens } = ler(dir, 'decupagem', VIDEO);
  assert.deepEqual(itens[0], { item: 'sequencia', abertos: ['nothing from 5 to 10 s', 'F01 is said on screen and no shot carries it'], situacao: 'desatualizado' });
  assert.deepEqual(aprovar(dir, 'decupagem', 'todos', VIDEO).out.reason, 'open-fields');
});

test('music is asked for only after its request was judged, and never by naming someone', () => {
  const dir = roteiroAprovado();
  trilhaPronta(dir);
  const outra = { funcao: 'a fuga', bpm: 120, tom: 'A minor', duracaoSeg: 20, instrumentos: ['flauta'], energia: 'alta', voz: 'instrumental', pedido: 'Fast flute, 120 BPM, in A minor, instrumental only.' };
  assert.match(gravar(dir, 'trilha', { temas: { farol: { versoes: { fuga: { ...outra, pedido: 'A chase in the style of a famous composer' } } } } }).out.errors[0], /names someone to imitate/);
  assert.match(gravar(dir, 'trilha', { temas: { farol: { versoes: { fuga: { medidas: { bpm: 120 } } } } } }).out.message, /medir-musica only/);
  ok(gravar(dir, 'trilha', { temas: { farol: { versoes: { fuga: outra } } } }), 'saved');
  const sim = aprovarGasto(dir, { para: 'a música da fuga', alvos: ['tema:farol/fuga'], estimado: 10 });
  const pedir = () => gastar(dir, { aprovacao: sim.aprovacao, alvo: 'tema:farol/fuga', arquivo: 'trilha/farol-fuga_1.mp3', valor: 10 });
  assert.deepEqual(pedir().faltas, ['the Crítico de ficção has not approved this request as it is now']);
  assert.equal(parecer(dir, { olhar: 'trilha', alvo: 'farol/fuga', veredito: 'reprovado', motivos: ['o tema não aparece'] }).out.reason, 'invalid-input');
  assert.equal(parecer(dir, { olhar: 'trilha', alvo: 'farol/fuga', veredito: 'reprovado', motivos: ['tema-irreconhecivel: "Fast flute" never states the three notes'] }).out.proximo, 'corrigir');
  ok(gravar(dir, 'trilha', { temas: { farol: { versoes: { fuga: { pedido: 'Fast flute states three rising notes, 120 BPM, in A minor, instrumental only.' } } } } }), 'saved');
  ok(parecer(dir, { olhar: 'trilha', alvo: 'farol/fuga' }), 'registered');
  const { authorized, pedido } = pedir();
  assert.equal(authorized, true);
  assert.equal(pedido.modelo, 'm2');
  assert.equal(pedido.bpm, 120);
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

test('three rejections in a row take the matter to her', () => {
  const dir = ficcaoAprovada();
  ok(gravar(dir, 'ideias', { ideias: { I01: { titulo: 'A onda parada', premissa: 'uma onda não quebra' } } }), 'saved');
  const reprovar = () => parecer(dir, { olhar: 'tema', alvo: 'I01', veredito: 'reprovado', motivos: ['sem-conflito: nobody wants anything'] }).out;
  assert.deepEqual([reprovar(), reprovar(), reprovar()].map(({ proximo }) => proximo), ['corrigir', 'corrigir', 'escalar']);
  assert.equal(parecer(dir, { olhar: 'tema', alvo: 'I99' }).out.reason, 'unknown-target');
  assert.match(gravar(dir, 'ideias', { ideias: { I01: { situacao: 'escolhida' } } }).out.errors[0], /only in her own words/);
});

test('an idea that repeats one of the last two episodes is pointed out', () => {
  const dir = prontoParaGerar();
  const tracos = { adversario: 'O mar', lugar: 'o farol', meio: 'o rádio', virada: 'outra', sentimento: 'riso' };
  const { avisos } = ok(gravar(dir, 'ideias', { ideias: { I02: { titulo: 'De novo', serie: 'Vigia do Farol', tracos } } }), 'saved');
  assert.deepEqual(avisos, [{ code: 'repeats-episode', ideia: 'I02', episodio: 'E01', iguais: ['adversario', 'lugar', 'meio'] }]);
});

test('a Vídeo with every shot accepted holds nothing else back, and one with a shot missing is the next step', () => {
  const dir = prontoParaGerar();
  ok(run('registrar-video', dir, PROJETO, VIDEO, '{"status":"Geração"}'), 'recorded');
  const { aprovacao } = aprovarGasto(dir, { alvos: TODOS, estimado: 70 }, VIDEO);
  assert.deepEqual(run('estado', dir).out.nextStep, { action: 'continuar-video', projeto: PROJETO, video: VIDEO, status: 'Geração' });
  for (const [index, alvo] of TODOS.entries()) {
    const arquivo = `videos/${VIDEO}/gerados/P00${index + 1}_1.mp4`;
    const { tomada } = gastar(dir, { aprovacao, alvo, arquivo, valor: 20 });
    noProjeto(dir, arquivo);
    ok(parecer(dir, { olhar: 'tomada', alvo: tomada }), 'registered');
    assert.equal(avaliar(dir, { tomada, veredito: 'aceita', cobrado: 20 }).judged, true);
  }
  const estado = run('estado', dir).out;
  assert.deepEqual(estado.projetos[0].videos[0].tomadas, { planos: 3, aceitos: 3 });
  assert.deepEqual(estado.nextStep, { action: 'novo-video' });
});

test('the take she accepted is lifted under its own yes, and the lifted file stands for the shot until that take is refused', () => {
  const dir = prontoParaGerar();
  const file = (name) => `videos/${VIDEO}/gerados/${name}.mp4`;
  const sim = aprovarGasto(dir, { alvos: ['plano:P001', 'acabamento:P001'], estimado: 30 }, VIDEO).aprovacao;
  const pedir = (extra) => gastar(dir, { aprovacao: sim, alvo: 'acabamento:P001', arquivo: file('P001_1_final'), valor: 2, papel: 'final', ...extra });
  const aceitar = (tomada, relative, extra = {}) => {
    noProjeto(dir, relative);
    ok(parecer(dir, { olhar: 'tomada', alvo: tomada }), 'registered');
    return avaliar(dir, { tomada, veredito: 'aceita', cobrado: 2, ...extra });
  };
  assert.equal(pedir().reason, 'invalid-input');
  ok(gravar(dir, 'geracao', { papeis: { final: { faz: 'acabamento', modelo: 'subir', quando: 'a tomada aceita', preco: 0.4, unidade: 'segundo', conferidoEm: '2026-12-31', parametros: { resolution: '1080p' } } } }), 'saved');
  assert.deepEqual(pedir().faltas, ['final of geracao.json is not approved']);
  ok(aprovar(dir, 'geracao', ['papel:final']), 'approved');
  assert.deepEqual(pedir().faltas, ['P001 has no accepted take to lift']);

  const tomada = gastar(dir, { aprovacao: sim, alvo: 'plano:P001', arquivo: file('P001_1'), valor: 25 });
  assert.equal(aceitar(tomada.tomada, file('P001_1'), { idNoServico: 'job-7' }).judged, true);
  const final = pedir();
  assert.deepEqual(final.pedido, { modelo: 'subir', papel: 'final', parametros: { resolution: '1080p' }, de: { tomada: tomada.tomada, arquivo: file('P001_1'), idNoServico: 'job-7' } });
  assert.equal(final.original.pedido, PLANOS.P001.pedido);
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

test('the words of a request that waste a take are pointed out before it is paid for', () => {
  const dir = prontoParaGerar();
  const { prefixo } = GERACAO.estilo;
  const avisosDe = (pedido) => {
    const saved = gravar(dir, 'decupagem', { planos: { P002: { pedido } } }, VIDEO);
    ok(saved, 'saved');
    return saved.out.avisos.filter(({ plano, code }) => plano === 'P002' && code !== 'short-shot');
  };
  assert.deepEqual(avisosDe(`${prefixo} @Image1 defines Garoa. She looks at the sea; the camera moves slowly in. No text.`), []);
  assert.deepEqual(avisosDe('An epic drone shot of Garoa, who never looks at the camera').map(({ code, achado }) => [code, achado]), [
    ['style-not-first', undefined],
    ['picture-without-a-job', undefined],
    ['names-camera-gear', 'drone'],
    ['eyes-on-camera', 'looks at the camera'],
    ['empty-praise', 'epic'],
    ['text-not-forbidden', undefined],
  ]);
});

test('a ledger that cannot be read is reported and never written over', () => {
  const dir = prontoParaGerar();
  const file = path.join(projetoDir(dir, PROJETO), 'gastos.json');
  fs.writeFileSync(file, '{"aprovacoes":');
  assert.equal(aprovarGasto(dir, { alvos: ['teste:luz'], estimado: 5 }).reason, 'damaged');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"aprovacoes":');
  assert.match(run('estado', dir).out.errors[0].file, /gastos\.json$/);
});

test('the other kinds have none of these records', () => {
  const dir = canalAprovado();
  const [{ id }] = run('estado', dir).out.projetos;
  assert.equal(run('registro', dir, id, 'ideias').out.reason, 'not-ficcao');
  assert.equal(run('registro', dir, id, 'trilha').out.reason, 'narrado-makes-no-music');
  assert.equal(run('registro', dir, id, 'geracao').out.reason, 'narrado-makes-no-clips');
  assert.equal(run('aprovar-gasto', dir, id, '{"para":"x","alvos":["teste:x"],"estimado":1,"moeda":"creditos","palavrasDela":"sim"}').out.reason, 'narrado-pays-no-takes');
});

// A map asks for a name (`<…>`): the entry under it is sent with a field nobody accepts, and the refusal
// lists the ones that are.
const UNKNOWN = 'eclipse';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function assertShape(dir, registro, video, forma, at = []) {
  const edit = [...at].reverse().reduce((inner, key) => ({ [key]: inner }), { [UNKNOWN]: 1 });
  const named = Object.keys(forma).some((key) => key.startsWith('<'));
  if (!named) {
    const { errors } = gravar(dir, registro, edit, video).out;
    const listed = errors.map((error) => error.match(new RegExp(`has ${UNKNOWN}, which is not one of: (.*)$`))?.[1]).find(Boolean) ?? assert.fail(`${registro} ${at.join('.')}: ${errors}`);
    const accepted = listed.split(', ').filter((key) => !['schemaVersion', 'propostas', 'aprovacoes'].includes(key));
    assert.deepEqual(Object.keys(forma).sort(), accepted.sort(), `${registro} ${at.join('.')}`);
  }
  for (const [key, value] of Object.entries(forma)) {
    if (isObject(value)) assertShape(dir, registro, video, value, [...at, key.startsWith('<') ? SERIE : key]);
  }
}

test('registro answers the shape of each record, with every field the record accepts and no other', () => {
  const dir = videoEmRoteiro();
  for (const [registro, video] of [['ideias'], ['continuidade'], ['vozes'], ['trilha'], ['geracao'], ['falas', VIDEO], ['trilha-do-video', VIDEO], ['esboco', VIDEO], ['decupagem', VIDEO]]) {
    assertShape(dir, registro, video, ler(dir, registro, video).forma);
  }
});
