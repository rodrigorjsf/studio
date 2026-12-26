import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT, VIDEO, clockOf, dataFolderWithNode, estudioWithVideos, openPainel, reportAll, stopPainel,
} from './support/painel.mjs';
import { sessionOf } from './support/painel-sessao.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { browserMissing, openBrowser } from './support/navegador.mjs';

const FOLDER = process.env.ESTUDIO_PAINEL_FOTOS;
const SKIP = FOLDER ? browserMissing() : 'ESTUDIO_PAINEL_FOTOS names the folder where the stills are written, and it is not set (the developer guide says how to record them again)';
const WIDE = 760;
const NARROW = 360;
const NARRATE = 'mcp__plugin_estudio_services__narrate';
const prompt = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;
const ON_DESK = ['motion-designer', 'pesquisador-de-arquivo', 'roteirista-estrategista', 'artista-generativo', 'finalizador', 'critico-de-roteiro', 'critico-do-espectador', 'verificador-de-fatos', 'qc-tecnico', 'animador-3d', 'critico-de-3d'];

const SCENE = `JSON.parse(document.getElementById('estudio').dataset.cena ?? '[]')`;
const allSettled = `${SCENE}.every((figure) => figure.pose !== 'walking')`;

const figure = async (page, persona) => (await page.evaluate(`JSON.stringify(${SCENE}.find((entry) => entry.persona === '${persona}'))`));

async function still(page, name, width) {
  await page.command('Emulation.setDeviceMetricsOverride', {
    width, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await wait(300);
  const bottom = await page.evaluate("Math.ceil(document.getElementById('estudio').getBoundingClientRect().bottom) + 8");
  const { data } = await page.command('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height: bottom, scale: 1 } });
  fs.mkdirSync(FOLDER, { recursive: true });
  fs.writeFileSync(path.join(FOLDER, name), Buffer.from(data, 'base64'));
}

test('records stills of the Painel at a few moments: the studio at rest, a persona on the way, work in several areas, the results in balloons, and the studio waiting for her', { skip: SKIP }, async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data);
  const page = await openBrowser();
  const scene = { estudio, data, clock: clockOf(Date.now(), 40) };
  const session = sessionOf(1);
  const stopped = (agent, persona, message) => session.personaStopped(agent, persona, message);
  try {
    await page.open(painel.address);
    await page.until(`document.getElementById('estudio')?.hidden === false && ${SCENE}.length`, 22);
    await still(page, '01-rest.png', WIDE);
    assert.deepEqual(JSON.parse(await page.evaluate(`JSON.stringify([...new Set(${SCENE}.filter((entry) => entry.persona !== 'diretor').map((entry) => entry.place))])`)), ['rest']);

    reportAll([
      session.started(), session.prompted(), session.toolStarted(90, NARRATE, {}),
      ...ON_DESK.flatMap((persona, index) => [session.launching(index + 1, persona, prompt), session.launched(index + 1, index + 1, persona, prompt), session.personaStarted(index + 1, persona)]),
    ], scene);
    await page.until(`${SCENE}.some((entry) => entry.pose === 'walking')`, true);
    await wait(1500);
    await still(page, '02-on-the-way.png', WIDE);

    await page.until(allSettled, true, 40000);
    assert.equal(JSON.parse(await figure(page, 'diretor')).area, 'narracao');
    assert.equal(JSON.parse(await figure(page, 'motion-designer')).area, 'construcao');
    await still(page, '03-at-work.png', WIDE);

    reportAll([
      stopped(6, 'critico-de-roteiro', 'reprovado\nsem-gancho: "Olá" the opening greets\nsem-promessa: "Hoje" no promise'),
      stopped(7, 'critico-do-espectador', 'aprovado'),
      stopped(8, 'verificador-de-fatos', 'duvidas\n"A multidão entrou em pânico": is it a fact or colour?'),
      stopped(1, 'motion-designer', 'pronto'),
    ], scene);
    await page.until(`${SCENE}.filter((entry) => entry.balloon).length`, 4);
    await still(page, '04-results.png', WIDE);

    reportAll([session.permissionRequested('AskUserQuestion', { questions: [] })], scene);
    await page.until(`document.getElementById('estudio').dataset.atencao`, 'true');
    await page.until(`${SCENE}.find((entry) => entry.persona === 'diretor').place`, 'desk');
    await page.until(allSettled, true, 40000);
    await still(page, '05-waiting-for-her.png', WIDE);
    await still(page, '06-waiting-for-her-narrow.png', NARROW);
  } finally {
    await page.close();
    stopPainel(painel);
  }
});
