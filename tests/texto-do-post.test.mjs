// Seam 1 — the deterministic CLI, for the Texto do post (ticket #44): `texto-do-post` checks the
// Social media's `entrega/texto-do-post.md` mechanically — only the Kit's platforms, each present;
// at most 5 Instagram hashtags; at most 60 on any platform; a Shorts title within 100 characters and
// free of hashtags; no generic filler hashtag — and returns `problemas` and `pronto`. Drives
// plugin/estudio/scripts/estudio.mjs as a process against a temporary Estúdio and asserts only on its
// JSON output, exit code and the files it leaves alone.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as narrado from './support/narrado.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'estudio.mjs');

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));
after(narrado.cleanup);

function run(...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.equal(r.stderr, '', `stderr: ${r.stderr}`);
  return { code: r.status, out: JSON.parse(r.stdout) };
}

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';

// An Estúdio with one approved Projeto (Kit on all three platforms) holding one Vídeo, under a
// path with spaces and accents as on her Mac.
function estudio() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio texto do post '));
  tempRoots.push(root);
  const dir = path.join(root, 'Meu Estúdio');
  fs.mkdirSync(path.join(dir, 'projetos'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.copyFileSync(path.join(repoRoot, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md'), path.join(dir, 'perfil.md'));
  run('novo-projeto', dir, PROJETO);
  const briefing = path.join(dir, 'projetos', PROJETO, 'projeto.md');
  fs.writeFileSync(briefing, fs.readFileSync(briefing, 'utf8').replaceAll('_A preencher na entrevista._', 'Respondido.'));
  assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
  const recording = path.join(root, 'gravação.mp4');
  fs.writeFileSync(recording, 'vídeo gravado pela Criadora');
  assert.equal(run('novo-video', dir, PROJETO, VIDEO, recording).out.created, true);
  return dir;
}

const videoDir = (dir) => path.join(dir, 'projetos', PROJETO, 'videos', VIDEO);
const projetoKit = (dir) => path.join(dir, 'projetos', PROJETO, 'kit.json');
const textoFile = (dir) => path.join(videoDir(dir), 'entrega', 'texto-do-post.md');

function escrever(dir, texto) {
  fs.mkdirSync(path.dirname(textoFile(dir)), { recursive: true });
  fs.writeFileSync(textoFile(dir), texto);
}

function comPlataformas(file, plataformas) {
  const kit = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (plataformas === undefined) delete kit.plataformas;
  else kit.plataformas = plataformas;
  fs.writeFileSync(file, JSON.stringify(kit));
}

const tags = (n, prefix = 'tag') => Array.from({ length: n }, (_, i) => `#${prefix}${String.fromCharCode(97 + (i % 26))}${Math.floor(i / 26)}`).join(' ');
const TITULO_CEM = `${'a'.repeat(99)}?`; // exactly 100 characters

// A section per platform, each following the rules: a first line with the keyword, a short honest
// text, one genuine question, specific hashtags, and a title for Shorts.
const SECOES = {
  reels: '## Reels\n\nMarketing de conteúdo sem enrolação\nEm 30 segundos, o que mudou no meu jeito de planejar. Você já tentou isso?\n\n#marketingdeconteudo #planejamento #empreendedorismo\n',
  tiktok: '## TikTok\n\nMarketing de conteúdo sem enrolação\nO que mudou no meu jeito de planejar, em 30 segundos.\n\n#marketingdeconteudo #planejamento\n',
  shorts: '## Shorts\n\n**Título:** Marketing de conteúdo sem enrolação em 30 segundos\n\nMarketing de conteúdo sem enrolação: o que mudou no meu jeito de planejar.\n\n#marketingdeconteudo #planejamento\n',
};
const texto = (...plataformas) => `# Texto do post\n\n${plataformas.map((p) => SECOES[p]).join('\n')}`;
const TODAS = texto('reels', 'tiktok', 'shorts');

const check = (dir) => run('texto-do-post', dir, PROJETO, VIDEO);

test('a text that follows every rule, on each of the Kit\'s platforms, is ready', () => {
  const dir = estudio();
  escrever(dir, TODAS);

  const { code, out } = check(dir);
  assert.equal(code, 0);
  assert.deepEqual(out.problemas, []);
  assert.equal(out.pronto, true);
  assert.equal(out.projeto, PROJETO);
  assert.equal(out.video, VIDEO);
});

test('a platform of the Kit with no section is refused, naming it', () => {
  const dir = estudio();
  escrever(dir, texto('reels', 'tiktok'));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.equal(out.problemas.length, 1, out.problemas.join(' | '));
  assert.match(out.problemas[0], /shorts/);
});

test('a section for a platform outside the Kit is refused as extra', () => {
  const dir = estudio();
  comPlataformas(projetoKit(dir), ['reels']);
  escrever(dir, texto('reels', 'tiktok'));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.equal(out.problemas.length, 1, out.problemas.join(' | '));
  assert.match(out.problemas[0], /tiktok/);
});

test('a heading that names no platform is refused as extra', () => {
  const dir = estudio();
  escrever(dir, `${TODAS}\n## Facebook\n\nTexto\n`);

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.match(out.problemas.join(' | '), /Facebook/);
});

test('the Kit\'s own list is the one that counts: a Kit of one platform needs one section', () => {
  const dir = estudio();
  comPlataformas(projetoKit(dir), ['shorts']);
  escrever(dir, texto('shorts'));
  assert.deepEqual(check(dir).out.problemas, []);

  // A Vídeo that follows its own Kit copy follows that copy's list, not the Projeto's.
  fs.copyFileSync(projetoKit(dir), path.join(videoDir(dir), 'kit.json'));
  comPlataformas(projetoKit(dir), ['reels', 'tiktok', 'shorts']);
  assert.deepEqual(check(dir).out.problemas, []);
});

test('a Kit without `plataformas` reads as all three', () => {
  const dir = estudio();
  comPlataformas(projetoKit(dir), undefined);
  escrever(dir, texto('reels', 'tiktok'));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.match(out.problemas.join(' | '), /shorts/);
});

test('more than 5 Instagram hashtags is refused; exactly 5 passes, and TikTok may have more', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento #empreendedorismo', tags(6)));
  const refused = check(dir).out;
  assert.equal(refused.pronto, false);
  assert.equal(refused.problemas.length, 1, refused.problemas.join(' | '));
  assert.match(refused.problemas[0], /reels/);
  assert.match(refused.problemas[0], /5/);

  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento #empreendedorismo', tags(5)));
  assert.deepEqual(check(dir).out.problemas, []);

  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento\n\n## Shorts', `${tags(6)}\n\n## Shorts`));
  assert.deepEqual(check(dir).out.problemas, [], 'the 5-hashtag cap is Instagram\'s alone');
});

test('more than 60 hashtags on any platform is refused; exactly 60 passes', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento\n', tags(61)));
  const refused = check(dir).out;
  assert.equal(refused.pronto, false);
  assert.ok(refused.problemas.some((p) => /tiktok|shorts/.test(p) && /60/.test(p)), refused.problemas.join(' | '));

  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento\n', tags(60)));
  assert.deepEqual(check(dir).out.problemas, []);
});

test('a Shorts title of 101 characters is refused; exactly 100 passes', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('Marketing de conteúdo sem enrolação em 30 segundos', `${TITULO_CEM}a`));
  const refused = check(dir).out;
  assert.equal(refused.pronto, false);
  assert.equal(refused.problemas.length, 1, refused.problemas.join(' | '));
  assert.match(refused.problemas[0], /shorts/);
  assert.match(refused.problemas[0], /100/);

  escrever(dir, TODAS.replace('Marketing de conteúdo sem enrolação em 30 segundos', TITULO_CEM));
  assert.deepEqual(check(dir).out.problemas, []);
});

test('a title wrapped in bold is measured without the asterisks', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('**Título:** Marketing de conteúdo sem enrolação em 30 segundos', `**Título: ${TITULO_CEM}**`));
  assert.deepEqual(check(dir).out.problemas, []);
});

test('a Shorts title with a hashtag in it is refused, however short', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('Marketing de conteúdo sem enrolação em 30 segundos', 'Planejar sem enrolação #planejamento'));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.equal(out.problemas.length, 1, out.problemas.join(' | '));
  assert.match(out.problemas[0], /shorts/);
  assert.match(out.problemas[0], /title/);
});

test('a Shorts section with no title is refused', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('**Título:** Marketing de conteúdo sem enrolação em 30 segundos\n\n', ''));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.match(out.problemas.join(' | '), /shorts.*title/);
});

test('every generic filler hashtag is refused, in any case and on any platform', () => {
  const fillers = ['#fyp', '#foryou', '#viral', '#explore', '#reels', '#trending', '#FYP', '#ForYou', '#ExplorePage'];
  const dir = estudio();
  for (const filler of fillers) {
    escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento\n\n## Shorts', `#marketingdeconteudo ${filler}\n\n## Shorts`));
    const { out } = check(dir);
    assert.equal(out.pronto, false, filler);
    assert.equal(out.problemas.length, 1, `${filler}: ${out.problemas.join(' | ')}`);
    assert.match(out.problemas[0], /tiktok/);
    assert.match(out.problemas[0], new RegExp(filler.toLowerCase()));
  }
});

test('a filler tag glued to another hashtag or to a word is still found and counted', () => {
  const dir = estudio();
  for (const colado of ['#planejamento#fyp', 'planejamento#viral']) {
    escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento\n\n## Shorts', `${colado}\n\n## Shorts`));
    const { out } = check(dir);
    assert.equal(out.pronto, false, colado);
    assert.match(out.problemas.join(' | '), /tiktok/);
  }
  // Two glued hashtags count as two: six of them on Instagram break the 5-hashtag cap.
  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento #empreendedorismo', '#a#b#c#d#e#f'));
  assert.match(check(dir).out.problemas.join(' | '), /reels.*6/);
});

test('a hashtag that only starts like a filler is accepted', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace('#marketingdeconteudo #planejamento\n\n## Shorts', '#explorarcidades #reelsdeviagem #fypa\n\n## Shorts'));
  assert.deepEqual(check(dir).out.problemas, []);
});

test('a section with no text is refused', () => {
  const dir = estudio();
  escrever(dir, TODAS.replace(SECOES.tiktok, '## TikTok\n'));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.match(out.problemas.join(' | '), /tiktok/);
});

test('the problems of several platforms are all reported together', () => {
  const dir = estudio();
  escrever(dir, `${texto('reels')}\n${SECOES.tiktok.replace('#marketingdeconteudo', '#fyp #marketingdeconteudo')}`
    .replace('#marketingdeconteudo #planejamento #empreendedorismo', tags(6)));

  const { out } = check(dir);
  assert.equal(out.pronto, false);
  assert.equal(out.problemas.length, 3, out.problemas.join(' | '));
});

test('an Estúdio without the file, an unknown Projeto or Vídeo is refused, changing nothing', () => {
  const dir = estudio();
  assert.deepEqual(check(dir).out, { checked: false, reason: 'no-texto', projeto: PROJETO, video: VIDEO });
  assert.equal(fs.existsSync(path.join(videoDir(dir), 'entrega')), false);

  assert.equal(run('texto-do-post', dir, 'Outro', VIDEO).out.reason, 'unknown-projeto');
  assert.equal(run('texto-do-post', dir, PROJETO, 'Outro').out.reason, 'unknown-video');
});

test('a Kit that cannot be read, or whose platform list is unusable, is refused rather than guessed', () => {
  const dir = estudio();
  escrever(dir, TODAS);
  const kit = fs.readFileSync(projetoKit(dir), 'utf8');

  fs.writeFileSync(projetoKit(dir), 'não é json');
  assert.deepEqual(check(dir).out, { checked: false, reason: 'invalid-kit', projeto: PROJETO, video: VIDEO });

  for (const plataformas of [[], ['facebook'], ['reels', 'youtube'], ['reels', 'reels'], 'reels', null, { reels: true }]) {
    fs.writeFileSync(projetoKit(dir), kit);
    comPlataformas(projetoKit(dir), plataformas);
    const { out } = check(dir);
    assert.equal(out.checked, false, JSON.stringify(plataformas));
    assert.equal(out.reason, 'invalid-kit', JSON.stringify(plataformas));
  }
});

test('checking the text leaves it untouched', () => {
  const dir = estudio();
  escrever(dir, texto('reels'));
  const before = fs.readFileSync(textoFile(dir), 'utf8');
  check(dir);
  assert.equal(fs.readFileSync(textoFile(dir), 'utf8'), before);
});

// A Vídeo of a channel, whose pictures and music come with a credit their licence asks for.
const CANAL = 'Minutos Finais';
const CURTO = 'O mapa antigo';
const FOTO = {
  arquivo: `videos/${CURTO}/ativos/mapa.jpg`, tipo: 'imagem', fonte: 'wikimedia-commons',
  urls: { pagina: 'https://commons.wikimedia.org/wiki/File:Mapa.jpg', arquivo: null },
  licenca: 'CC-BY-SA-4.0', urlDaLicenca: 'https://commons.wikimedia.org/wiki/File:Mapa.jpg#Licensing', textoDaLicenca: 'CC BY-SA 4.0',
  credito: 'Maria Souza, mapa #12 / Wikimedia Commons / CC BY-SA 4.0', usoComercial: true, somenteHotlink: false, modificado: true,
  colocacoes: [{ video: CURTO, onde: 'abertura' }],
};

function curtoComCreditos(...pedidos) {
  const dir = narrado.canalAprovado(CANAL);
  assert.equal(run('novo-video', dir, CANAL, CURTO).out.created, true);
  const projeto = path.join(dir, 'projetos', CANAL);
  comPlataformas(path.join(projeto, 'kit.json'), ['reels', 'tiktok', 'shorts']);
  for (const pedido of pedidos) {
    fs.mkdirSync(path.dirname(path.join(projeto, pedido.arquivo)), { recursive: true });
    fs.writeFileSync(path.join(projeto, pedido.arquivo), pedido.arquivo);
    const { out } = run('registrar-licenca', dir, CANAL, JSON.stringify(pedido));
    assert.equal(out.recorded, true, JSON.stringify(out));
  }
  const { bloco } = run('bloco-de-creditos', dir, CANAL, CURTO).out;
  const file = path.join(projeto, 'videos', CURTO, 'entrega', 'texto-do-post.md');
  const conferir = (markdown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, markdown);
    return run('texto-do-post', dir, CANAL, CURTO).out;
  };
  return { bloco, conferir };
}
const comBloco = (bloco, trocar = (secao) => secao) => `# Texto do post\n\n${Object.entries(SECOES).map(([p, secao]) => `${trocar(secao, p)}\n${bloco}\n`).join('\n')}`;

test('every platform carries every line of the credits block; a `#` in a credit is no hashtag', () => {
  const { bloco, conferir } = curtoComCreditos(FOTO, { ...FOTO, arquivo: `videos/${CURTO}/ativos/porto.jpg`, credito: 'João Lima / Wikimedia Commons / CC BY-SA 4.0' });
  assert.match(bloco, /#12.*#Licensing/);

  // Five hashtags are Instagram's most: with the `#` of a credit among them there would be more.
  const ready = conferir(comBloco(bloco, (secao, p) => (p === 'reels' ? secao.replace('#marketingdeconteudo #planejamento #empreendedorismo', tags(5)) : secao)));
  assert.deepEqual(ready.problemas, []);
  assert.equal(ready.creditos, 2);

  const [, primeira, segunda] = bloco.split('\n').map((line) => line.replace(/^- /, ''));
  const older = conferir(TODAS);
  assert.equal(older.pronto, false);
  assert.deepEqual(
    older.problemas.map((problema) => [problema.split(':')[0], problema.includes(primeira), problema.includes(segunda)]),
    ['reels', 'tiktok', 'shorts'].flatMap((p) => [[p, true, false], [p, false, true]]),
  );
  // A line of the block that was touched is a line that is missing.
  const touched = conferir(comBloco(bloco).replace(segunda, 'João Lima'));
  assert.equal(touched.problemas.length, 1, touched.problemas.join(' | '));
  assert.match(touched.problemas[0], /^reels: lacks the credit "João Lima \/ Wikimedia/);
});

test('a section of credits alone has no text', () => {
  const { bloco, conferir } = curtoComCreditos(FOTO);
  const { problemas } = conferir(comBloco(bloco).replace(SECOES.tiktok, '## TikTok\n'));
  assert.deepEqual(problemas, ['tiktok: has no text']);
});

test('a section over what its app takes is refused with the excess, the credits counted and never the ones to cut', () => {
  const { bloco, conferir } = curtoComCreditos(FOTO);
  for (const [platform, max] of [['reels', 2200], ['tiktok', 4000], ['shorts', 5000]]) {
    const post = `Planejar sem enrolação\n\n${bloco}`;
    const secao = (size) => comBloco(bloco).replace(
      `${SECOES[platform]}\n${bloco}`,
      `${SECOES[platform].match(/^## .*\n(?:\n\*\*Título.*\n)?/)[0]}\n${'a'.repeat(size - post.length)}${post}`,
    );
    assert.deepEqual(conferir(secao(max)).problemas, [], platform);
    const { problemas } = conferir(secao(max + 7));
    assert.equal(problemas.length, 1, problemas.join(' | '));
    assert.match(problemas[0], new RegExp(`^${platform}: has ${max + 7} characters, 7 over the ${max}.*never the credits`));
  }
});

test('credits that pass the limit by themselves are said, since no shorter text solves them', () => {
  const { bloco, conferir } = curtoComCreditos({ ...FOTO, credito: `Maria Souza ${'e equipe '.repeat(250)}` });
  const { problemas } = conferir(comBloco(bloco));
  assert.equal(problemas.length, 1, problemas.join(' | '));
  assert.match(problemas[0], /^reels: .*credits alone are \d+.*report it/);
});

test('a Vídeo of a channel with nothing to credit is checked as a Gravado one', () => {
  const { bloco, conferir } = curtoComCreditos();
  assert.equal(bloco, null);
  const { pronto, creditos } = conferir(TODAS);
  assert.deepEqual([pronto, creditos], [true, 0]);
});
