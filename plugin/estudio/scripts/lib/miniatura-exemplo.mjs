import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { phraseProblem } from './aposta.mjs';
import { narradoProjeto, writeCanal } from './canal.mjs';
import { readInput } from './creditos.mjs';
import { LAYOUTS_DE_MINIATURA, thumbnailStyleOf, thumbnailStyleProblems } from './kit.mjs';
import { EXEMPLOS_DE_MINIATURA, KIT } from './layout.mjs';
import { FIT, encode } from './miniatura.mjs';
import {
  exampleFileOf, exampleProblem, readExamples, styleDigest, writeExamples,
} from './miniatura-aprovacao.mjs';
import { drawThumbnailText } from './miniatura-desenho.mjs';
import { linesOf, tidyPhrase } from './miniatura-estilo.mjs';
import { DETAIL_LAYOUTS, detailOf } from './miniatura-layouts.mjs';
import { runTool, works } from './programa.mjs';
import { isLine, readJson } from './valores.mjs';

const SAMPLE_PHRASE = 'Seu título aqui';
const SAMPLE_DETAILS = { documento: { x: 0.55, y: 0.3 }, mapa: { x: 0.62, y: 0.38 } };
const DOCUMENT_ROWS = 12;
const PICTURE_SIZE = '1280x720';

const documentRows = Array.from({ length: DOCUMENT_ROWS }, (_, row) => `drawbox=x=90:y=${190 + row * 78}:w=${row % 5 === 4 ? 360 : 720}:h=16:color=0x8a8270@0.8:t=fill`);

const SAMPLE_PICTURES = {
  document: { source: 'color=c=0xece4d0:s=900x1200:d=1', filters: ['drawbox=x=90:y=100:w=520:h=36:color=0x5d5640@0.9:t=fill', ...documentRows] },
  map: {
    source: `color=c=0x9fc6dc:s=${PICTURE_SIZE}:d=1`,
    filters: ['drawbox=x=180:y=120:w=420:h=300:color=0xd8d3a4:t=fill', 'drawbox=x=520:y=300:w=640:h=330:color=0xd8d3a4:t=fill', 'drawgrid=w=160:h=120:t=2:c=0xffffff@0.3'],
  },
  scene: {
    source: `gradients=s=${PICTURE_SIZE}:c0=0x2f3e55:c1=0x8fa3b8:x0=0:y0=0:x1=1280:y1=720:d=1`,
    filters: ['drawbox=x=520:y=160:w=560:h=420:color=0xd9dde3@0.55:t=fill', 'drawbox=x=300:y=300:w=240:h=260:color=0xd9dde3@0.35:t=fill'],
  },
};

const samplePictureOf = (layout) => {
  if (layout === 'documento') return SAMPLE_PICTURES.document;
  return layout === 'mapa' ? SAMPLE_PICTURES.map : SAMPLE_PICTURES.scene;
};

function layoutOf(requestText, fields) {
  const { input, problem } = readInput(requestText, fields, ['layout']);
  if (problem) return { refusal: { reason: 'invalid-input', message: problem } };
  if (typeof input.layout !== 'string') return { refusal: { reason: 'invalid-input', message: 'layout must be the name of a layout the studio draws' } };
  if (!LAYOUTS_DE_MINIATURA.includes(input.layout)) return { refusal: { reason: 'unknown-layout', layout: input.layout, layouts: LAYOUTS_DE_MINIATURA } };
  return { input };
}

function styledProjeto(folder, projetoNome, input) {
  const { projeto, dir, refusal } = narradoProjeto(folder, projetoNome);
  if (refusal) return { refusal };
  const style = thumbnailStyleOf(readJson(path.join(dir, KIT)));
  if (!style) return { refusal: { reason: 'no-thumbnail-style', projeto: projeto.id, message: 'the Kit has no thumbnail style: add the collage she approved with editar-kit first, then draw the examples of the other layouts' } };
  const errors = thumbnailStyleProblems(style, dir);
  if (errors.length > 0) return { refusal: { reason: 'invalid-style', projeto: projeto.id, errors } };
  return { projeto, dir, style, input };
}

function exampleRequest({ input, style }) {
  const phrase = input.frase ?? SAMPLE_PHRASE;
  const problem = isLine(phrase) ? phraseProblem(phrase) : 'must be one line of text';
  if (problem) return { refusal: { reason: 'invalid-phrase', message: `frase ${problem}` } };
  if (!DETAIL_LAYOUTS.includes(input.layout)) {
    return input.detalhe === undefined ? { phrase: tidyPhrase(phrase), style } : { refusal: { reason: 'invalid-input', message: `detalhe is only for the layouts that circle a detail (${DETAIL_LAYOUTS.join(', ')})` } };
  }
  const detail = input.detalhe === undefined ? SAMPLE_DETAILS[input.layout] : detailOf(input.detalhe);
  if (!detail) return { refusal: { reason: 'invalid-input', message: 'detalhe must be {x, y}, each a fraction from 0 to 1 of the picture the viewer sees circled' } };
  return { phrase: tidyPhrase(phrase), detail };
}

function drawSamplePicture({ ffmpeg, layout, output }) {
  const { source, filters } = samplePictureOf(layout);
  const made = runTool(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', source, '-vf', filters.join(','), '-frames:v', '1', output], { encoding: 'utf8' });
  return made.status === 0 && fs.existsSync(output);
}

async function drawExample({
  folder, dir, layout, phrase, detail, ffmpeg, ffprobe,
}) {
  const workName = `trabalho-${process.pid}`;
  const work = path.join(dir, EXEMPLOS_DE_MINIATURA, workName);
  const target = exampleFileOf(dir, layout);
  const partial = `${target}.${process.pid}.partial`;
  fs.mkdirSync(work, { recursive: true });
  try {
    if (!drawSamplePicture({ ffmpeg, layout, output: path.join(work, 'arte.png') })) return { reason: 'render-failed', message: 'ffmpeg could not draw the sample picture of the example' };
    const output = path.join(work, 'miniatura.png');
    const drawn = await drawThumbnailText({
      folder, projeto: path.basename(dir), video: '', art: `${EXEMPLOS_DE_MINIATURA}/${workName}/arte.png`, layout, lines: linesOf(phrase), detail, output,
    });
    if (drawn.reason) return drawn;
    const encoded = encode({
      ffmpeg, ffprobe, source: { file: output, filter: FIT }, partial,
    });
    if (encoded.reason) return encoded;
    fs.renameSync(partial, target);
    return { encoded };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(partial, { force: true });
  }
}

export async function exemploDeMiniatura(folder, projetoNome, requestText, ffmpeg, ffprobe) {
  const { input, refusal: unusable } = layoutOf(requestText, ['layout', 'frase', 'detalhe']);
  if (unusable) return { drawn: false, ...unusable };
  const { projeto, dir, style, refusal } = styledProjeto(folder, projetoNome, input);
  if (refusal) return { drawn: false, ...refusal };
  const request = exampleRequest({ input, style });
  if (request.refusal) return { drawn: false, projeto: projeto.id, ...request.refusal };
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return { drawn: false, projeto: projeto.id, reason: 'no-ffmpeg' };

  const made = await drawExample({
    folder, dir, layout: input.layout, phrase: request.phrase, detail: request.detail, ffmpeg, ffprobe,
  });
  if (made.reason) return { drawn: false, projeto: projeto.id, layout: input.layout, ...made };
  writeExamples(dir, {
    ...readExamples(dir),
    [input.layout]: {
      arquivo: path.relative(dir, exampleFileOf(dir, input.layout)).split(path.sep).join('/'),
      hash: sha256Of(exampleFileOf(dir, input.layout)),
      estilo: styleDigest(style, dir),
      frase: request.phrase,
      geradoEm: new Date().toISOString(),
    },
  });
  return {
    drawn: true,
    projeto: projeto.id,
    layout: input.layout,
    frase: request.phrase,
    arquivo: path.relative(folder, exampleFileOf(dir, input.layout)).split(path.sep).join('/'),
    ...made.encoded.size,
    bytes: made.encoded.bytes,
    aprovado: false,
  };
}

export function aprovarLayout(folder, projetoNome, requestText) {
  const { input, refusal: unusable } = layoutOf(requestText, ['layout']);
  if (unusable) return { approved: false, ...unusable };
  const { projeto, dir, style, refusal } = styledProjeto(folder, projetoNome, input);
  if (refusal) return { approved: false, ...refusal };
  const { layout } = input;
  if (style.layouts.includes(layout)) return { approved: false, reason: 'already-in-kit', projeto: projeto.id, layout, layouts: style.layouts };
  const problem = exampleProblem(dir, layout, style);
  if (problem) {
    const message = problem === 'no-example'
      ? 'draw the example of this layout with exemplo-de-miniatura and show it to her first'
      : 'the Kit style changed after this example was drawn: draw it again and show it to her';
    return { approved: false, reason: problem, projeto: projeto.id, layout, message };
  }
  const examplesBefore = readExamples(dir);
  const aprovadoEm = new Date().toISOString();
  writeExamples(dir, { ...examplesBefore, [layout]: { ...examplesBefore[layout], aprovadoEm } });
  const layouts = [...style.layouts, layout];
  const { change, refusal: notWritten } = writeCanal(folder, projetoNome, projeto, dir, { miniatura: { layouts } });
  if (notWritten) {
    writeExamples(dir, examplesBefore);
    return { approved: false, projeto: projeto.id, layout, ...notWritten };
  }
  return {
    approved: true, projeto: projeto.id, layout, layouts, aprovadoEm, ...change,
  };
}
