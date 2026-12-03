import os from 'node:os';
import path from 'node:path';
import { remotionAcceleration } from './codificador.mjs';
import { FORMATOS, kitOfVideo } from './kit.mjs';
import { ENTREGA, REVISAO } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isInsideVideo } from './plano-narrado.mjs';
import { compositionOf, currentPartsPlan } from './render-narrado.mjs';
import { findVideo, readVideoRecord } from './video.mjs';
import { isObject, parseJsonObject } from './valores.mjs';

const REMOTION_CLI = '"node_modules/@remotion/cli/remotion-cli.js"';
const VIDEO_BITRATE = '--video-bitrate=8M';
const PROCESSORS_PER_CONCURRENCY = 4;
const MIN_CONCURRENCY = 2;
const MAX_CONCURRENCY = 4;
const ASKS = ['composicao', 'versao', 'partes', 'quadros', 'entrega'];
const COMPOSITION_ID = /^[\p{L}\p{N}-]+$/u;
const VERSION_NAME = /^v\d{2,}$/;
const STILL_FILE = /\.png$/i;
const OVERLAY_FLAGS = ['--codec=prores', '--prores-profile=4444', '--pixel-format=yuva444p10le', '--image-format=png', '--muted'];

export const concurrencyFor = (processors) => Math.min(MAX_CONCURRENCY, Math.max(MIN_CONCURRENCY, Math.floor(processors / PROCESSORS_PER_CONCURRENCY)));

function processorsOf(environment) {
  const stated = Number(environment.ESTUDIO_PROCESSADORES);
  return Number.isInteger(stated) && stated > 0 ? stated : os.availableParallelism();
}

const doubleQuoted = (text) => `"${text.replace(/[\\"$`]/g, '\\$&')}"`;
const singleQuoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
const propsFlag = (props) => `--props=${singleQuoted(JSON.stringify(props))}`;
const formatName = (formato) => formato.replace(':', 'x');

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
  if ('composicao' in request && !COMPOSITION_ID.test(request.composicao)) return 'composicao must be a composition id: letters, digits and dashes';
  if ('versao' in request && !VERSION_NAME.test(request.versao)) return 'versao must be a version name such as v01';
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
  if (!isInsideVideo(still.arquivo) || !STILL_FILE.test(still.arquivo)) return 'a still\'s arquivo must be a .png path inside the Vídeo folder';
  if (!Number.isInteger(still.quadro) || still.quadro < 0) return 'a still\'s quadro must be a whole frame number';
  if ('composicao' in still && !COMPOSITION_ID.test(still.composicao)) return 'a still\'s composicao must be a composition id: letters, digits and dashes';
  if ('props' in still && !isObject(still.props)) return 'a still\'s props must be an object';
  return null;
}

export function comandosDeRender(folder, projetoNome, videoNome, requestText, { environment = process.env } = {}) {
  const { value: request, problem } = parseJsonObject(requestText, `what to ask for (${ASKS.join(', ')})`);
  const invalid = problem ?? requestProblem(request);
  if (invalid) return { answered: false, reason: 'invalid-request', message: invalid };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { answered: false, ...found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ answered: false, reason, projeto, video, ...extra });
  const narrado = tipo === 'narrado';
  if (narrado && ('versao' in request || 'entrega' in request)) {
    return refuse(request.entrega ? 'narrado-delivery-is-a-copy' : 'narrado-renders-in-parts');
  }
  if (!narrado && request.partes) return refuse('gravado-has-no-parts');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { answered: false, ...refusal };
  const composition = narrado ? compositionOf(record) : request.composicao;
  const stillsWithoutComposition = request.quadros?.some((still) => !still.composicao && !composition);
  if (!narrado && (('versao' in request || 'entrega' in request || stillsWithoutComposition) && !composition)) return refuse('needs-composicao');

  const answer = { answered: true, projeto, video };
  const rendersVideo = ['versao', 'partes', 'entrega'].some((key) => key in request);
  const flags = [];
  if (rendersVideo) {
    const aceleracao = remotionAcceleration(folder);
    const concorrencia = concurrencyFor(processorsOf(environment));
    Object.assign(answer, { aceleracao, concorrencia });
    flags.push(aceleracao.flag, VIDEO_BITRATE, `--concurrency=${concorrencia}`);
  }
  const inVideo = (relative) => videoPath(dir, relative);

  if (request.quadros) {
    const baseProps = narrado ? { projeto, video, formato: null } : {};
    answer.quadros = request.quadros.map((still) => {
      const props = { ...baseProps, ...still.props };
      const propsFlags = Object.keys(props).length > 0 ? [propsFlag(props)] : [];
      return {
        arquivo: still.arquivo,
        comando: remotionCommand(folder, 'still', still.composicao ?? composition, inVideo(still.arquivo), [...propsFlags, `--frame=${still.quadro}`]),
      };
    });
  }

  if (request.partes) {
    const { plan, reason } = currentPartsPlan(dir);
    if (reason) return refuse(reason);
    answer.partes = plan.partes.map(({ n, de, ate, arquivo }) => ({
      n,
      arquivo,
      comando: remotionCommand(folder, 'render', plan.composicao, inVideo(arquivo), [
        propsFlag({ projeto, video, formato: null }), '--muted', `--frames=${de}-${ate}`, '--codec=h264', ...flags,
      ]),
    }));
  }

  if ('versao' in request || 'entrega' in request) {
    const kit = kitOfVideo(dir);
    if (!isObject(kit)) return refuse('no-kit');
    const deliveryOf = (formato, folderName) => {
      const arquivo = `${folderName}/${video} ${formatName(formato)}.mp4`;
      const props = formato === kit.formato ? [] : [propsFlag({ formato })];
      return { formato, arquivo, comando: remotionCommand(folder, 'render', composition, inVideo(arquivo), [...props, '--codec=h264', ...flags]) };
    };
    if (request.versao) {
      const { formato, arquivo, comando } = deliveryOf(kit.formato, `${REVISAO}/${request.versao}`);
      answer.versao = { formato, arquivo, comando };
    }
    if (request.entrega) {
      const wanted = request.entrega === true ? {} : request.entrega;
      const formatos = [...new Set([kit.formato, ...(kit.entregaveis?.formatos ?? []), ...(wanted.formatos ?? [])])];
      answer.entrega = formatos.map((formato) => deliveryOf(formato, ENTREGA));
      if (wanted.sobreposicao ?? kit.entregaveis?.overlays === true) {
        const arquivo = `${ENTREGA}/${video} sobreposição.mov`;
        answer.sobreposicao = {
          arquivo,
          comando: remotionCommand(folder, 'render', composition, inVideo(arquivo), [propsFlag({ sobreposicao: true }), ...OVERLAY_FLAGS, ...flags]),
        };
      }
    }
  }
  return answer;
}
