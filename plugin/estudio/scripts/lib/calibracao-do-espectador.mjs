import path from 'node:path';
import {
  DIFFERENT_LENGTH, NO_CURVE, READ_CURVE, isSameLength,
} from './curva-de-retencao.mjs';
import { CODIGOS_DO_ESPECTADOR } from './espectador.mjs';
import { filesWithExtension } from './estado.mjs';
import { ENTREGA } from './layout.mjs';
import {
  CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS, VIDEOS_MEDIDOS_PARA_PESAR,
} from './limites.mjs';
import { cleanedNamesIn } from './limpeza-registro.mjs';
import { currentOpinion, versionOf } from './opiniao-do-espectador.mjs';

const NO_NOTES = 'sem-notas';
const MP4 = new Set(['.mp4']);
const OWN_CALCULATION = ['proximas', 'semQueda', 'naoNomeadas'];

const isNear = (second, { segundo, ateSegundo }) => second >= segundo - CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS
  && second <= ateSegundo + CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS;

function publishedOpinionOf(dir) {
  const cleaned = cleanedNamesIn(dir, ENTREGA).filter((name) => MP4.has(path.extname(name).toLowerCase()));
  const [opinion] = [...filesWithExtension(path.join(dir, ENTREGA), MP4), ...cleaned].flatMap((name) => currentOpinion(dir, `${ENTREGA}/${name}`) ?? []);
  return opinion ?? null;
}

function comparisonOf(entry, dir) {
  const leftOut = (motivo) => ({ video: entry.video, motivo });
  const curve = entry.curvaDeRetencao;
  if (curve?.situacao !== READ_CURVE) return leftOut(NO_CURVE);
  const opinion = publishedOpinionOf(dir);
  if (!opinion) return leftOut(NO_NOTES);
  if (!isSameLength(opinion.duracaoSeg, curve.arquivoPublicado.duracaoSeg)) return leftOut(DIFFERENT_LENGTH);
  const notes = opinion.pontos.map(({ codigo, segundo }) => ({ codigo, perto: curve.quedas.some((drop) => isNear(segundo, drop)) }));
  const unnamed = curve.quedas.filter((drop) => !opinion.pontos.some(({ segundo }) => isNear(segundo, drop)));
  return {
    video: entry.video,
    comparado: {
      versao: versionOf(opinion.render),
      semAssistir: opinion.semAssistir,
      proximas: notes.filter(({ perto }) => perto).length,
      semQueda: notes.filter(({ perto }) => !perto).length,
      naoNomeadas: unnamed.length,
    },
    notes,
  };
}

function groupOf(compared) {
  const total = (key) => compared.reduce((sum, { comparado }) => sum + comparado[key], 0);
  const notes = compared.flatMap((row) => row.notes);
  return {
    videos: compared.length,
    podemJulgar: compared.length >= VIDEOS_MEDIDOS_PARA_PESAR,
    proximas: total('proximas'),
    semQueda: total('semQueda'),
    naoNomeadas: total('naoNomeadas'),
    porCodigo: CODIGOS_DO_ESPECTADOR.map((codigo) => ({
      codigo,
      proximas: notes.filter((note) => note.codigo === codigo && note.perto).length,
      semQueda: notes.filter((note) => note.codigo === codigo && !note.perto).length,
    })),
  };
}

export function calibrationOf(entries, dirOf) {
  const results = entries
    .filter((entry) => entry.videoLongo === null && entry.url !== null)
    .map((entry) => comparisonOf(entry, dirOf(entry)));
  const compared = results.filter(({ comparado }) => comparado);
  return {
    minimoParaJulgar: VIDEOS_MEDIDOS_PARA_PESAR,
    proximidadeSegundos: CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS,
    assistiu: groupOf(compared.filter(({ comparado }) => !comparado.semAssistir)),
    semAssistir: groupOf(compared.filter(({ comparado }) => comparado.semAssistir)),
    comparados: compared.map(({ video, comparado }) => ({ video, ...comparado })),
    deFora: results.filter(({ motivo }) => motivo).map(({ video, motivo }) => ({ video, motivo })),
    calculadoPeloEstudio: OWN_CALCULATION,
  };
}
