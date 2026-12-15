import { studioCommandPattern } from './commands.mjs';

const PERSONA_TOOLS = new Set(['Agent', 'Task']);

const callsStudioCommand = (...commands) => {
  const pattern = studioCommandPattern(...commands);
  return (call) => call.name === 'Bash' && pattern.test(call.input?.command ?? '');
};
const persona = (...names) => (call) => PERSONA_TOOLS.has(call.name) && names.includes(call.input?.subagent_type);
const skill = (name) => (call) => call.name === 'Skill' && call.input?.skill === name;
const anyOf = (...matchers) => (call) => matchers.some((matches) => matches(call));

const startsWithPlano = anyOf(skill('estudio:plano'), persona('estudio:roteirista-estrategista'));
const startsCriticos = anyOf(persona('estudio:qc-tecnico'), callsStudioCommand('qc', 'prova'));

const GRAVADO_PHASES = [
  { name: 'Setup' },
  { name: 'Ingest e briefing', starts: callsStudioCommand('novo-video') },
  { name: 'Plano', starts: startsWithPlano },
  { name: 'Quadros', starts: persona('estudio:diretor-de-arte') },
  { name: 'v01 build', starts: callsStudioCommand('nova-versao') },
  { name: 'Críticos', starts: startsCriticos },
  { name: 'Revisão', starts: callsStudioCommand('abrir-revisao') },
  { name: 'Entrega', starts: callsStudioCommand('decidir-revisao') },
  { name: 'Arquivo', starts: callsStudioCommand('arquivar') },
];

const NARRADO_PHASES = [
  { name: 'Setup' },
  { name: 'Ideia', starts: callsStudioCommand('novo-video') },
  { name: 'Pesquisa e Roteiro', starts: callsStudioCommand('escolher-tema', 'dossie') },
  { name: 'Narração', starts: callsStudioCommand('narracao') },
  { name: 'Plano', starts: startsWithPlano },
  { name: 'Quadros', starts: persona('estudio:diretor-de-arte') },
  { name: 'Fontes', starts: skill('estudio:edicao') },
  { name: 'v01 build', starts: callsStudioCommand('nova-versao') },
  { name: 'Partes', starts: callsStudioCommand('partes-do-render') },
  { name: 'Críticos', starts: startsCriticos },
  { name: 'Revisão', starts: callsStudioCommand('abrir-revisao') },
  { name: 'Entrega', starts: callsStudioCommand('decidir-revisao') },
  { name: 'Arquivo', starts: callsStudioCommand('arquivar') },
];

export const PHASES_BY_KIND = { gravado: GRAVADO_PHASES, narrado: NARRADO_PHASES };
