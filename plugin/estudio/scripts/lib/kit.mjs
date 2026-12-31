// The Kit de marca: the machine-readable identity of a Projeto (`projetos/<p>/kit.json`).
// The Remotion compositions and the Guardião da marca read the same values, so the schema is
// checked here, deterministically, instead of trusted. The field-by-field description the
// Entrevistador follows lives in skills/novo-projeto/references/kit-schema.md.
//
// Keys are pt-BR, like every document in the Estúdio. Unknown keys are allowed, so later
// stages (Kit learnings, Notion) can add fields without breaking older Estúdios.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KIT, KIT_ASSETS, MUSICA, VIDEO_KIT } from './layout.mjs';
import { DEFAULT_TIPO } from './tipo.mjs';
import { NOMES_DE_TOM } from './tom.mjs';
import { isIsoDate, isLine, isObject, readJson } from './valores.mjs';

const KIT_SCHEMA_VERSION = 1;
export const FORMATOS = ['9:16', '16:9', '1:1'];
export const LAYOUT_DA_COLAGEM = 'colagem';
export const LAYOUTS_DE_MINIATURA = [LAYOUT_DA_COLAGEM, 'objeto-gigante', 'antes-e-depois', 'documento', 'mapa'];
// no-app: she adds the music herself in Instagram/TikTok (trending audio, no copyright mute).
const POLITICAS_MUSICA = ['no-app', 'arquivo-dela', 'sem-musica'];
// The platforms a Projeto posts on; the Social media writes a Texto do post for each of them.
export const PLATAFORMAS = ['reels', 'tiktok', 'shorts'];

// The platforms of a Kit. A Kit without the field (made before it existed) posts on all three.
export const plataformasDoKit = (kit) => [...(kit?.plataformas ?? PLATAFORMAS)];

// A complete, valid Kit: what "decide você" answers when she has no preference.
// Vertical 9:16 and music added by her in the app are the spec's defaults. It lives in the
// Remotion template, which previews it before any Projeto exists, so both read one file.
const DEFAULT_KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'template', 'src', '_shared', 'kit-padrao.json');

const NARRADO_DEFAULTS = {
  formato: '16:9',
  entregaveis: { formatos: ['16:9', '9:16'], overlays: false },
  musica: { politica: 'arquivo-dela' },
  plataformas: ['shorts'],
  canal: {
    nicho: '',
    subnicho: '',
    idioma: 'pt-BR',
    cadencia: { videosPorSemana: null, horario: '' },
    template: {
      duracaoMin: null,
      palavrasPorMinuto: null,
      aberturaSeg: null,
      teseSeg: null,
      rehookMin: null,
      arco: [],
      planosPorMinuto: null,
      mixDeAtivos: [],
      loudnessLufs: null,
      formulaDoTitulo: '',
    },
    voz: { provedor: null, voz: null, estilo: '' },
    visual: {
      receita: 'C', estilo: '', ancoras: [], tom: 'claro',
    },
    pastaDeMusica: MUSICA,
    custo: { porVideo: null, porMes: null },
    segundaOpiniaoGemini: false,
  },
};

// A Ficção Projeto has no `canal` block: its series, characters and rules live in its own files.
const FICCAO_DEFAULTS = {
  formato: '16:9',
  entregaveis: { formatos: ['16:9', '9:16'], overlays: false },
  musica: { politica: 'arquivo-dela' },
  plataformas: ['shorts'],
};

const DEFAULTS_BY_TIPO = { narrado: NARRADO_DEFAULTS, ficcao: FICCAO_DEFAULTS };

const HIGHLIGHTED_WORD = 'palavra-destacada';

// The captions the studio gives a Short, watched on a phone over photographs: large capitals in the
// title font, a black outline and the spoken word in yellow. The Kit's `legendas.curtos` changes any
// of them, and `null` there keeps the captions of the long Vídeo.
const SHORT_CAPTIONS = {
  ativas: true,
  estilo: HIGHLIGHTED_WORD,
  fonte: 'titulo',
  tamanho: 104,
  cor: '#FFFFFF',
  destaque: '#FFD700',
  caixaAlta: true,
  palavrasPorVez: 3,
  contorno: '#000000',
};

export function shortCaptionsOf(kit) {
  const { curtos, ...legendas } = kit.legendas;
  return curtos === null ? legendas : { ...legendas, ...SHORT_CAPTIONS, ...curtos };
}

// The Kit a Short follows, made from the Kit of its Projeto or of its long Vídeo, and where its
// captions came from: the studio's own, the Kit's `legendas.curtos` or the long Vídeo's.
export function kitOfShort(kit) {
  const { curtos } = kit.legendas;
  const source = curtos === undefined ? 'estudio' : 'kit';
  return { kit: { ...kit, legendas: shortCaptionsOf(kit) }, legendas: curtos === null ? 'video-longo' : source };
}

export function defaultKit(tipo = DEFAULT_TIPO) {
  const kit = JSON.parse(fs.readFileSync(DEFAULT_KIT, 'utf8'));
  const defaults = DEFAULTS_BY_TIPO[tipo];
  if (!defaults) return kit;
  return { ...kit, legendas: { ...kit.legendas, contorno: '#000000' }, ...structuredClone(defaults) };
}

// ---- checkers: each returns null when the value is fine, or a plain problem ----
const oneOf = (values) => (v) => (values.includes(v) ? null : `must be one of: ${values.join(', ')}`);
const text = (v) => (typeof v === 'string' ? null : 'must be text');
const flag = (v) => (typeof v === 'boolean' ? null : 'must be true or false');
const positive = (v) => (typeof v === 'number' && v > 0 ? null : 'must be a number above 0');
const positiveInt = (v) => (Number.isInteger(v) && v > 0 ? null : 'must be a whole number above 0');
const weight = (v) => (Number.isInteger(v) && v >= 100 && v <= 900 ? null : 'must be a font weight from 100 to 900');
const positiveOrNull = (v) => (v === null || (typeof v === 'number' && v > 0) ? null : 'must be a number above 0, or null');
const language = (v) => (typeof v === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v) ? null : 'must be a language code like "pt-BR"');
const nameOrNull = (what) => (v) => (v === null || (typeof v === 'string' && v.trim() !== '') ? null : `must be the name of a ${what}, or null`);
const share = (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? null : 'must be a share from 0 to 1');
const loudness = (v) => (v === null || (typeof v === 'number' && v >= -40 && v <= 0) ? null : 'must be a loudness in LUFS from -40 to 0, or null');
const amountOrNull = (message) => (v) => (v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0) ? null : message);
const dollars = amountOrNull('must be an amount in dollars (0 or more), or null');
const budget = amountOrNull('must be a number of credits (0 or more) or null');
const isColor = (v) => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v);
const color = (v) => (isColor(v) ? null : 'must be a color like "#1A2B3C"');
const isoDateOrNull = (v) => (v === null || isIsoDate(v) ? null : 'must be a date (ISO) or null');
const orNull = (check) => (v, ...rest) => (v === null ? null : check(v, ...rest));
const listOf = (check) => (v, ctx, where) => {
  if (!Array.isArray(v)) return 'must be a list';
  v.forEach((item, i) => ctx.check(check, item, `${where}[${i}]`));
  return null;
};
const nonEmptyListOf = (check) => (v, ctx, where) => (Array.isArray(v) && v.length === 0 ? 'must list at least one' : listOf(check)(v, ctx, where));
// A field an older Kit may lack: fine when absent, checked when present.
const optional = (check) => Object.assign((...args) => check(...args), { optional: true });
const noRepeats = (check) => (v, ctx, where) => (Array.isArray(v) && new Set(v).size < v.length ? 'must not repeat a value' : check(v, ctx, where));
const shape = (fields) => (v, ctx, where) => {
  if (!isObject(v)) return 'must be an object';
  for (const [key, check] of Object.entries(fields)) {
    if (check.optional && !(key in v)) continue;
    ctx.check(check, v[key], `${where}.${key}`, key in v);
  }
  return null;
};
// A map whose keys she names (color names, recording setups) and whose values share a check.
const mapOf = (check, required = []) => (v, ctx, where) => {
  if (!isObject(v)) return 'must be an object';
  for (const key of required) if (!(key in v)) ctx.problem(`${where}.${key}`, 'is missing');
  for (const [key, value] of Object.entries(v)) ctx.check(check, value, `${where}.${key}`);
  return null;
};
// A file stored in the Projeto's assets folder, referenced by its path from the Projeto.
const asset = (v, ctx) => {
  if (typeof v !== 'string') return 'must be a file path like "kit/logo.png"';
  const parts = v.split('/');
  if (parts[0] !== KIT_ASSETS || parts.length < 2 || parts.includes('..') || v.includes('\\')) {
    return `must be a path inside the "${KIT_ASSETS}/" folder, like "${KIT_ASSETS}/logo.png"`;
  }
  return fs.existsSync(path.join(ctx.projetoDir, ...parts)) ? null : `file not found: ${v}`;
};
const fraction = (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? null : 'must be a fraction of the frame, from 0 to 1');
const fractionAboveZero = (v) => (typeof v === 'number' && v > 0 && v <= 1 ? null : 'must be a fraction of the frame above 0');
const faceZone = shape({ x: fraction, y: fraction, largura: fraction, altura: fraction });
const font = shape({ familia: text, peso: weight, arquivo: orNull(asset) });

const PLATAFORMAS_CHECK = optional(noRepeats(nonEmptyListOf(oneOf(PLATAFORMAS))));

// Whether a Kit's `plataformas` is usable, by the same rule the Kit validation applies: absent
// (all three), or a non-empty list of known platforms without repeats.
export function plataformasValidas(kit) {
  if (!isObject(kit)) return false;
  if (!('plataformas' in kit)) return true;
  let ok = true;
  const ctx = { problem: () => { ok = false; }, check(checker, value, where) { if (checker(value, this, where)) ok = false; } };
  ctx.check(PLATAFORMAS_CHECK, kit.plataformas, '.plataformas');
  return ok;
}

const VISUAL_RECIPES = ['A', 'B', 'C'];
export const MAC_KEEPS_PIPER = process.platform === 'darwin';
export const SPEECH_PROVIDERS = ['google-tts', 'azure-speech', 'elevenlabs', 'gemini', 'kokoro', ...(MAC_KEEPS_PIPER ? ['piper'] : [])];
export const RETIRED_SPEECH_PROVIDERS = MAC_KEEPS_PIPER ? [] : ['piper'];
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

const musicFolder = (v, ctx) => {
  const parts = typeof v === 'string' ? v.split('/') : [];
  const inside = parts.length > 0 && !parts.some((part) => ['', '.', '..'].includes(part)) && !v.includes('\\') && !v.includes(':');
  if (!inside) return 'must be a folder inside the Projeto, like "musica"';
  return fs.statSync(path.join(ctx.projetoDir, ...parts), { throwIfNoEntry: false })?.isDirectory() ? null : `folder not found: ${v}`;
};

const speechProvider = (v) => (v === null || SPEECH_PROVIDERS.includes(v) || RETIRED_SPEECH_PROVIDERS.includes(v) ? null : `must be one of: ${SPEECH_PROVIDERS.join(', ')}, or null`);
const voice = (v, ctx, where) => {
  const message = shape({ provedor: speechProvider, voz: nameOrNull('voice'), estilo: text })(v, ctx, where);
  if (message) return message;
  return (v.provedor === null) === (v.voz === null) ? null : 'must set provedor and voz together, or neither';
};

const optionName = (v) => (isLine(v) ? null : 'must be one line of text');
const optionNames = optional(noRepeats(listOf(optionName)));
const arcOption = shape({ nome: optionName, beats: nonEmptyListOf(optionName) });
const arcOptions = optional((v, ctx, where) => {
  const message = listOf(arcOption)(v, ctx, where);
  if (message) return message;
  const names = v.map((arc) => arc?.nome);
  return new Set(names).size < names.length ? 'must not repeat an arc name' : null;
});

const assetMixItem = shape({ ativo: text, parte: share });
const assetMix = (v, ctx, where) => {
  if (!Array.isArray(v)) return 'must be a list';
  v.forEach((item, i) => ctx.check(assetMixItem, item, `${where}[${i}]`));
  if (v.length === 0) return null;
  const kinds = v.map((item) => item?.ativo);
  if (new Set(kinds).size < kinds.length) ctx.problem(where, 'must not repeat an asset kind');
  const total = v.reduce((sum, item) => sum + (isNumber(item?.parte) ? item.parte : 0), 0);
  return Math.abs(total - 1) <= 0.01 ? null : 'must add up to 1';
};

const MAX_TILT_DEGREES = 15;
const tilt = (v) => (isNumber(v) && Math.abs(v) <= MAX_TILT_DEGREES ? null : `must be a tilt in degrees from -${MAX_TILT_DEGREES} to ${MAX_TILT_DEGREES}`);

const darkArea = (v, ctx, where) => {
  const message = shape({
    x: fraction, y: fraction, largura: fractionAboveZero, altura: fractionAboveZero,
  })(v, ctx, where);
  if (message) return message;
  const measured = [v.x, v.y, v.largura, v.altura].every(isNumber);
  return measured && (v.x + v.largura > 1 || v.y + v.altura > 1) ? 'must stay inside the frame: x plus largura, and y plus altura, are at most 1' : null;
};

const THUMBNAIL_STYLE_SHAPE = shape({
  fonte: font,
  cores: shape({ claro: color, escuro: color, destaque: color }),
  caixa: shape({ margemX: positiveInt, margemY: positiveInt }),
  moldura: positiveInt,
  inclinacao: tilt,
  areaEscura: darkArea,
  layouts: noRepeats(nonEmptyListOf(oneOf(LAYOUTS_DE_MINIATURA))),
});

const checkThumbnailStyle = (v, ctx, where) => {
  const message = THUMBNAIL_STYLE_SHAPE(v, ctx, where);
  if (message) return message;
  const { claro, escuro, destaque } = v.cores;
  if ([claro, escuro, destaque].some((value) => color(value))) return null;
  if (contrastRatio(escuro, destaque) < TITLE_CONTRAST_MIN) ctx.problem(`${where}.cores`, `escuro (${escuro}) and destaque (${destaque}) have less than ${TITLE_CONTRAST_MIN}:1 contrast: the phrase in the box could not be read`);
  if (contrastRatio(claro, escuro) < TITLE_CONTRAST_MIN) ctx.problem(`${where}.cores`, `claro (${claro}) and escuro (${escuro}) have less than ${TITLE_CONTRAST_MIN}:1 contrast: the phrase outside the box could not be read`);
  return null;
};

const CANAL_SHAPE = shape({
  nicho: text,
  subnicho: text,
  idioma: language,
  cadencia: shape({ videosPorSemana: positiveOrNull, horario: text }),
  template: shape({
    duracaoMin: positiveOrNull,
    palavrasPorMinuto: positiveOrNull,
    aberturaSeg: positiveOrNull,
    teseSeg: positiveOrNull,
    rehookMin: positiveOrNull,
    arco: listOf(text),
    planosPorMinuto: positiveOrNull,
    mixDeAtivos: assetMix,
    loudnessLufs: loudness,
    formulaDoTitulo: text,
    aberturas: optionNames,
    arcos: arcOptions,
    formulasDeTitulo: optionNames,
  }),
  voz: voice,
  visual: shape({
    receita: oneOf(VISUAL_RECIPES), estilo: text, ancoras: listOf(asset), tom: optional(oneOf(NOMES_DE_TOM)),
  }),
  pastaDeMusica: musicFolder,
  custo: shape({ porVideo: dollars, porMes: dollars }),
  segundaOpiniaoGemini: flag,
  convite: optional(flag),
  miniatura: optional(checkThumbnailStyle),
});

const checkCanal = (v, ctx, where) => {
  const message = CANAL_SHAPE(v, ctx, where);
  const custo = isObject(v?.custo) ? v.custo : {};
  if (!message && isNumber(custo.porVideo) && isNumber(custo.porMes) && custo.porMes < custo.porVideo) {
    ctx.problem(`${where}.custo.porMes`, 'must not be below canal.custo.porVideo');
  }
  return message;
};

export function channelAnswerProblems(kit) {
  return ['nicho', 'subnicho']
    .filter((key) => typeof kit?.canal?.[key] !== 'string' || kit.canal[key].trim() === '')
    .map((key) => `canal.${key} must be answered in the interview`);
}

export const LEGIBLE_CAPTION_PX = 40;

const legibleCaption = (v) => {
  if (typeof v !== 'number' || !(v > 0)) return 'must be a number above 0';
  return v >= LEGIBLE_CAPTION_PX ? null : `must be at least ${LEGIBLE_CAPTION_PX} (px on the frame's short side at 1080 px, in every Formato)`;
};

const CAPTION_FIELDS = {
  ativas: flag, estilo: text, fonte: oneOf(['titulo', 'texto']), tamanho: legibleCaption,
  cor: color, destaque: orNull(color), posicao: oneOf(['superior', 'centro', 'inferior']),
  caixaAlta: flag, palavrasPorVez: positiveInt, contorno: optional(orNull(color)),
};
const anyOf = (fields) => shape(Object.fromEntries(Object.entries(fields).map(([key, check]) => [key, optional(check)])));
const CAPTION_SHAPE = shape({ ...CAPTION_FIELDS, curtos: optional(orNull(anyOf(CAPTION_FIELDS))) });

// The colours the captions are drawn in: `destaque` only in the style that highlights the spoken word.
export const captionColorsOf = (legendas) => (legendas?.estilo === HIGHLIGHTED_WORD ? ['cor', 'destaque'] : ['cor'])
  .map((campo) => ({ campo, cor: legendas?.[campo] })).filter(({ cor }) => isColor(cor));

const checkOutline = (legendas, ctx, where) => {
  if (!isColor(legendas?.contorno)) return;
  captionColorsOf(legendas).filter(({ cor }) => contrastRatio(cor, legendas.contorno) < TITLE_CONTRAST_MIN)
    .forEach(({ campo, cor }) => ctx.problem(`${where}.contorno`, `(${legendas.contorno}) and ${campo} (${cor}) have less than ${TITLE_CONTRAST_MIN}:1 contrast: the outline would not make the captions readable`));
};

const checkCaptions = (v, ctx, where) => {
  const message = CAPTION_SHAPE(v, ctx, where);
  if (message) return message;
  checkOutline(v, ctx, where);
  if (isObject(v.curtos)) checkOutline(shortCaptionsOf({ legendas: v }), ctx, `${where}.curtos`);
  return null;
};

const KIT_SHAPE = shape({
  schemaVersion: (v) => (v === KIT_SCHEMA_VERSION ? null : `must be ${KIT_SCHEMA_VERSION}`),
  aprovadoEm: isoDateOrNull,
  formato: oneOf(FORMATOS),
  cores: mapOf(color, ['primaria', 'destaque', 'fundo', 'texto']),
  tipografia: shape({ titulo: font, texto: font, escala: mapOf(positive, ['titulo', 'corpo']) }),
  legendas: checkCaptions,
  movimento: shape({
    intensidade: oneOf(['sutil', 'equilibrada', 'dominante']),
    ritmo: oneOf(['calmo', 'equilibrado', 'acelerado']),
    entradaMs: positiveInt, transicao: text, recursos: listOf(text),
  }),
  camera: shape({ comportamento: text, enquadramento: text }),
  zonaDoRosto: mapOf(faceZone),
  imagens: shape({ prints: text, interacao: text }),
  som: shape({ efeitos: text }),
  musica: shape({ politica: oneOf(POLITICAS_MUSICA) }),
  entregaveis: shape({ formatos: nonEmptyListOf(oneOf(FORMATOS)), overlays: flag }),
  plataformas: PLATAFORMAS_CHECK,
  creditos: shape({ porVideo: budget, porMes: budget }),
  fazer: listOf(text),
  evitar: listOf(text),
  glossario: listOf(text),
  referencias: listOf(shape({ arquivo: asset, nota: text })),
  ativos: shape({ logos: listOf(asset), fontes: listOf(asset), cartaoFinal: orNull(asset), outros: listOf(asset) }),
});

export const TITLE_CONTRAST_MIN = 3;

const channelLuminance = (hex) => {
  const value = parseInt(hex, 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

export const luminanceOf = (color) => {
  const [red, green, blue] = [1, 3, 5].map((at) => channelLuminance(color.slice(at, at + 2)));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

export const contrastOfLuminances = (one, other) => (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);

export const contrastRatio = (one, other) => contrastOfLuminances(luminanceOf(one), luminanceOf(other));

function titleContrastProblem(cores) {
  const { primaria, texto, fundo } = cores ?? {};
  if ([primaria, texto, fundo].some((value) => color(value))) return null;
  if (Math.max(contrastRatio(primaria, fundo), contrastRatio(texto, fundo)) >= TITLE_CONTRAST_MIN) return null;
  return `cores.primaria (${primaria}) and cores.texto (${texto}) are both under ${TITLE_CONTRAST_MIN}:1 contrast against cores.fundo (${fundo}): a title drawn on the background would not be readable`;
}

// Every problem of a parsed kit.json, as plain `field: problem` messages. `projetoDir`
// is the Projeto folder, where asset paths must resolve.
export function validateKit(kit, projetoDir, tipo = DEFAULT_TIPO) {
  const problems = [];
  const ctx = {
    projetoDir,
    problem: (where, message) => problems.push(`${where.replace(/^\./, '') || 'kit'} ${message}`),
    check(checker, value, where, present = true) {
      if (!present) return this.problem(where, 'is missing');
      const message = checker(value, this, where);
      if (message) this.problem(where, message);
    },
  };
  ctx.check(KIT_SHAPE, kit, '');
  if (isObject(kit) && tipo === 'narrado') ctx.check(checkCanal, kit.canal, '.canal', 'canal' in kit);
  if (isObject(kit) && ['gravado', 'ficcao'].includes(tipo) && 'canal' in kit) ctx.problem('.canal', 'is only for a Narrado Projeto');
  // The default Formato is the one every Vídeo gets unless she asks, so it must be delivered.
  const formatos = kit?.entregaveis?.formatos;
  if (FORMATOS.includes(kit?.formato) && Array.isArray(formatos) && formatos.length > 0 && !formatos.includes(kit.formato)) {
    problems.push(`formato ${JSON.stringify(kit.formato)} must be listed in entregaveis.formatos`);
  }
  const contrast = isObject(kit) ? titleContrastProblem(kit.cores) : null;
  if (contrast) problems.push(contrast);
  return problems;
}

export const thumbnailStyleOf = (kit) => kit?.canal?.miniatura ?? null;

export const SINGLE_ARC_NAME = 'arco do canal';

const namesOf = (list) => (Array.isArray(list) ? list.filter(isLine).map((name) => name.trim()) : []);

export const openingsOf = (kit) => namesOf(kit?.canal?.template?.aberturas);

export function arcsOf(kit) {
  const template = kit?.canal?.template;
  const listed = Array.isArray(template?.arcos)
    ? template.arcos.filter((arc) => isObject(arc) && isLine(arc.nome) && namesOf(arc.beats).length > 0)
    : [];
  if (listed.length > 0) return listed.map((arc) => ({ nome: arc.nome.trim(), beats: namesOf(arc.beats) }));
  const beats = namesOf(template?.arco);
  return beats.length > 0 ? [{ nome: SINGLE_ARC_NAME, beats }] : [];
}

export function titleFormulasOf(kit) {
  const template = kit?.canal?.template;
  const listed = namesOf(template?.formulasDeTitulo);
  if (listed.length > 0) return listed;
  return isLine(template?.formulaDoTitulo) ? [template.formulaDoTitulo.trim()] : [];
}

export const thumbnailStyleProblems = (style, projetoDir) => validateKit({ canal: { miniatura: style } }, projetoDir, 'narrado')
  .filter((problem) => problem.startsWith('canal.miniatura'));

export function retiredVoiceOf(kit) {
  const voice = kit?.canal?.voz;
  return RETIRED_SPEECH_PROVIDERS.includes(voice?.provedor) ? { provedor: voice.provedor, voz: voice.voz } : null;
}

export const DEFAULT_LOUDNESS_LUFS = -14;

export const loudnessTargetOf = (kit) => kit?.canal?.template?.loudnessLufs ?? DEFAULT_LOUDNESS_LUFS;

// The Kit a Vídeo follows, given its folder (`projetos/<p>/videos/<v>`): its own Kit snapshot when
// it has one, else its Projeto's. Undefined when the file is missing or not JSON.
export function kitOfVideo(videoDir) {
  return readJson(kitFileOfVideo(videoDir));
}

// A long Vídeo of a Narrado Projeto is a 16:9 one. Under a Kit that delivers no 16:9, a Vídeo that is
// no Short stands alone: it has no packaging sheet, no thumbnails and no Shorts of its own. A Kit
// that cannot be read, or whose Formatos are not all known ones, is held as one that delivers it.
const LONG_FORMATO = '16:9';
export function deliversLongVideo(kit) {
  const formatos = kit?.entregaveis?.formatos;
  const isKnown = Array.isArray(formatos) && formatos.length > 0 && formatos.every((formato) => FORMATOS.includes(formato));
  return !isKnown || kit.formato === LONG_FORMATO || formatos.includes(LONG_FORMATO);
}

export function kitFileOfVideo(videoDir) {
  const own = path.join(videoDir, VIDEO_KIT);
  return fs.existsSync(own) ? own : path.join(videoDir, '..', '..', KIT);
}
