import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const NO_REPORT = '{"tools": {}, "missing": [], "speechGpu": "none"}';

export function discoverTools({ repoRoot, dataFolder }) {
  const verificar = path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'verificar.sh');
  const check = spawnSync('sh', [verificar, '--json', dataFolder, '.'], { encoding: 'utf8' });
  const report = JSON.parse(check.stdout || NO_REPORT);
  const modelos = path.join(dataFolder, 'modelos');
  const pythonFolder = path.join(dataFolder, 'runtime', 'python', 'bin');
  const kokoro = path.join(modelos, 'voz', 'kokoro');
  const voiceFiles = [path.join(pythonFolder, 'python'), path.join(pythonFolder, 'phonemize'), path.join(kokoro, 'kokoro-v1.0.onnx'), path.join(kokoro, 'pm_alex.npy')];
  return {
    ...report.tools,
    missing: report.missing,
    speechGpu: report.speechGpu,
    modelos,
    speechModel: fs.existsSync(path.join(modelos, 'large-v3-turbo', 'model.bin')),
    freeVoice: voiceFiles.every((file) => fs.existsSync(file)),
    remotion: fs.existsSync(path.join(repoRoot, 'node_modules', '@remotion', 'cli', 'remotion-cli.js')),
  };
}

const REQUIREMENTS = {
  network: (ctx) => (ctx.network ? null : 'set ESTUDIO_TESTE_REDE=1: this step downloads the whole Preparação, about 3 GB, from the real hosts'),
  ffmpeg: (ctx) => (ctx.tools.ffmpeg && ctx.tools.ffprobe ? null : 'ffmpeg and ffprobe are not installed (the computer check found none)'),
  remotion: (ctx) => (ctx.tools.remotion ? null : 'the Remotion dependencies are missing: run `npm ci`, or run through `node scripts/test-env.mjs run -- …` in a git worktree'),
  python: (ctx) => (ctx.tools.python ? null : 'no Python with faster-whisper (the computer check found none)'),
  'speech-model': (ctx) => (ctx.tools.speechModel ? null : `the speech model is not in ${path.join(ctx.tools.modelos, 'large-v3-turbo')}`),
  vosk: (ctx) => (ctx.tools.missing.includes('vosk') ? 'Vosk and its model are not installed (the second listener of the Prova)' : null),
  'face-detector': (ctx) => (ctx.tools.missing.includes('face-detector') ? 'the face detector (YuNet and its runtime) is not installed: run the installer\'s rosto step' : null),
  'free-voice': (ctx) => (ctx.tools.freeVoice ? null : 'the free voice (Kokoro pm_alex) is not installed: run the installer\'s voz step'),
  card: (ctx) => {
    if (ctx.cpuOnly) return 'this is a CPU-only run: the card is hidden from every step';
    return ctx.tools.speechGpu === 'ok' ? null : `no usable NVIDIA card for the speech model (the computer check says ${ctx.tools.speechGpu})`;
  },
  fixtures: (ctx) => {
    if (ctx.speech === 'tone') return null;
    return REQUIREMENTS['free-voice'](ctx) && `the fixtures have no speech: ${REQUIREMENTS['free-voice'](ctx)}; --speech tone builds them with a tone, and then the steps that need words are skipped`;
  },
  speech: (ctx) => (ctx.speech === 'voice' ? null : 'the fixtures were built with --speech tone, which has no words'),
};

export function unmetRequirement(step, ctx) {
  for (const name of step.needs) {
    const reason = REQUIREMENTS[name](ctx);
    if (reason) return reason;
  }
  return null;
}
