// What a Vídeo made of generated clips keeps on disk. `geracao` belongs to the Projeto: the service, which
// model does each job with its limits and its dated price, the words every request starts with and how the
// work is done. `esboco` and `decupagem` belong to one Vídeo: the whole story in time before anything is
// paid for, and the shots, each with its request, its references and what it receives and leaves.
import path from 'node:path';
import { requestNotices } from './avisos-do-pedido.mjs';
import {
  choiceField, insideField, mapField, numberField, onlyKeys, openIn, textField, textListField,
} from './conferencia.mjs';
import { DECUPAGEM, ESBOCO, GERACAO } from './layout.mjs';
import { imitates, usesMusic } from './registros-de-trilha.mjs';
import {
  DAY_MS, isFile, isIsoDate, isLine, isNonNegativeNumber, isObject, nowOf,
} from './valores.mjs';

export const MOEDAS = ['creditos', 'dolares'];
export const ACABAMENTO = 'acabamento';
const FAZ = ['video', 'imagem', ACABAMENTO];
export const UNIDADES = ['segundo', 'peca'];
const PRICE_STALE_DAYS = 30;
const PAPEL_FIELDS = ['faz', 'modelo', 'quando', 'aceita', 'duracaoMinSeg', 'duracaoMaxSeg', 'resolucao', 'preco', 'unidade', 'parametros', 'conferidoEm'];
const ESTILO_FIELDS = ['prefixo', 'evitar'];
const METODO_FIELDS = ['rascunhoSegMax', 'segundosPorPlanoMin', 'tentativasMax', 'tamanho', 'quadrosPorSegundo'];
export const METODO_PADRAO = {
  rascunhoSegMax: 10, segundosPorPlanoMin: 3, tentativasMax: 3, tamanho: '1280x720', quadrosPorSegundo: 24,
};
const ESBOCO_FIELDS = ['arquivo', 'duracaoSeg', 'comVozes', 'comTrilha', 'observacoes'];
const PLANO_FIELDS = ['cena', 'inicio', 'fim', 'papel', 'personagens', 'acao', 'camera', 'falas', 'continuaDe', 'quadroInicial', 'quadroFinal', 'referencias', 'recebe', 'deixa', 'pedido', 'evitar', 'parametros'];
const REFERENCIA_FIELDS = ['arquivo', 'papel'];
const SAME_MOMENT = 0.05;
const SKETCH_TOLERANCE_SECONDS = 1;

const rounded = (value) => Math.round(value * 100) / 100;

export const priceIsOld = ({ conferidoEm }) => isIsoDate(conferidoEm) && nowOf() - Date.parse(conferidoEm) > PRICE_STALE_DAYS * DAY_MS;

export const BASE = 'base';
export const roleItem = (papel) => `papel:${papel}`;
export const methodOf = (geracao) => ({ ...METODO_PADRAO, ...geracao.metodo });

const GENERATION = {
  arquivo: GERACAO,
  recurso: 'video-gerado',
  campos: ['servico', 'moeda', 'papeis', 'estilo', 'metodo'],
  vazio: { papeis: {}, estilo: {}, metodo: METODO_PADRAO },
  conferir(say, {
    servico, moeda, papeis, estilo, metodo,
  }) {
    textField(say, 'servico', servico);
    choiceField(say, 'moeda', moeda, MOEDAS);
    mapField(say, 'papeis', papeis, PAPEL_FIELDS, (at, papel) => {
      ['modelo', 'quando', 'resolucao'].forEach((key) => textField(say, `${at}.${key}`, papel[key]));
      textListField(say, `${at}.aceita`, papel.aceita);
      choiceField(say, `${at}.faz`, papel.faz, FAZ);
      choiceField(say, `${at}.unidade`, papel.unidade, UNIDADES);
      ['duracaoMinSeg', 'duracaoMaxSeg', 'preco'].forEach((key) => numberField(say, `${at}.${key}`, papel[key]));
      if (papel.parametros !== undefined && !isObject(papel.parametros)) say(`${at}.parametros`, 'must be an object');
      if (papel.conferidoEm !== undefined && !isIsoDate(papel.conferidoEm)) say(`${at}.conferidoEm`, 'must be the date the limits and the price were read (ISO)');
    });
    if (onlyKeys(say, 'estilo', estilo, ESTILO_FIELDS)) {
      textField(say, 'estilo.prefixo', estilo.prefixo);
      textListField(say, 'estilo.evitar', estilo.evitar);
      if (imitates(estilo.prefixo)) say('estilo.prefixo', 'names someone to imitate: describe line, color, light and movement instead');
    }
    if (onlyKeys(say, 'metodo', metodo, METODO_FIELDS)) {
      ['rascunhoSegMax', 'segundosPorPlanoMin', 'tentativasMax', 'quadrosPorSegundo'].forEach((key) => numberField(say, `metodo.${key}`, metodo[key], { min: 1 }));
      textField(say, 'metodo.tamanho', metodo.tamanho);
    }
  },
  itens: (geracao) => [
    {
      item: BASE,
      abertos: [...openIn(geracao, ['servico', 'moeda']), ...openIn(geracao.estilo, ['prefixo'], 'estilo.'), ...openIn(geracao.metodo, METODO_FIELDS, 'metodo.')],
      conteudo: {
        servico: geracao.servico, moeda: geracao.moeda, estilo: geracao.estilo, metodo: geracao.metodo,
      },
    },
    ...Object.entries(geracao.papeis).map(([papel, entry]) => ({
      item: roleItem(papel),
      abertos: openIn(entry, ['faz', 'modelo', 'quando', 'preco', 'unidade', 'conferidoEm', ...(entry.faz === 'video' ? ['duracaoMaxSeg'] : [])]),
      // Reading the same limits and price again on a later day is not a new decision of hers.
      conteudo: { ...entry, conferidoEm: undefined },
    })),
  ],
  avisos: ({ papeis }) => Object.entries(papeis).filter(([, papel]) => priceIsOld(papel)).map(([papel]) => ({ code: 'old-price', papel, dias: PRICE_STALE_DAYS })),
};

const speaks = (script) => (script?.cenas ?? []).some(({ falas = [] }) => falas.some(({ modo }) => modo !== 'efeito'));

// A record without her approvals and without the suggestions she has not taken.
export const decided = ({ aprovacoes, propostas, ...content }) => content;

const SKETCH = {
  arquivo: ESBOCO,
  recurso: 'video-gerado',
  doVideo: true,
  campos: ESBOCO_FIELDS,
  vazio: {},
  conferir(say, esboco) {
    insideField(say, 'arquivo', esboco.arquivo);
    numberField(say, 'duracaoSeg', esboco.duracaoSeg);
    ['comVozes', 'comTrilha'].forEach((key) => choiceField(say, key, esboco[key], [true, false]));
    textField(say, 'observacoes', esboco.observacoes);
  },
  // She approves the story as she saw and heard it, so a new script, line or cue asks for a new look.
  itens(esboco, {
    roteiro, videoDir, kit, ler,
  }) {
    const script = roteiro ? { ...roteiro, aprovacao: undefined } : null;
    const abertos = openIn(esboco, ['arquivo', 'duracaoSeg']);
    if (esboco.arquivo && !isFile(path.join(videoDir, esboco.arquivo))) abertos.push('arquivo (the file does not exist)');
    if (esboco.duracaoSeg && roteiro && Math.abs(esboco.duracaoSeg - roteiro.duracaoSeg) > SKETCH_TOLERANCE_SECONDS) abertos.push(`duracaoSeg (${esboco.duracaoSeg} s, and the script has ${roteiro.duracaoSeg} s: the sketch is the whole story)`);
    if (speaks(roteiro) && esboco.comVozes !== true) abertos.push('comVozes');
    if (usesMusic(kit) && esboco.comTrilha !== true) abertos.push('comTrilha');
    return [{
      item: 'tudo',
      abertos,
      conteudo: {
        ...decided(esboco), observacoes: undefined, roteiro: script, falas: decided(ler('falas')), trilha: decided(ler('trilha-do-video')),
      },
      arquivos: esboco.arquivo ? [esboco.arquivo] : [],
    }];
  },
};

export const shotsOf = ({ planos }) => Object.entries(planos).map(([id, plano]) => ({ id, ...plano }))
  .sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0));

const hasTimes = ({ inicio, fim }) => isNonNegativeNumber(inicio) && isNonNegativeNumber(fim) && fim > inicio;

// What the service makes and charges for a shot: whole seconds, and never fewer than the model gives.
export const generatedSeconds = ({ inicio, fim }, papel) => Math.max(Math.ceil(rounded(fim - inicio)), papel?.duracaoMinSeg ?? 0);

// What one generation of a role costs by the record, or null while its price is not there.
export function priceOf({ preco, unidade }, segundos) {
  if (!isNonNegativeNumber(preco) || (unidade !== 'peca' && segundos === undefined)) return null;
  return unidade === 'peca' ? preco : preco * segundos;
}

export function estimateOf(shots, { papeis, moeda }) {
  const costOf = (shot) => {
    const papel = papeis[shot.papel];
    return papel && hasTimes(shot) ? priceOf(papel, generatedSeconds(shot, papel)) : null;
  };
  const costs = shots.map((shot) => ({ id: shot.id, custo: costOf(shot) }));
  return {
    moeda: moeda ?? null,
    total: rounded(costs.reduce((sum, { custo }) => sum + (custo ?? 0), 0)),
    semPreco: costs.filter(({ custo }) => custo === null).map(({ id }) => id),
    porPlano: Object.fromEntries(costs.filter(({ custo }) => custo !== null).map(({ id, custo }) => [id, rounded(custo)])),
  };
}

// A shot that goes on from another one starts on the last frame of that one's take, which does not exist
// while she approves the shot list: she approves the link, and the picture comes with the take.
function linkProblem({ continuaDe, quadroInicial, inicio }, planos) {
  if (continuaDe === undefined) return null;
  if (quadroInicial !== undefined) return 'comes with quadroInicial, and a shot starts from one picture: keep only one of the two';
  const before = Object.hasOwn(planos, continuaDe) ? planos[continuaDe] : null;
  return isObject(before) && before.inicio < inicio ? null : 'must be a shot of this list that comes before this one';
}

function shotProblems(say, at, plano, { roteiro, geracao, fichas, planos }) {
  ['cena', 'papel', 'acao', 'camera', 'recebe', 'deixa', 'pedido'].forEach((key) => textField(say, `${at}.${key}`, plano[key]));
  ['personagens', 'falas', 'evitar'].forEach((key) => textListField(say, `${at}.${key}`, plano[key]));
  ['quadroInicial', 'quadroFinal'].forEach((key) => insideField(say, `${at}.${key}`, plano[key]));
  const unlinked = linkProblem(plano, planos);
  if (unlinked) say(`${at}.continuaDe`, unlinked);
  if (plano.parametros !== undefined && !isObject(plano.parametros)) say(`${at}.parametros`, 'must be an object');
  if (plano.referencias !== undefined && !Array.isArray(plano.referencias)) say(`${at}.referencias`, 'must be a list of {arquivo, papel}');
  (Array.isArray(plano.referencias) ? plano.referencias : []).forEach((referencia, index) => {
    const where = `${at}.referencias[${index}]`;
    if (!onlyKeys(say, where, referencia, REFERENCIA_FIELDS)) return;
    insideField(say, `${where}.arquivo`, referencia.arquivo ?? '');
    if (!isLine(referencia.papel)) say(`${where}.papel`, 'must say what the picture is for: the face, the clothes, the place');
  });
  if (imitates(plano.pedido)) say(`${at}.pedido`, 'names someone to imitate: describe line, color, light and movement instead');
  if (!hasTimes(plano)) say(at, 'needs inicio and fim, in seconds, one after the other');
  const papel = geracao.papeis[plano.papel];
  if (plano.papel !== undefined && papel?.faz !== 'video') say(`${at}.papel`, `must be a role of geracao.json that makes video (${Object.keys(geracao.papeis).filter((name) => geracao.papeis[name].faz === 'video').join(', ') || 'none yet'})`);
  else if (papel && hasTimes(plano) && papel.duracaoMaxSeg && generatedSeconds(plano, papel) > papel.duracaoMaxSeg) say(at, `lasts ${generatedSeconds(plano, papel)} s and ${plano.papel} makes at most ${papel.duracaoMaxSeg} s: split it`);
  (Array.isArray(plano.personagens) ? plano.personagens : []).filter((nome) => !fichas.some((ficha) => ficha.nome === nome))
    .forEach((nome) => say(`${at}.personagens`, `names ${JSON.stringify(nome)}, who has no character sheet`));
  if (!roteiro) return;
  const cena = roteiro.cenas.find(({ id }) => id === plano.cena);
  if (plano.cena !== undefined && !cena) say(`${at}.cena`, `${plano.cena} is not a scene of the script`);
  if (cena && hasTimes(plano) && (plano.inicio < cena.inicio - SAME_MOMENT || plano.fim > cena.fim + SAME_MOMENT)) say(at, `runs from ${plano.inicio} to ${plano.fim}, outside its scene (${cena.inicio} to ${cena.fim})`);
  const lines = roteiro.cenas.flatMap(({ falas = [] }) => falas).map(({ id }) => id);
  (Array.isArray(plano.falas) ? plano.falas : []).filter((id) => !lines.includes(id)).forEach((id) => say(`${at}.falas`, `names ${id}, which is no line of the script`));
}

function gapsIn(shots, roteiro) {
  const timed = shots.filter(hasTimes);
  const gaps = [];
  let reached = 0;
  for (const { id, inicio, fim } of timed) {
    if (inicio - reached > SAME_MOMENT) gaps.push(`nothing from ${rounded(reached)} to ${inicio} s`);
    if (reached - inicio > SAME_MOMENT) gaps.push(`${id} starts at ${inicio}, before the shot in front of it ends (${reached})`);
    reached = Math.max(reached, fim);
  }
  if (!roteiro) return ['the script'];
  if (roteiro.duracaoSeg - reached > SAME_MOMENT) gaps.push(`nothing from ${rounded(reached)} to ${roteiro.duracaoSeg} s`);
  const covered = shots.flatMap(({ falas = [] }) => falas);
  const seen = roteiro.cenas.flatMap(({ falas = [] }) => falas).filter(({ modo }) => modo === 'em-cena').map(({ id }) => id);
  return [...gaps, ...seen.filter((id) => !covered.includes(id)).map((id) => `${id} is said on screen and no shot carries it`)];
}

const filesOf = ({ quadroInicial, quadroFinal, referencias = [] }) => [quadroInicial, quadroFinal, ...referencias.map(({ arquivo }) => arquivo)].filter(isLine);

const officialImagesOf = ({ nome, ficha }) => (ficha?.imagens ?? []).filter(({ uso }) => uso === 'oficial').map(({ arquivo }) => `personagens/${nome}/${arquivo}`);

function shotNotices(shot, { fichas, geracao }) {
  const files = filesOf(shot);
  const unseen = (shot.personagens ?? []).map((nome) => fichas.find((ficha) => ficha.nome === nome))
    .filter((ficha) => ficha && !shot.quadroInicial && !shot.continuaDe && !officialImagesOf(ficha).some((image) => files.includes(image)))
    .map(({ nome }) => ({ code: 'character-without-reference', plano: shot.id, personagem: nome }));
  const minimum = methodOf(geracao).segundosPorPlanoMin;
  const isShort = hasTimes(shot) && rounded(shot.fim - shot.inicio) < minimum;
  return [...unseen, ...(isShort ? [{ code: 'short-shot', plano: shot.id, minimo: minimum }] : []), ...requestNotices(shot, geracao.estilo)];
}

export const SEQUENCIA = 'sequencia';

const SHOT_LIST = {
  arquivo: DECUPAGEM,
  recurso: 'video-gerado',
  doVideo: true,
  arquivosDoProjeto: true,
  campos: ['planos'],
  vazio: { planos: {} },
  conferir(say, { planos }, context) {
    const geracao = context.ler('geracao');
    mapField(say, 'planos', planos, PLANO_FIELDS, (at, plano) => shotProblems(say, at, plano, { ...context, geracao, planos }));
  },
  // The words of a request are the craft of who makes the shot: each paid take keeps the ones it used,
  // so a better wording does not ask for her again. What the shot shows, uses and costs does.
  itens(list, { roteiro, projetoDir }) {
    const shots = shotsOf(list);
    return [
      { item: SEQUENCIA, abertos: shots.length === 0 ? ['planos'] : gapsIn(shots, roteiro), conteudo: { planos: shots.map(({ id, inicio, fim }) => [id, inicio, fim]), roteiro: roteiro ? { ...roteiro, aprovacao: undefined } : null } },
      ...shots.map((shot) => {
        const { pedido, evitar, parametros, ...shown } = shot;
        return {
          item: shot.id,
          abertos: [
            ...openIn(shot, ['cena', 'papel', 'acao', 'camera', 'recebe', 'deixa', 'pedido']),
            ...filesOf(shot).filter((file) => !isFile(path.join(projetoDir, file))).map((file) => `${file} (the file does not exist)`),
          ],
          conteudo: shown,
          arquivos: filesOf(shot),
        };
      }),
    ];
  },
  avisos(list, context) {
    const geracao = context.ler('geracao');
    return shotsOf(list).flatMap((shot) => shotNotices(shot, { ...context, geracao }));
  },
};

export const GERACAO_RECORDS = { geracao: GENERATION, esboco: SKETCH, decupagem: SHOT_LIST };
