import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  answerChannel, canalAprovado, canalNarrado, cleanup, gravadoAprovado, projetoDir, readKit, run,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';
const VIDEO = 'Pompeia';

const ROTEIRO = [
  '# Pompeia',
  '',
  'A manhã de 24 de outubro de 79 começou como qualquer outra. O silêncio caiu sobre a baía.',
  'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
].join('\n');

const fontePrimaria = (extra = {}) => ({
  url: 'https://arquivo.example.org/cartas/plinio-a-tacito',
  titulo: 'Carta de Plínio, o Jovem, a Tácito',
  editora: 'Arquivo Clássico',
  data: '106',
  tipo: 'primaria',
  independente: true,
  ...extra,
});

const fonteSecundaria = (editora, extra = {}) => ({
  url: `https://${editora.toLowerCase().replaceAll(' ', '')}.example.net/pompeia`,
  titulo: `Pompeia segundo ${editora}`,
  editora,
  data: '2019-05-02',
  tipo: 'secundaria',
  independente: true,
  ...extra,
});

const DOSSIE = {
  schemaVersion: 1,
  afirmacoes: [
    {
      id: 'a1',
      frase: 'A manhã de 24 de outubro de 79 começou como qualquer outra.',
      fontes: [fontePrimaria()],
      divergencia: null,
    },
    {
      id: 'a2',
      frase: 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
      fontes: [fonteSecundaria('Revista de História Antiga'), fonteSecundaria('Museu Arqueológico')],
      divergencia: null,
    },
  ],
};

const folderOf = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);

function videoComDossie({ roteiro = ROTEIRO, dossie = DOSSIE, dir = canalAprovado(), status = 'Roteiro' } = {}) {
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status })).out.recorded, true);
  if (roteiro !== null) fs.writeFileSync(path.join(folderOf(dir), 'roteiro.md'), roteiro);
  if (dossie !== null) fs.writeFileSync(path.join(folderOf(dir), 'dossie.json'), typeof dossie === 'string' ? dossie : JSON.stringify(dossie));
  return dir;
}

const conferir = (dir) => run('dossie', dir, PROJETO, VIDEO).out;
const codigos = (out) => out.problemas.map((p) => p.codigo);

test('a Dossiê whose claims each rest on a primary source or two independent secondary ones, covering every factual sentence, is ready', () => {
  const dir = videoComDossie();
  const { code, out } = run('dossie', dir, PROJETO, VIDEO);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    checked: true,
    projeto: PROJETO,
    video: VIDEO,
    status: 'Roteiro',
    afirmacoes: 2,
    pronto: true,
    problemas: [],
    frasesSemAfirmacao: [],
    tamanho: { palavras: 28, alvo: null, minimo: null, maximo: null },
  });
});

const comAfirmacoes = (afirmacoes) => ({ ...DOSSIE, afirmacoes });
const primeira = (changes) => ({ ...DOSSIE.afirmacoes[0], ...changes });

test('a claim with no source is refused, and the Dossiê is not ready', () => {
  const dir = videoComDossie({ dossie: comAfirmacoes([primeira({ fontes: [] }), DOSSIE.afirmacoes[1]]) });
  const out = conferir(dir);
  assert.equal(out.pronto, false);
  assert.deepEqual(out.problemas, [{ codigo: 'missing-source', afirmacao: 'a1', mensagem: 'the claim has no source' }]);
});

test('an encyclopedia or a blog is refused as a source, whatever its kind, and the claim then falls short', () => {
  const wikipedia = fonteSecundaria('Wikipédia', { url: 'https://pt.wikipedia.org/wiki/Pompeia' });
  const blog = fonteSecundaria('Diário de um viajante', { url: 'https://viajante.blogspot.com/2020/pompeia' });
  const blogDeEmpresa = fonteSecundaria('Museu Arqueológico', { url: 'https://museu.example.org/blog/pompeia' });
  const dir = videoComDossie({
    dossie: comAfirmacoes([
      primeira({ fontes: [wikipedia] }),
      { ...DOSSIE.afirmacoes[1], fontes: [blog, blogDeEmpresa] },
    ]),
  });
  const out = conferir(dir);
  assert.equal(out.pronto, false);
  assert.deepEqual(out.problemas.map((p) => [p.codigo, p.afirmacao, p.fonte ?? null]), [
    ['encyclopedia-or-blog', 'a1', 0],
    ['insufficient-sources', 'a1', null],
    ['encyclopedia-or-blog', 'a2', 0],
    ['encyclopedia-or-blog', 'a2', 1],
    ['insufficient-sources', 'a2', null],
  ]);
});

test('an encyclopedia beside a primary source is still refused: it is never listed as evidence', () => {
  const dir = videoComDossie({
    dossie: comAfirmacoes([
      primeira({ fontes: [fontePrimaria(), fonteSecundaria('Britannica', { url: 'https://www.britannica.com/place/Pompeii' })] }),
      DOSSIE.afirmacoes[1],
    ]),
  });
  assert.deepEqual(codigos(conferir(dir)), ['encyclopedia-or-blog']);
});

test('a single secondary source is refused, and so are two that are not independent or share a publisher', () => {
  const dir = videoComDossie({
    dossie: comAfirmacoes([
      primeira({ fontes: [fonteSecundaria('Revista de História Antiga')] }),
      {
        ...DOSSIE.afirmacoes[1],
        fontes: [fonteSecundaria('Revista de História Antiga'), fonteSecundaria('Museu Arqueológico', { independente: false })],
      },
    ]),
  });
  const out = conferir(dir);
  assert.deepEqual(out.problemas.map((p) => [p.codigo, p.afirmacao]), [['insufficient-sources', 'a1'], ['insufficient-sources', 'a2']]);

  const samePublisher = videoComDossie({
    dossie: comAfirmacoes([
      DOSSIE.afirmacoes[0],
      { ...DOSSIE.afirmacoes[1], fontes: [fonteSecundaria('Museu Arqueológico'), fonteSecundaria('museu arqueológico', { url: 'https://outro.example.net/pompeia' })] },
    ]),
  });
  assert.deepEqual(codigos(conferir(samePublisher)), ['insufficient-sources']);
});

test('a source that is missing a field or names a kind other than primaria or secundaria is refused', () => {
  const semData = { ...fontePrimaria(), data: '' };
  const tipoErrado = fonteSecundaria('Museu Arqueológico', { tipo: 'terciaria' });
  const semUrl = fonteSecundaria('Revista de História Antiga', { url: 'not an address' });
  const dir = videoComDossie({
    dossie: comAfirmacoes([primeira({ fontes: [semData] }), { ...DOSSIE.afirmacoes[1], fontes: [tipoErrado, semUrl] }]),
  });
  const out = conferir(dir);
  assert.deepEqual(out.problemas.map((p) => [p.codigo, p.afirmacao, p.fonte]), [
    ['invalid-source', 'a1', 0],
    ['insufficient-sources', 'a1', undefined],
    ['invalid-source', 'a2', 0],
    ['invalid-source', 'a2', 1],
    ['insufficient-sources', 'a2', undefined],
  ]);
});

test('sources that disagree must be recorded as a divergence the sentence itself says; one that does is ready', () => {
  const frase = 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.';
  const fontes = [fonteSecundaria('Revista de História Antiga'), fonteSecundaria('Museu Arqueológico'), fonteSecundaria('Jornal Científico', { concorda: false })];
  const semDivergencia = videoComDossie({ dossie: comAfirmacoes([DOSSIE.afirmacoes[0], { ...DOSSIE.afirmacoes[1], fontes }]) });
  assert.deepEqual(codigos(conferir(semDivergencia)), ['disagreement-not-stated']);

  const naoDita = videoComDossie({
    dossie: comAfirmacoes([DOSSIE.afirmacoes[0], { ...DOSSIE.afirmacoes[1], fontes, divergencia: 'as fontes divergem sobre a hora' }]),
  });
  assert.deepEqual(codigos(conferir(naoDita)), ['disagreement-not-stated']);

  const roteiro = ROTEIRO.replace(frase, 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio, mas as fontes divergem sobre a hora.');
  const dita = videoComDossie({
    roteiro,
    dossie: comAfirmacoes([
      DOSSIE.afirmacoes[0],
      {
        id: 'a2',
        frase: 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio, mas as fontes divergem sobre a hora.',
        fontes,
        divergencia: 'as fontes divergem sobre a hora',
      },
    ]),
  });
  const out = conferir(dita);
  assert.deepEqual(out.problemas, []);
  assert.equal(out.pronto, true);
});

test('a script sentence that looks factual but has no claim is listed and blocks, while atmosphere is left alone', () => {
  const roteiro = [
    ROTEIRO,
    'Eram 3 mil casas.',
    'Ele disse "corram" aos vizinhos.',
    'A lava alcançou Herculano antes do amanhecer.',
    'Vesúvio rugiu.',
    'Ninguém ousava respirar.',
  ].join('\n');
  const dir = videoComDossie({ roteiro });
  const out = conferir(dir);
  assert.equal(out.pronto, false);
  assert.deepEqual(out.frasesSemAfirmacao, [
    { frase: 'Eram 3 mil casas.', indicio: 'number' },
    { frase: 'Ele disse "corram" aos vizinhos.', indicio: 'quote' },
    { frase: 'A lava alcançou Herculano antes do amanhecer.', indicio: 'name' },
    { frase: 'Vesúvio rugiu.', indicio: 'name' },
  ]);
  assert.deepEqual(codigos(out), ['claimless-factual-sentence', 'claimless-factual-sentence', 'claimless-factual-sentence', 'claimless-factual-sentence']);
});

test('a claim whose sentence is not in the script is refused', () => {
  const dir = videoComDossie({ dossie: comAfirmacoes([...DOSSIE.afirmacoes, { id: 'a3', frase: 'Dez mil pessoas fugiram de barco.', fontes: [fontePrimaria()], divergencia: null }]) });
  assert.deepEqual(conferir(dir).problemas, [
    { codigo: 'claim-not-in-script', afirmacao: 'a3', mensagem: 'the sentence the claim supports is not in the script' },
  ]);
});

test('the script must come close to the length the channel template asks for at its pace', () => {
  const comTemplate = (template) => {
    const dir = canalNarrado();
    const { template: padrao } = readKit(dir, PROJETO).canal;
    answerChannel(dir, PROJETO, { template: { ...padrao, ...template } });
    assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
    return videoComDossie({ dir });
  };

  const noAlvo = conferir(comTemplate({ duracaoMin: 0.25, palavrasPorMinuto: 120 }));
  assert.deepEqual(noAlvo.tamanho, { palavras: 28, alvo: 30, minimo: 27, maximo: 33 });
  assert.equal(noAlvo.pronto, true);

  const curto = conferir(comTemplate({ duracaoMin: 1, palavrasPorMinuto: 120 }));
  assert.deepEqual(curto.tamanho, { palavras: 28, alvo: 120, minimo: 108, maximo: 132 });
  assert.deepEqual(codigos(curto), ['script-size']);

  const longo = conferir(comTemplate({ duracaoMin: 0.1, palavrasPorMinuto: 120 }));
  assert.deepEqual(codigos(longo), ['script-size']);
});

test('without a measured template the script has no length to meet, and a missing script is the only problem of a Dossiê in Pesquisa', () => {
  const emPesquisa = videoComDossie({ roteiro: null, status: 'Pesquisa' });
  const out = conferir(emPesquisa);
  assert.deepEqual(out.problemas, [{ codigo: 'no-roteiro', mensagem: 'the script roteiro.md does not exist yet' }]);
  assert.equal(out.tamanho, null);
  assert.equal(out.status, 'Pesquisa');
});

test('a script with nothing to narrate cannot be approved, whatever its Dossiê says', () => {
  const dir = videoComDossie({ roteiro: '# Pompeia\n\n', dossie: comAfirmacoes([]), status: 'Roteiro' });
  const out = conferir(dir);
  assert.equal(out.pronto, false);
  assert.deepEqual(codigos(out), ['empty-roteiro']);
  assert.equal(run('aprovar-roteiro', dir, PROJETO, VIDEO).out.reason, 'not-ready');
});

test('dossie reports why it cannot read a Vídeo: no Dossiê, one that is not valid, a Gravado Vídeo, an unknown Vídeo', () => {
  const semDossie = videoComDossie({ dossie: null });
  assert.deepEqual(run('dossie', semDossie, PROJETO, VIDEO).out, { checked: false, reason: 'no-dossie', projeto: PROJETO, video: VIDEO });

  const quebrado = videoComDossie({ dossie: '{"schemaVersion": 1, "afirmacoes": [' });
  const quebradoOut = run('dossie', quebrado, PROJETO, VIDEO).out;
  assert.equal(quebradoOut.checked, false);
  assert.equal(quebradoOut.reason, 'invalid-dossie');
  assert.match(quebradoOut.message, /^not valid JSON/);

  for (const [dossie, message] of [
    [{ afirmacoes: [] }, 'schemaVersion must be 1'],
    [{ schemaVersion: 1, afirmacoes: {} }, 'afirmacoes must be a list'],
    [{ schemaVersion: 1, afirmacoes: [{ id: 'a1', frase: 'x', fontes: 'url' }] }, 'afirmacoes[0].fontes must be a list'],
    [{ schemaVersion: 1, afirmacoes: [{ id: 'a1', frase: 'x', fontes: [] }, { id: 'a1', frase: 'y', fontes: [] }] }, 'afirmacoes[1].id "a1" is used by another claim'],
  ]) {
    const out = run('dossie', videoComDossie({ dossie }), PROJETO, VIDEO).out;
    assert.deepEqual(out, { checked: false, reason: 'invalid-dossie', projeto: PROJETO, video: VIDEO, message });
  }

  const dir = canalAprovado();
  gravadoAprovado(dir);
  fs.mkdirSync(path.join(projetoDir(dir, 'Minha Empresa'), 'videos', 'Dica rápida'), { recursive: true });
  fs.writeFileSync(path.join(projetoDir(dir, 'Minha Empresa'), 'videos', 'Dica rápida', 'video.md'), '---\nstatus: Briefing\nnivel: 1\n---\n# Dica rápida\n');
  assert.deepEqual(run('dossie', dir, 'Minha Empresa', 'Dica rápida').out, { checked: false, reason: 'not-narrado', projeto: 'Minha Empresa', video: 'Dica rápida' });
  assert.deepEqual(run('dossie', dir, PROJETO, 'Inexistente').out, { checked: false, reason: 'unknown-video', projeto: PROJETO });
  assert.deepEqual(run('dossie', dir, 'Sem Projeto', VIDEO).out, { checked: false, reason: 'unknown-projeto' });
});

const documento = (dir) => fs.readFileSync(path.join(folderOf(dir), 'video.md'), 'utf8');
const dossieDe = (dir) => JSON.parse(fs.readFileSync(path.join(folderOf(dir), 'dossie.json'), 'utf8'));

test('approving the script with its Dossiê moves the Vídeo from Roteiro to Narração, closes the Gate and counts it', () => {
  const dir = videoComDossie();
  run('registrar-video', dir, PROJETO, VIDEO, '{"gate": "aberto"}');
  assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: VIDEO, status: 'Roteiro' }]);

  const { code, out } = run('aprovar-roteiro', dir, PROJETO, VIDEO);
  assert.equal(code, 0);
  assert.equal(out.approved, true);
  assert.equal(out.status, 'Narração');
  assert.equal(out.gates, 1);
  assert.match(out.aprovadoEm, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(dossieDe(dir).aprovadoEm, out.aprovadoEm);
  assert.deepEqual(dossieDe(dir).afirmacoes, DOSSIE.afirmacoes);

  const state = run('estado', dir).out;
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.waiting, []);
  assert.equal(state.projetos[0].videos[0].status, 'Narração');
  assert.match(documento(dir), /^status: Narração$/m);
  assert.match(documento(dir), /^gate:$/m);
});

test('the script Gate refuses a Dossiê that is not ready, and a Vídeo that is not in Roteiro, and changes nothing', () => {
  const semFonte = videoComDossie({ dossie: comAfirmacoes([primeira({ fontes: [] }), DOSSIE.afirmacoes[1]]) });
  const antes = [documento(semFonte), fs.readFileSync(path.join(folderOf(semFonte), 'dossie.json'), 'utf8')];
  const refused = run('aprovar-roteiro', semFonte, PROJETO, VIDEO).out;
  assert.equal(refused.approved, false);
  assert.equal(refused.reason, 'not-ready');
  assert.deepEqual(refused.problemas.map((p) => p.codigo), ['missing-source']);
  assert.deepEqual([documento(semFonte), fs.readFileSync(path.join(folderOf(semFonte), 'dossie.json'), 'utf8')], antes);

  const emPesquisa = videoComDossie({ status: 'Pesquisa' });
  assert.deepEqual(run('aprovar-roteiro', emPesquisa, PROJETO, VIDEO).out, { approved: false, reason: 'not-roteiro', projeto: PROJETO, video: VIDEO, status: 'Pesquisa' });
  assert.match(documento(emPesquisa), /^status: Pesquisa$/m);

  const semDossie = videoComDossie({ dossie: null });
  assert.deepEqual(run('aprovar-roteiro', semDossie, PROJETO, VIDEO).out, { approved: false, reason: 'no-dossie', projeto: PROJETO, video: VIDEO });

  const done = run('aprovar-roteiro', videoComDossie(), PROJETO, VIDEO).out;
  assert.equal(done.approved, true);
});

test('with Autonomia alta the Diretor approves the script once the Dossiê is ready, and records it', () => {
  const comAutonomia = (autonomia, options) => {
    const dir = videoComDossie(options);
    fs.writeFileSync(path.join(dir, 'perfil.md'), fs.readFileSync(path.join(dir, 'perfil.md'), 'utf8').replace(/^autonomia: .*$/m, `autonomia: ${autonomia}`));
    return dir;
  };
  const media = comAutonomia('média');
  assert.equal(run('aprovar-automatico', media, PROJETO, VIDEO, 'roteiro').out.reason, 'not-eligible');
  assert.match(documento(media), /^status: Roteiro$/m);

  const alta = comAutonomia('alta');
  const out = run('aprovar-automatico', alta, PROJETO, VIDEO, 'roteiro').out;
  assert.equal(out.approved, true, JSON.stringify(out));
  assert.equal(out.automatica, true);
  assert.match(documento(alta), /^status: Narração$/m);
  const { aprovacoes } = JSON.parse(fs.readFileSync(path.join(folderOf(alta), 'aprovacoes-automaticas.json'), 'utf8'));
  assert.deepEqual(aprovacoes.map((a) => a.gate), ['roteiro']);
});
