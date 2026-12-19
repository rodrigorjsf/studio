import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cli } from './support/narrado.mjs';
import { pluginText, shipped } from './support/shipped.mjs';

const persona = () => pluginText('agents', 'analista-do-canal.md');
const frontmatterOf = (text) => Object.fromEntries(text.match(/^---\n([\s\S]*?)\n---/)[1].split('\n').map((line) => line.split(/:\s(.*)/s).slice(0, 2)));
const edicao = () => pluginText('skills', 'edicao', 'SKILL.md');

test('the Analista do canal is an Autor on Opus 5.5 that can only run commands and read: no web, no editing', () => {
  const fields = frontmatterOf(persona());
  assert.equal(fields.name, 'analista-do-canal');
  assert.equal(fields.model, 'claude-opus-5-5');
  assert.equal(fields.tools, 'Bash, Read');
  assert.match(fields.description, /\bAutor\b/);
  assert.doesNotMatch(fields.description, /Crítico/);
});

test('the persona takes its numbers from the one command, checks its answer with the other, and names every reason the check refuses', () => {
  const text = persona();
  for (const token of ['numeros-para-analise', 'conferir-analise', 'figure-not-found', 'figure-in-words', 'scene-not-seen', 'not-seen-differs', 'few-videos-mark', 'no-comparison', 'test-without-reason',
    'naoVi', 'poucosVideos', 'curva-de-retencao', 'motivoSemCena']) {
    assert.ok(text.includes(token), `the persona never says ${token}`);
  }
  for (const token of ['<numeros>', '<contexto>', '<caderno-estudio>', 'caderno-proposto']) assert.ok(text.includes(token), `the persona never says ${token}`);
});

test('the persona says what it does when a figure cannot be found, that it never changes the Kit and that a hypothesis is never a cause', () => {
  const text = persona();
  assert.match(text, /When a figure cannot be found in what you received, you never keep it/);
  assert.match(text, /Stop after three rounds/);
  assert.match(text, /Kit learnings and her yes/);
  assert.match(text, /Never a cause/);
});

test('the edicao skill gives the Analista the numbers of the command only, checks its answer before she sees it, and says what happens when a figure cannot be found', () => {
  const skill = edicao();
  for (const token of ['analista-do-canal', 'numeros-para-analise', 'conferir-analise', 'figure-not-found', 'figure-in-words', 'scene-not-seen', 'few-videos-mark', 'naoVi', 'poucosVideos', 'curva-de-retencao']) {
    assert.ok(skill.includes(token), `the edicao skill never says ${token}`);
  }
  assert.match(skill, /Only `pronto: true` is shown to her/);
  assert.match(skill, /When a figure cannot be found, or the Analista still has a problem after three rounds\*\*, the Analista's words are left out/);
  assert.match(skill, /record nothing and ask nothing/);
});

test('the persona writes the shares of the audience as points with the same digits, and the Diretor repeats each figure as the Analista wrote it', () => {
  assert.match(persona(), /`0\.122` is `12,2 pontos`/);
  assert.match(edicao(), /never round, convert, add up or recompute one/);
});

test('the edicao skill records the reason as the Hipótese de desempenho of #184, with the test beside it and never with a rejection, and no Autonomia answers for her', () => {
  const skill = edicao();
  for (const token of ['registrar-hipotese', '"teste"', 'test-of-rejected', 'confirmada', 'corrigida', 'rejeitada', 'never-automatic', 'minimoParaPropor', 'aprendizados', 'registrar-tentativa', 'testaTeste']) {
    assert.ok(skill.includes(token), `the edicao skill never says ${token}`);
  }
  assert.match(skill, /A change to her Kit never comes from the Analista/);
  assert.match(skill, /No Autonomia says it for her/);
});

test('the Ideia stage shows each test as tried or not tried and records an attempt only on her word', () => {
  const skill = pluginText('skills', 'novo-video', 'SKILL.md');
  for (const token of ['hipotese.teste', 'tentado', 'nao-tentado', 'tentadoPor', 'registrar-tentativa', 'testaTeste', 'podemPesar']) {
    assert.ok(skill.includes(token), `the novo-video skill never says ${token}`);
  }
  assert.match(skill, /Never record one she did not say/);
});

test('the estudio skill and the autonomia reference say that the Analista explains the numbers and that the answer and the attempt stay hers', () => {
  assert.match(pluginText('skills', 'estudio', 'SKILL.md'), /Analista do canal/);
  const autonomia = pluginText('skills', 'estudio', 'references', 'autonomia.md');
  assert.match(autonomia, /`hipotese`, with the one test kept beside it/);
  assert.match(autonomia, /`registrar-tentativa`/);
});

test('the glossary defines the Analista do canal and the Teste proposto, and the Hipótese de desempenho is proposed by the Analista', () => {
  const glossary = shipped('CONTEXT.md');
  for (const term of ['**Analista do canal**:', '**Teste proposto**:']) assert.ok(glossary.includes(term), `the glossary never defines ${term}`);
  const entry = glossary.split('**Hipótese de desempenho**:\n')[1].split('\n')[0];
  assert.match(entry, /proposed by the Analista do canal/);
  assert.doesNotMatch(entry, /proposed by the Diretor/);
});

test('the developer guide, the personas page, the architecture page and the log name the Analista do canal and its commands', () => {
  const guide = shipped('docs', 'developer-guide.md');
  for (const token of ['numeros-para-analise', 'conferir-analise', 'registrar-tentativa', 'agents/analista-do-canal.md', 'figure-not-found']) assert.ok(guide.includes(token), `the developer guide never says ${token}`);
  const personas = shipped('wiki', 'entities', 'studio-personas.md');
  assert.ok(personas.includes('agents/analista-do-canal.md'), 'the personas page never cites agents/analista-do-canal.md');
  assert.match(personas, /\*\*Analista do canal\*\* \(Autor/);
  const architecture = shipped('wiki', 'concepts', 'plugin-architecture.md');
  for (const token of ['numeros-para-analise', 'conferir-analise', 'registrar-tentativa']) assert.ok(architecture.includes(token), `the architecture page never says ${token}`);
  const updates = shipped('wiki', 'log.md').split('\n').filter((line) => line.startsWith('## ['));
  const analistaEntry = /^## \[\d{4}-\d{2}-\d{2}\] update \| .*Analista do canal/;
  assert.ok(updates.some((line) => analistaEntry.test(line)), 'the log holds no update that names the Analista do canal');
});

test('ADR 0017 is amended: the Analista proposes the why, every figure is checked, and the one test is kept with her answer', () => {
  const adr = shipped('docs', 'adr', '0017-the-channel-learns-from-pasted-numbers-as-hypotheses.md');
  const amendment = adr.split('(issue #242 of spec #225)')[1];
  assert.ok(amendment, 'ADR 0017 holds no amendment for issue #242');
  for (const token of ['Analista do canal', 'numeros-para-analise', 'conferir-analise', 'hypothesis from few Vídeos', 'tried or not tried']) assert.ok(amendment.includes(token), `the amendment never says ${token}`);
});

test('the command line lists the three commands', () => {
  const usage = spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout;
  for (const command of ['numeros-para-analise', 'conferir-analise', 'registrar-tentativa']) assert.ok(usage.includes(command), `the usage never lists ${command}`);
});
