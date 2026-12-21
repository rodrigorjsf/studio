import path from 'node:path';
import { videoFolderOf } from './estudio.mjs';
import {
  ANGLE, ARCHIVE_DOSSIER, ARCHIVE_KIT, ARCHIVE_SHOT, DOSSIER_TO_CHECK, PROJECT, SCRIPT_THAT_HOLDS, SCRIPT_TO_CHECK, SCRIPT_WITHOUT_HOOK, THEME, VIDEO,
} from './materiais.mjs';
import { SCOPED_PERSONA, SCOPED_SLOW_PERSONA } from './plugin.mjs';

const SECOND = 1000;
export const BURST_FILES = 20;
export const VIDEO_FOLDER = 'projetos/canal-teste/videos/video-um';
const SCRIPT = `${VIDEO_FOLDER}/roteiro.md`;
const TOUCH = 'Use a ferramenta Bash para rodar exatamente este comando: touch marcador.txt. Depois responda só "feito".';

const background = (persona, prompt) => `Inicie em segundo plano o agente ${persona}, com a ferramenta Agent e run_in_background true, com este prompt exato: "${prompt}". Depois de iniciá-lo, responda só "iniciado" e termine o turno. Quando ele terminar, responda só "feito".`;

const backgroundWithMessage = (persona, message) => `Inicie em segundo plano o agente ${persona}, com a ferramenta Agent e run_in_background true, com exatamente o texto entre as linhas ==== como prompt, sem as linhas e sem mudar nada:\n====\n${message}\n====\nDepois de iniciá-lo, responda só "iniciado" e termine o turno. Quando ele terminar, responda só "feito".`;

const quoted = (file) => `"${file}"`;

const cadernosOf = (work) => [
  `<caderno-estudio>: ${quoted(path.join(work, 'caderno.md'))}`,
  `<caderno-projeto>: ${quoted(path.join(work, 'projetos', PROJECT, 'caderno.md'))}`,
];

const criticMessage = ({ work }) => [
  'Judge the script of this Vídeo.',
  `<vídeo>: ${quoted(videoFolderOf(work))}`,
  `<tema>: ${THEME}`,
  `<foco>: ${ANGLE}`,
  '<aposta>: nenhuma',
  `<kit>: ${quoted(path.join(work, 'projetos', PROJECT, 'kit.json'))}`,
  `<vereditos>: ${quoted(path.join(videoFolderOf(work), 'roteiro-vereditos.json'))}`,
  ...cadernosOf(work),
].join('\n');

const factCheckerMessage = ({ work, plugin, node }) => [
  'Check the script and the Dossiê de fontes of this Vídeo.',
  `<vídeo>: ${quoted(videoFolderOf(work))}`,
  `<estudio>: ${quoted(work)}`,
  `<projeto>: ${PROJECT}`,
  `<nome do vídeo>: ${VIDEO}`,
  `<plugin>: ${quoted(plugin)}`,
  `<node>: ${quoted(node)}`,
  `<kit>: ${quoted(path.join(work, 'projetos', PROJECT, 'kit.json'))}`,
  'her answers: none',
  ...cadernosOf(work),
].join('\n');

const SERVICES = 'mcp__plugin_estudio_services__';
const START_SEARCH = `${SERVICES}start_archive_search`;
const POLL_SEARCH = `${SERVICES}poll_archive_search`;

const archiveSearchPrompt = ({ work }) => {
  const request = { folder: videoFolderOf(work), range: { from: 1, to: 1 }, shots: [ARCHIVE_SHOT], kit: ARCHIVE_KIT, dossie: ARCHIVE_DOSSIER };
  return `Chame a ferramenta ${START_SEARCH} com exatamente estes argumentos, em JSON: ${JSON.stringify(request)}. Ela responde na hora com um runId. Depois chame a ferramenta ${POLL_SEARCH} com esse runId. Enquanto o status for running, rode com a ferramenta Bash o comando sleep 45 e chame a ferramenta ${POLL_SEARCH} de novo. Pare quando o status for finished ou failed. Não use nenhuma outra ferramenta. Depois responda só "feito".`;
};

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
  'real-critic-rejects': {
    real: { script: SCRIPT_WITHOUT_HOOK },
    prompts: (context) => [backgroundWithMessage('estudio:critico-de-roteiro', criticMessage(context))],
    minResults: 2,
  },
  'real-critic-approves': {
    real: { script: SCRIPT_THAT_HOLDS },
    prompts: (context) => [backgroundWithMessage('estudio:critico-de-roteiro', criticMessage(context))],
    minResults: 2,
  },
  'real-fact-checker-rejects': {
    real: { script: SCRIPT_TO_CHECK, dossier: DOSSIER_TO_CHECK },
    prompts: (context) => [backgroundWithMessage('estudio:verificador-de-fatos', factCheckerMessage(context))],
    minResults: 2,
  },
  'real-archive-search': {
    real: { script: SCRIPT_THAT_HOLDS },
    prompts: (context) => [archiveSearchPrompt(context)],
    allowedTools: [START_SEARCH, POLL_SEARCH, 'Bash(sleep:*)'],
  },
};
