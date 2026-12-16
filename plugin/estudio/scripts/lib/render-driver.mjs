import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const BUNDLE_FOLDER = '.bundles';
const BUNDLE_FORMAT = 1;
const KEY_LENGTH = 16;
const SOURCE_FOLDER = 'src';
const ENTRY_POINT = path.join(SOURCE_FOLDER, 'index.ts');
const CODE_FILES = ['package.json', 'tsconfig.json', 'remotion.config.ts'];
const BUNDLER_PACKAGES = ['@remotion/bundler', '@remotion/renderer', '@rspack/core'];
const PUBLIC_FOLDER = 'projetos';
const BUNDLED_PAGE = 'index.html';
const NO_PUBLIC_FOLDER = 'sem-pasta-publica';
const STAGING_PREFIX = '.montando';
const LOG_LEVEL = 'error';
const STILL_FORMAT = 'png';
const REMOTION_CLI_PACKAGE = path.join('node_modules', '@remotion', 'cli', 'package.json');

const sortedByName = (entries) => [...entries].sort((a, b) => (a.name < b.name ? -1 : 1));
const messageOf = (error) => (error instanceof Error ? error.message : String(error));
const nowMs = () => Number(process.hrtime.bigint() / 1_000_000n);

function filesUnder(root, folder) {
  return sortedByName(fs.readdirSync(path.join(root, folder), { withFileTypes: true })).flatMap((entry) => {
    const relative = `${folder}/${entry.name}`;
    return fs.statSync(path.join(root, relative)).isDirectory() ? filesUnder(root, relative) : [relative];
  });
}

function installedVersion(estudio, name) {
  const manifest = path.join(estudio, 'node_modules', ...name.split('/'), 'package.json');
  return fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')).version ?? 'unversioned' : 'absent';
}

function declaredDependencies(estudio) {
  const manifest = path.join(estudio, 'package.json');
  return fs.existsSync(manifest) ? Object.keys(JSON.parse(fs.readFileSync(manifest, 'utf8')).dependencies ?? {}) : [];
}

function bundleKeyOf(estudio) {
  const sourceFiles = fs.existsSync(path.join(estudio, SOURCE_FOLDER)) ? filesUnder(estudio, SOURCE_FOLDER) : [];
  const codeFiles = [...sourceFiles, ...CODE_FILES.filter((file) => fs.existsSync(path.join(estudio, file)))];
  const hash = createHash('sha256');
  hash.update(`bundle format ${BUNDLE_FORMAT}\n`);
  codeFiles.forEach((file) => {
    hash.update(`file ${file}\n`);
    hash.update(fs.readFileSync(path.join(estudio, file)));
    hash.update('\n');
  });
  [...new Set([...declaredDependencies(estudio), ...BUNDLER_PACKAGES])].sort().forEach((name) => {
    hash.update(`dependency ${name} ${installedVersion(estudio, name)}\n`);
  });
  return hash.digest('hex').slice(0, KEY_LENGTH);
}

function loadRemotion(estudio) {
  const fromTheEstudiosRemotion = createRequire(path.join(estudio, REMOTION_CLI_PACKAGE));
  const { bundle } = fromTheEstudiosRemotion('@remotion/bundler');
  const {
    openBrowser, selectComposition, renderStill,
  } = fromTheEstudiosRemotion('@remotion/renderer');
  return {
    bundle, openBrowser, selectComposition, renderStill,
  };
}

const isBundled = (directory) => fs.existsSync(path.join(directory, BUNDLED_PAGE));

async function ensureBundle({ estudio, remotion }) {
  const key = bundleKeyOf(estudio);
  const cache = path.join(estudio, BUNDLE_FOLDER);
  const directory = path.join(cache, key);
  if (isBundled(directory)) return { directory, key, reused: true };
  fs.mkdirSync(cache, { recursive: true });
  const staging = path.join(cache, `${STAGING_PREFIX}-${key}-${process.pid}`);
  fs.rmSync(staging, { recursive: true, force: true });
  try {
    await remotion.bundle({
      entryPoint: path.join(estudio, ENTRY_POINT),
      rootDir: estudio,
      outDir: staging,
      rspack: true,
      enableCaching: false,
      publicDir: path.join(cache, NO_PUBLIC_FOLDER),
    });
    fs.renameSync(staging, directory);
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    if (!isBundled(directory)) throw error;
    return { directory, key, reused: true };
  }
  return { directory, key, reused: false };
}

const pointsAt = (link, target) => {
  try {
    return path.resolve(fs.readlinkSync(link)) === path.resolve(target);
  } catch {
    return false;
  }
};

function linkPublicFolder({ estudio, directory }) {
  const target = path.join(estudio, PUBLIC_FOLDER);
  const link = path.join(directory, 'public');
  if (pointsAt(link, target)) return;
  fs.rmSync(link, { force: true });
  try {
    fs.symlinkSync(target, link, 'junction');
  } catch (error) {
    if (!pointsAt(link, target)) throw error;
  }
}

const propsOf = (still) => (still.propsArquivo ? JSON.parse(fs.readFileSync(still.propsArquivo, 'utf8')) : still.props ?? {});

function stillProblem(still) {
  if (typeof still?.arquivo !== 'string' || typeof still.destino !== 'string') return 'every still needs its arquivo and its destino';
  if (typeof still.composicao !== 'string') return `the still ${still.arquivo} needs its composicao`;
  if (!Number.isInteger(still.quadro) || still.quadro < 0) return `the still ${still.arquivo} needs its quadro, a whole frame number`;
  return null;
}

function parseBatch(argv) {
  const flag = argv.find((argument) => argument.startsWith('--lote='));
  if (!flag) return { problem: 'pass the batch of stills as --lote=<json>' };
  let batch;
  try {
    batch = JSON.parse(flag.slice('--lote='.length));
  } catch {
    return { problem: 'the batch is not JSON' };
  }
  if (typeof batch?.estudio !== 'string') return { problem: 'the batch needs the Estúdio folder as estudio' };
  if (!Array.isArray(batch.quadros) || batch.quadros.length === 0) return { problem: 'the batch needs a list of quadros' };
  const problem = batch.quadros.map(stillProblem).find(Boolean);
  return problem ? { problem } : { batch };
}

class StepFailure extends Error {
  constructor(stage, cause, still = null) {
    super(messageOf(cause));
    this.stage = stage;
    this.still = still;
  }
}

async function inStage(stage, still, work) {
  try {
    return await work();
  } catch (error) {
    throw new StepFailure(stage, error, still);
  }
}

function failureLine(error) {
  if (!(error instanceof StepFailure)) return { evento: 'falha', etapa: 'driver', erro: messageOf(error) };
  const { stage, still, message } = error;
  const where = still ? { arquivo: still.arquivo, composicao: still.composicao, quadro: still.quadro } : {};
  return {
    evento: 'falha', etapa: stage, ...where, erro: message,
  };
}

async function prepareBundle({ estudio, remotion, emit }) {
  const started = nowMs();
  const bundle = await inStage('bundle', null, async () => {
    const made = await ensureBundle({ estudio, remotion });
    linkPublicFolder({ estudio, directory: made.directory });
    return made;
  });
  emit({
    evento: 'bundle', chave: bundle.key, reaproveitado: bundle.reused, ms: nowMs() - started,
  });
  return bundle;
}

function stillDrawer({
  bundle, browser, remotion, emit,
}) {
  const compositions = new Map();
  const compositionOf = async (still, inputProps) => {
    const selection = `${still.composicao}\n${JSON.stringify(inputProps)}`;
    if (!compositions.has(selection)) {
      compositions.set(selection, await remotion.selectComposition({
        serveUrl: bundle.directory, id: still.composicao, inputProps, puppeteerInstance: browser, logLevel: LOG_LEVEL,
      }));
    }
    return compositions.get(selection);
  };
  return async (still) => {
    const inputProps = await inStage('composicao', still, async () => propsOf(still));
    const composition = await inStage('composicao', still, () => compositionOf(still, inputProps));
    const started = nowMs();
    await inStage('quadro', still, async () => {
      fs.mkdirSync(path.dirname(still.destino), { recursive: true });
      await remotion.renderStill({
        composition,
        serveUrl: bundle.directory,
        output: still.destino,
        frame: still.quadro,
        inputProps,
        imageFormat: STILL_FORMAT,
        overwrite: true,
        puppeteerInstance: browser,
        logLevel: LOG_LEVEL,
      });
    });
    emit({
      evento: 'quadro', arquivo: still.arquivo, composicao: still.composicao, quadro: still.quadro, ms: nowMs() - started,
    });
  };
}

async function renderStills({
  estudio, stills, remotion, emit,
}) {
  const started = nowMs();
  let browser = null;
  emit({ evento: 'lote', quadros: stills.length });
  try {
    const bundle = await prepareBundle({ estudio, remotion, emit });
    browser = await inStage('navegador', null, () => remotion.openBrowser('chrome', { logLevel: LOG_LEVEL }));
    const draw = stillDrawer({
      bundle, browser, remotion, emit,
    });
    for (const still of stills) await draw(still);
    emit({ evento: 'fim', quadros: stills.length, ms: nowMs() - started });
    return true;
  } catch (error) {
    emit(failureLine(error));
    return false;
  } finally {
    await browser?.close({ silent: true }).catch(() => {});
  }
}

export async function runDriver(argv, emit) {
  const { batch, problem } = parseBatch(argv);
  if (problem) {
    emit({ evento: 'falha', etapa: 'lote', erro: problem });
    return 1;
  }
  let remotion;
  try {
    remotion = loadRemotion(batch.estudio);
  } catch (error) {
    emit({
      evento: 'falha', etapa: 'remotion', erro: `the Estúdio's Remotion has no @remotion/renderer or @remotion/bundler to draw with (${messageOf(error)}): run the Preparação`,
    });
    return 1;
  }
  process.chdir(batch.estudio);
  return (await renderStills({
    estudio: batch.estudio, stills: batch.quadros, remotion, emit,
  })) ? 0 : 1;
}
