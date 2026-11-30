import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { merge, editarKit } from './editar.mjs';
import { estado, nfc } from './estado.mjs';
import { validateKit } from './kit.mjs';
import { KIT } from './layout.mjs';
import { findProjeto } from './projeto.mjs';
import {
  FRAMES_FOLDER, TRANSCRIPT_FILE, TRANSCRIPTION_FOLDER, WORDS_FILE,
  download, measureReference, sampleFrames, transcribe,
} from './referencia.mjs';
import { parseJsonObject, readJson } from './valores.mjs';

const SESSION_PREFIX = 'estudio-dissecacao-';
const SESSION_NAME = /^estudio-dissecacao-[A-Za-z0-9]{6}$/;
const SESSION_FILE = 'dissecacao.json';
const STALE_SESSION_MS = 24 * 60 * 60 * 1000;
const FEWEST_REFERENCES = 2;
const MOST_REFERENCES = 3;
const LONGEST_BEAT = 120;
const LONGEST_ASSET = 120;
const LONGEST_FORMULA = 160;
const QUOTE_RUN_WORDS = 6;
const MIX_TOLERANCE = 0.01;
const USABLE_KITS = ['ok', 'aguardando-aprovacao'];

const roundTo = (digits) => (value) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits);
const round2 = roundTo(2);
const round3 = roundTo(3);
const present = (values) => values.filter((value) => typeof value === 'number' && Number.isFinite(value));
const mean = (values) => {
  const numbers = present(values);
  return numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
};
const isText = (value, longest) => typeof value === 'string' && value.trim() !== '' && value.length <= longest;
const assetKind = (ativo) => nfc(ativo).trim().toLowerCase();

const sessionFolder = (name) => path.join(os.tmpdir(), name);
const sessionFile = (name) => path.join(sessionFolder(name), SESSION_FILE);
const discard = (name) => fs.rmSync(sessionFolder(name), { recursive: true, force: true });

function sweepStaleSessions() {
  for (const name of fs.readdirSync(os.tmpdir()).filter((entry) => SESSION_NAME.test(entry))) {
    const marker = fs.statSync(sessionFile(name), { throwIfNoEntry: false });
    if (marker && Date.now() - marker.mtimeMs > STALE_SESSION_MS) discard(name);
  }
}

function readSession(name, projeto) {
  const session = typeof name === 'string' && SESSION_NAME.test(name) ? readJson(sessionFile(name)) : undefined;
  return session?.projeto === projeto ? session : null;
}

function writeSession(name, session) {
  fs.writeFileSync(sessionFile(name), `${JSON.stringify(session, null, 2)}\n`);
}

function narradoProjeto(folder, nome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(nome));
  if (!projeto) return { refusal: { reason: 'unknown-projeto' } };
  if (projeto.tipo !== 'narrado') return { refusal: { reason: 'not-narrado', projeto: projeto.id, tipo: projeto.tipo } };
  if (!USABLE_KITS.includes(projeto.kit)) return { refusal: { reason: 'kit-unusable', projeto: projeto.id, kit: projeto.kit } };
  return { projeto, dir: path.join(folder, 'projetos', findProjeto(folder, nome)) };
}

function linkProblem(link) {
  if (typeof link !== 'string' || /\s/.test(link)) return 'must be one web address without spaces';
  try {
    return new URL(link).protocol === 'https:' ? null : 'must start with https://';
  } catch {
    return 'must be a web address like https://…';
  }
}

const roundedMeasures = (measures) => ({
  duracaoMin: round2(measures.duracaoMin),
  palavras: measures.palavras,
  palavrasPorMinuto: round2(measures.palavrasPorMinuto),
  cortes: measures.cortes,
  planosPorMinuto: round2(measures.planosPorMinuto),
  loudnessLufs: round2(measures.loudnessLufs),
});

function measureOneReference({ session, name, link, idioma, tools }) {
  const number = session.referencias.length + 1;
  const pasta = `ref-${number}`;
  const folder = path.join(sessionFolder(name), pasta);
  fs.mkdirSync(folder);
  const failed = (reason, message) => {
    fs.rmSync(folder, { recursive: true, force: true });
    return { measured: false, reason, link, message };
  };

  const downloaded = download({ ytdlp: tools.ytdlp, ffmpeg: tools.ffmpeg, link, folder });
  if (downloaded.message) return failed('download-failed', downloaded.message);
  const transcriptionFolder = path.join(folder, TRANSCRIPTION_FOLDER);
  const transcription = transcribe({ python: tools.python, video: downloaded.file, folder: transcriptionFolder, modelos: tools.modelos, idioma });
  if (transcription.reason) return failed(transcription.reason, transcription.message);
  const sampled = sampleFrames({ python: tools.python, ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, video: downloaded.file, folder: path.join(folder, FRAMES_FOLDER) });
  if (sampled.message) return failed('sampling-failed', sampled.message);
  const measures = measureReference({ ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, video: downloaded.file, words: transcription.words });
  if (!measures) return failed('probe-failed', 'ffmpeg could not read the downloaded video');

  fs.rmSync(downloaded.file);
  return {
    measured: true,
    reference: { link, titulo: downloaded.titulo, pasta, medidas: measures },
    reading: { transcricao: path.join(transcriptionFolder, TRANSCRIPT_FILE), quadros: sampled.frames },
  };
}

function requestProblem(request) {
  const unknown = Object.keys(request).find((key) => !['link', 'sessao', 'idioma'].includes(key));
  if (unknown) return { reason: 'invalid-request', message: `${unknown} is not a field of the request (link, sessao, idioma)` };
  const badLink = linkProblem(request.link);
  if (badLink) return { reason: 'invalid-link', message: `link ${badLink}` };
  if ('idioma' in request && !/^[a-z]{2,3}$/.test(request.idioma ?? '')) {
    return { reason: 'invalid-request', message: 'idioma must be a language code like "pt" or "en"' };
  }
  return null;
}

function openSession(request, projetoId) {
  const name = request.sessao;
  if (name === undefined) {
    return { name: path.basename(fs.mkdtempSync(path.join(os.tmpdir(), SESSION_PREFIX))), session: { projeto: projetoId, referencias: [] }, created: true };
  }
  const session = readSession(name, projetoId);
  if (!session) return { refusal: { reason: 'unknown-session', sessao: name } };
  if (session.referencias.length >= MOST_REFERENCES) return { refusal: { reason: 'too-many-references', sessao: name } };
  if (session.referencias.some((reference) => reference.link === request.link)) return { refusal: { reason: 'duplicate-link', sessao: name } };
  return { name, session, created: false };
}

export function dissecar(folder, projetoNome, requestText, ffmpeg, ffprobe, python, ytdlp, modelos) {
  const { value: request, problem } = parseJsonObject(requestText, 'link (the reference video) and, optionally, sessao and idioma');
  if (problem) return { measured: false, reason: 'invalid-request', message: problem };
  const invalid = requestProblem(request);
  if (invalid) return { measured: false, ...invalid };
  const { projeto, dir, refusal } = narradoProjeto(folder, projetoNome);
  if (refusal) return { measured: false, ...refusal };

  sweepStaleSessions();
  const { name, session, created, refusal: notOpened } = openSession(request, projeto.id);
  if (notOpened) return { measured: false, ...notOpened };

  const kit = readJson(path.join(dir, KIT));
  const idioma = request.idioma ?? String(kit?.canal?.idioma ?? 'pt').split('-')[0].toLowerCase();
  const result = measureOneReference({ session, name, link: request.link, idioma, tools: { ffmpeg, ffprobe, python, ytdlp, modelos } });
  if (!result.measured) {
    if (created || session.referencias.length === 0) discard(name);
    return { ...result, projeto: projeto.id };
  }

  session.referencias.push(result.reference);
  writeSession(name, session);
  return {
    measured: true,
    projeto: projeto.id,
    sessao: name,
    referenciasNaSessao: session.referencias.length,
    referencia: {
      link: result.reference.link,
      titulo: result.reference.titulo,
      medidas: roundedMeasures(result.reference.medidas),
      leitura: result.reading,
    },
  };
}

const normalizedWords = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function runsOf(words, length) {
  const runs = new Set();
  for (let i = 0; i + length <= words.length; i += 1) runs.add(words.slice(i, i + length).join(' '));
  return runs;
}

function quotedText(texts, referenceRuns) {
  return texts.find((text) => {
    const words = normalizedWords(text);
    return [...runsOf(words, QUOTE_RUN_WORDS)].some((run) => referenceRuns.some((runs) => runs.has(run)));
  });
}

const isTime = (value, duration) => typeof value === 'number' && value > 0 && value <= duration;

function mixProblem(mix) {
  if (!Array.isArray(mix) || mix.length === 0) return 'mixDeAtivos must list each kind of asset with its share';
  const kinds = mix.map((item) => (isText(item?.ativo, LONGEST_ASSET) ? assetKind(item.ativo) : null));
  if (kinds.includes(null)) return 'mixDeAtivos: each item needs an ativo (text)';
  if (new Set(kinds).size < kinds.length) return 'mixDeAtivos must not repeat a kind of asset';
  if (mix.some((item) => typeof item.parte !== 'number' || item.parte < 0 || item.parte > 1)) return 'mixDeAtivos: each parte is a share from 0 to 1';
  const total = mix.reduce((sum, item) => sum + item.parte, 0);
  return Math.abs(total - 1) <= MIX_TOLERANCE ? null : 'mixDeAtivos must add up to 1';
}

function readingProblem(reading, reference) {
  const { duracaoSeg } = reference.medidas;
  if (!isTime(reading.aberturaSeg, duracaoSeg)) return `${reference.link}: aberturaSeg must be a time inside the video, in seconds`;
  if (!isTime(reading.teseSeg, duracaoSeg)) return `${reference.link}: teseSeg must be a time inside the video, in seconds`;
  const { rehooks } = reading;
  const inOrder = Array.isArray(rehooks) && rehooks.every((time, i) => isTime(time, duracaoSeg) && (i === 0 || time > rehooks[i - 1]));
  if (!inOrder) return `${reference.link}: rehooks must be the times of the re-hooks, in seconds, increasing and inside the video (an empty list when it has none)`;
  const mix = mixProblem(reading.mixDeAtivos);
  return mix ? `${reference.link}: ${mix}` : null;
}

function judgmentProblem(request, session) {
  if (session.referencias.length < FEWEST_REFERENCES) {
    return { reason: 'too-few-references', message: `the session holds ${session.referencias.length} reference(s); measure at least ${FEWEST_REFERENCES}` };
  }
  const { leituras } = request;
  const links = session.referencias.map((reference) => reference.link);
  const judged = Array.isArray(leituras) ? leituras.map((reading) => reading?.link) : [];
  if (judged.length !== links.length || links.some((link) => judged.filter((other) => other === link).length !== 1)) {
    return { reason: 'invalid-leituras', message: `leituras must hold exactly one reading for each reference link: ${links.join(', ')}` };
  }
  for (const reading of leituras) {
    const message = readingProblem(reading, session.referencias.find((reference) => reference.link === reading.link));
    if (message) return { reason: 'invalid-leituras', message };
  }
  const { arco, formulaDoTitulo } = request;
  if (!Array.isArray(arco) || arco.length === 0 || !arco.every((beat) => isText(beat, LONGEST_BEAT))) {
    return { reason: 'invalid-arco', message: `arco must list the arc's beats, each a short text of at most ${LONGEST_BEAT} characters` };
  }
  if (!isText(formulaDoTitulo, LONGEST_FORMULA)) {
    return { reason: 'invalid-formula', message: `formulaDoTitulo must be a text of at most ${LONGEST_FORMULA} characters` };
  }
  return null;
}

function spacingMinutes(rehooks) {
  const gaps = rehooks.slice(1).map((time, i) => time - rehooks[i]);
  const spacing = mean(gaps);
  return spacing === null ? null : spacing / 60;
}

function averagedMix(mixes) {
  const kinds = new Map();
  for (const mix of mixes) {
    for (const { ativo } of mix) {
      const key = assetKind(ativo);
      if (!kinds.has(key)) kinds.set(key, ativo.trim());
    }
  }
  return [...kinds].map(([key, ativo]) => {
    const shares = mixes.map((mix) => mix.find((item) => assetKind(item.ativo) === key)?.parte ?? 0);
    return { ativo, parte: round3(mean(shares)) };
  });
}

function templateOf(request, session) {
  const readings = session.referencias.map((reference) => request.leituras.find((reading) => reading.link === reference.link));
  const measures = session.referencias.map((reference) => reference.medidas);
  return {
    duracaoMin: round2(mean(measures.map((m) => m.duracaoMin))),
    palavrasPorMinuto: round2(mean(measures.map((m) => m.palavrasPorMinuto))),
    aberturaSeg: round2(mean(readings.map((r) => r.aberturaSeg))),
    teseSeg: round2(mean(readings.map((r) => r.teseSeg))),
    rehookMin: round2(mean(readings.map((r) => spacingMinutes(r.rehooks)))),
    arco: request.arco.map((beat) => beat.trim()),
    planosPorMinuto: round2(mean(measures.map((m) => m.planosPorMinuto))),
    mixDeAtivos: averagedMix(readings.map((r) => r.mixDeAtivos)),
    loudnessLufs: round2(mean(measures.map((m) => m.loudnessLufs))),
    formulaDoTitulo: request.formulaDoTitulo.trim(),
  };
}

function writeTemplate(folder, nome, projeto, dir, template) {
  if (projeto.kit === 'ok') {
    const edit = editarKit(folder, nome, JSON.stringify({ canal: { template } }));
    return edit.edited
      ? { change: { aprovadoEm: edit.aprovadoEm, videosKeepingTheirKit: edit.videosKeepingTheirKit } }
      : { refusal: { reason: edit.reason, errors: edit.errors ?? [edit.message] } };
  }
  const kitFile = path.join(dir, KIT);
  const kit = merge(JSON.parse(fs.readFileSync(kitFile, 'utf8')), { canal: { template } });
  const errors = validateKit(kit, dir, 'narrado');
  if (errors.length > 0) return { refusal: { reason: 'invalid', errors } };
  fs.writeFileSync(kitFile, `${JSON.stringify(kit, null, 2)}\n`);
  return { change: {} };
}

export function concluirDissecacao(folder, projetoNome, requestText) {
  const { value: request, problem } = parseJsonObject(requestText, 'sessao and the readings of each reference');
  if (problem) return { dissected: false, reason: 'invalid-request', message: problem };
  if (request.desistir === true) {
    const projetoId = nfc(projetoNome);
    if (!readSession(request.sessao, projetoId)) return { dissected: false, reason: 'unknown-session', sessao: request.sessao ?? null };
    discard(request.sessao);
    return { dissected: false, reason: 'given-up', projeto: projetoId, discarded: true };
  }
  const { projeto, dir, refusal } = narradoProjeto(folder, projetoNome);
  if (refusal) return { dissected: false, ...refusal };
  const session = readSession(request.sessao, projeto.id);
  if (!session) return { dissected: false, reason: 'unknown-session', sessao: request.sessao ?? null };
  const refused = judgmentProblem(request, session);
  if (refused) return { dissected: false, projeto: projeto.id, sessao: request.sessao, ...refused };
  const transcripts = session.referencias.map((reference) => {
    const words = readJson(path.join(sessionFolder(request.sessao), reference.pasta, TRANSCRIPTION_FOLDER, WORDS_FILE)) ?? [];
    return runsOf(normalizedWords(words.map((word) => word.w).join(' ')), QUOTE_RUN_WORDS);
  });
  const quoted = quotedText([...request.arco, request.formulaDoTitulo], transcripts);
  if (quoted !== undefined) {
    return {
      dissected: false,
      reason: 'quotes-reference',
      projeto: projeto.id,
      sessao: request.sessao,
      message: `"${quoted}" repeats ${QUOTE_RUN_WORDS} or more words in a row of a reference transcript; describe it in your own words`,
    };
  }

  const template = templateOf(request, session);
  const { change, refusal: notWritten } = writeTemplate(folder, projetoNome, projeto, dir, template);
  if (notWritten) return { dissected: false, projeto: projeto.id, sessao: request.sessao, ...notWritten };

  discard(request.sessao);
  return {
    dissected: true,
    projeto: projeto.id,
    template,
    referencias: session.referencias.map((reference) => ({ link: reference.link, titulo: reference.titulo, medidas: roundedMeasures(reference.medidas) })),
    discarded: true,
    ...change,
  };
}
