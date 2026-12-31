// Docs seam — the README section that names every actor of the Esteira, draws the call chain
// and lists the Gates. Static checks over the shipped files: the persona roster is derived from
// `plugin/estudio/agents/` and `plugin/estudio/skills/`, so a new persona without a README row fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Normalize CRLF: a checkout under core.autocrlf=true yields CRLF, which breaks the '\n## ' anchors.
const read = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8').replace(/\r\n/g, '\n');

const readme = read('README.md');
const SECTION_HEADING = '## Quem trabalha em cada etapa';
const SECTION_ANCHOR = '#quem-trabalha-em-cada-etapa';

const H3 = '\n### ';

// The text from `heading` up to the next heading of the same level (or the end of `text`).
function slice(text, heading, level) {
  const start = text.indexOf(heading);
  assert.notEqual(start, -1, `README has no "${heading.trim()}"`);
  const rest = text.slice(start + 1);
  const next = rest.indexOf(level, heading.length);
  return next === -1 ? rest : rest.slice(0, next);
}

const section = () => slice(readme, `\n${SECTION_HEADING}\n`, '\n## ');
const h3 = (body, title) => slice(body, `${H3}${title}`, H3);

const cells = (line) => line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const tableLines = (part) => part.split('\n').filter((l) => l.startsWith('|'));
const tableHeader = (part) => cells(tableLines(part)[0]);
const tableRows = (part) => tableLines(part).slice(2).map(cells);

const agentSlugs = fs.readdirSync(path.join(repoRoot, 'plugin/estudio/agents'))
  .filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''));

test('the section sits right after "Como um vídeo anda pelo estúdio"', () => {
  const headings = [...readme.matchAll(/^## .+$/gm)].map((m) => m[0]);
  const at = headings.indexOf('## Como um vídeo anda pelo estúdio');
  assert.notEqual(at, -1);
  assert.equal(headings[at + 1], SECTION_HEADING);
});

test('the actors table has one row per skill persona and per plugin agent', () => {
  const part = h3(section(), 'Quem é quem');
  assert.deepEqual(tableHeader(part), [
    'Persona', 'Tipo', 'Etapa da Esteira', 'O que faz', 'Quem chama',
    'O que devolve', 'Se aprova', 'Se reprova ou falha', 'Nível',
  ]);
  const rows = tableRows(part);
  for (const row of rows) assert.equal(row.length, 9, `row "${row[0]}" has ${row.length} cells`);
  const text = rows.map((r) => r.join(' ')).join('\n');
  for (const slug of [...agentSlugs, 'estudio', 'perfil']) {
    assert.ok(text.includes(`\`${slug}\``), `no actors-table row names \`${slug}\``);
  }
  assert.equal(rows.length, agentSlugs.length + 2, 'one row per agent plus the Diretor and the Entrevistador');
  for (const row of rows) for (const cell of row) assert.notEqual(cell, '', `an empty cell in the row of ${row[0]}`);
  for (const row of rows) assert.match(row[8], /^(1|2|1 e 2)$/, `Nível of ${row[0]}`);
});

test('the diagram is a top-down flowchart in the README colors and names every actor', () => {
  const m = section().match(/```mermaid\n([\s\S]*?)```/);
  assert.ok(m, 'no mermaid block in the section');
  const diagram = m[1];
  assert.match(diagram, /^flowchart TD\b/);
  for (const cls of ['ela', 'estudio', 'fim']) assert.match(diagram, new RegExp(`classDef ${cls} `));
  assert.match(diagram, /fill:#FFE8A3/);
  assert.match(diagram, /fill:#DCEBFF/);
  assert.match(diagram, /fill:#D6F5DD/);
  for (const persona of [
    'Diretor', 'Entrevistador', 'Assistente de edição', 'Editor de pré-corte', 'Roteirista-estrategista',
    'Diretor de arte', 'Motion designer', 'Guardião da marca', 'Revisor de plataforma', 'QC técnico',
    'Finalizador', 'Artista generativo', 'Montador Higgsedit', 'Criadora', 'Autonomia', 'Verificador de fatos', 'Crítico de roteiro',
    'Estrategista de embalagem', 'Crítico do espectador', 'Analista do canal',
  ]) assert.ok(diagram.includes(persona), `the diagram never names ${persona}`);
  assert.match(diagram, /\{"[^}]*✋/, 'no Gate drawn as a decision node');
});

test('the Gates table says what she sees, what approval unlocks, what rejection triggers and whether Autonomia can approve', () => {
  const part = h3(section(), 'Os Gates');
  assert.deepEqual(tableHeader(part), [
    'Gate', 'O que você vê', 'O que a aprovação libera', 'O que a rejeição faz', 'A Autonomia aprova?',
  ]);
  const rows = tableRows(part);
  assert.ok(rows.length >= 10);
  for (const row of rows) {
    assert.equal(row.length, 5, `Gate row "${row[0]}"`);
    assert.match(row[4], /^(Sim|Não)/, `Autonomia cell of ${row[0]}`);
  }
});

test('the script Gate row names both Críticos, and the Crítico de roteiro row names the codes that reject and the yield', () => {
  const gate = tableRows(h3(section(), 'Os Gates')).find(([name]) => name.startsWith('**Roteiro e Dossiê'));
  assert.ok(gate, 'no Gate row for the script');
  for (const critico of ['Verificador de fatos', 'Crítico de roteiro']) assert.ok(gate.join(' ').includes(critico), `the script Gate row never names ${critico}`);
  const row = tableRows(h3(section(), 'Quem é quem')).find(([name]) => name.startsWith('**Crítico de roteiro**'));
  assert.ok(row, 'no actors-table row for the Crítico de roteiro');
  for (const token of ['sem-gancho', 'sem-promessa', 'promessa-nao-paga', 'cede', 'Decisões que tomei']) assert.ok(row.join(' ').includes(token), `its row never says ${token}`);
});

test('the Crítico do espectador row names its four codes, Antigravity, the yield and the advice that never blocks, and the Plano Gates name it', () => {
  const row = tableRows(h3(section(), 'Quem é quem')).find(([name]) => name.startsWith('**Crítico do espectador**'));
  assert.ok(row, 'no actors-table row for the Crítico do espectador');
  assert.ok(row[0].includes('(Crítico)'), 'the Crítico do espectador is a Crítico');
  for (const token of ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor', 'Antigravity', 'nunca na API do Gemini', 'sem assistir', 'cede', 'Decisões que tomei']) {
    assert.ok(row.join(' ').includes(token), `its row never says ${token}`);
  }
  const gates = tableRows(h3(section(), 'Os Gates'));
  for (const start of ['**Plano e Quadros**', '**Plano, depois Quadros**']) {
    const gate = gates.find(([name]) => name.startsWith(start));
    assert.ok(gate, `no Gate row ${start}`);
    assert.ok(gate.join(' ').includes('Crítico do espectador'), `the ${start} row never names the Crítico do espectador`);
  }
});

test('the README says what the two personas of the 3D shots do: two levels, a draft judged, another execution, and Blender never installed by the studio', () => {
  const part = section();
  const rowOf = (name) => tableRows(h3(part, 'Quem é quem')).find(([first]) => first.startsWith(`**${name}**`)) ?? assert.fail(`no actors-table row for the ${name}`);
  assert.ok(rowOf('Crítico de 3D')[0].includes('(Crítico)'), 'the Crítico de 3D is a Crítico');
  for (const token of ['movimento', 'fatos', 'luz', 'maquete explicativa', 'nunca conserta']) assert.ok(rowOf('Crítico de 3D').join(' ').includes(token), `the row of the Crítico de 3D never says ${token}`);
  for (const token of ['Blender', 'sem custo', 'rascunho', 'nunca instala', 'execução']) assert.ok(rowOf('Animador 3D').join(' ').includes(token), `the row of the Animador 3D never says ${token}`);
  const bullet = part.split('\n').find((line) => line.startsWith('- **Cenas 3D feitas no seu computador.**')) ?? assert.fail('no bullet about the 3D shots');
  for (const token of ['realista', 'explicativa', 'rascunho', 'nunca o instala', 'uso de IA']) assert.ok(bullet.includes(token), `the bullet never says ${token}`);
});

test('the README says there are eight Críticos, and the glossary and the personas page name the last three', () => {
  const part = section();
  assert.match(part, /Há oito Críticos:[^.]*Crítico do espectador, o Crítico de 3D e o Crítico de ficção/);
  const glossary = read('CONTEXT.md');
  assert.ok(glossary.includes('**Crítico do espectador**:'), 'the glossary never defines the Crítico do espectador');
  assert.ok(glossary.includes('**Crítico de 3D**:'), 'the glossary never defines the Crítico de 3D');
  assert.ok(glossary.includes('**Crítico de ficção**:'), 'the glossary never defines the Crítico de ficção');
  assert.match(glossary, /there are eight — [^.]*Crítico do espectador, Crítico de 3D, Crítico de ficção/);
  const personas = read('wiki/entities/studio-personas.md');
  assert.ok(personas.includes('agents/critico-do-espectador.md'), 'the personas page never cites agents/critico-do-espectador.md');
  assert.ok(personas.includes('the sixth Crítico'), 'the personas page never says it is the sixth Crítico');
  assert.ok(personas.includes('agents/critico-de-3d.md'), 'the personas page never cites agents/critico-de-3d.md');
  assert.ok(personas.includes('the seventh Crítico'), 'the personas page never says the Crítico de 3D is the seventh');
  assert.ok(personas.includes('agents/critico-de-ficcao.md'), 'the personas page never cites agents/critico-de-ficcao.md');
  assert.ok(personas.includes('the eighth Crítico'), 'the personas page never says the Crítico de ficção is the eighth');
});

test('the README and the glossary say the preview is the first minute with its sound, never a Gate or a version, that a note of hers stops the full render, and that the Crítico do espectador judges it', () => {
  const part = section();
  const row = tableRows(h3(part, 'Quem é quem')).find(([name]) => name.startsWith('**Crítico do espectador**'));
  assert.ok(row.join(' ').includes('prévia'), 'its row never names the prévia');
  assert.ok(row.join(' ').includes('segundo'), 'its row never says a reason names a second');
  const bullet = part.split('\n').find((line) => line.startsWith('- **Prévia do primeiro minuto.**'));
  assert.ok(bullet, 'no bullet about the prévia');
  for (const token of ['60 segundos', '`previa/`', 'nunca é uma versão', 'nunca é a Entrega', 'não é um Gate', 'para a render completa', 'Duas renders nunca rodam ao mesmo tempo']) {
    assert.ok(bullet.includes(token), `the bullet never says ${token}`);
  }
  assert.match(part, /PV\["Prévia: o primeiro minuto/);
  const glossary = read('CONTEXT.md');
  assert.ok(glossary.includes('**Prévia**:'), 'the glossary never defines the Prévia');
});

test('the README says each Short has a promise and a delivery of its own, and that the Crítico do espectador judges it before any image is paid for it', () => {
  const part = section();
  const row = tableRows(h3(part, 'Quem é quem')).find(([name]) => name.startsWith('**Crítico do espectador**'));
  for (const token of ['**Short**', 'antes de gastar com qualquer imagem dele', 'o custo das imagens', 'sem-valor']) {
    assert.ok(row.join(' ').includes(token), `its row never says ${token}`);
  }
  const bullet = part.split('\n').find((line) => line.startsWith('- **Short que vale sozinho.**'));
  assert.ok(bullet, 'no bullet about the Short that stands alone');
  for (const token of ['**promessa**', '**entrega**', 'três promessas diferentes', 'Crítico do espectador', 'depois da segunda seguida', 'ponto em aberto', 'mudar uma imagem não', '**sem assistir**', 'continua como estava']) {
    assert.ok(bullet.includes(token), `the bullet never says ${token}`);
  }
  const cost = tableRows(h3(part, 'Os Gates')).find(([name]) => name.startsWith('**Custo em dólares**'));
  assert.ok(cost.join(' ').includes('Num Short'), 'the cost Gate never says what a Short adds');
  assert.ok(read('CONTEXT.md').includes('**promessa**'), 'the glossary never says a Short records its promise');
});

test('the README says the Shorts are made while the long Vídeo is built, are not narrated before their verdicts, and that a render of a Short waits for the long one', () => {
  const bullet = section().split('\n').find((line) => line.startsWith('- **Os Shorts nascem durante a construção do Vídeo longo.**'));
  assert.ok(bullet, 'no bullet about the Shorts made during the long build');
  for (const token of ['`cenas-without-file`', 'assim que o trecho é escolhido', 'Nenhum Short é narrado antes dos vereditos que o seu tipo pede', 'duas renders nunca rodam ao mesmo tempo', 'só esse Short é refeito e julgado de novo', 'os outros ficam como estão']) {
    assert.ok(bullet.includes(token), `the bullet never says ${token}`);
  }
  assert.ok(read('CONTEXT.md').includes('written and judged while the long Vídeo is built'), 'the glossary never says when the Shorts are made');
});

test('the README says the Crítico do espectador only advises on the full render, that she sees its points when her review opens, and that the opinion follows the bytes of the render', () => {
  const part = section();
  const row = tableRows(h3(part, 'Quem é quem')).find(([name]) => name.startsWith('**Crítico do espectador**'));
  for (const token of ['**render completa**', 'só aconselha', 'nunca reprova a versão', 'nem conta como turno do loop interno']) {
    assert.ok(row.join(' ').includes(token), `its row never says ${token}`);
  }
  const bullet = part.split('\n').find((line) => line.startsWith('- **Opinião do espectador sobre a render.**'));
  assert.ok(bullet, 'no bullet about the opinion on the render');
  for (const token of ['É só conselho', 'não abre Gate', 'com muitos pontos, com nenhum e sem opinião nenhuma', 'minuto e o segundo', '**sem assistir**', 'segue os bytes da render', 'uma cópia byte a byte', 'cópia reduzida', 'segunda opinião do Pacote de provas']) {
    assert.ok(bullet.includes(token), `the bullet never says ${token}`);
  }
  assert.match(part, /OP\["Crítico do espectador assiste<br\/>a render completa/);
  const review = tableRows(h3(part, 'Os Gates')).find(([name]) => name.startsWith('**Sua revisão**'));
  assert.ok(review[1].includes('opinião do Crítico do espectador'), 'the review Gate never says she sees the opinion');
});

test('the Estrategista de embalagem row names the Aposta, its limit and its check, and the topic Gate row names the Aposta', () => {
  const row = tableRows(h3(section(), 'Quem é quem')).find(([name]) => name.startsWith('**Estrategista de embalagem**'));
  assert.ok(row, 'no actors-table row for the Estrategista de embalagem');
  for (const token of ['Aposta', 'conferir-apostas', 'no máximo três', 'nunca julga']) assert.ok(row.join(' ').includes(token), `its row never says ${token}`);
  assert.ok(!row[0].includes('(Crítico)'), 'the Estrategista is an Autor, never a Crítico');
  const gate = tableRows(h3(section(), 'Os Gates')).find(([name]) => name.startsWith('**Tema**'));
  assert.ok(gate, 'no Gate row for the topic');
  assert.ok(gate.join(' ').includes('Aposta'), 'the topic Gate row never names the Aposta');
});

test('the wiki personas page names the Estrategista de embalagem as an Autor and the glossary names it and the Aposta', () => {
  const personas = read('wiki/entities/studio-personas.md');
  assert.ok(personas.includes('agents/estrategista-de-embalagem.md'), 'the personas page never cites agents/estrategista-de-embalagem.md');
  const glossary = read('CONTEXT.md');
  for (const term of ['**Estrategista de embalagem**:', '**Aposta**:']) assert.ok(glossary.includes(term), `the glossary never defines ${term}`);
});

test('the wiki personas page names the Crítico de roteiro among the Críticos', () => {
  const personas = read('wiki/entities/studio-personas.md');
  assert.ok(personas.includes('agents/critico-de-roteiro.md'), 'the personas page never cites agents/critico-de-roteiro.md');
  assert.ok(!personas.includes('Crítico de roteiro** (planned, not built'), 'the personas page still says the Crítico de roteiro is not built');
});

test('the wiki personas page links to the README section, and the log records the update', () => {
  const personas = read('wiki/entities/studio-personas.md');
  assert.ok(personas.includes(`../../README.md${SECTION_ANCHOR}`), 'personas page does not link to the README section');
  assert.ok(!personas.includes('| Persona | Kind |') && !personas.includes('Se aprova'), 'the personas page repeats the README tables');
  const log = read('wiki/log.md');
  assert.match(log, /^## \[\d{4}-\d{2}-\d{2}\] update \| .*Esteira.*README.*\(ticket #36\)$/m);
});

test('the story of a Ficção Projeto has a diagram of its own that names who works on it, and each expense is a Gate', () => {
  const part = h3(section(), 'Uma história de Ficção');
  const diagram = part.match(/```mermaid\n([\s\S]*?)```/)?.[1] ?? assert.fail('no diagram of the Ficção flow');
  for (const persona of ['Autor de ficção', 'Crítico de ficção', 'Crítico de roteiro', 'Compositor', 'Artista generativo', 'Diretor']) assert.ok(diagram.includes(persona), persona);
  assert.match(diagram, /\{"Cada gasto ✋/);
  const gate = tableRows(h3(section(), 'Os Gates')).find(([name]) => name.startsWith('**Cada gasto**')) ?? assert.fail('no Gate for each expense');
  assert.equal(gate.at(-1), 'Não');
});

test('the README counts the agents as the plugin has them', () => {
  const written = { 17: 'dezessete', 18: 'dezoito', 19: 'dezenove', 20: 'vinte', 23: 'vinte e três' };
  assert.ok(written[agentSlugs.length], `no word for ${agentSlugs.length} agents: extend this list`);
  assert.ok(section().includes(`e ${written[agentSlugs.length]} são agentes que o Diretor chama`), `the README never says there are ${written[agentSlugs.length]} agents`);
});

test('the Analista do canal row names its numbers, its check, what it could not see, the hypothesis and the one test, and it is an Autor', () => {
  const row = tableRows(h3(section(), 'Quem é quem')).find(([name]) => name.startsWith('**Analista do canal**'));
  assert.ok(row, 'no actors-table row for the Analista do canal');
  assert.ok(!row[0].includes('(Crítico)'), 'the Analista is an Autor, never a Crítico');
  assert.ok(row[1].includes('`analista-do-canal`'), 'its row never names the agent');
  for (const token of ['numeros-para-analise', 'conferir-analise', 'Hipótese de desempenho', 'um teste', 'poucos Vídeos', 'curva']) {
    assert.ok(row.join(' ').includes(token), `its row never says ${token}`);
  }
});

test('the diagram draws the Analista do canal after the numbers of a published Vídeo and the README says what comes out of it', () => {
  const diagram = section().match(/```mermaid\n([\s\S]*?)```/)[1];
  assert.match(diagram, /ANA\["Analista do canal/);
  const bullet = section().split('\n').find((line) => line.startsWith('- **Analista do canal.**'));
  assert.ok(bullet, 'no bullet about the Analista do canal');
  for (const token of ['numeros-para-analise', 'conferir-analise', 'Hipótese de desempenho', '`registrar-hipotese`', '`registrar-tentativa`', 'tentado', 'Kit', 'Nenhuma Autonomia responde por você']) {
    assert.ok(bullet.includes(token), `the bullet never says ${token}`);
  }
});
