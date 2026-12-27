import fs from 'node:fs';
import path from 'node:path';
import { clipReceiptRefusal, learnFromClip } from './animacao-andamento.mjs';
import { isAnimation } from './animacao-plano.mjs';
import {
  ANIMACOES, GENERATED_FILE, GERADOS, generatedKindOf,
} from './layout.mjs';
import { readPlano, receivedPlano, savePlano } from './plano.mjs';
import { isText, parseJsonObject } from './valores.mjs';
import { findVideo } from './video.mjs';

const SCENE_NUMBER = /^[1-9]\d*$/;
// What the studio makes itself for a shot, by the shot's kind: the folder it lands in and its files.
const MADE_BY_KIND = {
  ia: { pasta: GERADOS, isMade: (name) => GENERATED_FILE.test(name), what: 'an image or clip', example: `${GERADOS}/03_porto.jpg` },
  animacao: { pasta: ANIMACOES, isMade: (name) => GENERATED_FILE.test(name) && generatedKindOf(name) === 'clip', what: 'a clip', example: `${ANIMACOES}/12_barco.mp4` },
};

function imagesProblem(images) {
  const entries = Object.entries(images);
  if (entries.length === 0) return 'name at least one generated shot, as {"<cena>": "gerados/<file>"}';
  const badScene = entries.find(([cena]) => !SCENE_NUMBER.test(cena));
  if (badScene) return `"${badScene[0]}" is not a scene number: key each file by the number of its shot`;
  const badFile = entries.find(([, file]) => !isText(file));
  return badFile ? `the file of cena ${badFile[0]} must be a path from the Vídeo folder, like "${GERADOS}/03_porto.jpg"` : null;
}

function fileRefusal(dir, cena, file, { pasta, isMade, what, example }) {
  const [folder, name, ...rest] = file.split('/');
  if (folder !== pasta || rest.length > 0 || !isMade(name ?? '')) {
    return { reason: 'not-generated', cena, message: `the file of cena ${cena} must be ${what} directly inside "${pasta}/", like "${example}"` };
  }
  if (!fs.statSync(path.join(dir, pasta, name), { throwIfNoEntry: false })?.isFile()) {
    return { reason: 'asset-not-found', cena, message: `there is no file at ${file} in the Vídeo folder: record only what was saved there` };
  }
  return null;
}

function receiveImage({
  cena, file, shot, dir, document,
}) {
  if (!Object.hasOwn(MADE_BY_KIND, shot?.tipo ?? '')) {
    return { refusal: { reason: 'not-ia-shot', cena, tipo: shot?.tipo ?? null, message: `cena ${cena} is not an ia or animacao shot of the Plano, so nothing the studio made belongs to it` } };
  }
  const refusal = fileRefusal(dir, cena, file, MADE_BY_KIND[shot.tipo]);
  if (refusal) return { refusal };
  if (shot.ativo === file) return { shot, escrita: null };
  const notYet = isAnimation(shot) ? clipReceiptRefusal({ dir, document }, cena, file) : null;
  return notYet ? { refusal: notYet } : { shot: { ...shot, ativo: file }, escrita: { cena, ativo: file } };
}

function receiveAll(images, { document, dir }) {
  const received = { cenas: [...document.cenas], escritas: [], recusas: [] };
  Object.entries(images).forEach(([cena, file]) => {
    const number = Number(cena);
    const result = receiveImage({
      cena: number, file: file.trim(), shot: received.cenas[number - 1], dir, document,
    });
    if (result.refusal) {
      received.recusas.push(result.refusal);
      return;
    }
    received.cenas[number - 1] = result.shot;
    if (result.escrita) received.escritas.push(result.escrita);
  });
  return received;
}

export function receberImagensGeradas(folder, projetoNome, videoNome, imagensText) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { received: false, ...found.refusal };
  const { projeto, video, dir } = found;
  const refuse = (reason, details = {}) => ({
    received: false, reason, projeto, video, ...details,
  });
  const parsed = parseJsonObject(imagensText, 'the file of each generated shot, under its scene number');
  const problem = parsed.problem ?? imagesProblem(parsed.value);
  if (problem) return refuse('invalid-imagens', { message: problem });
  const { data, reason } = readPlano(dir);
  if (reason) return refuse(reason);

  const received = receiveAll(parsed.value, { document: { ...data, cenas: Array.isArray(data.cenas) ? data.cenas : [] }, dir });
  const checked = receivedPlano(found, data, received);
  if (checked.reason) return refuse(checked.reason, checked.details);
  const { escritas } = received;
  if (escritas.length > 0) savePlano(dir, checked.resulting);
  const padroes = escritas.filter(({ cena }) => isAnimation(data.cenas[cena - 1])).flatMap(({ cena, ativo }) => {
    const learned = learnFromClip({ dir, document: data, video }, cena, ativo);
    return learned ? [{ cena, ...learned }] : [];
  });
  return {
    received: true, projeto, video, escritas, ...(padroes.length > 0 && { padroes }),
  };
}
