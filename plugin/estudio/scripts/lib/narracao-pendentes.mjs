import path from 'node:path';
import { isObject } from './valores.mjs';

export const WAV_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.wav$/;

const isPlannedStretch = (stretch) => isObject(stretch)
  && Number.isInteger(stretch.id)
  && typeof stretch.texto === 'string' && stretch.texto.trim() !== ''
  && typeof stretch.arquivo === 'string' && WAV_FILE_NAME.test(path.posix.basename(stretch.arquivo));

export const pendingPlanText = (stretches) => `${JSON.stringify({
  schemaVersion: 1,
  trechos: stretches.map(({ id, arquivo, texto }) => ({ id, arquivo, texto })),
}, null, 2)}\n`;

export const plannedStretchesOf = (plan) => (Array.isArray(plan?.trechos) && plan.trechos.every(isPlannedStretch) ? plan.trechos : null);

export const fileNameOf = ({ arquivo }) => path.posix.basename(arquivo);
