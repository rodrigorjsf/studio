// Seam 1: `limpar-publicado`, the command that frees the disk after a publication. It deletes files,
// so every test works on a folder made for it and checks both what left and what stayed.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { insideWslDisk } from '../plugin/estudio/scripts/lib/navegador.mjs';
import {
  canalAprovado, cleanup, projetoDir, run, runWithEnv,
} from './support/narrado.mjs';
import { json, gravadoComVideo, URL_DO_VIDEO } from './support/publicado.mjs';
import {
  DRAFTS, FINAL, LONGO, MEDIA, NO_AR, OFFLINE, PROJETO, PUBLICADO_EM, RECORDS, SHORTS, TEN_DAYS_LATER, THIRTY_DAYS_LATER,
  addVideo, cleaner, confirmed, exists, filesIn, fillFolder, folderOf, linkOf, publish, publishedFamily, readRecord, standInFfmpeg, write,
} from './support/limpeza.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const stay = (folder, files) => files.forEach((file) => assert.equal(exists(folder, file), true, `${file} should stay`));
const left = (folder, files) => files.forEach((file) => assert.equal(exists(folder, file), false, `${file} should be gone`));
const groupsOf = (list) => Object.fromEntries(list.grupos.map(({ grupo, arquivos }) => [grupo, arquivos]));
const waitingOf = (out, etapa) => out.espera.find((stage) => stage.etapa === etapa);
const spawnFfmpeg = (...args) => spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args]).status;
const sha = /^[0-9a-f]{64}$/;

test('without confirmar the command deletes nothing and answers the list, the total and the code of the list', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir);
  const before = filesIn(folder);
  const out = await clean(LONGO);

  assert.equal(out.cleaned, false);
  assert.equal(out.simulacao, true);
  assert.deepEqual(out.noAr, NO_AR);
  assert.deepEqual(out.etapas, ['rascunhos', 'midias']);
  assert.deepEqual(groupsOf(out.sai), {
    versoes: 3, trabalho: 4, provas: 2, imagens: 2, narracao: 2,
  });
  assert.equal(out.sai.arquivos, DRAFTS.length + MEDIA.length);
  assert.equal(out.sai.bytes, [...DRAFTS, ...MEDIA].reduce((sum, file) => sum + fs.statSync(path.join(folder, ...file.split('/'))).size, 0));
  assert.deepEqual(waitingOf(out, 'final'), {
    etapa: 'final', motivo: 'before-28-days', aPartirDe: '2026-12-29T00:00:00.000Z', arquivos: 1, bytes: FINAL.length,
  });
  assert.match(out.confirmacao, /^[0-9a-f]{16}$/);
  assert.deepEqual(filesIn(folder), before);
});

test('with the code of the list and her yes it deletes that list, keeps every record and the final Vídeo, and writes down what left', async () => {
  const { dir, folder } = publishedFamily();
  const out = await confirmed(await cleaner(dir), LONGO);

  assert.equal(out.cleaned, true, json(out));
  left(folder, [...DRAFTS, ...MEDIA]);
  stay(folder, [FINAL, ...RECORDS, 'folha-de-imagens.jpg', 'video.md']);
  assert.equal(out.apagados.arquivos, DRAFTS.length + MEDIA.length);
  assert.deepEqual(out.falhas, []);

  const [entry, ...others] = readRecord(folder).limpezas;
  assert.equal(others.length, 0);
  assert.equal(entry.autorizadoPor, 'ela');
  assert.equal(entry.concluidaEm, TEN_DAYS_LATER);
  assert.deepEqual(entry.arquivos.map(({ arquivo }) => arquivo), [...DRAFTS, ...MEDIA].sort());
  assert.equal(entry.bytes, out.apagados.bytes);
  assert.deepEqual(entry.folhaDeImagens, { arquivo: 'folha-de-imagens.jpg', colunas: 10, ordem: ['ativos/porto.jpg', 'gerados/cidade.png'] });
  for (const { grupo, sha256 } of entry.arquivos) {
    if (['imagens', 'narracao'].includes(grupo)) assert.match(sha256, sha);
    else assert.equal(sha256, undefined);
  }
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a list that changed since it was shown is refused with the new list, and nothing is deleted', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir);
  const shown = await clean(LONGO);
  write(folder, 'revisao/v03/Pompeia 16x9.mp4');
  const before = filesIn(folder);
  const out = await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'ela' });

  assert.equal(out.reason, 'list-changed');
  assert.equal(out.sai.arquivos, shown.sai.arquivos + 1);
  assert.notEqual(out.confirmacao, shown.confirmacao);
  assert.deepEqual(filesIn(folder), before);
});

test('a Vídeo with no link recorded, or published only in the future, is never cleaned', async () => {
  const dir = canalAprovado(PROJETO);
  const delivered = addVideo(dir, 'Gran Circo', { status: 'Entregue' });
  const scheduled = addVideo(dir, 'Agendado', { publicadoEm: '2026-12-31T22:00:00.000Z' });
  [delivered, scheduled].forEach(fillFolder);
  const clean = await cleaner(dir);

  assert.equal((await clean('Gran Circo')).reason, 'not-published');
  const waiting = await clean('Agendado');
  assert.equal(waiting.reason, 'not-on-air-yet');
  assert.equal(waiting.publicadoEm, '2026-12-31T22:00:00.000Z');
  assert.equal((await clean('Agendado', { confirmar: 'x', autorizadoPor: 'ela', noArConfirmado: true })).reason, 'not-on-air-yet');
  stay(delivered, DRAFTS);
  stay(scheduled, DRAFTS);
});

test('a link YouTube says is not on air is refused, whatever she answers', async () => {
  for (const status of [400, 403, 404]) {
    const { dir, folder } = publishedFamily({ shorts: [] });
    const clean = await cleaner(dir, { statusOf: () => status });
    const out = await clean(LONGO);
    assert.equal(out.reason, 'not-on-air');
    assert.deepEqual(out.noAr, { situacao: 'fora-do-ar', detalhe: `YouTube answered ${status}` });
    assert.equal((await clean(LONGO, { confirmar: 'x', autorizadoPor: 'ela', noArConfirmado: true })).reason, 'not-on-air');
    stay(folder, DRAFTS);
  }
});

test('when YouTube gives no clear answer only her word that the Vídeo is on air lets the cleanup go on', async () => {
  for (const options of [{ oembed: OFFLINE }, { statusOf: () => 401 }, { description: '<html>Entre na sua conta</html>' }, { description: '{}' }]) {
    const { dir, folder } = publishedFamily({ shorts: [] });
    const clean = await cleaner(dir, options);
    const shown = await clean(LONGO);
    assert.equal(shown.noAr.situacao, 'nao-conferido');

    assert.equal((await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'ela' })).reason, 'on-air-unverified');
    stay(folder, DRAFTS);
    assert.equal((await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'estudio', noArConfirmado: true })).reason, 'invalid-input');

    const out = await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'ela', noArConfirmado: true });
    assert.equal(out.cleaned, true, json(out));
    assert.equal(readRecord(folder).limpezas[0].noAr.confirmadoPor, 'ela');
  }
});

test('the images and the narration wait for every Short of the family', async () => {
  const { dir, folder } = publishedFamily({ shorts: SHORTS.slice(0, 2) });
  const pending = addVideo(dir, SHORTS[2], { longo: LONGO });
  const clean = await cleaner(dir);

  const waiting = await clean(LONGO);
  assert.deepEqual(waiting.etapas, ['rascunhos']);
  assert.deepEqual(waitingOf(waiting, 'midias'), {
    etapa: 'midias', motivo: 'family-not-published', faltam: [SHORTS[2]], arquivos: MEDIA.length, bytes: MEDIA.join('').length,
  });
  assert.equal((await clean(LONGO, { etapas: ['midias'] })).reason, 'stage-not-released');
  assert.equal((await confirmed(clean, LONGO)).cleaned, true);
  left(folder, DRAFTS);
  stay(folder, MEDIA);

  assert.equal((await clean(SHORTS[0])).espera[0].motivo, 'family-not-published');
  assert.equal((await clean(SHORTS[2])).reason, 'not-published');
  publish(dir, SHORTS[2]);
  assert.equal(exists(pending, 'video.md'), true);
  assert.equal((await confirmed(clean, LONGO)).cleaned, true);
  left(folder, MEDIA);
  assert.equal(readRecord(folder).limpezas.length, 2);
});

test('with fewer than three Shorts the images and the narration wait 28 days, while a Short may still be made', async () => {
  const { dir } = publishedFamily({ shorts: SHORTS.slice(0, 1) });
  const clean = await cleaner(dir);
  const early = waitingOf(await clean(LONGO), 'midias');
  assert.equal(early.motivo, 'shorts-may-still-come');
  assert.equal(early.curtos, 1);
  assert.equal(early.aPartirDe, '2026-12-29T00:00:00.000Z');
  assert.deepEqual((await clean(LONGO, undefined, { now: THIRTY_DAYS_LATER })).etapas, ['rascunhos', 'midias']);
});

test('a delivered Short she archived with no link holds the family only for the first 28 days, and is not cleaned itself', async () => {
  const { dir } = publishedFamily({ shorts: SHORTS.slice(0, 2) });
  const archived = addVideo(dir, SHORTS[2], { longo: LONGO, status: 'Arquivado', entregueEm: '2026-11-30T12:00:00.000Z' });
  fillFolder(archived);
  const clean = await cleaner(dir);
  assert.deepEqual(waitingOf(await clean(LONGO), 'midias').faltam, [SHORTS[2]]);
  assert.deepEqual((await clean(LONGO, undefined, { now: THIRTY_DAYS_LATER })).etapas, ['rascunhos', 'midias']);
  assert.equal((await clean(SHORTS[2])).reason, 'not-published');
});

test('a Short she archived without delivering is a discarded version: it frees everything once its long Vídeo is published', async () => {
  const dir = canalAprovado(PROJETO);
  addVideo(dir, LONGO);
  const discarded = addVideo(dir, 'Descartado', { longo: LONGO, status: 'Arquivado' });
  for (const file of [...DRAFTS.filter((name) => !name.startsWith('entrega')), ...MEDIA, 'roteiro.md']) write(discarded, file);
  const clean = await cleaner(dir);
  assert.equal((await clean('Descartado')).reason, 'long-video-not-published');

  publish(dir, LONGO);
  run('registrar-limpeza', dir, 'automática');
  const shown = await clean('Descartado');
  assert.equal(shown.descartado, true);
  assert.equal((await clean('Descartado', { confirmar: shown.confirmacao, autorizadoPor: 'estudio' })).reason, 'discarded-needs-her-word');
  stay(discarded, ['revisao/v01/Pompeia 16x9.mp4']);
  const out = await confirmed(clean, 'Descartado');
  assert.equal(out.cleaned, true, json(out));
  left(discarded, MEDIA);
  left(discarded, ['revisao/v01/Pompeia 16x9.mp4']);
  stay(discarded, ['roteiro.md', 'video.md']);
});

test('a Short archived with a final file in entrega is not taken for a discarded one', async () => {
  const { dir } = publishedFamily({ shorts: [] });
  const archived = addVideo(dir, 'Sem link', { longo: LONGO, status: 'Arquivado' });
  fillFolder(archived);
  assert.equal((await (await cleaner(dir))('Sem link')).reason, 'not-published');
});

test('the published file leaves only after 28 days, with its 28-day views recorded or dismissed, and only on her word', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir);
  const late = { now: THIRTY_DAYS_LATER };
  await confirmed(clean, LONGO);
  assert.equal((await clean(LONGO, { etapas: ['final'] })).espera.motivo, 'before-28-days');
  assert.equal((await clean(LONGO, { etapas: ['final'] }, late)).espera.motivo, 'no-28-day-numbers');

  assert.equal(run('registrar-desempenho', dir, PROJETO, LONGO, json({ visualizacoes28dias: 0 })).out.recorded, true);
  const shown = await clean(LONGO, undefined, late);
  assert.deepEqual(groupsOf(shown.sai), { final: 1 });
  run('registrar-limpeza', dir, 'automática');
  assert.equal((await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'estudio' }, late)).reason, 'final-needs-her-word');
  stay(folder, [FINAL]);

  const out = await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'ela' }, late);
  assert.equal(out.cleaned, true, json(out));
  left(folder, [FINAL]);
  stay(folder, RECORDS);
  assert.match(readRecord(folder).limpezas.at(-1).arquivos[0].sha256, sha);
});

test('a dismissed 28-day mark releases the published file as its numbers do', async () => {
  const { dir } = publishedFamily();
  assert.equal(run('registrar-desempenho', dir, PROJETO, LONGO, json({ dispensar: ['28dias'] })).out.recorded, true);
  assert.deepEqual((await (await cleaner(dir))(LONGO, undefined, { now: THIRTY_DAYS_LATER })).etapas, ['rascunhos', 'midias', 'final']);
});

test('the studio cleans by itself only after she answers automática in her Perfil', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir);
  const shown = await clean(LONGO);
  const alone = { confirmar: shown.confirmacao, autorizadoPor: 'estudio' };
  assert.equal(run('estado', dir).out.perfil.limpeza, null);
  assert.equal((await clean(LONGO, alone)).reason, 'not-authorized');
  assert.deepEqual(run('registrar-limpeza', dir, 'perguntar').out, { recorded: true, limpeza: 'perguntar' });
  assert.equal((await clean(LONGO, alone)).reason, 'not-authorized');
  stay(folder, [...DRAFTS, ...MEDIA]);

  assert.deepEqual(runWithEnv({ ESTUDIO_NOW: '2026-11-15T12:00:00.000Z' }, 'registrar-limpeza', dir, 'Automatica').out, { recorded: true, limpeza: 'automática' });
  assert.equal(run('registrar-limpeza', dir, 'automática').out.recorded, true);
  assert.equal(run('estado', dir).out.perfil.limpezaDesde, '2026-11-15T12:00:00.000Z');
  assert.equal(run('registrar-limpeza', dir, 'talvez').out.reason, 'invalid-answer');
  assert.equal((await clean(LONGO, alone)).cleaned, true);
  assert.equal(readRecord(folder).limpezas[0].autorizadoPor, 'estudio');
});

test('her standing yes does not reach a Vídeo published before it, until she says yes to one cleanup of it', async () => {
  const { dir, folder } = publishedFamily({ shorts: SHORTS.slice(0, 2) });
  const clean = await cleaner(dir);
  runWithEnv({ ESTUDIO_NOW: TEN_DAYS_LATER }, 'registrar-limpeza', dir, 'automática');
  const shown = await clean(LONGO);
  assert.equal((await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'estudio' })).reason, 'older-needs-her-word');
  stay(folder, DRAFTS);

  assert.equal((await clean(LONGO, { confirmar: shown.confirmacao, autorizadoPor: 'ela' })).cleaned, true);
  assert.equal((await confirmed(clean, LONGO, { autorizadoPor: 'estudio', now: THIRTY_DAYS_LATER })).cleaned, true);
  left(folder, MEDIA);

  assert.equal(run('registrar-limpeza', dir, 'perguntar').out.recorded, true);
  assert.equal(run('estado', dir).out.perfil.limpezaDesde, null);
});

test('correcting the link of an older Vídeo does not make it new for her standing yes', async () => {
  const { dir, folder } = publishedFamily();
  runWithEnv({ ESTUDIO_NOW: TEN_DAYS_LATER }, 'registrar-limpeza', dir, 'automática');
  assert.equal(run('publicar', dir, PROJETO, LONGO, json({ url: linkOf('corrigido') })).out.publicadoEm, PUBLICADO_EM);
  assert.equal((await confirmed(await cleaner(dir), LONGO, { autorizadoPor: 'estudio' })).reason, 'older-needs-her-word');
  stay(folder, DRAFTS);
});

test('her standing yes covers a Vídeo dated the same day, and not one published hours before it', async () => {
  const { dir } = publishedFamily();
  runWithEnv({ ESTUDIO_NOW: `${PUBLICADO_EM}T18:00:00.000Z` }, 'registrar-limpeza', dir, 'automática');
  const clean = await cleaner(dir);
  publish(dir, LONGO, `${PUBLICADO_EM}T01:00:00.000Z`);
  assert.equal((await confirmed(clean, LONGO, { autorizadoPor: 'estudio' })).reason, 'older-needs-her-word');
  publish(dir, LONGO, PUBLICADO_EM);
  assert.equal((await confirmed(clean, LONGO, { autorizadoPor: 'estudio' })).cleaned, true);
});

test('with no final file in entrega the versions stay: one of them may be the only copy', async () => {
  const { dir, folder } = publishedFamily();
  fs.rmSync(path.join(folder, ...FINAL.split('/')));
  const clean = await cleaner(dir);
  const shown = await clean(LONGO);
  assert.equal(groupsOf(shown.sai).versoes, undefined);
  assert.deepEqual(shown.retidos.map(({ motivo, arquivos }) => [motivo, arquivos]), [['no-final-video', 3]]);
  assert.equal((await confirmed(clean, LONGO)).cleaned, true);
  stay(folder, ['revisao/v01/Pompeia 16x9.mp4', 'revisao/v02/Pompeia 16x9.mp4', 'entrega-v01-guardada/Pompeia 16x9.mp4']);
});

test('a file another Vídeo uses stays while that one is made, and while its own images wait', async () => {
  const { dir, folder } = publishedFamily();
  write(folder, 'gerados/farol.png');
  write(folder, 'gerados/navio à vela.png');
  const other = addVideo(dir, 'Herculano', { status: 'Construção' });
  const prefix = `projetos/${PROJETO}/videos/${LONGO}`;
  write(other, 'plano.json', json({ cenas: [{ ativo: `${prefix}/gerados/cidade.png` }] }));
  write(other, 'construcao/props.json', json({ src: `${encodeURI(`${prefix}/gerados/navio à vela.png`)}?v=1`, windows: `projetos\\${PROJETO}\\videos\\${LONGO}\\narracao\\narracao.wav` }));
  write(projetoDir(dir, PROJETO), 'licencas.json', json({
    schemaVersion: 1,
    entradas: [{ id: 'imagem-1', arquivo: `videos/${LONGO}/ativos/porto.jpg`, colocacoes: [{ video: 'Herculano', onde: 'cena 3' }] }],
  }));
  const used = ['ativos/porto.jpg', 'gerados/cidade.png', 'gerados/navio à vela.png', 'narracao/narracao.wav'];
  const clean = await cleaner(dir);

  const shown = await clean(LONGO);
  assert.deepEqual(shown.retidos.map(({ motivo, usadoPor, arquivos }) => [motivo, usadoPor, arquivos]), [['used-by-another-video', 'Herculano', used.length]]);
  assert.equal((await confirmed(clean, LONGO)).cleaned, true);
  stay(folder, used);
  left(folder, ['gerados/farol.png', 'narracao/trecho-001.wav']);

  assert.equal(run('registrar-video', dir, PROJETO, 'Herculano', json({ status: 'Entregue' })).out.recorded, true);
  publish(dir, 'Herculano');
  // Published with no Short yet: one may still be made from what it uses, its neighbour's files included.
  assert.equal((await clean(LONGO)).sai.arquivos, 0);

  assert.equal((await confirmed(clean, LONGO, { now: THIRTY_DAYS_LATER, etapas: ['midias'] })).cleaned, true);
  left(folder, used);
  stay(folder, ['folha-de-imagens.jpg', 'folha-de-imagens-2.jpg']);
});

test('a file is in use however another Vídeo writes its path, and in whatever Projeto it is', async () => {
  const { dir, folder } = publishedFamily();
  const free = 'gerados/livre.png';
  const kept = {
    'gerados/relativo.png': ['Herculano', 'plano.json', json({ ativo: `../${LONGO}/gerados/relativo.png` })],
    'gerados/maré.png': ['Herculano', 'construcao/partes/props.json', `{"src": "videos/${LONGO}/gerados/mar\\u00e9.png"}`],
    'gerados/frase.png': ['Herculano', 'notas.md', `Usar videos/${LONGO}/gerados/frase.png, a mesma da cena 3.`],
    'gerados/CAIXA.png': ['Herculano', 'plano.json', json({ ativo: `videos/${LONGO.toUpperCase()}/gerados/caixa.PNG` })],
    'gerados/par.png': ['Herculano', 'gerados/usos.json', json({ usos: [{ video: LONGO, arquivo: 'gerados/par.png' }] })],
    'gerados/base.png': ['Herculano', 'plano.json', json({ base: `videos/${LONGO}`, cenas: [{ ativo: 'gerados/base.png' }] })],
    'gerados/quebrado.png': ['Herculano', 'plano.json', `{"ativo": "videos/${LONGO}/gerados/quebrado.png"`],
    'ativos/pasta/a.jpg': ['Herculano', 'plano.json', json({ pasta: `videos/${LONGO}/ativos/pasta/` })],
  };
  addVideo(dir, 'Herculano', { status: 'Construção' });
  const clean = await cleaner(dir);
  for (const [file, [video, document, text]] of Object.entries(kept)) {
    [file, free].forEach((name) => write(folder, name));
    const place = folderOf(dir, video);
    write(place, document, text);
    const shown = await clean(LONGO);
    assert.deepEqual(shown.retidos.map(({ motivo, usadoPor, arquivos }) => [motivo, usadoPor, arquivos]), [['used-by-another-video', video, 1]], file);
    fs.rmSync(path.join(place, ...document.split('/')));
    fs.rmSync(path.join(folder, ...file.split('/')));
  }

  write(folder, 'gerados/outro-canal.png');
  const elsewhere = path.join(projetoDir(dir, 'Outro Canal'), 'videos', 'Titanic');
  write(elsewhere, 'video.md', '---\nstatus: Construção\n---\n');
  write(elsewhere, 'plano.json', json({ ativo: `projetos/${PROJETO}/videos/${LONGO}/gerados/outro-canal.png` }));
  assert.deepEqual((await clean(LONGO)).retidos.map(({ usadoPor, arquivos }) => [usadoPor, arquivos]), [['Outro Canal/Titanic', 1]]);
});

test('an image a Kit shows stays, whoever uses it', async () => {
  const { dir, folder } = publishedFamily();
  const kit = path.join(projetoDir(dir, PROJETO), 'kit.json');
  const data = JSON.parse(fs.readFileSync(kit, 'utf8'));
  fs.writeFileSync(kit, json({ ...data, referencia: `videos/${LONGO}/gerados/cidade.png` }));
  assert.equal((await confirmed(await cleaner(dir), LONGO)).cleaned, true);
  stay(folder, ['gerados/cidade.png']);
  left(folder, ['ativos/porto.jpg']);
});

test('the edit of another Vídeo keeps the files it draws, and all of them when it does not say which', async () => {
  const { dir, folder } = publishedFamily();
  write(folder, 'gerados/farol.png');
  const clean = await cleaner(dir);
  const heldBy = async (source, text) => {
    write(dir, source, text);
    const shown = await clean(LONGO);
    fs.rmSync(path.join(dir, ...source.split('/')));
    return shown.retidos.map(({ usadoPor, arquivos }) => [usadoPor, arquivos]);
  };
  const other = 'src/videos/minutos-finais-herculano/Cena.tsx';
  const data = 'src/videos/minutos-finais-herculano/cenas.json';
  const own = 'src/videos/minutos-finais-pompeia/Farol.tsx';
  const all = DRAFTS.length + MEDIA.length + 1;
  assert.deepEqual(await heldBy(other, `const src = staticFile('${PROJETO}/videos/${LONGO}/gerados/farol.png');`), [[other, 1]]);
  for (const text of [
    `const src = (nome) => staticFile(\`${PROJETO}/videos/${LONGO}/gerados/\${nome}\`);`,
    `const base = \`\${projeto}/videos/${LONGO}\`; const src = staticFile(\`\${base}/gerados/farol.png\`);`,
    `<Gerado projeto={projeto} video="${LONGO}" arquivo={props.arquivo} /><Gerado video={video} arquivo="gerados/abertura.png" />`,
  ]) assert.deepEqual(await heldBy(other, text), [[other, all]], text);
  assert.deepEqual(await heldBy(data, json({ video: LONGO, arquivo: 'gerados/farol.png' })), [[data, all]]);

  // The Vídeo's own edit uses nothing any more, whatever its folder is called, until another one takes a part of it.
  const literal = `<Gerado video="${LONGO}" arquivo="gerados/farol.png" />`;
  assert.deepEqual(await heldBy(own, literal), []);
  const root = `<Composition id="o-vulcao" defaultProps={{projeto: '${PROJETO}', video: '${LONGO}', arte: 'gerados/farol.png'}} />`;
  assert.deepEqual(await heldBy('src/Root.tsx', root), []);
  write(dir, 'src/Root.tsx', root);
  assert.deepEqual(await heldBy('src/videos/o-vulcao/Cena.tsx', literal), []);
  assert.deepEqual(await heldBy('src/videos/o-vulcao.tsx', literal), []);
  write(dir, own, literal);
  addVideo(dir, 'Herculano', { status: 'Construção' });
  assert.equal((await heldBy(other, "import {Farol} from '../minutos-finais-pompeia/Farol';")).reduce((sum, [, arquivos]) => sum + arquivos, 0), all);
});

test('a file another Vídeo came to use while the sheet was drawn is not deleted, and the new list is shown', async () => {
  const { dir, folder } = publishedFamily();
  const other = addVideo(dir, 'Herculano', { status: 'Construção' });
  const document = path.join(other, 'plano.json');
  const ffmpeg = standInFfmpeg(`printf '{"ativo": "videos/${LONGO}/gerados/cidade.png"}' > '${document}'`);
  const before = filesIn(folder);
  const out = await confirmed(await cleaner(dir, { ffmpeg }), LONGO);
  assert.equal(out.reason, 'list-changed', json(out));
  assert.equal(out.retidos[0].usadoPor, 'Herculano');
  assert.deepEqual(filesIn(folder), before);
});

test('a Vídeo whose document cannot be read holds the images and the narration: it may be a Short of the family', async () => {
  for (const damaged of ['---\nvideoLongo: Pompeia\nstatus: Planejamento\n', '---\nvideoLongo: Pompéia\nstatus: Planejamento\n---\n', '']) {
    const { dir, folder } = publishedFamily({ shorts: SHORTS.slice(0, 2) });
    write(addVideo(dir, SHORTS[2], { longo: LONGO, status: 'Planejamento' }), 'video.md', damaged);
    const out = await confirmed(await cleaner(dir), LONGO, { now: THIRTY_DAYS_LATER });
    assert.equal(out.cleaned, true, json(out));
    const waiting = waitingOf(out, 'midias');
    assert.deepEqual([waiting.motivo, waiting.ilegiveis], ['unreadable-video', [SHORTS[2]]], damaged);
    stay(folder, MEDIA);
  }
});

test('an archived Short of a long Vídeo that no longer exists holds nobody', async () => {
  const { dir } = publishedFamily();
  addVideo(dir, 'Órfão', { longo: 'Vídeo que saiu', status: 'Arquivado' });
  assert.deepEqual((await (await cleaner(dir))(LONGO)).etapas, ['rascunhos', 'midias']);
});

test('the thumbnail on her record stays, wherever it is in the folder', async () => {
  for (const [file, written] of [['revisao/v02/capa.png', 'revisao/v02/capa.png'], ['quadros/A.png', './quadros/A.png'], ['revisao/v02/capa2.png', 'revisao//./v02/capa2.png'], ['gerados/capa.png', 'gerados/capa.png']]) {
    const { dir, folder } = publishedFamily();
    write(folder, file);
    assert.equal(run('registrar-video', dir, PROJETO, LONGO, json({ miniatura: written })).out.recorded, true);
    const clean = await cleaner(dir);
    assert.deepEqual((await clean(LONGO)).retidos.map(({ motivo, arquivos }) => [motivo, arquivos]), [['recorded-thumbnail', 1]], file);
    assert.equal((await confirmed(clean, LONGO)).cleaned, true);
    stay(folder, [file]);
  }
});

test('with several delivered files only the one in the Kit Formato is called published, and an overlay is never a final file', async () => {
  const { dir, folder } = publishedFamily();
  ['entrega/Pompeia 9x16.mp4', 'entrega/Pompeia sobreposição.mov'].forEach((file) => write(folder, file));
  run('registrar-desempenho', dir, PROJETO, LONGO, json({ visualizacoes28dias: 10 }));
  const clean = await cleaner(dir);
  const shown = await clean(LONGO, { etapas: ['final'] }, { now: THIRTY_DAYS_LATER });
  assert.deepEqual(groupsOf(shown.sai), { final: 1, formatos: 2 });
  assert.deepEqual(shown.sai.grupos[0].maiores.map(({ arquivo }) => arquivo), [FINAL]);

  [FINAL, 'entrega/Pompeia 9x16.mp4'].forEach((file) => fs.rmSync(path.join(folder, ...file.split('/'))));
  assert.deepEqual((await clean(LONGO)).retidos.map(({ motivo, arquivos }) => [motivo, arquivos]), [['no-final-video', 3]]);
  // The overlay that leaves is not the Vídeo: the versions may still be its only copy.
  assert.equal((await confirmed(clean, LONGO, { etapas: ['final'], now: THIRTY_DAYS_LATER })).cleaned, true);
  assert.deepEqual((await clean(LONGO)).retidos.map(({ motivo, arquivos }) => [motivo, arquivos]), [['no-final-video', 3]]);
});

test('only an Entrega put aside by its version is the studio\'s: any other folder of hers is reported and stays', async () => {
  const { dir, folder } = publishedFamily();
  const hers = [
    'entrega-instagram/corte dela.mp4', 'revisao-cliente/versao final.mp4', 'narracao-minha-voz/gravação dela.wav', 'entrega-16x9/Pompeia 16x9.mp4',
    'ativos/trilha.mp3', 'gerados/efeito.wav', 'revisao/feedback da cliente.mov', 'revisao/cliente/corte dela.mp4', 'entrega/instagram/corte.mp4', 'entrega/trilha.mp3',
  ];
  hers.forEach((file) => write(folder, file));
  const studios = ['entrega-v03-guardada-2026-12-15/Pompeia 16x9.mp4', 'revisao/primeira-montagem/Pompeia 16x9.mp4', 'revisao/primeira-montagem/01-abertura.png'];
  studios.forEach((file) => write(folder, file));
  const out = await confirmed(await cleaner(dir), LONGO);
  assert.equal(out.cleaned, true, json(out));
  stay(folder, hers);
  left(folder, studios);
  assert.equal((await (await cleaner(dir))(LONGO)).naoReconhecidos.reduce((sum, { arquivos }) => sum + arquivos, 0), hers.length);
});

test('the drafts of a 3D shot leave with the drafts of the edit, its clip with the images, and its scripts stay', async () => {
  const { dir, folder } = publishedFamily();
  const drafts = ['animacoes/vesuvio/rascunhos/cena-02-r1/clipe.mp4', 'animacoes/vesuvio/rascunhos/cena-02-r1/folha.jpg', 'animacoes/vesuvio/provas/cena-02-1.png'];
  const clip = 'animacoes/02_vesuvio.mp4';
  const kept = ['animacoes/vesuvio/modelo.py', 'animacoes/vesuvio/cena-02.py', 'animacoes/vesuvio/ficha-02.md', 'animacoes/vesuvio/rascunhos/cena-02-r1/cena-02.py', 'animacoes/animacoes.json'];
  [...drafts, clip, ...kept].forEach((file) => write(folder, file));

  const { sai } = await (await cleaner(dir))(LONGO);
  assert.deepEqual(groupsOf(sai), {
    versoes: 4, trabalho: 4, provas: 4, imagens: 3, narracao: 2,
  });
  assert.equal((await confirmed(await cleaner(dir), LONGO)).cleaned, true);
  left(folder, [...drafts, clip]);
  stay(folder, kept);
});

test('a folder the studio does not know is reported and never deleted, and a link is never followed', async () => {
  const { dir, folder } = publishedFamily();
  write(folder, 'fotos-em-espera/torre.jpg');
  write(folder, 'solto.mp4');
  const outside = path.join(dir, 'fora');
  write(outside, 'dela.png');
  fs.symlinkSync(outside, path.join(folder, 'gerados', 'atalho'), 'junction');
  if (process.platform !== 'win32') fs.symlinkSync(path.join(outside, 'dela.png'), path.join(folder, 'gerados', 'ligada.png'));
  const clean = await cleaner(dir);
  const shown = await clean(LONGO);
  assert.deepEqual(shown.naoReconhecidos.map(({ pasta, arquivos }) => [pasta, arquivos]).sort(), [['.', 1], ['fotos-em-espera', 1]]);
  assert.equal((await confirmed(clean, LONGO)).cleaned, true);
  stay(folder, ['fotos-em-espera/torre.jpg', 'solto.mp4', 'gerados/atalho/dela.png']);
});

test('an image that cannot be drawn on the sheet stays, and is not offered again', async () => {
  const { dir, folder } = publishedFamily();
  write(folder, 'gerados/quebrada.png', 'broken');
  const clean = await cleaner(dir);
  const out = await confirmed(clean, LONGO);
  assert.equal(out.cleaned, true, json(out));
  assert.deepEqual(out.mantidos, [{ arquivo: 'gerados/quebrada.png', motivo: 'not-on-the-sheet' }]);
  stay(folder, ['gerados/quebrada.png']);
  left(folder, ['gerados/cidade.png']);
  const again = await clean(LONGO);
  assert.equal(again.sai.arquivos, 0);
  assert.equal(again.confirmacao, null);
  assert.equal(again.retidos[0].motivo, 'not-on-the-sheet');
  assert.equal((await clean(LONGO, { confirmar: 'x', autorizadoPor: 'ela' })).reason, 'nothing-to-clean');
});

test('without a working ffmpeg there is no sheet, so nothing is deleted; the drafts alone need none', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir, { ffmpeg: path.join(dir, 'sem-ffmpeg') });
  const before = filesIn(folder);
  assert.equal((await confirmed(clean, LONGO)).reason, 'no-ffmpeg');
  assert.deepEqual(filesIn(folder), before);
  assert.equal((await confirmed(clean, LONGO, { etapas: ['rascunhos'] })).cleaned, true);
  left(folder, DRAFTS);
  stay(folder, MEDIA);
});

test('a new sheet never takes the place of an earlier one, even with no record of it', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir);
  await confirmed(clean, LONGO);
  write(folder, 'folha-de-imagens.jpg', 'a primeira folha');
  fs.rmSync(path.join(folder, 'limpeza.json'));
  write(folder, 'gerados/farol.png');
  assert.equal((await confirmed(clean, LONGO)).folhaDeImagens, 'folha-de-imagens-2.jpg');
  assert.equal(fs.readFileSync(path.join(folder, 'folha-de-imagens.jpg'), 'utf8'), 'a primeira folha');
});

test('a file that changes while the sheet is drawn stays, and a record that cannot be written stops the deletion', { skip: process.platform === 'win32' && 'needs a shell stand-in' }, async () => {
  const { dir, folder } = publishedFamily();
  const audio = path.join(folder, 'narracao', 'narracao.wav');
  const before = filesIn(folder);
  const out = await confirmed(await cleaner(dir, { ffmpeg: standInFfmpeg(`printf 'outra' > '${audio}'`) }), LONGO);
  assert.equal(out.reason, 'list-changed');
  assert.deepEqual(filesIn(folder), before);

  fs.mkdirSync(path.join(folder, 'limpeza.json'));
  const refused = await (await cleaner(dir))(LONGO);
  assert.equal(refused.reason, 'invalid-record');
  assert.deepEqual(filesIn(folder), before);
});

test('a cleanup cut short is finished by the next one, which keeps the first sheet and its record', async () => {
  const { dir, folder } = publishedFamily();
  const clean = await cleaner(dir);
  await confirmed(clean, LONGO);
  const { limpezas: [first] } = readRecord(folder);
  // As a run stopped halfway leaves it: everything listed, the end never written, some files still there.
  write(folder, 'limpeza.json', json({ schemaVersion: 1, limpezas: [{ ...first, concluidaEm: null }] }));
  write(folder, 'narracao/trecho-001.wav');
  const out = await confirmed(clean, LONGO);
  assert.equal(out.cleaned, true, json(out));
  assert.equal(out.apagados.arquivos, 1);
  left(folder, MEDIA);
  assert.deepEqual(readRecord(folder).limpezas.map(({ concluidaEm }) => concluidaEm !== null), [false, true]);
});

test('a damaged record of earlier cleanups stops the command instead of being written over', async () => {
  const { dir, folder } = publishedFamily();
  write(folder, 'limpeza.json', '{"limpezas": "?"}');
  assert.equal((await (await cleaner(dir))(LONGO)).reason, 'invalid-record');
  stay(folder, DRAFTS);
});

test('a Gravado Vídeo frees its drafts, and its generated images 28 days later, never her recording', async () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', dir, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO, publicadoEm: PUBLICADO_EM })).out.published, true);
  const folder = folderOf(dir, 'Dica rápida', 'Minha Empresa');
  fillFolder(folder);
  write(folder, 'frames/visao-geral/0001.jpg');
  const recordings = fs.readdirSync(path.join(folder, 'original'));
  const clean = await cleaner(dir);
  const out = await confirmed(clean, 'Dica rápida', { projeto: 'Minha Empresa' });
  assert.equal(out.cleaned, true, json(out));
  left(folder, [...DRAFTS, 'frames/visao-geral/0001.jpg']);
  stay(folder, MEDIA);
  assert.equal(waitingOf(out, 'midias').motivo, 'other-formats-may-come');
  assert.equal((await confirmed(clean, 'Dica rápida', { projeto: 'Minha Empresa', now: THIRTY_DAYS_LATER })).cleaned, true);
  left(folder, MEDIA);
  stay(folder, [FINAL, ...RECORDS]);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'original')), recordings);
});

test('estado lists the published Vídeos with something a released stage lets go, and forgets them once cleaned', async () => {
  const { dir } = publishedFamily({ shorts: SHORTS.slice(0, 2) });
  addVideo(dir, 'Gran Circo');
  fillFolder(folderOf(dir, 'Gran Circo'));
  const listed = (now) => runWithEnv({ ESTUDIO_NOW: now }, 'estado', dir).out.limpezasLiberadas;
  assert.deepEqual(listed(TEN_DAYS_LATER), [{ projeto: PROJETO, video: LONGO, etapas: ['rascunhos'] }]);
  await confirmed(await cleaner(dir), LONGO);
  assert.deepEqual(listed(TEN_DAYS_LATER), []);
  assert.deepEqual(listed(THIRTY_DAYS_LATER), [{ projeto: PROJETO, video: LONGO, etapas: ['midias'] }]);

  const videos = run('estado', dir).out.projetos[0].videos;
  assert.deepEqual(videos.filter(({ limpo }) => limpo).map(({ id, limpo }) => [id, limpo]), [[LONGO, ['rascunhos']]]);

  // A notice never breaks the state, whatever is written in the record it reads.
  for (const record of ['{"limpezas": [{"mantidos": [null], "arquivos": [null, 3]}]}', '{"limpezas": 7}', 'nada']) {
    write(folderOf(dir, LONGO), 'limpeza.json', record);
    assert.equal(run('estado', dir).out.isEstudio, true, record);
  }
});

test('the edit of a published Vídeo holds nothing of its own family, whatever it says', async () => {
  const { dir, folder } = publishedFamily({ shorts: SHORTS.slice(0, 1) });
  write(dir, 'src/videos/minutos-finais-pompeia/Video.tsx', 'export const Video = () => <Titulo>O último dia de Pompeia</Titulo>;');
  write(dir, 'src/videos/minutos-finais-curto-1/Video.tsx', '// Pompeia, part 1');
  write(projetoDir(dir, PROJETO), 'licencas.json', json({
    schemaVersion: 1,
    entradas: [{ id: 'imagem-1', arquivo: `videos/${LONGO}/quadros/A.png`, colocacoes: [{ video: LONGO, onde: 'cena 3' }] }],
  }));
  const cleaned = await confirmed(await cleaner(dir), LONGO);
  assert.equal(cleaned.cleaned, true);
  left(folder, DRAFTS);
});

test('estado never says the published file left while it is still on disk', async () => {
  const { dir, folder } = publishedFamily();
  assert.equal(run('registrar-desempenho', dir, PROJETO, LONGO, json({ visualizacoes28dias: 900 })).out.recorded, true);
  const other = addVideo(dir, 'Herculano', { status: 'Construção' });
  write(other, 'plano.json', json({ cenas: [{ ativo: `videos/${LONGO}/${FINAL}` }] }));
  const limpo = () => run('estado', dir).out.projetos[0].videos.find(({ id }) => id === LONGO).limpo;
  const clean = await cleaner(dir);

  assert.equal((await confirmed(clean, LONGO, { now: THIRTY_DAYS_LATER, etapas: ['rascunhos', 'final'] })).cleaned, true);
  stay(folder, [FINAL]);
  assert.deepEqual(limpo(), ['rascunhos']);

  fs.rmSync(path.join(other, 'plano.json'));
  assert.equal((await confirmed(clean, LONGO, { now: THIRTY_DAYS_LATER, etapas: ['final'] })).cleaned, true);
  assert.deepEqual(limpo(), ['rascunhos', 'final']);
});

test('an unknown input, stage or authority is refused before anything is read', async () => {
  const { dir } = publishedFamily({ shorts: [] });
  const clean = await cleaner(dir);
  for (const input of [
    { apagar: true }, { etapas: [] }, { etapas: ['tudo'] }, { confirmar: '' }, { confirmar: 'x' }, { confirmar: 'x', autorizadoPor: 'alguém' },
    { autorizadoPor: 'ela' }, { confirmar: 'x', autorizadoPor: 'ela', noArConfirmado: false },
  ]) assert.equal((await clean(LONGO, input)).reason, 'invalid-input', json(input));
  assert.equal((await clean('Outro')).reason, 'unknown-video');
});

test('the space freed inside WSL is told apart from a folder on a Windows drive', () => {
  for (const folder of ['\\\\wsl.localhost\\Ubuntu\\home\\ela\\Estúdio', '\\\\wsl$\\Ubuntu\\home', '//wsl.localhost/Ubuntu/home']) assert.equal(insideWslDisk(folder, { wsl: false }), true, folder);
  assert.equal(insideWslDisk('/home/ela/Estúdio', { wsl: true }), true);
  assert.equal(insideWslDisk('/mnt/d/Estúdio', { wsl: true }), false);
  assert.equal(insideWslDisk('/home/ela/Estúdio', { wsl: false }), false);
  assert.equal(insideWslDisk('D:\\Estúdio', { wsl: false }), false);
});

test('the real ffmpeg draws one sheet with images of any size and shape, and a clip', needsFfmpeg, async () => {
  const { dir, folder } = publishedFamily();
  const draw = (source, name, ...extra) => assert.equal(spawnFfmpeg('-f', 'lavfi', '-i', source, ...extra, path.join(folder, ...name.split('/'))), 0, name);
  draw('testsrc=s=2048x1152', 'gerados/cidade.png', '-frames:v', '1');
  draw('testsrc=s=600x1100', 'gerados/torre.jpg', '-frames:v', '1');
  draw('testsrc=s=320x240:d=2', 'gerados/mar.mp4', '-pix_fmt', 'yuv420p');
  draw('testsrc=s=900x900', 'ativos/porto.jpg', '-frames:v', '1');
  const out = await confirmed(await cleaner(dir, { ffmpeg: tools.ffmpeg }), LONGO);
  assert.equal(out.cleaned, true, json(out));
  assert.deepEqual(out.mantidos, []);
  assert.deepEqual(readRecord(folder).limpezas[0].folhaDeImagens.ordem, ['ativos/porto.jpg', 'gerados/cidade.png', 'gerados/mar.mp4', 'gerados/torre.jpg']);
  const sheet = fs.readFileSync(path.join(folder, 'folha-de-imagens.jpg'));
  assert.deepEqual([...sheet.subarray(0, 2)], [0xff, 0xd8]);
});
