import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, pluginRoot, run } from './support/narrado.mjs';
import { PROJETO } from './support/construcao.mjs';
import {
  FROM, HOOK_WORDS, OWN_WORDS, SHORT, TO, curtoJulgado, folderOf, longVideo, longWithDossie, montar, narrateHook, narrateOwnScript, novoCurto, ownScript,
  stretchOf, withHook,
} from './support/curto.mjs';
import { heardWords, hasShell, speechStandIn } from './support/narracao.mjs';
import {
  CODIGOS, CRITICO_DE_ROTEIRO, MOTIVOS_DO_FATO, PROMESSA_NAO_PAGA, SEM_GANCHO, SEM_PROMESSA, VERIFICADOR, comAutonomiaDe, critico, criticoDeRoteiroAprova, verificador,
  verificadorAprova,
} from './support/roteiro.mjs';

after(cleanup);

const shellOnly = { skip: !hasShell && 'needs /bin/sh' };
const NOT_MONTADO = { assembled: false, projeto: PROJETO, video: SHORT };

const takeOf = (dir) => path.join(folderOf(dir, SHORT), 'narracao', 'roteiro-curto.wav');
const lockOf = (dir) => path.join(folderOf(dir, SHORT), 'narracao', 'narracao.json');
const recordOf = (dir) => path.join(folderOf(dir, SHORT), 'roteiro-vereditos.json');
const shortScriptOf = (dir) => path.join(folderOf(dir, SHORT), 'roteiro.md');

const checkedOnly = (dir) => run('montar-curto', dir, PROJETO, SHORT, 'python', 'modelos').out;

function curtoNarrado({ dir = longWithDossie().dir, seconds = 32 } = {}) {
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  narrateOwnScript(dir, seconds);
  return dir;
}

function refusedAndKept(dir, expected) {
  const take = fs.readFileSync(takeOf(dir));
  assert.deepEqual(checkedOnly(dir), { ...NOT_MONTADO, ...expected });
  assert.deepEqual(fs.readFileSync(takeOf(dir)), take);
  assert.equal(fs.existsSync(lockOf(dir)), false);
}

function assembled(dir, speech) {
  return montar(dir, speech.hearing(heardWords(OWN_WORDS)), speech.python, speech.modelos);
}

test('a Short with a script of its own is refused with no verdict, and its narrated file stays', () => {
  refusedAndKept(curtoNarrado(), { reason: 'no-verdict', critico: VERIFICADOR });
});

test('a Short with a script of its own is refused with one verdict only, by the name of the Crítico that did not judge it', () => {
  const soVerificador = curtoNarrado();
  verificadorAprova(soVerificador, SHORT);
  refusedAndKept(soVerificador, { reason: 'no-verdict', critico: CRITICO_DE_ROTEIRO });

  const soCritico = curtoNarrado();
  criticoDeRoteiroAprova(soCritico, SHORT);
  refusedAndKept(soCritico, { reason: 'no-verdict', critico: VERIFICADOR });
});

test('a Short with a script of its own is refused with a rejection or with doubts nobody answered, whichever Crítico gave it', () => {
  const comRejeicaoDoCritico = curtoNarrado();
  verificadorAprova(comRejeicaoDoCritico, SHORT);
  critico(comRejeicaoDoCritico, 'reprovado', [SEM_GANCHO], SHORT);
  refusedAndKept(comRejeicaoDoCritico, { reason: 'verdict-rejected', critico: CRITICO_DE_ROTEIRO, motivos: [SEM_GANCHO] });

  const comRejeicaoDoVerificador = curtoNarrado();
  verificador(comRejeicaoDoVerificador, 'reprovado', MOTIVOS_DO_FATO, SHORT);
  criticoDeRoteiroAprova(comRejeicaoDoVerificador, SHORT);
  refusedAndKept(comRejeicaoDoVerificador, { reason: 'verdict-rejected', critico: VERIFICADOR, motivos: MOTIVOS_DO_FATO });

  const comDuvidas = curtoNarrado();
  const duvida = ['"Em 79" é fato ou cena?'];
  verificador(comDuvidas, 'duvidas', duvida, SHORT);
  criticoDeRoteiroAprova(comDuvidas, SHORT);
  refusedAndKept(comDuvidas, { reason: 'verdict-doubts', critico: VERIFICADOR, motivos: duvida });
});

test('with both verdicts a Short with a script of its own is locked on the take that was narrated before', shellOnly, () => {
  const speech = speechStandIn();
  try {
    const dir = curtoNarrado();
    refusedAndKept(dir, { reason: 'no-verdict', critico: VERIFICADOR });
    curtoJulgado(dir);
    const out = assembled(dir, speech);
    assert.equal(out.assembled, true, JSON.stringify(out));
    assert.deepEqual([out.duracaoSeg, out.ganchoSeg, out.pontoEmAberto], [32, null, []]);
    assert.equal(typeof JSON.parse(fs.readFileSync(lockOf(dir), 'utf8')).aprovadoEm, 'string');
  } finally {
    speech.remove();
  }
});

test('a verdict on an older script or an older Dossiê is refused by name until both Críticos judge it as it stands', () => {
  const dir = curtoNarrado();
  curtoJulgado(dir);
  fs.appendFileSync(shortScriptOf(dir), 'Ninguém voltou.\n');
  refusedAndKept(dir, { reason: 'verdict-outdated', critico: VERIFICADOR, mudou: ['roteiro'] });

  verificadorAprova(dir, SHORT);
  refusedAndKept(dir, { reason: 'verdict-outdated', critico: CRITICO_DE_ROTEIRO, mudou: ['roteiro'] });

  criticoDeRoteiroAprova(dir, SHORT);
  const dossie = path.join(folderOf(dir, SHORT), 'dossie.json');
  fs.appendFileSync(dossie, ' ');
  refusedAndKept(dir, { reason: 'verdict-outdated', critico: VERIFICADOR, mudou: ['dossie'] });
});

test('a Short is judged by the same counts: the Crítico de roteiro yields after two rejections and the open point follows the Short', shellOnly, () => {
  const speech = speechStandIn();
  try {
    const dir = curtoNarrado();
    verificadorAprova(dir, SHORT);
    const first = critico(dir, 'reprovado', [SEM_GANCHO], SHORT);
    assert.deepEqual([first.cedeu, first.proximo, first.pontoEmAberto], [false, 'corrigir', []]);
    refusedAndKept(dir, { reason: 'verdict-rejected', critico: CRITICO_DE_ROTEIRO, motivos: [SEM_GANCHO] });

    const second = critico(dir, 'reprovado', [SEM_PROMESSA], SHORT);
    assert.deepEqual([second.cedeu, second.proximo, second.pontoEmAberto], [true, 'seguir', [SEM_PROMESSA]]);
    const out = assembled(dir, speech);
    assert.equal(out.assembled, true, JSON.stringify(out));
    assert.deepEqual(out.pontoEmAberto, [SEM_PROMESSA]);
  } finally {
    speech.remove();
  }
});

test('the Verificador de fatos never yields on a Short: three rejections in a row stop it, and the assembly stays refused', () => {
  const dir = curtoNarrado();
  criticoDeRoteiroAprova(dir, SHORT);
  const answers = [1, 2, 3].map(() => verificador(dir, 'reprovado', MOTIVOS_DO_FATO, SHORT));
  assert.deepEqual(answers.map(({ rejeicoesSeguidas, cedeu, proximo }) => [rejeicoesSeguidas, cedeu, proximo]), [[1, false, 'corrigir'], [2, false, 'corrigir'], [3, false, 'escalar']]);
  refusedAndKept(dir, { reason: 'verdict-rejected', critico: VERIFICADOR, motivos: MOTIVOS_DO_FATO });
});

test('a damaged record of verdicts refuses the assembly of a Short and is never erased', () => {
  const dir = curtoNarrado();
  curtoJulgado(dir);
  fs.writeFileSync(recordOf(dir), '{"turnos": "damaged"}\n');
  const before = fs.readFileSync(recordOf(dir), 'utf8');
  const out = checkedOnly(dir);
  assert.deepEqual([out.assembled, out.reason], [false, 'invalid-turns']);
  assert.equal(fs.readFileSync(recordOf(dir), 'utf8'), before);
  assert.equal(fs.existsSync(lockOf(dir)), false);
});

test('a Short whose narration is locked already is not checked again, whatever its verdicts say now', shellOnly, () => {
  const speech = speechStandIn();
  try {
    const dir = curtoNarrado();
    curtoJulgado(dir);
    assert.equal(assembled(dir, speech).assembled, true);
    const lock = fs.readFileSync(lockOf(dir), 'utf8');

    verificador(dir, 'reprovado', MOTIVOS_DO_FATO, SHORT);
    fs.appendFileSync(shortScriptOf(dir), 'Ninguém voltou.\n');
    const again = assembled(dir, speech);
    assert.deepEqual([again.assembled, again.reason], [false, 'narracao-locked']);
    assert.equal(fs.readFileSync(lockOf(dir), 'utf8'), lock);
  } finally {
    speech.remove();
  }
});

test('a Short cut from the long Narração and one with a hook line need no verdict', shellOnly, () => {
  const speech = speechStandIn();
  try {
    const { dir, palavras } = longVideo();
    const cut = novoCurto(dir, 'Curto cortado', stretchOf(palavras, FROM, TO));
    assert.deepEqual([cut.created, cut.narracao], [true, 'travada']);
    assert.equal(fs.existsSync(path.join(folderOf(dir, 'Curto cortado'), 'roteiro-vereditos.json')), false);

    const hooked = novoCurto(dir, SHORT, withHook(palavras));
    assert.deepEqual([hooked.created, hooked.narracao], [true, 'aguardando-gancho']);
    narrateHook(dir);
    const out = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.python, speech.modelos);
    assert.equal(out.assembled, true, JSON.stringify(out));
    assert.equal(fs.existsSync(recordOf(dir)), false);
  } finally {
    speech.remove();
  }
});

test('under alta the open point of a Short is listed with its decision in the automatic decisions that estado reports', () => {
  const dir = curtoNarrado({ dir: comAutonomiaDe(longWithDossie().dir, 'alta') });
  verificadorAprova(dir, SHORT);
  critico(dir, 'reprovado', [SEM_GANCHO], SHORT);
  critico(dir, 'reprovado', [PROMESSA_NAO_PAGA], SHORT);
  const decisao = 'Narrar o Short como está: o Crítico de roteiro cedeu; a alternativa era reescrever o final.';
  const out = run('aprovar-automatico', dir, PROJETO, SHORT, 'decisao', JSON.stringify({ decisao })).out;
  assert.deepEqual([out.approved, out.automatica, out.pontoEmAberto], [true, true, [PROMESSA_NAO_PAGA]], JSON.stringify(out));

  const videos = run('estado', dir).out.projetos[0].videos;
  const listed = videos.find(({ id }) => id === SHORT).aprovacoesAutomaticas;
  assert.deepEqual(listed.map((a) => [a.gate, a.decisao, a.pontoEmAberto]), [['decisao', decisao, [PROMESSA_NAO_PAGA]]]);
});

test('an automatic decision about a Short whose Críticos left nothing open carries no open point', () => {
  const dir = curtoNarrado({ dir: comAutonomiaDe(longWithDossie().dir, 'alta') });
  curtoJulgado(dir);
  const out = run('aprovar-automatico', dir, PROJETO, SHORT, 'decisao', JSON.stringify({ decisao: 'Narrar o Short como está.' })).out;
  assert.deepEqual([out.approved, 'pontoEmAberto' in out], [true, false]);
});

const shipped = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');
const shortsSection = () => shipped('skills', 'novo-video', 'SKILL.md').split('### Shorts: three linked Vídeos from one long Vídeo\n')[1]?.split('\n### ')[0] ?? '';

test('the Crítico de roteiro holds the rules of a Short under the same three codes', () => {
  const persona = shipped('agents', 'critico-de-roteiro.md');
  for (const token of ['Short', 'first two seconds', 'one idea', ...CODIGOS]) assert.ok(persona.includes(token), `the Crítico de roteiro never names ${token}`);
});

test('the Shorts section asks for both verdicts of a script of its own before the narration and its cost', () => {
  const section = shortsSection();
  assert.ok(section.length > 0);
  for (const token of ['critico-de-roteiro', 'verificador-de-fatos', 'in the same message', 'registrar-veredito', 'no-verdict', 'pontoEmAberto']) {
    assert.ok(section.includes(token), `the Shorts section never names ${token}`);
  }
  const ownScriptRow = section.split('\n').find((line) => line.includes('"aguardando-roteiro"')) ?? '';
  assert.ok(ownScriptRow.indexOf('registrar-veredito') > -1);
  assert.ok(ownScriptRow.indexOf('registrar-veredito') < ownScriptRow.indexOf('narration cost'));
});
