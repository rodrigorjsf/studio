const PERSONA_TOOLS = new Set(['Agent', 'Task']);

const estudioCommand = (...commands) => {
  const pattern = new RegExp(`(estudio\\.mjs"?|"\\$\\{?[A-Za-z_]+\\}?")\\s+(${commands.join('|')})(\\s|"|$)`);
  return (call) => call.name === 'Bash' && pattern.test(call.input?.command ?? '');
};
const persona = (...names) => (call) => PERSONA_TOOLS.has(call.name) && names.includes(call.input?.subagent_type);
const skill = (name) => (call) => call.name === 'Skill' && call.input?.skill === name;
const anyOf = (...matchers) => (call) => matchers.some((matches) => matches(call));

const startsWithPlano = anyOf(skill('estudio:plano'), persona('estudio:roteirista-estrategista'));
const startsCriticos = anyOf(persona('estudio:qc-tecnico'), estudioCommand('qc', 'prova'));

const GRAVADO_PHASES = [
  { name: 'Setup' },
  { name: 'Ingest e briefing', starts: estudioCommand('novo-video') },
  { name: 'Plano', starts: startsWithPlano },
  { name: 'Quadros', starts: persona('estudio:diretor-de-arte') },
  { name: 'v01 build', starts: estudioCommand('nova-versao') },
  { name: 'Críticos', starts: startsCriticos },
  { name: 'Revisão', starts: estudioCommand('abrir-revisao') },
  { name: 'Entrega', starts: estudioCommand('decidir-revisao') },
  { name: 'Arquivo', starts: estudioCommand('arquivar') },
];

const NARRADO_PHASES = [
  { name: 'Setup' },
  { name: 'Ideia', starts: estudioCommand('novo-video') },
  { name: 'Pesquisa e Roteiro', starts: estudioCommand('escolher-tema', 'dossie') },
  { name: 'Narração', starts: estudioCommand('narracao') },
  { name: 'Plano', starts: startsWithPlano },
  { name: 'Quadros', starts: persona('estudio:diretor-de-arte') },
  { name: 'Fontes', starts: skill('estudio:edicao') },
  { name: 'v01 build', starts: estudioCommand('nova-versao') },
  { name: 'Partes', starts: estudioCommand('partes-do-render') },
  { name: 'Críticos', starts: startsCriticos },
  { name: 'Revisão', starts: estudioCommand('abrir-revisao') },
  { name: 'Entrega', starts: estudioCommand('decidir-revisao') },
  { name: 'Arquivo', starts: estudioCommand('arquivar') },
];

export const JOURNEY_KINDS = { gravado: GRAVADO_PHASES, narrado: NARRADO_PHASES };
