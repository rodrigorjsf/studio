// Seam 3 — plugin structure. Drives scripts/check-plugin.mjs as a CLI and asserts
// only on its exit code and JSON verdict.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checker = path.join(repoRoot, 'scripts', 'check-plugin.mjs');

function check(root) {
  const r = spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
  return { code: r.status, verdict: JSON.parse(r.stdout) };
}

test('the repo marketplace and the estudio package pass the structure check', () => {
  const { code, verdict } = check(repoRoot);
  assert.deepEqual(verdict.errors, []);
  assert.equal(verdict.ok, true);
  assert.equal(code, 0);
  assert.deepEqual(verdict.plugins, ['estudio']);
});

// ---- fixture marketplaces: a minimal valid package, then one defect per test ----
import fs from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { encodePng } from '../scripts/lib/png.mjs';

const fixtureRoots = [];

function manifestWithServer(changes = {}) {
  return {
    name: 'estudio',
    version: '0.1.0',
    userConfig: {
      demo_api_key: { type: 'string', title: 'Demo key', description: 'A demo service key.', sensitive: true },
      demo_region: { type: 'string', title: 'Demo region', description: 'A demo region.' },
    },
    mcpServers: {
      services: {
        command: '${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node',
        args: ['${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs'],
        env: { DEMO_API_KEY: '${user_config.demo_api_key}', DEMO_REGION: '${user_config.demo_region}' },
      },
    },
    ...changes,
  };
}

const manifestFile = 'plugin/estudio/.claude-plugin/plugin.json';
after(() => fixtureRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function fixture(files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-structure-'));
  fixtureRoots.push(root);
  const base = {
    '.claude-plugin/marketplace.json': JSON.stringify({
      name: 'fixture', owner: { name: 'Fixture' },
      plugins: [{ name: 'estudio', source: './plugin/estudio' }],
    }),
    'plugin/estudio/.claude-plugin/plugin.json': JSON.stringify(manifestWithServer()),
    'plugin/estudio/mcp/server.mjs': 'export {};\n',
    'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\ndescription: Entry.\nmodel: claude-opus-5-6\neffort: medium\n---\nBody\n',
    'plugin/estudio/agents/social-media.md':
      '---\nname: social-media\nmodel: claude-sonnet-5-6\neffort: medium\ntools: Bash, Read, Write\ncolor: cyan\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/verificador-de-fatos.md':
      '---\nname: verificador-de-fatos\nmodel: claude-sonnet-5-6\neffort: high\ntools: Bash, Read, WebFetch\ncolor: orange\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/pesquisador-de-arquivo.md':
      '---\nname: pesquisador-de-arquivo\nmodel: claude-sonnet-5-6\neffort: medium\ntools: Bash, Read, Write, WebFetch, WebSearch\ncolor: green\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/critico-de-roteiro.md':
      '---\nname: critico-de-roteiro\nmodel: claude-opus-5-6\neffort: high\ntools: Read\ncolor: blue\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/critico-do-espectador.md':
      '---\nname: critico-do-espectador\nmodel: claude-sonnet-5-6\neffort: high\ntools: Read\ncolor: cyan\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/estrategista-de-embalagem.md':
      '---\nname: estrategista-de-embalagem\nmodel: claude-opus-5-6\neffort: medium\ntools: Bash, Read\ncolor: purple\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/analista-do-canal.md':
      '---\nname: analista-do-canal\nmodel: claude-opus-5-6\neffort: medium\ntools: Bash, Read\ncolor: green\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/animador-3d.md':
      '---\nname: animador-3d\nmodel: claude-opus-5-6\neffort: xhigh\ntools: Bash, Read, Write, Edit\ncolor: orange\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/autor-de-ficcao.md':
      '---\nname: autor-de-ficcao\nmodel: claude-opus-5-6\neffort: medium\ntools: Bash, Read, Write\ncolor: pink\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/compositor.md':
      '---\nname: compositor\nmodel: claude-opus-5-6\neffort: medium\ntools: Bash, Read\ncolor: yellow\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/critico-de-ficcao.md':
      '---\nname: critico-de-ficcao\nmodel: claude-opus-5-6\neffort: medium\ntools: Bash, Read\ncolor: purple\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/agents/critico-de-3d.md':
      '---\nname: critico-de-3d\nmodel: claude-opus-5-6\neffort: xhigh\ntools: Bash, Read\ncolor: green\ndescription: A persona.\n---\nBody\n',
    'plugin/estudio/skills/estudio/references/platform-rules.md':
      '# Platform rules\n\n## YouTube\n\n- [official] YouTube ignores every hashtag past 60. sourced: 2026-09-30 <https://support.google.com/youtube/answer/6390658>\n',
  };
  for (const [rel, content] of Object.entries({ ...base, ...files })) {
    if (content === null) continue;
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const persona = (fields) =>
  `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\ndescription: A persona.\n---\nBody\n`;

function assertRejected(root, fragment) {
  const { code, verdict } = check(root);
  assert.equal(verdict.ok, false);
  assert.equal(code, 1);
  assert.ok(
    verdict.errors.some((e) => e.includes(fragment)),
    `expected an error mentioning "${fragment}", got ${JSON.stringify(verdict.errors)}`,
  );
}

test('a minimal valid fixture package passes', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/agents/motion-designer.md': persona({ name: 'motion-designer', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read, Write', color: 'blue' }),
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

// The spec's slash commands are /estudio:estudio, novo-projeto, projetos, editar-projeto,
// novo-video and perfil. Any other skill is an Esteira step the Diretor routes to: it stays off
// her menu (`user-invocable: false`).
const skill = (name, extra = '') => `---\nname: ${name}\ndescription: A step.\nmodel: claude-opus-5-6\neffort: medium\n${extra}---\nBody\n`;

test('a skill outside the spec slash commands that shows up in her menu is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/skills/plano/SKILL.md': skill('plano') }), 'skills/plano/SKILL.md: not a slash command of the spec');
});

test('a skill body with a dollar amount Claude Code reads as an argument placeholder is rejected', () => {
  const body = skill('novo-projeto').replace('Body', 'The plan gives $10 a month and needs a $5 prepayment.');
  assertRejected(fixture({ 'plugin/estudio/skills/novo-projeto/SKILL.md': body }), 'skills/novo-projeto/SKILL.md: "$10"');
});

test('a skill body that writes amounts as USD passes', () => {
  const body = skill('novo-projeto').replace('Body', 'The plan gives USD 10 a month; ${CLAUDE_PLUGIN_ROOT} stays.');
  const { code, verdict } = check(fixture({ 'plugin/estudio/skills/novo-projeto/SKILL.md': body }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a skill outside the spec slash commands hidden from her menu passes', () => {
  const { code, verdict } = check(fixture({ 'plugin/estudio/skills/plano/SKILL.md': skill('plano', 'user-invocable: false\n') }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

// The Diretor and the Entrevistador run in the main session through the skills, pinned to
// Opus 5.6 (`medium`, `high` in `novo-video`), so every skill declares its model and effort like a persona does.
test('a skill without a pinned model and effort is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\ndescription: Entry.\n---\nBody\n' }),
    'skills/estudio/SKILL.md: missing "model"',
  );
  assertRejected(
    fixture({ 'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\ndescription: Entry.\nmodel: claude-opus-5-6\n---\nBody\n' }),
    'skills/estudio/SKILL.md: missing "effort"',
  );
});

test('a skill on a model alias instead of a pinned model ID is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\ndescription: Entry.\nmodel: opus\neffort: medium\n---\nBody\n' }),
    'skills/estudio/SKILL.md: "model" must be a full model ID',
  );
});

// The Social media (ticket #44) follows the rules every persona follows: a pinned model and effort,
// a tools allowlist and a display color.
test('the Social media persona, pinned to Sonnet 5.6 at medium effort with a color, passes', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/agents/social-media.md': persona({ name: 'social-media', model: 'claude-sonnet-5-6', effort: 'medium', tools: 'Bash, Read, Write', color: 'cyan' }),
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a package without the Social media persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/social-media.md': null }), 'agents/social-media.md is missing');
});

test('a package without the bundled platform reference is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/skills/estudio/references/platform-rules.md': null }),
    'skills/estudio/references/platform-rules.md is missing',
  );
});

test('the Social media persona without a pinned model, effort or color is rejected', () => {
  const pinned = { name: 'social-media', model: 'claude-sonnet-5-6', effort: 'medium', tools: 'Bash, Read, Write', color: 'cyan' };
  for (const [missing, fragment] of [['model', 'missing "model"'], ['effort', 'missing "effort"'], ['color', 'missing "color"']]) {
    const { [missing]: _removed, ...fields } = pinned;
    assertRejected(fixture({ 'plugin/estudio/agents/social-media.md': persona(fields) }), `social-media.md: ${fragment}`);
  }
});

// Every persona declares its display color in the task list and transcript (ticket #18); the
// eight values are the only ones Claude Code accepts.
test('a persona without a color is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/motion-designer.md': persona({ name: 'motion-designer', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read' }) }),
    'motion-designer.md: missing "color"',
  );
});

test('a persona with a color outside the eight allowed values is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/motion-designer.md': persona({ name: 'motion-designer', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read', color: 'magenta' }) }),
    'motion-designer.md: "color" must be one of red, blue, green, yellow, purple, orange, pink, cyan, got "magenta"',
  );
});

test('a persona without effort is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/motion-designer.md': persona({ name: 'motion-designer', model: 'claude-opus-5-6' }) }),
    'motion-designer.md: missing "effort"',
  );
});

test('a persona on a model alias instead of a pinned model ID is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/motion-designer.md': persona({ name: 'motion-designer', model: 'opus', effort: 'medium' }) }),
    'motion-designer.md: "model" must be a full model ID',
  );
});

test('a Crítico holding an editing tool is rejected', () => {
  assertRejected(
    fixture({
      'plugin/estudio/agents/guardiao-da-marca.md':
        persona({ name: 'guardiao-da-marca', model: 'claude-sonnet-5-6', effort: 'xhigh', tools: 'Read, Grep, Edit' }),
    }),
    'guardiao-da-marca.md: Crítico must not have editing tool "Edit"',
  );
});

test('a Crítico without an explicit tools allowlist (inherits every tool) is rejected', () => {
  assertRejected(
    fixture({
      'plugin/estudio/agents/qc-tecnico.md': persona({ name: 'qc-tecnico', model: 'claude-sonnet-5-6', effort: 'high' }),
    }),
    'qc-tecnico.md: Crítico must declare a "tools" allowlist',
  );
});

const verificador = (fields = {}) => persona(Object.fromEntries(Object.entries({
  name: 'verificador-de-fatos', model: 'claude-sonnet-5-6', effort: 'high', tools: 'Bash, Read, WebFetch', color: 'orange', ...fields,
}).filter(([, value]) => value !== undefined)));

test('a package without the Verificador de fatos persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/verificador-de-fatos.md': null }), 'agents/verificador-de-fatos.md is missing');
});

test('the Verificador de fatos holding an editing tool is rejected, whichever one', () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    assertRejected(
      fixture({ 'plugin/estudio/agents/verificador-de-fatos.md': verificador({ tools: `Bash, Read, ${tool}` }) }),
      `verificador-de-fatos.md: Crítico must not have editing tool "${tool}"`,
    );
  }
});

test('the Verificador de fatos without a tools allowlist (it would inherit every tool) is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/verificador-de-fatos.md': verificador({ tools: undefined }) }),
    'verificador-de-fatos.md: Crítico must declare a "tools" allowlist',
  );
});

test('the Verificador de fatos without a color, or with one outside the eight, is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/verificador-de-fatos.md': verificador({ color: undefined }) }), 'verificador-de-fatos.md: missing "color"');
  assertRejected(fixture({ 'plugin/estudio/agents/verificador-de-fatos.md': verificador({ color: 'magenta' }) }), 'verificador-de-fatos.md: "color" must be one of');
});

const criticoDeRoteiro = (fields = {}) => persona(Object.fromEntries(Object.entries({
  name: 'critico-de-roteiro', model: 'claude-opus-5-6', effort: 'high', tools: 'Read', color: 'blue', ...fields,
}).filter(([, value]) => value !== undefined)));

test('a package without the Crítico de roteiro persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/critico-de-roteiro.md': null }), 'agents/critico-de-roteiro.md is missing');
});

test('the Crítico de roteiro holding an editing tool is rejected, whichever one', () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    assertRejected(
      fixture({ 'plugin/estudio/agents/critico-de-roteiro.md': criticoDeRoteiro({ tools: `Read, ${tool}` }) }),
      `critico-de-roteiro.md: Crítico must not have editing tool "${tool}"`,
    );
  }
});

test('the Crítico de roteiro without a tools allowlist (it would inherit every tool) is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/critico-de-roteiro.md': criticoDeRoteiro({ tools: undefined }) }),
    'critico-de-roteiro.md: Crítico must declare a "tools" allowlist',
  );
});

test('the Crítico de roteiro on another model than Opus 5.6 is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/critico-de-roteiro.md': criticoDeRoteiro({ model: 'claude-sonnet-5-6' }) }),
    'critico-de-roteiro.md: "model" must be claude-opus-5-6, got "claude-sonnet-5-6"',
  );
});

test('the Crítico de roteiro on the color of another Crítico is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/critico-de-roteiro.md': criticoDeRoteiro({ color: 'orange' }) }),
    'Crítico color "orange" is also the color of',
  );
});

test('the Crítico de roteiro pinned to Opus 5.6 with read-only tools passes', () => {
  const { code, verdict } = check(fixture({ 'plugin/estudio/agents/critico-de-roteiro.md': criticoDeRoteiro({ tools: 'Read, Grep, Glob' }) }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

const criticoDoEspectador = (fields = {}) => persona(Object.fromEntries(Object.entries({
  name: 'critico-do-espectador', model: 'claude-sonnet-5-6', effort: 'high', tools: 'Read', color: 'cyan', ...fields,
}).filter(([, value]) => value !== undefined)));

test('a package without the Crítico do espectador persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/critico-do-espectador.md': null }), 'agents/critico-do-espectador.md is missing');
});

test('the Crítico do espectador holding an editing tool is rejected, whichever one', () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    assertRejected(
      fixture({ 'plugin/estudio/agents/critico-do-espectador.md': criticoDoEspectador({ tools: `Read, ${tool}` }) }),
      `critico-do-espectador.md: Crítico must not have editing tool "${tool}"`,
    );
  }
});

test('the Crítico do espectador without a tools allowlist (it would inherit every tool) is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/critico-do-espectador.md': criticoDoEspectador({ tools: undefined }) }),
    'critico-do-espectador.md: Crítico must declare a "tools" allowlist',
  );
});

test('the Crítico do espectador on another model than Sonnet 5.6 is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/critico-do-espectador.md': criticoDoEspectador({ model: 'claude-opus-5-6' }) }),
    'critico-do-espectador.md: "model" must be claude-sonnet-5-6, got "claude-opus-5-6"',
  );
});

test('the Crítico do espectador on the color of another Crítico is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/critico-do-espectador.md': criticoDoEspectador({ color: 'blue' }) }),
    'Crítico color "blue" is also the color of',
  );
});

test('the Crítico do espectador pinned to Sonnet 5.6 with read-only tools passes', () => {
  const { code, verdict } = check(fixture({ 'plugin/estudio/agents/critico-do-espectador.md': criticoDoEspectador({ tools: 'Read, Grep, Glob' }) }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

const estrategista = (fields = {}) => persona(Object.fromEntries(Object.entries({
  name: 'estrategista-de-embalagem', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read', color: 'purple', ...fields,
}).filter(([, value]) => value !== undefined)));

test('a package without the Estrategista de embalagem persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/estrategista-de-embalagem.md': null }), 'agents/estrategista-de-embalagem.md is missing');
});

test('the Estrategista de embalagem without a tools allowlist (it would inherit every tool) is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/estrategista-de-embalagem.md': estrategista({ tools: undefined }) }),
    'estrategista-de-embalagem.md: persona must declare a "tools" allowlist',
  );
});

test('the Estrategista de embalagem on another model than Opus 5.6 is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/estrategista-de-embalagem.md': estrategista({ model: 'claude-sonnet-5-6' }) }),
    'estrategista-de-embalagem.md: "model" must be claude-opus-5-6, got "claude-sonnet-5-6"',
  );
});

test('the Estrategista de embalagem on Opus 5.6 with a tools allowlist passes, and shares no Crítico rule: it is an Autor', () => {
  const { code, verdict } = check(fixture({ 'plugin/estudio/agents/estrategista-de-embalagem.md': estrategista({ tools: 'Bash, Read, Write' }) }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

const analista = (fields = {}) => persona(Object.fromEntries(Object.entries({
  name: 'analista-do-canal', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read', color: 'green', ...fields,
}).filter(([, value]) => value !== undefined)));

test('a package without the Analista do canal persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/analista-do-canal.md': null }), 'agents/analista-do-canal.md is missing');
});

test('the Analista do canal without a tools allowlist (it would inherit every tool) is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/analista-do-canal.md': analista({ tools: undefined }) }),
    'analista-do-canal.md: persona must declare a "tools" allowlist',
  );
});

test('the Analista do canal on another model than Opus 5.6 is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/analista-do-canal.md': analista({ model: 'claude-sonnet-5-6' }) }),
    'analista-do-canal.md: "model" must be claude-opus-5-6, got "claude-sonnet-5-6"',
  );
});

test('the Analista do canal that holds a web tool or an editing tool is rejected: its numbers come only from the studio\'s commands', () => {
  for (const tools of ['Bash, Read, WebFetch', 'Bash, Read, WebSearch', 'Bash, Read, Write', 'Bash, Read, Edit']) {
    assertRejected(
      fixture({ 'plugin/estudio/agents/analista-do-canal.md': analista({ tools }) }),
      `analista-do-canal.md: "tools" must be Bash, Read, got "${tools}"`,
    );
  }
});

test('the Analista do canal on Opus 5.6 with Bash and Read passes, and, being an Autor, may share the color of a Crítico', () => {
  const { code, verdict } = check(fixture({ 'plugin/estudio/agents/analista-do-canal.md': analista({ color: 'cyan' }) }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

const pesquisador = (fields = {}) => persona(Object.fromEntries(Object.entries({
  name: 'pesquisador-de-arquivo', model: 'claude-sonnet-5-6', effort: 'medium', tools: 'Bash, Read, Write, WebFetch, WebSearch', color: 'green', ...fields,
}).filter(([, value]) => value !== undefined)));

test('a package without the Pesquisador de arquivo persona is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/agents/pesquisador-de-arquivo.md': null }), 'agents/pesquisador-de-arquivo.md is missing');
});

test('the Pesquisador de arquivo pinned to Sonnet 5.6 at medium effort, green, with Bash, Read, Write, WebFetch and WebSearch in any order, passes', () => {
  const { verdict } = check(fixture({
    'plugin/estudio/agents/pesquisador-de-arquivo.md': pesquisador({ tools: 'WebSearch, WebFetch, Write, Read, Bash' }),
  }));
  assert.deepEqual(verdict.errors, []);
});

for (const [label, fields, fragment] of [
  ['another model', { model: 'claude-opus-5-6' }, 'pesquisador-de-arquivo.md: "model" must be claude-sonnet-5-6, got "claude-opus-5-6"'],
  ['another effort', { effort: 'high' }, 'pesquisador-de-arquivo.md: "effort" must be medium, got "high"'],
  ['another color', { color: 'cyan' }, 'pesquisador-de-arquivo.md: "color" must be green, got "cyan"'],
  ['a tool short', { tools: 'Bash, Read, Write, WebFetch' }, 'pesquisador-de-arquivo.md: "tools" must be Bash, Read, Write, WebFetch, WebSearch, got "Bash, Read, Write, WebFetch"'],
  ['a tool more', { tools: 'Bash, Read, Write, WebFetch, WebSearch, Edit' }, 'pesquisador-de-arquivo.md: "tools" must be Bash, Read, Write, WebFetch, WebSearch, got "Bash, Read, Write, WebFetch, WebSearch, Edit"'],
]) {
  test(`the Pesquisador de arquivo with ${label} is rejected`, () => {
    assertRejected(fixture({ 'plugin/estudio/agents/pesquisador-de-arquivo.md': pesquisador(fields) }), fragment);
  });
}

test('two Críticos on the same color are rejected, because the Críticos run side by side', () => {
  assertRejected(
    fixture({
      'plugin/estudio/agents/qc-tecnico.md': persona({ name: 'qc-tecnico', model: 'claude-sonnet-5-6', effort: 'high', tools: 'Bash, Read', color: 'red' }),
      'plugin/estudio/agents/verificador-de-fatos.md': verificador({ color: 'red' }),
    }),
    'verificador-de-fatos.md: Crítico color "red" is also the color of qc-tecnico',
  );
});

test('a Crítico may share its color with a persona that is not a Crítico', () => {
  const { verdict } = check(fixture({
    'plugin/estudio/agents/artista-generativo.md': persona({ name: 'artista-generativo', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read', color: 'orange' }),
  }));
  assert.deepEqual(verdict.errors, []);
});

test('a Crítico with read-only tools plus Bash passes', () => {
  const { verdict } = check(fixture({
    'plugin/estudio/agents/qc-tecnico.md':
      persona({ name: 'qc-tecnico', model: 'claude-sonnet-5-6', effort: 'high', tools: 'Read, Grep, Glob, Bash', color: 'red' }),
  }));
  assert.deepEqual(verdict.errors, []);
});

for (const [label, rel] of [
  ['the project wiki', 'plugin/estudio/wiki/index.md'],
  ['raw research', 'plugin/estudio/raw/notes.md'],
  ['a test file', 'plugin/estudio/skills/estudio/estado.test.mjs'],
  ['node_modules', 'plugin/estudio/node_modules/x/index.js'],
  ['a top-level bin/', 'plugin/estudio/bin/estudio'],
]) {
  test(`a package carrying ${label} is rejected`, () => {
    assertRejected(fixture({ [rel]: 'x' }), 'development material');
  });
}

test('a package over the 5,000-file limit is rejected', () => {
  const root = fixture();
  const dir = path.join(root, 'plugin/estudio/skills/estudio/references/many');
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < 5000; i += 1) fs.writeFileSync(path.join(dir, `${i}.md`), '');
  assertRejected(root, 'files (limit 5000)');
});

test('a package over the 200 MB limit is rejected', () => {
  const root = fixture();
  // A sparse file: reports 201 MB without writing it.
  const big = path.join(root, 'plugin/estudio/big.mp4');
  fs.writeFileSync(big, '');
  fs.truncateSync(big, 201 * 1024 * 1024);
  assertRejected(root, 'bytes (limit 209715200)');
});

test('a link that leaves the package is rejected (plugin artifacts are self-contained)', () => {
  assertRejected(
    fixture({ 'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\n---\nSee [ADR](../../../../docs/adr/0005.md).\n' }),
    'link leaves the package',
  );
});

test('a link to a missing reference file is rejected', () => {
  assertRejected(
    fixture({ 'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\n---\nSee [guide](references/missing.md).\n' }),
    'broken link "references/missing.md"',
  );
});

test('a link to a missing heading anchor is rejected, an existing one passes', () => {
  const files = {
    'plugin/estudio/skills/estudio/references/guide.md': '# Guide\n\n## 4. Program the scenes\n',
    'plugin/estudio/skills/estudio/SKILL.md':
      '---\nname: estudio\n---\n[ok](references/guide.md#4-program-the-scenes) [bad](references/guide.md#5-render)\n',
  };
  const { verdict } = check(fixture(files));
  assert.deepEqual(verdict.errors.filter((e) => e.includes('link')).length, 1);
  assertRejected(fixture(files), 'broken link "references/guide.md#5-render"');
});

// Higgsfield is reached only through her own connector, logged in with her account (ticket #15):
// no key to set or store, so nothing in the package may name the API-key path's variables or script.
for (const [label, text] of [
  ['the API key variable', 'Check that `HF_KEY` is set.'],
  ['the API key pair', 'Export HF_API_KEY and HF_API_SECRET first.'],
  ['the API-key script', 'Run `python tools/hf_api.py generate`.'],
]) {
  test(`a package whose instructions use ${label} of the Higgsfield Cloud API is rejected`, () => {
    assertRejected(
      fixture({ 'plugin/estudio/skills/estudio/SKILL.md': `---\nname: estudio\ndescription: Entry.\n---\n${text}\n` }),
      'Higgsfield API-key path',
    );
  });
}

// The package describes the plugin, not the upstream repo it was forked from (ticket #18): no
// upstream output folder, install ritual, guide folder or script folder, and no marker left by an
// unfinished ticket.
for (const [label, text] of [
  ['the upstream output folder', 'Pick up the video in `edicoes/001. meu-video/`.'],
  ['the upstream install ritual', 'Run `npm run instalar` inside the folder.'],
  ['the upstream guide folder', 'See guias/1-primeiros-passos.md.'],
  ['the upstream tools folder', 'Run `python tools/transcrever.py`.'],
  ['a pending-ticket marker', '*Pending: the installer (ticket #4) replaces this step.*'],
]) {
  test(`a package that names ${label} is rejected`, () => {
    assertRejected(
      fixture({ 'plugin/estudio/skills/estudio/SKILL.md': `---\nname: estudio\ndescription: Entry.\n---\n${text}\n` }),
      'upstream leftover',
    );
  });
}

// The repo root is a maintainer guide, not the upstream studio (spec #29, ticket #30): the root
// CLAUDE.md no longer loads the director persona, and the upstream folders and installer the
// persona drove are gone. The plugin under plugin/estudio/ holds the only copy of each file.
const UPSTREAM_ROOT_PATHS = ['guias', 'estilos', 'src', 'tools', 'scripts/instalar.mjs'];
const UPSTREAM_ROOT_NPM_SCRIPTS = ['instalar', 'studio', 'compositions'];

// What is wrong with a root CLAUDE.md, as a list of reasons (empty = it is a maintainer guide).
function rootClaudeMdProblems(text) {
  const problems = [];
  const firstLine = text.split('\n', 1)[0];
  if (/^#\s.*diretor de v[ií]deo/i.test(firstLine)) problems.push(`opens with the director persona heading ("${firstLine}")`);
  for (const mention of ['npm run instalar', 'hf_api', 'HF_KEY', 'edicoes']) {
    if (text.includes(mention)) problems.push(`mentions "${mention}"`);
  }
  return problems;
}

test('the root CLAUDE.md is a maintainer guide, not the upstream director persona', () => {
  const text = fs.readFileSync(path.join(repoRoot, 'CLAUDE.md'), 'utf8');
  assert.deepEqual(rootClaudeMdProblems(text), []);
  for (const section of ['## Agent skills', '## LLM wiki', '## Applied Learning']) {
    assert.ok(text.includes(section), `the root CLAUDE.md keeps its "${section}" section`);
  }
});

for (const [label, text] of [
  ['the director persona heading', '# Studio: você é o diretor de vídeo\n\nBody\n'],
  ['the upstream install ritual', '# Maintainer guide\n\nRun `npm run instalar`.\n'],
  ['the Higgsfield API-key script', '# Maintainer guide\n\nSee tools/hf_api.py.\n'],
  ['the Higgsfield API-key variable', '# Maintainer guide\n\nSet HF_KEY first.\n'],
  ['the upstream output folder', '# Maintainer guide\n\nDeliverables go to edicoes/.\n'],
]) {
  test(`a root CLAUDE.md that carries ${label} is flagged`, () => {
    assert.notDeepEqual(rootClaudeMdProblems(text), []);
  });
}

test('no upstream folder or installer script is tracked at the repo root', () => {
  const tracked = spawnSync('git', ['ls-files', '--', ...UPSTREAM_ROOT_PATHS], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(tracked.status, 0, tracked.stderr);
  assert.equal(tracked.stdout.trim(), '');
});

test('the root package.json drops the upstream scripts and the root tsconfig no longer includes root src/', () => {
  const scripts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts;
  for (const name of UPSTREAM_ROOT_NPM_SCRIPTS) assert.equal(scripts[name], undefined, `npm script "${name}" is gone`);
  assert.ok(scripts.typecheck && scripts.test, 'typecheck and test stay');
  const include = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tsconfig.json'), 'utf8')).include;
  assert.deepEqual(include.filter((pattern) => pattern.startsWith('src/') || pattern === 'remotion.config.ts'), []);
});

// The bundled platform reference (spec #39, ticket #42, ADR 0008): every rule in it carries its
// source label (official, study or marketing), a `sourced:` date and a platform URL, so the
// maintainer can refresh it quarterly and see what is official and what is marketing.
const REFERENCE = 'plugin/estudio/skills/estudio/references/platform-rules.md';
const rule = (label = '[official]', sourced = 'sourced: 2026-09-30', url = '<https://support.google.com/youtube/answer/6390658>') =>
  `- ${[label, 'YouTube ignores every hashtag past 60.', sourced, url].filter(Boolean).join(' ')}\n`;
const reference = (...rules) => `# Platform rules\n\nEach rule is a bullet.\n\n## YouTube\n\n${rules.join('')}`;

test('a platform reference whose every rule has its label, date and URL passes', () => {
  const { code, verdict } = check(fixture({
    [REFERENCE]: reference(rule(), rule('[study]'), rule('[marketing]')),
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

for (const [label, bad, fragment] of [
  ['its source label', rule(''), 'lacks its source label'],
  ['a known source label', rule('[rumour]'), 'lacks its source label'],
  ['its sourced: date', rule('[official]', ''), 'lacks its sourced: date'],
  ['a real sourced: date', rule('[official]', 'sourced: 2026-13-45'), 'lacks its sourced: date'],
  ['its URL', rule('[official]', 'sourced: 2026-09-30', ''), 'lacks its URL'],
  ['an https URL', rule('[official]', 'sourced: 2026-09-30', 'support.google.com/youtube'), 'lacks its URL'],
]) {
  test(`a platform rule without ${label} is rejected`, () => {
    assertRejected(fixture({ [REFERENCE]: reference(rule(), bad) }), fragment);
  });
}

test('a platform reference with no rule at all is rejected', () => {
  assertRejected(fixture({ [REFERENCE]: '# Platform rules\n\nNothing here.\n' }), 'has no rule');
});

test('a bullet inside a code fence is not a rule', () => {
  const { verdict } = check(fixture({ [REFERENCE]: `${reference(rule())}\n\`\`\`\n- an example bullet with nothing\n\`\`\`\n` }));
  assert.deepEqual(verdict.errors, []);
});

test('a platform reference that links out of the package is still rejected', () => {
  assertRejected(
    fixture({ [REFERENCE]: `${reference(rule())}\nSee [the research](../../../../../raw/research/findings.md).\n` }),
    'link leaves the package',
  );
});

test('the shipped platform reference keeps the source labels the research gave its claims', () => {
  const text = fs.readFileSync(path.join(repoRoot, REFERENCE), 'utf8').replace(/\r\n/g, '\n');
  const labelOf = (pattern) => {
    const lines = text.split('\n').filter((line) => line.startsWith('- ') && pattern.test(line));
    assert.equal(lines.length, 1, `exactly one rule matches ${pattern}`);
    return /\[(official|study|marketing)\]/.exec(lines[0])?.[1];
  };
  assert.equal(labelOf(/Instagram allows at most 5 hashtags/), 'official');
  assert.equal(labelOf(/more than 60 hashtags/), 'official');
  assert.equal(labelOf(/Never ask for likes/), 'official');
  assert.equal(labelOf(/24\.36 million/), 'study');
  assert.equal(labelOf(/3 to 6 relevant hashtags on TikTok/), 'marketing');
  assert.equal(labelOf(/visible before the cutoff/i), 'marketing');
  assert.equal(labelOf(/2 to 3 relevant hashtags and one sentence/), 'official');
  // YouTube Help states the 100-character title limit, so the texto-do-post check may reject on it;
  // the ~40-character hook is marketing guidance only.
  assert.equal(labelOf(/titles have a character limit of 100 characters/), 'official');
  assert.equal(labelOf(/hook in the first ~40 characters/), 'marketing');
});

// ---- the Claude Code CLI itself (skipped, with the reason, where `claude` is absent) ----
const hasClaude = spawnSync('claude', ['--version'], { encoding: 'utf8' }).status === 0;
// Notion is read-only and reached only through her own connector (ticket #20): the package
// names no Notion tool but the page reader, declares no Notion server, and no persona holds a
// Notion tool (subagents read only the Resumo Notion).
for (const [label, tool] of [
  ['writes a page', 'notion-update-page'],
  ['creates pages', 'notion-create-pages'],
  ['moves pages', 'notion-move-pages'],
  ['comments', 'notion-create-comment'],
  ['searches her workspace', 'notion-search'],
]) {
  test(`a package whose instructions use a Notion tool that ${label} is rejected`, () => {
    assertRejected(
      fixture({ 'plugin/estudio/skills/estudio/SKILL.md': `---\nname: estudio\ndescription: Entry.\n---\nCall \`${tool}\` now.\n` }),
      `Notion tool "${tool}"`,
    );
  });
}

test('a package that reads a linked page with notion-fetch passes', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/skills/estudio/SKILL.md': '---\nname: estudio\ndescription: Entry.\nmodel: claude-opus-5-6\neffort: medium\n---\nRead the linked page with `notion-fetch`; run `vincular-notion`.\n',
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a persona holding a Notion tool is rejected: subagents read only the Resumo Notion', () => {
  assertRejected(
    fixture({
      'plugin/estudio/agents/roteirista-estrategista.md': persona({
        name: 'roteirista-estrategista', model: 'claude-opus-5-6', effort: 'medium', tools: 'Read, mcp__claude_ai_Notion__notion-fetch',
      }),
    }),
    'roteirista-estrategista.md: persona must not hold Notion tool',
  );
});

test('a persona without a tools allowlist is rejected: it would inherit her Notion connector', () => {
  assertRejected(
    fixture({ 'plugin/estudio/agents/motion-designer.md': persona({ name: 'motion-designer', model: 'claude-opus-5-6', effort: 'medium' }) }),
    'motion-designer.md: persona must declare a "tools" allowlist',
  );
});

test('a package that declares its own Notion server is rejected: Notion is her connector', () => {
  assertRejected(fixture({ 'plugin/estudio/.mcp.json': JSON.stringify({ mcpServers: { notion: { type: 'http', url: 'https://mcp.notion.com/mcp' } } }) }), 'Notion server');
  assertRejected(fixture({
    'plugin/estudio/.claude-plugin/plugin.json': JSON.stringify({ name: 'estudio', version: '0.1.0', mcpServers: { docs: { command: 'npx', args: ['@notionhq/notion-mcp-server'] } } }),
  }), 'Notion server');
});

const needsClaude = hasClaude ? {} : { skip: 'claude CLI not on PATH' };

function claude(args, env = process.env) {
  const r = spawnSync('claude', args, { encoding: 'utf8', env });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

test('claude plugin validate --strict accepts the marketplace and the package', needsClaude, () => {
  for (const target of [repoRoot, path.join(repoRoot, 'plugin', 'estudio')]) {
    const { code, out } = claude(['plugin', 'validate', '--strict', '--json', target]);
    assert.equal(code, 0, out);
    assert.equal(JSON.parse(out).success, true, out);
  }
});

test('estudio installs from the local marketplace via the CLI, with its skills and references', needsClaude, () => {
  // An isolated config dir: the maintainer's own ~/.claude is never touched.
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-install-'));
  fixtureRoots.push(configDir);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir };

  const added = claude(['plugin', 'marketplace', 'add', repoRoot], env);
  assert.equal(added.code, 0, added.out);
  const installed = claude(['plugin', 'install', 'estudio@studio'], env);
  assert.equal(installed.code, 0, installed.out);

  const details = claude(['plugin', 'details', 'estudio@studio'], env);
  const skills = /Skills \(\d+\)([\s\S]*?)\n\s*Agents \(/.exec(details.out)?.[1] ?? '';
  for (const skill of ['estudio', 'perfil', 'novo-projeto', 'projetos', 'editar-projeto', 'novo-video', 'plano', 'edicao']) assert.match(skills, new RegExp(`\\b${skill}\\b`), details.out);
  for (const agent of ['assistente-de-edicao', 'roteirista-estrategista', 'diretor-de-arte', 'editor-de-pre-corte', 'motion-designer', 'finalizador', 'qc-tecnico', 'guardiao-da-marca', 'revisor-de-plataforma', 'verificador-de-fatos', 'critico-de-roteiro', 'critico-do-espectador', 'estrategista-de-embalagem', 'analista-do-canal', 'artista-generativo', 'montador-higgsedit', 'social-media']) {
    assert.match(details.out, new RegExp(`Agents \\(\\d+\\)[\\s\\S]*${agent}`), details.out);
  }

  const [plugin] = JSON.parse(claude(['plugin', 'list', '--json'], env).out);
  assert.equal(plugin.id, 'estudio@studio');
  for (const reference of ['getting-started', 'level-1-remotion', 'remotion-manual', 'level-2-higgsfield', 'editorial-direction', 'style-gallery']) {
    assert.ok(
      fs.existsSync(path.join(plugin.installPath, 'skills', 'estudio', 'references', `${reference}.md`)),
      `installed package lacks references/${reference}.md`,
    );
  }
});

test('uninstalling estudio deletes its plugin data folder, where the installer puts every runtime', needsClaude, () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-uninstall-'));
  fixtureRoots.push(configDir);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir };
  assert.equal(claude(['plugin', 'marketplace', 'add', repoRoot], env).code, 0);
  assert.equal(claude(['plugin', 'install', 'estudio@studio'], env).code, 0);

  // ${CLAUDE_PLUGIN_DATA} for estudio@studio, holding what instalar.sh / instalar.ps1 download.
  const data = path.join(configDir, 'plugins', 'data', 'estudio-studio');
  fs.mkdirSync(path.join(data, 'runtime', 'node', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(data, 'runtime', 'node', 'bin', 'node'), 'stand-in');

  const removed = claude(['plugin', 'uninstall', 'estudio@studio'], env);
  assert.equal(removed.code, 0, removed.out);
  assert.equal(fs.existsSync(data), false, 'the downloaded runtimes must go with the plugin');
});

// ---- the speech model's file list (spec #29) ----
// The model's files are named in three places: the manifest (what the Preparação downloads and the
// computer check verifies), the mirror script (what it publishes) and the transcriber (what it
// needs to call the model prepared). A file the transcriber needs but the manifest lacks would make
// the check report the model ready while every transcription stops with exit 3.
test('the mirror script, the manifest and the transcriber agree on the speech model files', () => {
  const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
  const manifest = vendor.sources.find((s) => s.id === 'speech-model').files.map((f) => f.name).sort();
  const mirror = fs.readFileSync(path.join(repoRoot, 'scripts', 'espelhar-modelo.sh'), 'utf8').match(/^FILES="([^"]+)"/m)[1].split(/\s+/).sort();
  assert.deepEqual(mirror, manifest, 'the mirror script publishes exactly the files the manifest downloads');
  const transcriber = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'transcrever.py'), 'utf8');
  const required = [...transcriber.match(/^REQUIRED_MODEL_FILES = \(([^)]*)\)/m)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const vocabulary = [...transcriber.match(/^VOCABULARY_FILES = \(([^)]*)\)/m)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(required.length > 0 && vocabulary.length > 0, 'the transcriber lists the files it needs');
  for (const name of required) assert.ok(manifest.includes(name), `the transcriber needs ${name}, which the manifest never downloads`);
  assert.ok(vocabulary.some((name) => manifest.includes(name)), 'the manifest downloads no vocabulary file the transcriber accepts');
});

test('the Vosk mirror script, the manifest and the second listener agree on the model files', () => {
  const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
  const manifest = vendor.sources.find((s) => s.id === 'local-listener').files.map((f) => f.name).sort();
  const mirror = fs.readFileSync(path.join(repoRoot, 'scripts', 'espelhar-vosk.sh'), 'utf8').match(/^FILES="([^"]+)"/m)[1].split(/\s+/).sort();
  assert.deepEqual(mirror, manifest, 'the mirror script publishes exactly the files the manifest downloads');
  const listener = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'transcrever-vosk.py'), 'utf8');
  const acousticModels = [...listener.match(/^ACOUSTIC_MODEL_LOCATIONS = \(([^)]*)\)/m)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(acousticModels.some((name) => manifest.includes(name)), 'the manifest downloads no acoustic model file the second listener accepts');
});

// ---- the Preparação's host list (spec #29, ticket #33) ----
// plugin/estudio/hosts.json is the one list of every host the Preparação reaches, given to the
// Criadora only when a download is blocked by her cloud workspace's domain allowlist. The
// structure check keeps it true: every literal host in the installers and in a vendor.json file
// URL is in the list, and no Hugging Face host is (the speech model comes from our GitHub Release).
const hostList = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'hosts.json'), 'utf8'));

test('the host list holds every host the Preparação reaches, each backed by a measurement', () => {
  const listed = hostList.hosts.map((h) => h.host);
  for (const host of ['github.com', 'nodejs.org', 'ffmpeg.martin-riedl.de', 'pypi.org', 'files.pythonhosted.org', 'registry.npmjs.org']) {
    assert.ok(listed.includes(host), `the list lacks ${host}`);
  }
  // GitHub Release downloads redirect to another host; the Criadora needs it as well as github.com.
  assert.ok(listed.some((host) => host.endsWith('githubusercontent.com')), 'the list lacks the host GitHub Release downloads redirect to');
  assert.equal(new Set(listed).size, listed.length, 'a host is listed twice');
  assert.match(hostList.measured?.date ?? '', /^\d{4}-\d{2}-\d{2}$/, 'the list says when it was measured');
  for (const entry of hostList.hosts) {
    assert.ok(entry.usedFor?.trim(), `${entry.host} says what it is for`);
    assert.equal(entry.evidence, 'verified', `${entry.host} is backed by a captured run`);
    assert.ok(entry.observedIn?.trim(), `${entry.host} says where it was observed`);
  }
});

test('the host list holds every host the Piper voice a Mac keeps and its engine are fetched from, each backed by a measurement', () => {
  const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
  const voice = vendor.sources.find((source) => source.id === 'local-voice');
  const listed = new Map(hostList.hosts.map((entry) => [entry.host, entry]));
  const engineHosts = ['pypi.org', 'files.pythonhosted.org'];
  const releaseRedirectHost = 'release-assets.githubusercontent.com';

  for (const host of new Set([...voice.files.map((file) => new URL(file.url).host), releaseRedirectHost, ...engineHosts])) {
    assert.ok(listed.has(host), `the list lacks ${host}`);
    assert.equal(listed.get(host).evidence, 'verified', host);
  }
  for (const host of engineHosts) assert.match(listed.get(host).observedIn, /piper-tts/, `${host} was observed while installing the engine`);
  assert.ok(Object.keys(hostList.measured.captured).some((run) => run.includes('piper-tts')), 'a captured run installs the engine');
});

test('the host list holds every host the second listener and its package are fetched from, each backed by a measurement', () => {
  const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
  const listener = vendor.sources.find((source) => source.id === 'local-listener');
  const listed = new Map(hostList.hosts.map((entry) => [entry.host, entry]));
  const packageHosts = ['pypi.org', 'files.pythonhosted.org'];
  const releaseRedirectHost = 'release-assets.githubusercontent.com';

  for (const host of new Set([...listener.files.map((file) => new URL(file.url).host), releaseRedirectHost, ...packageHosts])) {
    assert.ok(listed.has(host), `the list lacks ${host}`);
    assert.equal(listed.get(host).evidence, 'verified', host);
  }
  for (const host of packageHosts) assert.match(listed.get(host).observedIn, /vosk/, `${host} was observed while installing the package`);
  assert.ok(Object.keys(hostList.measured.captured).some((run) => run.includes(`vosk==${listener.packageVersion}`)), 'a captured run installs the package at the pinned version');
});

test('the host list holds every host the free Kokoro voice and its runtime are fetched from, each backed by a measurement', () => {
  const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
  const kokoro = vendor.sources.find((source) => source.id === 'kokoro-voice');
  const installer = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'instalar.sh'), 'utf8');
  const onnxruntimeVersion = /^ONNXRUNTIME_VERSION=(\S+)$/m.exec(installer)[1];
  const listed = new Map(hostList.hosts.map((entry) => [entry.host, entry]));
  const runtimeHosts = ['pypi.org', 'files.pythonhosted.org'];
  const releaseRedirectHost = 'release-assets.githubusercontent.com';

  for (const host of new Set([...kokoro.files.map((file) => new URL(file.url).host), releaseRedirectHost, ...runtimeHosts])) {
    assert.ok(listed.has(host), `the list lacks ${host}`);
    assert.equal(listed.get(host).evidence, 'verified', host);
  }
  for (const host of runtimeHosts) assert.match(listed.get(host).observedIn, /onnxruntime/, `${host} was observed while installing the runtime`);
  assert.match(listed.get(releaseRedirectHost).observedIn, /Kokoro/, `${releaseRedirectHost} was observed while downloading the voice`);
  const capturedRuns = Object.keys(hostList.measured.captured);
  assert.ok(capturedRuns.some((run) => run.includes('instalar.sh voz') && run.includes(`onnxruntime==${onnxruntimeVersion}`)), 'a captured run installs the runtime at the pinned version');
  assert.ok(capturedRuns.some((run) => run.includes('instalar.sh voz') && run.includes('kokoro-v1.0.onnx')), 'a captured run downloads the model from the Release');
});

const hostsFixture = ({ hosts, installer, vendorFiles } = {}) => fixture({
  'plugin/estudio/hosts.json': hosts === null ? null : JSON.stringify({ hosts: (hosts ?? ['github.com']).map((host) => ({ host })) }),
  'plugin/estudio/scripts/instalar.sh': installer ?? 'baixa "https://github.com/astral-sh/uv/releases/download/v1/uv.tar.gz" "$TMP/uv"\n',
  'plugin/estudio/vendor.json': JSON.stringify({ sources: [{ id: 'speech-model', files: vendorFiles ?? [{ name: 'model.bin', url: 'https://github.com/o/r/releases/download/t/model.bin' }] }] }),
});

test('a package whose installers and manifest use only listed hosts passes', () => {
  const { code, verdict } = check(hostsFixture());
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('an installer URL whose host the list lacks is rejected', () => {
  assertRejected(hostsFixture({ installer: 'baixa "https://downloads.example.org/tool.tar.gz" "$TMP/tool"\n' }), 'scripts/instalar.sh reaches downloads.example.org, which hosts.json lacks');
});

test('a manifest URL whose host the list lacks is rejected', () => {
  assertRejected(hostsFixture({ vendorFiles: [{ name: 'model.bin', url: 'https://mirror.example.org/model.bin' }] }), 'vendor.json speech-model/model.bin uses mirror.example.org, which hosts.json lacks');
});

test('installers without a host list are rejected', () => {
  assertRejected(hostsFixture({ hosts: null }), 'hosts.json (the host list) is missing');
});

for (const host of ['huggingface.co', 'cdn-lfs.huggingface.co', 'cas-bridge.xethub.hf.co', '*.hf.co']) {
  test(`a host list holding the Hugging Face host ${host} is rejected`, () => {
    assertRejected(hostsFixture({ hosts: ['github.com', host] }), `hosts.json lists the Hugging Face host ${host}`);
  });
}

const serverDeclaration = (changes) => ({ command: '${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node', args: ['${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs'], env: { DEMO_API_KEY: '${user_config.demo_api_key}' }, ...changes });

test('a package without the local MCP server declared is rejected', () => {
  assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ mcpServers: undefined })) }), 'declares no local MCP server');
});

test('a package without a sensitive userConfig key is rejected', () => {
  assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ userConfig: undefined })) }), 'declares no sensitive userConfig key');
});

for (const id of ['demo_api_key', 'demo_token', 'demo_secret', 'demo_password']) {
  test(`a userConfig option "${id}" that is not sensitive is rejected`, () => {
    const userConfig = { demo_api_key: { type: 'string', title: 'Key', description: 'A key.', sensitive: true }, [id === 'demo_api_key' ? 'other_api_key' : id]: { type: 'string', title: 'Other', description: 'Another.' } };
    assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ userConfig })) }), 'looks like a key but is not "sensitive": true');
  });
}

test('a sensitive key that never reaches the local server\'s environment is rejected', () => {
  const mcpServers = { services: serverDeclaration({ env: {} }) };
  assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ mcpServers })) }), 'userConfig "demo_api_key" is never passed to the local server');
});

test('a sensitive key on the local server\'s command line is rejected', () => {
  const mcpServers = { services: serverDeclaration({ args: ['${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs', '--key=${user_config.demo_api_key}'] }) };
  assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ mcpServers })) }), 'passes the key "demo_api_key" on its command line');
});

for (const command of ['sh', 'node', 'powershell']) {
  test(`a local server started through "${command}" instead of the portable Node is rejected`, () => {
    const mcpServers = { services: serverDeclaration({ command }) };
    assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ mcpServers })) }), 'must start with the command "${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node"');
  });
}

for (const [label, args] of [
  ['a file that does not exist', ['${CLAUDE_PLUGIN_ROOT}/mcp/missing.sh']],
  ['a file outside the mcp folder', ['${CLAUDE_PLUGIN_ROOT}/skills/estudio/SKILL.md']],
  ['a path that climbs out of the mcp folder', ['${CLAUDE_PLUGIN_ROOT}/mcp/../skills/estudio/SKILL.md']],
  ['no file of the package at all', ['--version']],
]) {
  test(`a local server that runs ${label} is rejected`, () => {
    const mcpServers = { services: serverDeclaration({ args }) };
    assertRejected(fixture({ [manifestFile]: JSON.stringify(manifestWithServer({ mcpServers })) }), 'must run a file of the package\'s mcp/ folder');
  });
}

for (const [label, file, text] of [
  ['a skill', 'plugin/estudio/skills/estudio/references/keys.md', 'Paste the key into demo_api_key.\n'],
  ['an agent', 'plugin/estudio/agents/helper.md', '---\nname: helper\nmodel: claude-sonnet-5-6\neffort: medium\ntools: Read\ncolor: cyan\n---\nRead $DEMO_API_KEY.\n'],
  ['a script', 'plugin/estudio/scripts/estudio.mjs', 'const key = process.env.DEMO_API_KEY;\n'],
  ['a shell script, in another letter case', 'plugin/estudio/scripts/probe.sh', 'echo "$demo_api_key"\n'],
]) {
  test(`a service key name in ${label} outside the local server is rejected`, () => {
    assertRejected(fixture({ [file]: text }), 'names the service key');
  });
}

test('one key named in both its option id and its environment variable spelling is reported once per file', () => {
  const { verdict } = check(fixture({ 'plugin/estudio/scripts/estudio.mjs': 'const key = process.env.DEMO_API_KEY;\nconst id = "demo_api_key";\n' }));
  assert.equal(verdict.errors.filter((error) => error.includes('names the service key')).length, 1);
});

test('a service key name inside the local server\'s folder, or a longer word that only contains it, passes', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/mcp/server.mjs': 'export const key = process.env.DEMO_API_KEY;\n',
    'plugin/estudio/scripts/estudio.mjs': 'const unrelated = process.env.DEMO_API_KEY_OTHER_THING;\n',
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

for (const [label, rel, text] of [
  ['a reference', 'plugin/estudio/skills/estudio/references/delivery.md', `# Delivery\n\n\`\`\`bash\n"<node>" "node_modules/@remotion/cli/remotion-cli.js" render src/index.ts <slug> "out.mp4" --codec=h264 --crf=17\n\`\`\`\n`],
  ['a table row of a persona', 'plugin/estudio/agents/finalizador.md', `${persona({ name: 'finalizador', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read, Write', color: 'green' })}| The MP4 | \`"out.mp4" --codec=h264 --crf=17\` |\n`],
  ['a script', 'plugin/estudio/scripts/entregar.sh', '#!/bin/sh\nremotion render src/index.ts Main out.mp4 --codec=h264 --crf 17\n'],
]) {
  test(`a delivery render instruction in ${label} that passes --crf is rejected`, () => {
    assertRejected(fixture({ [rel]: text }), 'passes "--crf" to a render');
  });
}

const RENDER_FLAGS = ['--hardware-acceleration=disable', '--concurrency=3', '--video-bitrate=8M', '--rspack'];

for (const flag of RENDER_FLAGS) {
  for (const [label, rel, text] of [
    ['a reference', 'plugin/estudio/skills/estudio/references/delivery.md', `# Delivery\n\n\`\`\`bash\n"<node>" "node_modules/@remotion/cli/remotion-cli.js" render src/index.ts <slug> "out.mp4" --codec=h264 ${flag}\n\`\`\`\n`],
    ['a skill', 'plugin/estudio/skills/plano/SKILL.md', skill('plano', 'user-invocable: false\n').replace('Body', `Render with ${flag} on a small computer.`)],
    ['a table row of a persona', 'plugin/estudio/agents/finalizador.md', `${persona({ name: 'finalizador', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read', color: 'green' })}| The MP4 | \`"out.mp4" --codec=h264 ${flag}\` |\n`],
  ]) {
    test(`${label} that spells ${flag} is rejected: the flags come from the answered render commands`, () => {
      assertRejected(fixture({ [rel]: text }), `spells "${flag.split('=')[0]}"`);
    });
  }
}

test('a persona that names a render option in words, or a bare flag without the dashes, passes', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/agents/finalizador.md': `${persona({ name: 'finalizador', model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read', color: 'green' })}Run each command that comandos-de-render answers; the video bitrate and the concurrency are its own.\n`,
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a script of the package may spell the render flags: it is where the answered commands are built', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/scripts/lib/render-comandos.mjs': `export const flags = ${JSON.stringify(RENDER_FLAGS)};\n`,
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

const serverHostsFixture = ({ source, hosts }) => fixture({
  'plugin/estudio/mcp/server.mjs': source,
  'plugin/estudio/hosts.json': hosts === null ? null : JSON.stringify({ hosts: hosts.map((host) => ({ host })) }),
});

test('a service host the local server reaches and the host list holds passes, a templated one needs its wildcard entry', () => {
  const { verdict } = check(serverHostsFixture({
    source: 'export const a = "https://api.demo.example/v1";\nexport const b = (region) => `https://${region}.speech.demo.example`;\n',
    hosts: ['api.demo.example', '*.speech.demo.example'],
  }));
  assert.deepEqual(verdict.errors, []);
});

test('a service host the local server reaches and the host list lacks is rejected', () => {
  assertRejected(
    serverHostsFixture({ source: 'export const a = "https://api.demo.example/v1";\n', hosts: ['github.com'] }),
    'mcp/server.mjs reaches api.demo.example, which hosts.json lacks',
  );
});

test('a templated service host without its wildcard entry is rejected', () => {
  assertRejected(
    serverHostsFixture({ source: 'export const b = (region) => `https://${region}.speech.demo.example`;\n', hosts: ['eastus.speech.demo.example'] }),
    'reaches *.speech.demo.example, which hosts.json lacks',
  );
});

test('a local server that reaches the network without any host list is rejected', () => {
  assertRejected(
    serverHostsFixture({ source: 'export const a = "https://api.demo.example/v1";\n', hosts: null }),
    'the local server reaches the network but hosts.json (the host list) is missing',
  );
});

const shippedManifest = JSON.parse(fs.readFileSync(path.join(repoRoot, manifestFile), 'utf8'));

test('the shipped manifest declares every service key as sensitive and hands it to the local server through its environment only', () => {
  const keys = {
    gemini_api_key: 'GEMINI_API_KEY',
    google_tts_api_key: 'GOOGLE_TTS_API_KEY',
    azure_speech_key: 'AZURE_SPEECH_KEY',
    elevenlabs_api_key: 'ELEVENLABS_API_KEY',
  };
  const server = shippedManifest.mcpServers.services;
  for (const [id, variable] of Object.entries(keys)) {
    assert.equal(shippedManifest.userConfig[id].sensitive, true, `${id} is sensitive`);
    assert.equal(server.env[variable], `\${user_config.${id}}`, `${variable} carries ${id}`);
  }
  assert.notEqual(shippedManifest.userConfig.azure_speech_region.sensitive, true);
  assert.equal(server.env.AZURE_SPEECH_REGION, '${user_config.azure_speech_region}');
  assert.equal(server.command, '${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node');
  assert.deepEqual(server.args, ['${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs']);
  assert.ok(!JSON.stringify([server.command, server.args]).includes('user_config'));
});

test('the host list holds every service host the local server reaches, each backed by a measurement', () => {
  const listed = new Map(hostList.hosts.map((entry) => [entry.host, entry]));
  for (const host of ['generativelanguage.googleapis.com', 'texttospeech.googleapis.com', '*.tts.speech.microsoft.com', 'api.elevenlabs.io']) {
    assert.ok(listed.has(host), `the list lacks ${host}`);
    assert.equal(listed.get(host).evidence, 'verified');
  }
});

test('the host list holds the hosts a reference video is downloaded from, each backed by a measurement', () => {
  const listed = new Map(hostList.hosts.map((entry) => [entry.host, entry]));
  for (const host of ['www.youtube.com', '*.googlevideo.com']) {
    assert.ok(listed.has(host), `the list lacks ${host}`);
    assert.equal(listed.get(host).evidence, 'verified');
    assert.ok(listed.get(host).observedIn.includes('yt-dlp'), `${host} was observed in a yt-dlp run`);
  }
});

const shippedMediaSources = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'fontes-de-midia.json'), 'utf8'));

test('the media sources list names every free-licence and archive source of the spec', () => {
  assert.deepEqual(
    shippedMediaSources.fontes.map((source) => source.id),
    ['pexels', 'pixabay', 'nasa', 'wikimedia-commons', 'internet-archive', 'smithsonian', 'the-met', 'esa-eso', 'natural-earth'],
  );
  for (const [need, order] of Object.entries(shippedMediaSources.busca)) {
    assert.ok(order.every((id) => shippedMediaSources.fontes.some((source) => source.id === id)), `${need} names a source that is not listed`);
  }
});

test('the host list holds every host a media source is fetched from, each backed by a measurement', () => {
  const listed = new Map(hostList.hosts.map((entry) => [entry.host, entry]));
  const hosts = [...shippedMediaSources.fontes.flatMap((source) => source.hosts), new URL(shippedMediaSources.musica.busca).hostname];
  assert.ok(hosts.length >= 18);
  for (const host of hosts) {
    assert.ok(listed.has(host), `the list lacks ${host}`);
    assert.equal(listed.get(host).evidence, 'verified', `${host} is backed by a measurement`);
    assert.ok(listed.get(host).observedIn.trim() !== '', `${host} says where it was observed`);
  }
});

const mediaSourcesFixture = ({ catalogue, hosts }) => fixture({
  'plugin/estudio/fontes-de-midia.json': JSON.stringify(catalogue),
  'plugin/estudio/hosts.json': hosts === null ? null : JSON.stringify({ hosts: hosts.map((host) => ({ host })) }),
});

const demoCatalogue = (changes = {}) => ({
  schemaVersion: 1,
  fontes: [{ id: 'demo', nome: 'Demo', hosts: ['api.demo.example', '*.cdn.demo.example'] }],
  licencasPermitidas: ['CC0-1.0', 'CC-BY-4.0'],
  busca: { 'b-roll': ['demo'] },
  musica: { busca: 'https://music.demo.example/search/{termo}/', humores: { tenso: 'tense' } },
  ...changes,
});

test('a media source whose hosts, and a music search page whose host, the host list holds passes', () => {
  const { code, verdict } = check(mediaSourcesFixture({ catalogue: demoCatalogue(), hosts: ['api.demo.example', '*.cdn.demo.example', 'music.demo.example'] }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a media source host the host list lacks is rejected', () => {
  assertRejected(
    mediaSourcesFixture({ catalogue: demoCatalogue(), hosts: ['api.demo.example', 'music.demo.example'] }),
    'fontes-de-midia.json: demo reaches *.cdn.demo.example, which hosts.json lacks',
  );
});

const PAGE_HOSTS_OF_THE_CATALOGUE = [
  ['nasa', 'images.nasa.gov'],
  ['pexels', 'www.pexels.com'],
  ['the-met', 'www.metmuseum.org'],
  ['smithsonian', '*.si.edu'],
];

test('the page host of each source that keeps its asset pages off its API and file hosts is in the catalogue, and the structure check rejects a host list that lacks it', () => {
  const everyHost = [...shippedMediaSources.fontes.flatMap((source) => source.hosts), new URL(shippedMediaSources.musica.busca).hostname];
  for (const [id, host] of PAGE_HOSTS_OF_THE_CATALOGUE) {
    assert.ok(shippedMediaSources.fontes.find((source) => source.id === id).hosts.includes(host), `${id} holds ${host}`);
    assertRejected(
      mediaSourcesFixture({ catalogue: shippedMediaSources, hosts: everyHost.filter((listed) => listed !== host) }),
      `fontes-de-midia.json: ${id} reaches ${host}, which hosts.json lacks`,
    );
  }
  const { code, verdict } = check(mediaSourcesFixture({ catalogue: shippedMediaSources, hosts: everyHost }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a music search page whose host the host list lacks is rejected', () => {
  assertRejected(
    mediaSourcesFixture({ catalogue: demoCatalogue(), hosts: ['api.demo.example', '*.cdn.demo.example'] }),
    'fontes-de-midia.json: musica.busca reaches music.demo.example, which hosts.json lacks',
  );
});

test('media sources without any host list are rejected', () => {
  assertRejected(
    mediaSourcesFixture({ catalogue: demoCatalogue(), hosts: null }),
    'the media sources are fetched from the network but hosts.json (the host list) is missing',
  );
});

test('a search order that names a source the list does not hold, a source without hosts and a repeated source id are rejected', () => {
  const hosts = ['api.demo.example', '*.cdn.demo.example', 'music.demo.example'];
  assertRejected(mediaSourcesFixture({ catalogue: demoCatalogue({ busca: { 'b-roll': ['demo', 'ausente'] } }), hosts }), 'busca b-roll names ausente, which is not a source');
  assertRejected(mediaSourcesFixture({ catalogue: demoCatalogue({ fontes: [{ id: 'demo', nome: 'Demo', hosts: [] }] }), hosts }), 'source demo lists no host');
  const twice = demoCatalogue({ fontes: [{ id: 'demo', hosts: ['api.demo.example'] }, { id: 'demo', hosts: ['api.demo.example'] }] });
  assertRejected(mediaSourcesFixture({ catalogue: twice, hosts }), 'every source needs an id of its own');
});

test('a media catalogue without a list of allowed licences, with an empty one, a blank licence or a repeated licence is rejected', () => {
  const hosts = ['api.demo.example', '*.cdn.demo.example', 'music.demo.example'];
  const { licencasPermitidas: _kept, ...semLista } = demoCatalogue();
  const message = 'fontes-de-midia.json: licencasPermitidas must list the allowed licences, each in one line, none twice';
  assertRejected(mediaSourcesFixture({ catalogue: semLista, hosts }), message);
  assertRejected(mediaSourcesFixture({ catalogue: demoCatalogue({ licencasPermitidas: [] }), hosts }), message);
  assertRejected(mediaSourcesFixture({ catalogue: demoCatalogue({ licencasPermitidas: ['CC0-1.0', ' '] }), hosts }), message);
  assertRejected(mediaSourcesFixture({ catalogue: demoCatalogue({ licencasPermitidas: ['CC0-1.0', 'CC0-1.0'] }), hosts }), message);
});

test('the shipped media catalogue lists its allowed licences', () => {
  assert.ok(Array.isArray(shippedMediaSources.licencasPermitidas));
  assert.ok(shippedMediaSources.licencasPermitidas.length > 0);
});

test('an ffmpeg encode that sets -crf with a single dash is not a Remotion render and passes', () => {
  const { code, verdict } = check(fixture({
    'plugin/estudio/scripts/lib/encode.mjs': "export const args = ['-c:v', 'libx264', '-crf', '18'];\n",
  }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

const TEMPLATE_PACKAGE = 'plugin/estudio/template/package.json';
const LICENSING_PAGE = 'https://www.remotion.dev/docs/license/pricing';
const templatePackage = (description) => JSON.stringify({ name: 'estudio', version: '1.0.0', description });

test('a template package that says it is built with Remotion and links the licensing page passes', () => {
  const { code, verdict } = check(fixture({ [TEMPLATE_PACKAGE]: templatePackage(`Video studio. Built with Remotion, licensing: ${LICENSING_PAGE}`) }));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a template package that does not say it is built with Remotion is rejected', () => {
  assertRejected(fixture({ [TEMPLATE_PACKAGE]: templatePackage(`Video studio. Licensing: ${LICENSING_PAGE}`) }), 'template/package.json lacks the Remotion attribution');
});

test('a template package that names Remotion without the licensing page link is rejected', () => {
  assertRejected(fixture({ [TEMPLATE_PACKAGE]: templatePackage('Video studio. Built with Remotion.') }), 'template/package.json lacks the Remotion attribution');
});

test('every skill that talks to her keeps her language when a persona report or a background task wakes it in English', () => {
  const skillsDir = path.join(repoRoot, 'plugin', 'estudio', 'skills');
  for (const name of fs.readdirSync(skillsDir)) {
    const text = fs.readFileSync(path.join(skillsDir, name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
    if (!text.includes('(pt-BR)**')) continue;
    assert.match(text, /Her language is the language of her own messages: the personas' reports, background-task notices and command output are in English and never change it/, `skills/${name}/SKILL.md`);
  }
});

test('the Diretor points her only to files inside her Estúdio, never to a temporary folder', () => {
  for (const name of ['estudio', 'edicao', 'plano']) {
    const text = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
    assert.match(text, /Every file you point her to lives in her Estúdio: a still or frame you made to show her is saved first in the Vídeo's folder/, `skills/${name}/SKILL.md`);
  }
});

const REPORTER_EVENTS = ['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'Notification', 'Stop', 'Interrupt'];
const REPORTER_FILE = 'plugin/estudio/hooks/painel-reporter.mjs';
const REPORTER_COMMAND = 'set -- `# <#` ; exec "${CLAUDE_PLUGIN_ROOT}/hooks/painel-reporter.mjs" ; #> ; exit 0';

function hooksFile(overrides = {}) {
  const hooks = Object.fromEntries(REPORTER_EVENTS.map((event) => [event, [{ hooks: [{ type: 'command', command: REPORTER_COMMAND, async: true, timeout: 30 }] }]]));
  return JSON.stringify({ hooks: { ...hooks, ...overrides } });
}

const withReporter = (hooks) => ({ [REPORTER_FILE]: 'export {};\n', 'plugin/estudio/hooks/hooks.json': hooks });

test('the shipped hooks.json runs the Painel reporter in the background on every event the Painel needs', () => {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'hooks', 'hooks.json'), 'utf8'));
  for (const event of REPORTER_EVENTS) {
    const reporting = hooks[event].flatMap((group) => group.hooks).filter((hook) => hook.command.includes('hooks/painel-reporter.mjs'));
    assert.equal(reporting.length, 1, event);
    assert.equal(reporting[0].async, true, event);
  }
});

test('a package whose hooks.json runs its reporter in the background on every event passes', () => {
  const { code, verdict } = check(fixture(withReporter(hooksFile())));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a reporter hook that is not asynchronous is rejected, since the session would wait for every tool call', () => {
  const blocking = [{ hooks: [{ type: 'command', command: REPORTER_COMMAND, timeout: 30 }] }];
  assertRejected(fixture(withReporter(hooksFile({ PostToolUse: blocking }))), 'hooks.json: PostToolUse runs the Painel reporter without "async": true');
});

test('a package with the reporter that leaves one of its events out is rejected', () => {
  const { Interrupt, ...without } = JSON.parse(hooksFile()).hooks;
  assertRejected(fixture(withReporter(JSON.stringify({ hooks: without }))), 'hooks.json does not run the Painel reporter on "Interrupt"');
});

test('a hook that runs a file the package does not have is rejected', () => {
  const missing = [{ hooks: [{ type: 'command', command: 'exec "${CLAUDE_PLUGIN_ROOT}/hooks/ausente.mjs"' }] }];
  assertRejected(fixture({ 'plugin/estudio/hooks/hooks.json': JSON.stringify({ hooks: { Stop: missing } }) }), 'hooks.json: Stop runs hooks/ausente.mjs, which the package does not have');
});

test('a hooks.json that names an event the Painel reporter does not read is rejected', () => {
  const lost = [{ hooks: [{ type: 'command', command: 'exit 0' }] }];
  assertRejected(fixture({ 'plugin/estudio/hooks/hooks.json': JSON.stringify({ hooks: { Eclipse: lost } }) }), 'hooks.json: declares the event "Eclipse", which the Painel reporter does not read: add it to REPORTED_HOOK_EVENTS in plugin/estudio/scripts/lib/painel-registro.mjs, or remove it from hooks.json');
});

const CAST_PERSONAS = ['social-media', 'verificador-de-fatos', 'pesquisador-de-arquivo', 'critico-de-roteiro', 'critico-do-espectador', 'estrategista-de-embalagem', 'analista-do-canal', 'animador-3d', 'critico-de-3d', 'autor-de-ficcao', 'compositor', 'critico-de-ficcao'];
const ART_COMMIT = '746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc';
const THIRD_PARTY_FILE = 'plugin/estudio/THIRD_PARTY.md';
const VENDOR_FILE = 'plugin/estudio/vendor.json';
const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');
const blankSheet = encodePng({ width: 128, height: 96, data: new Uint8Array(128 * 96 * 4) });
const blankRoom = encodePng({ width: 32, height: 32, data: new Uint8Array(32 * 32 * 4) });

function paintedPackage(change = {}) {
  const castEntry = { name: 'Nome', area: 'pesquisa', look: { body: 'flat' } };
  const cast = {
    areas: { direcao: { name: 'Direção' }, pesquisa: { name: 'Pesquisa' } },
    diretor: { ...castEntry, area: 'direcao' },
    ajudante: { ...castEntry, area: 'direcao' },
    personas: Object.fromEntries(CAST_PERSONAS.map((id) => [id, { ...castEntry }])),
  };
  change.cast?.(cast);
  const images = new Map([['sala.png', blankRoom]]);
  for (const id of ['diretor', 'ajudante', ...CAST_PERSONAS]) images.set(`personagens/${id}.png`, blankSheet);
  change.images?.(images);
  const record = {
    origem: { commit: ART_COMMIT, inputsSha256: 'a'.repeat(64) },
    arquivos: Object.fromEntries([...images].map(([name, bytes]) => [name, sha256Of(bytes)])),
  };
  change.record?.(record);
  const vendor = { sources: [{ id: 'painel-art', sha: ART_COMMIT, license: 'MIT AND CC0-1.0', mode: 'composed', files: [] }] };
  change.vendor?.(vendor);
  const notice = change.thirdParty ? change.thirdParty(THIRD_PARTY_TEXT) : THIRD_PARTY_TEXT;
  const files = {
    'plugin/estudio/painel/elenco.json': JSON.stringify(cast),
    'plugin/estudio/painel/arte/arte.json': JSON.stringify(record),
    [VENDOR_FILE]: JSON.stringify(vendor),
    [THIRD_PARTY_FILE]: notice,
  };
  for (const [name, bytes] of images) files[`plugin/estudio/painel/arte/${name}`] = bytes;
  return files;
}

const THIRD_PARTY_TEXT = `# Third-party material\n\npixel-agents at ${ART_COMMIT}, MIT, Copyright (c) 2026 Pablo De Lucca; its characters are based on JIK-A-4's MetroCity pack, CC0 1.0.\n`;

test('a package whose Painel table ties every persona, the Diretor and the helper to a name, an area and a look, with an image and a credit for each, passes', () => {
  const { code, verdict } = check(fixture(paintedPackage()));
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a persona the Painel table leaves out is rejected, so a new persona is never invisible', () => {
  assertRejected(fixture(paintedPackage({ cast: (cast) => { delete cast.personas['social-media']; } })), 'painel/elenco.json has no entry for the persona "social-media"');
});

test('a Painel table entry with no persona behind it is rejected', () => {
  assertRejected(fixture(paintedPackage({ cast: (cast) => { cast.personas.fantasma = { name: 'Fantasma', area: 'pesquisa', look: { body: 'flat' } }; } })), 'painel/elenco.json lists "fantasma", which is no persona of the package');
});

test('a Painel table without the Diretor or without the helper is rejected', () => {
  assertRejected(fixture(paintedPackage({ cast: (cast) => { delete cast.diretor; } })), 'painel/elenco.json has no entry for "diretor"');
  assertRejected(fixture(paintedPackage({ cast: (cast) => { delete cast.ajudante; } })), 'painel/elenco.json has no entry for "ajudante"');
});

test('a Painel table entry without a name, an area of the table or a look is rejected', () => {
  assertRejected(fixture(paintedPackage({ cast: (cast) => { cast.personas['social-media'].name = ''; } })), 'painel/elenco.json: "social-media" needs a name');
  assertRejected(fixture(paintedPackage({ cast: (cast) => { cast.personas['social-media'].area = 'cozinha'; } })), 'painel/elenco.json: "social-media" is in the area "cozinha", which the table does not define');
  assertRejected(fixture(paintedPackage({ cast: (cast) => { delete cast.personas['social-media'].look; } })), 'painel/elenco.json: "social-media" needs a look');
});

test('a Painel folder without its table is rejected', () => {
  assertRejected(fixture({ 'plugin/estudio/painel/servidor.mjs': 'export {};\n' }), 'painel/elenco.json is missing');
});

test('a character with no image is rejected', () => {
  assertRejected(fixture(paintedPackage({ images: (images) => images.delete('personagens/social-media.png') })), 'painel/arte/personagens/social-media.png is missing');
});

test('an image the art record does not list is rejected, since art with no credit cannot hide in the package', () => {
  assertRejected(fixture(paintedPackage({ images: (images) => images.set('personagens/extra.png', blankSheet), record: (record) => { delete record.arquivos['personagens/extra.png']; } })), 'painel/arte/personagens/extra.png is not listed in arte.json');
});

test('an image that no longer matches the sha256 its art record keeps is rejected', () => {
  assertRejected(fixture(paintedPackage({ record: (record) => { record.arquivos['sala.png'] = 'b'.repeat(64); } })), 'painel/arte/sala.png does not match the sha256 arte.json keeps');
});

test('art whose source the third-party material does not record is rejected', () => {
  assertRejected(fixture(paintedPackage({ vendor: (vendor) => { vendor.sources = []; } })), 'vendor.json has no painel-art source for the Painel art');
  assertRejected(fixture(paintedPackage({ vendor: (vendor) => { vendor.sources[0].sha = 'c'.repeat(40); } })), 'vendor.json painel-art pins a commit other than the one arte.json records');
});

test('art whose third-party notice leaves out the commit or either licence holder is rejected', () => {
  assertRejected(fixture(paintedPackage({ thirdParty: (text) => text.replace(ART_COMMIT, 'unknown') })), 'THIRD_PARTY.md does not name the pixel-agents commit');
  assertRejected(fixture(paintedPackage({ thirdParty: (text) => text.replace('Pablo De Lucca', 'someone') })), 'THIRD_PARTY.md does not credit Pablo De Lucca');
  assertRejected(fixture(paintedPackage({ thirdParty: (text) => text.replace('MetroCity', 'a pack') })), 'THIRD_PARTY.md does not credit the MetroCity pack of JIK-A-4');
});

test('the shipped package carries the table, an image for every persona, and the credit of its art', () => {
  const root = path.join(repoRoot, 'plugin', 'estudio');
  const cast = JSON.parse(fs.readFileSync(path.join(root, 'painel', 'elenco.json'), 'utf8'));
  const agents = fs.readdirSync(path.join(root, 'agents')).map((file) => file.replace(/\.md$/, '')).sort();
  assert.deepEqual(Object.keys(cast.personas).sort(), agents);
  for (const id of ['diretor', 'ajudante', ...agents]) assert.ok(fs.existsSync(path.join(root, 'painel', 'arte', 'personagens', `${id}.png`)), id);
});
