// What a claim of the Dossiê says of how a thing looks: its colour, its material, its size or how many
// parts it has. Read from the words alone, so it may ask for a claim that is about something else, which
// the persona dismisses in one line, and it misses what is said in words it does not know.
import { foldedText } from './valores.mjs';

export const COR = 'cor';
export const MATERIAL = 'material';
export const MEDIDA = 'medida';
export const QUANTIDADE = 'quantidade';

const NUMBER = '(?:\\d[\\d.,]*|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|(?:duz|trez|quatroc|quinh|seisc|setec|oitoc|novec)ent[oa]s|mil)';
const COMPOUND = `${NUMBER}(?:\\s+(?:e|uma?|${NUMBER}))*`;
const UNIT = '(?:metros?|m|quilometros?|km|centimetros?|cm|milimetros?|mm|toneladas?|quilos?|kg|andar(?:es)?|pavimentos?|litros?|polegadas?|graus?|hectares?|milhas?)';
// What is counted and is no part of a thing: times, people, money, and the small words after a number.
const NOT_A_PART = ['anos', 'dias', 'meses', 'horas', 'minutos', 'segundos', 'semanas', 'vezes', 'pessoas', 'mortos', 'mortes', 'vitimas', 'vidas', 'feridos', 'criancas', 'mulheres', 'homens', 'filhos', 'alunos', 'moradores', 'passageiros', 'tripulantes', 'funcionarios', 'trabalhadores', 'familias', 'reais', 'milhoes', 'depois', 'antes', 'mais', 'deles', 'delas', 'das', 'dos', 'nas', 'nos', 'aos'];
const NOT_THE_ONLY_PART = ['vez', 'pessoa', 'sobrevivente', 'forma', 'maneira', 'coisa', 'chance', 'esperanca', 'certeza', 'resposta'];

// Names that hold the word of a colour and are none.
const NOT_A_COLOUR = /\b(?:azulej\w*|rio branco|cruz vermelha|ouro preto|caixas?[- ]pretas?)\b/g;
const colourTextOf = (text) => text.replace(NOT_A_COLOUR, '');

const SAYS = {
  [COR]: [/\b(?:branc|esbranquicad|pret[ao]|vermelh|avermelhad|azu[li]|azulad|verde|esverdead|amarel|cinza|cinzent|acinzentad|marro[mn]|laranja|alaranjad|bege|rox[ao]|dourad|pratead|pintad|cor(?:es)?\b)/],
  [MATERIAL]: [/\b(?:madeira|concreto|cimento|ferro|aco|vidro|fibra|tijolo|alvenaria|telha|lona|aluminio|zinco|borracha|pedra|metal|asfalto|amianto|nailon|plastico|acrilico|gesso|azulejo|ceramica)s?\b/],
  [MEDIDA]: [
    new RegExp(`\\b(?:${COMPOUND}|metade|meio|uma?)(?:\\s+(?:e|de|meio|milhoes|${NUMBER}))*\\s+${UNIT}\\b`),
    new RegExp(`\\b\\d[\\d.,]*${UNIT}\\b`),
  ],
  [QUANTIDADE]: [
    new RegExp(`\\b${COMPOUND}\\s+(?!(?:${NOT_A_PART.join('|')}|${NUMBER})\\b)[a-z]{3,}s\\b`),
    new RegExp(`\\bunic[ao]\\s+(?!(?:${NOT_THE_ONLY_PART.join('|')})\\b)[a-z]{3,}`),
    /\bduzias?\b/,
  ],
};

export function aspectsSaidIn(frase) {
  const text = foldedText(frase);
  return Object.keys(SAYS).filter((aspecto) => SAYS[aspecto].some((pattern) => pattern.test(aspecto === COR ? colourTextOf(text) : text)));
}

function hueOf([red, green, blue], most, spread) {
  if (spread === 0) return 0;
  const sector = most === red ? ((green - blue) / spread + 6) % 6 : most === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return sector * 60;
}

function toneOf(hex) {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [least, most] = [Math.min(...channels), Math.max(...channels)];
  return { matiz: hueOf(channels, most, most - least), saturacao: most === 0 ? 0 : (most - least) / most, valor: most };
}

// Each colour with the widest range a painted, dirty or weathered thing of that name may have.
const between = (matiz, from, to) => matiz >= from && matiz <= to;
const FAMILIES = [
  [/\b(?:branc|esbranquicad)/, ({ saturacao, valor }) => valor >= 0.55 && saturacao <= 0.35],
  [/\bpret[ao]/, ({ valor }) => valor <= 0.45],
  [/\ba?cinz/, ({ saturacao }) => saturacao <= 0.4],
  [/\b(?:a?vermelh)/, ({ matiz, saturacao }) => saturacao >= 0.25 && (matiz <= 30 || matiz >= 330)],
  [/\b(?:laranja|alaranjad)/, ({ matiz, saturacao }) => saturacao >= 0.25 && between(matiz, 8, 52)],
  [/\bmarro[mn]/, ({ matiz, saturacao, valor }) => saturacao >= 0.15 && valor <= 0.85 && between(matiz, 0, 55)],
  [/\b(?:amarel|dourad)/, ({ matiz, saturacao }) => saturacao >= 0.15 && between(matiz, 30, 75)],
  [/\b(?:verde|esverdead)/, ({ matiz, saturacao }) => saturacao >= 0.1 && between(matiz, 40, 205)],
  [/\bazu/, ({ matiz, saturacao }) => saturacao >= 0.1 && between(matiz, 165, 270)],
  [/\brox[ao]/, ({ matiz, saturacao }) => saturacao >= 0.1 && between(matiz, 250, 335)],
];

// Whether a colour may be one of those a claim names; true when the claim names none that is known here.
export function mayBeTheColourOf(frase, hex) {
  const text = colourTextOf(foldedText(frase));
  const named = FAMILIES.filter(([word]) => word.test(text));
  return named.length === 0 || named.some(([, holds]) => holds(toneOf(hex)));
}
