import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  addVideo, answerBriefing, answerChannel, briefingOf, canalAprovado, canalNarrado, cleanup, cli, errorMessages, estudio,
  KOKORO_KIT_VOICE, PIPER_KIT_VOICE, PIPER_VOICE_REPORTED, kitFile, projetoDir, readKit, repoRoot, run, runWithEnv, writeKit,
} from './support/narrado.mjs';
import { TIPOS } from '../plugin/estudio/scripts/lib/perspectiva.mjs';

const onAMac = { NODE_OPTIONS: `--import ${JSON.stringify(path.join(repoRoot, 'tests', 'support', 'pretend-mac.mjs'))}` };

after(cleanup);

test('a Narrado Projeto is created with a Kit holding its channel block, a music folder and the Narrado interview', () => {
  const dir = estudio();
  const { code, out } = run('novo-projeto', dir, 'Minutos Finais', 'narrado');
  assert.equal(code, 0);
  assert.deepEqual(out, { created: true, projeto: 'Minutos Finais', tipo: 'narrado', path: 'projetos/Minutos Finais' });

  const kit = readKit(dir, 'Minutos Finais');
  assert.equal(kit.formato, '16:9');
  assert.deepEqual(kit.entregaveis.formatos, ['16:9', '9:16']);
  assert.deepEqual(kit.plataformas, ['shorts']);
  assert.equal(kit.musica.politica, 'arquivo-dela');
  assert.deepEqual(kit.canal, {
    nicho: '',
    subnicho: '',
    idioma: 'pt-BR',
    cadencia: { videosPorSemana: null, horario: '' },
    template: {
      duracaoMin: null,
      palavrasPorMinuto: null,
      aberturaSeg: null,
      teseSeg: null,
      rehookMin: null,
      arco: [],
      planosPorMinuto: null,
      mixDeAtivos: [],
      loudnessLufs: null,
      formulaDoTitulo: '',
    },
    voz: { provedor: null, voz: null, estilo: '' },
    visual: { receita: 'C', estilo: '', ancoras: [], tom: 'claro' },
    pastaDeMusica: 'musica',
    custo: { porVideo: null, porMes: null },
    segundaOpiniaoGemini: false,
  });
  assert.ok(fs.statSync(path.join(projetoDir(dir, 'Minutos Finais'), 'musica')).isDirectory());

  const briefing = briefingOf(dir, 'Minutos Finais');
  assert.match(briefing, /^---\nnome: "Minutos Finais"\ntipo: narrado\n/);
  assert.deepEqual([...briefing.matchAll(/^## (.+)$/gm)].map((m) => m[1]), [
    'Nicho e idioma', 'Público', 'Tom de voz', 'Referências', 'Cadência', 'Receita visual e estilo', 'Animações',
    'Ritmo', 'Legendas', 'Cores', 'Som', 'Música', 'Entregáveis', 'Custos e segunda opinião',
  ]);

  const state = run('estado', dir).out;
  assert.deepEqual(state.errors, []);
  assert.equal(state.projetos[0].tipo, 'narrado');
  assert.equal(state.projetos[0].kit, 'aguardando-aprovacao');
  assert.deepEqual(state.nextStep, { action: 'concluir-projeto', projeto: 'Minutos Finais' });
});

test('a Projeto created without a kind, or as gravado, is a Gravado Projeto with no channel block', () => {
  const dir = estudio();
  assert.deepEqual(run('novo-projeto', dir, 'Minha Empresa').out,
    { created: true, projeto: 'Minha Empresa', tipo: 'gravado', path: 'projetos/Minha Empresa' });
  assert.equal(run('novo-projeto', dir, 'Pessoal', 'gravado').out.tipo, 'gravado');

  for (const nome of ['Minha Empresa', 'Pessoal']) {
    const kit = readKit(dir, nome);
    assert.equal('canal' in kit, false);
    assert.equal(kit.formato, '9:16');
    assert.equal(fs.existsSync(path.join(projetoDir(dir, nome), 'musica')), false);
    assert.match(briefingOf(dir, nome), /^---\nnome: "[^"]+"\ntipo: gravado\n/);
    assert.equal((briefingOf(dir, nome).match(/^## /gm) ?? []).length, 16);
  }
  const state = run('estado', dir).out;
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.projetos.map((p) => [p.id, p.tipo]), [['Minha Empresa', 'gravado'], ['Pessoal', 'gravado']]);
});

test('a kind the studio does not know is refused and creates nothing', () => {
  const dir = estudio();
  const { code, out } = run('novo-projeto', dir, 'Canal', 'faceless');
  assert.equal(code, 0);
  assert.deepEqual(out, { created: false, reason: 'invalid-tipo', message: `must be one of: ${TIPOS.join(', ')}` });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'projetos')), []);
});

test('a Projeto from before kinds existed reads as Gravado with no migration', () => {
  const dir = path.join(repoRoot, 'tests', 'fixtures', 'estudios', 'valido');
  const { out } = run('estado', dir);
  assert.deepEqual(out.projetos.map((p) => [p.id, p.tipo]), [['Minha Empresa', 'gravado'], ['Pessoal', 'gravado']]);
  assert.deepEqual(out.errors, []);
  assert.equal(/^tipo:/m.test(fs.readFileSync(path.join(dir, 'projetos', 'Pessoal', 'projeto.md'), 'utf8')), false);
});

test('a kind written in the briefing that is not a known kind is reported, and the Projeto kind stays unknown', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Canal', 'narrado');
  const file = path.join(projetoDir(dir, 'Canal'), 'projeto.md');
  fs.writeFileSync(file, briefingOf(dir, 'Canal').replace('tipo: narrado', 'tipo: faceless'));

  const { out } = run('estado', dir);
  assert.deepEqual(out.errors, [{ file: 'projetos/Canal/projeto.md', message: `tipo "faceless" must be one of: ${TIPOS.join(', ')}` }]);
  assert.equal(out.projetos[0].tipo, null);
  assert.deepEqual(out.nextStep, { action: 'corrigir-erros' });

  addVideo(dir, 'Canal', 'O voo', 'Roteiro');
  const { reason, message } = run('plano', dir, 'Canal', 'O voo').out;
  assert.equal(reason, 'invalid-tipo');
  assert.equal(message, `the tipo in the projeto.md of Canal must be one of: ${TIPOS.join(', ')}`);
});

test('an interrupted Narrado Projeto resumes as Narrado from its briefing, and a different kind is refused', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Canal', 'narrado');
  fs.rmSync(path.join(projetoDir(dir, 'Canal'), 'kit.json'));
  fs.rmSync(path.join(projetoDir(dir, 'Canal'), 'musica'), { recursive: true });

  assert.deepEqual(run('novo-projeto', dir, 'Canal', 'gravado').out,
    { created: false, reason: 'tipo-differs', projeto: 'Canal', tipo: 'narrado' });
  assert.equal(fs.existsSync(kitFile(dir, 'Canal')), false);

  const { out } = run('novo-projeto', dir, 'Canal');
  assert.deepEqual(out, { created: true, resumed: true, projeto: 'Canal', tipo: 'narrado', path: 'projetos/Canal' });
  assert.equal(readKit(dir, 'Canal').canal.idioma, 'pt-BR');
  assert.ok(fs.statSync(path.join(projetoDir(dir, 'Canal'), 'musica')).isDirectory());
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('an existing Projeto is left alone when novo-projeto names it again', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Canal', 'narrado');
  assert.deepEqual(run('novo-projeto', dir, 'Canal', 'narrado').out, { created: false, reason: 'already-exists', projeto: 'Canal' });
  assert.deepEqual(run('novo-projeto', dir, 'Canal').out, { created: false, reason: 'already-exists', projeto: 'Canal' });
});

test('novo-projeto accepts at most the Projeto name and its kind', () => {
  const r = spawnSync(process.execPath, [cli, 'novo-projeto', estudio(), 'Canal', 'narrado', 'extra'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).error, /novo-projeto "<folder>" "<projeto>" \["<tipo>"\]/);
});

test('the Kit approval Gate holds a Narrado Projeto whose niche or sub-niche is still unanswered', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Canal', 'narrado');
  answerBriefing(dir, 'Canal');

  const { out } = run('aprovar-kit', dir, 'Canal');
  assert.equal(out.approved, false);
  assert.equal(out.reason, 'invalid');
  assert.deepEqual(out.errors, [
    'kit.json: canal.nicho must be answered in the interview',
    'kit.json: canal.subnicho must be answered in the interview',
  ]);
  assert.equal(readKit(dir, 'Canal').aprovadoEm, null);

  answerChannel(dir, 'Canal');
  assert.equal(run('aprovar-kit', dir, 'Canal').out.approved, true);
  const state = run('estado', dir).out;
  assert.equal(state.projetos[0].kit, 'ok');
  assert.deepEqual(state.nextStep, { action: 'novo-video' });
});

test('a complete channel block is a valid Kit and keeps every answer the interview wrote', () => {
  const dir = canalNarrado();
  fs.mkdirSync(path.join(projetoDir(dir, 'Minutos Finais'), 'kit'), { recursive: true });
  fs.writeFileSync(path.join(projetoDir(dir, 'Minutos Finais'), 'kit', 'ancora.png'), 'bytes');
  answerChannel(dir, 'Minutos Finais', {
    idioma: 'pt-BR',
    cadencia: { videosPorSemana: 1, horario: 'sábado, 18h' },
    template: {
      duracaoMin: 27,
      palavrasPorMinuto: 115,
      aberturaSeg: 70,
      teseSeg: 75,
      rehookMin: 5,
      arco: ['abertura', 'lugar vivo', 'avisos', 'linha do tempo', 'micro-histórias', 'mecanismo', 'consequências', 'reviravolta', 'hoje', 'fecho em eco'],
      planosPorMinuto: 9,
      mixDeAtivos: [{ ativo: 'clipes de IA', parte: 0.4 }, { ativo: 'fotos de arquivo e mapas', parte: 0.3 }, { ativo: 'cartões de texto', parte: 0.15 }, { ativo: 'stock', parte: 0.15 }],
      loudnessLufs: -15.5,
      formulaDoTitulo: 'A TRAGÉDIA DE <LUGAR>: <consequência>',
    },
    voz: { provedor: 'azure-speech', voz: 'pt-BR-AntonioNeural', estilo: 'grave, pausado' },
    visual: { receita: 'C', estilo: 'fotografia de arquivo em sépia, granulada', ancoras: ['kit/ancora.png'] },
    custo: { porVideo: 20, porMes: 80 },
    segundaOpiniaoGemini: true,
  });

  assert.deepEqual(errorMessages(dir), []);
  const approved = run('aprovar-kit', dir, 'Minutos Finais').out;
  assert.equal(approved.approved, true);
  const { canal } = readKit(dir, 'Minutos Finais');
  assert.equal(canal.template.loudnessLufs, -15.5);
  assert.equal(canal.voz.voz, 'pt-BR-AntonioNeural');
  assert.equal(canal.segundaOpiniaoGemini, true);
});

test('estado refuses each invalid channel field with the field and what it must be', () => {
  const dir = canalNarrado();
  const kit = readKit(dir, 'Minutos Finais');
  Object.assign(kit.canal, {
    nicho: 42,
    idioma: 'português do brasil',
    cadencia: { videosPorSemana: 0, horario: 7 },
    pastaDeMusica: '../fora',
    custo: { porVideo: -1, porMes: 'muito' },
    segundaOpiniaoGemini: 'sim',
  });
  Object.assign(kit.canal.template, {
    duracaoMin: 0,
    palavrasPorMinuto: '115',
    arco: 'cinco atos',
    mixDeAtivos: [{ ativo: 'stock', parte: 0.3 }, { ativo: 'stock', parte: 1.5 }],
    loudnessLufs: 15,
    formulaDoTitulo: null,
  });
  Object.assign(kit.canal.voz, { provedor: '', voz: 7 });
  Object.assign(kit.canal.visual, { receita: 'Z', ancoras: ['kit/falta.png'] });
  writeKit(dir, 'Minutos Finais', kit);

  assert.deepEqual(errorMessages(dir), [
    'canal.nicho must be text',
    'canal.idioma must be a language code like "pt-BR"',
    'canal.cadencia.videosPorSemana must be a number above 0, or null',
    'canal.cadencia.horario must be text',
    'canal.template.duracaoMin must be a number above 0, or null',
    'canal.template.palavrasPorMinuto must be a number above 0, or null',
    'canal.template.arco must be a list',
    'canal.template.mixDeAtivos[1].parte must be a share from 0 to 1',
    'canal.template.mixDeAtivos must not repeat an asset kind',
    'canal.template.mixDeAtivos must add up to 1',
    'canal.template.loudnessLufs must be a loudness in LUFS from -40 to 0, or null',
    'canal.template.formulaDoTitulo must be text',
    'canal.voz.provedor must be one of: google-tts, azure-speech, elevenlabs, gemini, kokoro, or null',
    'canal.voz.voz must be the name of a voice, or null',
    'canal.visual.receita must be one of: A, B, C',
    'canal.visual.ancoras[0] file not found: kit/falta.png',
    'canal.pastaDeMusica must be a folder inside the Projeto, like "musica"',
    'canal.custo.porVideo must be an amount in dollars (0 or more), or null',
    'canal.custo.porMes must be an amount in dollars (0 or more), or null',
    'canal.segundaOpiniaoGemini must be true or false',
  ]);
  assert.deepEqual(run('estado', dir).out.nextStep, { action: 'corrigir-erros' });
});

test('the monthly cost ceiling cannot be below the ceiling of one Vídeo', () => {
  const dir = canalNarrado();
  answerChannel(dir, 'Minutos Finais', { custo: { porVideo: 20, porMes: 10 } });
  assert.deepEqual(errorMessages(dir), ['canal.custo.porMes must not be below canal.custo.porVideo']);
  answerChannel(dir, 'Minutos Finais', { custo: { porVideo: 20, porMes: 20 } });
  assert.deepEqual(errorMessages(dir), []);
});

test('a music folder that does not exist is refused, and a Narrado Kit without its channel block is refused', () => {
  const dir = canalNarrado();
  answerChannel(dir, 'Minutos Finais', { pastaDeMusica: 'faixas' });
  assert.deepEqual(errorMessages(dir), ['canal.pastaDeMusica folder not found: faixas']);
  fs.mkdirSync(path.join(projetoDir(dir, 'Minutos Finais'), 'faixas'));
  assert.deepEqual(errorMessages(dir), []);

  const kit = readKit(dir, 'Minutos Finais');
  delete kit.canal;
  writeKit(dir, 'Minutos Finais', kit);
  assert.deepEqual(errorMessages(dir), ['canal is missing']);
});

test('a channel block in a Gravado Projeto Kit is refused', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Minha Empresa');
  const narrado = canalNarrado('Outro');
  const kit = readKit(dir, 'Minha Empresa');
  kit.canal = readKit(narrado, 'Outro').canal;
  writeKit(dir, 'Minha Empresa', kit);
  assert.deepEqual(errorMessages(dir), ['canal is only for a Narrado Projeto']);
});

test('editar-kit changes the channel block field by field, re-approves the Kit, and Vídeos already started keep the Kit they began with', () => {
  const dir = canalAprovado();
  addVideo(dir, 'Minutos Finais', 'Pompeia', 'Planejamento');
  const before = readKit(dir, 'Minutos Finais');

  const { code, out } = run('editar-kit', dir, 'Minutos Finais',
    '{"canal": {"cadencia": {"videosPorSemana": 2}, "custo": {"porVideo": 15, "porMes": 90}, "template": {"arco": ["abertura", "fecho"]}, "segundaOpiniaoGemini": true}}');
  assert.equal(code, 0);
  assert.equal(out.edited, true);
  assert.deepEqual(out.videosKeepingTheirKit, ['Pompeia']);

  const after = readKit(dir, 'Minutos Finais');
  assert.deepEqual(after.canal.cadencia, { videosPorSemana: 2, horario: '' });
  assert.deepEqual(after.canal.custo, { porVideo: 15, porMes: 90 });
  assert.deepEqual(after.canal.template.arco, ['abertura', 'fecho']);
  assert.equal(after.canal.segundaOpiniaoGemini, true);
  assert.equal(after.canal.nicho, 'História');
  assert.equal(after.aprovadoEm, out.aprovadoEm);
  assert.deepEqual(readKit(dir, 'Minutos Finais', 'Pompeia'), before);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('editar-kit refuses a channel edit that breaks the block, and one that empties the niche, and changes nothing', () => {
  const dir = canalAprovado();
  const before = fs.readFileSync(kitFile(dir, 'Minutos Finais'), 'utf8');

  assert.deepEqual(run('editar-kit', dir, 'Minutos Finais', '{"canal": {"idioma": "pt_BR", "custo": {"porVideo": -3}}}').out, {
    edited: false,
    reason: 'invalid',
    projeto: 'Minutos Finais',
    errors: [
      'canal.idioma must be a language code like "pt-BR"',
      'canal.custo.porVideo must be an amount in dollars (0 or more), or null',
    ],
  });
  assert.deepEqual(run('editar-kit', dir, 'Minutos Finais', '{"canal": {"nicho": ""}}').out, {
    edited: false,
    reason: 'invalid',
    projeto: 'Minutos Finais',
    errors: ['canal.nicho must be answered in the interview'],
  });
  assert.equal(fs.readFileSync(kitFile(dir, 'Minutos Finais'), 'utf8'), before);
});

test('the kind of a Projeto cannot be changed through editar-kit, and a Gravado Projeto takes no channel block', () => {
  const dir = canalAprovado();
  const before = fs.readFileSync(kitFile(dir, 'Minutos Finais'), 'utf8');
  const refused = run('editar-kit', dir, 'Minutos Finais', '{"tipo": "gravado"}').out;
  assert.equal(refused.edited, false);
  assert.equal(refused.reason, 'invalid-edit');
  assert.match(refused.message, /^tipo cannot be edited/);
  assert.equal(fs.readFileSync(kitFile(dir, 'Minutos Finais'), 'utf8'), before);

  run('novo-projeto', dir, 'Minha Empresa', 'gravado');
  answerBriefing(dir, 'Minha Empresa');
  assert.equal(run('aprovar-kit', dir, 'Minha Empresa').out.approved, true);
  const gravado = run('editar-kit', dir, 'Minha Empresa', '{"canal": {"nicho": "História"}}').out;
  assert.equal(gravado.edited, false);
  assert.equal(gravado.reason, 'invalid');
  assert.deepEqual(gravado.errors, ['canal is only for a Narrado Projeto']);
});

test('estado reports the kind of every Projeto next to its Kit state', () => {
  const dir = canalAprovado();
  run('novo-projeto', dir, 'Minha Empresa');
  const { out } = run('estado', dir);
  assert.deepEqual(out.projetos.map((p) => [p.id, p.tipo, p.kit]), [
    ['Minha Empresa', 'gravado', 'aguardando-aprovacao'],
    ['Minutos Finais', 'narrado', 'ok'],
  ]);
});

const skillText = (...parts) => fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'skills', ...parts), 'utf8').replaceAll('\r\n', '\n');

const leafKeys = (value) => Object.entries(value).flatMap(([key, child]) => (
  child !== null && typeof child === 'object' && !Array.isArray(child) ? [key, ...leafKeys(child)] : [key]
));

function nameVoice(dir, voz) {
  const kit = readKit(dir, 'Minutos Finais');
  kit.canal.voz = voz;
  writeKit(dir, 'Minutos Finais', kit);
}

test('estado reports a Kit that still names Piper as retired, and the Kit stays valid and approved', () => {
  const dir = canalAprovado();
  nameVoice(dir, PIPER_KIT_VOICE);

  const state = run('estado', dir).out;

  assert.deepEqual(state.errors, []);
  assert.equal(state.projetos[0].kit, 'ok');
  assert.deepEqual(state.projetos[0].vozAposentada, PIPER_VOICE_REPORTED);
  assert.deepEqual(state.nextStep, { action: 'novo-video' });
});

test('estado reports nothing about the voice of a Kit with kokoro, with a paid voice, with no voice, or of a Gravado Projeto', () => {
  const dir = canalAprovado();
  for (const voz of [KOKORO_KIT_VOICE, { provedor: 'gemini', voz: 'Kore', estilo: '' }, { provedor: null, voz: null, estilo: '' }]) {
    nameVoice(dir, voz);
    const [projeto] = run('estado', dir).out.projetos;
    assert.equal('vozAposentada' in projeto, false, JSON.stringify(voz));
  }
  run('novo-projeto', dir, 'Minha Empresa', 'gravado');
  assert.equal('vozAposentada' in run('estado', dir).out.projetos.find((projeto) => projeto.id === 'Minha Empresa'), false);
});

test('estado reports the retired voice of a Kit that waits for approval too, and stops reporting it once the voice is chosen again', () => {
  const dir = canalNarrado();
  nameVoice(dir, PIPER_KIT_VOICE);
  assert.deepEqual(run('estado', dir).out.projetos[0].vozAposentada, PIPER_VOICE_REPORTED);

  assert.equal(run('escolher-voz', dir, 'Minutos Finais', JSON.stringify({ provedor: 'kokoro', voz: 'pm_alex' })).out.chosen, true);

  assert.equal('vozAposentada' in run('estado', dir).out.projetos[0], false);
});

test('on a Mac, which keeps Piper until the free voice is proven there, estado reports no retired voice for a Kit with piper, and escolher-voz accepts piper', () => {
  const dir = canalNarrado();
  nameVoice(dir, PIPER_KIT_VOICE);

  const state = runWithEnv(onAMac, 'estado', dir).out;

  assert.deepEqual(state.errors, []);
  assert.equal('vozAposentada' in state.projetos[0], false);
  assert.equal(runWithEnv(onAMac, 'escolher-voz', dir, 'Minutos Finais', JSON.stringify({ provedor: 'piper', voz: 'pt_BR-cadu-medium' })).out.chosen, true);
  assert.notEqual(run('escolher-voz', dir, 'Minutos Finais', JSON.stringify({ provedor: 'piper', voz: 'pt_BR-cadu-medium' })).out.chosen, true);
});

test('the Grilling skill lists one topic per section of the Narrado briefing, in the same order', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Minutos Finais', 'narrado');
  const sections = [...briefingOf(dir, 'Minutos Finais').matchAll(/^## (.+)$/gm)].map((m) => m[1]);

  const catalogue = skillText('novo-projeto', 'SKILL.md').split('### The Narrado catalogue\n')[1].split('\n### ')[0];
  const topics = [...catalogue.matchAll(/^\| \d+ \| ([^|]+?) \|/gm)].map((m) => m[1]);
  assert.deepEqual(topics, sections);
});

test('the Kit schema reference names every field of the channel block', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Minutos Finais', 'narrado');
  const reference = skillText('novo-projeto', 'references', 'kit-schema.md');
  const section = reference.split('## The channel block of a Narrado Projeto\n')[1].split('\n## ')[0];

  const missing = leafKeys(readKit(dir, 'Minutos Finais').canal).filter((key) => !section.includes(key));
  assert.deepEqual(missing, []);
  assert.match(section, /`canal`/);
});
