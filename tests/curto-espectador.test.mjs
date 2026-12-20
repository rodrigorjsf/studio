import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../plugin/estudio/scripts/lib/frontmatter.mjs';
import { CRITICO_DO_ESPECTADOR_MAX_REJEICOES } from '../plugin/estudio/scripts/lib/limites.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { pluginText, sectionOf } from './support/shipped.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import { SHORT, folderOf, longWithDossie, novoCurto, ownScript } from './support/curto.mjs';
import {
  DOS_DOIS_JEITOS, ESPECTADOR, IMAGENS, SO_A_VOZ, changeImage, changeScript, curtoAprovado, curtoDeRoteiro, curtoDeTrecho, curtoReprovado,
  custoDasImagens, gastarImagem, gastarVoz, motivoDoCurto, registrarDoCurto, turnoDoCurto, turnosDoCurto, withoutPromise,
} from './support/curto-espectador.mjs';
import { CODIGOS_DO_ESPECTADOR } from './support/espectador.mjs';
import {
  CRITICO_DE_ROTEIRO, SEM_GANCHO, VERIFICADOR, comAutonomiaDe, critico, criticoDeRoteiroAprova, verificadorAprova,
} from './support/roteiro.mjs';

after(cleanup);

const shortsSection = () => sectionOf(pluginText('skills', 'novo-video', 'SKILL.md'), 'Shorts: three linked Vídeos from one long Vídeo');

const recordOf = (dir) => parseFrontmatter(fs.readFileSync(path.join(folderOf(dir, SHORT), 'video.md'), 'utf8'));

const costRefusal = (extra) => ({
  approved: false, reason: 'no-verdict', projeto: PROJETO, video: SHORT, critico: ESPECTADOR, ...extra,
});

const OPEN_POINT = 'sem-valor (segundo 12): o Short só manda ver o vídeo longo';

for (const [kind, { shortOf, change, changed }] of Object.entries(DOS_DOIS_JEITOS)) {
  test(`${kind}: a cost for its images is refused with no verdict of the Crítico do espectador, and nothing is approved`, () => {
    const dir = shortOf();
    assert.deepEqual(custoDasImagens(dir), costRefusal());
    assert.equal('custoAprovadoEm' in recordOf(dir), false);
  });

  test(`${kind}: a first rejection refuses the cost of its images, and the second in a row lets it go on with the open point`, () => {
    const dir = shortOf();
    const first = curtoReprovado(dir);
    assert.deepEqual([first.recorded, first.rejeicoesSeguidas, first.cedeu, first.proximo, first.pontoEmAberto], [true, 1, false, 'corrigir', []]);
    assert.deepEqual(custoDasImagens(dir), costRefusal({ reason: 'verdict-rejected', motivos: [OPEN_POINT] }));

    const second = curtoReprovado(dir, [motivoDoCurto('repeticao', 30, 'repete o que o segundo 5 já disse')]);
    assert.deepEqual([second.rejeicoesSeguidas, second.cedeu, second.proximo], [CRITICO_DO_ESPECTADOR_MAX_REJEICOES, true, 'seguir']);
    const approved = custoDasImagens(dir);
    assert.equal(approved.approved, true, JSON.stringify(approved));
    assert.deepEqual(approved.pontoEmAberto, ['repeticao (segundo 30): repete o que o segundo 5 já disse']);
    assert.equal(typeof recordOf(dir).custoAprovadoEm, 'string');
  });

  test(`${kind}: an approval lets the cost of its images go on with no open point, and the verdict is kept with its cost`, () => {
    const dir = shortOf();
    const out = curtoAprovado(dir, { comentarios: ['o gancho aparece no primeiro segundo'] });
    assert.deepEqual([out.recorded, out.etapa, out.veredito, out.proximo, out.semAssistir], [true, 'curto', 'aprovado', 'aprovar', false]);
    const approved = custoDasImagens(dir);
    assert.deepEqual([approved.approved, approved.pontoEmAberto], [true, []]);
    assert.deepEqual(turnosDoCurto(dir).map((turn) => [turn.critico, turn.etapa, turn.veredito]), [[ESPECTADOR, 'curto', 'aprovado']]);
    assert.equal(recordOf(dir).turnosInternos, 1);
  });

  test(`${kind}: a verdict marked "sem assistir" never blocks and never counts as a rejection`, () => {
    const dir = shortOf();
    const advice = curtoReprovado(dir, [motivoDoCurto()], { semAssistir: true });
    assert.deepEqual([advice.recorded, advice.semAssistir, advice.rejeicoesSeguidas, advice.cedeu], [true, true, 0, false]);
    assert.equal(custoDasImagens(dir).approved, true);

    const watched = curtoReprovado(shortOf(), [motivoDoCurto()]);
    assert.equal(watched.rejeicoesSeguidas, 1);
  });

  test(`${kind}: a change to the script or the stretch asks for a new verdict, a change to an image does not`, () => {
    const withNewImage = shortOf();
    curtoAprovado(withNewImage);
    changeImage(withNewImage);
    assert.equal(custoDasImagens(withNewImage).approved, true);

    const withNewSubject = shortOf();
    curtoAprovado(withNewSubject);
    change(withNewSubject);
    const out = custoDasImagens(withNewSubject);
    assert.deepEqual([out.approved, out.reason, out.critico, out.mudou], [false, 'verdict-outdated', ESPECTADOR, [changed]]);
    assert.equal(curtoAprovado(withNewSubject).recorded, true);
    assert.equal(custoDasImagens(withNewSubject).approved, true);
  });

  test(`${kind}: a cost with no images, the narration's, needs no verdict`, () => {
    const dir = shortOf();
    const out = custoDasImagens(dir, SO_A_VOZ);
    assert.equal(out.approved, true, JSON.stringify(out));
    assert.equal('pontoEmAberto' in out, false);
  });
}

test('the images of a Short are paid only on a verdict that still stands: a script that changed after the cost Gate stops the next image, not the narration', () => {
  const dir = curtoDeRoteiro();
  curtoAprovado(dir);
  assert.equal(custoDasImagens(dir).approved, true);
  assert.equal(gastarImagem(dir).authorized, true);

  changeScript(dir);
  const stopped = gastarImagem(dir, 'gerados/04_forum.png');
  assert.deepEqual([stopped.authorized, stopped.reason, stopped.critico], [false, 'verdict-outdated', ESPECTADOR]);
  assert.equal(gastarVoz(dir).authorized, true);

  curtoAprovado(dir);
  assert.equal(gastarImagem(dir, 'gerados/04_forum.png').authorized, true);
});

test('a code outside the closed list, a rejection with no second and a second outside a Short are refused, and nothing is recorded', () => {
  const dir = curtoDeRoteiro();
  const bad = [
    motivoDoCurto('tedioso'),
    motivoDoCurto('sem-gancho'),
    { codigo: 'sem-valor', motivo: 'sem segundo' },
    ...[undefined, null, -1, 2.5, '12', 60, 90].map((segundo) => ({ codigo: 'sem-valor', segundo, motivo: 'fora do Short' })),
    { codigo: 'sem-valor', cena: 3, motivo: 'uma cena não é um segundo' },
  ];
  for (const reason of bad) {
    const out = curtoReprovado(dir, [reason]);
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], JSON.stringify(reason));
  }
  assert.equal(fs.existsSync(path.join(folderOf(dir, SHORT), 'curto-vereditos.json')), false);
  const message = curtoReprovado(dir, [motivoDoCurto('tedioso')]).message;
  assert.match(message, new RegExp(CODIGOS_DO_ESPECTADOR.join(', ')));
});

test('the verdict of a Short is for a Short, and a Short is never asked at the Plano, the preview or the render', () => {
  const dir = curtoDeRoteiro();
  for (const etapa of ['plano', 'previa']) {
    const out = registrarDoCurto(dir, turnoDoCurto('aprovado', [], { etapa }));
    assert.deepEqual([out.recorded, out.reason], [false, 'short-video'], etapa);
  }

  const long = longWithDossie().dir;
  const out = registrarDoCurto(long, turnoDoCurto('aprovado'), VIDEO);
  assert.deepEqual([out.recorded, out.reason], [false, 'not-curto']);
  assert.equal(registrarDoCurto(dir, turnoDoCurto('aprovado'), 'Não existe').reason, 'unknown-video');
});

test('a finished Short is not asked for a verdict', () => {
  const dir = curtoDeRoteiro();
  assert.equal(run('registrar-video', dir, PROJETO, SHORT, JSON.stringify({ status: 'Arquivado' })).out.recorded, true);
  const out = curtoAprovado(dir);
  assert.deepEqual([out.recorded, out.reason, out.status], [false, 'finished', 'Arquivado']);
});

test('a damaged record is refused, by the command and by the cost, and never rewritten or erased', () => {
  const dir = curtoDeRoteiro();
  curtoReprovado(dir);
  const file = path.join(folderOf(dir, SHORT), 'curto-vereditos.json');
  fs.writeFileSync(file, '{"turnos": "not a list"}');
  const recorded = curtoAprovado(dir);
  assert.deepEqual([recorded.recorded, recorded.reason], [false, 'invalid-turns']);
  const cost = custoDasImagens(dir);
  assert.deepEqual([cost.approved, cost.reason], [false, 'invalid-turns']);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"turnos": "not a list"}');
});

test('the verdict stands beside the two of the script: its own record and count, and neither pair stands in for the other', () => {
  const dir = curtoDeRoteiro();
  curtoReprovado(dir);
  curtoReprovado(dir);
  verificadorAprova(dir, SHORT);
  critico(dir, 'reprovado', [SEM_GANCHO], SHORT);
  const script = JSON.parse(fs.readFileSync(path.join(folderOf(dir, SHORT), 'roteiro-vereditos.json'), 'utf8')).turnos;
  assert.deepEqual([...new Set(script.map((turn) => turn.critico))].sort(), [CRITICO_DE_ROTEIRO, VERIFICADOR]);
  assert.deepEqual(new Set(turnosDoCurto(dir).map((turn) => turn.critico)), new Set([ESPECTADOR]));
  assert.deepEqual(script.map((turn) => turn.rejeicoesSeguidas), [0, 1]);

  const other = curtoDeRoteiro();
  criticoDeRoteiroAprova(other, SHORT);
  verificadorAprova(other, SHORT);
  assert.equal(custoDasImagens(other).reason, 'no-verdict');
});

test('a Short created before the promise reads without an error and goes on as it was, with no verdict asked', () => {
  const dir = withoutPromise(curtoDeRoteiro());
  assert.deepEqual(['promessa' in recordOf(dir), 'entrega' in recordOf(dir)], [false, false]);
  assert.deepEqual(run('estado', dir).out.errors, []);
  const approved = custoDasImagens(dir);
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.equal('pontoEmAberto' in approved, false);
  assert.equal(gastarImagem(dir).authorized, true);

  const stretch = withoutPromise(curtoDeTrecho());
  assert.equal(custoDasImagens(stretch).approved, true);
  assert.deepEqual(run('estado', stretch).out.errors, []);
});

test('a Short from before the promise that was judged is bound by the verdict it has', () => {
  const dir = withoutPromise(curtoDeRoteiro());
  curtoReprovado(dir);
  assert.equal(custoDasImagens(dir).reason, 'verdict-rejected');
});

test('under alta the open point of a Short is listed with the automatic cost decision that estado reports, and with the narration decision', () => {
  const dir = comAutonomiaDe(curtoDeRoteiro(), 'alta');
  const kitFile = path.join(folderOf(dir, SHORT), 'kit.json');
  const kit = JSON.parse(fs.readFileSync(kitFile, 'utf8'));
  kit.canal = { ...kit.canal, custo: { porVideo: 10 } };
  fs.writeFileSync(kitFile, JSON.stringify(kit));
  curtoReprovado(dir);
  curtoReprovado(dir);

  const decisao = 'Pagar as imagens como estão: o Crítico do espectador cedeu; a alternativa era reescrever o final.';
  const narration = run('aprovar-automatico', dir, PROJETO, SHORT, 'decisao', JSON.stringify({ decisao })).out;
  assert.deepEqual([narration.approved, narration.pontoEmAberto], [true, [OPEN_POINT]], JSON.stringify(narration));
  const cost = run('aprovar-automatico', dir, PROJETO, SHORT, 'custo', JSON.stringify({ decisao, ...IMAGENS })).out;
  assert.deepEqual([cost.approved, cost.pontoEmAberto], [true, [OPEN_POINT]], JSON.stringify(cost));

  const listed = run('estado', dir).out.projetos[0].videos.find(({ id }) => id === SHORT).aprovacoesAutomaticas;
  assert.deepEqual(listed.map((entry) => [entry.gate, entry.pontoEmAberto]), [['decisao', [OPEN_POINT]], ['custo', [OPEN_POINT]]]);
});

test('a Short whose verdict left nothing open adds no open point to its automatic decisions', () => {
  const dir = comAutonomiaDe(curtoDeRoteiro(), 'alta');
  curtoAprovado(dir);
  const out = run('aprovar-automatico', dir, PROJETO, SHORT, 'decisao', JSON.stringify({ decisao: 'Narrar o Short como está.' })).out;
  assert.deepEqual([out.approved, 'pontoEmAberto' in out], [true, false]);
});

test('the verdict of a Short never touches the long Vídeo: its Plano is judged as before', () => {
  const { dir } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  curtoReprovado(dir);
  assert.equal(fs.existsSync(path.join(folderOf(dir, VIDEO), 'curto-vereditos.json')), false);
  assert.equal(fs.existsSync(path.join(folderOf(dir, VIDEO), 'plano-vereditos.json')), false);
});

test('the Shorts section has each Short written with its promise and delivery, three different promises, and the verdict of the Crítico do espectador before any image is paid', () => {
  const section = shortsSection();
  for (const token of ['promessa-repeated', 'critico-do-espectador', 'judge_as_viewer', '"etapa": "curto"', 'curto-vereditos.json', 'aprovar-custo', 'gastar-custo', 'no-verdict', 'verdict-outdated', 'pontoEmAberto']) {
    assert.ok(section.includes(token), `the Shorts section never names ${token}`);
  }
  const creations = section.split('\n').filter((line) => line.includes('estudio.mjs" novo-curto'));
  assert.equal(creations.length, 2);
  for (const line of creations) assert.ok(line.includes('"promessa"') && line.includes('"entrega"'), `a novo-curto request without its promise: ${line}`);
});

test('the persona names the stage curto, the promise and the delivery it judges, and the second its reasons name', () => {
  const persona = pluginText('agents', 'critico-do-espectador.md');
  for (const token of ['`curto`', '`promessa`', '`entrega`', '`maximoSeg`', 'sem-valor', 'only points to the long Vídeo']) assert.ok(persona.includes(token), `the persona never names ${token}`);
});
