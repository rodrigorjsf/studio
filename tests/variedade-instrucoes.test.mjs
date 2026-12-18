import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText, shipped } from './support/shipped.mjs';
import { VARIEDADE_JANELA } from '../plugin/estudio/scripts/lib/limites.mjs';

const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
const novoVideo = pluginText('skills', 'novo-video', 'SKILL.md');
const plano = pluginText('skills', 'plano', 'SKILL.md');
const novoProjeto = pluginText('skills', 'novo-projeto', 'SKILL.md');
const kitSchema = pluginText('skills', 'novo-projeto', 'references', 'kit-schema.md');
const estrategista = pluginText('agents', 'estrategista-de-embalagem.md');

const ideia = between(novoVideo, '### Ideia: the outliers and the topic', '### Pesquisa and Roteiro');
const ANSWER_FIELDS = ['janela', 'repetido', 'repete', 'semLeitura', 'semTraco', 'foraDoKit', 'variar', 'opcoesNoKit'];
const REFUSALS = ['invalid-input', 'unknown-video', 'not-narrado', 'not-long-video'];
const KIT_LISTS = ['aberturas', 'arcos', 'formulasDeTitulo'];

const mentions = (text, names, label) => names.forEach((name) => assert.ok(text.includes(name), `${label} never mentions ${name}`));

test('the CLI lists the command that compares and the command that records', () => {
  assert.ok(commandsOfTheCli.includes('conferir-variedade "<folder>" "<projeto>" "<vídeo>" \'<json>\''));
  assert.ok(commandsOfTheCli.includes('registrar-variedade "<folder>" "<projeto>" "<vídeo>" \'<json>\''));
});

test('the Ideia stage runs the check for each topic of the shortlist, shows what repeats and records the traits and that she went on', () => {
  mentions(ideia, ['conferir-variedade', 'registrar-variedade', '"etapa": "tema"', ...ANSWER_FIELDS.map((field) => `\`${field}\``)], 'the Ideia stage');
  mentions(ideia, ['"seguiu": true', '"decisao"', '`alta`', '`variedade.json`', '`historico`', '`escolher-tema`'], 'the Ideia stage');
  mentions(ideia, REFUSALS.map((reason) => `\`${reason}\``), 'the Ideia stage');
  mentions(ideia, ['`formulas`', '`atualizar-kit-video`', '`editar-kit`', ...KIT_LISTS], 'the Ideia stage');
});

test('the Roteiro stage writes the script on the arc and the opening recorded for the Vídeo', () => {
  mentions(novoVideo, ['`registrar-variedade`', '`canal.template.arcos`', '`canal.template.aberturas`'], 'the novo-video skill');
});

test('the Plano stage checks a long Narrado Vídeo again, shows it at the Gate and records it, and never for a Short', () => {
  mentions(plano, ['conferir-variedade', 'registrar-variedade', '"etapa": "plano"', '"seguiu": true', '"decisao"', '`alta`'], 'the plano skill');
  mentions(plano, ['`repetido`', '`semLeitura`', '`variar`', '`aprovar-plano`', 'Short'], 'the plano skill');
});

test('the Kit step of the Projeto offers more openings, arcs and title formulas, and the schema describes them', () => {
  mentions(novoProjeto, [...KIT_LISTS, '`editar-kit`', '`arco do canal`'], 'the novo-projeto skill');
  mentions(kitSchema, [...KIT_LISTS, '`arco`', '`formulaDoTitulo`', 'list of one'], 'the Kit schema');
});

test('the Estrategista reads the Kit formulas and reports the one each Aposta follows', () => {
  mentions(estrategista, ['`canal.template.formulasDeTitulo`', '`canal.template.formulaDoTitulo`', '`formulas`'], 'the Estrategista');
});

test('the window of the check lives with the other limits of the spec', () => {
  assert.equal(VARIEDADE_JANELA, 3);
  assert.match(pluginText('scripts', 'lib', 'limites.mjs'), /VARIEDADE_JANELA = 3;/);
});

test('the README, the developer guide, the ADR and the glossary name the commands, the record and the limits', () => {
  const guide = shipped('docs', 'developer-guide.md');
  const adr = shipped('docs', 'adr', '0023-the-aposta-is-the-packaging-a-topic-goes-out-with.md');
  assert.ok(shipped('README.md').includes('**Um canal que não se repete.**'));
  mentions(guide, ['`conferir-variedade', '`registrar-variedade', 'variedade.json', 'VARIEDADE_JANELA', 'VARIEDADE_MIX_TOLERANCIA', 'tests/variedade.test.mjs'], 'the developer guide');
  mentions(adr, ['ticket #246', '`conferir-variedade`', '`registrar-variedade`', 'VARIEDADE_JANELA', 'VARIEDADE_MIX_TOLERANCIA'], 'the ADR');
  assert.ok(shipped('CONTEXT.md').includes('**Variedade do canal**:'));
});
