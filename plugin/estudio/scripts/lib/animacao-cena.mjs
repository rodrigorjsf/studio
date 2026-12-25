// One `animacao` shot of a Plano as the studio draws it: its scripts, its words, its length, and the
// digest of what makes it the same execution (ADR 0034).
import fs from 'node:fs';
import path from 'node:path';
import { jsonDigestOf, sha256Of } from '../../mcp/file-hash.mjs';
import { isAnimation } from './animacao-plano.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import { ANIMACOES } from './layout.mjs';
import { roundMs } from './medidas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { checkedPlano, readPlano } from './plano.mjs';
import { isFile } from './valores.mjs';
import { findVideo } from './video.mjs';

const MODEL_SCRIPT = 'modelo.py';
const SHOT_SCRIPT = /^cena-\d+\.py$/;

export const twoDigits = (number) => String(number).padStart(2, '0');
export const modelFolder = (modelo) => `${ANIMACOES}/${modelo}`;
export const shotScript = (modelo, cena) => `${modelFolder(modelo)}/cena-${twoDigits(cena)}.py`;
export const modelScript = (modelo) => `${modelFolder(modelo)}/${MODEL_SCRIPT}`;

// What the model is built from: every file beside `modelo.py` (a helper, a texture, a height map), and
// none of the scripts that move it in a shot.
export const modelFiles = (dir, modelo) => fs.readdirSync(videoPath(dir, modelFolder(modelo)), { withFileTypes: true })
  .filter((entry) => entry.isFile() && !SHOT_SCRIPT.test(entry.name))
  .map(({ name }) => `${modelFolder(modelo)}/${name}`)
  .sort();

export const filesOfShot = (dir, { modelo, cena }) => [...modelFiles(dir, modelo), shotScript(modelo, cena)];

const digestOfFiles = (dir, files) => files.map((file) => [path.posix.basename(file), sha256Of(videoPath(dir, file))]);
export const modelDigestOf = (dir, modelo) => jsonDigestOf(digestOfFiles(dir, modelFiles(dir, modelo)));

// When it is on screen and what is said meanwhile: a clip drawn for other words is another clip.
export const timingOf = ({ quadros, palavras }) => jsonDigestOf([quadros, palavras]);
export const executionOf = (dir, shot) => jsonDigestOf([digestOfFiles(dir, filesOfShot(dir, shot)), timingOf(shot)]);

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

const framesOnScreen = ({ inicio, fim }) => Math.round(fim * NARRADO_FPS) - Math.round(inicio * NARRADO_FPS);

function wordsOfShot(palavras, { inicio, fim }) {
  return palavras.flatMap(({ w, s, e }, indice) => (s >= inicio - 1 / NARRADO_FPS && s < fim
    ? [{ indice, w, s: Math.max(0, roundMs(s - inicio)), e: roundMs(e - inicio) }] : []));
}

// `after` is how many frames the clip goes on under the arrival of the next shot.
export function shotOf({ dir, document }, cena, { palavras, after }) {
  const planned = document.cenas[cena - 1];
  if (!isAnimation(planned)) return { refusal: { reason: 'not-animacao-shot', cena, tipo: planned?.tipo ?? null } };
  const { modelo, nivel } = planned;
  const missing = [modelScript(modelo), shotScript(modelo, cena)].filter((file) => !isFile(videoPath(dir, file)));
  if (missing.length > 0) return { refusal: { reason: 'script-not-found', cena, arquivos: missing } };
  const noQuadro = framesOnScreen(planned);
  return {
    cena, modelo, nivel, segundos: roundMs(noQuadro / NARRADO_FPS), quadros: noQuadro + after, noQuadro, palavras: wordsOfShot(palavras, planned),
  };
}
