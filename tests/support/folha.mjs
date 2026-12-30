import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, recordAsset, videoPlanejando, wordsOf, writePlano,
} from './construcao.mjs';
import { run } from './narrado.mjs';

export { PROJETO, VIDEO };

export const BEATS = [
  { titulo: 'A manhã do desastre', palavras: 30 },
  { titulo: 'As últimas horas', palavras: 50 },
  { titulo: 'O que restou', palavras: 40 },
];

export const PRIMARY_SOURCE = {
  url: 'https://arquivo.example.org/cartas/plinio-a-tacito', titulo: 'Carta de Plínio a Tácito', editora: 'Arquivo Nacional', data: '106', tipo: 'primaria',
};
export const FIRST_SECONDARY = {
  url: 'https://jornal.example.com/vesuvio', titulo: 'O Vesúvio em 79', editora: 'Revista de História', data: '2019-05', tipo: 'secundaria', independente: true,
};
export const SECOND_SECONDARY = {
  url: 'https://universidade.example.edu/pompeia', titulo: 'Pompeia, a cidade soterrada', editora: 'Universidade de Nápoles', data: '2015', tipo: 'secundaria', independente: true,
};

export const CLAIMS = [
  { id: 'A1', frase: 'palavra0 palavra1', fontes: [PRIMARY_SOURCE] },
  { id: 'A2', frase: 'palavra40 palavra41', fontes: [FIRST_SECONDARY, SECOND_SECONDARY] },
  { id: 'A3', frase: 'palavra90 palavra91', fontes: [PRIMARY_SOURCE] },
];

export const manySources = (count) => Array.from({ length: count }, (_, index) => ({
  url: `https://acervo${index}.example.org/${'documento-do-inquerito-'.repeat(4)}${index}`,
  titulo: `Documento ${index} do inquérito sobre a erupção e as últimas horas da cidade`,
  editora: `Acervo ${index % 12}`,
  data: '2015-11-05',
  tipo: index === 40 ? 'primaria' : 'secundaria',
}));
// Every source backs one claim; the last one is primary and the one before it backs three.
export const claimsOf = (sources) => [
  ...sources.map((source, index) => ({ id: `A${index}`, frase: `palavra${index}`, fontes: [source] })),
  { id: 'B1', frase: 'palavra100', fontes: [sources.at(-2)] },
  { id: 'B2', frase: 'palavra101', fontes: [sources.at(-2), sources.at(-2)] },
];
export const lineOf = ({
  titulo, editora, data, url,
}) => `- ${titulo} (${editora}, ${data}) ${url}`;

export const REQUEST = {
  titulos: ['Pompeia: as últimas 24 horas', 'O dia em que Pompeia parou', 'Plínio viu tudo: a erupção de 79'],
  resumo: 'Em 79 d.C. o Vesúvio soterrou Pompeia em um dia. Este vídeo reconstrói as últimas horas da cidade a partir das cartas de Plínio.',
  tags: ['Pompeia', 'Vesúvio', 'erupção do Vesúvio', 'Plínio o Jovem', 'história antiga', 'tragédias históricas'],
  categoria: 'Educação',
};

export const MINIATURAS = ['entrega/miniatura-1.jpg', 'entrega/miniatura-2.jpg', 'entrega/miniatura-3.jpg'];

export const roteiroDe = (beats) => {
  let next = 0;
  return `${beats.map(({ titulo, palavras }) => `# ${titulo}\n\n${Array.from({ length: palavras }, () => `palavra${next++}`).join(' ')}.`).join('\n\n')}\n`;
};

export const cenasDoVideo = (duracao) => [
  { tipo: 'arquivo', inicio: 0, fim: duracao / 3, visual: 'fotografia de arquivo', fonte: 'wikimedia-commons', busca: 'vesuvio', ativo: 'ativos/vesuvio.png', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'ia', inicio: duracao / 3, fim: (2 * duracao) / 3, visual: 'a cidade ao amanhecer', semRegistro: 'nenhuma fotografia da cena sobreviveu', ativo: 'gerados/cidade.png', gatilho: { indice: 40, palavra: 'palavra40' } },
  { tipo: 'cartao', inicio: (2 * duracao) / 3, fim: duracao, visual: 'cartão com a data', texto: 'Dia 2', gatilho: { indice: 80, palavra: 'palavra80' } },
];

export const writeFile = (video, relative, content) => {
  const file = path.join(video, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

export const writeDossie = (video, afirmacoes = CLAIMS) => writeFile(video, 'dossie.json', `${JSON.stringify({ schemaVersion: 1, afirmacoes, aprovadoEm: '2026-11-30T10:00:00.000Z' }, null, 2)}\n`);

export const writeThumbnails = (video, names = MINIATURAS) => names.forEach((name) => writeFile(video, name, `miniatura ${name}`));

export function videoParaEmbalar({
  beats = BEATS, claims = CLAIMS, thumbnails = MINIATURAS, recorded = true, status = 'Aprovado', kit = {},
} = {}) {
  const total = beats.reduce((sum, { palavras }) => sum + palavras, 0);
  const palavras = wordsOf(total);
  const duracao = palavras.length * 0.5;
  const prepared = videoPlanejando({
    duracao, palavras, status, kit,
  });
  const { video, dir } = prepared;
  writeFile(video, 'roteiro.md', roteiroDe(beats));
  writeDossie(video, claims);
  writeFile(video, 'ativos/vesuvio.png', 'vesuvio');
  writeFile(video, 'gerados/cidade.png', 'cidade');
  if (recorded) recordAsset(dir, 'ativos/vesuvio.png', 1);
  writePlano(video, planoNarrado({ duracao, palavras, cenas: cenasDoVideo(duracao) }));
  writeThumbnails(video, thumbnails);
  return { ...prepared, duracao, palavras };
}

export const folha = (dir, request = REQUEST, video = VIDEO) => run('folha-de-publicacao', dir, PROJETO, video, JSON.stringify(request));

export function embalar(dir, video) {
  writeFile(video, 'roteiro.md', roteiroDe([{ titulo: 'Abertura', palavras: 12 }]));
  writeDossie(video);
  writeThumbnails(video);
  return folha(dir).out;
}
