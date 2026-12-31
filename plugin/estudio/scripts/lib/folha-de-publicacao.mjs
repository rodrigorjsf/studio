import fs from 'node:fs';
import path from 'node:path';
import { isAnimation, REALISTA } from './animacao-plano.mjs';
import { readInput } from './creditos.mjs';
import {
  packagingOf, packagingTextOf, samePackagingText, tidyPackagingText,
} from './embalagem-registro.mjs';
import { nfc } from './estado.mjs';
import {
  AUDIO_MIXADO_REGISTRO, DOSSIE, ENTREGA, FOLHA_DE_PUBLICACAO, FOLHA_DE_PUBLICACAO_PEDIDO, MINIATURA_MAXIMO_BYTES,
  MINIATURAS_POR_VIDEO, PALAVRAS, PLANO, ROTEIRO, miniaturaDoEntrega,
} from './layout.mjs';
import { kitOfVideo, thumbnailStyleOf } from './kit.mjs';
import { blocoDosCreditos, creditosDoVideo, openProjeto } from './licencas.mjs';
import { hashEvenCleaned } from './limpeza-registro.mjs';
import { TITULO_MAX_CARACTERES } from './limites.mjs';
import { layoutPlanOf } from './miniaturas-do-video.mjs';
import { lockOf, videoPath } from './narracao-estagio.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { beatsOf } from './roteiro.mjs';
import {
  characterCount, clockOf, isFile, isLine, isObject, isText, normalizedLine, readJson,
} from './valores.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';

const REQUEST_FIELDS = ['titulos', 'resumo', 'tags', 'categoria'];
// The categories YouTube Studio lets a creator pick, by their pt-BR names.
export const YOUTUBE_CATEGORIES = [
  'Filmes e animação', 'Automóveis e veículos', 'Música', 'Animais de estimação e animais', 'Esportes', 'Viagens e eventos',
  'Jogos', 'Pessoas e blogs', 'Comédia', 'Entretenimento', 'Notícias e política', 'Guias e estilo', 'Educação',
  'Ciência e tecnologia', 'Sem fins lucrativos e ativismo',
];
const TAGS_MAX_CHARACTERS = 500;
const TAG_MIN_COUNT = 5;
const TITLE_COUNT = 3;
const DESCRIPTION_MAX_CHARACTERS = 5000;
const COMMENT_MAX_CHARACTERS = 10000;
export const CREDITS_IN_COMMENT = 'Imagens e vídeos: créditos completos no comentário fixado deste vídeo.';
const OTHER_SOURCES = 'Também consultadas:';
// The names of the other sources never take the room of an address.
const OTHER_SOURCES_MAX_CHARACTERS = 1000;
const CHAPTER_MIN_SECONDS = 10;
const CHAPTER_MIN_COUNT = 3;
const SOURCE_FIELDS = ['url', 'titulo', 'editora', 'data'];
const ANGLE_BRACKET = /[<>]/;

function requestProblem({ titulos, resumo }) {
  if (!Array.isArray(titulos) || titulos.length !== TITLE_COUNT || !titulos.every(isLine)) return `titulos must be ${TITLE_COUNT} titles, each in one line`;
  const tooLong = titulos.findIndex((title) => characterCount(title) > TITULO_MAX_CARACTERES);
  if (tooLong !== -1) return `titulos[${tooLong}] has more than ${TITULO_MAX_CARACTERES} characters, which YouTube does not accept`;
  if (new Set(titulos.map(normalizedLine)).size !== TITLE_COUNT) return `the ${TITLE_COUNT} titles must differ from each other`;
  return isText(resumo) ? null : 'resumo must be the summary that opens the description';
}

// YouTube counts the tags field as written: the commas between tags, and the quotes it puts
// around a tag with a space.
const tagsLength = (tags) => tags.reduce((sum, tag) => sum + characterCount(tag) + (/\s/.test(tag) ? 2 : 0), 0) + Math.max(tags.length - 1, 0);

function packagingProblem({ tags, categoria }) {
  if (!Array.isArray(tags) || tags.length < TAG_MIN_COUNT || !tags.every(isLine)) return `tags must be at least ${TAG_MIN_COUNT} tags, each in one line`;
  if (tags.some((tag) => /[,<>]/.test(tag))) return 'a tag cannot hold a comma, "<" or ">"';
  if (new Set(tags.map(normalizedLine)).size !== tags.length) return 'tags must not repeat';
  const length = tagsLength(tags);
  if (length > TAGS_MAX_CHARACTERS) return `the tags take ${length} characters, and YouTube accepts ${TAGS_MAX_CHARACTERS}`;
  return YOUTUBE_CATEGORIES.includes(categoria) ? null : `categoria must be one of YouTube's categories: ${YOUTUBE_CATEGORIES.join(', ')}`;
}

export const packagingTextProblem = (input) => requestProblem(input) ?? packagingProblem(input);

const completeSource = (source) => isObject(source) && SOURCE_FIELDS.every((field) => isLine(source[field]));

function sourcesOf(dir) {
  const file = videoPath(dir, DOSSIE);
  if (!isFile(file)) return { reason: 'no-dossie' };
  const dossie = readJson(file);
  if (!isObject(dossie) || !Array.isArray(dossie.afirmacoes)) return { reason: 'invalid-dossie' };
  const claims = dossie.afirmacoes.filter(isObject);
  const incomplete = claims.filter((claim) => !Array.isArray(claim.fontes) || claim.fontes.length === 0 || !claim.fontes.every(completeSource));
  if (incomplete.length > 0) return { reason: 'missing-source', extra: { afirmacoes: incomplete.map((claim) => claim.id ?? null) } };
  const listed = new Map();
  for (const claim of claims) {
    const cited = new Set();
    for (const source of claim.fontes) {
      const url = source.url.trim();
      const entry = listed.get(url) ?? { source, afirmacoes: 0, primaria: false };
      listed.set(url, { ...entry, afirmacoes: entry.afirmacoes + (cited.has(url) ? 0 : 1), primaria: entry.primaria || source.tipo === 'primaria' });
      cited.add(url);
    }
  }
  if (listed.size === 0) return { reason: 'no-sources' };
  const byWeight = [...listed.values()].sort((first, second) => second.afirmacoes - first.afirmacoes || Number(second.primaria) - Number(first.primaria));
  return { fontes: [...listed.values()].map(({ source }) => source), porPeso: byWeight.map(({ source }) => source) };
}

const sourceLine = ({
  titulo, editora, data, url,
}) => `- ${titulo} (${editora}, ${data}) ${url.trim()}`;

const countOfSources = (count) => `${count} ${count === 1 ? 'fonte' : 'fontes'}`;

// The publishers of the sources the description names with no address, each once with its count,
// as many as the line takes; the rest are a number at its end.
function publishersLine(sources) {
  const counted = new Map();
  for (const { editora } of sources) counted.set(nfc(editora.trim()), (counted.get(nfc(editora.trim())) ?? 0) + 1);
  const publishers = [...counted];
  const lineOf = (shown) => {
    const names = publishers.slice(0, shown).map(([editora, count]) => (count > 1 ? `${editora} (${count})` : editora));
    const unnamed = publishers.slice(shown).reduce((sum, [, count]) => sum + count, 0);
    if (unnamed > 0) names.push(shown > 0 ? `e mais ${countOfSources(unnamed)}` : countOfSources(unnamed));
    return `${OTHER_SOURCES} ${names.join('; ')}`;
  };
  let shown = publishers.length;
  while (shown > 0 && characterCount(lineOf(shown)) > OTHER_SOURCES_MAX_CHARACTERS) shown -= 1;
  return lineOf(shown);
}

function creditGaps({ dir, video, entradas }, cenas) {
  const used = entradas.filter((entry) => entry.colocacoes.some((place) => nfc(place.video) === video));
  const blank = used.filter((entry) => !isLine(entry.credito)).map((entry) => entry.id);
  const unrecorded = cenas.flatMap((cena, index) => {
    if (cena?.tipo !== 'arquivo') return [];
    const hash = typeof cena.ativo === 'string' ? hashEvenCleaned(dir, cena.ativo) : null;
    const recorded = hash !== null && entradas.some((entry) => nfc(entry.arquivo) === nfc(`videos/${video}/${cena.ativo}`) && entry.hash === hash);
    return recorded ? [] : [{ cena: index + 1, ativo: cena.ativo ?? null }];
  });
  const music = readJson(videoPath(dir, AUDIO_MIXADO_REGISTRO))?.musica;
  const unplacedMusic = music && !used.some((entry) => entry.id === music.id) ? music.id : null;
  return {
    entradas: blank, ativos: unrecorded, musica: unplacedMusic, missing: blank.length > 0 || unrecorded.length > 0 || unplacedMusic !== null,
  };
}

function chaptersOf(dir, duration) {
  const words = readJson(videoPath(dir, PALAVRAS));
  const script = fs.readFileSync(videoPath(dir, ROTEIRO), 'utf8');
  if (!Array.isArray(words)) return { aviso: 'chapters: the locked Narração has no word timings to place them' };
  const beats = beatsOf(script).filter((beat, index, all) => beat.indice < words.length && all[index + 1]?.indice !== beat.indice);
  if (beats.length === 0 || beats[0].indice !== 0) return { aviso: 'chapters: the first chapter must start at 0:00, so a "#" heading must come before the first narrated line' };
  const starts = beats.map((beat, index) => ({ titulo: beat.titulo, segundos: index === 0 ? 0 : Math.floor(words[beat.indice].s) }));
  const kept = [];
  starts.forEach((beat, index) => {
    const end = starts[index + 1]?.segundos ?? Math.floor(duration);
    if (kept.length === 0 || end - beat.segundos >= CHAPTER_MIN_SECONDS) kept.push(beat);
  });
  while (kept.length > 1 && kept[1].segundos - kept[0].segundos < CHAPTER_MIN_SECONDS) kept.splice(1, 1);
  if (kept.length < CHAPTER_MIN_COUNT) {
    return { aviso: `chapters: YouTube shows chapters only from ${CHAPTER_MIN_COUNT} of at least ${CHAPTER_MIN_SECONDS} seconds each, and the script's beats give ${kept.length}` };
  }
  return { capitulos: kept.map(({ titulo, segundos }) => ({ tempo: clockOf(segundos), titulo })) };
}

function thumbnailsOf(dir) {
  const style = thumbnailStyleOf(kitOfVideo(dir));
  const plan = style ? layoutPlanOf(dir, style) : { numbers: Array.from({ length: MINIATURAS_POR_VIDEO }, (_, index) => index + 1) };
  if (plan.refusal) return plan.refusal;
  const files = plan.numbers.map((number) => ({ number, arquivo: `${ENTREGA}/${miniaturaDoEntrega(number)}` }));
  const missing = files.filter(({ arquivo }) => !isFile(videoPath(dir, arquivo))).map(({ number }) => number);
  if (missing.length > 0) return { reason: 'thumbnails-missing', extra: { faltam: missing } };
  const sized = files.map(({ arquivo }) => ({ arquivo, bytes: fs.statSync(videoPath(dir, arquivo)).size }));
  const tooLarge = sized.filter(({ bytes }) => bytes > MINIATURA_MAXIMO_BYTES);
  if (tooLarge.length > 0) return { reason: 'thumbnail-too-large', extra: { miniaturas: tooLarge } };
  if (!style) return { miniaturas: sized.map(({ arquivo }) => arquivo) };
  const layouts = plan.recorded.map(({ arquivo, layout }) => ({ arquivo, layout }));
  return { miniaturas: sized.map(({ arquivo }) => arquivo), layouts, layoutsFaltando: plan.missingLayouts };
}

function sheetText({
  titulos, descricao, semEndereco, fontes, comentario, tags, categoria, miniaturas, layouts, usoDeIa,
}) {
  const scenes = (count) => `${count} ${count === 1 ? 'cena' : 'cenas'}`;
  const made = [
    ...(usoDeIa.cenas > 0 ? [`${scenes(usoDeIa.cenas)} com imagem gerada por IA`] : []),
    ...(usoDeIa.animacoesRealistas > 0 ? [`${scenes(usoDeIa.animacoesRealistas)} de animação 3D realista`] : []),
  ];
  const aiUse = made.length > 0
    ? `- Em Atributos, marque "AI use" como Sim: o Plano tem ${made.join(' e ')}.`
    : '- Em Atributos, confira o campo "AI use": o Plano não tem cena com imagem gerada por IA.';
  return [
    '# Folha de publicação',
    '',
    'Cole cada bloco no YouTube Studio. Nada daqui é enviado sozinho.',
    '',
    '## Títulos',
    '',
    ...titulos.map((title, index) => `${index + 1}. ${title}`),
    '',
    'Use os três no teste de títulos e miniaturas do YouTube.',
    '',
    '## Descrição',
    '',
    '```text',
    descricao,
    '```',
    '',
    ...(semEndereco.length > 0 ? [
      '## Fontes sem endereço na descrição',
      '',
      `As ${fontes} fontes não cabem nos ${DESCRIPTION_MAX_CHARACTERS} caracteres da descrição. ${fontes - semEndereco.length} estão nela com o endereço, e estas ${semEndereco.length} sem ele:`,
      '',
      ...semEndereco.map(sourceLine),
      '',
    ] : []),
    ...(tags ? [
      '## Tags',
      '',
      '```text',
      tags.join(', '),
      '```',
      '',
    ] : []),
    ...(categoria ? ['## Categoria', '', categoria, ''] : []),
    ...(comentario ? [
      '## Comentário fixado',
      '',
      'Os créditos não cabem na descrição. Publique este comentário no vídeo assim que ele estiver no ar e fixe-o no topo.',
      '',
      '```text',
      comentario,
      '```',
      '',
    ] : []),
    '## Miniaturas',
    '',
    ...miniaturas.map((miniatura) => `- ${miniatura}${layoutLabel(layouts, miniatura)}`),
    '',
    '## Antes de publicar',
    '',
    aiUse,
    ...(comentario ? ['- Depois de publicar, fixe o comentário com os créditos: a descrição aponta para ele.'] : []),
    '',
  ].join('\n');
}

const layoutLabel = (layouts, arquivo) => {
  const layout = layouts?.find((entry) => entry.arquivo === arquivo)?.layout;
  return layout ? ` (${layout})` : '';
};

function creditsRefusal(gaps) {
  return {
    reason: 'missing-credit',
    extra: { ativos: gaps.ativos, entradas: gaps.entradas, ...(gaps.musica !== null && { musica: gaps.musica }) },
  };
}

function textProblem(titulos, descricao) {
  const where = [...titulos.map((title, index) => [`titulos[${index}]`, title]), ['descricao', descricao]].find(([, text]) => ANGLE_BRACKET.test(text));
  if (where) return { reason: 'invalid-text', extra: { onde: where[0], message: 'YouTube does not accept "<" or ">" in a title or a description' } };
  const characters = characterCount(descricao);
  if (characters <= DESCRIPTION_MAX_CHARACTERS) return null;
  return {
    reason: 'description-too-long',
    extra: {
      caracteres: characters, limite: DESCRIPTION_MAX_CHARACTERS, message: 'the description is too long even with the credits of the pictures out of it and a single source with its address: the summary has to be shorter',
    },
  };
}

function sheetInputs(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (!tem(tipo, 'canal')) return refuse(semRecurso(tipo, 'canal'));
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (isShort(record)) return refuse('not-long-video', { videoLongo: record.videoLongo });
  const lock = lockOf(dir);
  if (!lock) return refuse('narracao-not-locked');
  if (!isFile(videoPath(dir, ROTEIRO))) return refuse('no-roteiro');

  const sources = sourcesOf(dir);
  if (sources.reason) return refuse(sources.reason, sources.extra);
  const registro = openProjeto(folder, projetoNome);
  if (registro.refusal) return { refusal: registro.refusal };
  const plano = readJson(videoPath(dir, PLANO));
  const cenas = Array.isArray(plano?.cenas) ? plano.cenas : [];
  const gaps = creditGaps({ dir, video, entradas: registro.entradas }, cenas);
  if (gaps.missing) {
    const credits = creditsRefusal(gaps);
    return refuse(credits.reason, credits.extra);
  }
  const thumbnails = thumbnailsOf(dir);
  if (thumbnails.reason) return refuse(thumbnails.reason, thumbnails.extra);
  return {
    projeto, video, dir, lock, cenas, sources, thumbnails,
  };
}

const descriptionOf = ({
  resumo, fontes, semEndereco = [], creditos, chapters,
}) => [
  resumo.trim(),
  ['Fontes', ...fontes.map(sourceLine), ...(semEndereco.length > 0 ? [publishersLine(semEndereco)] : [])].join('\n'),
  creditos,
  chapters.capitulos ? ['Capítulos', ...chapters.capitulos.map(({ tempo, titulo }) => `${tempo} ${titulo}`)].join('\n') : null,
].filter(Boolean).join('\n\n');

const fits = (descricao) => characterCount(descricao) <= DESCRIPTION_MAX_CHARACTERS;

// The description with as many sources as YouTube's limit takes. The ones that hold up most of
// the script keep their line, in the order the script cites them, and the others are named by
// publisher. No licence asks for a source, so only the sources give way here, never a credit.
function fittedDescription({ sources: { fontes, porPeso }, ...rest }) {
  let descricao = descriptionOf({ ...rest, fontes });
  let semEndereco = [];
  for (let kept = fontes.length - 1; kept > 0 && !fits(descricao); kept -= 1) {
    const heaviest = new Set(porPeso.slice(0, kept));
    semEndereco = fontes.filter((source) => !heaviest.has(source));
    descricao = descriptionOf({ ...rest, fontes: fontes.filter((source) => heaviest.has(source)), semEndereco });
  }
  return { descricao, semEndereco };
}

export function buildSheet(folder, projetoNome, videoNome, request) {
  const inputs = sheetInputs(folder, projetoNome, videoNome);
  if (inputs.refusal) return inputs;
  const {
    projeto, video, dir, lock, cenas, sources, thumbnails,
  } = inputs;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  const credits = creditosDoVideo(folder, projetoNome, videoNome);
  if (!credits.generated) return { refusal: credits };
  const allCredits = blocoDosCreditos(credits.linhas);
  const chapters = chaptersOf(dir, lock.duracaoSeg);
  // The credits go in the description while it fits YouTube's limit; past it, the credits of the
  // pictures move whole to a comment pinned on the Vídeo, and the description keeps the music's
  // credit (where a music library asks for it) and says where the rest are. When the sources alone
  // are still too long for it, some of them give way.
  const moved = credits.resto.length > 0 && !fits(descriptionOf({
    resumo: request.resumo, fontes: sources.fontes, creditos: allCredits, chapters,
  }));
  const { descricao, semEndereco } = fittedDescription({
    resumo: request.resumo,
    sources,
    creditos: moved ? [blocoDosCreditos(credits.musica), CREDITS_IN_COMMENT].filter(Boolean).join('\n') : allCredits,
    chapters,
  });
  const comentario = moved ? blocoDosCreditos(credits.resto) : null;
  const invalid = textProblem(request.titulos, descricao);
  if (invalid) return refuse(invalid.reason, invalid.extra);
  if (comentario && characterCount(comentario) > COMMENT_MAX_CHARACTERS) {
    return refuse('credits-too-long', { caracteres: characterCount(comentario), limite: COMMENT_MAX_CHARACTERS, message: 'the credits fit neither in the description nor in one comment' });
  }

  // YouTube asks about any realistic scene that did not happen, whichever tool made it.
  const realistic = cenas.filter((cena) => isAnimation(cena) && cena.nivel === REALISTA).length;
  const usoDeIa = { cenas: cenas.filter((cena) => cena?.tipo === 'ia').length, ...(realistic > 0 && { animacoesRealistas: realistic }) };
  const { miniaturas, layouts, layoutsFaltando } = thumbnails;
  return {
    dir,
    text: sheetText({
      titulos: request.titulos, descricao, semEndereco, fontes: sources.fontes.length, comentario, tags: request.tags ?? null, categoria: request.categoria ?? null, miniaturas, layouts, usoDeIa,
    }),
    report: {
      projeto,
      video,
      arquivo: `${ENTREGA}/${FOLHA_DE_PUBLICACAO}`,
      titulos: request.titulos,
      descricao,
      comentarioFixado: comentario,
      tags: request.tags ?? [],
      categoria: request.categoria ?? null,
      capitulos: chapters.capitulos ?? [],
      fontes: sources.fontes.length,
      ...(semEndereco.length > 0 && {
        fontesSemEndereco: semEndereco.map(({
          titulo, editora, data, url,
        }) => ({
          titulo, editora, data, url: url.trim(),
        })),
      }),
      creditos: credits.linhas.length,
      miniaturas,
      ...(layouts && { layouts }),
      ...(layoutsFaltando?.length > 0 && { layoutsFaltando }),
      usoDeIa,
      avisos: chapters.aviso ? [chapters.aviso] : [],
    },
  };
}

const PACKAGING_DIFFERS = 'the titles, summary, tags and category of the sheet are the packaging the Estrategista de embalagem recorded: ask it for the change, record it with registrar-embalagem, and ask for the sheet again';

function sheetRequest(folder, projetoNome, videoNome, requestText) {
  const found = findVideo(folder, projetoNome, videoNome);
  const recorded = found.refusal ? null : packagingOf(found.dir);
  if (requestText === undefined) {
    if (found.refusal) return { refusal: found.refusal };
    const context = { projeto: found.projeto, video: found.video };
    return recorded ? { input: packagingTextOf(recorded) } : { refusal: { reason: 'no-embalagem', ...context, message: 'no packaging is recorded for this Vídeo: ask the Estrategista de embalagem for it, record it with registrar-embalagem, or pass the request' } };
  }
  const { input, problem } = readInput(requestText, REQUEST_FIELDS, REQUEST_FIELDS);
  const invalid = problem ?? packagingTextProblem(input);
  if (invalid) return { refusal: { reason: 'invalid-input', message: invalid } };
  if (!recorded) return { input };
  if (!samePackagingText(tidyPackagingText(input), recorded)) {
    return { refusal: { reason: 'packaging-differs', projeto: found.projeto, video: found.video, message: PACKAGING_DIFFERS } };
  }
  return { input: packagingTextOf(recorded) };
}

export function folhaDePublicacao(folder, projetoNome, videoNome, requestText) {
  const requested = sheetRequest(folder, projetoNome, videoNome, requestText);
  if (requested.refusal) return { generated: false, ...requested.refusal };
  const { input } = requested;
  const built = buildSheet(folder, projetoNome, videoNome, input);
  if (built.refusal) return { generated: false, ...built.refusal };
  const { dir, text, report } = built;
  fs.mkdirSync(videoPath(dir, ENTREGA), { recursive: true });
  fs.writeFileSync(videoPath(dir, `${ENTREGA}/${FOLHA_DE_PUBLICACAO}`), text);
  fs.writeFileSync(videoPath(dir, FOLHA_DE_PUBLICACAO_PEDIDO), `${JSON.stringify({ ...input, geradaEm: new Date().toISOString() }, null, 2)}\n`);
  return { generated: true, ...report };
}

export function folhaProblem(folder, projetoNome, videoNome, dir) {
  const sheet = videoPath(dir, `${ENTREGA}/${FOLHA_DE_PUBLICACAO}`);
  const request = readJson(videoPath(dir, FOLHA_DE_PUBLICACAO_PEDIDO));
  if (!isFile(sheet) || !isObject(request)) return { reason: 'no-folha' };
  const recorded = packagingOf(dir);
  if (recorded && (packagingTextProblem(request) !== null || !samePackagingText(tidyPackagingText(request), recorded))) {
    return { reason: 'stale-folha', motivo: 'packaging-changed' };
  }
  const built = buildSheet(folder, projetoNome, videoNome, request);
  if (built.refusal) return { reason: 'stale-folha', motivo: built.refusal.reason };
  return built.text === fs.readFileSync(sheet, 'utf8') ? { report: built.report } : { reason: 'stale-folha', motivo: 'changed' };
}
