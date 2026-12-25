import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNonNegativeNumber, isObject } from './valores.mjs';

const TONS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'template', 'src', '_shared', 'tons.json');
const TONS = JSON.parse(fs.readFileSync(TONS_FILE, 'utf8'));

export const TOM_SOMBRIO = 'sombrio';
export const NOMES_DE_TOM = Object.keys(TONS);

const TOM_NUMBERS = ['brilho', 'saturacao', 'azul'];

export const isTomChosen = (chosen) => (typeof chosen === 'string'
  ? NOMES_DE_TOM.includes(chosen)
  : isObject(chosen) && TOM_NUMBERS.every((key) => isNonNegativeNumber(chosen[key])) && (chosen.sombra === undefined || isNonNegativeNumber(chosen.sombra)));

// What the template's `tomDaCena` picks: a shot's own `tom` before the Vídeo's, and none for `false`.
export const chosenTom = (ofShot, ofVideo) => {
  const chosen = ofShot === undefined || ofShot === null || ofShot === true ? ofVideo : ofShot;
  return chosen === false ? null : chosen ?? null;
};

export function tomDaCena(ofShot, ofVideo) {
  const chosen = chosenTom(ofShot, ofVideo);
  if (!isTomChosen(chosen)) return null;
  return typeof chosen === 'string' ? TONS[chosen] : chosen;
}

export const sombraDe = (tom) => Math.min(1, Math.max(0, tom.sombra ?? 1));
