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
import { NARRADO_SCENES } from './plano-narrado.mjs';
import { historico } from './publicado.mjs';
import {
  STAGES, TEXT_TRACES, TRACES, tracesOf, varietyRecordOf,
} from './variedade-tracos.mjs';
import {
  isLine, isObject, nowOf, sameText,
} from './valores.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';

const CHEAPEST_FIRST = {
  tema: ['formulaDoTitulo', 'abertura', 'arco', 'layouts', 'mix'],
  plano: ['mix', 'layouts', 'formulaDoTitulo', 'abertura', 'arco'],
};

const roundShare = (value) => Math.round(value * 100) / 100;

const similarMix = (current, older) => NARRADO_SCENES.every((kind) => roundShare(Math.abs(current[kind] - older[kind])) <= VARIEDADE_MIX_TOLERANCIA);

function repetitionsOf(trace, current, readable) {
  if (trace === 'mix') {
    const em = readable.filter(({ value }) => similarMix(current, value)).map(({ video }) => video);
    return em.length > 0 ? [{ traco: trace, valor: current, em }] : [];
  }
  if (trace === 'layouts') {
    return current.filter((layout) => layout !== LAYOUT_DA_COLAGEM).flatMap((layout) => {
      const em = readable.filter(({ value }) => value.includes(layout)).map(({ video }) => video);
      return em.length > 0 ? [{ traco: trace, valor: layout, em }] : [];
    });
  }
  const em = readable.filter(({ value }) => sameText(value, current)).map(({ video }) => video);
  return em.length > 0 ? [{ traco: trace, valor: current, em }] : [];
}

const kitOptionsOf = (kit) => ({
  abertura: openingsOf(kit),
  arco: arcsOf(kit).map(({ nome }) => nome),
  formulaDoTitulo: titleFormulasOf(kit),
  layouts: (thumbnailStyleOf(kit)?.layouts ?? []).filter((layout) => layout !== LAYOUT_DA_COLAGEM),
  mix: null,
});

function suggestionOf(stage, repetido, options, window) {
  const trace = CHEAPEST_FIRST[stage].find((name) => repetido.some(({ traco }) => traco === name));
  if (!trace) return null;
  if (options[trace] === null) return { traco: trace, opcoes: null, opcoesNoKit: null };
  const used = window.flatMap(({ tracos }) => [tracos?.[trace] ?? []].flat());
  return {
    traco: trace,
    opcoes: options[trace].filter((option) => !used.some((value) => sameText(value, option))),
    opcoesNoKit: options[trace].length,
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
  const known = TRACES.filter((trace) => current[trace] !== null);
  const repetido = known.flatMap((trace) => {
    const readable = window.filter((entry) => entry.tracos?.[trace] != null).map((entry) => ({ video: entry.video, value: entry.tracos[trace] }));
    return repetitionsOf(trace, current[trace], readable);
  });
  const semLeitura = window
    .map((entry) => ({ video: entry.video, tracos: known.filter((trace) => entry.tracos?.[trace] == null) }))
    .filter(({ tracos }) => tracos.length > 0);
  return {
    etapa: stage,
    janela: { maximo: VARIEDADE_JANELA, videos: window.map((entry) => entry.video) },
    tracos: current,
    repete: repetido.length > 0,
    repetido,
    semLeitura,
    semTraco: TRACES.filter((trace) => current[trace] === null),
    foraDoKit: TEXT_TRACES.filter((trace) => current[trace] !== null && options[trace].length > 0 && !options[trace].some((option) => sameText(option, current[trace]))),
    opcoes: options,
    variar: suggestionOf(stage, repetido, options, window),
  };
}

function tracesProblem(traces) {
  if (traces === undefined) return null;
  if (!isObject(traces)) return `tracos must be an object with ${TEXT_TRACES.join(', ')}`;
  const other = Object.keys(traces).find((key) => !TEXT_TRACES.includes(key));
  if (other) return `${other} cannot be given here (${TEXT_TRACES.join(', ')}): the layouts and the mix are read from the Vídeo itself`;
  const notLine = TEXT_TRACES.find((trace) => trace in traces && !isLine(traces[trace]));
  return notLine ? `tracos.${notLine} must be one line of text, the name of the option in the Kit` : null;
}

function requestOf(text, accepted) {
  const { input, problem } = readInput(text, accepted, ['etapa']);
  if (problem) return { problem };
  if (!STAGES.includes(input.etapa)) return { problem: `etapa must be one of ${STAGES.join(', ')}` };
  const traitsIssue = tracesProblem(input.tracos);
  if (traitsIssue) return { problem: traitsIssue };
  if ('seguiu' in input && typeof input.seguiu !== 'boolean') return { problem: 'seguiu must be true or false' };
  if ('decisao' in input && !isLine(input.decisao)) return { problem: 'decisao must be one pt-BR line: what you chose and the alternative' };
  const traces = Object.fromEntries(Object.entries(input.tracos ?? {}).map(([trace, value]) => [trace, value.trim()]));
  return { input, traces };
}

function situationOf(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir } = found;
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (found.tipo !== 'narrado') return { refusal: { reason: 'not-narrado', projeto, video } };
  if (isShort(record)) return { refusal: { reason: 'not-long-video', projeto, video, videoLongo: record.videoLongo } };
  const { read, ...history } = historico(folder, projetoNome);
  if (!read) return { refusal: history };
  return { projeto, video, dir, history };
}

export function conferirVariedade(folder, projetoNome, videoNome, requestText) {
  const { input, traces, problem } = requestOf(requestText, ['etapa', 'tracos']);
  if (problem) return { checked: false, reason: 'invalid-input', message: problem };
  const situation = situationOf(folder, projetoNome, videoNome);
  if (situation.refusal) return { checked: false, ...situation.refusal };
  const {
    projeto, video, dir, history,
  } = situation;
  const current = { ...tracesOf(dir), ...traces };
  return {
    checked: true, projeto, video, ...compare({
      stage: input.etapa, dir, history, video, current,
    }),
  };
}

function goingOnApproval(folder, projetoNome, videoNome, input) {
  const { autonomia } = estado(folder).perfil ?? {};
  if (autonomia !== 'alta') return null;
  if (!isLine(input.decisao)) return { reason: 'invalid-input', message: 'decisao must be one pt-BR line, what you chose and the alternative: under Autonomia alta going on is one of your decisions' };
  const { approved, ...refusal } = aprovarAutomatico(folder, projetoNome, videoNome, 'decisao', JSON.stringify({ decisao: input.decisao }));
  return approved ? null : refusal;
}

export function registrarVariedade(folder, projetoNome, videoNome, requestText) {
  const { input, traces, problem } = requestOf(requestText, ['etapa', 'tracos', 'seguiu', 'decisao']);
  if (problem) return { recorded: false, reason: 'invalid-input', message: problem };
  const situation = situationOf(folder, projetoNome, videoNome);
  if (situation.refusal) return { recorded: false, ...situation.refusal };
  const {
    projeto, video, dir, history,
  } = situation;
  const kept = varietyRecordOf(dir);
  const recordedTraces = { ...kept.tracos, ...traces };
  const comparison = compare({
    stage: input.etapa, dir, history, video, current: { ...tracesOf(dir), ...recordedTraces },
  });
  const wentOn = input.seguiu === true && comparison.repete;
  const refusal = wentOn ? goingOnApproval(folder, projetoNome, videoNome, input) : null;
  if (refusal) return { recorded: false, projeto, video, ...refusal };
  const stageRecord = {
    em: nowOf().toISOString(),
    janela: comparison.janela.videos,
    repetido: comparison.repetido,
    semLeitura: comparison.semLeitura,
    seguiu: wentOn,
    ...(isLine(input.decisao) && { decisao: input.decisao.trim() }),
  };
  const record = { tracos: recordedTraces, etapas: { ...kept.etapas, [input.etapa]: stageRecord } };
  fs.writeFileSync(videoPath(dir, VARIEDADE), `${JSON.stringify(record, null, 2)}\n`);
  return {
    recorded: true, projeto, video, ...comparison, seguiu: wentOn, registro: VARIEDADE,
  };
}
