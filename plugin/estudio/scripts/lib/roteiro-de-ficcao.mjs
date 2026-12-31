// The script of a Ficção Vídeo (`roteiro-de-ficcao.json`): scenes in time, each with what is seen and
// the lines said in it. It has no Dossiê, because a story claims no fact. Its lines are held against
// the character sheets instead: who speaks exists, is in the series and, on screen, is in the scene.
//
//   {"schemaVersion": 1, "titulo": "", "serie": "<série>", "duracaoSeg": 90, "quadrosPorSegundo": 24,
//    "avisoDeAbertura": null | "<text>", "estilos": [{"nome", "quando", "descricao"}],
//    "vozes": [{"nome", "descricao"}],
//    "cenas": [{"id": "C01", "inicio": 0, "fim": 3, "estilo": "", "personagens": [], "imagem": "", "camera": "",
//               "som": [{"em": 0, "descricao": ""}],
//               "falas": [{"id": "F01", "quem": "", "inicio": 0.25, "fim": 2.75, "texto": "", "modo": "", "intencao": ""}]}],
//    "aprovacao": null | {"em", "impressao"}}
//
// `vozes` are speakers with no sheet, heard and never seen. `estilos` are the styles of this Vídeo
// alone; the others come from the series. Seconds, from the start of the Vídeo. A line may go on past
// the end of its scene, over the cut, and never past the end of the Vídeo.
import fs from 'node:fs';
import path from 'node:path';
import {
  APPROVAL_STATES, approvalField, approvalState, lineField, namedListField, onlyKeys, problemList, textField, textListField,
} from './conferencia.mjs';
import { ROTEIRO_DE_FICCAO } from './layout.mjs';
import { FALA_PALAVRAS_POR_SEGUNDO_MAX } from './limites.mjs';
import { stylesField } from './serie.mjs';
import { digestOf } from './turnos.mjs';
import {
  isNonNegativeNumber, isObject, isPositiveNumber, isText, normalizedWords, parseJson,
} from './valores.mjs';

const SCRIPT_FIELDS = ['schemaVersion', 'titulo', 'serie', 'duracaoSeg', 'quadrosPorSegundo', 'avisoDeAbertura', 'estilos', 'vozes', 'cenas', 'aprovacao'];
const SCENE_FIELDS = ['id', 'inicio', 'fim', 'estilo', 'personagens', 'imagem', 'camera', 'som', 'falas'];
const LINE_FIELDS = ['id', 'quem', 'inicio', 'fim', 'texto', 'modo', 'intencao'];
const ON_SCREEN = 'em-cena';
export const MODOS_DE_FALA = ['narracao', ON_SCREEN, 'fora-de-quadro', 'efeito'];
const SAME_MOMENT = 0.001;

const wordsOf = (fala) => normalizedWords(fala.texto).length;

function timesField(say, where, { inicio, fim }) {
  if (!isNonNegativeNumber(inicio) || !isNonNegativeNumber(fim)) {
    say(where, 'needs inicio and fim, in seconds');
    return false;
  }
  if (fim <= inicio) say(where, `ends at ${fim}, not after it starts (${inicio})`);
  return fim > inicio;
}

function idField(say, where, id, seen) {
  lineField(say, `${where}.id`, id);
  if (seen.has(id)) say(`${where}.id`, `repeats ${JSON.stringify(id)}`);
  seen.add(id);
}

function soundField(say, where, { som, inicio, fim }) {
  if (som === undefined) return;
  if (!Array.isArray(som)) {
    say(`${where}.som`, 'must be a list');
    return;
  }
  som.forEach((cue, index) => {
    const at = `${where}.som[${index}]`;
    if (!onlyKeys(say, at, cue, ['em', 'descricao'])) return;
    if (!isNonNegativeNumber(cue.em) || cue.em < inicio || cue.em > fim) say(`${at}.em`, `must be a second of the scene, from ${inicio} to ${fim}`);
    if (!isText(cue.descricao)) say(`${at}.descricao`, 'must say what is heard');
  });
}

function lineProblems(say, where, fala, { cena, duracaoSeg, seen }) {
  if (!onlyKeys(say, where, fala, LINE_FIELDS)) return;
  idField(say, where, fala.id, seen);
  lineField(say, `${where}.quem`, fala.quem);
  if (!isText(fala.texto)) say(`${where}.texto`, 'must be what is said');
  if (!MODOS_DE_FALA.includes(fala.modo)) say(`${where}.modo`, `must be one of: ${MODOS_DE_FALA.join(', ')}`);
  textField(say, `${where}.intencao`, fala.intencao);
  if (!timesField(say, where, fala)) return;
  if (fala.inicio < cena.inicio || fala.inicio >= cena.fim) say(where, `starts at ${fala.inicio}, outside its scene (${cena.inicio} to ${cena.fim})`);
  if (fala.fim > duracaoSeg) say(where, `ends at ${fala.fim}, after the end of the Vídeo (${duracaoSeg})`);
}

// Whether the script has the shape the other checks read. Everything here is wrong in the file alone.
function shapeProblems(script) {
  const { problems, say } = problemList();
  if (!onlyKeys(say, 'roteiro', script, SCRIPT_FIELDS)) return problems;
  lineField(say, 'titulo', script.titulo);
  lineField(say, 'serie', script.serie);
  if (!isPositiveNumber(script.duracaoSeg)) say('duracaoSeg', 'must be the length of the Vídeo in seconds');
  if (!isPositiveNumber(script.quadrosPorSegundo)) say('quadrosPorSegundo', 'must be a number above 0');
  if (script.avisoDeAbertura != null && !isText(script.avisoDeAbertura)) say('avisoDeAbertura', 'must be the notice shown before the story, or null');
  stylesField(say, script.estilos);
  namedListField(say, 'vozes', script.vozes, ['nome', 'descricao']);
  approvalField(say, script.aprovacao);
  if (!Array.isArray(script.cenas) || script.cenas.length === 0) {
    say('cenas', 'must list at least one scene');
    return problems;
  }
  const scenes = new Set();
  const lines = new Set();
  script.cenas.forEach((cena, index) => {
    const where = `cenas[${index}]`;
    if (!onlyKeys(say, where, cena, SCENE_FIELDS)) return;
    idField(say, where, cena.id, scenes);
    lineField(say, `${where}.estilo`, cena.estilo);
    if (!isText(cena.imagem)) say(`${where}.imagem`, 'must say what is seen');
    textField(say, `${where}.camera`, cena.camera);
    textListField(say, `${where}.personagens`, cena.personagens);
    if (!timesField(say, where, cena)) return;
    soundField(say, where, cena);
    if (cena.falas === undefined) return;
    if (!Array.isArray(cena.falas)) say(`${where}.falas`, 'must be a list');
    else cena.falas.forEach((fala, n) => lineProblems(say, `${where}.falas[${n}]`, fala, { cena, duracaoSeg: script.duracaoSeg, seen: lines }));
  });
  return problems;
}

const problem = (codigo, mensagem, extra = {}) => ({ codigo, ...extra, mensagem });

function timelineProblems({ cenas, duracaoSeg }) {
  const found = [];
  cenas.forEach((cena, index) => {
    const expected = index === 0 ? 0 : cenas[index - 1].fim;
    if (Math.abs(cena.inicio - expected) > SAME_MOMENT) found.push(problem('scene-gap', `the scene starts at ${cena.inicio} and the one before it ends at ${expected}: scenes follow each other with no gap and no overlap`, { cena: cena.id }));
  });
  const last = cenas.at(-1);
  if (Math.abs(last.fim - duracaoSeg) > SAME_MOMENT) found.push(problem('length-differs', `the last scene ends at ${last.fim} and duracaoSeg is ${duracaoSeg}`, { cena: last.id }));
  return found;
}

function castProblems(script, series, fichas) {
  const found = [];
  const serie = series.find(({ nome }) => nome === script.serie);
  if (!serie) found.push(problem('unknown-serie', `this Projeto has no series ${JSON.stringify(script.serie)}`));
  else if (!serie.serie) found.push(problem('invalid-serie', `the series ${JSON.stringify(serie.nome)} cannot be read: ${serie.problems.join('; ')}`));
  const styles = new Set([...(serie?.serie?.estilos ?? []), ...(script.estilos ?? [])].map(({ nome }) => nome));
  const voices = new Set((script.vozes ?? []).map(({ nome }) => nome));
  const sheets = new Map(fichas.map((entry) => [entry.nome, entry]));
  for (const voice of voices) if (sheets.has(voice)) found.push(problem('voice-has-sheet', `${JSON.stringify(voice)} has a character sheet, so it is not a voice alone: take it out of vozes`));

  const named = new Set();
  for (const cena of script.cenas) {
    if (!styles.has(cena.estilo)) found.push(problem('unknown-style', `the style ${JSON.stringify(cena.estilo)} is neither in the series nor in estilos`, { cena: cena.id }));
    (cena.personagens ?? []).forEach((name) => named.add(name));
    for (const fala of cena.falas ?? []) {
      if (!voices.has(fala.quem)) named.add(fala.quem);
      if (fala.modo === ON_SCREEN && !(cena.personagens ?? []).includes(fala.quem)) {
        found.push(problem('speaker-not-in-scene', `${JSON.stringify(fala.quem)} speaks on screen and is not in personagens of the scene`, { cena: cena.id, fala: fala.id }));
      }
    }
  }
  const cast = [...named].map((name) => sheets.get(name) ?? { nome: name });
  for (const entry of cast) {
    if (!entry.dir) found.push(problem('no-sheet', `${JSON.stringify(entry.nome)} has no character sheet: create it with nova-ficha, or list it in vozes when it is only heard`, { personagem: entry.nome }));
    else if (!entry.ficha) found.push(problem('invalid-sheet', `the sheet cannot be read: ${entry.problems.join('; ')}`, { personagem: entry.nome }));
    else if (serie && !entry.ficha.series?.includes(serie.nome)) found.push(problem('not-in-serie', `the sheet does not list the series ${JSON.stringify(serie.nome)}`, { personagem: entry.nome }));
  }
  return { found, cast };
}

function warningsOf(script, cast) {
  const falas = script.cenas.flatMap((cena) => cena.falas ?? []);
  const inOrder = [...falas].sort((a, b) => a.inicio - b.inicio);
  return [
    ...cast.filter(({ ficha, situacao }) => ficha && situacao !== APPROVAL_STATES.current)
      .map(({ nome, situacao, abertos }) => problem('sheet-not-approved', situacao === APPROVAL_STATES.stale ? 'the sheet changed after she approved it' : 'she has not approved the sheet yet', { personagem: nome, abertos })),
    ...falas.filter((fala) => wordsOf(fala) / (fala.fim - fala.inicio) > FALA_PALAVRAS_POR_SEGUNDO_MAX)
      .map((fala) => problem('line-too-fast', `${wordsOf(fala)} words in ${Number((fala.fim - fala.inicio).toFixed(2))} s, above ${FALA_PALAVRAS_POR_SEGUNDO_MAX} words a second`, { fala: fala.id })),
    ...inOrder.slice(1).flatMap((fala, index) => (fala.inicio < inOrder[index].fim
      ? [problem('lines-overlap', `starts before ${inOrder[index].id} ends`, { fala: fala.id })] : [])),
  ];
}

const rounded = (value) => Number(value.toFixed(2));

function totalsOf(script) {
  const falas = script.cenas.flatMap((cena) => cena.falas ?? []);
  const byStyle = {};
  script.cenas.forEach(({ estilo, inicio, fim }) => { byStyle[estilo] = rounded((byStyle[estilo] ?? 0) + fim - inicio); });
  return {
    duracaoSeg: script.duracaoSeg,
    cenas: script.cenas.length,
    falas: falas.length,
    palavras: falas.reduce((sum, fala) => sum + wordsOf(fala), 0),
    segundosDeVoz: rounded(falas.reduce((sum, fala) => sum + fala.fim - fala.inicio, 0)),
    segundosPorEstilo: byStyle,
  };
}

export function readScript(dir) {
  const file = path.join(dir, ROTEIRO_DE_FICCAO);
  if (!fs.existsSync(file)) return { file, absent: true };
  const { value, problem: notJson } = parseJson(fs.readFileSync(file, 'utf8'));
  if (notJson || !isObject(value)) return { file, problems: [notJson ?? 'must be a JSON object'] };
  const problems = shapeProblems(value);
  return problems.length > 0 ? { file, problems } : { file, script: value };
}

export const scriptFingerprint = ({ aprovacao, ...script }) => digestOf(JSON.stringify(script));

export const SCRIPT_ABSENT = 'ausente';
export const SCRIPT_INVALID = 'invalido';

export function scriptState({ absent, script }) {
  if (absent) return SCRIPT_ABSENT;
  return script ? approvalState(script.aprovacao, scriptFingerprint(script)) : SCRIPT_INVALID;
}

export function inspectScript(script, { series, fichas }) {
  const { found, cast } = castProblems(script, series, fichas);
  const problemas = [...timelineProblems(script), ...found];
  return {
    pronto: problemas.length === 0,
    problemas,
    avisos: warningsOf(script, cast),
    elenco: cast.filter(({ ficha }) => ficha).map(({ nome, situacao }) => ({ nome, situacao })),
    totais: totalsOf(script),
  };
}
