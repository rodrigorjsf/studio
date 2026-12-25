// The Perfil schema: who the Criadora is, written once by the Entrevistador (the Perfil
// Grilling) and edited with /estudio:perfil. The document is pt-BR; its frontmatter holds
// one key per Grilling question, so skills and `estado` read the same answers:
//
//   quem-sou             who she is (free text)
//   trabalho             what she makes, and for whom (free text)
//   rotina               when she records and edits (free text)
//   tempo-para-aprovar   how much time she has to approve things (free text)
//   nivel-tecnico        iniciante | intermediário | avançado
//   tom                  explicar mais | decidir mais
//   autonomia            baixa | média | alta
//   limpeza-desde        when she answered `limpeza: automática` (registrar-limpeza): the studio cleans
//                        by itself the Vídeos published from then on
//   decide-voce          list of the keys above she left to the Diretor ("decide você"):
//                        their values are the Diretor's recommendation, an assumed default
//
// Choice values are matched ignoring accents and case ("media" is "média") and reported in
// their canonical pt-BR spelling.
import { foldedText, isIsoDate } from './valores.mjs';

export const APOSTA_DELA = 'minha';
export const APOSTA_DO_ESTUDIO = 'do estúdio';
export const PAINEL_SIM = 'sim';
export const PAINEL_NAO = 'não';
export const LIMPEZA_PERGUNTAR = 'perguntar';
export const LIMPEZA_AUTOMATICA = 'automática';

const FREE_TEXT = ['quem-sou', 'trabalho', 'rotina', 'tempo-para-aprovar'];
const CHOICES = {
  'nivel-tecnico': ['iniciante', 'intermediário', 'avançado'],
  tom: ['explicar mais', 'decidir mais'],
  autonomia: ['baixa', 'média', 'alta'],
};
const OPTIONAL_CHOICES = { aposta: [APOSTA_DELA, APOSTA_DO_ESTUDIO] };
export const PAINEL_ANSWERS = [PAINEL_SIM, PAINEL_NAO];
export const LIMPEZA_ANSWERS = [LIMPEZA_PERGUNTAR, LIMPEZA_AUTOMATICA];
const ALL_CHOICES = {
  ...CHOICES, ...OPTIONAL_CHOICES, painel: PAINEL_ANSWERS, limpeza: LIMPEZA_ANSWERS,
};
export const PERFIL_QUESTIONS = [...FREE_TEXT, ...Object.keys(CHOICES)];
const DECIDE_VOCE_KEYS = [...PERFIL_QUESTIONS, ...Object.keys(OPTIONAL_CHOICES)];

export function choiceOf(options, value) {
  if (typeof value !== 'string') return null;
  return options.find((option) => foldedText(option) === foldedText(value)) ?? null;
}

// Returns the Perfil's reported fields and the validation messages (empty when valid).
// A choice that fails validation is reported as null; callers act only when `errors` is empty.
export function readPerfil(data) {
  const messages = [];
  const answered = (key) => data[key] != null && String(data[key]).trim() !== '';
  for (const key of PERFIL_QUESTIONS) {
    if (!answered(key)) messages.push(`missing answer "${key}"`);
  }
  const values = {};
  for (const [key, options] of Object.entries(ALL_CHOICES)) {
    values[key] = choiceOf(options, data[key]);
    if (answered(key) && !values[key]) messages.push(`${key} ${JSON.stringify(data[key])} must be one of: ${options.join(', ')}`);
  }
  let decideVoce = data['decide-voce'] ?? [];
  if (!Array.isArray(decideVoce)) {
    messages.push('decide-voce must be a list of question keys');
    decideVoce = [];
  }
  for (const key of decideVoce) {
    if (!DECIDE_VOCE_KEYS.includes(key)) messages.push(`decide-voce names an unknown question ${JSON.stringify(key)}`);
  }
  const aposta = answered('aposta') ? values.aposta : APOSTA_DELA;
  return {
    messages,
    fields: {
      autonomia: values.autonomia, tom: values.tom, nivelTecnico: values['nivel-tecnico'], aposta, painel: values.painel, limpeza: values.limpeza, limpezaDesde: isIsoDate(data['limpeza-desde']) ? data['limpeza-desde'] : null, decideVoce,
    },
  };
}
