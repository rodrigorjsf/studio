import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  bundleFolderOf, ensureBundle, isAlive, keepRecentBundles, linkPublicFolder, markBundleInUse,
} from './render-bundle.mjs';
import { concurrencyOfThisComputer } from './render-concurrency.mjs';

const LOG_LEVEL = 'error';
const STILL_FORMAT = 'png';
const INTERRUPTED_BATCH_FILE = 'lote-interrompido.json';
const RENDER_LOCK_FILE = 'render.lock';
const REMOTION_CLI_PACKAGE = path.join('node_modules', '@remotion', 'cli', 'package.json');
const CODECS = ['h264', 'prores'];
const ACCELERATIONS = ['if-possible', 'disable', 'required'];
const FRAME_RANGE_LENGTH = 2;

const messageOf = (error) => (error instanceof Error ? error.message : String(error));
const nowMs = () => Number(process.hrtime.bigint() / 1_000_000n);
const isWholeNumber = (value) => Number.isInteger(value) && value >= 0;
const definedOnly = (entries) => Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined));

function loadRemotion(estudio) {
  const fromTheEstudiosRemotion = createRequire(path.join(estudio, REMOTION_CLI_PACKAGE));
  const { bundle } = fromTheEstudiosRemotion('@remotion/bundler');
  const {
    openBrowser, selectComposition, renderStill, renderMedia,
  } = fromTheEstudiosRemotion('@remotion/renderer');
  return {
    bundle, openBrowser, selectComposition, renderStill, renderMedia,
  };
}

const propsOf = (item) => (item.propsArquivo ? JSON.parse(fs.readFileSync(item.propsArquivo, 'utf8')) : item.props ?? {});

function stillProblem(still) {
  if (typeof still?.arquivo !== 'string' || typeof still.destino !== 'string') return 'every still needs its arquivo and its destino';
  if (typeof still.composicao !== 'string') return `the still ${still.arquivo} needs its composicao`;
  if (!isWholeNumber(still.quadro)) return `the still ${still.arquivo} needs its quadro, a whole frame number`;
  return null;
}

function videoProblem(video) {
  if (typeof video?.arquivo !== 'string' || typeof video.destino !== 'string') return 'every render needs its arquivo and its destino';
  if (typeof video.composicao !== 'string') return `the render ${video.arquivo} needs its composicao`;
  if (!CODECS.includes(video.codec)) return `the render ${video.arquivo} needs its codec, one of ${CODECS.join(', ')}`;
  const range = video.intervalo;
  if (range !== undefined && !(Array.isArray(range) && range.length === FRAME_RANGE_LENGTH && range.every(isWholeNumber))) {
    return `the render ${video.arquivo} needs its intervalo as two whole frame numbers`;
  }
  return null;
}

function copyProblem(copy) {
  const complete = ['arquivo', 'de', 'destino'].every((key) => typeof copy?.[key] === 'string');
  return complete ? null : 'every copy needs its arquivo, its de and its destino';
}

function encodingProblem(encoding) {
  if (!ACCELERATIONS.includes(encoding?.aceleracao)) return `the renders need codificacao.aceleracao, one of ${ACCELERATIONS.join(', ')}`;
  if (typeof encoding.bitrate !== 'string') return 'the renders need codificacao.bitrate';
  if (typeof encoding.narrado !== 'boolean') return 'the renders need codificacao.narrado, true or false';
  return null;
}

function recordProblem(registro) {
  const complete = ['projeto', 'video', 'versao', 'composicao'].every((key) => typeof registro?.[key] === 'string');
  return complete ? null : 'the registro needs its projeto, video, versao and composicao';
}

function listProblem(batch, key, problemOf) {
  if (batch[key] === undefined) return null;
  if (!Array.isArray(batch[key])) return `${key} must be a list`;
  return batch[key].map(problemOf).find(Boolean) ?? null;
}

function batchProblem(batch) {
  if (typeof batch?.estudio !== 'string') return 'the batch needs the Estúdio folder as estudio';
  const listed = [['quadros', stillProblem], ['videos', videoProblem], ['copias', copyProblem]];
  const problem = listed.map(([key, problemOf]) => listProblem(batch, key, problemOf)).find(Boolean);
  if (problem) return problem;
  if (listed.every(([key]) => (batch[key] ?? []).length === 0)) return 'the batch needs stills, renders or copies';
  if ((batch.videos ?? []).length > 0 && encodingProblem(batch.codificacao)) return encodingProblem(batch.codificacao);
  if (batch.registro !== undefined && recordProblem(batch.registro)) return recordProblem(batch.registro);
  return null;
}

function parseBatch(argv) {
  const flag = argv.find((argument) => argument.startsWith('--lote='));
  if (!flag) return { problem: 'pass the batch as --lote=<json>' };
  let batch;
  try {
    batch = JSON.parse(flag.slice('--lote='.length));
  } catch {
    return { problem: 'the batch is not JSON' };
  }
  const problem = batchProblem(batch);
  if (problem) return { problem };
  return {
    batch: {
      ...batch, quadros: batch.quadros ?? [], videos: batch.videos ?? [], copias: batch.copias ?? [],
    },
  };
}

class StepFailure extends Error {
  constructor(stage, cause, item = null) {
    super(messageOf(cause));
    this.stage = stage;
    this.item = item;
  }
}

async function inStage(stage, item, work) {
  try {
    return await work();
  } catch (error) {
    throw new StepFailure(stage, error, item);
  }
}

const placeOf = (item) => definedOnly({
  arquivo: item.arquivo, composicao: item.composicao, quadro: item.quadro, parte: item.parte,
});

function failureLine(error) {
  if (!(error instanceof StepFailure)) return { evento: 'falha', etapa: 'driver', erro: messageOf(error) };
  const { stage, item, message } = error;
  return {
    evento: 'falha', etapa: stage, ...(item ? placeOf(item) : {}), erro: message,
  };
}

async function prepareBundle({ estudio, remotion, emit }) {
  const started = nowMs();
  const bundle = await inStage('bundle', null, async () => {
    const made = await ensureBundle({ estudio, remotion });
    linkPublicFolder({ estudio, directory: made.directory });
    markBundleInUse(made.directory);
    keepRecentBundles({ cache: bundleFolderOf(estudio), inUse: made.directory });
    return made;
  });
  emit({
    evento: 'bundle', chave: bundle.key, reaproveitado: bundle.reused, ms: nowMs() - started,
  });
  return bundle;
}

const batchIdOf = (batch) => createHash('sha256').update(JSON.stringify([batch.quadros, batch.videos, batch.codificacao ?? null])).digest('hex');

function drawnFile(item) {
  const { size, mtimeMs } = fs.statSync(item.destino);
  return { destino: item.destino, size, mtimeMs };
}

function filesDrawnBefore(bundle, batchId) {
  try {
    const kept = JSON.parse(fs.readFileSync(path.join(bundle.directory, INTERRUPTED_BATCH_FILE), 'utf8'));
    return kept.lote === batchId ? new Map(kept.feitos.map((drawn) => [drawn.destino, drawn])) : new Map();
  } catch {
    return new Map();
  }
}

function isAsDrawn(item, before) {
  try {
    const { size, mtimeMs } = fs.statSync(item.destino);
    return before !== undefined && before.size === size && before.mtimeMs === mtimeMs;
  } catch {
    return false;
  }
}

function keepInterruptedBatch({ bundle, batchId, drawn }) {
  const file = path.join(bundle.directory, INTERRUPTED_BATCH_FILE);
  try {
    if (drawn.length === 0) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, JSON.stringify({ lote: batchId, feitos: drawn }));
  } catch {
    return;
  }
}

function itemDrawer({
  bundle, browser, remotion, emit, before, encoding, concurrency,
}) {
  const compositions = new Map();
  const compositionOf = async (item, inputProps) => {
    const selection = `${item.composicao}\n${JSON.stringify(inputProps)}`;
    if (!compositions.has(selection)) {
      compositions.set(selection, await remotion.selectComposition({
        serveUrl: bundle.directory, id: item.composicao, inputProps, puppeteerInstance: browser, logLevel: LOG_LEVEL,
      }));
    }
    return compositions.get(selection);
  };
  const drawerOf = (event, stage, drawing) => async (item) => {
    const started = nowMs();
    const announce = (extra = {}) => emit({
      evento: event, ...placeOf(item), ms: nowMs() - started, ...extra,
    });
    if (isAsDrawn(item, before.get(item.destino))) {
      announce({ retomado: true });
      return drawnFile(item);
    }
    const inputProps = await inStage('composicao', item, async () => propsOf(item));
    const composition = await inStage('composicao', item, () => compositionOf(item, inputProps));
    await inStage(stage, item, async () => {
      fs.mkdirSync(path.dirname(item.destino), { recursive: true });
      await drawing({ item, composition, inputProps });
    });
    announce();
    return drawnFile(item);
  };
  const drawStill = ({ item, composition, inputProps }) => remotion.renderStill({
    composition,
    serveUrl: bundle.directory,
    output: item.destino,
    frame: item.quadro,
    inputProps,
    imageFormat: STILL_FORMAT,
    overwrite: true,
    puppeteerInstance: browser,
    logLevel: LOG_LEVEL,
  });
  const drawVideo = ({ item, composition, inputProps }) => remotion.renderMedia(definedOnly({
    composition,
    serveUrl: bundle.directory,
    outputLocation: item.destino,
    codec: item.codec,
    inputProps,
    frameRange: item.intervalo,
    muted: item.mudo === true,
    concurrency,
    videoBitrate: encoding?.bitrate,
    hardwareAcceleration: encoding?.aceleracao,
    pixelFormat: item.formatoPixel,
    proResProfile: item.perfilProres,
    imageFormat: item.formatoImagem,
    overwrite: true,
    puppeteerInstance: browser,
    logLevel: LOG_LEVEL,
  }));
  return { still: drawerOf('quadro', 'quadro', drawStill), video: drawerOf('render', 'render', drawVideo) };
}

async function copyFiles({ copias, emit }) {
  for (const copy of copias) {
    const started = nowMs();
    await inStage('copia', copy, async () => {
      fs.mkdirSync(path.dirname(copy.destino), { recursive: true });
      fs.copyFileSync(copy.de, copy.destino);
    });
    emit({ evento: 'copia', arquivo: copy.arquivo, ms: nowMs() - started });
  }
}

async function recordVersion({ batch, emit }) {
  const { registro } = batch;
  const answer = await inStage('registro', null, async () => {
    const { registrarRender } = await import('./fingerprint.mjs');
    return registrarRender(batch.estudio, registro.projeto, registro.video, registro.versao, registro.composicao);
  });
  emit({ evento: 'registro', ...answer });
}

async function drawItems({
  batch, remotion, emit, concurrency,
}) {
  const batchId = batchIdOf(batch);
  const drawn = [];
  let browser = null;
  try {
    const bundle = await prepareBundle({ estudio: batch.estudio, remotion, emit });
    browser = await inStage('navegador', null, () => remotion.openBrowser('chrome', { logLevel: LOG_LEVEL }));
    const draw = itemDrawer({
      bundle, browser, remotion, emit, before: filesDrawnBefore(bundle, batchId), encoding: batch.codificacao, concurrency,
    });
    const keep = (file) => {
      drawn.push(file);
      keepInterruptedBatch({ bundle, batchId, drawn });
    };
    for (const still of batch.quadros) keep(await draw.still(still));
    for (const video of batch.videos) keep(await draw.video(video));
    fs.rmSync(path.join(bundle.directory, INTERRUPTED_BATCH_FILE), { force: true });
  } finally {
    await browser?.close({ silent: true }).catch(() => {});
  }
}

function takeRenderLock(estudio) {
  const cache = bundleFolderOf(estudio);
  const file = path.join(cache, RENDER_LOCK_FILE);
  fs.mkdirSync(cache, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.writeFileSync(file, `${process.pid}\n`, { flag: 'wx' });
      const release = () => fs.rmSync(file, { force: true });
      process.once('exit', release);
      return { release: () => { process.off('exit', release); release(); } };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = Number(fs.readFileSync(file, 'utf8'));
      if (isAlive(owner)) return { owner };
      fs.rmSync(file, { force: true });
    }
  }
  return { owner: null };
}

async function runBatch({ batch, remotion, emit }) {
  const started = nowMs();
  const concurrency = batch.videos.length > 0 ? concurrencyOfThisComputer({ narrado: batch.codificacao.narrado }) : undefined;
  const lock = batch.videos.length > 0 ? takeRenderLock(batch.estudio) : { release() {} };
  if ('owner' in lock) {
    emit({ evento: 'falha', etapa: 'lote', erro: `another render is running on this Estúdio (process ${lock.owner}): two renders never run at once, so wait for it to end and ask again; when none is running, delete ${path.join(bundleFolderOf(batch.estudio), RENDER_LOCK_FILE)}` });
    return false;
  }
  emit({
    evento: 'lote',
    quadros: batch.quadros.length,
    videos: batch.videos.length,
    copias: batch.copias.length,
    ...(concurrency === undefined ? {} : { concorrencia: concurrency }),
  });
  try {
    await copyFiles({ copias: batch.copias, emit });
    if (batch.quadros.length + batch.videos.length > 0) await drawItems({ batch, remotion, emit, concurrency });
    if (batch.registro) await recordVersion({ batch, emit });
    emit({
      evento: 'fim', quadros: batch.quadros.length, videos: batch.videos.length, copias: batch.copias.length, ms: nowMs() - started,
    });
    return true;
  } catch (error) {
    emit(failureLine(error));
    return false;
  } finally {
    lock.release();
  }
}

function loadRemotionFor(batch, emit) {
  if (batch.quadros.length + batch.videos.length === 0) return { remotion: null };
  try {
    return { remotion: loadRemotion(batch.estudio) };
  } catch (error) {
    emit({
      evento: 'falha', etapa: 'remotion', erro: `the Estúdio's Remotion has no @remotion/renderer or @remotion/bundler to draw with (${messageOf(error)}): run the Preparação`,
    });
    return { remotion: null, failed: true };
  }
}

export async function runDriver(argv, emit) {
  const { batch, problem } = parseBatch(argv);
  if (problem) {
    emit({ evento: 'falha', etapa: 'lote', erro: problem });
    return 1;
  }
  const { remotion, failed } = loadRemotionFor(batch, emit);
  if (failed) return 1;
  process.chdir(batch.estudio);
  return (await runBatch({ batch, remotion, emit })) ? 0 : 1;
}
