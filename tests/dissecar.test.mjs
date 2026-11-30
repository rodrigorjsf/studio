import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addVideo, canalAprovado, canalNarrado, cleanup, cli, estudio, pluginRoot, readKit, run } from './support/narrado.mjs';

const check = spawnSync('/bin/sh', [path.join(pluginRoot, 'scripts', 'verificar.sh'), '--json', process.env.ESTUDIO_DADOS ?? '', '.'], { encoding: 'utf8' });
const { tools } = JSON.parse(check.stdout || '{"tools":{}}');
const python3 = spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
const needs = tools.ffmpeg && tools.ffprobe && python3
  ? {}
  : { skip: 'needs ffmpeg and python3 (set ESTUDIO_DADOS to an installed plugin data folder)' };

const LINK_A = 'https://referencias.example/a';
const LINK_B = 'https://referencias.example/b';
const LINK_C = 'https://referencias.example/c';
const TITLE_A = 'A TRAGÉDIA DE POMPEIA: a cidade que parou';
const SPEECH_A = 'Pompeia não foi destruída porque as pessoas eram ignorantes foi destruída porque eram humanas e a cidade parou às treze';
const SPEECH_B = 'Setembro de 1900 a cidade de Galveston parecia intocável o ponto mais alto da cidade ficava menos de três metros acima do nível do mar e tudo já fora previsto';
const CLIP_A_SECONDS = 10;
const CLIP_B_SECONDS = 12;

let root;
let sessions;
let ytdlp;
let ytdlpLog;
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

function ffmpeg(...args) {
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

function makeClip(file, grays, secondsPerShot, volume) {
  const inputs = grays.flatMap((gray) => ['-f', 'lavfi', '-i', `color=c=${gray}:s=320x180:r=25:d=${secondsPerShot}`]);
  const concat = grays.map((_, i) => `[${i}:v]`).join('');
  ffmpeg(...inputs, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${grays.length * secondsPerShot}`,
    '-filter_complex', `${concat}concat=n=${grays.length}:v=1[v];[${grays.length}:a]volume=${volume}dB[a]`,
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file);
}

before(() => {
  if (needs.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio dissecação '));
  sessions = path.join(root, 'sessões');
  fs.mkdirSync(sessions);
  const clipA = path.join(root, 'a.mp4');
  const clipB = path.join(root, 'b.mp4');
  makeClip(clipA, ['black', 'white', '0x404040', '0xC0C0C0', 'black'], 2, 0);
  makeClip(clipB, ['white', 'black', '0x808080'], 4, -6);
  fs.writeFileSync(path.join(root, 'a.json'), JSON.stringify(spoken(SPEECH_A, CLIP_A_SECONDS)));
  fs.writeFileSync(path.join(root, 'b.json'), JSON.stringify(spoken(SPEECH_B, CLIP_B_SECONDS)));
  fs.writeFileSync(path.join(root, 'a.md'), `[00:00.000] ${SPEECH_A}\n`);
  fs.writeFileSync(path.join(root, 'b.md'), `[00:00.000] ${SPEECH_B}\n`);

  ytdlpLog = path.join(root, 'ytdlp.log');
  ytdlp = script(path.join(root, 'yt-dlp'), `
printf '%s\\n' "$@" >> "${ytdlpLog}"
out=
link=
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out=$2; shift ;;
    --) link=$2; shift ;;
  esac
  shift
done
case "$link" in
  ${LINK_A}) cp "${clipA}" "\${out%.*}.mp4"; echo "${TITLE_A}" ;;
  ${LINK_B}|${LINK_C}) cp "${clipB}" "\${out%.*}.mp4"; echo "O DIA EM QUE GALVESTON SUMIU" ;;
  *) echo "ERROR: Unsupported URL: $link" >&2; exit 1 ;;
esac`);

  const transcriber = (afterTranscriber) => `
case "$1" in
  *transcrever.py)
    out=$3
    mkdir -p "$out"
    case "$2" in
      */ref-1/*) cp "${root}/a.json" "$out/palavras.json"; cp "${root}/a.md" "$out/transcript.md" ;;
      *) cp "${root}/b.json" "$out/palavras.json"; cp "${root}/b.md" "$out/transcript.md" ;;
    esac
    ${afterTranscriber} ;;
  *) exec "${python3}" "$@" ;;
esac`;
  python = script(path.join(root, 'python'), transcriber('echo \'{"palavras": 0}\''));
  pythonWithoutModel = script(path.join(root, 'python-without-model'), `
case "$1" in
  *transcrever.py) echo "model not prepared" >&2; exit 3 ;;
  *) exec "${python3}" "$@" ;;
esac`);
});

after(() => {
  cleanup();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function runWithSessions(...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, TMPDIR: sessions } });
  assert.equal(r.stderr, '', `stderr: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const dissecar = (dir, projeto, request, { withPython = python } = {}) => runWithSessions(
  'dissecar', dir, projeto, JSON.stringify(request), tools.ffmpeg, tools.ffprobe, withPython, ytdlp, path.join(root, 'modelos'));
const concluir = (dir, projeto, request) => runWithSessions('concluir-dissecacao', dir, projeto, JSON.stringify(request));
const sessionFolders = () => fs.readdirSync(sessions).filter((name) => name.startsWith('estudio-dissecacao-'));
const logged = () => (fs.existsSync(ytdlpLog) ? fs.readFileSync(ytdlpLog, 'utf8').split('\n') : []);

function filesHolding(folder, needle) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) return filesHolding(file, needle);
    return fs.readFileSync(file).toString('latin1').includes(Buffer.from(needle).toString('latin1')) ? [file] : [];
  });
}

const leituraA = { link: LINK_A, aberturaSeg: 4, teseSeg: 5, rehooks: [3, 6, 9], mixDeAtivos: [{ ativo: 'clipes de IA', parte: 0.6 }, { ativo: 'fotos de arquivo', parte: 0.4 }] };
const leituraB = { link: LINK_B, aberturaSeg: 6, teseSeg: 7, rehooks: [2, 6], mixDeAtivos: [{ ativo: 'clipes de IA', parte: 0.2 }, { ativo: 'cartões de texto', parte: 0.8 }] };
const ARCO = ['abertura com data e tese', 'o lugar antes do desastre', 'avisos ignorados', 'o evento hora a hora', 'fecho que volta à abertura'];
const FORMULA = 'A TRAGÉDIA DE <LUGAR>: <consequência em uma linha>';
const closing = (sessao, extra = {}) => ({ sessao, leituras: [leituraA, leituraB], arco: ARCO, formulaDoTitulo: FORMULA, ...extra });

test('two reference links are measured, judged and averaged into the channel template, and nothing of them stays', needs, () => {
  const dir = canalNarrado();
  const before = readKit(dir, 'Minutos Finais');

  const first = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  assert.equal(first.measured, true);
  assert.equal(first.projeto, 'Minutos Finais');
  assert.match(first.sessao, /^estudio-dissecacao-/);
  const referenceA = first.referencia;
  assert.equal(referenceA.link, LINK_A);
  assert.equal(referenceA.titulo, TITLE_A);
  assert.equal(referenceA.medidas.duracaoMin, 0.17);
  assert.equal(referenceA.medidas.palavras, 20);
  assert.equal(referenceA.medidas.palavrasPorMinuto, 120);
  assert.equal(referenceA.medidas.cortes, 4);
  assert.equal(referenceA.medidas.planosPorMinuto, 30);
  assert.ok(Math.abs(referenceA.medidas.loudnessLufs - -18.8) < 0.5, `loudness ${referenceA.medidas.loudnessLufs}`);
  assert.ok(fs.readFileSync(referenceA.leitura.transcricao, 'utf8').includes('Pompeia'));
  assert.ok(referenceA.leitura.quadros.length >= 2);
  for (const quadro of referenceA.leitura.quadros) assert.ok(fs.statSync(quadro.arquivo).isFile());
  const sessionFolder = path.join(sessions, first.sessao);
  const downloaded = fs.readdirSync(path.join(sessionFolder, 'ref-1')).filter((name) => name.startsWith('video.'));
  assert.deepEqual(downloaded, [], 'the downloaded video is gone as soon as it is measured');

  const second = dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao: first.sessao });
  assert.equal(second.measured, true);
  assert.equal(second.sessao, first.sessao);
  const referenceB = second.referencia;
  assert.equal(referenceB.medidas.duracaoMin, 0.2);
  assert.equal(referenceB.medidas.palavrasPorMinuto, 150);
  assert.equal(referenceB.medidas.planosPorMinuto, 15);
  assert.ok(Math.abs(referenceB.medidas.loudnessLufs - -24.8) < 0.5, `loudness ${referenceB.medidas.loudnessLufs}`);

  const done = concluir(dir, 'Minutos Finais', closing(first.sessao));
  assert.equal(done.dissected, true);
  assert.equal(done.projeto, 'Minutos Finais');
  const { template } = readKit(dir, 'Minutos Finais').canal;
  assert.equal(template.duracaoMin, 0.18);
  assert.equal(template.palavrasPorMinuto, 135);
  assert.equal(template.aberturaSeg, 5);
  assert.equal(template.teseSeg, 6);
  assert.equal(template.rehookMin, 0.06);
  assert.deepEqual(template.arco, ARCO);
  assert.equal(template.planosPorMinuto, 22.5);
  assert.deepEqual(template.mixDeAtivos, [
    { ativo: 'clipes de IA', parte: 0.4 },
    { ativo: 'fotos de arquivo', parte: 0.2 },
    { ativo: 'cartões de texto', parte: 0.4 },
  ]);
  assert.ok(Math.abs(template.loudnessLufs - -21.8) < 0.5, `loudness ${template.loudnessLufs}`);
  assert.equal(template.formulaDoTitulo, FORMULA);

  const kit = readKit(dir, 'Minutos Finais');
  assert.equal(kit.aprovadoEm, null);
  assert.deepEqual({ ...kit.canal, template: before.canal.template }, before.canal);
  assert.deepEqual(sessionFolders(), []);
  assert.deepEqual(fs.readdirSync(sessions), []);
  for (const trace of [TITLE_A, 'ignorantes', 'Galveston', 'GALVESTON SUMIU']) {
    assert.deepEqual(filesHolding(dir, trace), [], `${trace} was kept in the Estúdio`);
  }
});

test('only the pasted link is downloaded: one video, never a playlist, the address after the option terminator', needs, () => {
  const dir = canalNarrado();
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  const args = logged().filter(Boolean);
  assert.ok(args.includes('--no-playlist'));
  assert.deepEqual(args.slice(-2), ['--', LINK_A]);
  assert.equal(concluir(dir, 'Minutos Finais', { sessao, desistir: true }).discarded, true);
});

test('a Gravado Projeto, an unknown Projeto and a link that is not a web address are refused before anything is downloaded', needs, () => {
  const gravado = estudio();
  assert.equal(run('novo-projeto', gravado, 'Minha Empresa', 'gravado').out.created, true);
  const dir = canalNarrado();
  const before = logged().length;

  assert.deepEqual(dissecar(gravado, 'Minha Empresa', { link: LINK_A }), { measured: false, reason: 'not-narrado', projeto: 'Minha Empresa', tipo: 'gravado' });
  assert.deepEqual(dissecar(dir, 'Outro Canal', { link: LINK_A }), { measured: false, reason: 'unknown-projeto' });
  for (const link of ['http://referencias.example/a', 'file:///etc/passwd', '--output=/tmp/x', 'https://referencias.example/a b', 42]) {
    assert.equal(dissecar(dir, 'Minutos Finais', { link }).reason, 'invalid-link', String(link));
  }
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_A, idioma: 'português' }).reason, 'invalid-request');
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_A, extra: 1 }).reason, 'invalid-request');
  assert.equal(logged().length, before, 'yt-dlp was never started');
  assert.deepEqual(sessionFolders(), []);
});

test('a link the downloader cannot fetch leaves no session behind, and a session that already holds a reference stays', needs, () => {
  const dir = canalNarrado();
  const refused = dissecar(dir, 'Minutos Finais', { link: 'https://referencias.example/inexistente' });
  assert.equal(refused.measured, false);
  assert.equal(refused.reason, 'download-failed');
  assert.match(refused.message, /Unsupported URL/);
  assert.deepEqual(sessionFolders(), []);

  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  const second = dissecar(dir, 'Minutos Finais', { link: 'https://referencias.example/inexistente', sessao });
  assert.equal(second.reason, 'download-failed');
  assert.deepEqual(sessionFolders(), [sessao]);
  assert.deepEqual(fs.readdirSync(path.join(sessions, sessao)).sort(), ['dissecacao.json', 'ref-1']);
  assert.equal(concluir(dir, 'Minutos Finais', { sessao, desistir: true }).discarded, true);
  assert.deepEqual(fs.readdirSync(sessions), []);
});

test('a speech model that is not prepared stops the dissection and leaves nothing of the reference', needs, () => {
  const dir = canalNarrado();
  const result = dissecar(dir, 'Minutos Finais', { link: LINK_A }, { withPython: pythonWithoutModel });
  assert.equal(result.measured, false);
  assert.equal(result.reason, 'speech-model-missing');
  assert.deepEqual(fs.readdirSync(sessions), []);
});

test('the same link twice, an unknown session and a fourth reference are refused', needs, () => {
  const dir = canalNarrado();
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_A, sessao }).reason, 'duplicate-link');
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao: 'estudio-dissecacao-zzzzzz' }).reason, 'unknown-session');
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao: '../../etc' }).reason, 'unknown-session');
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao }).referenciasNaSessao, 2);
  assert.equal(dissecar(dir, 'Minutos Finais', { link: LINK_C, sessao }).referenciasNaSessao, 3);
  assert.equal(dissecar(dir, 'Minutos Finais', { link: 'https://referencias.example/d', sessao }).reason, 'too-many-references');
  assert.equal(concluir(dir, 'Minutos Finais', { sessao, desistir: true }).discarded, true);
});

test('a template needs two references, one reading for each, and every judged number inside its video', needs, () => {
  const dir = canalNarrado();
  const before = readKit(dir, 'Minutos Finais');
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  assert.equal(concluir(dir, 'Minutos Finais', { ...closing(sessao), leituras: [leituraA] }).reason, 'too-few-references');
  dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao });

  const refusals = [
    [{ leituras: [leituraA] }, 'invalid-leituras'],
    [{ leituras: [leituraA, leituraA] }, 'invalid-leituras'],
    [{ leituras: [leituraA, { ...leituraB, aberturaSeg: 13 }] }, 'invalid-leituras'],
    [{ leituras: [leituraA, { ...leituraB, teseSeg: 0 }] }, 'invalid-leituras'],
    [{ leituras: [leituraA, { ...leituraB, rehooks: [6, 2] }] }, 'invalid-leituras'],
    [{ leituras: [{ ...leituraA, rehooks: [3, 11] }, leituraB] }, 'invalid-leituras'],
    [{ leituras: [leituraA, { ...leituraB, mixDeAtivos: [{ ativo: 'clipes de IA', parte: 0.5 }] }] }, 'invalid-leituras'],
    [{ leituras: [leituraA, { ...leituraB, mixDeAtivos: [{ ativo: 'clipes de IA', parte: 0.5 }, { ativo: 'Clipes de IA', parte: 0.5 }] }] }, 'invalid-leituras'],
    [{ arco: [] }, 'invalid-arco'],
    [{ arco: ['x'.repeat(121)] }, 'invalid-arco'],
    [{ formulaDoTitulo: '' }, 'invalid-formula'],
  ];
  for (const [change, reason] of refusals) {
    const refused = concluir(dir, 'Minutos Finais', closing(sessao, change));
    assert.equal(refused.dissected, false);
    assert.equal(refused.reason, reason, JSON.stringify(change));
  }
  assert.deepEqual(readKit(dir, 'Minutos Finais'), before, 'a refused reading changes nothing in the Kit');
  assert.deepEqual(sessionFolders(), [sessao], 'the references wait for a corrected reading');
  assert.equal(concluir(dir, 'Minutos Finais', closing(sessao)).dissected, true);
  assert.deepEqual(sessionFolders(), []);
});

test('an arc beat or a title formula that repeats a stretch of a reference transcript is refused, one in the persona\'s own words is kept', needs, () => {
  const dir = canalNarrado();
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao });

  const copiedBeat = concluir(dir, 'Minutos Finais', closing(sessao, { arco: [ARCO[0], 'Pompeia NÃO foi destruída, porque as pessoas eram assim'] }));
  assert.equal(copiedBeat.reason, 'quotes-reference');
  assert.match(copiedBeat.message, /pompeia nao foi destruida|Pompeia NÃO foi destruída/i);
  const copiedFormula = concluir(dir, 'Minutos Finais', closing(sessao, { formulaDoTitulo: 'o ponto mais alto da cidade ficava <X>' }));
  assert.equal(copiedFormula.reason, 'quotes-reference');
  const fiveWords = concluir(dir, 'Minutos Finais', closing(sessao, { arco: ['ponto mais alto da cidade'] }));
  assert.equal(fiveWords.dissected, true);
  assert.equal(filesHolding(dir, 'ponto mais alto').length, 1, 'only the five words of the beat are in the Kit');
});

test('giving up discards the references, and a session that is not the Projeto\'s cannot be closed', needs, () => {
  const dir = canalNarrado();
  const other = canalNarrado('Outro Canal');
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  assert.equal(concluir(other, 'Outro Canal', { sessao, desistir: true }).reason, 'unknown-session');
  assert.deepEqual(sessionFolders(), [sessao]);
  assert.deepEqual(concluir(dir, 'Minutos Finais', { sessao, desistir: true }), { dissected: false, reason: 'given-up', projeto: 'Minutos Finais', discarded: true });
  assert.deepEqual(fs.readdirSync(sessions), []);
});

test('giving up still erases the references when the Kit has become unusable meanwhile', needs, () => {
  const dir = canalNarrado();
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  fs.writeFileSync(path.join(dir, 'projetos', 'Minutos Finais', 'kit.json'), '{}');
  assert.equal(concluir(dir, 'Minutos Finais', closing(sessao)).reason, 'kit-unusable');
  assert.equal(concluir(dir, 'Minutos Finais', { sessao, desistir: true }).discarded, true);
  assert.deepEqual(fs.readdirSync(sessions), []);
});

test('on an approved Kit the template is a Kit edit: it is stamped again and a Vídeo already started keeps its Kit', needs, () => {
  const dir = canalAprovado();
  addVideo(dir, 'Minutos Finais', 'Pompeia', 'Roteiro');
  const approvedBefore = readKit(dir, 'Minutos Finais').aprovadoEm;
  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  dissecar(dir, 'Minutos Finais', { link: LINK_B, sessao });

  const done = concluir(dir, 'Minutos Finais', closing(sessao));
  assert.equal(done.dissected, true);
  assert.deepEqual(done.videosKeepingTheirKit, ['Pompeia']);
  assert.ok(done.aprovadoEm > approvedBefore);
  assert.equal(readKit(dir, 'Minutos Finais').canal.template.palavrasPorMinuto, 135);
  assert.equal(readKit(dir, 'Minutos Finais').aprovadoEm, done.aprovadoEm);
  assert.equal(readKit(dir, 'Minutos Finais', 'Pompeia').canal.template.palavrasPorMinuto, null);
});

test('a session left behind for more than a day is swept by the next dissection, and only one of ours', needs, () => {
  const dir = canalNarrado();
  const staleSession = path.join(sessions, 'estudio-dissecacao-abc123');
  fs.mkdirSync(path.join(staleSession, 'ref-1'), { recursive: true });
  fs.writeFileSync(path.join(staleSession, 'dissecacao.json'), '{"projeto":"Minutos Finais","referencias":[]}');
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  fs.utimesSync(path.join(staleSession, 'dissecacao.json'), twoDaysAgo, twoDaysAgo);
  const recentSession = path.join(sessions, 'estudio-dissecacao-def456');
  fs.mkdirSync(recentSession);
  fs.writeFileSync(path.join(recentSession, 'dissecacao.json'), '{"projeto":"Minutos Finais","referencias":[]}');
  const foreign = path.join(sessions, 'outra-pasta');
  fs.mkdirSync(foreign);
  fs.utimesSync(foreign, twoDaysAgo, twoDaysAgo);

  const { sessao } = dissecar(dir, 'Minutos Finais', { link: LINK_A });
  assert.deepEqual(fs.readdirSync(sessions).sort(), ['estudio-dissecacao-def456', 'outra-pasta', sessao].sort());
  assert.equal(concluir(dir, 'Minutos Finais', { sessao, desistir: true }).discarded, true);
  fs.rmSync(recentSession, { recursive: true });
  fs.rmSync(foreign, { recursive: true });
});

const grillingSkill = fs.readFileSync(path.join(pluginRoot, 'skills', 'novo-projeto', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
const templateStep = grillingSkill.split("### The channel's template (Narrado only)\n")[1]?.split('\n### ')[0] ?? '';

test('the Projeto Grilling describes the template step with the commands the CLI offers and the readings it validates', () => {
  const usage = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  const commands = JSON.parse(usage.stdout).error;
  for (const command of ['dissecar', 'concluir-dissecacao']) {
    assert.ok(commands.includes(`${command} "<folder>" "<projeto>"`), `${command} is a CLI command`);
    assert.ok(templateStep.includes(`estudio.mjs" ${command} "."`), `the Grilling runs ${command}`);
  }
  const closingCall = templateStep.match(/concluir-dissecacao "\." "<projeto>" '(\{.+\})'/)?.[1];
  const example = JSON.parse(closingCall);
  assert.deepEqual(Object.keys(example).sort(), Object.keys(closing('x')).sort());
  assert.deepEqual(Object.keys(example.leituras[0]).sort(), Object.keys(leituraA).sort());
  assert.match(templateStep, /Offer "decide você" and "pular por enquanto"/);
  assert.match(templateStep, /deleted|apaga/);
});

test('the Kit schema reference sends the template to the Grilling step that fills it', () => {
  const reference = fs.readFileSync(path.join(pluginRoot, 'skills', 'novo-projeto', 'references', 'kit-schema.md'), 'utf8');
  assert.ok(reference.includes('#the-channels-template-narrado-only'));
});
