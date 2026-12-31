// `perspectivas` and `fluxo`: what a Perspectiva is, read from its file, so no skill keeps its own copy
// of which stages, personas and settings each kind of Projeto has.
import fs from 'node:fs';
import path from 'node:path';
import { estado, nfc } from './estado.mjs';
import { PROJETOS } from './layout.mjs';
import {
  TIPOS, isFinished, perspectivaDe, recursosDe, statusNames, waitsForHer,
} from './perspectiva.mjs';
import { findProjeto } from './projeto.mjs';
import { findVideoOfAnyKind, readVideoRecord, statusOf } from './video.mjs';

// How far a kind goes today: to the published Vídeo, or to the last stage built for it.
const lastStageOf = (tipo) => statusNames(tipo).findLast((name) => name !== 'Arquivado');

// The kinds a Projeto can have, in the order the interview offers them.
export const perspectivas = () => ({
  perspectivas: TIPOS.map((tipo) => {
    const { nome, padrao, escolha, entrevista } = perspectivaDe(tipo);
    return {
      tipo, nome, padrao, escolha, vaiAte: lastStageOf(tipo), entrevista,
    };
  }),
});

const stageOf = (etapa) => ({ ...etapa, esperaPorEla: waitsForHer(etapa.status), terminada: isFinished(etapa.status) });

// How one Projeto is made: its stages with who works and who judges in each, what it has to configure
// and whether each record exists, and who stays out and why. With a Vídeo, `agora` is its stage.
export function fluxo(folder, projetoNome, videoNome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(projetoNome));
  if (!projeto) return { read: false, reason: 'unknown-projeto' };
  const perspectiva = perspectivaDe(projeto.tipo);
  if (!perspectiva) return { read: false, reason: 'invalid-tipo', projeto: projeto.id };
  const dir = path.join(folder, PROJETOS, findProjeto(folder, projetoNome));
  const etapas = perspectiva.etapas.map(stageOf);
  const answer = {
    read: true,
    projeto: projeto.id,
    tipo: projeto.tipo,
    nome: perspectiva.nome,
    resumo: perspectiva.resumo,
    recursos: recursosDe(projeto.tipo),
    configura: perspectiva.configura.map((item) => ({ ...item, existe: fs.existsSync(path.join(dir, item.arquivo)) })),
    etapas,
    foraDoFluxo: perspectiva.foraDoFluxo,
  };
  if (videoNome === undefined) return answer;
  const found = findVideoOfAnyKind(folder, projetoNome, videoNome);
  if (found.refusal) return { read: false, ...found.refusal };
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { read: false, ...refusal };
  const status = statusOf(record);
  return { ...answer, video: found.video, agora: etapas.find((etapa) => etapa.status === status) ?? null };
}
