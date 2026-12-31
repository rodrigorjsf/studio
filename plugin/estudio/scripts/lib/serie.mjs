// A series of a Ficção Projeto (`series/<série>/serie.json`): the world its stories happen in, the
// rules they keep and the named styles its scenes are drawn in. A Projeto holds as many as she wants,
// and nothing here names a program or a service that draws or animates.
//
//   {"schemaVersion": 1, "nome": "<série>", "premissa": "", "mundo": "", "tom": "",
//    "regras": {"sempre": [], "nunca": []}, "estilos": [{"nome", "quando", "descricao"}]}
import fs from 'node:fs';
import path from 'node:path';
import {
  namedListField, onlyKeys, problemList, textField, textListField,
} from './conferencia.mjs';
import { nfc, subfolders } from './estado.mjs';
import { SERIE, SERIES } from './layout.mjs';
import { isObject, parseJson } from './valores.mjs';

export const SERIE_FIELDS = ['premissa', 'mundo', 'tom', 'regras', 'estilos'];
export const REGRAS_FIELDS = ['sempre', 'nunca'];
const STYLE_FIELDS = ['nome', 'quando', 'descricao'];

export const newSerie = (nome) => ({
  schemaVersion: 1, nome, premissa: '', mundo: '', tom: '', regras: { sempre: [], nunca: [] }, estilos: [],
});

export function rulesField(say, value) {
  if (value === undefined || !onlyKeys(say, 'regras', value, REGRAS_FIELDS)) return;
  REGRAS_FIELDS.forEach((key) => textListField(say, `regras.${key}`, value[key]));
}

export const stylesField = (say, value) => namedListField(say, 'estilos', value, STYLE_FIELDS);

export function serieProblems(serie, nome) {
  const { problems, say } = problemList();
  if (!onlyKeys(say, 'serie', serie, ['schemaVersion', 'nome', ...SERIE_FIELDS])) return problems;
  if (serie.nome !== nome) say('nome', `must be ${JSON.stringify(nome)}, the name of its folder`);
  ['premissa', 'mundo', 'tom'].forEach((key) => textField(say, key, serie[key]));
  rulesField(say, serie.regras);
  stylesField(say, serie.estilos);
  return problems;
}

// What a series still lacks before a script can lean on it.
export const openSerieFields = (serie) => [
  ...(serie.premissa?.trim() ? [] : ['premissa']),
  ...(serie.mundo?.trim() ? [] : ['mundo']),
  ...(serie.estilos?.length > 0 ? [] : ['estilos']),
];

function readSerie(projetoDir, folderName) {
  const nome = nfc(folderName);
  const file = path.join(projetoDir, SERIES, folderName, SERIE);
  if (!fs.existsSync(file)) return { nome, file, problems: [`${SERIE} is missing`] };
  const { value, problem } = parseJson(fs.readFileSync(file, 'utf8'));
  const problems = problem ? [problem] : serieProblems(value, nome);
  return problems.length > 0 ? { nome, file, problems, lida: isObject(value) ? value : null } : { nome, file, serie: value, lida: value, problems };
}

export const seriesOf = (projetoDir) => subfolders(path.join(projetoDir, SERIES)).map((name) => readSerie(projetoDir, name));
