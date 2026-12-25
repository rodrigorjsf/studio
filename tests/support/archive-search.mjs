import { setTimeout as sleep } from 'node:timers/promises';

export const KIT = 'Sober documentary look: archive photographs, muted colours, no decoration.';
export const DOSSIE = 'Dossier of sources: Pliny the Younger, letters VI.16 and VI.20, on the eruption of 79.';
export const SHOTS = [
  {
    cena: 4,
    inicio: 12.4,
    fim: 16.9,
    palavraGatilho: 'Pompeia',
    narracao: 'Em 79 d.C. o Vesúvio soterrou Pompeia.',
    fonte: 'wikimedia-commons',
    busca: 'Vesuvius eruption 79 AD painting',
    midia: 'imagem',
  },
  {
    cena: 5,
    inicio: 16.9,
    fim: 21,
    palavraGatilho: 'cinzas',
    narracao: 'As cinzas cobriram a cidade em poucas horas.',
    fonte: 'internet-archive',
    busca: 'volcanic ash cloud footage',
    midia: 'video',
    registro: 'ilustracao',
  },
];
export const PHOTO_ENTRY = {
  cena: 4,
  status: 'encontrado',
  tipo: 'imagem',
  arquivo: 'cena-4.jpg',
  fonte: 'wikimedia-commons',
  urls: { pagina: 'https://commons.wikimedia.org/wiki/File:Vesuvius_1822.jpg', arquivo: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Vesuvius_1822.jpg' },
  autor: 'Anonymous',
  licenca: 'PDM-1.0',
  urlDaLicenca: null,
  textoDaLicenca: 'Public domain: the author died more than 100 years ago.',
  credito: 'Anonymous, Vesuvius 1822, public domain, via Wikimedia Commons',
  usoComercial: true,
  somenteHotlink: false,
  modificado: false,
  porQueServe: 'An engraving of the eruption seen from the bay.',
};
export const NO_CLIP_ATTEMPTS = ['internet-archive', 'wikimedia-commons', 'pexels', 'pixabay', 'nasa'].map((fonte) => ({ midia: 'video', fonte, resultado: 'sem-resultado' }));
export const FILMED = {
  registro: 'ilustracao', gravadoEm: '1980', filmadoPor: 'US Geological Survey', cessao: null, comprova: null, revisaoPendente: false,
};
export const NO_SOURCE_ENTRY = {
  cena: 5,
  status: 'nenhum',
  motivo: 'No footage of an ash cloud under a free licence.',
  tentativas: [
    ...NO_CLIP_ATTEMPTS,
    { fonte: 'internet-archive', resultado: 'sem-resultado' },
    { fonte: 'wikimedia-commons', resultado: 'licenca-inadequada' },
    { fonte: 'smithsonian', resultado: 'sem-resultado' },
    { fonte: 'the-met', resultado: 'sem-resultado' },
    { fonte: 'pexels', resultado: 'bloqueada' },
    { fonte: 'pixabay', resultado: 'bloqueada' },
    { fonte: 'nasa', resultado: 'sem-resultado' },
    { fonte: 'esa-eso', resultado: 'sem-resultado' },
    { fonte: 'natural-earth', resultado: 'sem-resultado' },
  ],
};

export const resultOf = (result) => JSON.parse(result.content[0].text);

export async function untilAsked(agy, count) {
  for (let attempt = 0; attempt < 200 && agy.tasks().length < count; attempt += 1) await sleep(25);
}

export async function untilSettled(search, runId) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const polled = await search.poll(runId);
    if (polled.status !== 'running') return polled;
    await sleep(25);
  }
  throw new Error('the search never settled');
}

export const withoutOrder = (shots) => shots.map(({ ordem, ordemDaFotografia, ...shot }) => shot);
