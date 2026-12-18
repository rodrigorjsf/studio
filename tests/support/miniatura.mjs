import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, estudioComTemplate, prepararVideo, videoFolderOf,
} from './construcao.mjs';
import { canalAprovado, repoRoot, run } from './narrado.mjs';
import { ESCOLHA, json } from './tema.mjs';
import { solidImage } from './tools.mjs';

export { APOSTA, ESCOLHA } from './tema.mjs';
export { PROJETO, VIDEO };

export const FONT_FIXTURE = path.join(repoRoot, 'tests', 'fixtures', 'fontes', 'Quadrada.ttf');
export const KIT_FONT = 'kit/fontes/Quadrada.ttf';
export const ART = 'gerados/miniatura-1.jpg';
export const ART_COLOR = '#2B4C7E';

export const ESTILO = {
  fonte: { familia: 'Quadrada', peso: 700, arquivo: KIT_FONT },
  cores: { claro: '#F5F0E6', escuro: '#101010', destaque: '#FFC400' },
  caixa: { margemX: 28, margemY: 8 },
  moldura: 10,
  inclinacao: -2.5,
  areaEscura: {
    x: 0, y: 0.5, largura: 0.72, altura: 0.5,
  },
  layouts: ['colagem'],
};

export function installKitFont(dir) {
  const target = path.join(dir, 'projetos', PROJETO, ...KIT_FONT.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(FONT_FIXTURE, target);
}

export function editKit(dir, edit) {
  const answer = run('editar-kit', dir, PROJETO, json(edit)).out;
  assert.equal(answer.edited, true, json(answer));
}

export function canalComEstilo(estilo = ESTILO) {
  const dir = canalAprovado(PROJETO);
  installKitFont(dir);
  editKit(dir, { canal: { miniatura: estilo } });
  return dir;
}

export function videoComEstilo({
  estilo = ESTILO, art = ART, artColor = ART_COLOR, withTemplate = false,
} = {}) {
  const dir = canalAprovado(PROJETO, withTemplate ? estudioComTemplate() : undefined);
  installKitFont(dir);
  if (estilo) editKit(dir, { canal: { miniatura: estilo } });
  const prepared = prepararVideo(dir, { duracao: 6 });
  if (art) solidImage(path.join(videoFolderOf(dir), ...art.split('/')), artColor, '1376x768');
  return prepared;
}

export function chooseTopic(dir, escolha = ESCOLHA, status = 'Planejamento') {
  const moves = [['registrar-video', json({ status: 'Ideia' })], ['escolher-tema', json(escolha)], ['registrar-video', json({ status })]];
  for (const [command, input] of moves) {
    const out = run(command, dir, PROJETO, VIDEO, input).out;
    assert.equal(out.recorded ?? out.chosen, true, json(out));
  }
}
