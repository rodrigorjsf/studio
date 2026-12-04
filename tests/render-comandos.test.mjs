import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addVideo, cleanup, cli, estudio, gravadoAprovado, run, runWithEnv,
} from './support/narrado.mjs';
import { PROJETO as CANAL, VIDEO as LONGO, videoComRender, videoPlanejando } from './support/construcao.mjs';
import { SHORT, curtoEmConstrucao } from './support/curto.mjs';
import { installRemotionCliStandIn, installRemotionStandIn, needsShebangScripts } from './support/remotion-stand-in.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const COMPOSICAO = 'minha-empresa-dica-rapida';
const REMOTION = '"node_modules/@remotion/cli/remotion-cli.js"';

function gravadoComRemotion({ behaviour = 'opens', kit } = {}) {
  const dir = estudio();
  installRemotionStandIn(dir, { behaviour });
  gravadoAprovado(dir, PROJETO);
  if (kit) assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify(kit)).out.edited, true);
  addVideo(dir, PROJETO, VIDEO, 'Construção');
  return { dir, video: path.join(dir, 'projetos', PROJETO, 'videos', VIDEO) };
}

function comandos(dir, request, { processadores = '12', projeto = PROJETO, video = VIDEO } = {}) {
  return runWithEnv({ ESTUDIO_PROCESSADORES: processadores }, 'comandos-de-render', dir, projeto, video, JSON.stringify(request)).out;
}

const renderCommand = (dir, composition, output, ...flags) => `cd "${dir}" && "${process.execPath}" ${REMOTION} render src/index.ts ${composition} "${output}" ${flags.join(' ')}`;
const registrarRender = (dir, versao) => `"${process.execPath}" "${cli}" registrar-render "${dir}" "${PROJETO}" "${VIDEO}" "${versao}" "${COMPOSICAO}"`;

test('the full render of a Gravado version carries the encoder this computer opens, the bitrate and the concurrency of its processor', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion({ behaviour: 'opens' });
  const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' });
  assert.equal(answer.answered, true, JSON.stringify(answer));
  assert.deepEqual(answer.versao, {
    formato: '9:16',
    arquivo: 'revisao/v01/Dica rápida 9x16.mp4',
    comando: `${renderCommand(dir, COMPOSICAO, path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4'), '--codec=h264', '--rspack', '--hardware-acceleration=if-possible', '--video-bitrate=8M', '--concurrency=3')} && ${registrarRender(dir, 'v01')}`,
  });
});

test('on a computer where NVENC does not open, every render command says the hardware acceleration is disabled', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion({ behaviour: 'fails' });
  const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' });
  assert.equal(answer.aceleracao.flag, '--hardware-acceleration=disable');
  assert.equal(answer.aceleracao.motivo, 'nvenc-did-not-open');
  assert.equal(answer.versao.comando, `${renderCommand(dir, COMPOSICAO, path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4'), '--codec=h264', '--rspack', '--hardware-acceleration=disable', '--video-bitrate=8M', '--concurrency=3')} && ${registrarRender(dir, 'v01')}`);
});

for (const [processors, concurrency] of [['2', 2], ['4', 2], ['12', 3], ['32', 4]]) {
  test(`a computer with ${processors} logical processors renders with --concurrency=${concurrency}`, needsShebangScripts, () => {
    const { dir } = gravadoComRemotion();
    const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' }, { processadores: processors });
    assert.equal(answer.concorrencia, concurrency);
    assert.ok(answer.versao.comando.includes(` --concurrency=${concurrency} && `), answer.versao.comando);
  });
}

test('without a processor count of its own, the concurrency stays within the rule\'s bounds for this computer', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const answer = run('comandos-de-render', dir, PROJETO, VIDEO, JSON.stringify({ composicao: COMPOSICAO, versao: 'v01' })).out;
  assert.ok([2, 3, 4].includes(answer.concorrencia), JSON.stringify(answer));
});

const FORMATS_OF_THE_KIT = { entregaveis: { formatos: ['9:16', '16:9', '1:1'], overlays: true } };

test('the Entrega answers one render per Formato the Kit lists, each with the same flags, and the overlay the Kit asks for', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion({ kit: FORMATS_OF_THE_KIT });
  const answer = comandos(dir, { composicao: COMPOSICAO, entrega: true });
  const flags = ['--rspack', '--hardware-acceleration=if-possible', '--video-bitrate=8M', '--concurrency=3'];
  const output = (name) => path.join(video, 'entrega', name);
  assert.deepEqual(answer.entrega, [
    { formato: '9:16', arquivo: 'entrega/Dica rápida 9x16.mp4', comando: renderCommand(dir, COMPOSICAO, output('Dica rápida 9x16.mp4'), '--codec=h264', ...flags) },
    { formato: '16:9', arquivo: 'entrega/Dica rápida 16x9.mp4', comando: renderCommand(dir, COMPOSICAO, output('Dica rápida 16x9.mp4'), '--props=\'{"formato":"16:9"}\'', '--codec=h264', ...flags) },
    { formato: '1:1', arquivo: 'entrega/Dica rápida 1x1.mp4', comando: renderCommand(dir, COMPOSICAO, output('Dica rápida 1x1.mp4'), '--props=\'{"formato":"1:1"}\'', '--codec=h264', ...flags) },
  ]);
  assert.deepEqual(answer.sobreposicao, {
    arquivo: 'entrega/Dica rápida sobreposição.mov',
    comando: renderCommand(dir, COMPOSICAO, output('Dica rápida sobreposição.mov'), '--props=\'{"sobreposicao":true}\'', '--codec=prores', '--prores-profile=4444', '--pixel-format=yuva444p10le', '--image-format=png', '--muted', ...flags),
  });
});

test('a Kit that lists only its own Formato and no overlay answers one render and no overlay', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const answer = comandos(dir, { composicao: COMPOSICAO, entrega: true });
  assert.deepEqual(answer.entrega.map(({ formato }) => formato), ['9:16']);
  assert.equal('sobreposicao' in answer, false);
});

test('a Formato or an overlay she asked for this Vídeo only is added to what the Kit lists', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const answer = comandos(dir, { composicao: COMPOSICAO, entrega: { formatos: ['16:9'], sobreposicao: true } });
  assert.deepEqual(answer.entrega.map(({ formato }) => formato), ['9:16', '16:9']);
  assert.equal(answer.sobreposicao.arquivo, 'entrega/Dica rápida sobreposição.mov');
});

test('a still of a Gravado composition is answered with its frame and the bundler, and none of the render flags', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion();
  const answer = comandos(dir, { composicao: COMPOSICAO, quadros: [{ arquivo: 'revisao/v01/01-abertura.png', quadro: 45 }] });
  assert.deepEqual(answer.quadros, [{
    arquivo: 'revisao/v01/01-abertura.png',
    comando: `cd "${dir}" && "${process.execPath}" ${REMOTION} still src/index.ts ${COMPOSICAO} "${path.join(video, 'revisao', 'v01', '01-abertura.png')}" --frame=45 --rspack`,
  }]);
  assert.equal('aceleracao' in answer, false);
});

test('a style frame names its own composition and carries its props, an apostrophe in them included', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion();
  const props = { projeto: PROJETO, video: VIDEO, formato: null, titulo: "O que ninguém te diz d'água" };
  const answer = comandos(dir, { quadros: [{ arquivo: 'quadros/A.png', quadro: 24, composicao: 'QuadroDeEstilo', props }] });
  assert.equal(answer.quadros[0].comando, `cd "${dir}" && "${process.execPath}" ${REMOTION} still src/index.ts QuadroDeEstilo "${path.join(video, 'quadros', 'A.png')}" --props='${JSON.stringify(props).replaceAll("'", "'\\''")}' --frame=24 --rspack`);
});

for (const [label, request, reason] of [
  ['a version render without the composition id', { versao: 'v01' }, 'needs-composicao'],
  ['an Entrega without the composition id', { entrega: true }, 'needs-composicao'],
  ['a still without any composition', { quadros: [{ arquivo: 'revisao/v01/a.png', quadro: 1 }] }, 'needs-composicao'],
  ['the parts of a long render', { partes: true }, 'gravado-has-no-parts'],
]) {
  test(`${label} of a Gravado Vídeo is refused as ${reason}`, needsShebangScripts, () => {
    const { dir } = gravadoComRemotion();
    const answer = comandos(dir, request);
    assert.deepEqual([answer.answered, answer.reason], [false, reason]);
    assert.ok(answer.message.length > 0, JSON.stringify(answer));
  });
}

test('an Estúdio without the Remotion dependencies is refused as no-remotion, and the message sends her to the Preparação', () => {
  const dir = estudio();
  gravadoAprovado(dir, PROJETO);
  addVideo(dir, PROJETO, VIDEO, 'Construção');
  for (const request of [{ composicao: COMPOSICAO, versao: 'v01' }, { composicao: COMPOSICAO, quadros: [{ arquivo: 'revisao/v01/a.png', quadro: 1 }] }]) {
    const answer = comandos(dir, request);
    assert.deepEqual([answer.answered, answer.reason], [false, 'no-remotion'], JSON.stringify(answer));
    assert.match(answer.message, /Preparação/);
  }
});

for (const [label, request] of [
  ['nothing asked', {}],
  ['an unknown key', { rodar: true }],
  ['a composition id that would end the shell command', { composicao: 'x; rm -rf ~', versao: 'v01' }],
  ['a version that is not a version name', { composicao: COMPOSICAO, versao: '../v01' }],
  ['a composition id that is not text', { composicao: 7, versao: 'v01' }],
  ['a still outside the Vídeo folder', { composicao: COMPOSICAO, quadros: [{ arquivo: '../fora.png', quadro: 1 }] }],
  ['a still that is not a PNG', { composicao: COMPOSICAO, quadros: [{ arquivo: 'revisao/v01/a.jpg', quadro: 1 }] }],
  ['a frame that is not a whole number', { composicao: COMPOSICAO, quadros: [{ arquivo: 'revisao/v01/a.png', quadro: 1.5 }] }],
  ['a Formato the Kit does not know', { composicao: COMPOSICAO, entrega: { formatos: ['4:3'] } }],
]) {
  test(`a request with ${label} is refused as invalid-request`, needsShebangScripts, () => {
    const { dir } = gravadoComRemotion();
    const answer = comandos(dir, request);
    assert.deepEqual([answer.answered, answer.reason], [false, 'invalid-request']);
    assert.ok(answer.message.length > 0);
  });
}

test('a Vídeo the Projeto does not have is refused as unknown-video', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' }, { video: 'Outro vídeo' });
  assert.deepEqual([answer.answered, answer.reason], [false, 'unknown-video']);
});

const FOUR_SECOND_SHOTS = [
  { tipo: 'arquivo', inicio: 0, fim: 2, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'arquivo', inicio: 2, fim: 4, visual: 'foto azul', fonte: 'wikimedia-commons', busca: 'azul', ativo: 'ativos/azul.png', gatilho: { indice: 4, palavra: 'palavra4' } },
];
const fourSecondVideo = () => videoComRender({ duracao: 4, cenas: FOUR_SECOND_SHOTS });
const propsOf = (projeto, video) => `--props='${JSON.stringify({ projeto, video, formato: null })}'`;
function planejandoComRemotion() {
  const planned = videoPlanejando();
  installRemotionCliStandIn(planned.dir);
  return planned;
}
const askNarrado = (dir, request, video = LONGO) => comandos(dir, request, { projeto: CANAL, video });
const acceleratedBy = (dir) => run('aceleracao', dir).out.flag;
const mix = (dir, video) => run('mixar-audio', dir, CANAL, video, tools.ffmpeg, tools.ffprobe).out;
const planParts = (dir, video, quadrosPorParte) => run('partes-do-render', dir, CANAL, video, tools.ffmpeg, tools.ffprobe, JSON.stringify({ quadrosPorParte })).out;

test('a long Narrado Vídeo answers one muted render per part of its part plan, in its frame range, with the same flags', needsFfmpeg, () => {
  const { dir, video } = fourSecondVideo();
  assert.equal(mix(dir, LONGO).mixed, true);
  const planned = planParts(dir, LONGO, 60);
  assert.equal(planned.partes.length, 2, JSON.stringify(planned));
  const answer = askNarrado(dir, { partes: true });
  assert.equal(answer.answered, true, JSON.stringify(answer));
  const flags = ['--rspack', acceleratedBy(dir), '--video-bitrate=8M', '--concurrency=3'];
  const partCommand = (name, frames) => `cd "${dir}" && "${process.execPath}" ${REMOTION} render src/index.ts NarradoLongo "${path.join(video, 'construcao', 'partes', name)}" ${propsOf(CANAL, LONGO)} --muted --frames=${frames} --codec=h264 ${flags.join(' ')}`;
  assert.deepEqual(answer.partes, [
    { n: 1, arquivo: 'construcao/partes/parte-01.mp4', comando: partCommand('parte-01.mp4', '0-59') },
    { n: 2, arquivo: 'construcao/partes/parte-02.mp4', comando: partCommand('parte-02.mp4', '60-119') },
  ]);
});

test('a Short answers its parts for the vertical composition', needsFfmpeg, () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir, SHORT).mixed, true);
  assert.equal(planParts(dir, SHORT, 1000).planned, true);
  const answer = askNarrado(dir, { partes: true }, SHORT);
  assert.equal(answer.partes.length, 2, JSON.stringify(answer));
  assert.equal(answer.partes[0].comando, `cd "${dir}" && "${process.execPath}" ${REMOTION} render src/index.ts NarradoCurto "${path.join(video, 'construcao', 'partes', 'parte-01.mp4')}" ${propsOf(CANAL, SHORT)} --muted --frames=0-999 --codec=h264 --rspack ${acceleratedBy(dir)} --video-bitrate=8M --concurrency=3`);
  assert.match(answer.partes[1].comando, /--frames=1000-1664 /);
});

test('the key stills of a Short are drawn by the vertical composition and those of a long Vídeo by the long one', needsFfmpeg, () => {
  const { dir, video } = curtoEmConstrucao();
  const still = { arquivo: 'quadros/A.png', quadro: 60 };
  const short = askNarrado(dir, { quadros: [still] }, SHORT);
  assert.equal(short.quadros[0].comando, `cd "${dir}" && "${process.execPath}" ${REMOTION} still src/index.ts NarradoCurto "${path.join(video, '..', SHORT, 'quadros', 'A.png')}" ${propsOf(CANAL, SHORT)} --frame=60 --rspack`);
  const long = askNarrado(dir, { quadros: [still] });
  assert.match(long.quadros[0].comando, / still src\/index\.ts NarradoLongo /);
});

test('a Narrado still can add props of its own to the ones the composition always gets', () => {
  const { dir } = planejandoComRemotion();
  const cenas = [{ tipo: 'cartao', inicio: 0, fim: 2, texto: 'Dia 1' }];
  const answer = askNarrado(dir, { quadros: [{ arquivo: 'quadros/A.png', quadro: 12, props: { cenas } }] });
  assert.ok(answer.quadros[0].comando.includes(`--props='${JSON.stringify({ projeto: CANAL, video: LONGO, formato: null, cenas })}'`), answer.quadros[0].comando);
});

test('parts are not answered before the Vídeo has a part plan', () => {
  const { dir } = planejandoComRemotion();
  const answer = askNarrado(dir, { partes: true });
  assert.deepEqual([answer.answered, answer.reason], [false, 'no-partes-plan']);
});

test('parts are not answered from a part plan the Plano or the mixed audio has outgrown', needsFfmpeg, () => {
  const { dir, video } = fourSecondVideo();
  assert.equal(mix(dir, LONGO).mixed, true);
  assert.equal(planParts(dir, LONGO, 60).planned, true);
  fs.appendFileSync(path.join(video, 'plano.json'), ' ');
  const answer = askNarrado(dir, { partes: true });
  assert.deepEqual([answer.answered, answer.reason], [false, 'stale-partes']);
});

test('a Narrado Vídeo has no version render to answer: it is rendered in parts and joined', () => {
  const { dir } = videoPlanejando();
  const answer = askNarrado(dir, { versao: 'v01' });
  assert.deepEqual([answer.answered, answer.reason], [false, 'narrado-renders-in-parts']);
  assert.ok(answer.message.length > 0, JSON.stringify(answer));
});

test('a Narrado Vídeo has no Entrega render to answer: its Entrega is a copy of the approved render', () => {
  const { dir } = videoPlanejando();
  const answer = askNarrado(dir, { entrega: true });
  assert.deepEqual([answer.answered, answer.reason], [false, 'narrado-delivery-is-a-copy']);
  assert.ok(answer.message.length > 0, JSON.stringify(answer));
});
