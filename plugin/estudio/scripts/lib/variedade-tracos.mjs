import { packagingOf } from './embalagem-registro.mjs';
import { PLANO, VARIEDADE } from './layout.mjs';
import { recordedThumbnails } from './miniaturas-do-video.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_SCENES, mixOf } from './plano-narrado.mjs';
import { isIsoDate, isLine, isObject, readJson } from './valores.mjs';

export const TEXT_TRAITS = ['abertura', 'arco', 'formulaDoTitulo'];
export const TRAITS = [...TEXT_TRAITS, 'layouts', 'mix'];
export const STAGES = ['tema', 'plano'];

const isStageRecord = (value) => isObject(value) && isIsoDate(value.em) && typeof value.seguiu === 'boolean';

export function varietyRecordOf(dir) {
  const stored = readJson(videoPath(dir, VARIEDADE));
  const traits = isObject(stored?.tracos) ? stored.tracos : {};
  const stages = isObject(stored?.etapas) ? stored.etapas : {};
  return {
    tracos: Object.fromEntries(TEXT_TRAITS.filter((trait) => isLine(traits[trait])).map((trait) => [trait, traits[trait].trim()])),
    etapas: Object.fromEntries(STAGES.filter((stage) => isStageRecord(stages[stage])).map((stage) => [stage, stages[stage]])),
  };
}

function layoutsOf(dir) {
  const drawn = recordedThumbnails(dir).map(({ layout }) => layout);
  const planned = (packagingOf(dir)?.miniaturas ?? []).map((entry) => entry?.layout).filter(isLine);
  const layouts = [...new Set([...drawn, ...planned])];
  return layouts.length > 0 ? layouts : null;
}

function mixOfPlan(dir) {
  const plano = readJson(videoPath(dir, PLANO));
  const cenas = Array.isArray(plano?.cenas) ? plano.cenas : [];
  return cenas.length > 0 && cenas.every((cena) => NARRADO_SCENES.includes(cena?.tipo)) ? mixOf(cenas) : null;
}

export function traitsOf(dir) {
  const { tracos } = varietyRecordOf(dir);
  return {
    abertura: tracos.abertura ?? null,
    arco: tracos.arco ?? null,
    formulaDoTitulo: tracos.formulaDoTitulo ?? null,
    layouts: layoutsOf(dir),
    mix: mixOfPlan(dir),
  };
}

export const varietyStagesOf = (dir) => {
  const { etapas } = varietyRecordOf(dir);
  return Object.keys(etapas).length > 0 ? etapas : null;
};
