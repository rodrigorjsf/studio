// The studio's own music. `trilha` belongs to the Projeto: its sound identity, the service that makes it
// with its limits, the fixed description of each singer, and each theme with its versions, every one
// with the request that made it, so the next episode asks for the same music in the same words.
// `trilha-do-video` belongs to one Vídeo: where each version comes in and goes out, and why.
import path from 'node:path';
import {
  choiceField, insideField, mapField, numberField, onlyKeys, openIn, textField, textListField,
} from './conferencia.mjs';
import { TRILHA, TRILHA_DO_VIDEO } from './layout.mjs';
import {
  isFile, isIsoDate, isLine, isNonNegativeNumber, isObject, normalizedWords,
} from './valores.mjs';

export const INSTRUMENTAL = 'instrumental';
export const ROTAS = ['conector', 'site'];
// Music she has and may use enters the same sheet as music the studio asks for.
const GERADA = 'gerada';
const DELA = 'dela';
export const ORIGENS = [GERADA, DELA];
const IDENTIDADE_FIELDS = ['base', 'instrumentos', 'tom', 'proibido', 'mixagem'];
const MOTOR_FIELDS = ['servico', 'modelo', 'rota', 'duracaoMaxSeg', 'secaoMinSeg', 'secaoMaxSeg', 'aceitaBpm', 'parametros', 'direitos', 'conferidoEm'];
const CANTOR_FIELDS = ['descricao', 'idioma', 'jeito', 'evitar'];
const TEMA_FIELDS = ['personagem', 'melodia', 'tom', 'significado', 'versoes'];
const VERSAO_FIELDS = ['origem', 'funcao', 'bpm', 'tom', 'compasso', 'duracaoSeg', 'instrumentos', 'energia', 'voz', 'letra', 'secoes', 'pedido', 'evitar', 'parametros', 'arquivo', 'medidas', 'direito'];
const VERSAO_TEXTS = ['funcao', 'tom', 'compasso', 'energia', 'voz', 'letra', 'pedido', 'direito'];
const SECAO_FIELDS = ['nome', 'segundos', 'descricao'];
const REFERENCIA_FIELDS = ['arquivo', 'uso', 'direito', 'medidas'];
const ENTRADA_FIELDS = ['inicio', 'fim', 'tema', 'versao', 'forca', 'funcao', 'entra', 'sai', 'pontos', 'credito'];
const SILENCIO_FIELDS = ['inicio', 'fim', 'porque'];

const IMITATION = /in the style of|inspired by|no estilo d[aeo]s?\b|inspirad[ao] em|\bà la\b/iu;
const LIKE_A_NAME = /\b(?:sounds like|like|tipo) \p{Lu}\p{Ll}+/u;
const TEMPO_TOLERANCE = 0.03;
const SECTIONS_TOLERANCE_SECONDS = 1;
const UNCOVERED_MIN_SECONDS = 5;
const OVERLAP_MAX_SECONDS = 4;

// A request that names someone to imitate is refused by the services and copies what is not hers.
export const imitates = (text) => typeof text === 'string' && (IMITATION.test(text) || LIKE_A_NAME.test(text));

function versionProblems(say, at, versao, { cantores, motor }) {
  VERSAO_TEXTS.forEach((key) => textField(say, `${at}.${key}`, versao[key]));
  choiceField(say, `${at}.origem`, versao.origem, ORIGENS);
  numberField(say, `${at}.bpm`, versao.bpm, { min: 30, max: 300 });
  numberField(say, `${at}.duracaoSeg`, versao.duracaoSeg, { min: 1, max: motor?.duracaoMaxSeg });
  textListField(say, `${at}.instrumentos`, versao.instrumentos);
  textListField(say, `${at}.evitar`, versao.evitar);
  insideField(say, `${at}.arquivo`, versao.arquivo);
  if (versao.voz !== undefined && versao.voz !== INSTRUMENTAL && !Object.hasOwn(cantores, versao.voz)) say(`${at}.voz`, `must be "${INSTRUMENTAL}" or a singer of cantores (${Object.keys(cantores).join(', ') || 'none yet'})`);
  if (imitates(versao.pedido)) say(`${at}.pedido`, 'names someone to imitate: describe the sound instead, by instrument, tempo and feeling');
  if (versao.secoes === undefined) return;
  if (!Array.isArray(versao.secoes)) {
    say(`${at}.secoes`, 'must be a list');
    return;
  }
  versao.secoes.forEach((secao, index) => {
    const where = `${at}.secoes[${index}]`;
    if (!onlyKeys(say, where, secao, SECAO_FIELDS)) return;
    numberField(say, `${where}.segundos`, secao.segundos, { min: motor?.secaoMinSeg ?? 1, max: motor?.secaoMaxSeg });
    ['nome', 'descricao'].forEach((key) => textField(say, `${where}.${key}`, secao[key]));
  });
  const total = versao.secoes.reduce((sum, { segundos }) => sum + (segundos ?? 0), 0);
  if (versao.duracaoSeg !== undefined && Math.abs(total - versao.duracaoSeg) > SECTIONS_TOLERANCE_SECONDS) say(`${at}.secoes`, `add up to ${total} s, and duracaoSeg is ${versao.duracaoSeg}`);
}

const says = (request, words) => {
  const heard = ` ${normalizedWords(request).join(' ')} `;
  return heard.includes(` ${normalizedWords(words).join(' ')} `);
};

// Half and double are the same pulse counted another way.
export const sameTempo = (one, other) => [one, one * 2, one / 2].some((bpm) => Math.abs(bpm - other) <= other * TEMPO_TOLERANCE);

function versionNotices(versao, tema, motor) {
  const { pedido } = versao;
  const code = (condition, name) => (condition ? [name] : []);
  return [
    ...(pedido ? [
      ...code(motor?.aceitaBpm !== false && versao.bpm && !normalizedWords(pedido).includes(String(versao.bpm)), 'request-without-tempo'),
      ...code(versao.voz === INSTRUMENTAL && !/instrumental/i.test(pedido), 'request-without-instrumental'),
      ...code(versao.voz && versao.voz !== INSTRUMENTAL && !says(pedido, 'vocals') && !says(pedido, 'voice') && !says(pedido, 'sung'), 'request-without-voice'),
    ] : []),
    ...code(versao.tom && tema.tom && versao.tom !== tema.tom, 'other-key-than-the-theme'),
    ...code(versao.bpm && versao.medidas?.bpm && !sameTempo(versao.medidas.bpm, versao.bpm), 'measured-tempo-differs'),
  ];
}

const versionsOf = (trilha) => Object.entries(trilha.temas).flatMap(([tema, entry]) => Object.entries(entry.versoes ?? {})
  .map(([versao, value]) => ({ item: `${tema}/${versao}`, tema: entry, versao: value })));

const missingFile = (dir, arquivo) => (arquivo && !isFile(path.join(dir, arquivo)) ? ['arquivo (the file does not exist)'] : []);

// What a version needs before it is asked for, and what only the finished music can fill.
export const openBeforeMaking = (versao) => (versao.origem === DELA ? openIn(versao, ['funcao', 'direito']) : [
  ...openIn(versao, ['funcao', 'bpm', 'tom', 'duracaoSeg', 'instrumentos', 'energia', 'voz', 'pedido']),
  ...(versao.voz && versao.voz !== INSTRUMENTAL ? openIn(versao, ['letra']) : []),
]);

// A version as it is asked for: what the music came to be is left out.
export function requestOf(versao) {
  const { arquivo, medidas, ...request } = versao;
  return request;
}

const WITHOUT_MUSIC = ['sem-musica', 'no-app'];
export const usesMusic = (kit) => !WITHOUT_MUSIC.includes(kit?.musica?.politica);
export const isMade = (versao) => versao.origem !== DELA;

const SOUNDTRACK = {
  arquivo: TRILHA,
  recurso: 'trilha-propria',
  // Measures are read from the file, so an edit never writes them.
  reservado: ({ temas }) => (isObject(temas) && Object.values(temas).some((tema) => isObject(tema?.versoes)
    && Object.values(tema.versoes).some((versao) => isObject(versao?.medidas))) ? 'medidas is written by medir-musica only' : null),
  campos: ['identidade', 'motor', 'cantores', 'temas', 'referencias'],
  vazio: {
    identidade: {}, motor: {}, cantores: {}, temas: {}, referencias: {},
  },
  conferir(say, {
    identidade, motor, cantores, temas, referencias,
  }) {
    if (onlyKeys(say, 'identidade', identidade, IDENTIDADE_FIELDS)) {
      ['base', 'tom', 'mixagem'].forEach((key) => textField(say, `identidade.${key}`, identidade[key]));
      ['instrumentos', 'proibido'].forEach((key) => textListField(say, `identidade.${key}`, identidade[key]));
    }
    if (onlyKeys(say, 'motor', motor, MOTOR_FIELDS)) {
      ['servico', 'modelo', 'direitos'].forEach((key) => textField(say, `motor.${key}`, motor[key]));
      ['duracaoMaxSeg', 'secaoMinSeg', 'secaoMaxSeg'].forEach((key) => numberField(say, `motor.${key}`, motor[key], { min: 1 }));
      choiceField(say, 'motor.rota', motor.rota, ROTAS);
      choiceField(say, 'motor.aceitaBpm', motor.aceitaBpm, [true, false]);
      if (motor.parametros !== undefined && !isObject(motor.parametros)) say('motor.parametros', 'must be an object');
      if (motor.conferidoEm !== undefined && !isIsoDate(motor.conferidoEm)) say('motor.conferidoEm', 'must be a date (ISO)');
    }
    mapField(say, 'cantores', cantores, CANTOR_FIELDS, (at, cantor) => {
      ['descricao', 'idioma', 'jeito'].forEach((key) => textField(say, `${at}.${key}`, cantor[key]));
      textListField(say, `${at}.evitar`, cantor.evitar);
      if (imitates(cantor.descricao)) say(`${at}.descricao`, 'names someone to imitate: describe the voice instead');
    });
    mapField(say, 'temas', temas, TEMA_FIELDS, (at, tema) => {
      ['personagem', 'melodia', 'tom', 'significado'].forEach((key) => textField(say, `${at}.${key}`, tema[key]));
      mapField(say, `${at}.versoes`, tema.versoes, VERSAO_FIELDS, (where, versao) => versionProblems(say, where, versao, { cantores: isObject(cantores) ? cantores : {}, motor }));
    });
    mapField(say, 'referencias', referencias, REFERENCIA_FIELDS, (at, referencia) => {
      insideField(say, `${at}.arquivo`, referencia.arquivo);
      ['uso', 'direito'].forEach((key) => textField(say, `${at}.${key}`, referencia[key]));
    });
  },
  itens: (trilha, { projetoDir }) => [
    { item: 'identidade', abertos: openIn(trilha.identidade, ['base', 'instrumentos', 'mixagem']), conteudo: trilha.identidade },
    { item: 'motor', abertos: openIn(trilha.motor, ['servico', 'modelo', 'rota', 'duracaoMaxSeg', 'direitos', 'conferidoEm']), conteudo: { ...trilha.motor, conferidoEm: undefined } },
    ...Object.entries(trilha.cantores).map(([nome, cantor]) => ({ item: `cantor:${nome}`, abertos: openIn(cantor, ['descricao', 'idioma']), conteudo: cantor })),
    ...versionsOf(trilha).map(({ item, versao }) => ({
      item, abertos: [...openBeforeMaking(versao), ...openIn(versao, ['arquivo', 'medidas']), ...missingFile(projetoDir, versao.arquivo)], conteudo: versao, arquivos: versao.arquivo ? [versao.arquivo] : [],
    })),
  ],
  avisos: (trilha) => versionsOf(trilha).flatMap(({ item, tema, versao }) => versionNotices(versao, tema, trilha.motor).map((code) => ({ code, item }))),
};

const stretch = ({ inicio, fim }) => isNonNegativeNumber(inicio) && isNonNegativeNumber(fim) && fim > inicio;

// The stretches of the story with neither music nor a silence someone decided.
function uncovered(stretches, duration) {
  const gaps = [];
  let covered = 0;
  for (const { inicio, fim } of [...stretches].sort((a, b) => a.inicio - b.inicio)) {
    if (inicio - covered >= UNCOVERED_MIN_SECONDS) gaps.push(`${covered}–${inicio} s has neither music nor a silence`);
    covered = Math.max(covered, fim);
  }
  if (duration - covered >= UNCOVERED_MIN_SECONDS) gaps.push(`${covered}–${duration} s has neither music nor a silence`);
  return gaps;
}

function cueProblems(say, at, entrada, { temas, duration }) {
  if (!stretch(entrada)) say(at, 'needs inicio and fim, in seconds, one after the other');
  else if (duration !== undefined && entrada.fim > duration) say(at, `ends at ${entrada.fim} s, after the story (${duration} s)`);
  if (!Object.hasOwn(temas[entrada.tema]?.versoes ?? {}, entrada.versao)) say(at, `asks for ${entrada.tema}/${entrada.versao}, which trilha.json does not have`);
  numberField(say, `${at}.forca`, entrada.forca, { min: 1, max: 5 });
  ['funcao', 'entra', 'sai', 'credito'].forEach((key) => textField(say, `${at}.${key}`, entrada[key]));
  if (entrada.pontos === undefined) return;
  if (!Array.isArray(entrada.pontos) || !entrada.pontos.every((ponto) => isObject(ponto) && isNonNegativeNumber(ponto.em) && isLine(ponto.descricao))) say(`${at}.pontos`, 'must be a list of {em, descricao}: the second of the picture the music hits, and what happens there');
  else if (stretch(entrada)) entrada.pontos.filter(({ em }) => em < entrada.inicio || em > entrada.fim).forEach(({ em }) => say(`${at}.pontos`, `has a hit at ${em} s, outside the cue`));
}

export const cuesOf = ({ entradas }) => Object.entries(entradas).map(([id, entrada]) => ({ id, ...entrada })).sort((a, b) => a.inicio - b.inicio);

const CUE_SHEET = {
  arquivo: TRILHA_DO_VIDEO,
  recurso: 'trilha-propria',
  doVideo: true,
  campos: ['entradas', 'silencios'],
  vazio: { entradas: {}, silencios: [] },
  conferir(say, { entradas, silencios }, context) {
    const { temas } = context.ler('trilha');
    const duration = context.roteiro?.duracaoSeg;
    mapField(say, 'entradas', entradas, ENTRADA_FIELDS, (at, entrada) => cueProblems(say, at, entrada, { temas, duration }));
    if (!Array.isArray(silencios)) say('silencios', 'must be a list');
    else {
      silencios.forEach((silencio, index) => {
        if (!onlyKeys(say, `silencios[${index}]`, silencio, SILENCIO_FIELDS)) return;
        if (!stretch(silencio)) say(`silencios[${index}]`, 'needs inicio and fim, in seconds, one after the other');
        if (!isLine(silencio.porque)) say(`silencios[${index}].porque`, 'must say why the music stops there');
      });
    }
  },
  itens(sheet, { roteiro }) {
    const cues = cuesOf(sheet);
    const open = cues.flatMap((cue) => openIn(cue, ['forca', 'funcao', 'entra', 'sai'], `${cue.id}.`));
    return [{
      item: 'tudo',
      abertos: [...open, ...uncovered([...cues, ...sheet.silencios].filter(stretch), roteiro?.duracaoSeg ?? 0)],
      conteudo: { entradas: sheet.entradas, silencios: sheet.silencios },
    }];
  },
  avisos: (sheet) => cuesOf(sheet).flatMap((cue, index, all) => (index > 0 && all[index - 1].fim - cue.inicio > OVERLAP_MAX_SECONDS
    ? [{ code: 'cues-overlap', entrada: cue.id, com: all[index - 1].id }]
    : [])),
};

export const TRILHA_RECORDS = { trilha: SOUNDTRACK, 'trilha-do-video': CUE_SHEET };
