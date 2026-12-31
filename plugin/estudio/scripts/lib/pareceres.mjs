// `registrar-parecer`: the verdict of the Crítico de ficção on one thing of a story, before it is shown
// to her or paid for. Each verdict keeps a digest of what was read, so it stops counting the moment that
// changes, and three rejections in a row take the matter to her.
import fs from 'node:fs';
import path from 'node:path';
import { PARECERES } from './layout.mjs';
import { CRITICO_DE_FICCAO_MAX_REJEICOES } from './limites.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { holding, writeRecord } from './registro-compartilhado.mjs';
import { contextOf, itemsOf } from './registros.mjs';
import { requestOf } from './registros-de-trilha.mjs';
import { takeOf } from './tomadas.mjs';
import {
  addTurnToInternalCounters, afterTurn, costProblem, digestOf, nextStep,
} from './turnos.mjs';
import {
  isFile, isLine, nowOf, parseJsonObject, readJson,
} from './valores.mjs';

const INPUTS = ['olhar', 'alvo', 'veredito', 'motivos', 'comentarios', 'custo'];
const VEREDITOS = ['aprovado', 'reprovado'];
const RULE = 'quebra-de-regra';
const TUDO = 'tudo';

const itemDigest = (name, context, item) => itemsOf(name, context).find((entry) => entry.item === item)?.impressao;
const allDigests = (name, context) => itemsOf(name, context).map(({ item, impressao }) => [item, impressao]);

// What each look judges: the codes that reject, and the digest of its target as it is now, undefined
// when there is no such target.
const OLHARES = {
  tema: {
    codigos: ['repete-historia', 'depende-do-anterior', 'virada-decorativa', 'sem-conflito', RULE],
    impressao(alvo, { ler }) {
      const ideia = ler('ideias').ideias[alvo];
      if (!ideia) return undefined;
      const { situacao, palavrasDela, video, ...story } = ideia;
      return digestOf(JSON.stringify(story));
    },
  },
  continuidade: {
    codigos: ['contradiz-estado', 'pista-sem-paga', 'fora-da-epoca', 'nada-muda', RULE],
    impressao: (alvo, context) => itemDigest('continuidade', context, alvo),
  },
  trilha: {
    recurso: 'trilha-propria',
    codigos: ['pedido-vago', 'pede-imitacao', 'tema-irreconhecivel', 'fora-do-limite', 'nao-serve-a-cena', RULE],
    impressao(alvo, { ler }) {
      const [tema, versao] = alvo.split('/');
      const { temas, identidade } = ler('trilha');
      const found = temas[tema]?.versoes?.[versao];
      return found && digestOf(JSON.stringify([identidade, requestOf(found)]));
    },
  },
  prontidao: {
    recurso: 'video-gerado',
    doVideo: true,
    codigos: ['plano-ambiguo', 'acao-demais', 'sem-referencia', 'salto-de-continuidade', 'nao-cabe-no-tempo', 'musica-atrapalha', 'pede-texto-ou-marca', RULE],
    impressao: (alvo, context) => (alvo === TUDO
      ? digestOf(JSON.stringify([...allDigests('decupagem', context), ...allDigests('esboco', context), ...allDigests('trilha-do-video', context)]))
      : undefined),
  },
  tomada: {
    recurso: 'video-gerado',
    codigos: ['personagem-diferente', 'acao-errada', 'defeito-de-imagem', 'salto-de-continuidade', 'texto-na-imagem', RULE],
    impressao(alvo, { projetoDir }) {
      const take = takeOf(projetoDir, alvo);
      const file = take && path.join(projetoDir, take.arquivo);
      return file && isFile(file) ? digestOf(fs.readFileSync(file).toString('base64')) : undefined;
    },
  },
};
export const OLHAR_NAMES = Object.keys(OLHARES);

const fileOf = ({ projetoDir }) => path.join(projetoDir, PARECERES);
const isDamaged = (file) => fs.existsSync(file) && !Array.isArray(readJson(file)?.pareceres);
const verdictsOf = (context) => (isDamaged(fileOf(context)) ? [] : readJson(fileOf(context))?.pareceres ?? []);

const sameTarget = ({ olhar, alvo, video }, context) => (entry) => entry.olhar === olhar && entry.alvo === alvo
  && (OLHARES[olhar].doVideo !== true || entry.video === (video ?? context.video));

// The last verdict of a look on a target, and whether it still speaks of what is there now.
export function parecerDe(context, olhar, alvo) {
  const last = verdictsOf(context).filter(sameTarget({ olhar, alvo }, context)).at(-1);
  if (!last) return null;
  const { veredito, motivos, escalado, impressao } = last;
  return {
    veredito, motivos, escalado, atual: impressao === OLHARES[olhar].impressao(alvo, context),
  };
}

export const isApprovedNow = (parecer) => parecer?.veredito === 'aprovado' && parecer.atual;

function inputProblem(input) {
  const other = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (other) return `${other} is not an input of registrar-parecer (${INPUTS.join(', ')})`;
  const { olhar, alvo, veredito, motivos = [], comentarios = [], custo } = input;
  if (!Object.hasOwn(OLHARES, olhar)) return `olhar must be one of: ${OLHAR_NAMES.join(', ')}`;
  if (!isLine(alvo)) return 'alvo must name what was judged';
  if (!VEREDITOS.includes(veredito)) return `veredito must be one of: ${VEREDITOS.join(', ')}`;
  if (![motivos, comentarios].every((list) => Array.isArray(list) && list.every(isLine))) return 'motivos and comentarios must be lists of lines';
  if ((veredito === 'reprovado') !== (motivos.length > 0)) return 'a rejection has motivos, and an approval has none: what does not reject goes in comentarios';
  const { codigos } = OLHARES[olhar];
  const loose = motivos.find((motivo) => !codigos.some((codigo) => motivo.startsWith(`${codigo}:`)));
  if (loose) return `every motivo of ${olhar} starts with its code and a colon (${codigos.join(', ')}): "${loose}" does not`;
  return costProblem(custo);
}

export function registrarParecer(folder, projetoNome, inputText, videoNome) {
  const { value: input, problem: notJson } = parseJsonObject(inputText, INPUTS.join(', '));
  const problem = notJson ?? inputProblem(input);
  if (problem) return { registered: false, reason: 'invalid-input', message: problem };
  const { olhar, alvo, veredito, motivos = [], comentarios = [], custo } = input;
  const context = contextOf(folder, projetoNome, videoNome);
  if (context.refusal) return { registered: false, ...context.refusal };
  const { projeto, tipo, video, videoDir } = context;
  const { recurso = 'historia', doVideo } = OLHARES[olhar];
  if (!tem(tipo, recurso)) return { registered: false, reason: semRecurso(tipo, recurso), projeto, tipo };
  if (doVideo && !video) return { registered: false, reason: 'needs-video', projeto, message: `${olhar} judges one Vídeo: name it` };
  const impressao = OLHARES[olhar].impressao(alvo, context);
  if (impressao === undefined) return { registered: false, reason: 'unknown-target', projeto, olhar, alvo };
  return holding(fileOf(context), () => {
    if (isDamaged(fileOf(context))) return { registered: false, reason: 'damaged', projeto, arquivo: PARECERES };
    const earlier = verdictsOf(context);
    const previous = earlier.filter(sameTarget({ olhar, alvo, video }, context)).at(-1);
    const { rejeicoesSeguidas, escalado } = afterTurn(previous, { rejeitado: veredito === 'reprovado', limite: CRITICO_DE_FICCAO_MAX_REJEICOES, cede: false });
    const entry = {
      olhar, alvo, ...(video && { video }), veredito, motivos, comentarios, impressao, rejeicoesSeguidas, escalado, custo, em: nowOf().toISOString(),
    };
    writeRecord(fileOf(context), { schemaVersion: 1, pareceres: [...earlier, entry] });
    if (videoDir) addTurnToInternalCounters(videoDir, custo);
    return {
      registered: true, projeto, ...(video && { video }), olhar, alvo, veredito, rejeicoesSeguidas, escalado, proximo: nextStep({ veredito, escalado }),
    };
  });
}
