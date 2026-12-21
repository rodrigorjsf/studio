import { SCOPED_PERSONA, SCOPED_SLOW_PERSONA } from './plugin.mjs';

const SECOND = 1000;
export const BURST_FILES = 20;
export const VIDEO_FOLDER = 'projetos/canal-teste/videos/video-um';
const SCRIPT = `${VIDEO_FOLDER}/roteiro.md`;
const TOUCH = 'Use a ferramenta Bash para rodar exatamente este comando: touch marcador.txt. Depois responda só "feito".';

const background = (persona, prompt) => `Inicie em segundo plano o agente ${persona}, com a ferramenta Agent e run_in_background true, com este prompt exato: "${prompt}". Depois de iniciá-lo, responda só "iniciado" e termine o turno. Quando ele terminar, responda só "feito".`;

export const SCENARIOS = {
  persona: { prompts: [background(SCOPED_PERSONA, `Leia o roteiro ${SCRIPT} e dê o veredito`)], minResults: 2 },
  running: { prompts: [background(SCOPED_SLOW_PERSONA, `Trabalhe no vídeo ${VIDEO_FOLDER}`)], minResults: 2 },
  foreground: {
    prompts: [`Use o agente ${SCOPED_PERSONA}, com a ferramenta Agent, com este prompt exato: "Leia o roteiro ${SCRIPT} e dê o veredito". Quando ele responder, diga só o veredito.`],
  },
  'foreground-helper': {
    prompts: ['Use o agente web-fetch, com a ferramenta Agent, com este prompt exato: "Abra https://example.com e diga o título da página". Quando ele responder, diga só o título.'],
  },
  permission: { prompts: [TOUCH], answer: 'allow', answerDelayMs: 9 * SECOND },
  'permission-deny': { prompts: [TOUCH], answer: 'deny', answerDelayMs: SECOND },
  question: {
    prompts: ['Use a ferramenta AskUserQuestion para me perguntar qual cor prefiro, com as opções azul e verde. Depois diga só a cor escolhida.'],
    answer: 'allow',
    answerDelayMs: 9 * SECOND,
  },
  interrupt: {
    prompts: ['Use a ferramenta Bash para rodar exatamente este comando: sleep 60. Depois responda só "feito".'],
    answer: 'allow',
    interruptOn: 'tool_use',
    interruptDelayMs: 4 * SECOND,
  },
  'interrupt-at-prompt': {
    prompts: [TOUCH],
    answer: 'allow',
    answerDelayMs: 40 * SECOND,
    interruptOn: 'permission_request',
    interruptDelayMs: 3 * SECOND,
  },
  burst: {
    prompts: [`Leia, com a ferramenta Read, um arquivo por vez e em sequência, esperando cada leitura terminar antes da próxima, os arquivos a01.txt até a${String(BURST_FILES).padStart(2, '0')}.txt. Depois responda só "lido".`],
  },
  ola: { prompts: ['Diga só: ok.'] },
};
