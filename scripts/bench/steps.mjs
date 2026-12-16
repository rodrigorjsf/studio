import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GRAVADO, NARRADO_DESTINO } from './fixtures.mjs';

const CLI_ITERATIONS = 10;
const CHECK_ITERATIONS = 5;
const ANSWER_EXCERPT_CHARS = 300;
const RENDERED = ['fixtures', 'ffmpeg', 'remotion'];

function parsedAnswer(run, text = run.stdoutTail) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`the command did not print a JSON answer: ${run.stdoutTail.slice(-ANSWER_EXCERPT_CHARS)}`);
  }
}

const lastLineOf = (run) => run.stdoutTail.trim().split('\n').pop();

const refusalOf = (answer) => answer.reason ?? answer.message ?? JSON.stringify(answer).slice(0, ANSWER_EXCERPT_CHARS);

function removeFoldersNamed(root, names) {
  if (!fs.existsSync(root)) return;
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory() && names.includes(entry.name)) fs.rmSync(path.join(entry.parentPath, entry.name), { recursive: true, force: true });
  }
}

const KILOBYTES_PER_MEGABYTE = 1024;

function megabytesIn(folder) {
  const [kilobytes] = spawnSync('du', ['-sk', folder], { encoding: 'utf8' }).stdout.split('\t');
  return Math.round(Number(kilobytes) / KILOBYTES_PER_MEGABYTE);
}

function whatIsStillMissing({ data, estudio, bin, home }, ctx) {
  const check = spawnSync('sh', [path.join(ctx.fixtures.pluginRoot, 'scripts', 'verificar.sh'), '--json', data, estudio], {
    encoding: 'utf8', env: { PATH: bin, HOME: home },
  });
  return JSON.parse(check.stdout).missing;
}

const shellScript = (commands) => ['sh', '-c', `set -e\n${commands.join('\n')}`];

const cliArgv = (ctx, ...args) => [ctx.node, ctx.fixtures.cli, ...args];

function transcription({
  id, device, needs, hideCard, audioOf = (ctx) => ctx.fixtures.masterFile(),
}) {
  return {
    id,
    needs,
    async prepare(ctx) {
      return { audio: await audioOf(ctx), folder: fs.mkdtempSync(path.join(ctx.fixtures.workFolder, 'transcricao-')) };
    },
    command(ctx, { audio, folder }) {
      return {
        argv: [ctx.tools.python, ctx.fixtures.transcriber, audio, folder, '--modelos', ctx.tools.modelos],
        env: hideCard ? { CUDA_VISIBLE_DEVICES: '-1' } : {},
      };
    },
    after(ctx, run) {
      const summary = parsedAnswer(run);
      if (summary.dispositivo !== device) throw new Error(`the speech model ran on ${summary.dispositivo}, not on ${device}`);
      return { device: summary.dispositivo, words: summary.palavras, durationSeconds: summary.duracao };
    },
  };
}

function checkOfRender({
  id, command, needs, args, detail, target,
}) {
  return {
    id,
    needs: [...RENDERED, ...needs],
    async prepare(ctx) {
      const render = await target(ctx);
      removeFoldersNamed(render.folder, ['medidas', 'prova']);
      return render;
    },
    command: (ctx, render) => ({ argv: cliArgv(ctx, command, render.dir, render.projeto, render.video, render.relative, ...args(ctx)) }),
    after: (ctx, run) => detail(parsedAnswer(run)),
  };
}

async function gravadoRender(ctx) {
  const { dir, folder } = await ctx.fixtures.gravado();
  const { relative } = await ctx.fixtures.ensureGravadoRender();
  return {
    dir, folder, projeto: GRAVADO.projeto, video: GRAVADO.video, relative,
  };
}

async function narradoRender(ctx) {
  await ctx.fixtures.ensureNarradoJoined();
  const {
    dir, video, projeto, videoName,
  } = await ctx.fixtures.narrado();
  return {
    dir, folder: video, projeto, video: videoName, relative: NARRADO_DESTINO,
  };
}

const measuring = (ctx) => [ctx.tools.ffmpeg, ctx.tools.ffprobe];
const hearing = (ctx) => [...measuring(ctx), ctx.tools.python, ctx.tools.modelos];

function qcDetail(answer) {
  if (answer.passed === undefined) throw new Error(`qc did not answer: ${refusalOf(answer)}`);
  return { passed: answer.passed };
}

function provaDetail(answer) {
  if (!answer.veredito) throw new Error(`prova did not answer: ${refusalOf(answer)}`);
  return { verdict: answer.veredito, inconclusive: answer.inconclusivos?.length ?? 0 };
}

export const STEPS = [
  {
    id: 'cli-estado',
    needs: [],
    prepare: (ctx) => ctx.fixtures.bareEstudio(),
    command: (ctx, folder) => ({ argv: cliArgv(ctx, 'estado', folder), iterations: CLI_ITERATIONS }),
    after: () => ({ command: 'estado' }),
  },
  {
    id: 'verificacao-do-computador',
    needs: [],
    prepare(ctx) {
      fs.rmSync(path.join(ctx.dataFolder, 'cache', 'computer-check.txt'), { force: true });
      return ctx.fixtures.preparedEstudio();
    },
    command: (ctx, folder) => ({
      argv: ['sh', path.join(ctx.fixtures.pluginRoot, 'scripts', 'verificar.sh'), '--json', ctx.dataFolder, folder],
      iterations: CHECK_ITERATIONS,
    }),
    after: (ctx, run) => ({ missing: parsedAnswer(run, lastLineOf(run)).missing }),
  },
  transcription({
    id: 'transcricao-placa', device: 'cuda', needs: ['fixtures', 'ffmpeg', 'python', 'speech-model', 'speech', 'card'], hideCard: false,
  }),
  transcription({
    id: 'transcricao-placa-longa',
    device: 'cuda',
    needs: ['fixtures', 'ffmpeg', 'python', 'speech-model', 'speech', 'card'],
    hideCard: false,
    audioOf: (ctx) => ctx.fixtures.longSpeechFile(),
  }),
  transcription({
    id: 'transcricao-processador', device: 'cpu', needs: ['fixtures', 'ffmpeg', 'python', 'speech-model', 'speech'], hideCard: true,
  }),
  {
    id: 'quadros-da-versao',
    needs: RENDERED,
    prepare: (ctx) => ctx.fixtures.gravadoStills(),
    command: (ctx, { commands }) => ({ argv: shellScript(commands) }),
    after: (ctx, run, { stills }) => ({ stills }),
  },
  {
    id: 'render-da-versao',
    needs: RENDERED,
    prepare: (ctx) => ctx.fixtures.gravadoVersion(),
    command: (ctx, version) => ({ argv: shellScript([version.command]) }),
    after: (ctx, run, version) => ({ file: version.relative, bytes: fs.statSync(version.file).size }),
  },
  {
    id: 'entrega-gravado',
    needs: RENDERED,
    async prepare(ctx) {
      const delivery = await ctx.fixtures.gravadoDelivery();
      const { folder } = await ctx.fixtures.gravado();
      fs.rmSync(path.join(folder, 'entrega'), { recursive: true, force: true });
      return { ...delivery, folder };
    },
    command: (ctx, { command }) => ({ argv: shellScript([command]) }),
    after: (ctx, run, { files, folder }) => ({ files: files.length, bytes: files.reduce((total, file) => total + fs.statSync(path.join(folder, ...file.split('/'))).size, 0) }),
  },
  {
    id: 'mixar-audio',
    needs: RENDERED,
    async prepare(ctx) {
      const { video } = await ctx.fixtures.narrado();
      fs.rmSync(path.join(video, 'construcao', 'audio.wav'), { force: true });
      fs.rmSync(path.join(video, 'construcao', 'audio.json'), { force: true });
    },
    async command(ctx) {
      const { dir, projeto, videoName } = await ctx.fixtures.narrado();
      return { argv: cliArgv(ctx, 'mixar-audio', dir, projeto, videoName, ...measuring(ctx)) };
    },
    after(ctx, run) {
      const answer = parsedAnswer(run);
      if (answer.mixed !== true) throw new Error(`mixar-audio did not mix: ${refusalOf(answer)}`);
      return { mixed: true };
    },
  },
  {
    id: 'narrado-partes',
    needs: RENDERED,
    async prepare(ctx) {
      await ctx.fixtures.readyNarradoParts();
      return ctx.fixtures.narradoPartsCommand();
    },
    command: (ctx, { command }) => ({ argv: shellScript([command]) }),
    after: (ctx, run, { parts }) => ({ parts }),
  },
  {
    id: 'narrado-juntar',
    needs: RENDERED,
    async prepare(ctx) {
      await ctx.fixtures.readyNarradoParts();
      await ctx.fixtures.shell((await ctx.fixtures.narradoPartsCommand()).command);
      fs.rmSync(await ctx.fixtures.narradoFile(NARRADO_DESTINO), { force: true });
    },
    async command(ctx) {
      const { dir, projeto, videoName } = await ctx.fixtures.narrado();
      return { argv: cliArgv(ctx, 'juntar-render', dir, projeto, videoName, NARRADO_DESTINO, ...measuring(ctx)) };
    },
    after(ctx, run) {
      const answer = parsedAnswer(run);
      if (answer.joined !== true) throw new Error(`juntar-render did not join: ${refusalOf(answer)}`);
      return { parts: answer.partes, frames: answer.quadros };
    },
  },
  checkOfRender({
    id: 'qc-gravado', command: 'qc', needs: [], args: measuring, detail: qcDetail, target: gravadoRender,
  }),
  checkOfRender({
    id: 'prova-gravado', command: 'prova', needs: ['python', 'speech-model', 'speech'], args: hearing, detail: provaDetail, target: gravadoRender,
  }),
  checkOfRender({
    id: 'qc-narrado', command: 'qc', needs: [], args: measuring, detail: qcDetail, target: narradoRender,
  }),
  checkOfRender({
    id: 'prova-narrado', command: 'prova', needs: ['python', 'speech-model', 'vosk', 'speech'], args: hearing, detail: provaDetail, target: narradoRender,
  }),
  {
    id: 'narracao-voz-gratis',
    needs: ['free-voice', 'speech'],
    async prepare(ctx) {
      const folder = fs.mkdtempSync(path.join(ctx.fixtures.workFolder, 'narracao-'));
      const textFile = path.join(folder, 'texto.txt');
      fs.writeFileSync(textFile, (await ctx.fixtures.scripts()).master);
      return { folder, textFile };
    },
    command: (ctx, { folder, textFile }) => ({
      argv: [ctx.node, path.join(ctx.repoRoot, 'scripts', 'bench', 'narrar.mjs'), ctx.dataFolder, folder, 'fala.wav', textFile],
    }),
    after(ctx, run) {
      const answer = parsedAnswer(run);
      return { durationSeconds: answer.durationSeconds, chunks: answer.chunks };
    },
  },
  {
    id: 'narracao-do-roteiro',
    needs: ['free-voice', 'speech'],
    async prepare(ctx) {
      const { narracao } = await ctx.fixtures.support();
      const dir = narracao.videoNarrando({
        roteiro: `# Capítulo\n\n${(await ctx.fixtures.scripts()).master}\n`,
        voz: { provedor: 'kokoro', voz: 'pm_alex', estilo: '' },
      });
      return { dir, folder: path.join(narracao.pastaDoVideo(dir), 'narracao'), projeto: narracao.PROJETO, video: narracao.VIDEO };
    },
    command: (ctx, {
      dir, folder, projeto, video,
    }) => ({
      argv: [ctx.node, path.join(ctx.repoRoot, 'scripts', 'bench', 'narrar-roteiro.mjs'), ctx.dataFolder, ctx.fixtures.cli, dir, projeto, video, folder],
    }),
    after(ctx, run) {
      const answer = parsedAnswer(run);
      if (answer.calls === undefined) throw new Error(`the Narração did not finish: ${refusalOf(answer)}`);
      return { stretches: answer.stretches, calls: answer.calls, durationSeconds: answer.durationSeconds };
    },
  },
  {
    id: 'preparacao-completa',
    needs: ['network'],
    prepare: (ctx) => ctx.fixtures.freshComputer(),
    command: (ctx, {
      data, estudio, bin, home,
    }) => ({
      argv: ['sh', path.join(ctx.fixtures.pluginRoot, 'scripts', 'instalar.sh'), 'tudo', data, estudio],
      env: { PATH: bin, HOME: home },
    }),
    after(ctx, run, computer) {
      const missing = whatIsStillMissing(computer, ctx);
      if (missing.length > 0) throw new Error(`the Preparação ended with ${missing.join(', ')} still missing`);
      const downloadedMb = megabytesIn(computer.folder);
      fs.rmSync(computer.folder, { recursive: true, force: true });
      return { missing, downloadedMb };
    },
  },
  {
    id: 'ingestao-gravado',
    needs: ['fixtures', 'ffmpeg', 'python', 'speech-model', 'speech', 'face-detector'],
    prepare: (ctx) => ctx.fixtures.gravadoToIngest(),
    command: (ctx, {
      dir, folder, master, kit,
    }) => ({
      argv: [
        ctx.node, path.join(ctx.repoRoot, 'scripts', 'bench', 'ingerir.mjs'), ctx.node, ctx.fixtures.cli, dir, GRAVADO.projeto, GRAVADO.video,
        ...hearing(ctx), folder, master, kit,
      ],
    }),
    after(ctx, run) {
      const answer = parsedAnswer(run);
      if (answer.ingested !== true) throw new Error(`the ingest did not finish: ${refusalOf(answer)}`);
      return {
        command: answer.command, words: answer.words, overviewFrames: answer.overviewFrames, faceFrames: answer.faceFrames, facesFound: answer.facesFound,
      };
    },
  },
];

export const STEP_IDS = STEPS.map(({ id }) => id);
