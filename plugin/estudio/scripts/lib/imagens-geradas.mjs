import fs from 'node:fs';
import path from 'node:path';
import { GENERATED_FILE, GERADOS, PLANO } from './layout.mjs';
import { checkedPlano, readPlano } from './plano.mjs';
import { isText, parseJsonObject } from './valores.mjs';
import { findVideo } from './video.mjs';

const SCENE_NUMBER = /^[1-9]\d*$/;

function imagesProblem(images) {
  const entries = Object.entries(images);
  if (entries.length === 0) return 'name at least one generated shot, as {"<cena>": "gerados/<file>"}';
  const badScene = entries.find(([cena]) => !SCENE_NUMBER.test(cena));
  if (badScene) return `"${badScene[0]}" is not a scene number: key each file by the number of its shot`;
  const badFile = entries.find(([, file]) => !isText(file));
  return badFile ? `the file of cena ${badFile[0]} must be a path from the Vídeo folder, like "${GERADOS}/03_porto.jpg"` : null;
}

function fileRefusal(dir, cena, file) {
  const [folder, name, ...rest] = file.split('/');
  if (folder !== GERADOS || rest.length > 0 || !GENERATED_FILE.test(name ?? '')) {
    return { reason: 'not-generated', cena, message: `the file of cena ${cena} must be an image or clip directly inside "${GERADOS}/", like "${GERADOS}/03_porto.jpg"` };
  }
  if (!fs.statSync(path.join(dir, GERADOS, name), { throwIfNoEntry: false })?.isFile()) {
    return { reason: 'asset-not-found', cena, message: `there is no file at ${file} in the Vídeo folder: record only what the Artista generativo saved` };
  }
  return null;
}

function receiveImage({ cena, file, shot, dir }) {
  if (shot?.tipo !== 'ia') {
    return { refusal: { reason: 'not-ia-shot', cena, tipo: shot?.tipo ?? null, message: `cena ${cena} is not an ia shot of the Plano, so no generated image belongs to it` } };
  }
  const refusal = fileRefusal(dir, cena, file);
  if (refusal) return { refusal };
  return shot.ativo === file ? { shot, escrita: null } : { shot: { ...shot, ativo: file }, escrita: { cena, ativo: file } };
}

function receiveAll(images, { cenas, dir }) {
  const received = { cenas: [...cenas], escritas: [], recusas: [] };
  Object.entries(images).forEach(([cena, file]) => {
    const number = Number(cena);
    const result = receiveImage({ cena: number, file: file.trim(), shot: received.cenas[number - 1], dir });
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

  const { cenas, escritas, recusas } = receiveAll(parsed.value, { cenas: Array.isArray(data.cenas) ? data.cenas : [], dir });
  if (recusas.length > 0) return refuse(recusas[0].reason, { ...recusas[0], recusas });
  const resulting = { ...data, cenas };
  const check = checkedPlano(found, resulting);
  if (!check.checked) return refuse(check.reason);
  if (!check.pronto.plano) return refuse('not-ready', { problemas: check.problemas.plano });
  if (escritas.length > 0) fs.writeFileSync(path.join(dir, PLANO), `${JSON.stringify(resulting, null, 2)}\n`);
  return {
    received: true, projeto, video, escritas,
  };
}
