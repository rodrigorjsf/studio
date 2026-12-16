import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remotionAcceleration } from './codificador.mjs';
import { approvalOutcome } from './fingerprint.mjs';
import { freeRamMbOf, processorsOf } from './hardware.mjs';
import { FORMATOS, kitOfVideo } from './kit.mjs';
import {
  compositionIdProblem, ENTREGA, matches, renderFileOf, REVISAO, versionNameProblem,
} from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isInsideVideo } from './plano-narrado.mjs';
import {
  compositionOf, currentPartsPlan, narradoProps, renderPropsFileOf,
} from './render-narrado.mjs';
import { findVideo, readVideoRecord } from './video.mjs';
import { isObject, parseJsonObject } from './valores.mjs';

const REMOTION_CLI_FILE = 'node_modules/@remotion/cli/remotion-cli.js';
const REMOTION_CLI = `"${REMOTION_CLI_FILE}"`;
const BUNDLER = '--rspack';
const ESTUDIO_CLI = fileURLToPath(new URL('../estudio.mjs', import.meta.url));
const RENDER_DRIVER = fileURLToPath(new URL('../render-driver.mjs', import.meta.url));
const VIDEO_BITRATE = '--video-bitrate=8M';
const PROCESSORS_PER_CONCURRENCY = 4;
const MIN_CONCURRENCY_BY_PROCESSORS = 2;
const MAX_CONCURRENCY = 4;
const RENDER_BASE_RAM_MB = 1600;
const GRAVADO_TAB_RAM_MB = 900;
const NARRADO_TAB_RAM_MB = 300;
const ASKS = ['composicao', 'versao', 'partes', 'quadros', 'entrega'];
const STILL_FILE = /\.png$/i;
const REFUSAL_MESSAGES = {
  'needs-composicao': 'add composicao, the Gravado Vídeo\'s composition id, to ask for its version, its Entrega or a still without a composicao of its own',
  'gravado-has-no-parts': 'a Gravado Vídeo renders in one pass: ask for versao, not partes',
  'narrado-renders-in-parts': 'a Narrado Vídeo renders in parts that juntar-render joins: ask for partes, not versao',
  'narrado-delivery-is-a-copy': 'a Narrado Vídeo\'s Entrega is the approved version\'s render copied byte for byte: copy it and render nothing',
  'no-kit': 'the Vídeo has no Kit (kit.json in the Vídeo or its Projeto): finish the Projeto\'s Kit, then ask again',
  'no-remotion': `this Estúdio has no Remotion (${REMOTION_CLI_FILE} is missing): run the Preparação, which installs the Estúdio's Remotion dependencies, then ask again`,
};
const OVERLAY_FLAGS = ['--codec=prores', '--prores-profile=4444', '--pixel-format=yuva444p10le', '--image-format=png', '--muted'];

const concurrencyByProcessors = (processors) => Math.min(MAX_CONCURRENCY, Math.max(MIN_CONCURRENCY_BY_PROCESSORS, Math.floor(processors / PROCESSORS_PER_CONCURRENCY)));
const concurrencyByRam = (freeRamMb, tabRamMb) => Math.floor((freeRamMb - RENDER_BASE_RAM_MB) / tabRamMb);

export const concurrencyFor = ({ processors, freeRamMb, narrado }) => Math.max(1, Math.min(
  concurrencyByProcessors(processors),
  concurrencyByRam(freeRamMb, narrado ? NARRADO_TAB_RAM_MB : GRAVADO_TAB_RAM_MB),
));

const doubleQuoted = (text) => `"${text.replace(/[\\"$`]/g, '\\$&')}"`;
const singleQuoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
const propsFlag = (props) => `--props=${singleQuoted(JSON.stringify(props))}`;
const propsFileFlag = (file) => `--props=${doubleQuoted(file)}`;

function remotionCommand(estudio, verb, composition, output, flags) {
  return [
    `cd ${doubleQuoted(estudio)} && ${doubleQuoted(process.execPath)} ${REMOTION_CLI} ${verb} src/index.ts ${composition} ${doubleQuoted(output)}`,
    ...flags,
  ].join(' ');
}

function requestProblem(request) {
  const unknown = Object.keys(request).find((key) => !ASKS.includes(key));
  if (unknown) return `${unknown} is not something to ask for (${ASKS.join(', ')})`;
  if (!ASKS.slice(1).some((key) => key in request)) return `ask for at least one of ${ASKS.slice(1).join(', ')}`;
  if ('composicao' in request && compositionIdProblem(request.composicao)) return compositionIdProblem(request.composicao);
  if ('versao' in request && versionNameProblem(request.versao)) return versionNameProblem(request.versao);
  if ('partes' in request && request.partes !== true) return 'partes must be true';
  if ('quadros' in request) {
    if (!Array.isArray(request.quadros) || request.quadros.length === 0) return 'quadros must be a list of stills';
    const bad = request.quadros.map(stillProblem).find(Boolean);
    if (bad) return bad;
  }
  if ('entrega' in request) {
    const wanted = request.entrega;
    if (wanted !== true && !(isObject(wanted) && Object.keys(wanted).every((key) => ['formatos', 'sobreposicao'].includes(key)))) {
      return 'entrega must be true or {formatos, sobreposicao}';
    }
    if (wanted !== true && 'formatos' in wanted && !(Array.isArray(wanted.formatos) && wanted.formatos.every((formato) => FORMATOS.includes(formato)))) {
      return `entrega.formatos must be a list of ${FORMATOS.join(', ')}`;
    }
    if (wanted !== true && 'sobreposicao' in wanted && typeof wanted.sobreposicao !== 'boolean') return 'entrega.sobreposicao must be true or false';
  }
  return null;
}

function stillProblem(still) {
  if (!isObject(still)) return 'every still must be an object {arquivo, quadro}';
  if (!isInsideVideo(still.arquivo) || !matches(STILL_FILE, still.arquivo)) return 'a still\'s arquivo must be a .png path inside the Vídeo folder';
  if (!Number.isInteger(still.quadro) || still.quadro < 0) return 'a still\'s quadro must be a whole frame number';
  if ('composicao' in still && compositionIdProblem(still.composicao)) return compositionIdProblem(still.composicao, 'a still\'s composicao');
  if ('props' in still && !isObject(still.props)) return 'a still\'s props must be an object';
  return null;
}

const renderFlagsOf = (folder, environment, narrado) => {
  const aceleracao = remotionAcceleration(folder);
  const concorrencia = concurrencyFor({ processors: processorsOf(environment), freeRamMb: freeRamMbOf(environment), narrado });
  return { aceleracao, concorrencia, flags: [BUNDLER, aceleracao.flag, VIDEO_BITRATE, `--concurrency=${concorrencia}`] };
};

const propsEntryOf = (props, propsFile) => {
  if (propsFile) return { propsArquivo: propsFile };
  return Object.keys(props).length > 0 ? { props } : {};
};

function stillEntry({
  dir, narrado, composition, baseProps, propsFile, plan,
}, still) {
  const fromCopies = narrado && !still.props && propsFile && (still.composicao ?? composition) === plan.composicao;
  return {
    arquivo: still.arquivo,
    destino: videoPath(dir, still.arquivo),
    composicao: still.composicao ?? composition,
    quadro: still.quadro,
    ...propsEntryOf({ ...baseProps, ...still.props }, fromCopies ? propsFile : null),
  };
}

function stillsCommand({
  folder, dir, projeto, video, narrado, composition,
}, stills, plan) {
  const context = {
    dir, narrado, composition, plan, baseProps: narrado ? narradoProps(projeto, video) : {}, propsFile: renderPropsFileOf(dir, plan),
  };
  const batch = { estudio: folder, quadros: stills.map((still) => stillEntry(context, still)) };
  return {
    comando: `cd ${doubleQuoted(folder)} && ${doubleQuoted(process.execPath)} ${doubleQuoted(RENDER_DRIVER)} --lote=${singleQuoted(JSON.stringify(batch))}`,
    arquivos: stills.map(({ arquivo }) => arquivo),
  };
}

function partCommands({ folder, dir, projeto, video }, plan, flags) {
  const propsFile = renderPropsFileOf(dir, plan);
  return plan.partes.map(({ n, de, ate, arquivo }) => ({
    n,
    arquivo,
    comando: remotionCommand(folder, 'render', plan.composicao, videoPath(dir, arquivo), [
      propsFile ? propsFileFlag(propsFile) : propsFlag(narradoProps(projeto, video)), '--muted', `--frames=${de}-${ate}`, '--codec=h264', ...flags,
    ]),
  }));
}

function deliveryCommands({
  folder, dir, projeto, video, composition, record,
}, kit, request, flags) {
  const mp4Of = (formato, folderName) => {
    const arquivo = renderFileOf(folderName, video, formato);
    const props = formato === kit.formato ? [] : [propsFlag({ formato })];
    return { formato, arquivo, comando: remotionCommand(folder, 'render', composition, videoPath(dir, arquivo), [...props, '--codec=h264', ...flags]) };
  };
  const recordedAfter = (render, versao) => `${render.comando} && ${[
    doubleQuoted(process.execPath), doubleQuoted(ESTUDIO_CLI), 'registrar-render',
    ...[folder, projeto, video, versao, composition].map(doubleQuoted),
  ].join(' ')}`;
  const copiedOrRendered = (entry, outcome) => {
    if (!outcome) return entry;
    if (!outcome.copia) return { ...entry, ...outcome };
    const target = videoPath(dir, entry.arquivo);
    const copy = `mkdir -p ${doubleQuoted(path.dirname(target))} && cp ${doubleQuoted(videoPath(dir, outcome.copia.de))} ${doubleQuoted(target)}`;
    return { ...entry, comando: copy, ...outcome };
  };
  const answer = {};
  if (request.versao) {
    const render = mp4Of(kit.formato, `${REVISAO}/${request.versao}`);
    answer.versao = { ...render, comando: recordedAfter(render, request.versao) };
  }
  if (request.entrega) {
    const wanted = request.entrega === true ? {} : request.entrega;
    const formatos = [...new Set([kit.formato, ...(kit.entregaveis?.formatos ?? []), ...(wanted.formatos ?? [])])];
    const outcome = approvalOutcome({ folder, dir, video, record, kit, composition });
    answer.entrega = formatos.map((formato) => {
      const entry = mp4Of(formato, ENTREGA);
      return formato === kit.formato ? copiedOrRendered(entry, outcome) : entry;
    });
    if (wanted.sobreposicao ?? kit.entregaveis?.overlays === true) {
      const arquivo = `${ENTREGA}/${video} sobreposição.mov`;
      answer.sobreposicao = {
        arquivo,
        comando: remotionCommand(folder, 'render', composition, videoPath(dir, arquivo), [propsFlag({ sobreposicao: true }), ...OVERLAY_FLAGS, ...flags]),
      };
    }
  }
  return answer;
}

export function comandosDeRender(folder, projetoNome, videoNome, requestText, { environment = process.env } = {}) {
  const { value: request, problem } = parseJsonObject(requestText, `what to ask for (${ASKS.join(', ')})`);
  const invalid = problem ?? requestProblem(request);
  if (invalid) return { answered: false, reason: 'invalid-request', message: invalid };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { answered: false, ...found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason) => ({
    answered: false, reason, ...(REFUSAL_MESSAGES[reason] ? { message: REFUSAL_MESSAGES[reason] } : {}), projeto, video,
  });
  const narrado = tipo === 'narrado';
  const wantsDelivery = 'versao' in request || 'entrega' in request;
  if (narrado && wantsDelivery) return refuse(request.entrega ? 'narrado-delivery-is-a-copy' : 'narrado-renders-in-parts');
  if (!narrado && request.partes) return refuse('gravado-has-no-parts');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { answered: false, ...refusal };
  const composition = narrado ? compositionOf(record) : request.composicao;
  const stillWithoutComposition = request.quadros?.some((still) => !still.composicao);
  if (!narrado && !composition && (wantsDelivery || stillWithoutComposition)) return refuse('needs-composicao');
  if (!fs.existsSync(path.join(folder, REMOTION_CLI_FILE))) return refuse('no-remotion');

  const context = {
    folder, dir, projeto, video, narrado, composition, record,
  };
  const answer = { answered: true, projeto, video };
  const rendersVideo = wantsDelivery || request.partes;
  const { flags, ...flagAnswer } = rendersVideo ? renderFlagsOf(folder, environment, narrado) : { flags: [] };
  Object.assign(answer, flagAnswer);
  const { plan, reason } = narrado && (request.partes || request.quadros) ? currentPartsPlan(dir) : {};
  if (request.quadros) answer.quadros = stillsCommand(context, request.quadros, plan);
  if (request.partes) {
    if (reason) return refuse(reason);
    answer.partes = partCommands(context, plan, flags);
  }
  if (wantsDelivery) {
    const kit = kitOfVideo(dir);
    if (!isObject(kit)) return refuse('no-kit');
    Object.assign(answer, deliveryCommands(context, kit, request, flags));
  }
  return answer;
}
