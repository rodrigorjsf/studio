// The character sheet of a Ficção Projeto (`personagens/<nome>/ficha.json`): who a character is, how
// it looks, speaks and dresses, so every scene draws the same one. It belongs to the Projeto and says
// which series it is in, so one character may cross several and a Projeto holds many heroes.
//
// The main fields hold only what she decided. A suggestion of the studio waits in `propostas`, and a
// field she has not decided stays empty: it is then open, and the sheet cannot be approved.
// `naoSeAplica` names what a character does not have (a dog has no spoken voice).
//
//   {"schemaVersion": 1, "nome": "<nome>", "forma": "pessoa|criatura|animal", "papel": "", "series": [],
//    "identidade": {"idade", "origem", "historia", "personalidade"},
//    "visual": {"rosto", "cabelo", "corpo", "marcas"},
//    "figurinos": [{"nome", "quando", "descricao"}], "objetos": [{"nome", "descricao"}],
//    "fala": {"jeito", "bordoes": [], "evita": []}, "voz": {"descricao"},
//    "regras": {"sempre": [], "nunca": []}, "naoSeAplica": [],
//    "propostas": [{"campo", "valor", "motivo"}],
//    "imagens": [{"arquivo": "imagens/<file>", "uso": "estudo|oficial", "vista", "nota"}],
//    "aprovacao": null | {"em", "impressao"}}
//
// `aprovacao` is written by `aprovar-ficha` alone. `impressao` is the digest of the sheet and of the
// bytes of its official images, so any later change makes the approval stale instead of silently true.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  APPROVAL_STATES, approvalField, approvalState, namedListField, onlyKeys, problemList, textField, textListField,
} from './conferencia.mjs';
import { nfc, subfolders } from './estado.mjs';
import { FICHA, IMAGENS_DO_PERSONAGEM, PERSONAGENS } from './layout.mjs';
import { rulesField } from './serie.mjs';
import { digestOf } from './turnos.mjs';
import { isFile, isLine, isObject, isText, parseJson } from './valores.mjs';

export const FORMAS = ['pessoa', 'criatura', 'animal'];
const GROUPS = {
  identidade: ['idade', 'origem', 'historia', 'personalidade'],
  visual: ['rosto', 'cabelo', 'corpo', 'marcas'],
  voz: ['descricao'],
};
export const FICHA_FIELDS = ['forma', 'papel', 'series', 'identidade', 'visual', 'figurinos', 'objetos', 'fala', 'voz', 'regras', 'naoSeAplica', 'propostas', 'imagens'];
// What a sheet needs before she approves it. The second list may be answered with `naoSeAplica`.
const ALWAYS_NEEDED = ['forma', 'papel', 'series', 'identidade.personalidade', 'visual.rosto', 'visual.corpo'];
export const MAY_NOT_APPLY = ['identidade.idade', 'identidade.origem', 'visual.cabelo', 'figurinos', 'fala.jeito', 'voz.descricao'];
const PROPOSABLE = [
  ...ALWAYS_NEEDED, ...MAY_NOT_APPLY, 'identidade.historia', 'visual.marcas', 'objetos', 'fala.bordoes', 'fala.evita', 'regras.sempre', 'regras.nunca',
];
const USOS = ['estudo', 'oficial'];
export const VISTAS = ['rosto', 'corpo', 'costas', 'perfil', 'expressao', 'figurino', 'objeto'];
// The official views a scene cannot be drawn without. They do not hold the approval of the sheet.
export const VISTAS_NECESSARIAS = ['rosto', 'corpo'];
const IMAGE_FILE = /^imagens\/[^/\\]+\.(?:png|jpe?g|webp)$/i;

export const newFicha = (nome) => ({
  schemaVersion: 1,
  nome,
  forma: '',
  papel: '',
  series: [],
  identidade: { idade: '', origem: '', historia: '', personalidade: '' },
  visual: { rosto: '', cabelo: '', corpo: '', marcas: '' },
  figurinos: [],
  objetos: [],
  fala: { jeito: '', bordoes: [], evita: [] },
  voz: { descricao: '' },
  regras: { sempre: [], nunca: [] },
  naoSeAplica: [],
  propostas: [],
  imagens: [],
  aprovacao: null,
});

const valueAt = (ficha, field) => field.split('.').reduce((value, key) => value?.[key], ficha);
const isFilled = (value) => (Array.isArray(value) ? value.length > 0 : isText(value));

export const openFields = (ficha) => [...ALWAYS_NEEDED, ...MAY_NOT_APPLY.filter((field) => !ficha.naoSeAplica?.includes(field))]
  .filter((field) => !isFilled(valueAt(ficha, field)));

export const missingViews = (ficha) => VISTAS_NECESSARIAS
  .filter((vista) => !ficha.imagens?.some((imagem) => imagem.uso === 'oficial' && imagem.vista === vista));

function proposalsField(say, value) {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    say('propostas', 'must be a list');
    return;
  }
  value.forEach((item, index) => {
    const at = `propostas[${index}]`;
    if (!onlyKeys(say, at, item, ['campo', 'valor', 'motivo'])) return;
    if (!PROPOSABLE.includes(item.campo)) say(`${at}.campo`, `must be one of: ${PROPOSABLE.join(', ')}`);
    if (!isText(item.valor)) say(`${at}.valor`, 'must be the suggestion, in words');
    textField(say, `${at}.motivo`, item.motivo);
  });
}

function imagesField(say, value, dir) {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    say('imagens', 'must be a list');
    return;
  }
  value.forEach((item, index) => {
    const at = `imagens[${index}]`;
    if (!onlyKeys(say, at, item, ['arquivo', 'uso', 'vista', 'nota'])) return;
    if (typeof item.arquivo !== 'string' || !IMAGE_FILE.test(item.arquivo)) say(`${at}.arquivo`, `must be a PNG, JPG or WebP inside ${IMAGENS_DO_PERSONAGEM}/, as ${IMAGENS_DO_PERSONAGEM}/rosto.png`);
    else if (!isFile(path.join(dir, item.arquivo))) say(`${at}.arquivo`, `${item.arquivo} does not exist`);
    if (!USOS.includes(item.uso)) say(`${at}.uso`, `must be one of: ${USOS.join(', ')}`);
    if (!VISTAS.includes(item.vista)) say(`${at}.vista`, `must be one of: ${VISTAS.join(', ')}`);
    textField(say, `${at}.nota`, item.nota);
  });
}

function speechField(say, value) {
  if (value === undefined || !onlyKeys(say, 'fala', value, ['jeito', 'bordoes', 'evita'])) return;
  textField(say, 'fala.jeito', value.jeito);
  textListField(say, 'fala.bordoes', value.bordoes);
  textListField(say, 'fala.evita', value.evita);
}

function notApplicableField(say, ficha) {
  const { naoSeAplica } = ficha;
  textListField(say, 'naoSeAplica', naoSeAplica);
  if (!Array.isArray(naoSeAplica)) return;
  naoSeAplica.filter((field) => !MAY_NOT_APPLY.includes(field)).forEach((field) => say('naoSeAplica', `cannot hold ${JSON.stringify(field)} (${MAY_NOT_APPLY.join(', ')})`));
  naoSeAplica.filter((field) => isFilled(valueAt(ficha, field))).forEach((field) => say('naoSeAplica', `says ${field} does not apply, but it is filled`));
}

// Every problem of a sheet. `series` are the names of the series the Projeto has.
export function fichaProblems(ficha, { nome, dir, series }) {
  const { problems, say } = problemList();
  if (!onlyKeys(say, 'ficha', ficha, ['schemaVersion', 'nome', 'aprovacao', ...FICHA_FIELDS])) return problems;
  if (ficha.nome !== nome) say('nome', `must be ${JSON.stringify(nome)}, the name of its folder`);
  if (ficha.forma !== undefined && ficha.forma !== '' && !FORMAS.includes(ficha.forma)) say('forma', `must be one of: ${FORMAS.join(', ')}`);
  textField(say, 'papel', ficha.papel);
  textListField(say, 'series', ficha.series);
  if (Array.isArray(ficha.series)) {
    ficha.series.filter((name) => isLine(name) && !series.includes(nfc(name))).forEach((name) => say('series', `names ${JSON.stringify(name)}, which this Projeto does not have (nova-serie creates it)`));
  }
  for (const [group, fields] of Object.entries(GROUPS)) {
    if (ficha[group] !== undefined && onlyKeys(say, group, ficha[group], fields)) fields.forEach((field) => textField(say, `${group}.${field}`, ficha[group][field]));
  }
  namedListField(say, 'figurinos', ficha.figurinos, ['nome', 'quando', 'descricao']);
  namedListField(say, 'objetos', ficha.objetos, ['nome', 'descricao']);
  speechField(say, ficha.fala);
  rulesField(say, ficha.regras);
  notApplicableField(say, ficha);
  proposalsField(say, ficha.propostas);
  imagesField(say, ficha.imagens, dir);
  approvalField(say, ficha.aprovacao);
  return problems;
}

export const fichaState = (ficha, dir) => approvalState(ficha.aprovacao, fichaFingerprint(ficha, dir));

const bytesDigest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// What she approves: the decided fields and the official images. A new suggestion or a study image
// changes nothing she approved, so neither makes the approval stale.
export function fichaFingerprint(ficha, dir) {
  const { aprovacao, propostas, imagens = [], ...decided } = ficha;
  const official = imagens.filter((imagem) => imagem.uso === 'oficial')
    .map((imagem) => ({ ...imagem, sha256: bytesDigest(path.join(dir, imagem.arquivo)) }));
  return digestOf(JSON.stringify({ ...decided, imagens: official }));
}

// `lida` is what the file holds when it can be read at all, so an edit can repair a sheet whose only
// trouble is an image or a series that is gone. `ficha` is there only for a sheet with no problem.
function readFicha(projetoDir, folderName, series) {
  const nome = nfc(folderName);
  const dir = path.join(projetoDir, PERSONAGENS, folderName);
  const file = path.join(dir, FICHA);
  if (!fs.existsSync(file)) return { nome, dir, file, problems: [`${FICHA} is missing`] };
  const { value, problem } = parseJson(fs.readFileSync(file, 'utf8'));
  const problems = problem ? [problem] : fichaProblems(value, { nome, dir, series });
  if (problems.length > 0) return { nome, dir, file, problems, lida: isObject(value) ? value : null };
  const abertos = openFields(value);
  return {
    nome, dir, file, ficha: value, lida: value, problems, abertos, situacao: fichaState(value, dir),
  };
}

export const fichasOf = (projetoDir, series) => subfolders(path.join(projetoDir, PERSONAGENS)).map((name) => readFicha(projetoDir, name, series));

export const isApproved = ({ situacao }) => situacao === APPROVAL_STATES.current;
