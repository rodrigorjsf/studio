import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addVideo, cleanup, cli, estudio, gravadoAprovado, pluginRoot, run, runWithEnv,
} from './support/narrado.mjs';
import { PROJETO as CANAL, VIDEO as LONGO, videoComRender, videoPlanejando } from './support/construcao.mjs';
import { SHORT, curtoEmConstrucao } from './support/curto.mjs';
import { batchOf } from './support/render-batch.mjs';
import { installRemotionCliStandIn, installRemotionStandIn, needsShebangScripts } from './support/remotion-stand-in.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const COMPOSICAO = 'minha-empresa-dica-rapida';
const REMOTION = '"node_modules/@remotion/cli/remotion-cli.js"';
const RENDER_DRIVER = path.join(pluginRoot, 'scripts', 'render-driver.mjs');

function gravadoComRemotion({ behaviour = 'opens', kit } = {}) {
  const dir = estudio();
  installRemotionStandIn(dir, { behaviour });
  gravadoAprovado(dir, PROJETO);
  if (kit) assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify(kit)).out.edited, true);
  addVideo(dir, PROJETO, VIDEO, 'Construção');
  return { dir, video: path.join(dir, 'projetos', PROJETO, 'videos', VIDEO) };
}

const TARGET_PROCESSORS = '16';
const TARGET_FREE_RAM_MB = '12000';
const TARGET_CONCURRENCY = 4;

function comandos(dir, request, {
  processors = TARGET_PROCESSORS, freeRamMb = TARGET_FREE_RAM_MB, projeto = PROJETO, video = VIDEO,
} = {}) {
  return runWithEnv({ ESTUDIO_PROCESSADORES: processors, ESTUDIO_FREE_RAM_MB: freeRamMb }, 'comandos-de-render', dir, projeto, video, JSON.stringify(request)).out;
}

const renderCommand = (dir, composition, output, ...flags) => `cd "${dir}" && "${process.execPath}" ${REMOTION} render src/index.ts ${composition} "${output}" ${flags.join(' ')}`;
const registrarRender = (dir, versao) => `"${process.execPath}" "${cli}" registrar-render "${dir}" "${PROJETO}" "${VIDEO}" "${versao}" "${COMPOSICAO}"`;

test('the full render of a Gravado version carries the encoder this computer opens, the bitrate and the concurrency of its processors and free RAM', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion({ behaviour: 'opens' });
  const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' });
  assert.equal(answer.answered, true, JSON.stringify(answer));
  assert.deepEqual(answer.versao, {
    formato: '9:16',
    arquivo: 'revisao/v01/Dica rápida 9x16.mp4',
    comando: `${renderCommand(dir, COMPOSICAO, path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4'), '--codec=h264', '--rspack', '--hardware-acceleration=if-possible', '--video-bitrate=8M', `--concurrency=${TARGET_CONCURRENCY}`)} && ${registrarRender(dir, 'v01')}`,
  });
});

test('on a computer where NVENC does not open, every render command says the hardware acceleration is disabled', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion({ behaviour: 'fails' });
  const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' });
  assert.equal(answer.aceleracao.flag, '--hardware-acceleration=disable');
  assert.equal(answer.aceleracao.motivo, 'nvenc-did-not-open');
  assert.equal(answer.versao.comando, `${renderCommand(dir, COMPOSICAO, path.join(video, 'revisao', 'v01', 'Dica rápida 9x16.mp4'), '--codec=h264', '--rspack', '--hardware-acceleration=disable', '--video-bitrate=8M', `--concurrency=${TARGET_CONCURRENCY}`)} && ${registrarRender(dir, 'v01')}`);
});

const SIZED_COMPUTERS = [
  ['2 threads with 16 GB free', '2', '16000', 2],
  ['2 threads with 1.6 GB free', '2', '1600', 1],
  ['4 threads with 16 GB free', '4', '16000', 2],
  ['4 threads with 3 GB free', '4', '3000', 1],
  ['12 threads with 16 GB free', '12', '16000', 3],
  ['12 threads with 3.5 GB free', '12', '3500', 2],
  ['12 threads with 3 GB free', '12', '3000', 1],
  ['32 threads with 16 GB free', '32', '16000', 4],
  ['32 threads with 5 GB free', '32', '5000', 3],
  ['32 threads with 3 GB free', '32', '3000', 1],
];

for (const [label, processors, freeRam, concurrency] of SIZED_COMPUTERS) {
  test(`a computer with ${label} renders with --concurrency=${concurrency}`, needsShebangScripts, () => {
    const { dir } = gravadoComRemotion();
    const answer = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' }, { processors, freeRamMb: freeRam });
    assert.equal(answer.concorrencia, concurrency);
    assert.ok(answer.versao.comando.includes(` --concurrency=${concurrency} && `), answer.versao.comando);
  });
}

const FLOOR_PROCESSORS = '8';
const MEASURED_X264_PEAK_RAM_MB = {
  1: 2450, 2: 2943, 3: 3701, 4: 5087,
};

for (const processors of [FLOOR_PROCESSORS, TARGET_PROCESSORS]) {
  test(`on a computer with ${processors} threads, no NVIDIA card and 2.3 to 6 GB of free RAM the concurrency never needs more RAM than is free, as the benchmark measured it`, needsShebangScripts, () => {
    const { dir } = gravadoComRemotion();
    for (let freeRam = 2300; freeRam <= 6000; freeRam += 100) {
      const { concorrencia } = comandos(dir, { composicao: COMPOSICAO, versao: 'v01' }, { processors, freeRamMb: String(freeRam) });
      assert.ok(concorrencia === 1 || MEASURED_X264_PEAK_RAM_MB[concorrencia] <= freeRam, `${concorrencia} tabs with ${freeRam} MB free`);
    }
  });
}

test('on a floor profile computer (4 cores, 8 threads, 8 GB) the render with the most free RAM it can have is two tabs, and with almost none it is one', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const concurrencyOf = (freeRam) => comandos(dir, { composicao: COMPOSICAO, versao: 'v01' }, { processors: FLOOR_PROCESSORS, freeRamMb: freeRam }).concorrencia;
  assert.equal(concurrencyOf('7000'), 2);
  for (const freeRam of ['2500', '2200', '1000', '0']) assert.equal(concurrencyOf(freeRam), 1, `${freeRam} MB free`);
});

test('less free RAM never answers more concurrency, and more processors never answer less', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const concurrencyOf = (processors, freeRam) => comandos(dir, { composicao: COMPOSICAO, versao: 'v01' }, { processors, freeRamMb: freeRam }).concorrencia;
  for (const processors of ['2', '4', '8', '12', '16', '32']) {
    const byFreeRam = ['1000', '2500', '4000', '6000', '9000', '16000'].map((freeRam) => concurrencyOf(processors, freeRam));
    assert.deepEqual(byFreeRam, [...byFreeRam].sort((a, b) => a - b), `${processors} threads`);
  }
  const byProcessors = ['2', '4', '8', '12', '16', '32'].map((processors) => concurrencyOf(processors, '16000'));
  assert.deepEqual(byProcessors, [...byProcessors].sort((a, b) => a - b));
});

test('without a processor count or a free RAM of its own, the concurrency is a whole number from 1 to 4', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const answer = run('comandos-de-render', dir, PROJETO, VIDEO, JSON.stringify({ composicao: COMPOSICAO, versao: 'v01' })).out;
  assert.ok(Number.isInteger(answer.concorrencia) && answer.concorrencia >= 1 && answer.concorrencia <= 4, JSON.stringify(answer));
});

const FORMATS_OF_THE_KIT = { entregaveis: { formatos: ['9:16', '16:9', '1:1'], overlays: true } };

test('the Entrega answers one render per Formato the Kit lists, each with the same flags, and the overlay the Kit asks for', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion({ kit: FORMATS_OF_THE_KIT });
  const answer = comandos(dir, { composicao: COMPOSICAO, entrega: true });
  const flags = ['--rspack', '--hardware-acceleration=if-possible', '--video-bitrate=8M', `--concurrency=${TARGET_CONCURRENCY}`];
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

const driverCommandStart = (dir) => `cd "${dir}" && "${process.execPath}" "${RENDER_DRIVER}" --lote=`;

test('the stills of a Gravado composition are answered as one command that draws all of them, each at its frame, and none of the render flags', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion();
  const stills = [{ arquivo: 'revisao/v01/01-abertura.png', quadro: 45 }, { arquivo: 'revisao/v01/02-numero.png', quadro: 120 }, { arquivo: 'revisao/v01/ajustes/03-chamada.png', quadro: 880 }];
  const answer = comandos(dir, { composicao: COMPOSICAO, quadros: stills });
  assert.equal(answer.answered, true, JSON.stringify(answer));
  assert.deepEqual(answer.quadros.arquivos, stills.map(({ arquivo }) => arquivo));
  assert.ok(answer.quadros.comando.startsWith(driverCommandStart(dir)), answer.quadros.comando);
  assert.deepEqual(batchOf(answer.quadros.comando), {
    estudio: dir,
    quadros: stills.map(({ arquivo, quadro }) => ({
      arquivo, destino: path.join(video, ...arquivo.split('/')), composicao: COMPOSICAO, quadro,
    })),
  });
  assert.equal('aceleracao' in answer, false);
  assert.equal('concorrencia' in answer, false);
  assert.equal(JSON.stringify(answer).includes('remotion-cli'), false);
});

test('a style frame names its own composition and carries its props, an apostrophe in them included', needsShebangScripts, () => {
  const { dir, video } = gravadoComRemotion();
  const props = { projeto: PROJETO, video: VIDEO, formato: null, titulo: "O que ninguém te diz d'água" };
  const answer = comandos(dir, { quadros: [{ arquivo: 'quadros/A.png', quadro: 24, composicao: 'QuadroDeEstilo', props }] });
  assert.deepEqual(batchOf(answer.quadros.comando).quadros, [{
    arquivo: 'quadros/A.png', destino: path.join(video, 'quadros', 'A.png'), composicao: 'QuadroDeEstilo', quadro: 24, props,
  }]);
  assert.ok(answer.quadros.comando.includes("d'\\''água"), answer.quadros.comando);
});

test('stills of different compositions and props travel in one command, each with its own', needsShebangScripts, () => {
  const { dir } = gravadoComRemotion();
  const props = { projeto: PROJETO, video: VIDEO, formato: null, titulo: 'A' };
  const answer = comandos(dir, {
    composicao: COMPOSICAO,
    quadros: [{ arquivo: 'quadros/A.png', quadro: 1 }, { arquivo: 'quadros/B.png', quadro: 2, composicao: 'QuadroDeEstilo', props }],
  });
  assert.deepEqual(batchOf(answer.quadros.comando).quadros.map(({ composicao, props: carried }) => [composicao, carried ?? null]), [[COMPOSICAO, null], ['QuadroDeEstilo', props]]);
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
  const flags = ['--rspack', acceleratedBy(dir), '--video-bitrate=8M', `--concurrency=${TARGET_CONCURRENCY}`];
  const partCommand = (name, frames) => `cd "${dir}" && "${process.execPath}" ${REMOTION} render src/index.ts NarradoLongo "${path.join(video, 'construcao', 'partes', name)}" ${propsOf(CANAL, LONGO)} --muted --frames=${frames} --codec=h264 ${flags.join(' ')}`;
  assert.deepEqual(answer.partes, [
    { n: 1, arquivo: 'construcao/partes/parte-01.mp4', comando: partCommand('parte-01.mp4', '0-59') },
    { n: 2, arquivo: 'construcao/partes/parte-02.mp4', comando: partCommand('parte-02.mp4', '60-119') },
  ]);
});

const MEASURED_PART_PEAK_RAM_MB = {
  1: 1812, 2: 2057, 3: 2314, 4: 2573,
};

test('the parts of a Narrado Vídeo are sized by the RAM a part needs, which is less than a Gravado version needs', needsFfmpeg, () => {
  const { dir } = fourSecondVideo();
  assert.equal(mix(dir, LONGO).mixed, true);
  assert.equal(planParts(dir, LONGO, 60).planned, true);
  const concurrencyOf = (processors, freeRamMb) => comandos(dir, { partes: true }, {
    projeto: CANAL, video: LONGO, processors, freeRamMb,
  }).concorrencia;
  assert.equal(concurrencyOf('16', '12000'), 4);
  assert.equal(concurrencyOf('16', '2500'), 3);
  assert.equal(concurrencyOf('16', '2200'), 2);
  assert.equal(concurrencyOf('16', '1900'), 1);
  assert.equal(concurrencyOf('16', '0'), 1);
  assert.equal(concurrencyOf('8', '2500'), 2);
  for (let freeRam = 1700; freeRam <= 3200; freeRam += 100) {
    const concurrency = concurrencyOf('16', String(freeRam));
    assert.ok(concurrency === 1 || MEASURED_PART_PEAK_RAM_MB[concurrency] <= freeRam, `${concurrency} tabs with ${freeRam} MB free`);
  }
});

test('a Short answers its parts for the vertical composition', needsFfmpeg, () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir, SHORT).mixed, true);
  assert.equal(planParts(dir, SHORT, 1000).planned, true);
  const answer = askNarrado(dir, { partes: true }, SHORT);
  assert.equal(answer.partes.length, 2, JSON.stringify(answer));
  assert.equal(answer.partes[0].comando, `cd "${dir}" && "${process.execPath}" ${REMOTION} render src/index.ts NarradoCurto "${path.join(video, 'construcao', 'partes', 'parte-01.mp4')}" ${propsOf(CANAL, SHORT)} --muted --frames=0-999 --codec=h264 --rspack ${acceleratedBy(dir)} --video-bitrate=8M --concurrency=${TARGET_CONCURRENCY}`);
  assert.match(answer.partes[1].comando, /--frames=1000-1664 /);
});

test('the key stills of a Short are drawn by the vertical composition and those of a long Vídeo by the long one', needsFfmpeg, () => {
  const { dir, video } = curtoEmConstrucao();
  const still = { arquivo: 'quadros/A.png', quadro: 60 };
  const short = askNarrado(dir, { quadros: [still] }, SHORT);
  assert.deepEqual(batchOf(short.quadros.comando).quadros, [{
    arquivo: 'quadros/A.png', destino: path.join(video, '..', SHORT, 'quadros', 'A.png'), composicao: 'NarradoCurto', quadro: 60, props: { projeto: CANAL, video: SHORT, formato: null },
  }]);
  const long = askNarrado(dir, { quadros: [still] });
  assert.deepEqual(batchOf(long.quadros.comando).quadros.map(({ composicao }) => composicao), ['NarradoLongo']);
});

test('a Narrado still can add props of its own to the ones the composition always gets', () => {
  const { dir } = planejandoComRemotion();
  const cenas = [{ tipo: 'cartao', inicio: 0, fim: 2, texto: 'Dia 1' }];
  const answer = askNarrado(dir, { quadros: [{ arquivo: 'quadros/A.png', quadro: 12, props: { cenas } }] });
  assert.deepEqual(batchOf(answer.quadros.comando).quadros[0].props, { projeto: CANAL, video: LONGO, formato: null, cenas });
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
