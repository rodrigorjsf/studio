// One `animacao` shot of a Plano as the studio draws it: its scripts, its words, its length, and the
// digest of what makes it the same execution (ADR 0035).
import fs from 'node:fs';
import path from 'node:path';
import { jsonDigestOf, sha256Of } from '../../mcp/file-hash.mjs';
import { isAnimation } from './animacao-plano.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import { kitOfVideo } from './kit.mjs';
import { ANIMACOES, PALAVRAS } from './layout.mjs';
import { roundMs } from './medidas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { checkedPlano, readPlano } from './plano.mjs';
import { isFile, readJson } from './valores.mjs';
import { findVideo } from './video.mjs';

const MODEL_SCRIPT = 'modelo.py';
const SHOT_SCRIPT = /^cena-\d+\.py$/;
// What is written about the model: its sheets, what it was held against (animacao-conferencia.mjs) and the
// numbers of its shots (animacao-numeros.mjs).
const NOTES = /\.md$|^conferencia\.json$|^numeros-\d+\.json$/i;

export const twoDigits = (number) => String(number).padStart(2, '0');
export const modelFolder = (modelo) => `${ANIMACOES}/${modelo}`;
export const shotScript = (modelo, cena) => `${modelFolder(modelo)}/cena-${twoDigits(cena)}.py`;
export const modelScript = (modelo) => `${modelFolder(modelo)}/${MODEL_SCRIPT}`;

// What the model is built from: every file beside `modelo.py` (a helper, a texture, a height map), and
// none of the scripts that move it in a shot (unless they are asked for) nor of what is written about it.
export const modelFiles = (dir, modelo, { withShots = false } = {}) => fs.readdirSync(videoPath(dir, modelFolder(modelo)), { withFileTypes: true })
  .filter((entry) => entry.isFile() && (withShots || !SHOT_SCRIPT.test(entry.name)) && !NOTES.test(entry.name))
  .map(({ name }) => `${modelFolder(modelo)}/${name}`)
  .sort();

export const filesOfShot = (dir, { modelo, cena }) => [...modelFiles(dir, modelo), shotScript(modelo, cena)];

const digestOfFiles = (dir, files) => files.map((file) => [path.posix.basename(file), sha256Of(videoPath(dir, file))]);
export const modelDigestOf = (dir, modelo) => jsonDigestOf(digestOfFiles(dir, modelFiles(dir, modelo)));

// What the Plano asks of the shot: how long it is on screen, what is said meanwhile, what it must make
// understood and the sizes it is built from. A file drawn for another order is another file.
export const orderOf = ({
  quadros, palavras, entende, medidas,
}) => jsonDigestOf([quadros, palavras, entende, medidas]);
export const executionOf = (dir, shot) => jsonDigestOf([digestOfFiles(dir, filesOfShot(dir, shot)), orderOf(shot)]);

export function animationStage(folder, projetoNome, videoNome) {
  const stage = narradoBuildStage(folder, projetoNome, videoNome);
  if (stage.refusal) return stage;
  const { projeto, video, dir } = stage;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  const { data, reason } = readPlano(dir);
  if (reason) return refuse(reason);
  if (!data.aprovadoEm) return refuse('plano-not-approved');
  const checked = checkedPlano(findVideo(folder, projetoNome, videoNome), data);
  if (!checked.checked) return refuse(checked.reason);
  if (!checked.pronto.plano) return refuse('not-ready', { problemas: checked.problemas.plano });
  return { ...stage, document: data };
}

// The longest arrival of the template that draws the next shot over the end of this one (movimento.tsx).
const LONGEST_ARRIVAL_FRAMES = 18;
const framesOnScreen = ({ inicio, fim }) => Math.round(fim * NARRADO_FPS) - Math.round(inicio * NARRADO_FPS);
const framesAfter = (dir) => Math.max(LONGEST_ARRIVAL_FRAMES, Math.round(((kitOfVideo(dir)?.movimento?.entradaMs ?? 0) / 1000) * NARRADO_FPS));

function wordsOfShot(dir, { inicio, fim }) {
  const palavras = readJson(videoPath(dir, PALAVRAS));
  if (!Array.isArray(palavras)) return [];
  return palavras.flatMap((palavra, indice) => (palavra?.s >= inicio - 1 / NARRADO_FPS && palavra.s < fim
    ? [{ indice, w: palavra.w, s: Math.max(0, roundMs(palavra.s - inicio)), e: roundMs(palavra.e - inicio) }] : []));
}

// The shot as it is drawn: `quadros` goes on under the arrival of the next shot, `noQuadro` is what is
// seen before it.
export function animationShot({ dir, document }, cena) {
  const planned = document.cenas[cena - 1];
  if (!isAnimation(planned)) return { refusal: { reason: 'not-animacao-shot', cena, tipo: planned?.tipo ?? null } };
  const {
    modelo, nivel, entende, medidas,
  } = planned;
  const noQuadro = framesOnScreen(planned);
  return {
    cena,
    modelo,
    nivel,
    entende,
    medidas,
    segundos: roundMs(noQuadro / NARRADO_FPS),
    quadros: noQuadro + framesAfter(dir),
    noQuadro,
    palavras: wordsOfShot(dir, planned),
  };
}

export function missingScripts(dir, { modelo, cena }) {
  const missing = [modelScript(modelo), shotScript(modelo, cena)].filter((file) => !isFile(videoPath(dir, file)));
  return missing.length > 0 ? { reason: 'script-not-found', cena, arquivos: missing } : null;
}
