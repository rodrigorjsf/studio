#!/usr/bin/env node
// WHAT  Structure check for the marketplace at a repo root and every local plugin it lists.
// WHY   Seam 3 of the Estúdio spec: a valid manifest, pinned personas, Críticos without
//       editing tools, a package free of development material and within platform limits,
//       Notion kept read-only (no Notion tool but the page reader, no Notion server, no persona
//       holding a Notion tool), no trace of the Higgsfield API-key path, a valid display color on
//       every persona, a pinned model and effort on every skill, only the spec's slash commands in her menu, and no upstream leftover (the forked repo's paths, install ritual, ticket
//       markers), and every host the installers or vendor.json reach in hosts.json (no Hugging
//       Face host in it), and every rule of the bundled platform reference carrying its source
//       label, `sourced:` date and URL.
// WHEN  Run by `npm test` (tests/plugin-structure.test.mjs); run by hand after touching plugin/.
// HOW   node scripts/check-plugin.mjs [marketplace-root]   (default: this repo)
//       Prints {"ok":bool,"plugins":[names],"errors":[messages]} and exits 1 when not ok.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLATFORM_REFERENCE, platformReferenceFile, platformRules } from '../plugin/estudio/scripts/lib/plataforma.mjs';
import { TIPOS, perspectivaDe } from '../plugin/estudio/scripts/lib/perspectiva.mjs';
import { REPORTED_HOOK_EVENTS } from '../plugin/estudio/scripts/lib/painel-registro.mjs';
import { checkPerspectivas } from './lib/check-perspectivas.mjs';
import { filesBelow } from './lib/files-below.mjs';
import { isText } from '../plugin/estudio/scripts/lib/valores.mjs';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Whoever judges in a Perspectiva is a Crítico, in all of them.
const CRITICOS = new Set(TIPOS.flatMap((tipo) => perspectivaDe(tipo).etapas.flatMap(({ julgam }) => julgam)));
const EDITING_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
// The subagent `color` values Claude Code accepts (https://code.claude.com/docs/en/sub-agents).
const AGENT_COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];

function readJson(file, errors, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    errors.push(`${label}: cannot read ${file} (${err.message})`);
    return null;
  }
}

export function checkMarketplace(root) {
  const errors = [];
  const plugins = [];
  const marketplace = readJson(path.join(root, '.claude-plugin', 'marketplace.json'), errors, 'marketplace');
  if (marketplace) {
    if (!marketplace.name) errors.push('marketplace: missing "name"');
    if (!marketplace.owner?.name) errors.push('marketplace: missing "owner.name"');
    if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
      errors.push('marketplace: "plugins" must list at least one plugin');
    }
    for (const entry of marketplace.plugins ?? []) {
      if (typeof entry.source !== 'string' || !entry.source.startsWith('./')) {
        errors.push(`marketplace: plugin "${entry.name}" must use a relative "./" source`);
        continue;
      }
      plugins.push(entry.name);
      checkPlugin(path.join(root, entry.source), entry.name, errors);
    }
  }
  return { ok: errors.length === 0, plugins, errors };
}

function checkPlugin(dir, expectedName, errors) {
  const manifest = readJson(path.join(dir, '.claude-plugin', 'plugin.json'), errors, expectedName);
  if (!manifest) return;
  if (manifest.name !== expectedName) {
    errors.push(`${expectedName}: plugin.json name "${manifest.name}" does not match the marketplace entry`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) {
    errors.push(`${expectedName}: plugin.json "version" must be semver`);
  }
  checkLocalServer(dir, manifest, expectedName, errors);
  checkServerHosts(dir, expectedName, errors);
  checkMediaSources(dir, expectedName, errors);
  checkPersonas(dir, expectedName, errors);
  checkSkills(dir, expectedName, errors);
  checkPackageContents(dir, expectedName, errors, serviceKeyNames(manifest));
  checkPlatformReference(dir, expectedName, errors);
  checkNotionServers(dir, manifest, expectedName, errors);
  checkPreparacaoHosts(dir, expectedName, errors);
  checkRemotionAttribution(dir, expectedName, errors);
  checkHooks(dir, expectedName, errors);
  checkPainelCast(dir, expectedName, errors);
  checkPerspectivas(dir, expectedName, errors);
}

const PAINEL_FOLDER = 'painel';
const CAST_FILE = `${PAINEL_FOLDER}/elenco.json`;
const ART_FOLDER = `${PAINEL_FOLDER}/arte`;
const ART_RECORD = 'arte.json';
const ART_SOURCE_ID = 'painel-art';
const SINGLE_CHARACTERS = ['diretor', 'ajudante'];
const ART_CREDITS = [
  ['Pablo De Lucca', 'does not credit Pablo De Lucca'],
  ['MetroCity', 'does not credit the MetroCity pack of JIK-A-4'],
];

function checkCastEntry(id, entry, areas, errors, where) {
  if (!isText(entry?.name)) errors.push(`${where}: "${id}" needs a name`);
  if (!areas.includes(entry?.area)) errors.push(`${where}: "${id}" is in the area "${entry?.area}", which the table does not define`);
  if (!entry?.look || typeof entry.look !== 'object') errors.push(`${where}: "${id}" needs a look`);
}

function checkCast(dir, pluginName, errors) {
  const file = path.join(dir, CAST_FILE);
  const where = `${pluginName}: ${CAST_FILE}`;
  if (!fs.existsSync(file)) {
    errors.push(`${where} is missing (it ties every persona, the Diretor and the helper to a name, a look and an area)`);
    return null;
  }
  const cast = readJson(file, errors, where);
  if (!cast) return null;
  const areas = Object.keys(cast.areas ?? {});
  const agentsDir = path.join(dir, 'agents');
  const personas = fs.existsSync(agentsDir) ? fs.readdirSync(agentsDir).filter((name) => name.endsWith('.md')).map((name) => name.replace(/\.md$/, '')) : [];
  for (const id of SINGLE_CHARACTERS) {
    if (cast[id]) checkCastEntry(id, cast[id], areas, errors, where);
    else errors.push(`${where} has no entry for "${id}"`);
  }
  for (const id of personas.filter((name) => !cast.personas?.[name])) errors.push(`${where} has no entry for the persona "${id}"`);
  for (const [id, entry] of Object.entries(cast.personas ?? {})) {
    if (personas.includes(id)) checkCastEntry(id, entry, areas, errors, where);
    else errors.push(`${where} lists "${id}", which is no persona of the package (agents/${id}.md is missing)`);
  }
  return [...SINGLE_CHARACTERS, ...Object.keys(cast.personas ?? {})];
}

function checkArtRecord(dir, pluginName, errors, characters) {
  const where = `${pluginName}: ${ART_FOLDER}`;
  const recordFile = path.join(dir, ART_FOLDER, ART_RECORD);
  if (!fs.existsSync(recordFile)) {
    errors.push(`${where}/${ART_RECORD} is missing (the record of every image of the Painel's characters and rooms)`);
    return null;
  }
  const record = readJson(recordFile, errors, `${where}/${ART_RECORD}`);
  if (!record) return null;
  const listed = record.arquivos ?? {};
  for (const id of characters) {
    const image = `personagens/${id}.png`;
    if (!(image in listed) || !fs.existsSync(path.join(dir, ART_FOLDER, image))) errors.push(`${where}/${image} is missing`);
  }
  for (const image of filesBelow(path.join(dir, ART_FOLDER)).filter((name) => name !== ART_RECORD)) {
    if (!(image in listed)) errors.push(`${where}/${image} is not listed in ${ART_RECORD}`);
  }
  for (const [image, sha256] of Object.entries(listed)) {
    const imageFile = path.join(dir, ART_FOLDER, image);
    if (fs.existsSync(imageFile) && createHash('sha256').update(fs.readFileSync(imageFile)).digest('hex') !== sha256) {
      errors.push(`${where}/${image} does not match the sha256 ${ART_RECORD} keeps`);
    }
  }
  return record;
}

function checkArtCredit(dir, pluginName, errors, record) {
  const vendorFile = path.join(dir, 'vendor.json');
  const vendor = fs.existsSync(vendorFile) ? readJson(vendorFile, errors, `${pluginName}: vendor.json`) : null;
  const source = vendor?.sources?.find((candidate) => candidate.id === ART_SOURCE_ID);
  if (!source) errors.push(`${pluginName}: vendor.json has no ${ART_SOURCE_ID} source for the Painel art`);
  else if (source.sha !== record.origem?.commit) errors.push(`${pluginName}: vendor.json ${ART_SOURCE_ID} pins a commit other than the one ${ART_RECORD} records`);
  const noticeFile = path.join(dir, 'THIRD_PARTY.md');
  const notice = fs.existsSync(noticeFile) ? fs.readFileSync(noticeFile, 'utf8') : '';
  if (!record.origem?.commit || !notice.includes(record.origem.commit)) errors.push(`${pluginName}: THIRD_PARTY.md does not name the pixel-agents commit`);
  for (const [phrase, problem] of ART_CREDITS) {
    if (!notice.includes(phrase)) errors.push(`${pluginName}: THIRD_PARTY.md ${problem}`);
  }
}

function checkPainelCast(dir, pluginName, errors) {
  if (!fs.existsSync(path.join(dir, PAINEL_FOLDER))) return;
  const characters = checkCast(dir, pluginName, errors);
  if (!characters) return;
  const record = checkArtRecord(dir, pluginName, errors, characters);
  if (record) checkArtCredit(dir, pluginName, errors, record);
}

const REPORTER_FILE = 'hooks/painel-reporter.mjs';
const PLUGIN_ROOT_FILE = /\$\{CLAUDE_PLUGIN_ROOT\}\/([^"'\s;]+)/g;

function checkHooks(dir, pluginName, errors) {
  const file = path.join(dir, 'hooks', 'hooks.json');
  if (!fs.existsSync(file)) return;
  const where = `${pluginName}: hooks/hooks.json`;
  const declaration = readJson(file, errors, where);
  if (!declaration) return;
  const hooksOf = (event) => (declaration.hooks?.[event] ?? []).flatMap((group) => group.hooks ?? []);
  for (const event of Object.keys(declaration.hooks ?? {})) {
    if (!REPORTED_HOOK_EVENTS.has(event)) errors.push(`${where}: declares the event "${event}", which the Painel reporter does not read: add it to REPORTED_HOOK_EVENTS in plugin/estudio/scripts/lib/painel-registro.mjs, or remove it from hooks.json`);
    for (const hook of hooksOf(event)) {
      for (const [, referenced] of String(hook.command ?? '').matchAll(PLUGIN_ROOT_FILE)) {
        if (!fs.existsSync(path.join(dir, referenced))) errors.push(`${where}: ${event} runs ${referenced}, which the package does not have`);
      }
      if (String(hook.command ?? '').includes(REPORTER_FILE) && hook.async !== true) errors.push(`${where}: ${event} runs the Painel reporter without "async": true`);
    }
  }
  if (!fs.existsSync(path.join(dir, REPORTER_FILE))) return;
  for (const event of REPORTED_HOOK_EVENTS) {
    if (!hooksOf(event).some((hook) => String(hook.command ?? '').includes(REPORTER_FILE))) errors.push(`${where} does not run the Painel reporter on "${event}"`);
  }
}

// The bundled platform reference of the Texto do post (spec #39, ADR 0008): every rule keeps its
// provenance, so the quarterly refresh can tell what is official from what is marketing. The file
// is required, and each rule must carry a source label, a `sourced:` date and a URL; its links are
// held to the self-contained rule by checkLinks like any other package markdown.
function checkPlatformReference(dir, pluginName, errors) {
  const file = platformReferenceFile(dir);
  const where = `${pluginName}: ${PLATFORM_REFERENCE}`;
  if (!fs.existsSync(file)) {
    errors.push(`${where} is missing (the Social media writes the Texto do post from it)`);
    return;
  }
  const rules = platformRules(fs.readFileSync(file, 'utf8'));
  if (rules.length === 0) errors.push(`${where}: has no rule (every rule is a top-level bullet)`);
  for (const rule of rules) {
    for (const problem of rule.problems) errors.push(`${where}: rule "${rule.text.slice(0, 60)}" ${problem}`);
  }
}

// Notion is read-only (spec #1, ticket #20): the Diretor reads the pages she linked, through her
// own Notion connector, with its page reader and nothing else. Any other Notion tool named in the
// package would write, move, comment on or search her workspace.
const NOTION_READ_TOOLS = new Set(['notion-fetch']);
const NOTION_TOOL = /(?<![\w-])notion-[a-z]+(?:-[a-z]+)*/gi;
const TEXT_FILE = /\.(md|mjs|js|cjs|json|sh|ps1|py|ts|tsx)$/i;

function checkNotionTools(file, rel, pluginName, errors) {
  const names = new Set([...fs.readFileSync(file, 'utf8').matchAll(NOTION_TOOL)].map(([name]) => name.toLowerCase()));
  for (const name of [...names].filter((n) => !NOTION_READ_TOOLS.has(n))) {
    errors.push(`${pluginName}: ${rel} uses Notion tool "${name}" (Notion is read-only: only notion-fetch)`);
  }
}

// Higgsfield is reached only through her own connector, logged in with her account (spec #1,
// ADR 0002): there is no key to set, store or show, so the package never names the Cloud API's
// key variables or the upstream script that read them.
const HIGGSFIELD_KEY_PATH = /\bHF_(?:API_)?(?:KEY|SECRET)\b|\bhf_api\.py\b/;

function checkHiggsfieldKeyPath(file, rel, pluginName, errors) {
  const found = HIGGSFIELD_KEY_PATH.exec(fs.readFileSync(file, 'utf8'));
  if (found) errors.push(`${pluginName}: ${rel} names the Higgsfield API-key path ("${found[0]}"); Higgsfield is reached only through her connector`);
}

const REMOTION_CRF_FLAG = /(?<![\w-])--crf\b/;

function checkRenderWithoutCrf(file, rel, pluginName, errors) {
  if (REMOTION_CRF_FLAG.test(fs.readFileSync(file, 'utf8'))) {
    errors.push(`${pluginName}: ${rel} passes "--crf" to a render, which silently disables hardware encoding on a Mac; set a video bitrate instead`);
  }
}

const RENDER_FLAG = /(?<![\w-])(--(?:hardware-acceleration|concurrency|video-bitrate|rspack))\b/;
const RENDER_FLAG_FOLDERS = ['agents/', 'skills/'];

function checkRenderFlagsOnlyInAnswers(file, rel, pluginName, errors) {
  if (!RENDER_FLAG_FOLDERS.some((folder) => rel.startsWith(folder))) return;
  const found = RENDER_FLAG.exec(fs.readFileSync(file, 'utf8'));
  if (found) {
    errors.push(`${pluginName}: ${rel} spells "${found[1]}"; a render flag belongs to the command that estudio.mjs comandos-de-render answers, so run what it answers and name the option in words`);
  }
}

const REMOTION_LICENSING_PAGE = 'https://www.remotion.dev/docs/license/pricing';

function checkRemotionAttribution(dir, pluginName, errors) {
  const file = path.join(dir, 'template', 'package.json');
  if (!fs.existsSync(file)) return;
  const manifest = readJson(file, errors, `${pluginName}: template/package.json`);
  if (!manifest) return;
  const description = String(manifest.description ?? '');
  if (!/built with remotion/i.test(description) || !description.includes(REMOTION_LICENSING_PAGE)) {
    errors.push(`${pluginName}: template/package.json lacks the Remotion attribution ("Built with Remotion" and a link to ${REMOTION_LICENSING_PAGE} in its description)`);
  }
}

// The package describes the plugin, not the upstream repo it was forked from (ticket #18): the
// upstream output folder, install ritual, guide and script folders do not exist for her, and a
// "pending: ticket #N" marker is work a ticket left unfinished.
const UPSTREAM_LEFTOVER = /\bedicoes\/|\bnpm run instalar\b|\bguias\/|\btools\/[\w*.-]+\.py\b|\bticket #\d+/i;

function checkUpstreamLeftovers(file, rel, pluginName, errors) {
  const found = UPSTREAM_LEFTOVER.exec(fs.readFileSync(file, 'utf8'));
  if (found) errors.push(`${pluginName}: ${rel} carries an upstream leftover ("${found[0]}"); describe the plugin, not the upstream repo`);
}

// The Preparação's host list (spec #29, ticket #33): hosts.json names every host the installers
// reach, so the Diretor can hand the Criadora the whole list at once when her cloud workspace
// blocks a download. Every literal https host in the installers and in a vendor.json file URL
// must be listed, and no Hugging Face host may be: the speech model comes from our own Release.
// Hosts built from a variable (uv's, npm's) are not literal; they are measured and listed by hand.
const HUGGING_FACE_HOST = /(^|\.)(huggingface\.co|hf\.co)$/i;

function urlHosts(text) {
  return new Set([...text.matchAll(/https?:\/\/([a-z0-9][a-z0-9.-]*)/gi)].map((m) => m[1].toLowerCase()));
}

function listedHosts(dir, pluginName, errors, whoReachesTheNetwork) {
  const listFile = path.join(dir, 'hosts.json');
  if (!fs.existsSync(listFile)) {
    errors.push(`${pluginName}: ${whoReachesTheNetwork} but hosts.json (the host list) is missing`);
    return null;
  }
  const list = readJson(listFile, errors, `${pluginName}: hosts.json`);
  return list ? new Set((list.hosts ?? []).map((entry) => String(entry.host).toLowerCase())) : null;
}

function checkPreparacaoHosts(dir, pluginName, errors) {
  const installers = ['instalar.sh', 'instalar.ps1'].filter((name) => fs.existsSync(path.join(dir, 'scripts', name)));
  if (!installers.length && !fs.existsSync(path.join(dir, 'hosts.json'))) return;
  const listed = listedHosts(dir, pluginName, errors, 'the installers download from the network');
  if (!listed) return;
  for (const host of listed) {
    if (HUGGING_FACE_HOST.test(host.replace(/^\*\./, ''))) {
      errors.push(`${pluginName}: hosts.json lists the Hugging Face host ${host}; the speech model comes from our GitHub Release`);
    }
  }
  for (const name of installers) {
    for (const host of urlHosts(fs.readFileSync(path.join(dir, 'scripts', name), 'utf8'))) {
      if (!listed.has(host)) errors.push(`${pluginName}: scripts/${name} reaches ${host}, which hosts.json lacks`);
    }
  }
  const vendorFile = path.join(dir, 'vendor.json');
  if (!fs.existsSync(vendorFile)) return;
  const vendor = readJson(vendorFile, errors, `${pluginName}: vendor.json`);
  for (const source of vendor?.sources ?? []) {
    for (const file of source.files ?? []) {
      for (const host of urlHosts(file.url ?? '')) {
        if (!listed.has(host)) errors.push(`${pluginName}: vendor.json ${source.id}/${file.name} uses ${host}, which hosts.json lacks`);
      }
    }
  }
}

const MEDIA_SOURCES_FILE = 'fontes-de-midia.json';

function checkMediaSources(dir, pluginName, errors) {
  const file = path.join(dir, MEDIA_SOURCES_FILE);
  if (!fs.existsSync(file)) return;
  const where = `${pluginName}: ${MEDIA_SOURCES_FILE}`;
  const catalogue = readJson(file, errors, where);
  if (!catalogue) return;
  const ids = new Set();
  const reached = new Map();
  for (const source of Array.isArray(catalogue.fontes) ? catalogue.fontes : []) {
    if (typeof source?.id !== 'string' || ids.has(source.id)) {
      errors.push(`${where}: every source needs an id of its own`);
      continue;
    }
    ids.add(source.id);
    if (!Array.isArray(source.hosts) || source.hosts.length === 0) errors.push(`${where}: source ${source.id} lists no host`);
    for (const host of source.hosts ?? []) reached.set(String(host).toLowerCase(), source.id);
  }
  const licences = catalogue.licencasPermitidas;
  const listedLicences = Array.isArray(licences) && licences.length > 0 && licences.every((licence) => typeof licence === 'string' && licence.trim() !== '' && !/[\r\n]/.test(licence));
  if (!listedLicences || new Set(licences).size !== licences.length) {
    errors.push(`${where}: licencasPermitidas must list the allowed licences, each in one line, none twice`);
  }
  for (const [need, order] of Object.entries(catalogue.busca ?? {})) {
    for (const id of order) if (!ids.has(id)) errors.push(`${where}: busca ${need} names ${id}, which is not a source`);
  }
  for (const host of urlHosts(String(catalogue.musica?.busca ?? ''))) reached.set(host, 'musica.busca');
  if (reached.size === 0) return;
  const listed = listedHosts(dir, pluginName, errors, 'the media sources are fetched from the network');
  if (!listed) return;
  for (const [host, origin] of reached) {
    if (!listed.has(host)) errors.push(`${where}: ${origin} reaches ${host}, which hosts.json lacks`);
  }
}

const SERVER_DIR = 'mcp';
const SERVER_ROOT_REFERENCE = `\${CLAUDE_PLUGIN_ROOT}/${SERVER_DIR}/`;
const SERVER_COMMAND = '${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node';
const SECRET_OPTION_ID = /(?:^|_)(?:key|token|secret|password)$/i;
const USER_CONFIG_REFERENCE = /\$\{user_config\.([A-Za-z0-9_]+)\}/g;
const MANIFEST_FILE = '.claude-plugin/plugin.json';
const SERVER_HOST = /https?:\/\/([a-z0-9$][a-z0-9.${}_-]*)/gi;

function declaredServers(manifest) {
  const { mcpServers } = manifest;
  return mcpServers && typeof mcpServers === 'object' && !Array.isArray(mcpServers) ? Object.entries(mcpServers) : [];
}

function runsFileOfServerFolder(dir, server) {
  const script = (server.args ?? []).map(String).find((arg) => arg.startsWith(SERVER_ROOT_REFERENCE));
  if (!script) return false;
  const serverFolder = path.join(dir, SERVER_DIR);
  const resolved = path.resolve(serverFolder, script.slice(SERVER_ROOT_REFERENCE.length));
  return !path.relative(serverFolder, resolved).startsWith('..') && fs.existsSync(resolved);
}

const sensitiveKeyIds = (manifest) => Object.entries(manifest.userConfig ?? {})
  .filter(([, option]) => option.sensitive === true)
  .map(([id]) => id);

function variablesOfKeys(manifest) {
  const sensitiveIds = sensitiveKeyIds(manifest);
  const variables = new Map();
  for (const [, server] of declaredServers(manifest)) {
    for (const [variable, value] of Object.entries(server.env ?? {})) {
      for (const [, id] of String(value).matchAll(USER_CONFIG_REFERENCE)) {
        if (sensitiveIds.includes(id)) variables.set(id, variable);
      }
    }
  }
  return variables;
}

function serviceKeyNames(manifest) {
  const spellings = [...sensitiveKeyIds(manifest), ...variablesOfKeys(manifest).values()];
  return [...new Map(spellings.map((name) => [name.toLowerCase(), name])).values()];
}

function checkLocalServer(dir, manifest, pluginName, errors) {
  const where = `${pluginName}: plugin.json`;
  const options = Object.entries(manifest.userConfig ?? {});
  const sensitiveIds = sensitiveKeyIds(manifest);
  if (sensitiveIds.length === 0) errors.push(`${where} declares no sensitive userConfig key (the service keys)`);
  for (const [id, option] of options) {
    if (SECRET_OPTION_ID.test(id) && option.sensitive !== true) errors.push(`${where}: userConfig "${id}" looks like a key but is not "sensitive": true`);
  }
  const servers = declaredServers(manifest);
  if (servers.length === 0) errors.push(`${where} declares no local MCP server`);
  for (const [name, server] of servers) {
    const entry = `${where}: mcpServers "${name}"`;
    if (server.command !== SERVER_COMMAND) errors.push(`${entry} must start with the command "${SERVER_COMMAND}", the Preparação's portable Node`);
    if (!runsFileOfServerFolder(dir, server)) errors.push(`${entry} must run a file of the package's ${SERVER_DIR}/ folder`);
    for (const [, id] of [server.command, ...(server.args ?? [])].join(' ').matchAll(USER_CONFIG_REFERENCE)) {
      if (sensitiveIds.includes(id)) errors.push(`${entry} passes the key "${id}" on its command line; keys reach the server through env only`);
    }
  }
  const variables = variablesOfKeys(manifest);
  for (const id of sensitiveIds.filter((candidate) => !variables.has(candidate))) {
    errors.push(`${where}: userConfig "${id}" is never passed to the local server's env`);
  }
}

const escapeForPattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function checkServiceKeyNames(file, rel, keyNames, pluginName, errors) {
  const text = fs.readFileSync(file, 'utf8');
  for (const name of keyNames) {
    if (new RegExp(`(?<![A-Za-z0-9_])${escapeForPattern(name)}(?![A-Za-z0-9_])`, 'i').test(text)) {
      errors.push(`${pluginName}: ${rel} names the service key "${name}" outside the local server`);
    }
  }
}

function textFilesUnder(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return textFilesUnder(full);
    return TEXT_FILE.test(entry.name) ? [full] : [];
  });
}

function checkServerHosts(dir, pluginName, errors) {
  const serverFolder = path.join(dir, SERVER_DIR);
  if (!fs.existsSync(serverFolder)) return;
  const reached = new Map();
  for (const file of textFilesUnder(serverFolder)) {
    const rel = path.relative(dir, file).split(path.sep).join('/');
    for (const [, host] of fs.readFileSync(file, 'utf8').matchAll(SERVER_HOST)) {
      reached.set(host.toLowerCase().replace(/\$\{[^}]*\}/g, '*'), rel);
    }
  }
  if (reached.size === 0) return;
  const listed = listedHosts(dir, pluginName, errors, 'the local server reaches the network');
  if (!listed) return;
  for (const [host, rel] of reached) {
    if (!listed.has(host)) errors.push(`${pluginName}: ${rel} reaches ${host}, which hosts.json lacks`);
  }
}

// The plugin declares no Notion server: Notion comes only from her own connector.
function checkNotionServers(dir, manifest, pluginName, errors) {
  const declared = [];
  const mcpFile = path.join(dir, '.mcp.json');
  if (fs.existsSync(mcpFile)) declared.push(['.mcp.json', fs.readFileSync(mcpFile, 'utf8')]);
  if (manifest.mcpServers) declared.push(['plugin.json mcpServers', JSON.stringify(manifest.mcpServers)]);
  for (const [where, text] of declared.filter(([, t]) => /notion/i.test(t))) {
    errors.push(`${pluginName}: ${where} declares a Notion server (Notion is reached only through her own connector)`);
  }
}

// Development material stays outside the package (ADR 0005). Matched by path relative
// to the plugin root.
const DEV_TOP_LEVEL = new Set(['wiki', 'raw', 'estado', 'tests', 'test', 'bin', 'PROJETO.md', 'GLOSSARIO.md', 'ROADMAP.md']);
const DEV_ANYWHERE = new Set(['node_modules', '.git']);
const TEST_FILE = /\.(test|spec|seam)\.[^.]+$/;

// Platform cap for an installed plugin (ADR 0005).
const MAX_FILES = 5000;
const MAX_BYTES = 200 * 1024 * 1024;

function checkPackageContents(dir, pluginName, errors, serviceKeyNames) {
  let files = 0;
  let bytes = 0;
  const markdown = [];
  const walk = (current, rel) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      const isDev = (!rel && DEV_TOP_LEVEL.has(entry.name))
        || DEV_ANYWHERE.has(entry.name)
        || (entry.isFile() && TEST_FILE.test(entry.name));
      if (isDev) {
        errors.push(`${pluginName}: package contains development material "${relPath}"`);
        continue;
      }
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, relPath);
      else {
        files += 1;
        bytes += fs.statSync(full).size;
        if (entry.name.endsWith('.md')) markdown.push(full);
        if (TEXT_FILE.test(entry.name)) {
          checkNotionTools(full, relPath, pluginName, errors);
          checkHiggsfieldKeyPath(full, relPath, pluginName, errors);
          checkRenderWithoutCrf(full, relPath, pluginName, errors);
          checkRenderFlagsOnlyInAnswers(full, relPath, pluginName, errors);
          checkUpstreamLeftovers(full, relPath, pluginName, errors);
          if (relPath !== MANIFEST_FILE && !relPath.startsWith(`${SERVER_DIR}/`)) {
            checkServiceKeyNames(full, relPath, serviceKeyNames, pluginName, errors);
          }
        }
      }
    }
  };
  walk(dir, '');
  for (const file of markdown) checkLinks(dir, file, pluginName, errors);
  if (files > MAX_FILES) errors.push(`${pluginName}: package has ${files} files (limit ${MAX_FILES})`);
  if (bytes > MAX_BYTES) errors.push(`${pluginName}: package is ${bytes} bytes (limit ${MAX_BYTES})`);
}

// Markdown text with fenced code blocks and inline code removed, so example links in
// code are not treated as real links.
function prose(text) {
  return text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
}

// GitHub heading anchors, including the -1, -2 suffixes of repeated headings.
function anchors(file) {
  const seen = new Map();
  const result = new Set();
  for (const [, heading] of prose(fs.readFileSync(file, 'utf8')).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const slug = heading.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    result.add(count ? `${slug}-${count}` : slug);
  }
  return result;
}

// Every relative link must resolve inside the package: an installed plugin carries
// nothing from the repo around it.
function checkLinks(pluginDir, file, pluginName, errors) {
  const where = `${pluginName}: ${path.relative(pluginDir, file).split(path.sep).join('/')}`;
  for (const [, target] of prose(fs.readFileSync(file, 'utf8')).matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // https:, mailto:, …
    const [rawPath, anchor] = target.split('#');
    const resolved = rawPath ? path.resolve(path.dirname(file), decodeURIComponent(rawPath)) : file;
    if (path.relative(pluginDir, resolved).startsWith('..')) {
      errors.push(`${where}: link leaves the package "${target}"`);
    } else if (!fs.existsSync(resolved)) {
      errors.push(`${where}: broken link "${target}"`);
    } else if (anchor && resolved.endsWith('.md') && !anchors(resolved).has(anchor)) {
      errors.push(`${where}: broken link "${target}" (no such heading)`);
    }
  }
}

// Reads the YAML frontmatter of an agent file as flat `key: value` pairs.
// A block list (`tools:` followed by `  - Read` lines) becomes a comma-joined string.
function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const fields = {};
  if (!match) return fields;
  let lastKey = null;
  for (const line of match[1].split(/\r?\n/)) {
    const item = /^\s+-\s*(.+)$/.exec(line);
    if (item && lastKey) {
      fields[lastKey] = [fields[lastKey], item[1].trim()].filter(Boolean).join(', ');
      continue;
    }
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (pair) {
      lastKey = pair[1];
      fields[lastKey] = pair[2].trim();
    }
  }
  return fields;
}

// The slash commands the spec gives her. Every other skill is an Esteira step the Diretor routes
// to, so it stays off her menu with `user-invocable: false`.
const SLASH_COMMANDS = new Set(['estudio', 'novo-projeto', 'projetos', 'editar-projeto', 'novo-video', 'perfil']);

// A pinned model and effort (spec story 80), so a session-level change leaves cost and quality
// predictable. Aliases (opus, sonnet, inherit…) drift with releases; the spec pins full IDs.
function checkPinnedModel(fields, where, errors) {
  for (const key of ['model', 'effort']) {
    if (!fields[key]) errors.push(`${where}: missing "${key}"`);
  }
  if (fields.model && !fields.model.startsWith('claude-')) {
    errors.push(`${where}: "model" must be a full model ID (claude-…), got "${fields.model}"`);
  }
}

// Skills run the Diretor and the Entrevistador on the main thread, pinned like the personas
// (Opus 5.6 `medium`, `high` in `novo-video`); only the spec's slash commands show up in her menu.
function checkSkills(dir, pluginName, errors) {
  const skillsDir = path.join(dir, 'skills');
  if (!fs.existsSync(skillsDir)) return;
  for (const name of fs.readdirSync(skillsDir)) {
    const file = path.join(skillsDir, name, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const fields = frontmatter(text);
    checkPinnedModel(fields, `${pluginName}: skills/${name}/SKILL.md`, errors);
    for (const placeholder of new Set(text.match(/\$\d+/g) ?? [])) {
      errors.push(`${pluginName}: skills/${name}/SKILL.md: "${placeholder}" is replaced by an argument when the skill loads with arguments; write the amount as "USD ${placeholder.slice(1)}"`);
    }
    if (SLASH_COMMANDS.has(name)) continue;
    if (fields['user-invocable'] !== 'false') {
      errors.push(`${pluginName}: skills/${name}/SKILL.md: not a slash command of the spec; set "user-invocable: false" to keep it off her menu`);
    }
  }
}

const REQUIRED_PERSONAS = ['social-media.md', 'verificador-de-fatos.md', 'critico-de-roteiro.md', 'critico-do-espectador.md', 'pesquisador-de-arquivo.md', 'estrategista-de-embalagem.md', 'analista-do-canal.md', 'animador-3d.md', 'critico-de-3d.md', 'autor-de-ficcao.md', 'compositor.md', 'critico-de-ficcao.md'];
const PINNED_PERSONAS = {
  'critico-de-roteiro.md': { model: 'claude-opus-5-6' },
  'critico-do-espectador.md': { model: 'claude-sonnet-5-6' },
  'estrategista-de-embalagem.md': { model: 'claude-opus-5-6' },
  'analista-do-canal.md': { model: 'claude-opus-5-6', tools: 'Bash, Read' },
  'animador-3d.md': { model: 'claude-opus-5-6', effort: 'xhigh' },
  'critico-de-3d.md': { model: 'claude-opus-5-6', effort: 'xhigh', tools: 'Bash, Read' },
  'autor-de-ficcao.md': { model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read, Write' },
  'compositor.md': { model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read' },
  'critico-de-ficcao.md': { model: 'claude-opus-5-6', effort: 'medium', tools: 'Bash, Read' },
  'pesquisador-de-arquivo.md': {
    model: 'claude-sonnet-5-6', effort: 'medium', tools: 'Bash, Read, Write, WebFetch, WebSearch', color: 'green',
  },
};

const sortedList = (value) => value.split(',').map((item) => item.trim()).filter(Boolean).sort().join(', ');

function checkPinnedFields(fields, file, where, errors) {
  for (const [key, expected] of Object.entries(PINNED_PERSONAS[file] ?? {})) {
    if (fields[key] && sortedList(fields[key]) !== sortedList(expected)) {
      errors.push(`${where}: "${key}" must be ${expected}, got "${fields[key]}"`);
    }
  }
}

function checkPersonas(dir, pluginName, errors) {
  const agentsDir = path.join(dir, 'agents');
  for (const file of REQUIRED_PERSONAS.filter((f) => !fs.existsSync(path.join(agentsDir, f)))) {
    errors.push(`${pluginName}: agents/${file} is missing (a required persona)`);
  }
  if (!fs.existsSync(agentsDir)) return;
  const criticByColor = new Map();
  for (const file of fs.readdirSync(agentsDir).filter((f) => f.endsWith('.md'))) {
    const fields = frontmatter(fs.readFileSync(path.join(agentsDir, file), 'utf8'));
    const where = `${pluginName}: agents/${file}`;
    checkPinnedModel(fields, where, errors);
    checkPinnedFields(fields, file, where, errors);
    // The display color in the task list and transcript: Claude Code accepts only these eight.
    if (!fields.color) errors.push(`${where}: missing "color"`);
    else if (!AGENT_COLORS.includes(fields.color)) {
      errors.push(`${where}: "color" must be one of ${AGENT_COLORS.join(', ')}, got "${fields.color}"`);
    }
    // An agent without `tools` inherits every tool: editing ones, and her Notion connector.
    const tools = (fields.tools ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    if (CRITICOS.has(fields.name || path.basename(file, '.md'))) {
      if (tools.length === 0) errors.push(`${where}: Crítico must declare a "tools" allowlist`);
      for (const tool of tools.filter((t) => EDITING_TOOLS.has(t))) {
        errors.push(`${where}: Crítico must not have editing tool "${tool}"`);
      }
      if (AGENT_COLORS.includes(fields.color)) {
        const sharedWith = criticByColor.get(fields.color);
        if (sharedWith) errors.push(`${where}: Crítico color "${fields.color}" is also the color of ${sharedWith}`);
        else criticByColor.set(fields.color, fields.name || path.basename(file, '.md'));
      }
    } else if (tools.length === 0) {
      errors.push(`${where}: persona must declare a "tools" allowlist (without one it inherits every tool, her Notion connector included)`);
    }
    // Only the Diretor and the Entrevistador, on the main thread, read Notion; personas read
    // only the Resumo Notion.
    for (const tool of tools.filter((t) => /notion/i.test(t))) errors.push(`${where}: persona must not hold Notion tool "${tool}"`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const verdict = checkMarketplace(path.resolve(process.argv[2] ?? defaultRoot));
  process.stdout.write(`${JSON.stringify(verdict, null, 2)}\n`);
  process.exit(verdict.ok ? 0 : 1);
}
