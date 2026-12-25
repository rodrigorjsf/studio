import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clipsAlreadyShown } from '../scripts/lib/licencas.mjs';
import { isLista } from '../scripts/lib/lista.mjs';
import { isObject, isText, readJson } from '../scripts/lib/valores.mjs';
import { INPUTS_FILE } from './antigravity.mjs';
import { listaProblems } from './archive-lista-check.mjs';
import {
  LISTA_FILE, WORK_FOLDER_PREFIX, findRun, forgetRun, isSceneRange, rememberRefusal, requireRunId, runIdInFolder,
} from './archive-search.mjs';
import { refuseInput, requireVideoFolder, writeAtomically } from './outputs.mjs';
import { ffmpegProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';

const ASSETS_FOLDER = 'ativos';
const BUILD_FOLDER = 'construcao';
const WORK_FOLDER_HELP = `workFolder must be the work folder that start_archive_search answered for the instrument claude: a folder named ${WORK_FOLDER_PREFIX}… in the temporary folder, holding ${INPUTS_FILE}.`;
const UNKNOWN_RUN = 'The server holds no run with that id: it was concluded already, or the session restarted and lost it. A range that was not concluded is relaunched with start_archive_search.';
const RESTART_THE_RANGE = 'Relaunch the range with start_archive_search.';
const RESTART_THE_CORRECTION = 'Relaunch the range with start_archive_search and refusedRunId set to this runId: the correction goes on in the same folder, with the refused Lista, its problems and the files already found.';

function runOutcome(runId) {
  const run = findRun(runId);
  if (!run) throw new Refusal('unknown-run', UNKNOWN_RUN);
  if (run.state === 'running') throw new Refusal('still-running', 'The search is still running: poll it with poll_archive_search and conclude it when it has finished.');
  if (run.state === 'failed') throw new Refusal('run-failed', `The search failed (${run.reason}): ${run.message} ${run.correcao ? RESTART_THE_CORRECTION : RESTART_THE_RANGE} When it fails a second time, add afterAgyFailed with this reason: agy is skipped and the Pesquisador de arquivo searches the range as a Claude agent.`, { failure: run.reason });
  return { runId, workFolder: run.folder, lista: run.lista };
}

function realWorkFolder(workFolder) {
  if (!isText(workFolder) || !path.isAbsolute(workFolder)) throw refuseInput(WORK_FOLDER_HELP);
  let real;
  try {
    real = fs.realpathSync(workFolder);
  } catch {
    throw refuseInput(WORK_FOLDER_HELP);
  }
  const insideTemporaryFolder = path.dirname(real) === fs.realpathSync(os.tmpdir());
  if (!insideTemporaryFolder || !path.basename(real).startsWith(WORK_FOLDER_PREFIX) || !fs.existsSync(path.join(real, INPUTS_FILE))) {
    throw refuseInput(WORK_FOLDER_HELP);
  }
  return real;
}

function folderOutcome(workFolder) {
  const real = realWorkFolder(workFolder);
  const heldBy = runIdInFolder(real);
  if (heldBy) return runOutcome(heldBy);
  const written = readJson(path.join(real, LISTA_FILE));
  if (!isLista(written)) {
    throw new Refusal('lista-unreadable', `${LISTA_FILE} in the work folder is missing or is not a Lista de arquivo, {"lista": [...]} with a cena and a status of encontrado or nenhum in every entry. Have the Pesquisador de arquivo write it, or relaunch the range with start_archive_search.`);
  }
  return { workFolder: real, lista: written.lista };
}

function inputsOf(workFolder) {
  const inputs = readJson(path.join(workFolder, INPUTS_FILE));
  const isShot = (shot) => isObject(shot) && Number.isFinite(shot.inicio) && Number.isFinite(shot.fim) && Number.isInteger(shot.cena);
  if (!isObject(inputs) || !isSceneRange(inputs.range) || !Array.isArray(inputs.shots) || !inputs.shots.every(isShot)) {
    throw new Refusal('invalid', `${INPUTS_FILE} in the work folder is missing or damaged, so the shots the run asked for are unknown. ${RESTART_THE_RANGE}`);
  }
  return inputs;
}

function programsOf(environment) {
  const ffmpeg = ffmpegProgram('ffmpeg', environment);
  const ffprobe = ffmpegProgram('ffprobe', environment);
  if (!ffmpeg || !ffprobe) {
    throw new Refusal('no-ffmpeg', 'The studio cannot check that the files decode without ffmpeg and ffprobe, so nothing was moved. Run the Preparação again to repair ffmpeg and conclude again.');
  }
  return { ffmpeg, ffprobe };
}

const CORRECT_THE_RUN = 'To correct it, call start_archive_search for the same range and shots with refusedRunId set to this runId: the search goes on in the same folder, with these problems and the files already found.';
const CORRECT_THE_FOLDER = `To correct it, give these problems to the Pesquisador de arquivo, as a Claude agent, to correct ${LISTA_FILE} in the same work folder, then conclude that folder again.`;

function refusedList(problems, howToCorrect) {
  const lines = problems.map(({ cena, message }) => `cena ${cena}: ${message}`);
  return new Refusal(
    'lista-refused',
    `The Lista de arquivo has ${problems.length} problem${problems.length === 1 ? '' : 's'}, so no file was moved and the run folder is kept. ${lines.join('; ')}. ${howToCorrect}`,
    { problems },
  );
}

function freeName(target, name) {
  const { name: stem, ext } = path.parse(name);
  let candidate = name;
  for (let copy = 2; fs.existsSync(path.join(target, candidate)); copy += 1) candidate = `${stem}-${copy}${ext}`;
  return candidate;
}

function moveIntoVideo(videoFolder, workFolder, { lista, range }) {
  const target = path.join(videoFolder, ASSETS_FOLDER);
  const listaFile = path.join(videoFolder, BUILD_FOLDER, `lista-de-arquivo-${range.from}-${range.to}.json`);
  const written = [];
  try {
    fs.mkdirSync(target, { recursive: true });
    const moved = lista.map((entry) => {
      if (entry.status !== 'encontrado') return entry;
      const name = freeName(target, entry.arquivo);
      fs.copyFileSync(path.join(workFolder, entry.arquivo), path.join(target, name), fs.constants.COPYFILE_EXCL);
      written.push(path.join(target, name));
      return { ...entry, arquivo: `${ASSETS_FOLDER}/${name}` };
    });
    fs.mkdirSync(path.dirname(listaFile), { recursive: true });
    writeAtomically(listaFile, `${JSON.stringify({ lista: moved }, null, 2)}\n`, 'the Lista de arquivo');
    return { lista: moved, listaFile };
  } catch {
    written.forEach((file) => fs.rmSync(file, { force: true }));
    throw new Refusal('unwritable', `The studio could not copy the files into the ${ASSETS_FOLDER} folder of the Vídeo folder and the Lista into its ${BUILD_FOLDER} folder, so nothing was moved. Check that both are writable and have room.`);
  }
}

function discard(workFolder) {
  try {
    fs.rmSync(workFolder, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export async function concludeArchiveSearch(args, environment) {
  const { folder, runId, workFolder } = args;
  requireVideoFolder(folder);
  if ((runId === undefined) === (workFolder === undefined)) {
    throw refuseInput('Give exactly one of runId (the run start_archive_search answered for the instrument agy) and workFolder (the folder it answered for the instrument claude).');
  }
  if (runId !== undefined) requireRunId(runId);
  const concluded = runId === undefined ? folderOutcome(workFolder) : runOutcome(runId);
  const { range, shots } = inputsOf(concluded.workFolder);
  const problems = await listaProblems({
    shots, lista: concluded.lista, folder: concluded.workFolder, programs: programsOf(environment), environment, clipsShown: clipsAlreadyShown(folder),
  });
  if (problems.length > 0) {
    if (concluded.runId) rememberRefusal(concluded.runId, problems);
    throw refusedList(problems, concluded.runId ? CORRECT_THE_RUN : CORRECT_THE_FOLDER);
  }
  const { lista, listaFile } = moveIntoVideo(folder, concluded.workFolder, { lista: concluded.lista, range });
  if (concluded.runId) forgetRun(concluded.runId);
  return {
    ok: true, range, lista, listaFile, workFolderRemoved: discard(concluded.workFolder),
  };
}
