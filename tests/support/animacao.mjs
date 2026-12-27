// A Narrado Vídeo in Construção with two `animacao` shots of one model, and the commands that draw them,
// judge them and say where they stand.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  PROJETO, VIDEO, planoNarrado, prepararVideo, writePlano, writeQuadros,
} from './construcao.mjs';
import { canalAprovado, runWithEnv } from './narrado.mjs';

export const MODEL = 'barco';
export const REALISTIC = 2;
export const EXPLANATORY = 4;
const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const FACTS = { modelo: MODEL, entende: 'o peso no alto faz o barco virar', medidas: ['24 m de comprimento (laudo, p. 3)'] };

export const SHOTS = [
  { tipo: 'arquivo', inicio: 0, fim: 1, visual: 'o porto', fonte: 'wikimedia-commons', busca: 'porto', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'animacao', nivel: 'realista', inicio: 1, fim: 3, visual: 'o barco no mar', ...FACTS, gatilho: { indice: 2, palavra: 'palavra2' } },
  { tipo: 'cartao', inicio: 3, fim: 4, visual: 'a data', texto: 'Dia 1', gatilho: { indice: 6, palavra: 'palavra6' } },
  { tipo: 'animacao', nivel: 'explicativa', inicio: 4, fim: 6, visual: 'o barco inclina', ...FACTS, gatilho: { indice: 8, palavra: 'palavra8' } },
];

export function write(video, file, content) {
  const target = path.join(video, ...file.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

// What the Dossiê says of how the boat looks, and the model held against it.
const CLAIMS = [
  { id: 'a01', frase: 'O barco tinha 24 metros de comprimento.' },
  { id: 'a02', frase: 'O casco era pintado de branco até a linha d’água.' },
  { id: 'a03', frase: 'A festa começou às nove da noite.' },
  { id: 'a04', frase: 'No convés de cima havia duas caixas d’água.' },
];
export const conferenceFile = `animacoes/${MODEL}/conferencia.json`;
export const conference = () => ({
  itens: [
    { parte: 'casco, de ponta a ponta', aspecto: 'medida', afirmacao: 'a01', dossie: 24, modelo: 24.4, unidade: 'm' },
    { parte: 'casco', aspecto: 'cor', afirmacao: 'a02', dossie: 'branco', modelo: '#F2F0EA' },
    { parte: 'janelas de cada bordo', aspecto: 'quantidade', base: 'fotografia de 1988', modelo: 9 },
    { parte: 'casaria', aspecto: 'epoca', base: 'fotografia de 1988', modelo: 'dois conveses fechados' },
  ],
  fora: { a04: 'o convés de cima não aparece neste enquadramento' },
});
export const writeConference = ({ video }, content = conference()) => write(video, conferenceFile, JSON.stringify(content));

export const numbersFile = (cena) => `animacoes/${MODEL}/numeros-0${cena}.json`;
export const numbers = (more = {}) => ({ contexto: { luz: 'dia', plano: 'barco inteiro' }, destaques: [{ objeto: 'caixas', contra: 'mar', segundo: 1 }], ...more });
export const writeNumbers = ({ video }, cena, content = numbers()) => write(video, numbersFile(cena), JSON.stringify(content));

export const scriptOf = (cena) => `animacoes/${MODEL}/cena-0${cena}.py`;

export function videoComAnimacoes({ approved = true, scripts = true, cenas = SHOTS } = {}) {
  const prepared = prepararVideo(canalAprovado(PROJETO), {
    duracao: 6, status: 'Construção', kit: { canal: { template: { planosPorMinuto: 40, loudnessLufs: -16 } }, movimento: { entradaMs: 300 } },
  });
  writeQuadros(prepared.video);
  const plano = planoNarrado({ ...prepared, cenas: structuredClone(cenas) });
  writePlano(prepared.video, approved ? { ...plano, aprovadoEm: APPROVED_AT, quadrosAprovadosEm: APPROVED_AT } : plano);
  if (scripts) {
    write(prepared.video, `animacoes/${MODEL}/modelo.py`, 'def montar(palco): pass  # casco #F2F0EA, escada #C8552A\n');
    write(prepared.video, 'dossie.json', JSON.stringify({ afirmacoes: CLAIMS }));
    writeConference(prepared);
    for (const cena of [REALISTIC, EXPLANATORY]) {
      write(prepared.video, scriptOf(cena), `def animar(palco): pass  # ${cena}\n`);
      writeNumbers(prepared, cena);
    }
  }
  return prepared;
}

export const readPlanoOf = ({ video }) => JSON.parse(fs.readFileSync(path.join(video, 'plano.json'), 'utf8'));
export const registroOf = ({ video }) => JSON.parse(fs.readFileSync(path.join(video, 'animacoes', 'animacoes.json'), 'utf8'));

export const animar = ({ dir }, blender, request, environment = {}) => runWithEnv(
  { ...blender.environment, ...environment }, 'animar', dir, PROJETO, VIDEO, blender.ffmpeg, blender.ffprobe, JSON.stringify(request),
).out;

const command = (name) => ({ dir }, input) => runWithEnv({}, name, dir, PROJETO, VIDEO, ...(input === undefined ? [] : [JSON.stringify(input)])).out;
export const registrarCritica = command('registrar-critica-3d');
export const receber = command('receber-imagens-geradas');
export const registrarAnimador = command('registrar-animador-3d');
export const andamento = command('andamento-das-animacoes');
export const standingOf = (prepared, cena) => andamento(prepared).cenas.find((shot) => shot.cena === cena);

export const point = (cena, more = {}) => ({
  cena, codigo: 'luz', peso: 'impede', segundo: 0.5, onde: 'no casco', ponto: 'o casco não tem sombra de contato', semMedida: 'falta a sombra', ...more,
});

// One judgement of `arquivo`; `pontos` is what the look found, and the verdict follows from it.
export const critique = (arquivo, etapa, olhar, pontos = []) => ({
  etapa, olhar, arquivos: [arquivo], pontos, veredito: pontos.some(({ peso }) => peso === 'impede') ? 'reprovado' : 'aprovado', naoConferido: [],
});

let executions = 0;
export function evolve({ video }, cena) {
  executions += 1;
  write(video, scriptOf(cena), `def animar(palco): pass  # ${cena}, execução ${executions}\n`);
}

const LOOKS = { [REALISTIC]: ['movimento', 'fatos', 'luz'], [EXPLANATORY]: ['fatos'] };

export const lastFileOf = (prepared, cena, etapa) => registroOf(prepared)[etapa === 'rascunho' ? 'rascunhos' : 'animacoes'].findLast((drawn) => drawn.cena === cena).arquivo;

export function judge(prepared, cena, etapa, pontos = [], looks = LOOKS[cena]) {
  const arquivo = lastFileOf(prepared, cena, etapa);
  const answers = looks.map((olhar) => registrarCritica(prepared, critique(arquivo, etapa, olhar, pontos.filter((found) => found.olhar === olhar).map(({ olhar: _, ...found }) => found))));
  answers.forEach((answer) => assert.equal(answer.recorded, true, JSON.stringify(answer)));
  return answers.at(-1).proximosPassos[0];
}

// Draws what is asked and answers its one shot.
export function draw(prepared, blender, cena, request = {}) {
  const out = animar(prepared, blender, { cenas: [cena], ...request });
  assert.equal(out.drawn, true, JSON.stringify(out));
  return out.cenas[0];
}

// The rounds before the clip of each level may be drawn.
export function reachClip(prepared, blender, cena) {
  draw(prepared, blender, cena, { rascunho: true });
  judge(prepared, cena, 'rascunho');
  evolve(prepared, cena);
  draw(prepared, blender, cena, { rascunho: true });
  if (cena === REALISTIC) judge(prepared, cena, 'rascunho');
}
