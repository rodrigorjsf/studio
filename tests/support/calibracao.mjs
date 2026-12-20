import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CODIGOS_DO_ESPECTADOR } from './espectador.mjs';
import { PROJETO, inVideo } from './construcao.mjs';
import { run } from './narrado.mjs';
import {
  buildVersion, cardsOf, decide, openReview, point, recordOpinion, videoBeingBuilt,
} from './opiniao.mjs';
import { URL_DO_VIDEO, json } from './publicado.mjs';
import {
  curveInput, curveWith, historyEntry, registrarRetencao,
} from './retencao.mjs';

export { PROJETO, point };

export const LENGTH_SECONDS = 600;
export const CLIFFS = { 3: 0.2, 21: 0.05, 45: 0.12, 71: 0.08, 91: 0.03 };
export const DROP_SPANS = [[120, 126], [264, 270], [420, 426]];
export const NO_NOTE = 'a imagem fica parada sem nada de novo por onze segundos';

export const noteAt = (codigo, segundo) => point(codigo, segundo, NO_NOTE);

export const videoBuilding = (dir, nome) => videoBeingBuilt({
  dir, nome, duracao: LENGTH_SECONDS, cenas: cardsOf(LENGTH_SECONDS, 10),
});

export function deliver(prepared, version, { otherBytes = null } = {}) {
  const { dir, video, nome } = prepared;
  fs.mkdirSync(inVideo(video, 'entrega'), { recursive: true });
  const file = inVideo(video, `entrega/${nome}.mp4`);
  if (otherBytes === null) fs.copyFileSync(inVideo(video, version.render), file);
  else fs.writeFileSync(file, otherBytes);
  assert.equal(run('registrar-video', dir, PROJETO, nome, json({ status: 'Entregue' })).out.recorded, true);
}

export const publish = ({ dir, nome }) => assert.equal(run('publicar', dir, PROJETO, nome, json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' })).out.published, true);

export const readCurve = ({ dir, nome }, { cliffs = CLIFFS, publishedLength = LENGTH_SECONDS } = {}) => assert.equal(
  registrarRetencao(dir, curveInput(curveWith(cliffs), { duracaoPublicadaSeg: publishedLength }), nome).recorded,
  true,
);

export function publishedWithOpinion(dir, nome, {
  pontos = [], semAssistir = false, cliffs = CLIFFS, withCurve = true, withOpinion = true, publishedLength = LENGTH_SECONDS, otherBytes = null,
} = {}) {
  const prepared = videoBuilding(dir, nome);
  const version = buildVersion(prepared, { bytes: `the render of ${nome}` });
  if (withOpinion) assert.equal(recordOpinion(dir, version.render, pontos, { semAssistir }, nome).recorded, true);
  deliver(prepared, version, { otherBytes });
  publish(prepared);
  if (withCurve) readCurve(prepared, { cliffs, publishedLength });
  return { ...prepared, version };
}

export function newVersion(prepared, bytes, pontos, { semAssistir = false } = {}) {
  const version = buildVersion(prepared, { bytes });
  assert.equal(recordOpinion(prepared.dir, version.render, pontos, { semAssistir }, prepared.nome).recorded, true);
  return version;
}

export function askForChanges(prepared) {
  assert.equal(openReview(prepared.dir, prepared.nome).opened, true);
  assert.equal(decide(prepared.dir, { decisao: 'pedir-mudancas', notas: ['mais ritmo'] }, prepared.nome).decided, true);
}

export const historyCalibration = (dir) => run('historico', dir, PROJETO).out.calibracao;

export const dropSpansOf = (dir, nome) => historyEntry(dir, nome).curvaDeRetencao.quedas
  .map(({ segundo, ateSegundo }) => [segundo, ateSegundo])
  .sort((first, second) => first[0] - second[0]);

export const codeRows = (group) => Object.fromEntries(group.porCodigo.map(({ codigo, proximas, semQueda }) => [codigo, [proximas, semQueda]]));

export const noCodeCounts = Object.fromEntries(CODIGOS_DO_ESPECTADOR.map((codigo) => [codigo, [0, 0]]));
