import fs from 'node:fs';
import { jsonDigestOf, sha256IfPresent } from '../../mcp/file-hash.mjs';
import { isNumber, triggerProblem } from './gatilho.mjs';
import { PLANO } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  isFile, isLine, isObject, isPositiveNumber, isText, readJson,
} from './valores.mjs';
import { isCollage } from './visuais.mjs';

// A stage is a drawing (`desenho`, an SVG) or a quick maquette (`maquete`, measures in a JSON) that
// one or more shots of a Narrado Vídeo share. Its file says what stands on it, and the `passos` of
// each shot, in the framing file, what happens to it as the words are said (ADR 0031). Mirrored
// from template/src/_shared (palco.ts, maquete-pecas.ts); tests/palco.test.mjs holds the copies together.
export const STAGE_KINDS = ['desenho', 'maquete'];
export const isStage = (cena) => STAGE_KINDS.includes(cena?.tipo);
// Whether a shot goes on where the shot before it stopped, on one drawing, one maquette or one paper
// table of a collage: the viewer sees no cut there.
export const followsStage = (cenas, index) => index > 0 && (isCollage(cenas[index]) ? isCollage(cenas[index - 1]) : sharesStage(cenas, index));
const sharesStage = (cenas, index) => isStage(cenas[index]) && isText(cenas[index].ativo) && cenas[index - 1]?.ativo === cenas[index].ativo;

// The shot that opens the drawing, the maquette or the collage a shot goes on with; itself when it opens one.
export function openerOf(cenas, index) {
  let first = index;
  while (followsStage(cenas, first)) first -= 1;
  return first;
}

// The shots a frame of the Vídeo is drawn from: the one it falls in and, on a stage or a collage,
// the others that share it. Null when it falls in none.
export function shotsDrawnAt(cenas, frame, fps) {
  const at = cenas.findIndex(({ inicio, fim }) => frame >= Math.round(inicio * fps) && frame < Math.round(fim * fps));
  if (at < 0) return null;
  const all = cenas.map((_, index) => index);
  if (isStage(cenas[at])) return all.filter((index) => cenas[index].ativo === cenas[at].ativo);
  let last = at;
  while (last + 1 < cenas.length && followsStage(cenas, last + 1)) last += 1;
  return all.slice(openerOf(cenas, at), last + 1);
}

const STAGE_FILE = {
  desenho: { pattern: /^construcao\/desenhos\/[^/\\]+\.svg$/, place: 'construcao/desenhos/<nome>.svg' },
  maquete: { pattern: /^construcao\/maquetes\/[^/\\]+\.json$/, place: 'construcao/maquetes/<nome>.json' },
};
export const LONGEST_STAGE_TEXT = 40;
const LARGEST_DRAWING_BYTES = 400 * 1024;
const SMALLEST_TEXT_SHARE = 0.033;
const LONGEST_STEP_SECONDS = 20;
const MEASURE_TOLERANCE = 0.1;
const NO_LATEST_START = Number.POSITIVE_INFINITY;

// What the Plano states of a stage shot, before its file is made.
export function stageShotProblem(cena) {
  if (!isStage(cena)) return null;
  const { pattern, place } = STAGE_FILE[cena.tipo];
  if (!isText(cena.entende)) return `${cena.tipo} needs entende: the one thing the viewer understands after it that no photograph shows`;
  if (!pattern.test(cena.ativo ?? '')) return `${cena.tipo} needs its ativo, the file it will be drawn in: ${place} (shots that share one share the stage)`;
  const { medidas } = cena;
  if (cena.tipo === 'maquete' && !(Array.isArray(medidas) && medidas.length > 0)) return 'maquete needs its medidas: each height, width or distance it is built from, with its source';
  return medidas === undefined || (Array.isArray(medidas) && medidas.every(isText)) ? null : 'medidas must be a list of text lines, each a measure and its source';
}

const isWhole = (value, least = 1) => Number.isInteger(value) && value >= least;
const isVector = (value, ...sizes) => Array.isArray(value) && sizes.includes(value.length) && value.every(isNumber);
const isPath = (value) => Array.isArray(value) && value.length >= 2 && value.every((point) => isVector(point, 2));
const isArea = (value) => isPath(value) && value.length >= 3;
const isFloors = (value) => Array.isArray(value) && value.length === 2 && value.every((floor) => isWhole(floor)) && value[0] <= value[1];
const PLACE = [(value) => isVector(value, 2), '[x, z] in metres'];
const PLACE_IN_THE_AIR = [(value) => isVector(value, 3), '[x, y, z] in metres'];
const SIZE = [(value) => isVector(value, 3) && value.every(isPositiveNumber), '[width, depth, height] in metres'];
const LENGTH = [isPositiveNumber, 'a length in metres, above 0'];
const COUNT = (most) => [(value) => isWhole(value) && value <= most, `a whole number up to ${most}`];
const LINE_ON_THE_GROUND = [isPath, 'a list of [x, z] points'];
const FLOORS = [isFloors, '[first floor, last floor], counted from 1 at its base'];

export const MAQUETTE_COLORS = ['gesso', 'branco', 'concreto', 'tijolo', 'telha', 'madeira', 'metal', 'asfalto', 'terra', 'lama', 'areia', 'mata', 'vidro', 'preto', 'vermelho', 'amarelo', 'azul', 'agua', 'destaque'];
const COLOR = [(value) => MAQUETTE_COLORS.includes(value), `one of: ${MAQUETTE_COLORS.join(', ')}`];
const CLOUD = { needs: { em: PLACE_IN_THE_AIR, tamanho: SIZE }, takes: { forca: [(value) => isPositiveNumber(value) && value <= 1.4, 'how thick it is, up to 1.4'] } };
const VEHICLES = ['carro', 'caminhao', 'onibus', 'bombeiros'];
export const MAQUETTE_FORMS = {
  bloco: { needs: { em: PLACE, tamanho: SIZE }, takes: { andares: COUNT(200), janelas: [(value) => typeof value === 'boolean' || value === 'acesas', 'true, false or "acesas"'], vao: LENGTH, chamas: FLOORS } },
  casa: { needs: { em: PLACE, tamanho: SIZE }, takes: { telhado: COLOR } },
  prisma: { needs: { pontos: [isArea, 'a list of at least three [x, z] points'], altura: LENGTH }, takes: {} },
  muro: { needs: { pontos: LINE_ON_THE_GROUND, altura: LENGTH, largura: LENGTH }, takes: { topo: LENGTH } },
  agua: { needs: { pontos: [isArea, 'a list of at least three [x, z] points'], nivel: [isNumber, 'the height of the water in metres'] }, takes: {} },
  cilindro: { needs: { em: PLACE, raio: LENGTH, altura: LENGTH }, takes: { topo: [(value) => isNumber(value) && value >= 0, 'the radius of its top in metres'] } },
  barra: { needs: { de: PLACE_IN_THE_AIR, ate: PLACE_IN_THE_AIR, largura: LENGTH }, takes: {} },
  escada: { needs: { de: PLACE_IN_THE_AIR, ate: PLACE_IN_THE_AIR, largura: LENGTH }, takes: {} },
  caminho: { needs: { pontos: LINE_ON_THE_GROUND, largura: LENGTH }, takes: { sobre: LENGTH } },
  arvores: { needs: { em: PLACE, raio: LENGTH, quantas: COUNT(300) }, takes: { altura: LENGTH } },
  pessoas: { needs: { em: PLACE, quantas: COUNT(200) }, takes: { espalhar: [(value) => isVector(value, 2), '[width, depth] in metres'] } },
  veiculo: { needs: { em: PLACE, tipo: [(value) => VEHICLES.includes(value), `one of: ${VEHICLES.join(', ')}`] }, takes: {} },
  barco: { needs: { em: PLACE, comprimento: LENGTH }, takes: {} },
  vizinhanca: {
    needs: { lado: LENGTH },
    takes: {
      em: PLACE, quadra: LENGTH, altura: [(value) => isVector(value, 2) && value.every(isPositiveNumber) && value[0] <= value[1], '[lowest, highest] in metres'], casas: [(value) => typeof value === 'boolean', 'true or false'],
      vazio: [(value) => Array.isArray(value) && value.every((round) => isVector(round, 3)), 'a list of [x, z, radius]: the ground kept free'],
    },
  },
  fumaca: CLOUD, fogo: CLOUD, poeira: CLOUD,
};
// What turns stands on a place of its own; the others go from point to point, and smoke has no side.
const TURNING_FORMS = ['bloco', 'casa', 'cilindro', 'veiculo', 'barco', 'arvores', 'pessoas'];
const CLOUD_FORMS = ['fumaca', 'fogo', 'poeira'];
const EVERY_PIECE = {
  id: [(value) => typeof value === 'string' && /^[a-z0-9-]+$/.test(value) && value !== 'tudo', 'lower case letters, digits and hyphens, and not "tudo"'],
  cor: COLOR, base: [isNumber, 'the height it stands at, in metres'], giro: [isNumber, 'degrees'],
};
const AMBIENTES = ['dia', 'tarde', 'noite'];
const MOST_PIECES = 200;
const MOST_NEIGHBOURS_A_SIDE = 40;
const TERRAIN = {
  lado: LENGTH, cor: COLOR,
  relevo: [(value) => Array.isArray(value) && value.every((hill) => isVector(hill?.em, 2) && isPositiveNumber(hill.raio) && isNumber(hill.altura)), 'a list of {em, raio, altura}'],
  vale: [(value) => isPath(value?.pontos) && isPositiveNumber(value.largura) && isPositiveNumber(value.fundo), '{pontos, largura, fundo}'],
};

const fieldProblems = (value, fields, known) => Object.entries(value).flatMap(([name, given]) => {
  const [accepts, wants] = fields[name] ?? [];
  if (!accepts) return known.includes(name) ? [] : [`has no field ${name}`];
  return accepts(given) ? [] : [`${name} must be ${wants}`];
});

function pieceProblems(peca, order) {
  const name = `peca ${order + 1}${isText(peca?.id) ? ` (${peca.id})` : ''}`;
  const form = MAQUETTE_FORMS[peca?.forma];
  if (!form) return [`${name}: forma must be one of: ${Object.keys(MAQUETTE_FORMS).join(', ')}`];
  const absent = Object.entries(form.needs).filter(([field]) => peca[field] === undefined).map(([field, [, wants]]) => `needs ${field}: ${wants}`);
  const problems = [...absent, ...fieldProblems(peca, { ...EVERY_PIECE, ...form.needs, ...form.takes }, ['forma'])];
  if (peca.giro !== undefined && !TURNING_FORMS.includes(peca.forma)) problems.push(`takes no giro: only ${TURNING_FORMS.join(', ')} are turned`);
  if (peca.janelas === false && peca.chamas !== undefined) problems.push('burns at its windows: chamas needs janelas');
  if (peca.forma === 'vizinhanca' && isPositiveNumber(peca.lado) && peca.lado / (isPositiveNumber(peca.quadra) ? peca.quadra : 13) > MOST_NEIGHBOURS_A_SIDE) problems.push(`has too many buildings: keep lado under ${MOST_NEIGHBOURS_A_SIDE} times quadra`);
  return problems.map((problem) => `${name}: ${problem}`);
}

function maquetteOf(text) {
  let arquivo;
  try {
    arquivo = JSON.parse(text);
  } catch (error) {
    return { problems: [`is not valid JSON: ${error.message}`] };
  }
  if (!isObject(arquivo) || !Array.isArray(arquivo.pecas) || arquivo.pecas.length === 0) return { problems: ['needs pecas: the list of what stands on the maquette'] };
  const problems = [];
  if (arquivo.ambiente !== undefined && !AMBIENTES.includes(arquivo.ambiente)) problems.push(`ambiente must be one of: ${AMBIENTES.join(', ')}`);
  if (arquivo.sol !== undefined && !isVector(arquivo.sol, 2)) problems.push('sol must be [direction, height] in degrees');
  if (arquivo.terreno !== undefined) problems.push(...(isPositiveNumber(arquivo.terreno?.lado) ? fieldProblems(arquivo.terreno, TERRAIN, []) : ['needs lado, in metres']).map((problem) => `terreno: ${problem}`));
  if (arquivo.pecas.length > MOST_PIECES) problems.push(`has ${arquivo.pecas.length} pecas; keep it to ${MOST_PIECES}`);
  problems.push(...arquivo.pecas.flatMap(pieceProblems));
  return { problems: [...problems, ...repeatedIds(arquivo.pecas.map(({ id } = {}) => id).filter(isText))], parts: new Map(arquivo.pecas.filter((peca) => isText(peca?.id)).map((peca) => [peca.id, peca])) };
}

const repeatedIds = (ids) => [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map((id) => `the id ${id} is used more than once`);

const DRAWING_COLORS = ['papel', 'tinta', 'destaque', 'meio', 'claro'];
const DRAWING_PAINT = new RegExp(`^(none|var\\(--(${DRAWING_COLORS.join('|')})\\))$`);
const LEFT_OUT_OF_A_DRAWING = /<(script|image|foreignObject|style|use|animate\w*|filter|a|linearGradient|radialGradient|pattern)\b/i;
export const LIVING_PARTS = ['fogo', 'fumaca', 'agua'];

const attributesOf = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name, double, single]) => [name, double ?? single]));

function drawingOf(text) {
  const root = /<svg\b[^>]*>/.exec(text);
  const [x, y, width, height] = (attributesOf(root?.[0] ?? '').viewBox ?? '').trim().split(/[\s,]+/).map(Number);
  if (!root || ![x, y].every(Number.isFinite) || !(width > 0) || !(height > 0)) return { problems: ['needs an <svg> with its viewBox="x y width height"'] };
  const problems = [];
  if (Buffer.byteLength(text) > LARGEST_DRAWING_BYTES) problems.push(`is larger than ${LARGEST_DRAWING_BYTES / 1024} KB: draw it simpler`);
  const forbidden = LEFT_OUT_OF_A_DRAWING.exec(text);
  if (forbidden) problems.push(`holds <${forbidden[1]}>: a drawing is made of g, path, line, polyline, polygon, rect, circle, ellipse and text`);
  const elements = [...text.matchAll(/<([a-zA-Z]+)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g)].map(([, tag, rest]) => ({ tag, attributes: attributesOf(rest) }));
  const smallest = Math.min(width, height) * SMALLEST_TEXT_SHARE;
  const parts = new Map();
  for (const { tag, attributes } of elements) {
    const name = attributes.id ? `${tag} ${attributes.id}` : tag;
    for (const paint of ['fill', 'stroke']) if (attributes[paint] !== undefined && !DRAWING_PAINT.test(attributes[paint].trim())) problems.push(`${name}: ${paint}="${attributes[paint]}" must be none or a color of the drawing: ${DRAWING_COLORS.map((color) => `var(--${color})`).join(', ')}`);
    if (attributes.style !== undefined || Object.keys(attributes).some((attribute) => /^on/i.test(attribute))) problems.push(`${name}: style and event attributes are left out`);
    if (attributes['font-family'] !== undefined) problems.push(`${name}: the lettering is the Kit's, so font-family is left out`);
    if ((tag === 'text' || attributes['font-size'] !== undefined) && !(Number.parseFloat(attributes['font-size']) >= smallest)) problems.push(`${name}: font-size must be stated and at least ${Math.ceil(smallest)}, to be read on a phone`);
    if (attributes['data-vivo'] !== undefined && !(LIVING_PARTS.includes(attributes['data-vivo']) && tag === 'rect' && ['x', 'y', 'width', 'height'].every((side) => attributes[side] !== undefined))) problems.push(`${name}: data-vivo is ${LIVING_PARTS.join(', ')}, on a rect with its x, y, width and height`);
    if (attributes.id !== undefined) parts.set(attributes.id, { forma: tag });
  }
  return { problems: [...new Set([...problems, ...repeatedIds(elements.map(({ attributes }) => attributes.id).filter(isText))])], parts };
}

const readers = { desenho: drawingOf, maquete: maquetteOf };

// The stage a shot's file holds: its parts by id and what is wrong with it. Null while there is no file.
export function readStage(dir, { tipo, ativo }) {
  if (!STAGE_FILE[tipo]?.pattern.test(ativo ?? '')) return null;
  const file = videoPath(dir, ativo);
  if (!isFile(file)) return null;
  return { parts: new Map(), ...readers[tipo](fs.readFileSync(file, 'utf8')) };
}

// What the drawings and the maquettes of a Vídeo hold, as one digest: a part rendered before one of
// them changed shows the old one. Null when the Vídeo has none.
export function stagesHash(dir) {
  const cenas = readJson(videoPath(dir, PLANO))?.cenas;
  const files = [...new Set((Array.isArray(cenas) ? cenas : []).filter(isStage).map(({ ativo }) => ativo).filter(isText))].sort();
  return files.length > 0 ? jsonDigestOf(files.map((file) => [file, sha256IfPresent(videoPath(dir, file))])) : null;
}

const point = (tipo) => (tipo === 'maquete' ? [(value) => isVector(value, 2, 3), 'em must be [x, z] or [x, y, z] in metres'] : [(value) => isVector(value, 2), 'em must be [x, y] in the units of the drawing']);
const stepText = (value) => isLine(value) && [...value].length <= LONGEST_STAGE_TEXT;
const TARGET = 'alvo';
export const STAGE_STEPS = {
  camera: { takes: ['em', 'raio', 'giro', 'altura', 'zoom'] },
  surgir: { needs: [TARGET] }, sumir: { needs: [TARGET] }, realcar: { needs: [TARGET], takes: ['andares'] }, apagar: { needs: [TARGET] }, normal: { needs: [TARGET] },
  riscar: { needs: [TARGET], takes: ['fica'] }, mover: { needs: [TARGET, 'por'] }, girar: { needs: [TARGET, 'graus'], takes: ['eixo'] }, crescer: { needs: [TARGET, 'ate'] },
  queimar: { only: 'maquete', needs: [TARGET, 'andares'] }, contar: { only: 'desenho', needs: [TARGET, 'ate'], takes: ['de'] },
  nomear: { needs: ['texto'], takes: ['em', 'fica'] }, medir: { needs: ['de', 'ate'], takes: ['texto', 'valor', 'fica'] },
};
const SHARED_BY_STEPS = ['acao', TARGET, 'gatilho', 'durante'];
const STEP_FIELDS = {
  raio: LENGTH, giro: [isNumber, 'degrees around the maquette'], altura: [(value) => isNumber(value) && value >= -5 && value <= 89, 'degrees above the ground, up to 89'],
  zoom: [(value) => isNumber(value) && value >= 0.3 && value <= 6, 'a number from 0.3 to 6'], andares: FLOORS, por: [(value) => isVector(value, 2, 3), 'how far it goes, in the units of the stage'],
  graus: [isNumber, 'degrees'], eixo: [(value) => ['x', 'y', 'z'].includes(value), 'x, y or z'], texto: [stepText, `one line of at most ${LONGEST_STAGE_TEXT} characters`],
  valor: [isNumber, 'the number that takes the place of {n}'], fica: [(value) => typeof value === 'boolean', 'true or false'],
  durante: [(value) => isNumber(value) && value >= 0 && value <= LONGEST_STEP_SECONDS, `seconds, up to ${LONGEST_STEP_SECONDS}`],
};
const targetsOf = ({ alvo }) => (alvo === undefined ? [] : [alvo].flat());

const isCloud = (forma) => CLOUD_FORMS.includes(forma);
const STILL_FORMS = { girar: (forma) => !TURNING_FORMS.includes(forma), realcar: isCloud, apagar: isCloud, normal: isCloud };

function targetProblem(passo, { parts, tipo }) {
  const targets = targetsOf(passo);
  const known = passo.acao === 'camera' ? [...parts.keys(), 'tudo'] : [...parts.keys()];
  const unknown = targets.find((id) => !known.includes(id));
  if (unknown !== undefined) return `alvo ${JSON.stringify(unknown)} is not an id of the ${tipo}: ${[...parts.keys()].join(', ') || 'it names no part'}`;
  if (passo.andares !== undefined) {
    const block = targets.map((id) => parts.get(id)).find(({ forma, andares }) => forma !== 'bloco' || !(andares >= passo.andares[1]));
    if (block) return 'andares counts the floors of a bloco that states its own andares, at least that many';
    const blind = targets.find((id) => parts.get(id).janelas === false);
    if (blind) return `andares is shown on the rows of windows, and ${blind} has none (janelas false)`;
  }
  const still = STILL_FORMS[passo.acao];
  const unmoved = tipo === 'maquete' && still ? targets.map((id) => parts.get(id).forma).find((forma) => still(forma)) : undefined;
  if (unmoved) return `${passo.acao} does nothing to a ${unmoved}`;
  if (passo.acao === 'contar' && targets.some((id) => parts.get(id).forma !== 'text')) return 'contar needs the id of a <text> that holds the number';
  return null;
}

function placesProblem(passo, { tipo }) {
  const [accepts, wants] = point(tipo);
  if (passo.em !== undefined && !accepts(passo.em)) return wants;
  if (passo.acao === 'nomear' && passo.em === undefined && targetsOf(passo).length !== 1) return 'nomear needs one alvo, or em: what the name hangs on';
  if (['crescer', 'contar'].includes(passo.acao)) return isNumber(passo.ate) && (passo.de === undefined || isNumber(passo.de)) ? null : `${passo.acao} goes to a number (ate)`;
  if (passo.acao !== 'medir') return null;
  if (!accepts(passo.de) || !accepts(passo.ate)) return `de and ate are the two ends of the measure: ${wants.replace('em must be ', '')}`;
  if (passo.de.length !== passo.ate.length) return 'de and ate must both be [x, z], on the ground, or both be [x, y, z]';
  if ((passo.valor === undefined) !== !passo.texto?.includes('{n}')) return 'valor is the number written where texto has {n}: state both, or neither';
  return tipo === 'maquete' ? metresProblem(passo) : null;
}

const METRES_OF = { m: 1, metro: 1, metros: 1, km: 1000, quilômetro: 1000, quilômetros: 1000 };
const WRITTEN_LENGTH = new RegExp(`(\\{n\\}|\\d[\\d.]*(?:,\\d+)?)\\s*(${Object.keys(METRES_OF).join('|')})(?![\\p{L}\\d²³]|\\s*/|\\s+por\\s)`, 'u');
const numberWritten = (text) => Number(text.replaceAll('.', '').replace(',', '.'));

// A length written over a maquette (not a speed), with {n} or in full, is the one its line has.
function metresProblem({ de, ate, texto = '', valor }) {
  const [, written, unit] = WRITTEN_LENGTH.exec(texto) ?? [];
  if (!written) return null;
  const said = (written === '{n}' ? valor : numberWritten(written)) * METRES_OF[unit];
  const length = Math.hypot(...ate.map((value, axis) => value - de[axis]));
  return Math.abs(length - said) <= Math.abs(said) * MEASURE_TOLERANCE ? null : `the measure says ${said} m and its line is ${Math.round(length * 10) / 10} m long`;
}

function wordProblem({ gatilho }, { palavras, cena }) {
  if (gatilho === undefined) return null;
  const problem = isObject(gatilho) ? triggerProblem(gatilho, palavras, NO_LATEST_START) : 'gatilho must be {indice, palavra}';
  if (problem) return problem;
  const { s, w } = palavras[gatilho.indice];
  return s >= cena.inicio - 0.5 && s < cena.fim ? null : `"${w}" is said at ${s} s, outside this shot (${cena.inicio} to ${cena.fim} s)`;
}

function stepProblem(passo, context) {
  const step = STAGE_STEPS[passo?.acao];
  const { tipo } = context;
  const actions = Object.entries(STAGE_STEPS).filter(([, { only }]) => only === undefined || only === tipo).map(([acao]) => acao);
  if (!step || !actions.includes(passo.acao)) return `acao must be one of: ${actions.join(', ')}`;
  const { needs = [], takes = [] } = step;
  const absent = needs.find((field) => passo[field] === undefined);
  if (absent) return `${passo.acao} needs ${absent}`;
  const extra = Object.keys(passo).find((field) => ![...SHARED_BY_STEPS, ...needs, ...takes].includes(field));
  if (extra) return `${passo.acao} takes no ${extra}`;
  const wrong = Object.entries(passo).find(([field, value]) => STEP_FIELDS[field] && !STEP_FIELDS[field][0](value));
  if (wrong) return `${wrong[0]} must be ${STEP_FIELDS[wrong[0]][1]}`;
  return targetProblem(passo, context) ?? placesProblem(passo, context) ?? wordProblem(passo, context);
}

const STAGE_SHOT_FIELDS = ['passos', 'entrada', 'clima', 'rotulo', 'aviso', 'sons'];

// What the framing file asks of one stage shot. On the first shot of a stage a step with no word is
// how the stage stands when it opens, so something still has to happen there on a word.
export function stepsProblems({
  cena, quadro = {}, palavras, stage, opens = true,
}) {
  const { passos } = quadro;
  const picture = Object.keys(quadro).find((field) => !STAGE_SHOT_FIELDS.includes(field));
  if (picture) return [`${picture} frames a picture or a card: a ${cena.tipo} moves by its passos, camera among them (it also takes ${STAGE_SHOT_FIELDS.slice(1).join(', ')})`];
  if (passos !== undefined && !Array.isArray(passos)) return ['passos must be a list'];
  if (!passos?.some((passo) => !opens || passo?.gatilho !== undefined)) return [`a ${cena.tipo} needs passos, what happens on it as it is explained${opens ? ': at least one on a word (gatilho) in its first shot' : ''}`];
  const context = { palavras, cena, tipo: cena.tipo, parts: stage.parts };
  return passos.flatMap((passo, index) => {
    const problem = stepProblem(passo, context);
    return problem ? [`passo ${index + 1}: ${problem}`] : [];
  });
}
