import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as licencas from '../plugin/estudio/scripts/lib/licencas.mjs';
import {
  canalAprovado, cleanup, gravadoAprovado, projetoDir, repoRoot, run,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';
const VIDEO = 'Pompeia';
const OUTRO_VIDEO = 'Herculano';

const SHA_VESUVIO = '9d2f05a519de490f6172570a1e46bcd1bc043c8edc5d62a4f21401ce91e5cdb0';

const registroDe = (dir) => JSON.parse(fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'), 'utf8'));
const temRegistro = (dir) => fs.existsSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'));

function projetoComVideos(videos = [VIDEO]) {
  const dir = canalAprovado();
  for (const video of videos) assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
  return dir;
}

function ativo(dir, relativo, conteudo) {
  const file = path.join(projetoDir(dir, PROJETO), ...relativo.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, conteudo);
  return file;
}

const pedidoDeFoto = (changes = {}) => ({
  arquivo: `videos/${VIDEO}/ativos/vesuvio.jpg`,
  tipo: 'imagem',
  fonte: 'wikimedia-commons',
  urls: {
    pagina: 'https://commons.wikimedia.org/wiki/File:Vesuvius_from_Pompeii.jpg',
    arquivo: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Vesuvius_from_Pompeii.jpg',
  },
  licenca: 'CC-BY-SA-4.0',
  urlDaLicenca: 'https://commons.wikimedia.org/wiki/File:Vesuvius_from_Pompeii.jpg#Licensing',
  textoDaLicenca: '{"LicenseShortName":"CC BY-SA 4.0","AttributionRequired":"true"}',
  credito: 'Maria Souza / Wikimedia Commons / CC BY-SA 4.0',
  usoComercial: true,
  somenteHotlink: false,
  modificado: true,
  colocacoes: [{ video: VIDEO, onde: 'abertura, plano do vulcão' }],
  ...changes,
});

const registrar = (dir, pedido) => run('registrar-licenca', dir, PROJETO, JSON.stringify(pedido));

test('registrar-licenca records one asset of the Projeto with its hash, its licence and where it is placed', () => {
  const dir = projetoComVideos();
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');

  const { code, out } = registrar(dir, pedidoDeFoto());
  assert.equal(code, 0);
  assert.deepEqual(out, {
    recorded: true,
    projeto: PROJETO,
    id: 'L001',
    arquivo: `videos/${VIDEO}/ativos/vesuvio.jpg`,
    hash: SHA_VESUVIO,
    tipo: 'imagem',
    colocacoes: [{ video: VIDEO, onde: 'abertura, plano do vulcão' }],
    updated: false,
  });

  const { entradas, schemaVersion } = registroDe(dir);
  assert.equal(schemaVersion, 1);
  assert.equal(entradas.length, 1);
  const { registradoEm, ...entrada } = entradas[0];
  assert.ok(!Number.isNaN(Date.parse(registradoEm)));
  const { somenteHotlink, ...registrado } = pedidoDeFoto();
  assert.deepEqual(entrada, { id: 'L001', hash: SHA_VESUVIO, ...registrado });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a second asset gets the next id and the first entry stays as it was', () => {
  const dir = projetoComVideos();
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');
  ativo(dir, `videos/${VIDEO}/ativos/forum.jpg`, 'forum');
  assert.equal(registrar(dir, pedidoDeFoto()).out.recorded, true);
  const primeira = registroDe(dir).entradas[0];

  const segunda = registrar(dir, pedidoDeFoto({ arquivo: `videos/${VIDEO}/ativos/forum.jpg` })).out;
  assert.equal(segunda.recorded, true);
  assert.equal(segunda.id, 'L002');
  assert.deepEqual(registroDe(dir).entradas[0], primeira);
});

function projetoComFoto() {
  const dir = projetoComVideos();
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');
  return dir;
}

for (const [rotulo, changes] of [
  ['an asset marked as not for commercial use', { usoComercial: false }],
  ['a Creative Commons NonCommercial licence, even when it is marked as commercial', { licenca: 'CC-BY-NC-4.0' }],
  ['a NonCommercial-ShareAlike licence written in words', { licenca: 'CC BY-NC-SA 4.0 (non-commercial)' }],
]) {
  test(`registrar-licenca refuses ${rotulo} and records nothing`, () => {
    const dir = projetoComFoto();
    const { code, out } = registrar(dir, pedidoDeFoto(changes));
    assert.equal(code, 0);
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'non-commercial-licence');
    assert.equal(temRegistro(dir), false);
  });
}

test('registrar-licenca refuses an asset whose licence only lets it be linked from its source', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({ fonte: 'outra', licenca: 'Unsplash', somenteHotlink: true })).out;
  assert.equal(out.recorded, false);
  assert.equal(out.reason, 'hotlink-only-licence');
  assert.equal(temRegistro(dir), false);
});

test('a licence that merely contains the letters nc inside a word is not taken for NonCommercial', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({ licenca: 'Licence-Ouverte-2.0' })).out;
  assert.equal(out.recorded, true, JSON.stringify(out));
});

test('registrar-licenca refuses a licence outside licencasPermitidas, names the field and records nothing', () => {
  const dir = projetoComFoto();
  const { code, out } = registrar(dir, pedidoDeFoto({ licenca: 'Licença própria da galeria' }));
  assert.equal(code, 0);
  assert.equal(out.recorded, false);
  assert.equal(out.reason, 'licence-not-allowed');
  assert.equal(out.campo, 'licenca');
  assert.equal(out.licenca, 'Licença própria da galeria');
  assert.ok(out.permitidas.includes('CC-BY-SA-4.0'));
  assert.ok(out.message.includes('licenca'));
  assert.equal(temRegistro(dir), false);
});

test('a licence outside licencasPermitidas is refused for a source outside the catalogue too', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({ fonte: 'outra', licenca: 'Licença própria da galeria' })).out;
  assert.equal(out.reason, 'licence-not-allowed');
  assert.equal(temRegistro(dir), false);
});

test('the licence list is closed: the same licence written another way is not on it', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({ licenca: 'cc by-sa 4.0' })).out;
  assert.equal(out.reason, 'licence-not-allowed');
  assert.equal(temRegistro(dir), false);
});

for (const [campo, changes, url] of [
  ['urls.pagina', { urls: { pagina: 'https://galeria.example/vesuvio', arquivo: null } }, 'https://galeria.example/vesuvio'],
  ['urls.arquivo', { urls: { pagina: 'https://commons.wikimedia.org/wiki/File:Vesuvius.jpg', arquivo: 'https://cdn.galeria.example/vesuvio.jpg' } }, 'https://cdn.galeria.example/vesuvio.jpg'],
  ['urlDaLicenca', { urlDaLicenca: 'https://creativecommons.org/licenses/by-sa/4.0/' }, 'https://creativecommons.org/licenses/by-sa/4.0/'],
]) {
  test(`registrar-licenca refuses ${campo} on a host the named source does not hold, names the field and records nothing`, () => {
    const dir = projetoComFoto();
    const { code, out } = registrar(dir, pedidoDeFoto(changes));
    assert.equal(code, 0);
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'url-outside-source');
    assert.equal(out.campo, campo);
    assert.equal(out.fonte, 'wikimedia-commons');
    assert.equal(out.url, url);
    assert.deepEqual(out.hosts, ['commons.wikimedia.org', 'upload.wikimedia.org']);
    assert.ok(out.message.includes(campo));
    assert.equal(temRegistro(dir), false);
  });
}

test('a host that only looks like a host of the source is refused', () => {
  const dir = projetoComFoto();
  for (const pagina of [
    'https://commons.wikimedia.org.galeria.example/wiki/File:Vesuvius.jpg',
    'https://commons.wikimedia.org@galeria.example/wiki/File:Vesuvius.jpg',
    'https://notcommons.wikimedia.org/wiki/File:Vesuvius.jpg',
    'https://galeria.example/commons.wikimedia.org/wiki/File:Vesuvius.jpg',
  ]) {
    const out = registrar(dir, pedidoDeFoto({ urls: { pagina, arquivo: null } })).out;
    assert.equal(out.reason, 'url-outside-source', pagina);
  }
  assert.equal(temRegistro(dir), false);
});

test('a host of the source is accepted whatever its capitals and port', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({ urls: { pagina: 'https://Commons.Wikimedia.org:443/wiki/File:Vesuvius.jpg', arquivo: null } })).out;
  assert.equal(out.recorded, true, JSON.stringify(out));
});

const ASSET_PAGES = [
  ['nasa', 'NASA-media-usage', 'https://images.nasa.gov/details/as11-40-5874'],
  ['pexels', 'Pexels', 'https://www.pexels.com/photo/2014422/'],
  ['the-met', 'CC0-1.0', 'https://www.metmuseum.org/art/collection/search/436535'],
  ['smithsonian', 'CC0-1.0', 'https://www.si.edu/object/nasm_A19700102000'],
  ['smithsonian', 'CC0-1.0', 'https://collections.si.edu/search/detail/edanmdm:nasm_A19700102000'],
  ['smithsonian', 'CC0-1.0', 'https://airandspace.si.edu/collection-objects/command-module-apollo-11'],
  ['smithsonian', 'CC0-1.0', 'https://npg.si.edu/portrait/neil-armstrong'],
  ['smithsonian', 'CC0-1.0', 'https://library.si.edu/digital-library/book/apollo-11'],
];

const assetPageFields = (fonte, licenca, pagina, changes = {}) => ({
  fonte, licenca, urls: { pagina, arquivo: null }, urlDaLicenca: null, textoDaLicenca: 'terms as the source gave them', ...changes,
});

const assetPageRequest = (...fields) => pedidoDeFoto(assetPageFields(...fields));

const LOOKALIKE_PAGES = [
  ['smithsonian', 'https://www.si.edu.galeria.example/object/nasm_A19700102000'],
  ['smithsonian', 'https://evilsi.edu/object/nasm_A19700102000'],
  ['smithsonian', 'https://si.edu.galeria.example/object/nasm_A19700102000'],
  ['smithsonian', 'https://n2t.net/ark:/65665/ng49ca746ae-1a5e-704b-e053-15f76fa0b4fa'],
  ['nasa', 'https://images.nasa.gov.galeria.example/details/as11-40-5874'],
  ['pexels', 'https://evilpexels.com/photo/2014422/'],
  ['pexels', 'https://www.pexels.com@galeria.example/photo/2014422/'],
  ['the-met', 'https://www.metmuseum.org.galeria.example/art/collection/search/436535'],
];

test('registrar-licenca records an asset whose page is on the page host of its own source', () => {
  for (const [fonte, licenca, pagina] of ASSET_PAGES) {
    const dir = projetoComFoto();
    const { code, out } = registrar(dir, assetPageRequest(fonte, licenca, pagina));
    assert.equal(code, 0);
    assert.equal(out.recorded, true, `${fonte} ${pagina}: ${JSON.stringify(out)}`);
    assert.equal(registroDe(dir).entradas[0].urls.pagina, pagina);
  }
});

test('the page of one source is refused under the fonte of another and records nothing', () => {
  for (const [ownerSource, , pagina] of ASSET_PAGES) {
    for (const fonte of ['nasa', 'pexels', 'the-met', 'smithsonian', 'wikimedia-commons']) {
      if (fonte === ownerSource) continue;
      const dir = projetoComFoto();
      const { out } = registrar(dir, assetPageRequest(fonte, 'CC0-1.0', pagina));
      assert.equal(out.recorded, false, `${pagina} under ${fonte}`);
      assert.equal(out.reason, 'url-outside-source', `${pagina} under ${fonte}`);
      assert.equal(out.campo, 'urls.pagina');
      assert.equal(out.fonte, fonte);
      assert.equal(temRegistro(dir), false);
    }
  }
});

test('a host that only looks like a page host of a catalogue source is refused, and so is the resolver the Smithsonian shares with other museums', () => {
  for (const [fonte, pagina] of LOOKALIKE_PAGES) {
    const dir = projetoComFoto();
    const { out } = registrar(dir, assetPageRequest(fonte, 'CC0-1.0', pagina));
    assert.equal(out.recorded, false, pagina);
    assert.equal(out.reason, 'url-outside-source', pagina);
    assert.equal(out.url, pagina);
    assert.equal(temRegistro(dir), false);
  }
});

test('the API and file hosts of the sources that gained a page host are still accepted for the page and the file', () => {
  const addresses = [
    ['nasa', 'NASA-media-usage', 'https://images-api.nasa.gov/asset/as11-40-5874', 'https://images-assets.nasa.gov/image/as11-40-5874/as11-40-5874~orig.jpg'],
    ['pexels', 'Pexels', 'https://api.pexels.com/v1/photos/2014422', 'https://images.pexels.com/photos/2014422/pexels-photo-2014422.jpeg'],
    ['pexels', 'Pexels', 'https://videos.pexels.com/video-files/856973/856973-hd_1920_1080_25fps.mp4', 'https://videos.pexels.com/video-files/856973/856973-hd_1920_1080_25fps.mp4'],
    ['the-met', 'CC0-1.0', 'https://collectionapi.metmuseum.org/public/collection/v1/objects/436535', 'https://images.metmuseum.org/CRDImages/ep/original/DT1567.jpg'],
    ['smithsonian', 'CC0-1.0', 'https://api.si.edu/openaccess/api/v1.0/content/edanmdm:nasm_A19700102000', 'https://ids.si.edu/ids/deliveryService?id=NASM-A19700102000-NASM2016-02344'],
  ];
  for (const [fonte, licenca, pagina, arquivo] of addresses) {
    const dir = projetoComFoto();
    const out = registrar(dir, assetPageRequest(fonte, licenca, pagina, { urls: { pagina, arquivo } })).out;
    assert.equal(out.recorded, true, `${fonte} ${pagina}: ${JSON.stringify(out)}`);
  }
});

const pedidoDoArquivoDaInternet = (urls, changes = {}) => pedidoDeFoto({
  fonte: 'internet-archive', urls, licenca: 'Public-Domain', urlDaLicenca: null, textoDaLicenca: 'No known copyright restrictions', ...changes,
});

test('a wildcard host of the source accepts its subdomains and the listed host, and nothing that merely ends alike', () => {
  const aceitos = [
    { pagina: 'https://archive.org/details/vesuvio', arquivo: 'https://ia800501.us.archive.org/12/items/vesuvio/vesuvio.jpg' },
    { pagina: 'https://archive.org/details/vesuvio', arquivo: 'https://dn790002.ca.archive.org/0/items/vesuvio/vesuvio.jpg' },
  ];
  for (const urls of aceitos) {
    const dir = projetoComFoto();
    const out = registrar(dir, pedidoDoArquivoDaInternet(urls)).out;
    assert.equal(out.recorded, true, JSON.stringify(out));
  }
  for (const arquivo of ['https://evilarchive.org/vesuvio.jpg', 'https://archive.org.galeria.example/vesuvio.jpg', 'https://galeria.example/x.archive.org/vesuvio.jpg']) {
    const dir = projetoComFoto();
    const out = registrar(dir, pedidoDoArquivoDaInternet({ pagina: 'https://archive.org/details/vesuvio', arquivo })).out;
    assert.equal(out.reason, 'url-outside-source', arquivo);
    assert.equal(out.campo, 'urls.arquivo');
    assert.equal(temRegistro(dir), false);
  }
});

test('a source outside the catalogue accepts any host', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({
    fonte: 'outra',
    urls: { pagina: 'https://museu.example/acervo/vesuvio', arquivo: 'https://cdn.museu.example/vesuvio.jpg' },
    urlDaLicenca: 'https://creativecommons.org/licenses/by-sa/4.0/',
  })).out;
  assert.equal(out.recorded, true, JSON.stringify(out));
});

test('a source with no licence address passes the check on its addresses alone', () => {
  const dir = projetoComVideos([VIDEO, OUTRO_VIDEO]);
  ativo(dir, `videos/${VIDEO}/ativos/apollo.jpg`, 'apollo');
  const out = registrar(dir, pedidoDaNasa()).out;
  assert.equal(out.recorded, true, JSON.stringify(out));
});

const registroAntigo = (dir, pedido) => {
  const { somenteHotlink, colocacoes, ...fatos } = pedido;
  const entrada = {
    id: 'L001', hash: SHA_VESUVIO, ...fatos, colocacoes, registradoEm: '2026-11-01T10:00:00.000Z',
  };
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'), `${JSON.stringify({ schemaVersion: 1, entradas: [entrada] }, null, 2)}\n`);
};

const pedidoAntigo = () => pedidoDeFoto({
  licenca: 'Licença própria da galeria',
  urls: { pagina: 'https://galeria.example/vesuvio', arquivo: null },
  urlDaLicenca: 'https://creativecommons.org/licenses/by-sa/4.0/',
});

test('a Registro with an entry the rules would now refuse still opens and still produces its credits block', () => {
  const dir = projetoComFoto();
  registroAntigo(dir, pedidoAntigo());
  assert.deepEqual(run('estado', dir).out.errors, []);
  const out = run('bloco-de-creditos', dir, PROJETO, VIDEO).out;
  assert.equal(out.generated, true);
  assert.equal(out.entradas, 1);
  assert.deepEqual(out.linhas, ['Maria Souza / Wikimedia Commons / CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ (modificado)']);
});

test('an entry recorded before the rules can still be given a new placement, and a new file with the same facts is refused', () => {
  const dir = projetoComVideos([VIDEO, OUTRO_VIDEO]);
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');
  ativo(dir, `videos/${VIDEO}/ativos/forum.jpg`, 'forum');
  registroAntigo(dir, pedidoAntigo());

  const colocada = registrar(dir, { ...pedidoAntigo(), colocacoes: [{ video: OUTRO_VIDEO, onde: 'abertura' }] }).out;
  assert.equal(colocada.recorded, true, JSON.stringify(colocada));
  assert.equal(colocada.updated, true);
  assert.equal(registroDe(dir).entradas[0].licenca, 'Licença própria da galeria');

  const nova = registrar(dir, { ...pedidoAntigo(), arquivo: `videos/${VIDEO}/ativos/forum.jpg` }).out;
  assert.equal(nova.recorded, false);
  assert.equal(nova.reason, 'licence-not-allowed');
  assert.equal(registroDe(dir).entradas.length, 1);
});

test('importar-musica and a track recorded by registrar-licenca are not held to the licence list or the source hosts', () => {
  const dir = projetoComVideos();
  const origem = baixada(dir, 'Tema.mp3', 'faixa tensa');
  const importada = importar(dir, pedidoDeImportacao(origem, {
    fonte: 'pixabay', urls: { pagina: 'https://musica.example/faixa', arquivo: null }, licenca: 'Licença própria da galeria', urlDaLicenca: null,
  })).out;
  assert.equal(importada.imported, true, JSON.stringify(importada));
  assert.deepEqual(pastaDeMusica(dir), ['Tema.mp3']);

  ativo(dir, 'musica/outra-faixa.mp3', 'outra faixa');
  const registrada = registrar(dir, pedidoDeMusica({
    arquivo: 'musica/outra-faixa.mp3', fonte: 'pixabay', urls: { pagina: 'https://musica.example/outra', arquivo: null }, licenca: 'Licença própria da galeria', urlDaLicenca: null,
  })).out;
  assert.equal(registrada.recorded, true, JSON.stringify(registrada));
});

const entradaDaLista = (changes = {}) => pedidoDeFoto({
  arquivo: 'vesuvio.jpg', autor: 'Maria Souza', colocacoes: undefined, ...changes,
});

test('the licence module answers per entry whether it can be recorded, with the refusals registrar-licenca gives', () => {
  assert.equal(licencas.recordabilityRefusal(entradaDaLista()), null);
  assert.equal(licencas.recordabilityRefusal(entradaDaLista({ fonte: 'outra', urls: { pagina: 'https://museu.example/acervo/vesuvio', arquivo: null } })), null);
  assert.equal(licencas.recordabilityRefusal(entradaDaLista({ licenca: 'Licença própria da galeria' })).reason, 'licence-not-allowed');
  assert.deepEqual(
    licencas.recordabilityRefusal(entradaDaLista({ urls: { pagina: 'https://galeria.example/vesuvio', arquivo: null } })),
    {
      reason: 'url-outside-source',
      campo: 'urls.pagina',
      fonte: 'wikimedia-commons',
      url: 'https://galeria.example/vesuvio',
      hosts: ['commons.wikimedia.org', 'upload.wikimedia.org'],
      message: 'urls.pagina is on galeria.example, which is not a host of the source wikimedia-commons (commons.wikimedia.org, upload.wikimedia.org)',
    },
  );
  assert.equal(licencas.recordabilityRefusal(entradaDaLista({ usoComercial: false })).reason, 'non-commercial-licence');
  assert.equal(licencas.recordabilityRefusal(entradaDaLista({ somenteHotlink: true })).reason, 'hotlink-only-licence');
  assert.equal(licencas.recordabilityRefusal(entradaDaLista({ credito: '' })).reason, 'invalid-request');
  assert.equal(licencas.recordabilityRefusal(entradaDaLista({ tipo: 'musica', humores: ['tenso'], licenca: 'Licença própria da galeria' })), null);
});

test('the licence module answers for the page hosts of the catalogue as registrar-licenca does', () => {
  const cases = [
    ...ASSET_PAGES,
    ['nasa', 'NASA-media-usage', 'https://www.pexels.com/photo/2014422/'],
    ...LOOKALIKE_PAGES.map(([fonte, pagina]) => [fonte, 'CC0-1.0', pagina]),
  ];
  for (const [fonte, licenca, pagina] of cases) {
    const refusal = licencas.recordabilityRefusal(entradaDaLista(assetPageFields(fonte, licenca, pagina)));
    const { out } = registrar(projetoComFoto(), assetPageRequest(fonte, licenca, pagina));
    assert.equal(refusal === null, out.recorded === true, pagina);
    if (refusal) assert.deepEqual(out, { recorded: false, ...refusal }, pagina);
  }
});

test('the novo-video skill lists the two refusals of a new entry and what to do about each', () => {
  const skill = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'skills', 'novo-video', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
  const tabela = skill.split('### Free-licence media, the Registro de licenças and the music folder\n')[1]?.split('\n### ')[0] ?? '';
  const linhas = tabela.split('\n').filter((linha) => linha.startsWith('|'));
  const licenca = linhas.find((linha) => linha.includes('reason: "licence-not-allowed"'));
  const url = linhas.find((linha) => linha.includes('reason: "url-outside-source"'));
  assert.ok(licenca, 'a row for licence-not-allowed');
  assert.ok(url, 'a row for url-outside-source');
  assert.ok(licenca.includes('licencasPermitidas') && licenca.includes('permitidas'), licenca);
  assert.ok(url.includes('campo') && url.includes('hosts'), url);
});

test('the registrar-licenca example of the novo-video skill records once its placeholders are filled', () => {
  const skill = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'skills', 'novo-video', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
  const exemplo = skill.split('\n').find((linha) => linha.includes('estudio.mjs" registrar-licenca "." "<projeto>" \'{"arquivo": "videos/Pompeia')).match(/'(\{.*\})'/)[1];
  const { urls } = pedidoDeFoto();
  const pedido = exemplo
    .replace('<page of the asset>', urls.pagina)
    .replace('<address the file came from>', urls.arquivo)
    .replace('<licence text address>', 'https://creativecommons.org/licenses/by-sa/4.0/');

  const { out } = run('registrar-licenca', projetoComFoto(), PROJETO, pedido);

  assert.equal(out.recorded, true, JSON.stringify(out));
});

const semCampo = (campo) => {
  const { [campo]: _omitted, ...resto } = pedidoDeFoto();
  return resto;
};

for (const [rotulo, pedido, mensagem] of [
  ['an unknown kind of asset', pedidoDeFoto({ tipo: 'holograma' }), /^tipo must be one of: imagem, video, musica, efeito, mapa$/],
  ['a source that is not on the list', pedidoDeFoto({ fonte: 'google-imagens' }), /^fonte must be one of: pexels, pixabay, nasa, wikimedia-commons, internet-archive, smithsonian, the-met, esa-eso, natural-earth, outra$/],
  ['an asset page that is not a web address', pedidoDeFoto({ urls: { pagina: 'vesuvio', arquivo: null } }), /^urls\.pagina must be the web address of the asset page$/],
  ['a missing credit line', semCampo('credito'), /^credito must be the credit line to print, in one line$/],
  ['a credit line on two lines', pedidoDeFoto({ credito: 'Maria Souza\nWikimedia Commons' }), /^credito must be/],
  ['a missing licence snapshot', pedidoDeFoto({ textoDaLicenca: '  ' }), /^textoDaLicenca must be the licence terms as the source gave them$/],
  ['an unanswered commercial-use question', semCampo('usoComercial'), /^usoComercial must be true or false$/],
  ['an unanswered hotlink question', semCampo('somenteHotlink'), /^somenteHotlink must be true or false$/],
  ['an unanswered modified question', semCampo('modificado'), /^modificado must be true or false$/],
  ['a placement with no Vídeo', pedidoDeFoto({ colocacoes: [{ onde: 'abertura' }] }), /^colocacoes\[0\] must name the Vídeo/],
  ['a field no entry has', pedidoDeFoto({ hash: 'abc' }), /^hash is not a field of an entry/],
  ['moods on an image', pedidoDeFoto({ humores: ['tenso'] }), /^humores is only for a track of music$/],
]) {
  test(`registrar-licenca refuses ${rotulo}`, () => {
    const dir = projetoComFoto();
    const out = registrar(dir, pedido).out;
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'invalid-request');
    assert.match(out.message, mensagem);
    assert.equal(temRegistro(dir), false);
  });
}

test('registrar-licenca refuses a request that is not a JSON object', () => {
  const dir = projetoComFoto();
  const out = run('registrar-licenca', dir, PROJETO, '[1, 2').out;
  assert.equal(out.recorded, false);
  assert.equal(out.reason, 'invalid-request');
  assert.match(out.message, /not valid JSON/);
});

for (const [rotulo, arquivo] of [
  ['a file that does not exist', `videos/${VIDEO}/ativos/ausente.jpg`],
  ['a folder', `videos/${VIDEO}/ativos`],
  ['a path that climbs out of the Projeto', `../${PROJETO}/kit.json`],
  ['an absolute path', '/etc/hostname'],
]) {
  test(`registrar-licenca refuses ${rotulo} as the asset file`, () => {
    const dir = projetoComFoto();
    const out = registrar(dir, pedidoDeFoto({ arquivo })).out;
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'asset-not-found');
    assert.equal(temRegistro(dir), false);
  });
}

test('registrar-licenca refuses a placement in a Vídeo the Projeto does not have', () => {
  const dir = projetoComFoto();
  const out = registrar(dir, pedidoDeFoto({ colocacoes: [{ video: 'Atlantida', onde: 'abertura' }] })).out;
  assert.deepEqual(out, { recorded: false, reason: 'unknown-video', projeto: PROJETO, video: 'Atlantida' });
  assert.equal(temRegistro(dir), false);
});

test('registrar-licenca refuses a Projeto that is Gravado and one that does not exist', () => {
  const dir = projetoComFoto();
  gravadoAprovado(dir, 'Minha Empresa');
  const gravado = run('registrar-licenca', dir, 'Minha Empresa', JSON.stringify(pedidoDeFoto())).out;
  assert.deepEqual(gravado, { recorded: false, reason: 'not-narrado', projeto: 'Minha Empresa', tipo: 'gravado' });
  assert.deepEqual(run('registrar-licenca', dir, 'Nenhum', JSON.stringify(pedidoDeFoto())).out, { recorded: false, reason: 'unknown-projeto' });
});

test('registrar-licenca refuses to go on when the Registro de licenças is not valid', () => {
  const dir = projetoComFoto();
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'), '{"schemaVersion": 1, "entradas": {}}');
  const out = registrar(dir, pedidoDeFoto()).out;
  assert.equal(out.recorded, false);
  assert.equal(out.reason, 'invalid-registro');
  assert.equal(out.message, 'entradas must be a list');
});

test('recording an asset again adds the new placement, and an unchanged request or a changed licence is refused', () => {
  const dir = projetoComVideos([VIDEO, OUTRO_VIDEO]);
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');
  assert.equal(registrar(dir, pedidoDeFoto()).out.recorded, true);

  const novoLugar = pedidoDeFoto({ colocacoes: [{ video: OUTRO_VIDEO, onde: 'capa do capítulo 2' }] });
  const added = registrar(dir, novoLugar).out;
  assert.equal(added.recorded, true);
  assert.equal(added.id, 'L001');
  assert.equal(added.updated, true);
  assert.deepEqual(added.colocacoes, [
    { video: VIDEO, onde: 'abertura, plano do vulcão' },
    { video: OUTRO_VIDEO, onde: 'capa do capítulo 2' },
  ]);
  assert.equal(registroDe(dir).entradas.length, 1);

  assert.deepEqual(registrar(dir, novoLugar).out, { recorded: false, reason: 'already-recorded', projeto: PROJETO, id: 'L001' });
  const outroCredito = registrar(dir, pedidoDeFoto({ credito: 'Outra pessoa', colocacoes: [{ video: OUTRO_VIDEO, onde: 'fim' }] })).out;
  assert.deepEqual(outroCredito, { recorded: false, reason: 'record-differs', projeto: PROJETO, id: 'L001', campo: 'credito' });
  assert.equal(registroDe(dir).entradas[0].colocacoes.length, 2);
});

const pedidoDeMusica = (changes = {}) => ({
  arquivo: 'musica/tema-tenso.mp3',
  tipo: 'musica',
  fonte: 'outra',
  urls: { pagina: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100612', arquivo: null },
  licenca: 'CC-BY-4.0',
  urlDaLicenca: 'https://creativecommons.org/licenses/by/4.0/',
  textoDaLicenca: 'Creative Commons: By Attribution 4.0',
  credito: 'Kevin MacLeod / Incompetech',
  usoComercial: true,
  somenteHotlink: false,
  modificado: false,
  humores: ['tenso'],
  colocacoes: [{ video: VIDEO, onde: 'cama de música' }],
  ...changes,
});

const pedidoDaNasa = (changes = {}) => ({
  arquivo: `videos/${VIDEO}/ativos/apollo.jpg`,
  tipo: 'imagem',
  fonte: 'nasa',
  urls: { pagina: 'https://images-api.nasa.gov/asset/as11-40-5874', arquivo: 'https://images-assets.nasa.gov/image/as11-40-5874/as11-40-5874~orig.jpg' },
  licenca: 'NASA-media-usage',
  urlDaLicenca: null,
  textoDaLicenca: 'NASA content is generally not copyrighted. NASA should be acknowledged as the source.',
  credito: 'NASA/JPL-Caltech',
  usoComercial: true,
  somenteHotlink: false,
  modificado: false,
  colocacoes: [{ video: VIDEO, onde: 'plano 14' }, { video: OUTRO_VIDEO, onde: 'plano 3' }],
  ...changes,
});

function projetoComTresAtivos() {
  const dir = projetoComVideos([VIDEO, OUTRO_VIDEO]);
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');
  ativo(dir, `videos/${VIDEO}/ativos/apollo.jpg`, 'apollo');
  ativo(dir, `videos/${OUTRO_VIDEO}/ativos/forum.jpg`, 'forum');
  ativo(dir, 'musica/tema-tenso.mp3', 'faixa tensa');
  for (const pedido of [
    pedidoDeFoto(),
    pedidoDaNasa(),
    pedidoDeFoto({ arquivo: `videos/${OUTRO_VIDEO}/ativos/forum.jpg`, credito: 'Joana Lima / Wikimedia Commons / CC0', licenca: 'CC0-1.0', urlDaLicenca: null, modificado: false, colocacoes: [{ video: OUTRO_VIDEO, onde: 'abertura' }] }),
    pedidoDeMusica(),
  ]) assert.equal(registrar(dir, pedido).out.recorded, true);
  return dir;
}

test('bloco-de-creditos lists the credit line of every asset a Vídeo uses, music first, and marks what was modified', () => {
  const dir = projetoComTresAtivos();
  const { code, out } = run('bloco-de-creditos', dir, PROJETO, VIDEO);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    generated: true,
    projeto: PROJETO,
    video: VIDEO,
    entradas: 3,
    linhas: [
      'Kevin MacLeod / Incompetech https://creativecommons.org/licenses/by/4.0/',
      'Maria Souza / Wikimedia Commons / CC BY-SA 4.0 https://commons.wikimedia.org/wiki/File:Vesuvius_from_Pompeii.jpg#Licensing (modificado)',
      'NASA/JPL-Caltech',
    ],
    bloco: [
      'Créditos',
      '- Kevin MacLeod / Incompetech https://creativecommons.org/licenses/by/4.0/',
      '- Maria Souza / Wikimedia Commons / CC BY-SA 4.0 https://commons.wikimedia.org/wiki/File:Vesuvius_from_Pompeii.jpg#Licensing (modificado)',
      '- NASA/JPL-Caltech',
    ].join('\n'),
  });
});

test('bloco-de-creditos of another Vídeo holds only the assets placed in it', () => {
  const dir = projetoComTresAtivos();
  const out = run('bloco-de-creditos', dir, PROJETO, OUTRO_VIDEO).out;
  assert.equal(out.entradas, 2);
  assert.deepEqual(out.linhas, ['NASA/JPL-Caltech', 'Joana Lima / Wikimedia Commons / CC0']);
});

test('bloco-de-creditos prints a credit line once when two assets share it', () => {
  const dir = projetoComVideos();
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio.jpg`, 'vesuvio');
  ativo(dir, `videos/${VIDEO}/ativos/vesuvio-2.jpg`, 'vesuvio, de outro ângulo');
  assert.equal(registrar(dir, pedidoDeFoto()).out.recorded, true);
  assert.equal(registrar(dir, pedidoDeFoto({ arquivo: `videos/${VIDEO}/ativos/vesuvio-2.jpg` })).out.recorded, true);
  const out = run('bloco-de-creditos', dir, PROJETO, VIDEO).out;
  assert.equal(out.entradas, 2);
  assert.equal(out.linhas.length, 1);
});

test('a Vídeo with no third-party asset has no credits block', () => {
  const dir = projetoComVideos();
  assert.deepEqual(run('bloco-de-creditos', dir, PROJETO, VIDEO).out, {
    generated: true, projeto: PROJETO, video: VIDEO, entradas: 0, linhas: [], bloco: null,
  });
});

test('bloco-de-creditos refuses a Vídeo, a Projeto or a registry it cannot read', () => {
  const dir = projetoComTresAtivos();
  assert.deepEqual(run('bloco-de-creditos', dir, PROJETO, 'Atlantida').out, { generated: false, reason: 'unknown-video', projeto: PROJETO });
  assert.deepEqual(run('bloco-de-creditos', dir, 'Nenhum', VIDEO).out, { generated: false, reason: 'unknown-projeto' });
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'), 'não é JSON');
  const broken = run('bloco-de-creditos', dir, PROJETO, VIDEO).out;
  assert.equal(broken.generated, false);
  assert.equal(broken.reason, 'invalid-registro');
});

test('bloco-de-creditos refuses a Vídeo of a Gravado Projeto', () => {
  const dir = projetoComVideos();
  gravadoAprovado(dir, 'Minha Empresa');
  const gravacao = path.join(path.dirname(dir), 'gravação.mp4');
  fs.writeFileSync(gravacao, 'vídeo gravado pela Criadora');
  assert.equal(run('novo-video', dir, 'Minha Empresa', 'Dica', gravacao).out.created, true);
  assert.deepEqual(run('bloco-de-creditos', dir, 'Minha Empresa', 'Dica').out, {
    generated: false, reason: 'not-narrado', projeto: 'Minha Empresa', video: 'Dica',
  });
});

const SHA_FAIXA_TENSA = '9665413163123ed6e4f452f3a2a07bbdccd9b5da0f83c2648c6074947348d910';

const baixada = (dir, nome, conteudo) => {
  const file = path.join(path.dirname(dir), 'Downloads', nome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, conteudo);
  return file;
};

const pedidoDeImportacao = (arquivo, changes = {}) => {
  const { tipo, arquivo: _arquivo, ...resto } = pedidoDeMusica({ colocacoes: [], ...changes });
  return { arquivo, ...resto };
};

const importar = (dir, pedido) => run('importar-musica', dir, PROJETO, JSON.stringify(pedido));
const pastaDeMusica = (dir) => fs.readdirSync(path.join(projetoDir(dir, PROJETO), 'musica'));

test('importar-musica copies the downloaded track into the music folder and records it with its moods', () => {
  const dir = projetoComVideos();
  const origem = baixada(dir, 'Tema Tenso.mp3', 'faixa tensa');

  const { code, out } = importar(dir, pedidoDeImportacao(origem, { humores: ['Tenso', 'sombrio'] }));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    imported: true,
    projeto: PROJETO,
    id: 'L001',
    arquivo: 'musica/Tema Tenso.mp3',
    hash: SHA_FAIXA_TENSA,
    tipo: 'musica',
    colocacoes: [],
    humores: ['tenso', 'sombrio'],
    updated: false,
    copied: true,
  });
  assert.deepEqual(pastaDeMusica(dir), ['Tema Tenso.mp3']);
  assert.equal(fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'musica', 'Tema Tenso.mp3'), 'utf8'), 'faixa tensa');
  assert.equal(fs.readFileSync(origem, 'utf8'), 'faixa tensa');

  const [entrada] = registroDe(dir).entradas;
  assert.equal(entrada.tipo, 'musica');
  assert.equal(entrada.arquivo, 'musica/Tema Tenso.mp3');
  assert.equal(entrada.hash, SHA_FAIXA_TENSA);
  assert.deepEqual(entrada.humores, ['tenso', 'sombrio']);
  assert.equal(entrada.credito, 'Kevin MacLeod / Incompetech');
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('the credits block of a Vídeo carries the track of an import once the track is placed in it', () => {
  const dir = projetoComVideos();
  const origem = baixada(dir, 'Tema Tenso.mp3', 'faixa tensa');
  assert.equal(importar(dir, pedidoDeImportacao(origem)).out.imported, true);
  assert.equal(run('bloco-de-creditos', dir, PROJETO, VIDEO).out.entradas, 0);

  const placed = importar(dir, pedidoDeImportacao(origem, { colocacoes: [{ video: VIDEO, onde: 'cama de música' }] })).out;
  assert.equal(placed.imported, true);
  assert.equal(placed.updated, true);
  assert.equal(placed.copied, false);
  assert.deepEqual(run('bloco-de-creditos', dir, PROJETO, VIDEO).out.linhas, ['Kevin MacLeod / Incompetech https://creativecommons.org/licenses/by/4.0/']);
});

test('importar-musica refuses a forbidden licence and copies nothing', () => {
  const dir = projetoComVideos();
  const origem = baixada(dir, 'Tema.mp3', 'faixa tensa');
  const naoComercial = importar(dir, pedidoDeImportacao(origem, { licenca: 'CC-BY-NC-4.0' })).out;
  assert.equal(naoComercial.imported, false);
  assert.equal(naoComercial.reason, 'non-commercial-licence');
  const hotlink = importar(dir, pedidoDeImportacao(origem, { somenteHotlink: true })).out;
  assert.equal(hotlink.reason, 'hotlink-only-licence');
  assert.deepEqual(pastaDeMusica(dir), []);
  assert.equal(temRegistro(dir), false);
});

test('importar-musica refuses a file that is not audio, one that is missing, and a track given a mood the studio does not know', () => {
  const dir = projetoComVideos();
  const imagem = baixada(dir, 'capa.jpg', 'não é som');
  assert.equal(importar(dir, pedidoDeImportacao(imagem)).out.reason, 'not-audio');
  assert.equal(importar(dir, pedidoDeImportacao(path.join(path.dirname(dir), 'Downloads', 'ausente.mp3'))).out.reason, 'file-not-found');
  assert.equal(importar(dir, pedidoDeImportacao(baixada(dir, 'a.mp3', 'a'), { humores: ['alegre'] })).out.reason, 'invalid-request');
  assert.equal(importar(dir, pedidoDeImportacao(baixada(dir, 'b.mp3', 'b'), { humores: [] })).out.reason, 'invalid-request');
  assert.equal(importar(dir, { ...pedidoDeImportacao(baixada(dir, 'c.mp3', 'c')), tipo: 'imagem' }).out.reason, 'invalid-request');
  assert.deepEqual(pastaDeMusica(dir), []);
  assert.equal(temRegistro(dir), false);
});

test('importar-musica never overwrites a different file that already has the name', () => {
  const dir = projetoComVideos();
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'musica', 'Tema.mp3'), 'outra faixa, a dela');
  const out = importar(dir, pedidoDeImportacao(baixada(dir, 'Tema.mp3', 'faixa tensa'))).out;
  assert.deepEqual(out, { imported: false, reason: 'name-taken', projeto: PROJETO, arquivo: 'musica/Tema.mp3' });
  assert.equal(fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'musica', 'Tema.mp3'), 'utf8'), 'outra faixa, a dela');
  assert.equal(temRegistro(dir), false);
});

test('importar-musica records a track she already put in the folder without copying it again', () => {
  const dir = projetoComVideos();
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'musica', 'Tema.mp3'), 'faixa tensa');
  const out = importar(dir, pedidoDeImportacao(baixada(dir, 'Tema.mp3', 'faixa tensa'))).out;
  assert.equal(out.imported, true);
  assert.equal(out.copied, false);
  assert.equal(out.arquivo, 'musica/Tema.mp3');
  assert.deepEqual(pastaDeMusica(dir), ['Tema.mp3']);
});

test('importar-musica refuses the same track twice and a Projeto that is not Narrado', () => {
  const dir = projetoComVideos();
  const origem = baixada(dir, 'Tema.mp3', 'faixa tensa');
  assert.equal(importar(dir, pedidoDeImportacao(origem)).out.imported, true);
  assert.deepEqual(importar(dir, pedidoDeImportacao(origem)).out, { imported: false, reason: 'already-recorded', projeto: PROJETO, id: 'L001' });
  gravadoAprovado(dir, 'Minha Empresa');
  const gravado = run('importar-musica', dir, 'Minha Empresa', JSON.stringify(pedidoDeImportacao(origem))).out;
  assert.deepEqual(gravado, { imported: false, reason: 'not-narrado', projeto: 'Minha Empresa', tipo: 'gravado' });
});

test('registrar-licenca keeps a track of music inside the music folder, with moods, and only audio', () => {
  const dir = projetoComVideos();
  ativo(dir, 'musica/tema-tenso.mp3', 'faixa tensa');
  ativo(dir, 'musica/capa.jpg', 'não é som');
  ativo(dir, `videos/${VIDEO}/ativos/tema.mp3`, 'faixa tensa');
  assert.equal(registrar(dir, pedidoDeMusica({ arquivo: `videos/${VIDEO}/ativos/tema.mp3` })).out.reason, 'music-outside-folder');
  assert.equal(registrar(dir, pedidoDeMusica({ arquivo: 'musica/capa.jpg' })).out.reason, 'not-audio');
  assert.equal(registrar(dir, pedidoDeMusica({ humores: undefined })).out.reason, 'invalid-request');
  assert.equal(registrar(dir, pedidoDeMusica()).out.recorded, true);
});

const escolher = (dir, humor) => run('escolher-musica', dir, PROJETO, humor);

function pastaComDuasFaixas() {
  const dir = projetoComVideos();
  const tenso = baixada(dir, 'tema-tenso.mp3', 'faixa tensa');
  const calma = baixada(dir, 'tema-calmo.mp3', 'faixa calma');
  assert.equal(importar(dir, pedidoDeImportacao(tenso, { humores: ['tenso', 'sombrio'], credito: 'Faixa tensa' })).out.imported, true);
  assert.equal(importar(dir, pedidoDeImportacao(calma, { humores: ['calmo', 'melancolico', 'sombrio'], credito: 'Faixa calma' })).out.imported, true);
  return dir;
}

test('escolher-musica picks a recorded track whose mood fits and lists the others that fit', () => {
  const dir = pastaComDuasFaixas();
  const { code, out } = escolher(dir, 'tenso');
  assert.equal(code, 0);
  assert.deepEqual(out, {
    picked: true,
    projeto: PROJETO,
    humor: 'tenso',
    faixa: { id: 'L001', arquivo: 'musica/tema-tenso.mp3', humores: ['tenso', 'sombrio'], credito: 'Faixa tensa' },
    candidatas: ['L001'],
    semRegistro: [],
    indisponiveis: [],
  });
  const sombrio = escolher(dir, 'sombrio').out;
  assert.equal(sombrio.faixa.id, 'L001');
  assert.deepEqual(sombrio.candidatas, ['L001', 'L002']);
});

test('escolher-musica reads the mood without regard to accents or capitals', () => {
  const dir = pastaComDuasFaixas();
  assert.equal(escolher(dir, 'Melancólico').out.faixa.id, 'L002');
});

test('escolher-musica names the mood and gives a search link when no track of the folder fits', () => {
  const dir = pastaComDuasFaixas();
  assert.deepEqual(escolher(dir, 'épico').out, {
    picked: false,
    reason: 'no-track-for-mood',
    projeto: PROJETO,
    humor: 'epico',
    termoDeBusca: 'epic',
    busca: 'https://pixabay.com/music/search/epic/',
    pasta: 'musica',
    semRegistro: [],
    indisponiveis: [],
  });
});

test('escolher-musica never picks a track that has no record, and says which files lack one', () => {
  const dir = projetoComVideos();
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'musica', 'solta.mp3'), 'sem registro');
  const out = escolher(dir, 'tenso').out;
  assert.equal(out.picked, false);
  assert.equal(out.reason, 'no-track-for-mood');
  assert.deepEqual(out.semRegistro, ['musica/solta.mp3']);
});

test('escolher-musica never picks a track whose file is missing or was replaced after it was recorded', () => {
  const dir = pastaComDuasFaixas();
  const pasta = path.join(projetoDir(dir, PROJETO), 'musica');
  fs.writeFileSync(path.join(pasta, 'tema-tenso.mp3'), 'outra faixa no mesmo nome');
  fs.rmSync(path.join(pasta, 'tema-calmo.mp3'));
  const out = escolher(dir, 'sombrio').out;
  assert.equal(out.picked, false);
  assert.deepEqual(out.indisponiveis, [{ id: 'L001', motivo: 'changed' }, { id: 'L002', motivo: 'missing' }]);
  assert.deepEqual(out.semRegistro, []);
});

test('escolher-musica refuses a mood the studio does not know, and a Projeto that is not Narrado', () => {
  const dir = pastaComDuasFaixas();
  const desconhecido = escolher(dir, 'alegre').out;
  assert.equal(desconhecido.picked, false);
  assert.equal(desconhecido.reason, 'unknown-humor');
  assert.deepEqual(desconhecido.humores, ['tenso', 'misterioso', 'sombrio', 'melancolico', 'epico', 'dramatico', 'calmo', 'esperancoso', 'nostalgico']);
  gravadoAprovado(dir, 'Minha Empresa');
  assert.deepEqual(run('escolher-musica', dir, 'Minha Empresa', 'tenso').out, { picked: false, reason: 'not-narrado', projeto: 'Minha Empresa', tipo: 'gravado' });
});
