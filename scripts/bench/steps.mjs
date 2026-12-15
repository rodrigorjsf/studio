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

const shellScript = (commands) => ['sh', '-c', `set -e\n${commands.join('\n')}`];

const cliArgv = (ctx, ...args) => [ctx.node, ctx.fixtures.cli, ...args];

function transcription({
  id, device, needs, hideCard,
}) {
  return {
    id,
    needs,
    async prepare(ctx) {
      return { audio: await ctx.fixtures.masterFile(), folder: fs.mkdtempSync(path.join(ctx.fixtures.workFolder, 'transcricao-')) };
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
      return { dispositivo: summary.dispositivo, palavras: summary.palavras, duracaoSeg: summary.duracao };
    },
  };
}

function checkOfGravadoRender({
  id, command, needs, args, detail,
}) {
  return {
    id,
    needs: [...RENDERED, ...needs],
    async prepare(ctx) {
      const { folder } = await ctx.fixtures.gravado();
      const render = await ctx.fixtures.ensureGravadoRender();
      removeFoldersNamed(folder, ['medidas', 'prova']);
      return render;
    },
    async command(ctx, render) {
      const { dir } = await ctx.fixtures.gravado();
      return { argv: cliArgv(ctx, command, dir, GRAVADO.projeto, GRAVADO.video, render.relative, ...args(ctx)) };
    },
    after(ctx, run) {
      return detail(parsedAnswer(run));
    },
  };
}

function checkOfNarradoRender({
  id, command, needs, args, detail,
}) {
  return {
    id,
    needs: [...RENDERED, ...needs],
    async prepare(ctx) {
      await ctx.fixtures.ensureNarradoJoined();
      const { video } = await ctx.fixtures.narrado();
      removeFoldersNamed(video, ['medidas', 'prova']);
    },
    async command(ctx) {
      const { dir, projeto, videoName } = await ctx.fixtures.narrado();
      return { argv: cliArgv(ctx, command, dir, projeto, videoName, NARRADO_DESTINO, ...args(ctx)) };
    },
    after(ctx, run) {
      return detail(parsedAnswer(run));
    },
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
  return { veredito: answer.veredito, inconclusivos: answer.inconclusivos?.length ?? 0 };
}

async function readyNarradoParts(ctx) {
  const { video } = await ctx.fixtures.narrado();
  if (!fs.existsSync(path.join(video, 'construcao', 'audio.wav'))) await ctx.fixtures.mixNarrado();
  await ctx.fixtures.planNarrado();
}

export const STEPS = [
  {
    id: 'cli-estado',
    needs: [],
    prepare: (ctx) => ctx.fixtures.bareEstudio(),
    command: (ctx, folder) => ({ argv: cliArgv(ctx, 'estado', folder), iterations: CLI_ITERATIONS }),
    after: () => ({ comando: 'estado' }),
  },
  {
    id: 'verificacao-do-computador',
    needs: [],
    prepare: (ctx) => ctx.fixtures.bareEstudio(),
    command: (ctx, folder) => ({
      argv: ['sh', path.join(ctx.fixtures.pluginRoot, 'scripts', 'verificar.sh'), '--json', ctx.dataFolder, folder],
      iterations: CHECK_ITERATIONS,
    }),
    after: (ctx, run) => ({ ausentes: parsedAnswer(run, lastLineOf(run)).missing }),
  },
  transcription({
    id: 'transcricao-placa', device: 'cuda', needs: ['fixtures', 'ffmpeg', 'python', 'speech-model', 'speech', 'card'], hideCard: false,
  }),
  transcription({
    id: 'transcricao-processador', device: 'cpu', needs: ['fixtures', 'ffmpeg', 'python', 'speech-model', 'speech'], hideCard: true,
  }),
  {
    id: 'quadros-da-versao',
    needs: RENDERED,
    prepare: (ctx) => ctx.fixtures.gravadoStills(),
    command: (ctx, commands) => ({ argv: shellScript(commands) }),
    after: (ctx, run, commands) => ({ quadros: commands.length }),
  },
  {
    id: 'render-da-versao',
    needs: RENDERED,
    prepare: (ctx) => ctx.fixtures.gravadoVersion(),
    command: (ctx, version) => ({ argv: shellScript([version.command]) }),
    after: (ctx, run, version) => ({ arquivo: version.relative, bytes: fs.statSync(version.file).size }),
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
      await readyNarradoParts(ctx);
      return ctx.fixtures.narradoPartCommands();
    },
    command: (ctx, commands) => ({ argv: shellScript(commands) }),
    after: (ctx, run, commands) => ({ partes: commands.length }),
  },
  {
    id: 'narrado-juntar',
    needs: RENDERED,
    async prepare(ctx) {
      await readyNarradoParts(ctx);
      await ctx.fixtures.shell((await ctx.fixtures.narradoPartCommands()).join('\n'));
      fs.rmSync(await ctx.fixtures.narradoFile(NARRADO_DESTINO), { force: true });
    },
    async command(ctx) {
      const { dir, projeto, videoName } = await ctx.fixtures.narrado();
      return { argv: cliArgv(ctx, 'juntar-render', dir, projeto, videoName, NARRADO_DESTINO, ...measuring(ctx)) };
    },
    after(ctx, run) {
      const answer = parsedAnswer(run);
      if (answer.joined !== true) throw new Error(`juntar-render did not join: ${refusalOf(answer)}`);
      return { partes: answer.partes, quadros: answer.quadros };
    },
  },
  checkOfGravadoRender({
    id: 'qc-gravado', command: 'qc', needs: [], args: measuring, detail: qcDetail,
  }),
  checkOfGravadoRender({
    id: 'prova-gravado', command: 'prova', needs: ['python', 'speech-model', 'speech'], args: hearing, detail: provaDetail,
  }),
  checkOfNarradoRender({
    id: 'qc-narrado', command: 'qc', needs: [], args: measuring, detail: qcDetail,
  }),
  checkOfNarradoRender({
    id: 'prova-narrado', command: 'prova', needs: ['python', 'speech-model', 'vosk', 'speech'], args: hearing, detail: provaDetail,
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
      return { duracaoSeg: answer.durationSeconds, trechos: answer.chunks };
    },
  },
];

export const STEP_IDS = STEPS.map(({ id }) => id);
