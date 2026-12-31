// The Projeto briefing (`projeto.md`): one pt-BR section per topic of the Projeto Grilling.
// Each section starts as a placeholder; a section still holding it has not been answered,
// which is how `estado` tells an interrupted Grilling from one ready for the Kit approval Gate.

import { DEFAULT_TIPO, perspectivaDe } from './perspectiva.mjs';

// The same placeholder marks the unanswered sections of a Vídeo's short briefing (video.mjs).
export const PLACEHOLDER = '_A preencher na entrevista._';

// The Grilling's catalogue of a kind, in the order the Entrevistador asks it. The Criadora reads this
// file, so the headings are pt-BR.
export const briefingSections = (tipo) => (perspectivaDe(tipo) ?? perspectivaDe(DEFAULT_TIPO)).entrevista;

export function briefingTemplate(nome, createdAt, tipo = DEFAULT_TIPO) {
  const sections = briefingSections(tipo).map((title) => `## ${title}\n\n${PLACEHOLDER}\n`).join('\n');
  return `---\nnome: "${nome}"\ntipo: ${tipo}\ncriadoEm: ${createdAt}\n---\n# ${nome}\n\n${sections}`;
}

// How many sections still wait for her answer.
export const unansweredSections = (text) => text.split(PLACEHOLDER).length - 1;
