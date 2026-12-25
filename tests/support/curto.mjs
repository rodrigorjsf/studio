import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, shotList, videoComRender, videoPlanejando, writePlano,
} from './construcao.mjs';
import { wavBytes } from './fake-voices.mjs';
import { heardWords, listarNomes, toneSamples } from './narracao.mjs';
import { run, runWithEnv } from './narrado.mjs';
import { criticosAprovam } from './roteiro.mjs';

export const LONG_SECONDS = 120;
export const SAMPLE_RATE = 8000;
export const SHORT = 'Pompeia Curto 1';
export const FROM = 20;
export const TO = 130;

export const HOOK = 'Uma cidade sumiu em horas.';
export const HOOK_WORDS = ['Uma', 'cidade', 'sumiu', 'em', 'horas'];
export const OWN_SCRIPT = 'Em 79, Pompeia sumiu em horas. Ninguém teve tempo de fugir.';
const OWN_WORDS = ['Em', 'setenta', 'e', 'nove', 'Pompeia', 'sumiu', 'em', 'horas', 'Ninguém', 'teve', 'tempo', 'de', 'fugir'];
export const LONG_CLAIM = {
  id: 'a1', frase: 'Em 79 a cidade de Pompeia sumiu sob as cinzas em poucas horas.', fontes: [{ url: 'https://example.org/plinio', tipo: 'primaria' }],
};
export const RESTATED = { id: 'c1', frase: 'Em 79, Pompeia sumiu em horas.', de: ['a1'] };

export const wordRef = (palavras, indice) => ({ indice, palavra: palavras[indice].w });

export const stretchOf = (palavras, from, to, extra = {}) => ({ inicio: wordRef(palavras, from), fim: wordRef(palavras, to), ...extra });

export const promiseOf = (name) => ({ promessa: `Por que ${name} importa?`, entrega: `${name} entrega a resposta em um minuto.` });

export const withPromise = (name, request) => ({ ...promiseOf(name), ...request });

export const novoCurto = (dir, name, request) => run('novo-curto', dir, PROJETO, VIDEO, name, JSON.stringify(withPromise(name, request))).out;

export const longVideo = (options = {}) => videoPlanejando({ duracao: LONG_SECONDS, ...options });

export const folderOf = (dir, name) => path.join(dir, 'projetos', PROJETO, 'videos', name);

export const readJsonFile = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

export const wavSamples = (file) => (fs.statSync(file).size - 44) / 2;

export const ownScript = (extra = {}) => ({
  roteiro: OWN_SCRIPT, cenas: [2], afirmacoes: [RESTATED], ...extra,
});

export const withHook = (palavras, hook = HOOK) => stretchOf(palavras, FROM, TO, { gancho: hook });

export const montar = (dir, hearing, python, modelos) => runWithEnv(hearing, 'montar-curto', dir, PROJETO, SHORT, python, modelos).out;

export const montarDoRoteiro = (dir, speech) => montar(dir, speech.hearing(heardWords(OWN_WORDS)), speech.python, speech.modelos);

export const curtoJulgado = (dir, name = SHORT) => criticosAprovam(dir, name);

const narrateInto = (dir, file, seconds) => fs.writeFileSync(
  path.join(folderOf(dir, SHORT), 'narracao', file),
  wavBytes(toneSamples(seconds, 300, SAMPLE_RATE), SAMPLE_RATE),
);

export const narrateHook = (dir, seconds = 3) => narrateInto(dir, 'gancho.wav', seconds);

export const narrateOwnScript = (dir, seconds) => narrateInto(dir, 'roteiro-curto.wav', seconds);

export function longWithDossie() {
  const long = longVideo();
  const files = { 'ativos/a.png': 'a', 'ativos/b.png': 'b' };
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(long.video, name)), { recursive: true });
    fs.writeFileSync(path.join(long.video, name), content);
  }
  listarNomes(long.video, { comuns: ['Pompeia'] });
  const shot = (inicio, fim, ativo) => ({
    tipo: 'arquivo', inicio, fim, visual: 'cena', ativo,
  });
  writePlano(long.video, { cenas: [shot(0, 60, 'ativos/a.png'), shot(60, 120, 'ativos/b.png')] });
  fs.writeFileSync(path.join(long.video, 'dossie.json'), JSON.stringify({ schemaVersion: 1, afirmacoes: [LONG_CLAIM] }));
  return long;
}

export const archiveShot = (inicio, fim, extra = {}) => ({
  tipo: 'arquivo', inicio, fim, visual: 'foto', fonte: 'wikimedia-commons', busca: 'foto', ...extra,
});

export const LONG_SHOTS = [
  { tipo: 'arquivo', inicio: 0, fim: 60, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'ia', inicio: 60, fim: 120, visual: 'cena azul', semRegistro: 'sem fotografia', ativo: 'ativos/azul.png', gatilho: { indice: 120, palavra: 'palavra120' } },
];
export const LONG_ASSETS = { 'verde.png': '#20A060', 'azul.png': '#2050A0' };

export const SHOTS_PER_SHORT = 14;

export const shortShots = (words, duracao) => shotList({ duracao, palavras: words, shots: SHOTS_PER_SHORT }).map((shot) => {
  if (shot.tipo === 'arquivo') return { ...shot, ativo: 'ativos/verde.png' };
  if (shot.tipo === 'ia') return { ...shot, ativo: 'ativos/azul.png' };
  return shot;
});

export function curtoEmConstrucao({
  from = 20, to = 130, kit = { legendas: { ativas: false } }, assets = LONG_ASSETS,
} = {}) {
  const long = videoComRender({
    duracao: LONG_SECONDS, cenas: LONG_SHOTS, assets, kit,
  });
  const created = novoCurto(long.dir, SHORT, stretchOf(long.palavras, from, to));
  const video = folderOf(long.dir, SHORT);
  const words = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));
  const duracao = created.duracaoSeg;
  writePlano(video, {
    ...planoNarrado({ duracao, palavras: words, cenas: shortShots(words, duracao) }),
    aprovadoEm: '2026-11-30T12:00:00.000Z',
    quadrosAprovadosEm: '2026-11-30T12:00:00.000Z',
  });
  assert.equal(run('registrar-video', long.dir, PROJETO, SHORT, JSON.stringify({ status: 'Construção' })).out.recorded, true);
  return {
    dir: long.dir, video, words, duracao, created,
  };
}
