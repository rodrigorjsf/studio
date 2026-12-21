import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT, VIDEO, clockOf, dataFolderWithNode, estudioWithVideos, openPainel, reportAll, stopPainel,
} from './support/painel.mjs';
import { sessionOf } from './support/painel-sessao.mjs';
import { browserMissing, openBrowser } from './support/navegador.mjs';

const PLAIN_TITLE = 'Painel do Estúdio';
const WAITING_TITLE = 'Esperando por você · Painel do Estúdio';
const NEED = "document.getElementById('need').textContent";
const DIRECTOR = "document.querySelector('.diretor')?.textContent ?? ''";
const WAITING_VIDEOS = "document.getElementById('esperando').textContent";

test('the title of the page says when she is needed, for a question, a permission request and a Vídeo waiting in estado, and goes back when she is not', { skip: browserMissing() }, async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data);
  const scene = { estudio, data, clock: clockOf(Date.now(), 50) };
  const session = sessionOf(1);
  const page = await openBrowser();
  try {
    await page.open(painel.address);
    await page.until('document.title', PLAIN_TITLE);
    assert.equal(await page.evaluate(NEED), '');

    reportAll([session.started(), session.prompted(), session.toolStarted(1, 'AskUserQuestion', { questions: [] })], scene);
    await page.until(DIRECTOR, 'DiretorConduzindo o estúdioÁrea: Direção');
    reportAll([session.permissionRequested('AskUserQuestion', { questions: [] })], scene);
    await page.until('document.title', WAITING_TITLE);
    assert.equal(await page.evaluate(NEED), 'O estúdio está esperando por você.');
    assert.equal(await page.evaluate(DIRECTOR), 'DiretorEsperando a sua respostaÁrea: Direção');
    reportAll([session.toolEnded(1, 'AskUserQuestion', { questions: [] })], scene);
    await page.until('document.title', PLAIN_TITLE);
    assert.equal(await page.evaluate(NEED), '');

    reportAll([session.toolStarted(2, 'Bash', { command: 'sleep 1' }), session.permissionRequested('Bash', { command: 'sleep 1' })], scene);
    await page.until('document.title', WAITING_TITLE);
    assert.equal(await page.evaluate(DIRECTOR), 'DiretorEsperando a sua permissãoÁrea: Direção');
    reportAll([session.toolEnded(2, 'Bash', { command: 'sleep 1' }), session.stopped()], scene);
    await page.until('document.title', PLAIN_TITLE);
    assert.equal(await page.evaluate(DIRECTOR), 'DiretorLivre, sem nada em andamentoÁrea: Direção');

    fs.writeFileSync(path.join(estudio, 'projetos', PROJECT, 'videos', VIDEO, 'video.md'), '---\nstatus: Revisão\nnivel: 1\n---\n# Um vídeo\n');
    await page.until('document.title', WAITING_TITLE, 8000);
    assert.equal(await page.evaluate(DIRECTOR), 'DiretorEsperando a sua decisão sobre um VídeoÁrea: Direção');
    assert.equal(await page.evaluate(WAITING_VIDEOS), `Vídeo: ${VIDEO} (Revisão)`);
  } finally {
    await page.close();
    stopPainel(painel);
  }
});
