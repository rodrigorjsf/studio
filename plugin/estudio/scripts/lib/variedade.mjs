import fs from 'node:fs';
import { aprovarAutomatico } from './autonomia.mjs';
import { readInput } from './creditos.mjs';
import { estado } from './estado.mjs';
import {
  LAYOUT_DA_COLAGEM, arcsOf, kitOfVideo, openingsOf, thumbnailStyleOf, titleFormulasOf,
} from './kit.mjs';
import { VARIEDADE } from './layout.mjs';
import { VARIEDADE_JANELA, VARIEDADE_MIX_TOLERANCIA } from './limites.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { NARRADO_SCENES, round } from './plano-narrado.mjs';
import { historico } from './publicado.mjs';
import {
  STAGES, TEXT_TRAITS, TRAITS, traitsOf, varietyRecordOf,
} from './variedade-tracos.mjs';
import {
  isLine, isObject, nowOf, sameText,
} from './valores.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';

const CHEAPEST_FIRST = {
  tema: ['formulaDoTitulo', 'abertura', 'arco', 'layouts', 'mix'],
  plano: ['mix', 'layouts', 'formulaDoTitulo', 'abertura', 'arco'],
};

const similarMix = (current, older) => NARRADO_SCENES.every((kind) => round(Math.abs((current[kind] ?? 0) - (older[kind] ?? 0))) <= VARIEDADE_MIX_TOLERANCIA);

function repetitionsOf(trait, current, readable) {
  if (trait === 'mix') {
    const em = readable.filter(({ value }) => similarMix(current, value)).map(({ video }) => video);
    return em.length > 0 ? [{ traco: trait, valor: current, em }] : [];
  }
  if (trait === 'layouts') {
    return current.filter((layout) => layout !== LAYOUT_DA_COLAGEM).flatMap((layout) => {
      const em = readable.filter(({ value }) => value.includes(layout)).map(({ video }) => video);
      return em.length > 0 ? [{ traco: trait, valor: layout, em }] : [];
    });
  }
  const em = readable.filter(({ value }) => sameText(value, current)).map(({ video }) => video);
  return em.length > 0 ? [{ traco: trait, valor: current, em }] : [];
}

const kitOptionsOf = (kit) => ({
  abertura: openingsOf(kit),
  arco: arcsOf(kit).map(({ nome }) => nome),
  formulaDoTitulo: titleFormulasOf(kit),
  layouts: (thumbnailStyleOf(kit)?.layouts ?? []).filter((layout) => layout !== LAYOUT_DA_COLAGEM),
  mix: null,
});

function suggestionOf(stage, repetido, options, window) {
  const trait = CHEAPEST_FIRST[stage].find((name) => repetido.some(({ traco }) => traco === name));
  if (!trait) return null;
  if (options[trait] === null) return { traco: trait, opcoes: null, opcoesNoKit: null };
  const used = window.flatMap(({ tracos }) => [tracos?.[trait] ?? []].flat());
  return {
    traco: trait,
    opcoes: options[trait].filter((option) => !used.some((value) => sameText(value, option))),
    opcoesNoKit: options[trait].length,
  };
}

function windowOf(history, video) {
  const index = history.videos.findIndex((entry) => entry.video === video);
  return history.videos
    .slice(0, index)
    .filter((entry) => entry.videoLongo === null && entry.tema !== null)
    .slice(-VARIEDADE_JANELA);
}

function compare({
  stage, dir, history, video, current,
}) {
  const window = windowOf(history, video);
  const options = kitOptionsOf(kitOfVideo(dir));
  const known = TRAITS.filter((trait) => current[trait] !== null);
  const repetido = known.flatMap((trait) => {
    const readable = window.filter((entry) => entry.tracos?.[trait] != null).map((entry) => ({ video: entry.video, value: entry.tracos[trait] }));
    return repetitionsOf(trait, current[trait], readable);
  });
  const semLeitura = window
    .map((entry) => ({ video: entry.video, tracos: known.filter((trait) => entry.tracos?.[trait] == null) }))
    .filter(({ tracos }) => tracos.length > 0);
  return {
    etapa: stage,
    janela: { maximo: VARIEDADE_JANELA, videos: window.map((entry) => entry.video) },
    tracos: current,
    repete: repetido.length > 0,
    repetido,
    semLeitura,
    semTraco: TRAITS.filter((trait) => current[trait] === null),
    foraDoKit: TEXT_TRAITS.filter((trait) => current[trait] !== null && options[trait].length > 0 && !options[trait].some((option) => sameText(option, current[trait]))),
    opcoes: options,
    variar: suggestionOf(stage, repetido, options, window),
  };
}

function traitsProblem(traits) {
  if (traits === undefined) return null;
  if (!isObject(traits)) return `tracos must be an object with ${TEXT_TRAITS.join(', ')}`;
  const other = Object.keys(traits).find((key) => !TEXT_TRAITS.includes(key));
  if (other) return `${other} cannot be given here (${TEXT_TRAITS.join(', ')}): the layouts and the mix are read from the Vídeo itself`;
  const notLine = TEXT_TRAITS.find((trait) => trait in traits && !isLine(traits[trait]));
  return notLine ? `tracos.${notLine} must be one line of text, the name of the option in the Kit` : null;
}

function requestOf(text, accepted) {
  const { input, problem } = readInput(text, accepted, ['etapa']);
  if (problem) return { problem };
  if (!STAGES.includes(input.etapa)) return { problem: `etapa must be one of ${STAGES.join(', ')}` };
  const traitsIssue = traitsProblem(input.tracos);
  if (traitsIssue) return { problem: traitsIssue };
  if ('seguiu' in input && typeof input.seguiu !== 'boolean') return { problem: 'seguiu must be true or false' };
  if ('decisao' in input && !isLine(input.decisao)) return { problem: 'decisao must be one pt-BR line: what you chose and the alternative' };
  const traits = Object.fromEntries(Object.entries(input.tracos ?? {}).map(([trait, value]) => [trait, value.trim()]));
  return { input, traits };
}

function situationOf(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir } = found;
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (!tem(found.tipo, 'canal')) return { refusal: { reason: semRecurso(found.tipo, 'canal'), projeto, video } };
  if (isShort(record)) return { refusal: { reason: 'not-long-video', projeto, video, videoLongo: record.videoLongo } };
  const { read, ...history } = historico(folder, projetoNome);
  if (!read) return { refusal: history };
  return { projeto, video, dir, history };
}

export function conferirVariedade(folder, projetoNome, videoNome, requestText) {
  const { input, traits, problem } = requestOf(requestText, ['etapa', 'tracos']);
  if (problem) return { checked: false, reason: 'invalid-input', message: problem };
  const situation = situationOf(folder, projetoNome, videoNome);
  if (situation.refusal) return { checked: false, ...situation.refusal };
  const {
    projeto, video, dir, history,
  } = situation;
  const current = { ...traitsOf(dir), ...traits };
  return {
    checked: true, projeto, video, ...compare({
      stage: input.etapa, dir, history, video, current,
    }),
  };
}

function goingOnRefusal(folder, projetoNome, videoNome, input) {
  const { autonomia } = estado(folder).perfil ?? {};
  if (autonomia !== 'alta') return null;
  if (!isLine(input.decisao)) return { reason: 'invalid-input', message: 'decisao must be one pt-BR line, what you chose and the alternative: under Autonomia alta going on is one of your decisions' };
  const { approved, ...refusal } = aprovarAutomatico(folder, projetoNome, videoNome, 'decisao', JSON.stringify({ decisao: input.decisao }));
  return approved ? null : refusal;
}

export function registrarVariedade(folder, projetoNome, videoNome, requestText) {
  const { input, traits, problem } = requestOf(requestText, ['etapa', 'tracos', 'seguiu', 'decisao']);
  if (problem) return { recorded: false, reason: 'invalid-input', message: problem };
  const situation = situationOf(folder, projetoNome, videoNome);
  if (situation.refusal) return { recorded: false, ...situation.refusal };
  const {
    projeto, video, dir, history,
  } = situation;
  const kept = varietyRecordOf(dir);
  const recordedTraits = { ...kept.tracos, ...traits };
  const comparison = compare({
    stage: input.etapa, dir, history, video, current: { ...traitsOf(dir), ...recordedTraits },
  });
  const wentOn = input.seguiu === true && comparison.repete;
  const refusal = wentOn ? goingOnRefusal(folder, projetoNome, videoNome, input) : null;
  if (refusal) return { recorded: false, projeto, video, ...refusal };
  const stageRecord = {
    em: nowOf().toISOString(),
    janela: comparison.janela.videos,
    repetido: comparison.repetido,
    semLeitura: comparison.semLeitura,
    seguiu: wentOn,
    ...(isLine(input.decisao) && { decisao: input.decisao.trim() }),
  };
  const record = { tracos: recordedTraits, etapas: { ...kept.etapas, [input.etapa]: stageRecord } };
  fs.writeFileSync(videoPath(dir, VARIEDADE), `${JSON.stringify(record, null, 2)}\n`);
  return {
    recorded: true, projeto, video, ...comparison, seguiu: wentOn, registro: VARIEDADE,
  };
}
