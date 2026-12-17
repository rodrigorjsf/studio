import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [node, cli, estudio, projeto, video, ffmpeg, ffprobe, python, modelos, videoFolder, master, kit] = process.argv.slice(2);

const MAX_BUFFER = 256 * 1024 * 1024;
const scripts = path.dirname(cli);

function answerOf(program, args) {
  const run = spawnSync(program, args, { encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (run.status !== 0) {
    process.stdout.write(`${JSON.stringify({ ingested: false, message: `${path.basename(args[0])} exited ${run.status}: ${run.stderr.slice(-300)}` })}\n`);
    process.exit(1);
  }
  return run.stdout;
}

const offersIngerir = JSON.parse(spawnSync(node, [cli], { encoding: 'utf8' }).stdout).error.includes(' ingerir "<folder>"');

function ingestWithIngerir() {
  const report = JSON.parse(answerOf(node, [cli, 'ingerir', estudio, projeto, video, ffmpeg, ffprobe, python, modelos]));
  return {
    command: 'ingerir',
    ingested: report.ingested,
    words: report.passos?.transcricao?.palavras,
    overviewFrames: report.passos?.visaoGeral?.quadros,
    faceFrames: report.passos?.zonaDoRosto?.quadros,
    facesFound: report.passos?.deteccao?.quadrosComRosto,
  };
}

function ingestOneStepAtATime() {
  const sampler = path.join(scripts, 'frames', 'amostrar.py');
  const samples = (mode, folder) => {
    const target = path.join(videoFolder, 'frames', folder);
    const printed = answerOf(python, [sampler, master, target, '--modo', mode, '--ffmpeg', ffmpeg, '--ffprobe', ffprobe]);
    fs.writeFileSync(path.join(target, 'amostras.json'), printed);
    return JSON.parse(printed);
  };
  const transcription = JSON.parse(answerOf(python, [path.join(scripts, 'transcrever.py'), master, path.join(videoFolder, 'transcricao'), '--modelos', modelos, '--kit', kit]));
  const overview = samples('visao-geral', 'visao-geral');
  const faceZone = samples('zona-do-rosto', 'zona-do-rosto');
  const detection = JSON.parse(answerOf(python, [path.join(scripts, 'frames', 'detectar-rosto.py'), path.join(videoFolder, 'frames', 'zona-do-rosto', 'amostras.json'), '--modelos', modelos, '--ffmpeg', ffmpeg]));
  return {
    command: 'one step at a time',
    ingested: true,
    words: transcription.palavras,
    overviewFrames: overview.frames.length,
    faceFrames: faceZone.frames.length,
    facesFound: detection.quadrosComRosto,
  };
}

const answer = offersIngerir ? ingestWithIngerir() : ingestOneStepAtATime();
process.stdout.write(`${JSON.stringify(answer)}\n`);
process.exit(answer.ingested ? 0 : 1);
