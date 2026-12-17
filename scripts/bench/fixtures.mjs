import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BASIC_UTILITIES } from '../lib/installer-programs.mjs';
import { measureCommand } from './measure.mjs';

const MAX_BUFFER = 256 * 1024 * 1024;
const MINUTES_PER_BLOCKING_RUN = 15;
const MS_PER_MINUTE = 60 * 1000;
const FPS = 30;
const LONG_SPEECH_REPEATS = 4;
const NARRADO_SHOTS_PER_MINUTE = 30;
const SECONDS_PER_MINUTE = 60;
const NARRADO_FRAMES_PER_PART = 180;
const NARRADO_SENTENCES = 3;
const STILL_COUNT = 5;
const TONE_HERTZ = 440;
const TONE_SAMPLE_RATE = 24000;
const HUE_STEP_DEGREES = 97;
const GRAVADO_SCENE_SECONDS = 5;
const FULL_TURN_DEGREES = 360;
const PINNED_PACKAGES = ['remotion', '@remotion/cli', 'typescript'];
const INSTALLER_UTILITIES = [...BASIC_UTILITIES, 'curl', 'gzip', 'xz', 'unzip', 'find', 'grep', 'basename', 'env', 'readlink', 'cp', 'ln', 'nvidia-smi'];

export const GRAVADO = { projeto: 'Minha Empresa', video: 'Dica rápida', slug: 'minha-empresa-dica-rapida' };
export const NARRADO_DESTINO = 'revisao/v01/Pompeia 16x9.mp4';
const PORTRAIT = ['tests', 'fixtures', 'rosto', 'retrato.jpg'];

const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sha256OfFile = (file) => sha256Of(fs.readFileSync(file));

export function cacheFolderOf(environment = process.env) {
  if (environment.ESTUDIO_BENCH_CACHE) return path.resolve(environment.ESTUDIO_BENCH_CACHE);
  const base = environment.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return path.join(base, 'estudio', 'bench-fixtures');
}

function mustSucceed(result, what) {
  assert.equal(result.status, 0, `${what} failed (exit ${result.status ?? result.signal}): ${String(result.stderr).slice(-600)}`);
  return result;
}

export class Fixtures {
  constructor({
    repoRoot, dataFolder, tools, workFolder, cacheFolder, speech, masterSeconds, narradoSeconds, node, environment, timeoutMs,
  }) {
    Object.assign(this, {
      repoRoot, dataFolder, tools, workFolder, cacheFolder, speech, masterSeconds, narradoSeconds, node, environment, timeoutMs,
    });
    this.pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
    this.cli = path.join(this.pluginRoot, 'scripts', 'estudio.mjs');
    this.transcriber = path.join(this.pluginRoot, 'scripts', 'transcrever.py');
    this.built = new Map();
    this.supportModules = null;
    this.identity = { masterSha256: null, narradoSpeechSha256: null };
  }

  once(name, build) {
    if (!this.built.has(name)) this.built.set(name, build());
    return this.built.get(name);
  }

  async support() {
    if (!this.supportModules) {
      process.env.ESTUDIO_DADOS = this.dataFolder;
      process.env.TMPDIR = this.workFolder;
      const load = (name) => import(pathToFileURL(path.join(this.repoRoot, 'tests', 'support', `${name}.mjs`)).href);
      const [narrado, construcao, comandos, fakeVoices, narracao, bakeOff] = await Promise.all(
        ['narrado', 'construcao', 'comandos', 'fake-voices', 'narracao', 'bake-off-script'].map(load),
      );
      this.supportModules = { narrado, construcao, comandos, fakeVoices, narracao, bakeOff };
    }
    return this.supportModules;
  }

  spawn(command, args, options = {}) {
    return spawnSync(command, args, {
      encoding: 'utf8', maxBuffer: MAX_BUFFER, timeout: MINUTES_PER_BLOCKING_RUN * MS_PER_MINUTE, ...options, env: { ...process.env, ...this.environment, ...options.env },
    });
  }

  cliJson(...args) {
    const r = mustSucceed(this.spawn(this.node, [this.cli, ...args]), `estudio.mjs ${args[0]}`);
    return JSON.parse(r.stdout);
  }

  async shell(commandLine) {
    const run = await measureCommand({ argv: ['sh', '-c', `set -e\n${commandLine}`], env: this.environment, timeoutMs: this.timeoutMs });
    assert.equal(run.timedOut, false, `${commandLine.slice(0, 120)} timed out and was stopped`);
    assert.equal(run.exitCode, 0, `${commandLine.slice(0, 120)} failed (exit ${run.exitCode}): ${run.stderrTail.slice(-600)}`);
  }

  ffmpeg(...args) {
    mustSucceed(this.spawn(this.tools.ffmpeg, ['-v', 'error', '-y', ...args]), 'ffmpeg');
  }

  cached(name, build) {
    const file = path.join(this.cacheFolder, name);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(this.cacheFolder, { recursive: true });
      const partial = `${file}.${process.pid}.partial`;
      build(partial);
      fs.renameSync(partial, file);
    }
    return file;
  }

  async scripts() {
    const { bakeOff } = await this.support();
    const sentences = bakeOff.BAKE_OFF_SCRIPT_SPELLED.split('. ').map((sentence) => (sentence.endsWith('.') ? sentence : `${sentence}.`));
    return { master: bakeOff.BAKE_OFF_SCRIPT_SPELLED, narrado: sentences.slice(0, NARRADO_SENTENCES).join(' ') };
  }

  voiceFile(kind) {
    return this.once(`voice-${kind}`, async () => {
      const text = (await this.scripts())[kind];
      return this.cached(`speech-${sha256Of(text).slice(0, 16)}.wav`, (target) => {
        const folder = fs.mkdtempSync(path.join(this.workFolder, 'narrar-'));
        const textFile = path.join(folder, 'texto.txt');
        fs.writeFileSync(textFile, text);
        mustSucceed(this.spawn(this.node, [path.join(this.repoRoot, 'scripts', 'bench', 'narrar.mjs'), this.dataFolder, folder, 'fala.wav', textFile]), 'the free voice');
        fs.renameSync(path.join(folder, 'fala.wav'), target);
      });
    });
  }

  async speechSamples(kind) {
    const { fakeVoices, narracao } = await this.support();
    if (this.speech === 'tone') {
      const seconds = kind === 'master' ? this.masterSeconds : this.narradoSeconds;
      return { samples: narracao.toneSamples(seconds, TONE_HERTZ, TONE_SAMPLE_RATE), sampleRate: TONE_SAMPLE_RATE };
    }
    const wav = fakeVoices.readWavFile(fs.readFileSync(await this.voiceFile(kind)));
    return { samples: wav.samples, sampleRate: wav.sampleRate };
  }

  async speechWavFile(kind) {
    return this.once(`wav-${kind}`, async () => {
      if (this.speech === 'voice') return this.voiceFile(kind);
      const { fakeVoices } = await this.support();
      const { samples, sampleRate } = await this.speechSamples(kind);
      const file = path.join(this.workFolder, `tone-${kind}.wav`);
      fs.writeFileSync(file, fakeVoices.wavBytes(samples, sampleRate));
      return file;
    });
  }

  async masterFile() {
    return this.once('master', async () => {
      const speechFile = await this.speechWavFile('master');
      const key = `${sha256OfFile(speechFile).slice(0, 16)}-${this.masterSeconds}s`;
      const file = this.cached(`master-${key}.mp4`, (target) => {
        this.ffmpeg(
          '-f', 'lavfi', '-i', `testsrc2=s=1080x1920:r=${FPS}`, '-i', speechFile, '-t', String(this.masterSeconds), '-af', 'apad',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-f', 'mp4', target,
        );
      });
      this.identity.masterSha256 = sha256OfFile(file);
      return file;
    });
  }

  faceMasterFile() {
    return this.once('face-master', async () => {
      const speechFile = await this.speechWavFile('master');
      const portrait = path.join(this.repoRoot, ...PORTRAIT);
      const key = `${sha256Of(Buffer.concat([fs.readFileSync(speechFile), fs.readFileSync(portrait)])).slice(0, 16)}-${this.masterSeconds}s`;
      return this.cached(`master-face-${key}.mp4`, (target) => {
        this.ffmpeg(
          '-loop', '1', '-framerate', String(FPS), '-i', portrait, '-i', speechFile, '-t', String(this.masterSeconds),
          '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=gray,format=yuv420p', '-af', 'apad',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-f', 'mp4', target,
        );
      });
    });
  }

  async gravadoToIngest() {
    const { narrado } = await this.support();
    const recording = await this.faceMasterFile();
    const dir = narrado.estudio();
    const { created, folder } = narrado.gravadoWithVideo(dir, recording, GRAVADO);
    return {
      dir, folder, master: path.join(folder, ...created.original.split('/')), kit: path.join(dir, 'projetos', GRAVADO.projeto, 'kit.json'),
    };
  }

  longSpeechFile() {
    return this.once('long-speech', async () => {
      const speechFile = await this.speechWavFile('master');
      return this.cached(`long-speech-${sha256OfFile(speechFile).slice(0, 16)}-x${LONG_SPEECH_REPEATS}.wav`, (target) => {
        this.ffmpeg('-stream_loop', String(LONG_SPEECH_REPEATS - 1), '-i', speechFile, '-c', 'copy', '-f', 'wav', target);
      });
    });
  }

  heardWords(mediaFile) {
    const name = `words-${sha256OfFile(mediaFile).slice(0, 16)}.json`;
    const file = this.cached(name, (target) => {
      const folder = fs.mkdtempSync(path.join(this.workFolder, 'ouvir-'));
      mustSucceed(this.spawn(this.tools.python, [this.transcriber, mediaFile, folder, '--modelos', this.tools.modelos]), 'the speech model');
      fs.copyFileSync(path.join(folder, 'palavras.json'), target);
    });
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  async masterWords() {
    const { construcao } = await this.support();
    if (this.speech === 'tone') return construcao.wordsOf(Math.floor(this.masterSeconds / construcao.WORD_SECONDS));
    return this.heardWords(await this.masterFile());
  }

  createdEstudio() {
    const dir = path.join(fs.mkdtempSync(path.join(this.workFolder, 'estudio-')), 'Meu Estúdio');
    fs.mkdirSync(dir);
    this.cliJson('criar', dir);
    return dir;
  }

  freshComputer() {
    const folder = fs.mkdtempSync(path.join(this.workFolder, 'preparacao-'));
    const [estudio, bin, home] = ['Meu Estúdio', 'bin', 'home'].map((name) => path.join(folder, name));
    for (const directory of [estudio, bin, home]) fs.mkdirSync(directory);
    fs.writeFileSync(path.join(estudio, 'estudio.json'), '{"schemaVersion": 1}\n');
    fs.copyFileSync(path.join(this.pluginRoot, 'template', 'package.json'), path.join(estudio, 'package.json'));
    for (const name of INSTALLER_UTILITIES) {
      const found = spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
      if (found) fs.symlinkSync(found, path.join(bin, name));
    }
    return {
      folder, data: path.join(folder, 'dados do plugin'), estudio, bin, home,
    };
  }

  bareEstudio() {
    return this.once('bare-estudio', () => this.createdEstudio());
  }

  preparedEstudio() {
    return this.once('prepared-estudio', () => {
      const dir = this.createdEstudio();
      const template = JSON.parse(fs.readFileSync(path.join(this.pluginRoot, 'template', 'package.json'), 'utf8'));
      const pins = { ...template.dependencies, ...template.devDependencies };
      for (const name of PINNED_PACKAGES) {
        fs.mkdirSync(path.join(dir, 'node_modules', name), { recursive: true });
        fs.writeFileSync(path.join(dir, 'node_modules', name, 'package.json'), JSON.stringify({ name, version: pins[name] }));
      }
      return dir;
    });
  }

  gravado() {
    return this.once('gravado', async () => {
      const { narrado, construcao } = await this.support();
      const master = await this.masterFile();
      const words = await this.masterWords();
      const dir = construcao.estudioComTemplate();
      const { created, folder } = narrado.gravadoWithVideo(dir, master, GRAVADO);
      assert.equal(narrado.run('registrar-video', dir, GRAVADO.projeto, GRAVADO.video, '{"nivel": 1, "status": "Construção"}').out.recorded, true);
      fs.mkdirSync(path.join(folder, 'transcricao'), { recursive: true });
      fs.writeFileSync(path.join(folder, 'transcricao', 'palavras.json'), `${JSON.stringify(words)}\n`);
      const sceneCount = Math.floor(this.masterSeconds / GRAVADO_SCENE_SECONDS);
      const cenas = Array.from({ length: sceneCount }, (_, index) => ({
        tipo: 'camera', inicio: index * GRAVADO_SCENE_SECONDS, fim: (index + 1) * GRAVADO_SCENE_SECONDS, visual: `plano da fala ${index + 1}`,
      }));
      fs.writeFileSync(path.join(folder, 'plano.json'), `${JSON.stringify({ schemaVersion: 1, cenas }, null, 2)}\n`);
      this.registerComposition(dir, {
        projeto: GRAVADO.projeto, video: GRAVADO.video, master: created.original, duracao: this.masterSeconds, legenda: words.map(({ w, s }) => ({ texto: w, inicio: s })),
      });
      assert.equal(narrado.run('nova-versao', dir, GRAVADO.projeto, GRAVADO.video).out.versao, 'v01');
      return { dir, folder };
    });
  }

  registerComposition(estudio, defaultProps) {
    const rootFile = path.join(estudio, 'src', 'Root.tsx');
    const registration = `    <Composition id="${GRAVADO.slug}" component={EdicaoWithCaptions} {...DIMENSIONS['9:16']} fps={EDICAO_FPS} durationInFrames={EDICAO_FPS}
      defaultProps={${JSON.stringify({ ...defaultProps, formato: null })} satisfies EdicaoWithCaptionsProps} calculateMetadata={calculateEdicaoMetadata} />\n`;
    const text = fs.readFileSync(rootFile, 'utf8').replaceAll('\r\n', '\n');
    const anchor = '    {/* Seus vídeos entram aqui';
    assert.ok(text.includes(anchor), 'the template Root no longer has the place where a Vídeo composition is registered');
    fs.writeFileSync(rootFile, text.replace(anchor, `${registration}${anchor}`));
  }

  async renderAnswer(dir, projeto, video, request) {
    const { comandos } = await this.support();
    return comandos.askRenderCommands(dir, projeto, video, request);
  }

  async gravadoStills() {
    const { dir } = await this.gravado();
    const frames = Array.from({ length: STILL_COUNT }, (_, index) => Math.floor((index * this.masterSeconds * FPS) / STILL_COUNT));
    const quadros = frames.map((quadro, index) => ({ arquivo: `revisao/v01/${String(index + 1).padStart(2, '0')}-quadro.png`, quadro }));
    const answer = await this.renderAnswer(dir, GRAVADO.projeto, GRAVADO.video, { composicao: GRAVADO.slug, quadros });
    return { commands: [answer.comando], stills: answer.arquivos.length };
  }

  async gravadoVersion() {
    const { dir, folder } = await this.gravado();
    const answer = await this.renderAnswer(dir, GRAVADO.projeto, GRAVADO.video, { composicao: GRAVADO.slug, versao: 'v01' });
    return { command: answer.comando, relative: answer.versao.arquivo, file: path.join(folder, ...answer.versao.arquivo.split('/')) };
  }

  async gravadoDelivery() {
    const { dir } = await this.gravado();
    const answer = await this.renderAnswer(dir, GRAVADO.projeto, GRAVADO.video, { composicao: GRAVADO.slug, entrega: { formatos: ['16:9'], sobreposicao: true } });
    return { command: answer.comando, files: answer.arquivos };
  }

  async ensureGravadoRender() {
    const version = await this.gravadoVersion();
    if (!fs.existsSync(version.file)) await this.shell(version.command);
    return version;
  }

  narrado() {
    return this.once('narrado', async () => {
      const { construcao } = await this.support();
      const { samples: spoken, sampleRate } = await this.speechSamples('narrado');
      this.identity.narradoSpeechSha256 = sha256Of(Buffer.from(spoken.buffer, spoken.byteOffset, spoken.byteLength));
      const duracao = Math.ceil(spoken.length / sampleRate);
      const samples = new Int16Array(duracao * sampleRate);
      samples.set(spoken);
      const palavras = this.speech === 'tone'
        ? construcao.wordsOf(Math.floor(duracao / construcao.WORD_SECONDS))
        : this.heardWords(await this.speechWavFile('narrado'));
      const shots = construcao.shotList({ duracao, palavras, shots: Math.max(1, Math.round((duracao * NARRADO_SHOTS_PER_MINUTE) / SECONDS_PER_MINUTE)) });
      const cenas = shots.map((cena, index) => (cena.tipo === 'cartao' ? cena : { ...cena, ativo: `ativos/cena-${index + 1}.png` }));
      const assets = Object.fromEntries(cenas.filter(({ ativo }) => ativo).map(({ ativo }) => [path.basename(ativo), 'textured']));
      const prepared = construcao.videoComRender({
        duracao, cenas, assets, palavras, samples, sampleRate, recorded: false,
      });
      await this.recordLicences(prepared.dir, cenas);
      const { video: folder, ...rest } = prepared;
      return {
        ...rest, folder, projeto: construcao.PROJETO, videoName: construcao.VIDEO,
      };
    });
  }

  async recordLicences(dir, cenas) {
    const { narrado, construcao } = await this.support();
    const videoFolder = construcao.videoFolderOf(dir);
    cenas.forEach((cena, index) => {
      if (cena.ativo) this.ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1920x1080:r=1:d=1,hue=h=${((index + 1) * HUE_STEP_DEGREES) % FULL_TURN_DEGREES}`, '-frames:v', '1', path.join(videoFolder, ...cena.ativo.split('/')));
      if (cena.tipo !== 'arquivo') return;
      const shot = index + 1;
      const recorded = narrado.run('registrar-licenca', dir, construcao.PROJETO, JSON.stringify({
        arquivo: `videos/${construcao.VIDEO}/${cena.ativo}`,
        tipo: 'imagem',
        fonte: 'wikimedia-commons',
        urls: { pagina: `https://commons.wikimedia.org/wiki/File:Cena-${shot}.png` },
        licenca: 'CC0-1.0',
        textoDaLicenca: 'Public domain dedication',
        credito: `Imagem ${shot}, domínio público`,
        usoComercial: true,
        somenteHotlink: false,
        modificado: false,
        colocacoes: [{ video: construcao.VIDEO, onde: `cena ${shot}` }],
      })).out;
      assert.equal(recorded.recorded, true, JSON.stringify(recorded));
    });
  }

  async narradoCli(command, ...args) {
    const { narrado } = await this.support();
    const { dir, projeto, videoName } = await this.narrado();
    return narrado.run(command, dir, projeto, videoName, ...args).out;
  }

  async mixNarrado() {
    const mixed = await this.narradoCli('mixar-audio', this.tools.ffmpeg, this.tools.ffprobe);
    assert.equal(mixed.mixed, true, JSON.stringify(mixed));
  }

  async planNarrado() {
    const planned = await this.narradoCli('partes-do-render', this.tools.ffmpeg, this.tools.ffprobe, JSON.stringify({ quadrosPorParte: NARRADO_FRAMES_PER_PART }));
    assert.equal(planned.planned, true, JSON.stringify(planned));
    return planned;
  }

  async narradoPartsCommand() {
    const { dir, projeto, videoName } = await this.narrado();
    const answer = await this.renderAnswer(dir, projeto, videoName, { partes: true });
    return { command: answer.comando, parts: answer.partes.length };
  }

  async narradoFile(relative) {
    const { folder } = await this.narrado();
    return path.join(folder, ...relative.split('/'));
  }

  async readyNarradoParts() {
    const { folder } = await this.narrado();
    if (!fs.existsSync(path.join(folder, 'construcao', 'audio.wav'))) await this.mixNarrado();
    await this.planNarrado();
  }

  async ensureNarradoJoined() {
    const destination = await this.narradoFile(NARRADO_DESTINO);
    if (fs.existsSync(destination)) return destination;
    await this.readyNarradoParts();
    await this.shell((await this.narradoPartsCommand()).command);
    const joined = await this.narradoCli('juntar-render', NARRADO_DESTINO, this.tools.ffmpeg, this.tools.ffprobe);
    assert.equal(joined.joined, true, JSON.stringify(joined));
    return destination;
  }
}
