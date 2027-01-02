import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remotionAcceleration } from './codificador.mjs';
import { approvalOutcome } from './fingerprint.mjs';
import { framingRefusal } from './enquadramento.mjs';
import { FORMATOS, kitOfVideo } from './kit.mjs';
import {
  compositionIdProblem, ENTREGA, matches, PLANO, renderFileOf, REVISAO, versionNameProblem,
} from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { outdatedSharedFiles } from './modelo.mjs';
import { isStage, shotsDrawnAt } from './palco.mjs';
import { tem } from './perspectiva.mjs';
import { isInsideVideo, NARRADO_FPS } from './plano-narrado.mjs';
import { concurrencyOfThisComputer } from './render-concurrency.mjs';
import { currentPreviewPlan, previewPropsFileOf } from './render-previa.mjs';
import {
  compositionOf, currentPartsPlan, fullRenderJudgement, narradoProps, renderPropsFileOf,
} from './render-narrado.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';
import { isObject, parseJsonObject, readJson } from './valores.mjs';
import { isCollage } from './visuais.mjs';

const REMOTION_CLI_FILE = 'node_modules/@remotion/cli/remotion-cli.js';
const RENDER_DRIVER = fileURLToPath(new URL('../render-driver.mjs', import.meta.url));
const VIDEO_BITRATE = '8M';
const ASKS = ['composicao', 'versao', 'partes', 'quadros', 'entrega', 'previa'];
const STILL_FILE = /\.png$/i;
const REFUSAL_MESSAGES = {
  'needs-composicao': 'add composicao, the Gravado Vídeo\'s composition id, to ask for its version, its Entrega or a still without a composicao of its own',
  'gravado-has-no-parts': 'a Gravado Vídeo renders in one pass: ask for versao, not partes',
  'narrado-renders-in-parts': 'a Narrado Vídeo renders in parts that juntar-render joins: ask for partes, not versao',
  'narrado-delivery-is-a-copy': 'a Narrado Vídeo\'s Entrega is the approved version\'s render copied byte for byte: copy it and render nothing',
  'modelo-desatualizado': 'this Estúdio\'s shared template is older than the plugin and cannot draw these shots: run atualizar-modelo, then ask again',
  'no-kit': 'the Vídeo has no Kit (kit.json in the Vídeo or its Projeto): finish the Projeto\'s Kit, then ask again',
  'gravado-has-no-previa': 'only a long Narrado Vídeo has a preview: a Gravado Vídeo renders its version, which she sees',
  'short-video': 'a Short has no preview: it is rendered whole after the long Vídeo',
  'previa-already-made': 'the preview of this first minute is already made and joined: there is nothing to render',
  'no-previa': 'plan the preview first with previa-do-render: it says what to render and whether the first minute needs a new one',
  'stale-previa': 'the first minute changed since the preview was planned: run previa-do-render again',
  'no-remotion': `this Estúdio has no Remotion (${REMOTION_CLI_FILE} is missing): run the Preparação, which installs the Estúdio's Remotion dependencies, then ask again`,
};
const OVERLAY = {
  codec: 'prores', mudo: true, perfilProres: '4444', formatoPixel: 'yuva444p10le', formatoImagem: 'png',
};

const doubleQuoted = (text) => `"${text.replace(/[\\"$`]/g, '\\$&')}"`;
const singleQuoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

function requestProblem(request) {
  const unknown = Object.keys(request).find((key) => !ASKS.includes(key));
  if (unknown) return `${unknown} is not something to ask for (${ASKS.join(', ')})`;
  if (!ASKS.slice(1).some((key) => key in request)) return `ask for at least one of ${ASKS.slice(1).join(', ')}`;
  if ('previa' in request && (request.previa !== true || Object.keys(request).length > 1)) return 'previa is asked for alone, as true: the preview is rendered before the full render and never in the same request';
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

const renderSettingsOf = (folder, environment, narrado) => {
  const aceleracao = remotionAcceleration(folder);
  const concorrencia = concurrencyOfThisComputer({ narrado, environment });
  return { answered: { aceleracao, concorrencia }, codificacao: { aceleracao: aceleracao.aceleracao, bitrate: VIDEO_BITRATE, narrado } };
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

function stillsOf({
  dir, projeto, video, narrado, composition,
}, stills, plan) {
  const context = {
    dir, narrado, composition, plan, baseProps: narrado ? narradoProps({ dir, projeto, video }) : {}, propsFile: renderPropsFileOf(dir, plan),
  };
  return stills.map((still) => stillEntry(context, still));
}

function partsOf({
  dir, projeto, video,
}, plan) {
  const propsFile = renderPropsFileOf(dir, plan);
  return plan.partes.map(({ n, de, ate, arquivo }) => ({
    arquivo,
    destino: videoPath(dir, arquivo),
    composicao: plan.composicao,
    ...propsEntryOf(narradoProps({ dir, projeto, video }), propsFile),
    codec: 'h264',
    mudo: true,
    intervalo: [de, ate],
    parte: n,
  }));
}

function deliveryOf({
  dir, composition, record, folder, video,
}, kit, request) {
  const mp4Of = (formato, folderName) => {
    const arquivo = renderFileOf(folderName, video, formato);
    const props = formato === kit.formato ? {} : { props: { formato } };
    return {
      formato, arquivo, item: {
        arquivo, destino: videoPath(dir, arquivo), composicao: composition, ...props, codec: 'h264',
      },
    };
  };
  const answer = { videos: [], copias: [] };
  if (request.versao) {
    const { item, ...version } = mp4Of(kit.formato, `${REVISAO}/${request.versao}`);
    answer.versao = version;
    answer.videos.push(item);
  }
  if (request.entrega) {
    const wanted = request.entrega === true ? {} : request.entrega;
    const formatos = [...new Set([kit.formato, ...(kit.entregaveis?.formatos ?? []), ...(wanted.formatos ?? [])])];
    const outcome = approvalOutcome({ folder, dir, video, record, kit, composition });
    answer.entrega = formatos.map((formato) => {
      const { item, ...entry } = mp4Of(formato, ENTREGA);
      const decided = formato === kit.formato ? outcome : null;
      if (decided?.copia) answer.copias.push({ arquivo: entry.arquivo, de: videoPath(dir, decided.copia.de), destino: item.destino });
      else answer.videos.push(item);
      return { ...entry, ...decided };
    });
    if (wanted.sobreposicao ?? kit.entregaveis?.overlays === true) {
      const arquivo = `${ENTREGA}/${video} sobreposição.mov`;
      answer.sobreposicao = { arquivo };
      answer.videos.push({
        arquivo, destino: videoPath(dir, arquivo), composicao: composition, props: { sobreposicao: true }, ...OVERLAY,
      });
    }
  }
  return answer;
}

// What the driver runs for an answer, for who starts it with no shell (trabalhos.mjs). It is kept
// off the answer itself, whose `comando` already holds it.
const argumentsOfAnswers = new WeakMap();
export const driverArgumentsOf = (answer) => argumentsOfAnswers.get(answer);

function withDriver(answer, folder, batch) {
  argumentsOfAnswers.set(answer, [RENDER_DRIVER, `--lote=${JSON.stringify(batch)}`]);
  answer.comando = driverCommand(folder, batch);
  return answer;
}

const driverCommand = (folder, batch) => `cd ${doubleQuoted(folder)} && ${doubleQuoted(process.execPath)} ${doubleQuoted(RENDER_DRIVER)} --lote=${singleQuoted(JSON.stringify(batch))}`;

function previewAnswerOf({
  folder, dir, projeto, video,
}, environment) {
  const { preview, joined, reason } = currentPreviewPlan(folder, dir);
  if (reason) return { refusal: reason };
  if (joined) return { refusal: 'previa-already-made' };
  const { answered, codificacao } = renderSettingsOf(folder, environment, true);
  const item = {
    arquivo: preview.mudo,
    destino: videoPath(dir, preview.mudo),
    composicao: preview.composicao,
    ...propsEntryOf(narradoProps({ dir, projeto, video }), previewPropsFileOf(dir, preview)),
    codec: 'h264',
    mudo: true,
    intervalo: [0, preview.quadros - 1],
  };
  const answer = {
    answered: true,
    projeto,
    video,
    ...answered,
    previa: {
      arquivo: preview.arquivo, mudo: preview.mudo, quadros: preview.quadros, duracaoSeg: preview.duracaoSeg,
    },
  };
  withDriver(answer, folder, { estudio: folder, videos: [item], codificacao });
  answer.arquivos = [preview.mudo];
  return { answer };
}

function answerOf(context, request, environment) {
  if (request.previa) return previewAnswerOf(context, environment);
  const {
    folder, dir, projeto, video, narrado, composition,
  } = context;
  const wantsDelivery = 'versao' in request || 'entrega' in request;
  const rendersVideo = wantsDelivery || request.partes;
  const { answered: settingsAnswer, codificacao } = rendersVideo ? renderSettingsOf(folder, environment, narrado) : {};
  const answer = { answered: true, projeto, video, ...settingsAnswer };
  const { plan, reason } = narrado && (request.partes || request.quadros) ? currentPartsPlan(dir) : {};
  const batch = { estudio: folder };
  const copies = [];
  const videos = [];
  if (request.quadros) batch.quadros = stillsOf(context, request.quadros, plan);
  if (request.partes) {
    if (reason) return { refusal: reason };
    const judgement = fullRenderJudgement(folder, context);
    if (judgement.refusal) return { refusal: judgement.refusal };
    if (judgement.pontoEmAberto?.length > 0) answer.pontoEmAberto = judgement.pontoEmAberto;
    const parts = partsOf(context, plan);
    answer.partes = parts.map(({ parte, arquivo }) => ({ n: parte, arquivo }));
    videos.push(...parts);
  }
  if (wantsDelivery) {
    const kit = kitOfVideo(dir);
    if (!isObject(kit)) return { refusal: 'no-kit' };
    const { videos: delivered, copias, ...descriptors } = deliveryOf(context, kit, request);
    Object.assign(answer, descriptors);
    videos.push(...delivered);
    copies.push(...copias);
    if (request.versao) batch.registro = { projeto, video, versao: request.versao, composicao: composition };
  }
  if (videos.length > 0) Object.assign(batch, { videos, codificacao });
  if (copies.length > 0) batch.copias = copies;
  withDriver(answer, folder, batch);
  answer.arquivos = [...copies, ...(batch.quadros ?? []), ...videos].map(({ arquivo }) => arquivo);
  return { answer };
}

// The shots of the Plano a request draws: all of them for a render, and for stills alone the ones
// they show, so a still of one shot never waits for the framing of another.
function shotsAsked({ quadros, partes }, cenas, composition) {
  if (partes || !quadros) return null;
  const ofThePlano = quadros.filter(({ composicao = composition, props }) => composicao === composition && !props?.cenas);
  const drawn = ofThePlano.map(({ quadro }) => shotsDrawnAt(cenas, quadro, NARRADO_FPS));
  return drawn.includes(null) ? null : new Set(drawn.flat());
}

function drawingRefusalOf({
  folder, dir, composition, record,
}, request) {
  const document = readJson(videoPath(dir, PLANO));
  if (!Array.isArray(document?.cenas)) return null;
  const shots = shotsAsked(request, document.cenas, composition);
  const framing = framingRefusal({
    dir, document, curto: isShort(record), shots,
  });
  if (framing) return framing;
  const drawnByTheTemplate = [...(shots ?? [])].some((index) => isStage(document.cenas[index]) || isCollage(document.cenas[index]));
  const arquivos = drawnByTheTemplate ? outdatedSharedFiles(folder) : [];
  return arquivos.length > 0 ? { reason: 'modelo-desatualizado', message: REFUSAL_MESSAGES['modelo-desatualizado'], arquivos } : null;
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
  const narrado = tem(tipo, 'narracao');
  const wantsDelivery = 'versao' in request || 'entrega' in request;
  if (narrado && wantsDelivery) return refuse(request.entrega ? 'narrado-delivery-is-a-copy' : 'narrado-renders-in-parts');
  if (!narrado && request.partes) return refuse('gravado-has-no-parts');
  if (!narrado && request.previa) return refuse('gravado-has-no-previa');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { answered: false, ...refusal };
  if (request.previa && isShort(record)) return refuse('short-video');
  const composition = narrado ? compositionOf(record) : request.composicao;
  const stillWithoutComposition = request.quadros?.some((still) => !still.composicao);
  if (!narrado && !composition && (wantsDelivery || stillWithoutComposition)) return refuse('needs-composicao');
  if (!fs.existsSync(path.join(folder, REMOTION_CLI_FILE))) return refuse('no-remotion');
  const context = {
    folder, dir, projeto, video, narrado, composition, record,
  };
  // The preview's own plan already checked the shots of the first minute.
  const onlyPreview = Object.keys(request).length === 1 && Boolean(request.previa);
  const undrawable = narrado && !onlyPreview ? drawingRefusalOf(context, request) : null;
  if (undrawable) return { answered: false, projeto, video, ...undrawable };
  const { answer, refusal: reason } = answerOf(context, request, environment);
  if (!reason) return answer;
  return typeof reason === 'string' ? refuse(reason) : { answered: false, ...reason };
}
