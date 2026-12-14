import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot } from './support/mcp-session.mjs';

const persona = fs.readFileSync(path.join(pluginRoot, 'agents', 'pesquisador-de-arquivo.md'), 'utf8').replace(/\r\n/g, '\n');

const LISTA_FIELDS = [
  'cena', 'status', 'encontrado', 'nenhum', 'tipo', 'arquivo', 'fonte', 'urls', 'pagina', 'autor', 'licenca', 'urlDaLicenca', 'textoDaLicenca',
  'credito', 'usoComercial', 'somenteHotlink', 'modificado', 'porQueServe', 'motivo', 'tentativas', 'resultado',
  'sem-resultado', 'bloqueada', 'licenca-inadequada',
];
const INPUT_FIELDS = [
  'range', 'shots', 'inicio', 'fim', 'palavraGatilho', 'narracao', 'busca', 'midia', 'kit', 'dossie', 'catalogo', 'fontes', 'hosts', 'licencasPermitidas',
];

test('the persona states each rule of the archive search', () => {
  const rules = [
    [/own page/, 'the licence is read on the source\'s own page'],
    [/non-commercial \(NC\)/, 'a non-commercial licence is refused'],
    [/hotlink only/, 'a hotlink-only asset is refused'],
    [/A real person appears only through a real free-licence photograph/, 'a real person only through a real photograph'],
    [/Never an AI face/, 'never an AI face'],
    [/Look at every candidate/, 'every candidate is looked at'],
    [/Never read, write, list or move anything outside it/, 'it writes only inside its work folder'],
    [/never generate or draw an image/, 'it never generates an image'],
    [/never edit the Plano/, 'it never edits the Plano'],
    [/never record a licence in the Registro de licenças/, 'it never records a licence'],
    [/never talk to the Criadora/, 'it never talks to the Criadora'],
    [/Estudio-Pesquisador-de-arquivo\/1\.0/, 'an honest User-Agent'],
    [/Retry-After/, 'it backs off on a rate limit'],
    [/note it as `bloqueada`/, 'a blocking source is bloqueada'],
    [/First the source the shot's `fonte` names; then the sources of the first category of `catalogo\.busca` that contains that source/, 'the source order'],
    [/at most 200 MB/, 'a clip download is at most 200 MB'],
    [/between the shot's duration \(`fim - inicio`\) and 2 seconds more/, 'a clip lasts between the shot and 2 seconds more'],
    [/at least 720 pixels tall/, 'a clip is at least 720p'],
    [/write `modificado: true`/, 'a cut clip is modified'],
  ];
  for (const [rule, what] of rules) assert.match(persona, rule, what);
});

test('the persona names every field of the Lista de arquivo and of its inputs', () => {
  for (const field of [...LISTA_FIELDS, ...INPUT_FIELDS]) {
    assert.ok(persona.includes(`\`${field}\``) || persona.includes(`"${field}"`), `the persona names ${field}`);
  }
});

test('the persona asks for the Lista as lista.json in the work folder and as the structured answer', () => {
  assert.match(persona, /Write it to `lista\.json` in your work folder, and when the task asks for a structured answer, give that same JSON as the answer/);
});
