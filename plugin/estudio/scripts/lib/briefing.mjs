// The Projeto briefing (`projeto.md`): one pt-BR section per topic of the Projeto Grilling.
// Each section starts as a placeholder; a section still holding it has not been answered,
// which is how `estado` tells an interrupted Grilling from one ready for the Kit approval Gate.

import { DEFAULT_TIPO } from './tipo.mjs';

// The Grilling's catalogue, in the order the Entrevistador asks it. The Criadora reads this
// file, so the headings are pt-BR.
export const BRIEFING_SECTIONS = [
  'Negócio',
  'Público',
  'Tom de voz',
  'Referências',
  'Comportamento de câmera',
  'Enquadramento',
  'Prints',
  'Interação com imagens',
  'Animações',
  'Ritmo',
  'Legendas',
  'Cores',
  'Som',
  'Música',
  'Entregáveis',
  'Orçamento de créditos',
];

// The same placeholder marks the unanswered sections of a Vídeo's short briefing (video.mjs).
export const PLACEHOLDER = '_A preencher na entrevista._';

export const NARRADO_BRIEFING_SECTIONS = [
  'Nicho e idioma',
  'Público',
  'Tom de voz',
  'Referências',
  'Cadência',
  'Receita visual e estilo',
  'Animações',
  'Ritmo',
  'Legendas',
  'Cores',
  'Som',
  'Música',
  'Entregáveis',
  'Custos e segunda opinião',
];

export const FICCAO_BRIEFING_SECTIONS = [
  'Universo e público',
  'Séries',
  'Regras do canal',
  'Tom das histórias',
  'Referências',
  'Estilos visuais',
  'Vozes e jeito de falar',
  'Ritmo',
  'Legendas',
  'Cores',
  'Som',
  'Música',
  'Entregáveis',
];

const SECTIONS_BY_TIPO = { gravado: BRIEFING_SECTIONS, narrado: NARRADO_BRIEFING_SECTIONS, ficcao: FICCAO_BRIEFING_SECTIONS };

export const briefingSections = (tipo) => SECTIONS_BY_TIPO[tipo] ?? BRIEFING_SECTIONS;

export function briefingTemplate(nome, createdAt, tipo = DEFAULT_TIPO) {
  const sections = briefingSections(tipo).map((title) => `## ${title}\n\n${PLACEHOLDER}\n`).join('\n');
  return `---\nnome: "${nome}"\ntipo: ${tipo}\ncriadoEm: ${createdAt}\n---\n# ${nome}\n\n${sections}`;
}

// How many sections still wait for her answer.
export const unansweredSections = (text) => text.split(PLACEHOLDER).length - 1;
