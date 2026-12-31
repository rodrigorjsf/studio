import fs from 'node:fs';
import path from 'node:path';
import { editarKit, merge } from './editar.mjs';
import { estado, nfc } from './estado.mjs';
import { validateKit } from './kit.mjs';
import { KIT } from './layout.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { findProjeto } from './projeto.mjs';

const USABLE_KITS = ['ok', 'aguardando-aprovacao'];

export function narradoProjeto(folder, nome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(nome));
  if (!projeto) return { refusal: { reason: 'unknown-projeto' } };
  if (!tem(projeto.tipo, 'canal')) return { refusal: { reason: semRecurso(projeto.tipo, 'canal'), projeto: projeto.id, tipo: projeto.tipo } };
  if (!USABLE_KITS.includes(projeto.kit)) return { refusal: { reason: 'kit-unusable', projeto: projeto.id, kit: projeto.kit } };
  return { projeto, dir: path.join(folder, 'projetos', findProjeto(folder, nome)) };
}

export function writeCanal(folder, nome, projeto, dir, canal) {
  if (projeto.kit === 'ok') {
    const edit = editarKit(folder, nome, JSON.stringify({ canal }));
    return edit.edited
      ? { change: { aprovadoEm: edit.aprovadoEm, videosKeepingTheirKit: edit.videosKeepingTheirKit } }
      : { refusal: { reason: edit.reason, errors: edit.errors ?? [edit.message] } };
  }
  const kitFile = path.join(dir, KIT);
  const kit = merge(JSON.parse(fs.readFileSync(kitFile, 'utf8')), { canal });
  const errors = validateKit(kit, dir, projeto.tipo);
  if (errors.length > 0) return { refusal: { reason: 'invalid', errors } };
  fs.writeFileSync(kitFile, `${JSON.stringify(kit, null, 2)}\n`);
  return { change: {} };
}
