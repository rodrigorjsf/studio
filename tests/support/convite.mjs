import fs from 'node:fs';
import path from 'node:path';
import { inVideo, videoComRender, wordsOf } from './construcao.mjs';

export const SECONDS = 200;
export const WINDOW = { de: 100, ate: 160 };
export const LASTS = 5.5;
export const TENSE_SHOT = 12;
const FELT_SHOT = 13;
const CARD_SHOT = 15;
const SHOT_SECONDS = 10;
const WORDS_OF_A_SENTENCE = 10;
const WORDS_OF_A_CHAPTER = 40;
export const PALAVRAS = wordsOf(SECONDS * 2);

export const wordAt = (second) => ({ indice: second * 2, palavra: PALAVRAS[second * 2].w });

// A sentence every 5 seconds and a chapter every 20.
export const roteiroOf = (palavras = PALAVRAS) => palavras.reduce((text, { w }, index) => {
  const heading = index % WORDS_OF_A_CHAPTER === 0 ? `\n\n# Capítulo ${index / WORDS_OF_A_CHAPTER + 1}\n\n` : '';
  return `${text}${heading}${w}${index % WORDS_OF_A_SENTENCE === WORDS_OF_A_SENTENCE - 1 ? '. ' : ' '}`;
}, '');

function shotAt(index) {
  const n = index + 1;
  const inicio = index * SHOT_SECONDS;
  const place = { inicio, fim: inicio + SHOT_SECONDS, gatilho: wordAt(inicio) };
  if (n === CARD_SHOT) return { ...place, tipo: 'cartao', visual: 'cartão da data', texto: 'Dia 2', funcao: 'explicar' };
  return {
    ...place, tipo: 'ia', visual: `cena ${n}`, semRegistro: 'nenhuma fotografia sobreviveu', ativo: 'gerados/verde.png', funcao: n === FELT_SHOT ? 'sentir' : 'mostrar', reaproveitamento: 'a mesma imagem de propósito',
  };
}

export function writeFraming(fixture, framing) {
  const file = inVideo(fixture.video, 'construcao/enquadramento.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ cenas: { [TENSE_SHOT]: { clima: 'tensao' } }, ...framing })}\n`);
}

// 20 shots of 10 seconds. The window of the Convite holds a tense shot, one that is there to be felt and a card.
export function longVideoWithScript({ kit = {}, framing = {}, duracao = SECONDS } = {}) {
  const palavras = PALAVRAS.slice(0, duracao * 2);
  const fixture = videoComRender({
    duracao,
    palavras,
    cenas: Array.from({ length: duracao / SHOT_SECONDS }, (_, index) => shotAt(index)),
    assets: {},
    kit: { ...kit, canal: { template: { planosPorMinuto: 6, loudnessLufs: -16 }, ...kit.canal } },
  });
  fs.mkdirSync(inVideo(fixture.video, 'gerados'), { recursive: true });
  fs.writeFileSync(inVideo(fixture.video, 'gerados/verde.png'), 'verde');
  fs.writeFileSync(inVideo(fixture.video, 'roteiro.md'), roteiroOf(palavras));
  writeFraming(fixture, framing);
  return fixture;
}
