import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLANO_VEREDITOS } from '../../plugin/estudio/scripts/lib/layout.mjs';
import {
  CHANNEL_LOOK, PROJETO, VIDEO, pastaDoVideo, planoNarrado, videoPlanejando, writePlano, writeQuadros,
} from './construcao.mjs';
import { run } from './narrado.mjs';
import { ESCOLHA, json } from './tema.mjs';

export const ESPECTADOR = 'critico-do-espectador';
export const CODIGOS_DO_ESPECTADOR = ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor'];
export const CUSTO_DO_ESPECTADOR = { tokens: 0, segundos: 95 };

const SINGLE_GATE_KIT = { canal: { visual: CHANNEL_LOOK.visual, template: { planosPorMinuto: 9, loudnessLufs: -16 } } };

export const motivo = (codigo = 'trecho-parado', cena = 3, texto = 'a cena fica parada sem nada de novo por onze segundos') => ({ codigo, cena, motivo: texto });

export const turnoDoEspectador = (veredito, motivos = [], extra = {}) => JSON.stringify({
  critico: ESPECTADOR, etapa: 'plano', veredito, motivos, custo: CUSTO_DO_ESPECTADOR, ...extra,
});

export const registrarDoEspectador = (dir, text, video = VIDEO) => run('registrar-veredito', dir, PROJETO, video, text).out;

export const espectadorAprova = (dir, extra = {}) => registrarDoEspectador(dir, turnoDoEspectador('aprovado', [], extra));

export const espectadorReprova = (dir, motivos = [motivo()], extra = {}) => registrarDoEspectador(dir, turnoDoEspectador('reprovado', motivos, extra));

export function videoComPlano({ comAposta = false, kit = SINGLE_GATE_KIT, status = 'Planejamento' } = {}) {
  const fixture = videoPlanejando({ kit, status });
  writeQuadros(fixture.video);
  writePlano(fixture.video, planoNarrado(fixture));
  if (comAposta) chooseTopic(fixture.dir, status);
  return fixture;
}

function chooseTopic(dir, status) {
  const moves = [['registrar-video', json({ status: 'Ideia' })], ['escolher-tema', json(ESCOLHA)], ['registrar-video', json({ status })]];
  for (const [command, input] of moves) {
    const out = run(command, dir, PROJETO, VIDEO, input).out;
    assert.equal(out.recorded ?? out.chosen, true, json(out));
  }
}

export const planoFile = (fixture) => path.join(fixture.video, 'plano.json');

export const planoOf = (fixture) => JSON.parse(fs.readFileSync(planoFile(fixture), 'utf8'));

export function changePlano(fixture, change) {
  const plano = planoOf(fixture);
  change(plano);
  writePlano(fixture.video, plano);
}

export const withShots = (fixture, shots) => changePlano(fixture, (plano) => { plano.cenas = planoNarrado({ ...fixture, shots }).cenas; });

export const registroDoPlano = (fixture) => path.join(fixture.video, PLANO_VEREDITOS);

export const turnosDoPlano = (fixture) => JSON.parse(fs.readFileSync(registroDoPlano(fixture), 'utf8')).turnos;

export const aprovarPlanoDe = (fixture, etapa = 'plano-e-quadros') => run('aprovar-plano', fixture.dir, PROJETO, VIDEO, etapa).out;

export const statusDoPlano = (fixture) => run('estado', fixture.dir).out.projetos.find((projeto) => projeto.id === PROJETO).videos.find((video) => video.id === VIDEO).status;

const documentoFile = (fixture) => path.join(pastaDoVideo(fixture.dir), 'video.md');

export const documentoDoVideo = (fixture) => fs.readFileSync(documentoFile(fixture), 'utf8');

export const markAsShort = (fixture) => fs.writeFileSync(documentoFile(fixture), documentoDoVideo(fixture).replace(/^status: /m, 'videoLongo: Outro Vídeo\nstatus: '));
