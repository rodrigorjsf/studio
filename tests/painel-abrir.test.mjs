import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dataFolderWithNode, estudioWithVideos, followStream, openPainel, request, serversOf, stopPainel,
} from './support/painel.mjs';
import { wait } from './support/navegador.mjs';
import { browserOpener } from '../plugin/estudio/scripts/lib/navegador.mjs';

async function untilPagesWatching(painel, expected) {
  const deadline = Date.now() + 5000;
  let answer;
  while (Date.now() < deadline) {
    answer = JSON.parse((await request(painel.address, 'paginas')).body);
    if (answer.pages === expected) return answer;
    await wait(50);
  }
  throw new Error(`the server never counted ${expected} pages: ${JSON.stringify(answer)}`);
}

test('the command names the program that opens the address in her browser, the way the Entrega names the one that opens its folder', () => {
  const data = dataFolderWithNode();
  const painel = openPainel(estudioWithVideos(), data);
  assert.equal(painel.open, true);
  assert.equal(painel.watching, false);
  assert.deepEqual(painel.abrir, browserOpener(painel.address));
  assert.deepEqual(painel.abrir.argumentos, [painel.address]);
  stopPainel(painel);
});

test('while a page watches the Painel the command answers the same address and opens nothing, so tabs do not pile up', async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const first = openPainel(estudio, data);
  const page = followStream(first);
  await untilPagesWatching(first, 1);

  const again = openPainel(estudio, data);
  assert.equal(again.address, first.address);
  assert.equal(again.watching, true);
  assert.equal(again.abrir, null);
  assert.equal(serversOf(data).length, 1);

  page.close();
  await untilPagesWatching(first, 0);
  const closed = openPainel(estudio, data);
  assert.equal(closed.address, first.address);
  assert.equal(closed.watching, false);
  assert.deepEqual(closed.abrir, browserOpener(first.address));
  stopPainel(first);
});

test('the count of pages watching is answered to the token only, as a read', async () => {
  const painel = openPainel(estudioWithVideos(), dataFolderWithNode());
  assert.deepEqual(JSON.parse((await request(painel.address, 'paginas')).body), { pages: 0 });
  const page = followStream(painel);
  assert.deepEqual(await untilPagesWatching(painel, 1), { pages: 1 });
  const wrongToken = `http://127.0.0.1:${painel.port}/${'x'.repeat(painel.token.length)}/paginas`;
  assert.equal((await request(wrongToken, '')).status, 403);
  assert.equal((await request(painel.address, 'paginas', { method: 'POST' })).status, 405);
  page.close();
  stopPainel(painel);
});
