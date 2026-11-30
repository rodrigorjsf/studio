import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canalAprovado, cleanup as cleanupNarrado } from './support/narrado.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');

const check = spawnSync('/bin/sh', [path.join(pluginRoot, 'scripts', 'verificar.sh'), '--json', process.env.ESTUDIO_DADOS ?? '', '.'], { encoding: 'utf8' });
const { tools } = JSON.parse(check.stdout || '{"tools":{}}');
const needs = tools.ffmpeg && tools.ffprobe ? {} : { skip: 'no provisioned ffmpeg (set ESTUDIO_DADOS to an installed plugin data folder)' };

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const SPEECH = 'olá pessoal hoje eu vou mostrar três dicas rápidas para vender mais todos os dias na sua loja sem gastar nada';
const SECONDS = 6;
const SCENES = [
  { tipo: 'camera', inicio: 0, fim: 2, visual: 'Ela fala para a câmera' },
  { tipo: 'broll', inicio: 2, fim: 4, visual: 'A vitrine da loja' },
  { tipo: 'cena', inicio: 4, fim: 6, visual: 'O cartão com a oferta' },
];

let root;
let mestre;
let estudio;
let videoDir;
let python;
let pythonWithoutModel;

const spoken = (text, seconds) => text.split(' ').map((w, i, all) => ({
  w,
  s: Math.round((i * seconds * 1000) / all.length) / 1000,
  e: Math.round(((i + 0.8) * seconds * 1000) / all.length) / 1000,
}));

function script(file, body) {
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(file, 0o755);
  return file;
}

function run(...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.equal(r.stderr, '', `stderr: ${r.stderr}`);
  return { code: r.status, out: JSON.parse(r.stdout) };
}

function ffmpeg(...args) {
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

function gravar(arquivo, ...audioFilter) {
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1080x1920:r=30:d=${SECONDS}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${SECONDS}`,
    ...audioFilter, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', arquivo);
}

function estudioCom(gravacao, palavras) {
  const dir = fs.mkdtempSync(path.join(root, 'estúdio '));
  fs.writeFileSync(path.join(dir, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.mkdirSync(path.join(dir, 'projetos'));
  fs.copyFileSync(path.join(repoRoot, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md'), path.join(dir, 'perfil.md'));
  run('novo-projeto', dir, PROJETO);
  const briefing = path.join(dir, 'projetos', PROJETO, 'projeto.md');
  fs.writeFileSync(briefing, fs.readFileSync(briefing, 'utf8').replaceAll('_A preencher na entrevista._', 'Respondido.'));
  assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO, gravacao).out.created, true);
  const video = path.join(dir, 'projetos', PROJETO, 'videos', VIDEO);
  fs.mkdirSync(path.join(video, 'transcricao'), { recursive: true });
  fs.writeFileSync(path.join(video, 'transcricao', 'palavras.json'), JSON.stringify(palavras));
  fs.writeFileSync(path.join(video, 'plano.json'), JSON.stringify({ schemaVersion: 1, cenas: SCENES }));
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
  return { dir, video };
}

before(() => {
  if (needs.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio prova '));
  mestre = path.join(root, 'gravação.mp4');
  gravar(mestre);
  ({ dir: estudio, video: videoDir } = estudioCom(mestre, spoken(SPEECH, SECONDS)));
  fs.writeFileSync(path.join(root, 'palavras-mestre.json'), JSON.stringify(spoken(SPEECH, SECONDS)));
  fs.writeFileSync(path.join(root, 'palavras-pulada.json'), JSON.stringify(spoken(SPEECH, SECONDS).filter((word) => word.s < 2 || word.s >= 4)));
  fs.writeFileSync(path.join(root, 'palavras-ruidosa.json'), JSON.stringify(spoken(SPEECH, SECONDS).map((word) => (word.w === 'loja' ? { ...word, w: 'lojas' } : word))));
  fs.writeFileSync(path.join(root, 'palavras-trocada.json'), JSON.stringify(spoken(SPEECH, SECONDS).map((word, i) => (i % 3 === 2 ? { ...word, w: 'blá' } : word))));
  python = script(path.join(root, 'python'), `
case "$1" in
  --version) echo "Python 3.12" ;;
  *transcrever.py)
    mkdir -p "$3"
    case "$2" in
      *pulada.mp4) cp "${root}/palavras-pulada.json" "$3/palavras.json" ;;
      *ruidosa.mp4) cp "${root}/palavras-ruidosa.json" "$3/palavras.json" ;;
      *trocada.mp4) cp "${root}/palavras-trocada.json" "$3/palavras.json" ;;
      *) cp "${root}/palavras-mestre.json" "$3/palavras.json" ;;
    esac
    echo '{"palavras": 0}' ;;
esac`);
  pythonWithoutModel = script(path.join(root, 'python-without-model'), `
case "$1" in
  --version) echo "Python 3.12" ;;
  *transcrever.py) echo "model not prepared" >&2; exit 3 ;;
esac`);
});
after(() => {
  cleanupNarrado();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function renderIn(video, nome, ...extra) {
  const relativo = `revisao/v01/${nome}`;
  const master = fs.readdirSync(path.join(video, 'original'))[0];
  ffmpeg('-i', path.join(video, 'original', master), ...extra, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(video, relativo));
  return relativo;
}

const render = (nome, ...extra) => renderIn(videoDir, nome, ...extra);

const modelos = () => path.join(root, 'modelos');
const prova = (relativo, { dir = estudio, ffmpegPath = tools.ffmpeg, ffprobePath = tools.ffprobe, pythonPath = python } = {}) => run(
  'prova', dir, PROJETO, VIDEO, relativo, ffmpegPath, ffprobePath, pythonPath, modelos()).out;
const byCheck = (out) => Object.fromEntries(out.checks.map((entry) => [entry.check, entry]));
const failed = (out) => out.checks.filter((entry) => entry.status === 'failed').map((entry) => entry.check);

test('a render with a silent track fails on loudness and on silence, and nothing else is blamed', needs, () => {
  const out = prova(render('muda.mp4', '-af', 'volume=0'));
  assert.equal(out.veredito, 'reprovado');
  assert.equal(out.passed, false);
  assert.deepEqual(failed(out), ['loudness', 'silence']);
  assert.match(byCheck(out).loudness.message, /silent/);
  assert.match(byCheck(out).silence.message, /^is silent at 0–6(\.\d+)? s/);
  assert.equal(byCheck(out).clipping.status, 'passed');
});

test('a long silence the Master does not have fails, and a short one is not a fault', needs, () => {
  const longa = prova(render('silencio-longo.mp4', '-af', "volume=enable='between(t,1,5)':volume=0"));
  assert.deepEqual(failed(longa), ['silence']);
  assert.match(byCheck(longa).silence.message, /^is silent at 1(\.\d+)?–5(\.\d+)? s/);
  const curta = prova(render('silencio-curto.mp4', '-af', "volume=enable='between(t,2,4)':volume=0"));
  assert.equal(byCheck(curta).silence.status, 'passed');
});

test('a render whose sound clips fails on clipping, with the peak it reached', needs, () => {
  const out = prova(render('estourada.mp4', '-af', 'volume=20dB,aformat=sample_fmts=s16'));
  assert.ok(failed(out).includes('clipping'), JSON.stringify(out.checks));
  assert.match(byCheck(out).clipping.message, /full scale/);
  assert.ok(byCheck(out).clipping.picoDeAmostra > 0);
});

test('a render at her loudness, true peak below full scale and no long silence passes the audio checks, with the numbers', needs, () => {
  const out = prova(render('audio-bom.mp4'));
  const { loudness, clipping, silence } = byCheck(out);
  assert.deepEqual([loudness.status, clipping.status, silence.status], ['passed', 'passed', 'passed']);
  assert.ok(loudness.loudnessIntegrado < -15 && loudness.loudnessIntegrado > -30, loudness.loudnessIntegrado);
  assert.equal(typeof clipping.truePeak, 'number');
  assert.ok(clipping.truePeak < 0, clipping.truePeak);
  assert.equal(out.medidas.render.loudnessIntegrado, loudness.loudnessIntegrado);
});

const pngSize = (file) => {
  const header = fs.readFileSync(file).subarray(0, 24);
  assert.equal(header.subarray(1, 4).toString(), 'PNG');
  return [header.readUInt32BE(16), header.readUInt32BE(20)];
};

test('one frame per Plano scene is extracted at viewing size and gathered in a contact sheet', needs, () => {
  const out = prova(render('com-quadros.mp4'));
  const { frames } = byCheck(out);
  assert.equal(frames.status, 'passed', JSON.stringify(frames));
  assert.deepEqual(frames.quadros.map((quadro) => quadro.cena), [1, 2, 3]);
  assert.deepEqual(frames.quadros.map((quadro) => quadro.tempo), [1, 3, 5]);
  assert.deepEqual(frames.quadros.map((quadro) => quadro.visual), SCENES.map((scene) => scene.visual));
  for (const quadro of frames.quadros) assert.deepEqual(pngSize(path.join(videoDir, quadro.arquivo)), [540, 960]);
  assert.match(frames.folhaDeContato, /^revisao\/v01\/prova\/com-quadros\.mp4\/folha-de-contato\.png$/);
  const [sheetWidth, sheetHeight] = pngSize(path.join(videoDir, frames.folhaDeContato));
  assert.ok(sheetWidth > 3 * 100 && sheetHeight > 200, `${sheetWidth}x${sheetHeight}`);
});

test('a render that lost a scene (its stretch is black) fails on frames, naming the scene', needs, () => {
  const out = prova(render('sem-cena.mp4', '-vf', "drawbox=c=black:t=fill:enable='between(t,2,4)'"));
  assert.deepEqual(failed(out), ['frames']);
  assert.match(byCheck(out).frames.message, /^scene 2 \(A vitrine da loja, at 3 s\) is a blank frame$/);
});

test('a render that ends before a scene begins fails on frames, naming the scene it never reaches', needs, () => {
  const out = prova(render('curta.mp4', '-t', '4.2'));
  assert.ok(failed(out).includes('frames'));
  assert.match(byCheck(out).frames.message, /^scene 3 \(O cartão com a oferta, at 5 s\) is after the render ends \(4\.2\d* s\)$/);
});

test('a render whose speech matches the Master transcript passes, with the render transcript kept beside the Pacote', needs, () => {
  const out = prova(render('fala-boa.mp4'));
  const { speech } = byCheck(out);
  assert.equal(speech.status, 'passed', JSON.stringify(speech));
  assert.equal(speech.taxaDeErro, 0);
  assert.equal(speech.palavrasDoMaster, 21);
  assert.equal(speech.palavrasDoRender, 21);
  const heard = JSON.parse(fs.readFileSync(path.join(videoDir, 'revisao', 'v01', 'prova', 'fala-boa.mp4', 'transcricao', 'palavras.json'), 'utf8'));
  assert.equal(heard.length, 21);
});

test('a render that skips a stretch of her speech fails on speech, naming the words it lost and where', needs, () => {
  const out = prova(render('pulada.mp4', '-af', "volume=enable='between(t,2,4)':volume=0"));
  assert.deepEqual(failed(out), ['speech']);
  const { speech } = byCheck(out);
  assert.match(speech.message, /^skips "dicas rápidas para vender mais todos os" \(7 words, from 2 s of the Master\)$/);
  assert.deepEqual(speech.omitidas, [{ texto: 'dicas rápidas para vender mais todos os', palavras: 7, inicio: 2 }]);
  assert.equal(speech.taxaDeErro, 0.333);
});

test('a render whose words differ from the Master by more than a tenth fails; one stray word is noise', needs, () => {
  const ruidosa = byCheck(prova(render('ruidosa.mp4'))).speech;
  assert.equal(ruidosa.status, 'passed', JSON.stringify(ruidosa));
  assert.equal(ruidosa.taxaDeErro, 0.048);
  const trocada = prova(render('trocada.mp4'));
  assert.deepEqual(failed(trocada), ['speech']);
  assert.match(byCheck(trocada).speech.message, /^the speech differs from the Master transcript in 33% of its words \(10% at most\)$/);
});

test('a faithful render passes every check, and the Pacote written beside it says so for the render it was made on', needs, () => {
  const out = prova(render('boa.mp4'));
  assert.equal(out.veredito, 'aprovado', JSON.stringify(out.problemas));
  assert.equal(out.passed, true);
  assert.deepEqual(out.checks.map((entry) => [entry.check, entry.status]), [
    ['loudness', 'passed'], ['clipping', 'passed'], ['silence', 'passed'], ['frames', 'passed'], ['speech', 'passed'],
  ]);
  assert.deepEqual([out.problemas, out.inconclusivos], [[], []]);
  assert.equal(out.pacote, 'revisao/v01/prova/boa.mp4/pacote.json');
  const pacote = JSON.parse(fs.readFileSync(path.join(videoDir, out.pacote), 'utf8'));
  assert.equal(pacote.veredito, 'aprovado');
  assert.equal(pacote.render, 'revisao/v01/boa.mp4');
  assert.equal(pacote.sha256, crypto.createHash('sha256').update(fs.readFileSync(path.join(videoDir, 'revisao', 'v01', 'boa.mp4'))).digest('hex'));
  assert.equal(pacote.folhaDeContato, out.folhaDeContato);
});

test('a check that cannot run is inconclusive and never passed: no speech model, no Python, no ffmpeg', needs, () => {
  const relativo = render('sem-ferramentas.mp4');
  const statuses = (out) => Object.fromEntries(out.checks.map((entry) => [entry.check, entry.status]));

  const noPython = prova(relativo, { pythonPath: '' });
  assert.deepEqual(statuses(noPython), { loudness: 'passed', clipping: 'passed', silence: 'passed', frames: 'passed', speech: 'inconclusive' });
  assert.deepEqual([noPython.veredito, noPython.passed], ['inconclusivo', false]);
  assert.deepEqual(noPython.inconclusivos.map((entry) => entry.check), ['speech']);

  const noModel = prova(relativo, { pythonPath: pythonWithoutModel });
  assert.equal(byCheck(noModel).speech.status, 'inconclusive');
  assert.match(byCheck(noModel).speech.message, /speech-model-missing.*model not prepared/);

  const noFfmpeg = prova(relativo, { ffmpegPath: '' });
  assert.deepEqual(statuses(noFfmpeg), { loudness: 'inconclusive', clipping: 'inconclusive', silence: 'inconclusive', frames: 'inconclusive', speech: 'passed' });

  const nothing = prova(relativo, { ffmpegPath: '', ffprobePath: path.join(root, 'não existe'), pythonPath: path.join(root, 'não existe') });
  assert.ok(Object.values(statuses(nothing)).every((status) => status === 'inconclusive'), JSON.stringify(statuses(nothing)));
  assert.equal(nothing.passed, false);
  assert.equal(nothing.checks.length, 5);
});

test('a Vídeo with no Plano or no Master transcript leaves frames and speech inconclusive; the Master’s own silence is not a fault', needs, () => {
  const gravacao = path.join(root, 'gravação com pausa.mp4');
  gravar(gravacao, '-af', "volume=enable='between(t,1,4.5)':volume=0");
  const { dir, video } = estudioCom(gravacao, spoken(SPEECH, SECONDS));
  fs.rmSync(path.join(video, 'plano.json'));
  fs.rmSync(path.join(video, 'transcricao', 'palavras.json'));
  const out = prova(renderIn(video, 'com-pausa.mp4'), { dir });
  assert.equal(byCheck(out).silence.status, 'passed', JSON.stringify(byCheck(out).silence));
  assert.equal(byCheck(out).frames.status, 'inconclusive');
  assert.match(byCheck(out).frames.message, /no Plano/);
  assert.equal(byCheck(out).speech.status, 'inconclusive');
  assert.match(byCheck(out).speech.message, /no usable transcript/);
  const mudaAlemDaPausa = prova(renderIn(video, 'mais-muda.mp4', '-af', "volume=enable='between(t,0,6)':volume=0"), { dir });
  assert.equal(byCheck(mudaAlemDaPausa).silence.status, 'failed');
});

test('the Prova of a Narrado Vídeo measures what needs no Master and leaves its speech to the approved script', needs, () => {
  const dir = canalAprovado();
  assert.equal(run('novo-video', dir, 'Minutos Finais', 'Pompeia').out.created, true);
  const video = path.join(dir, 'projetos', 'Minutos Finais', 'videos', 'Pompeia');
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
  gravar(path.join(video, 'revisao', 'v01', 'narrado.mp4'));
  const out = run('prova', dir, 'Minutos Finais', 'Pompeia', 'revisao/v01/narrado.mp4', tools.ffmpeg, tools.ffprobe, python, modelos()).out;
  assert.deepEqual(out.checks.map((entry) => [entry.check, entry.status]), [
    ['loudness', 'passed'], ['clipping', 'passed'], ['silence', 'passed'], ['frames', 'inconclusive'], ['speech', 'inconclusive'],
  ]);
  assert.match(byCheck(out).speech.message, /approved script/);
});

test('a render that is missing, outside the Vídeo, unreadable, or of an unknown Vídeo is refused with no Pacote written', needs, () => {
  const refusal = (...args) => run('prova', estudio, ...args).out;
  assert.equal(refusal(PROJETO, VIDEO, 'revisao/v01/não existe.mp4', tools.ffmpeg, tools.ffprobe, python, modelos()).reason, 'no-render');
  assert.equal(refusal(PROJETO, VIDEO, '../../../../estudio.json', tools.ffmpeg, tools.ffprobe, python, modelos()).reason, 'render-outside-video');
  fs.writeFileSync(path.join(videoDir, 'revisao', 'v01', 'quebrada.mp4'), 'not a video');
  const broken = refusal(PROJETO, VIDEO, 'revisao/v01/quebrada.mp4', tools.ffmpeg, tools.ffprobe, python, modelos());
  assert.deepEqual([broken.passed, broken.reason], [false, 'probe-failed']);
  assert.equal(fs.existsSync(path.join(videoDir, 'revisao', 'v01', 'prova', 'quebrada.mp4')), false);
  assert.equal(refusal(PROJETO, 'Outro', 'revisao/v01/boa.mp4', tools.ffmpeg, tools.ffprobe, python, modelos()).reason, 'unknown-video');
});

function versaoParaAbrir() {
  const { dir, video } = estudioCom(mestre, spoken(SPEECH, SECONDS));
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, '{"nivel": 1, "status": "Construção"}').out.recorded, true);
  const { out } = run('nova-versao', dir, PROJETO, VIDEO);
  fs.writeFileSync(path.join(out.pasta, '01-abertura.png'), 'still');
  const aprovado = { veredito: 'aprovado', motivos: [] };
  const vereditos = { 'qc-tecnico': aprovado, 'guardiao-da-marca': aprovado, 'revisor-de-plataforma': aprovado };
  assert.equal(run('qc-interno', dir, PROJETO, VIDEO, JSON.stringify({ vereditos, custo: { tokens: 0, segundos: 0 } })).out.recorded, true);
  return { dir, video };
}

const abrirRevisao = (dir) => run('abrir-revisao', dir, PROJETO, VIDEO).out;
const statusOf = (dir) => run('estado', dir).out.projetos[0].videos[0].status;

test('her review is refused until the render has a Pacote de provas, and nothing changes', needs, () => {
  const { dir, video } = versaoParaAbrir();
  renderIn(video, 'final.mp4');
  const out = abrirRevisao(dir);
  assert.deepEqual([out.opened, out.reason, out.versao], [false, 'no-prova', 'v01']);
  assert.deepEqual(out.renders, ['final.mp4']);
  assert.equal(statusOf(dir), 'QC interno');
  const withoutRender = versaoParaAbrir();
  assert.equal(abrirRevisao(withoutRender.dir).reason, 'no-prova');
});

test('a Pacote with a failed check blocks her review, naming the check; a render proved fine opens it', needs, () => {
  const { dir, video } = versaoParaAbrir();
  const broken = renderIn(video, 'final.mp4', '-af', 'volume=0');
  assert.equal(prova(broken, { dir }).veredito, 'reprovado');
  const blocked = abrirRevisao(dir);
  assert.deepEqual([blocked.opened, blocked.reason], [false, 'prova-failed']);
  assert.deepEqual(blocked.problemas.map(({ render, check }) => [render, check]), [['final.mp4', 'loudness'], ['final.mp4', 'silence']]);
  assert.equal(statusOf(dir), 'QC interno');

  assert.equal(prova(renderIn(video, 'final.mp4'), { dir }).veredito, 'aprovado');
  const opened = abrirRevisao(dir);
  assert.equal(opened.opened, true, JSON.stringify(opened));
  assert.deepEqual(opened.provasInconclusivas, []);
  assert.equal(statusOf(dir), 'Revisão');
});

test('a render changed after its Prova is not proved: the old Pacote no longer opens her review', needs, () => {
  const { dir, video } = versaoParaAbrir();
  assert.equal(prova(renderIn(video, 'final.mp4'), { dir }).veredito, 'aprovado');
  renderIn(video, 'final.mp4', '-af', 'volume=0');
  const out = abrirRevisao(dir);
  assert.deepEqual([out.opened, out.reason, out.renders], [false, 'prova-stale', ['final.mp4']]);
});

test('a Pacote with an inconclusive check does not block her review, and says what could not be proved', needs, () => {
  const { dir, video } = versaoParaAbrir();
  const result = prova(renderIn(video, 'final.mp4'), { dir, pythonPath: '' });
  assert.equal(result.veredito, 'inconclusivo');
  const out = abrirRevisao(dir);
  assert.equal(out.opened, true, JSON.stringify(out));
  assert.deepEqual(out.provasInconclusivas.map(({ render, check }) => [render, check]), [['final.mp4', 'speech']]);
});
