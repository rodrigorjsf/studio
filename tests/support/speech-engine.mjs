import fs from 'node:fs';
import path from 'node:path';

const TWO_SENTENCES = [
  ['" Olá"', 0.1, 0.5],
  ['" mundo."', 0.6, 1.0],
  ['" Tudo"', 2.0, 2.4],
  ['" bem?"', 2.5, 3.0],
];

export function speechEngineStandIn(root, name, {
  card, processors, freeVramMb = 'none', batchedFailure = false, samplingFallback = false,
}) {
  const dir = path.join(root, name);
  const log = path.join(dir, 'construcoes.jsonl');
  const decodes = path.join(dir, 'decodificacoes.jsonl');
  fs.mkdirSync(path.join(dir, 'faster_whisper'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'ctranslate2'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ctranslate2', '__init__.py'), [
    'import os',
    'import random',
    'sampler = random.Random(os.urandom(16))',
    'def set_random_seed(seed):',
    '    sampler.seed(seed)',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'sitecustomize.py'), ['import os', `os.cpu_count = lambda: ${processors}`, ''].join('\n'));
  fs.writeFileSync(path.join(dir, 'faster_whisper', '__init__.py'), [
    'import json',
    `LOG = ${JSON.stringify(log)}`,
    `DECODES = ${JSON.stringify(decodes)}`,
    `CARD = ${card ? 'True' : 'False'}`,
    `BATCHED_FAILS = ${batchedFailure ? 'True' : 'False'}`,
    `SAMPLING_FALLBACK = ${samplingFallback ? 'True' : 'False'}`,
    'import ctranslate2',
    'class Word:',
    '    def __init__(self, word, start, end):',
    '        self.word, self.start, self.end = word, start, end',
    'class Segment:',
    '    start = 0.0',
    '    text = " olá mundo"',
    '    words = [Word(" olá", 0.1, 0.5), Word(" mundo", 0.6, 1.0)]',
    'class Chunk:',
    '    start = 0.1',
    '    text = " Olá mundo. Tudo bem?"',
    `    words = [Word(${TWO_SENTENCES.map(([word, start, end]) => `${word}, ${start}, ${end}`).join('), Word(')})]`,
    'class Info:',
    '    duration = 2.0',
    'def record(path, entry):',
    '    with open(path, "a", encoding="utf-8") as log:',
    '        log.write(json.dumps(entry) + "\\n")',
    'class WhisperModel:',
    '    def __init__(self, folder, device, compute_type, **options):',
    '        record(LOG, {"device": device, "compute_type": compute_type, **options})',
    '        if device == "cuda" and not CARD:',
    '            raise RuntimeError("no NVIDIA card here")',
    '    def transcribe(self, video, **options):',
    '        record(DECODES, {"mode": "sequential"})',
    '        if SAMPLING_FALLBACK:',
    '            sampled = Segment()',
    '            sampled.words = [*Segment.words, Word(f" amostra{ctranslate2.sampler.randrange(10**9)}", 1.1, 1.5)]',
    '            return iter([sampled]), Info()',
    '        return iter([Segment()]), Info()',
    'class BatchedInferencePipeline:',
    '    def __init__(self, model):',
    '        self.model = model',
    '    def transcribe(self, video, batch_size, **options):',
    '        record(DECODES, {"mode": "batched", "batch_size": batch_size, "vad_parameters": options.get("vad_parameters")})',
    '        if BATCHED_FAILS:',
    '            raise RuntimeError("CUDA failed with error out of memory")',
    '        return iter([Chunk()]), Info()',
    '',
  ].join('\n'));
  const readLines = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  return {
    env: { ...process.env, PYTHONPATH: dir, ESTUDIO_FREE_VRAM_MB: String(freeVramMb) },
    constructions: () => readLines(log),
    decodes: () => readLines(decodes),
  };
}

export function preparedSpeechModel(root, name) {
  const models = path.join(root, name, 'modelos');
  const folder = path.join(models, 'large-v3-turbo');
  fs.mkdirSync(folder, { recursive: true });
  for (const file of ['model.bin', 'config.json', 'tokenizer.json', 'vocabulary.json']) fs.writeFileSync(path.join(folder, file), '{}');
  const clip = path.join(root, name, 'fala.mp4');
  fs.writeFileSync(clip, 'not a real video: the stand-in engine never reads it');
  return { models, clip, out: path.join(root, name, 'saída') };
}
