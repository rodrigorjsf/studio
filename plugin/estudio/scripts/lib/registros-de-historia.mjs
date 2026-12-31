// The records of an invented story that go from one Vídeo to the next: the ideas proposed and chosen
// (`ideias`), what each episode receives, changes and leaves (`continuidade`), the voice of each
// character (`vozes`) and, in one Vídeo, the recorded lines (`falas`).
import path from 'node:path';
import {
  choiceField, insideField, lineField, mapField, numberField, onlyKeys, openIn, textField, textListField,
} from './conferencia.mjs';
import {
  CONTINUIDADE, FALAS, IDEIAS, VOZES,
} from './layout.mjs';
import { isFile, isObject, sameText } from './valores.mjs';

// The five traits two stories are compared by: with three of them equal, it is the same story again.
export const TRACOS = ['adversario', 'lugar', 'meio', 'virada', 'sentimento'];
export const TRACOS_IGUAIS_MAX = 2;
const EPISODIOS_COMPARADOS = 2;

const SITUACOES_DA_IDEIA = ['proposta', 'escolhida', 'descartada'];
const IDEIA_FIELDS = ['titulo', 'serie', 'premissa', 'porque', 'tracos', 'situacao', 'palavrasDela', 'video'];
const SERIE_FIELDS = ['fim', 'epocas', 'estado', 'pistas', 'episodios'];
const ESTADO_FIELDS = ['onde', 'corpo', 'leva', 'sabe', 'naoSabe', 'mudou'];
const PISTA_FIELDS = ['descricao', 'plantadaEm', 'pagaEm', 'como'];
const EPISODIO_FIELDS = ['titulo', 'video', 'recebe', 'muda', 'deixa', 'virada', 'tracos'];
const VOZ_FIELDS = ['servico', 'modelo', 'voz', 'parametros', 'idioma', 'amostra', 'direito', 'nota', 'candidatas'];
const CANDIDATA_FIELDS = ['servico', 'modelo', 'voz', 'parametros', 'amostra', 'nota'];
const FALA_FIELDS = ['arquivo', 'duracaoSeg'];
const LONGER_THAN_ITS_TIME = 0.15;

function traitsField(say, where, value) {
  if (value === undefined || !onlyKeys(say, where, value, TRACOS)) return;
  TRACOS.forEach((key) => textField(say, `${where}.${key}`, value[key]));
}

const textsOf = (say, at, entry, keys) => keys.forEach((key) => textField(say, `${at}.${key}`, entry[key]));

const equalTraits = (one = {}, other = {}) => TRACOS.filter((key) => one[key]?.trim() && other[key]?.trim() && sameText(one[key], other[key]));

const episodesOf = (serie) => Object.entries(serie?.episodios ?? {}).sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }));

// The earlier episodes a story repeats: three traits or more in common with one of the last two.
export function repeatedEpisodes(tracos, serie, before) {
  const episodes = episodesOf(serie).filter(([, { video }]) => before === undefined || video !== before);
  const own = episodesOf(serie).findIndex(([, { video }]) => before !== undefined && video === before);
  const earlier = own === -1 ? episodes : episodes.slice(0, own);
  return earlier.slice(-EPISODIOS_COMPARADOS)
    .map(([episodio, entry]) => ({ episodio, iguais: equalTraits(tracos, entry.tracos) }))
    .filter(({ iguais }) => iguais.length > TRACOS_IGUAIS_MAX);
}

export const episodeOfVideo = (continuidade, serie, video) => {
  const found = episodesOf(continuidade.series?.[serie]).find(([, entry]) => entry.video === video);
  return found ? { episodio: found[0], ...found[1] } : null;
};

function knownSeries(say, where, name, { series }) {
  if (name !== undefined && !series.some(({ nome }) => nome === name)) say(where, `names the series ${JSON.stringify(name)}, which the Projeto does not have`);
}

function clueProblems(say, at, { plantadaEm, pagaEm }, serie) {
  const order = episodesOf(serie).map(([episodio]) => episodio);
  if (order.includes(plantadaEm) && order.includes(pagaEm) && order.indexOf(pagaEm) < order.indexOf(plantadaEm)) {
    say(at, `is paid in ${pagaEm}, before it is planted (${plantadaEm})`);
  }
}

const IDEAS = {
  arquivo: IDEIAS,
  recurso: 'historia',
  campos: ['ideias'],
  vazio: { ideias: {} },
  conferir(say, { ideias }, context) {
    mapField(say, 'ideias', ideias, IDEIA_FIELDS, (at, ideia) => {
      lineField(say, `${at}.titulo`, ideia.titulo);
      textsOf(say, at, ideia, ['premissa', 'porque', 'palavrasDela', 'video']);
      traitsField(say, `${at}.tracos`, ideia.tracos);
      choiceField(say, `${at}.situacao`, ideia.situacao, SITUACOES_DA_IDEIA);
      if (ideia.situacao !== undefined && ideia.situacao !== 'proposta' && !ideia.palavrasDela?.trim()) say(`${at}.palavrasDela`, 'is missing: an idea is chosen or put aside only in her own words');
      knownSeries(say, `${at}.serie`, ideia.serie, context);
    });
  },
  // Choosing an idea is `situacao`, with her words: there is no second approval of it.
  itens: () => [],
  avisos({ ideias }, context) {
    const { series } = context.ler('continuidade');
    return Object.entries(ideias).filter(([, { situacao }]) => situacao !== 'descartada')
      .flatMap(([id, { tracos, serie, video }]) => repeatedEpisodes(tracos, series[serie], video)
        .map(({ episodio, iguais }) => ({ code: 'repeats-episode', ideia: id, episodio, iguais })));
  },
};

const CONTINUITY = {
  arquivo: CONTINUIDADE,
  recurso: 'historia',
  campos: ['series'],
  vazio: { series: {} },
  conferir(say, { series }, context) {
    mapField(say, 'series', series, SERIE_FIELDS, (at, serie, name) => {
      knownSeries(say, at, name, context);
      textsOf(say, at, serie, ['fim', 'epocas']);
      mapField(say, `${at}.estado`, serie.estado, ESTADO_FIELDS, (where, entry) => textsOf(say, where, entry, ESTADO_FIELDS));
      mapField(say, `${at}.pistas`, serie.pistas, PISTA_FIELDS, (where, pista) => {
        textsOf(say, where, pista, PISTA_FIELDS);
        clueProblems(say, where, pista, serie);
      });
      mapField(say, `${at}.episodios`, serie.episodios, EPISODIO_FIELDS, (where, episodio) => {
        textsOf(say, where, episodio, ['titulo', 'video', 'recebe', 'muda', 'deixa', 'virada']);
        traitsField(say, `${where}.tracos`, episodio.tracos);
      });
    });
  },
  // The end and the order of time of a series are closed before its first script; then each episode.
  itens: ({ series }) => Object.entries(series).flatMap(([name, serie]) => [
    { item: name, abertos: openIn(serie, ['fim', 'epocas']), conteudo: { fim: serie.fim, epocas: serie.epocas } },
    ...episodesOf(serie).map(([episodio, entry]) => ({
      item: `${name}/${episodio}`,
      abertos: [...openIn(entry, ['recebe', 'muda', 'deixa', 'virada']), ...openIn(entry.tracos, TRACOS, 'tracos.')],
      conteudo: entry,
    })),
  ]),
  avisos: ({ series }) => Object.entries(series).flatMap(([name, serie]) => [
    ...Object.entries(serie.pistas ?? {}).filter(([, pista]) => openIn(pista, ['plantadaEm', 'pagaEm', 'como']).length > 0)
      .map(([pista]) => ({ code: 'clue-without-payoff', serie: name, pista })),
    ...episodesOf(serie).flatMap(([episodio, entry], index, all) => all.slice(Math.max(0, index - EPISODIOS_COMPARADOS), index)
      .map(([earlier, other]) => ({ earlier, iguais: equalTraits(entry.tracos, other.tracos) }))
      .filter(({ iguais }) => iguais.length > TRACOS_IGUAIS_MAX)
      .map(({ earlier, iguais }) => ({ code: 'repeats-episode', serie: name, episodio, repete: earlier, iguais }))),
  ]),
};

const VOICES = {
  arquivo: VOZES,
  recurso: 'historia',
  campos: ['vozes'],
  vazio: { vozes: {} },
  conferir(say, { vozes }) {
    const owners = new Map();
    mapField(say, 'vozes', vozes, VOZ_FIELDS, (at, voz, name) => {
      textsOf(say, at, voz, ['servico', 'modelo', 'voz', 'idioma', 'direito', 'nota']);
      insideField(say, `${at}.amostra`, voz.amostra);
      if (voz.parametros !== undefined && !isObject(voz.parametros)) say(`${at}.parametros`, 'must be an object');
      mapField(say, `${at}.candidatas`, voz.candidatas, CANDIDATA_FIELDS, (where, candidata) => {
        textsOf(say, where, candidata, ['servico', 'modelo', 'voz', 'nota']);
        insideField(say, `${where}.amostra`, candidata.amostra);
        if (candidata.parametros !== undefined && !isObject(candidata.parametros)) say(`${where}.parametros`, 'must be an object');
      });
      const key = `${voz.servico}/${voz.voz}`;
      if (voz.voz && owners.has(key)) say(`${at}.voz`, `is already the voice of ${owners.get(key)}: one voice belongs to one character`);
      owners.set(key, name);
    });
  },
  itens: ({ vozes }, { projetoDir }) => Object.entries(vozes).map(([item, voz]) => ({
    item,
    abertos: [
      ...openIn(voz, ['servico', 'voz', 'amostra', 'direito']),
      ...(voz.amostra && !isFile(path.join(projetoDir, voz.amostra)) ? ['amostra (the file does not exist)'] : []),
    ],
    // The voices she heard and did not choose are no part of what she approves.
    conteudo: { ...voz, candidatas: undefined },
    arquivos: voz.amostra ? [voz.amostra] : [],
  })),
};

const spokenLines = (script) => (script?.cenas ?? []).flatMap(({ falas = [] }) => falas).filter(({ modo }) => modo !== 'efeito');

const LINES = {
  arquivo: FALAS,
  recurso: 'historia',
  doVideo: true,
  campos: ['falas'],
  vazio: { falas: {} },
  conferir(say, { falas }, { roteiro }) {
    const known = spokenLines(roteiro).map(({ id }) => id);
    mapField(say, 'falas', falas, FALA_FIELDS, (at, fala, id) => {
      insideField(say, `${at}.arquivo`, fala.arquivo);
      numberField(say, `${at}.duracaoSeg`, fala.duracaoSeg);
      if (roteiro && !known.includes(id)) say(at, 'is no spoken line of the script');
    });
  },
  itens: ({ falas }, { roteiro, videoDir }) => [{
    item: 'tudo',
    abertos: spokenLines(roteiro).filter(({ id }) => openIn(falas[id], ['arquivo', 'duracaoSeg']).length > 0 || !isFile(path.join(videoDir, falas[id].arquivo))).map(({ id }) => id),
    conteudo: falas,
    arquivos: Object.values(falas).flatMap(({ arquivo }) => (arquivo ? [arquivo] : [])),
  }],
  avisos: ({ falas }, { roteiro }) => spokenLines(roteiro)
    .filter(({ id, inicio, fim }) => falas[id]?.duracaoSeg > fim - inicio + LONGER_THAN_ITS_TIME)
    .map(({ id, inicio, fim }) => ({ code: 'line-longer-than-its-time', fala: id, gravada: falas[id].duracaoSeg, noRoteiro: Math.round((fim - inicio) * 100) / 100 })),
};

export const HISTORIA_RECORDS = {
  ideias: IDEAS, continuidade: CONTINUITY, vozes: VOICES, falas: LINES,
};
