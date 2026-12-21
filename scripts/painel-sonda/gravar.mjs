#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseOptions } from './argumentos.mjs';
import { BURST_FILES, SCENARIOS, VIDEO_FOLDER } from './cenarios.mjs';
import { runPrint, runSession } from './host.mjs';
import { seedEstudio } from './estudio.mjs';
import { PLUGIN_NAME, copyRealPlugin, hooksDeclaration, writeProbePlugin } from './plugin.mjs';

const USAGE = [
  'usage: node scripts/painel-sonda/gravar.mjs <scenario> --surface <wsl-app|wsl-cli|windows-app> --out <folder>',
  '       [--without-node] [--without-hooks] [--without-git] [--rejected-script] [--keep] [--plugin <folder>] [--model <name>] [--timeout <seconds>] [--node-source <path>]',
  `scenarios: ${Object.keys(SCENARIOS).join(', ')}`,
].join('\n');

const SECOND = 1000;
const FLAGS = ['without-node', 'without-hooks', 'without-git', 'rejected-script', 'keep'];
const WINDOWS_PATH_WITHOUT_GIT = 'C:\\Windows\\System32;C:\\Windows;C:\\Windows\\System32\\WindowsPowerShell\\v1.0';
const SHARED_WITH_WINDOWS = ['CLAUDE_CONFIG_DIR/p', 'SONDA_LOG/p', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL'];

const windowsOutput = (command) => spawnSync('cmd.exe', ['/c', command], { cwd: '/mnt/c', encoding: 'utf8' }).stdout.trim();

const windowsTemp = () => spawnSync('wslpath', ['-u', windowsOutput('echo %TEMP%')], { encoding: 'utf8' }).stdout.trim();

const windowsPath = (posixPath) => spawnSync('wslpath', ['-w', posixPath], { encoding: 'utf8' }).stdout.trim();

const windowsNode = () => spawnSync('wslpath', ['-u', windowsOutput('where node.exe').split('\n')[0].trim()], { encoding: 'utf8' }).stdout.trim();

const newest = (folder) => fs.readdirSync(folder).sort().reverse()[0];

function binaryOf(surface) {
  if (surface === 'wsl-cli') return 'claude';
  if (surface === 'wsl-app') {
    const folder = path.join(os.homedir(), '.claude', 'remote', 'ccd-cli');
    return path.join(folder, newest(folder));
  }
  const versions = `/mnt/c/Users/${windowsOutput('echo %USERNAME%')}/AppData/Roaming/Claude/claude-code`;
  const version = path.join(versions, newest(versions));
  return path.join(version, newest(version), 'claude.exe');
}

function placeNode(dataFolder, windows, nodeSource) {
  const target = path.join(dataFolder, 'runtime', 'node');
  if (windows) {
    fs.mkdirSync(path.join(target, 'bin'), { recursive: true });
    fs.copyFileSync(nodeSource, path.join(target, 'bin', 'node.exe'));
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.symlinkSync(nodeSource, target, 'dir');
}

function seedWork(work, rejected) {
  const video = path.join(work, ...VIDEO_FOLDER.split('/'));
  fs.mkdirSync(video, { recursive: true });
  fs.writeFileSync(path.join(video, 'roteiro.md'), `${rejected ? 'Um roteiro que começa sem gancho' : 'ok'}\nUm roteiro de teste, sem nada privado.\n`);
  for (let i = 1; i <= BURST_FILES; i += 1) {
    fs.writeFileSync(path.join(work, `a${String(i).padStart(2, '0')}.txt`), `linha ${i}\n`);
  }
}

const nodeOf = (sandbox) => path.join(sandbox.config, 'plugins', 'data', `${PLUGIN_NAME}-inline`, 'runtime', 'node', 'bin', 'node');

function prepareSandbox(options, windows, scenario) {
  const root = fs.mkdtempSync(path.join(windows ? windowsTemp() : os.tmpdir(), 'sonda-'));
  const sandbox = {
    root,
    config: path.join(root, 'config'),
    work: path.join(root, 'Meu Estúdio'),
    plugin: options.plugin ?? path.join(root, 'plugin'),
    log: path.join(root, 'eventos.jsonl'),
    debugFile: path.join(root, 'depuracao.log'),
  };
  fs.mkdirSync(sandbox.work, { recursive: true });
  fs.mkdirSync(sandbox.config, { recursive: true });
  if (scenario.seed) seedEstudio(sandbox.work, scenario.seed);
  else seedWork(sandbox.work, options['rejected-script']);
  if (scenario.seed && !options.plugin) {
    copyRealPlugin(sandbox.plugin);
  } else if (!options.plugin) {
    writeProbePlugin(sandbox.plugin);
    const declaration = options['without-hooks'] ? { hooks: {} } : hooksDeclaration();
    fs.writeFileSync(path.join(sandbox.plugin, 'hooks', 'hooks.json'), `${JSON.stringify(declaration, null, 2)}\n`);
  }
  if (!options['without-node']) {
    const nodeSource = options['node-source'] ?? (windows ? windowsNode() : path.join(os.homedir(), '.cache', 'estudio', 'test-dados', 'runtime', 'node'));
    placeNode(path.join(sandbox.config, 'plugins', 'data', `${PLUGIN_NAME}-inline`), windows, nodeSource);
  }
  return sandbox;
}

function launchOf(options, surface, sandbox) {
  const windows = surface === 'windows-app';
  const asPath = (p) => (windows ? windowsPath(p) : p);
  const binary = binaryOf(surface);
  const wrapper = path.join(sandbox.root, 'sem-git.cmd');
  const withoutGit = windows && options['without-git'];
  if (withoutGit) {
    fs.writeFileSync(wrapper, `@echo off\r\nset "PATH=${WINDOWS_PATH_WITHOUT_GIT}"\r\n"${windowsPath(binary)}" %*\r\n`);
  }
  const env = {
    ...process.env,
    CLAUDE_CONFIG_DIR: sandbox.config,
    SONDA_LOG: sandbox.log,
    CLAUDE_CODE_ENTRYPOINT: surface === 'wsl-cli' ? 'cli' : 'claude-desktop',
    CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL: 'true',
  };
  if (windows) env.WSLENV = [env.WSLENV, ...SHARED_WITH_WINDOWS].filter(Boolean).join(':');
  return {
    realBinary: binary,
    binary: withoutGit ? 'cmd.exe' : binary,
    prefix: withoutGit ? ['/c', windowsPath(wrapper)] : [],
    common: ['--model', options.model ?? 'haiku', '--plugin-dir', asPath(sandbox.plugin), '--debug-file', asPath(sandbox.debugFile)],
    env,
  };
}

const usesTool = (message) => message.type === 'assistant' && message.message?.content?.some((block) => block.type === 'tool_use');

const interruptTrigger = (scenario) => (message) => (scenario.interruptOn === 'tool_use' && usesTool(message))
  || (scenario.interruptOn === 'permission_request' && message.type === 'control_request');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const permissionDecider = (scenario) => async (request) => {
  await wait(scenario.answerDelayMs ?? 0);
  if (scenario.answer === 'deny') return { behavior: 'deny', message: 'Negado pela sonda.' };
  if (request.tool_name === 'AskUserQuestion') {
    const [first] = request.input.questions;
    return { behavior: 'allow', updatedInput: { ...request.input, answers: { [first.question]: first.options[0].label } } };
  }
  return { behavior: 'allow', updatedInput: request.input };
};

function runScenario(scenario, surface, launch, sandbox, timeoutMs) {
  if (surface === 'wsl-cli') {
    return runPrint({
      binary: launch.binary,
      args: ['-p', '--output-format', 'stream-json', '--verbose', '--include-hook-events', ...launch.common, '--', scenario.prompts[0]],
      env: launch.env,
      cwd: sandbox.work,
      timeoutMs,
    });
  }
  return runSession({
    binary: launch.binary,
    args: [
      ...launch.prefix, '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json',
      '--permission-prompt-tool=stdio', '--permission-mode=default', '--setting-sources=user,project,local',
      '--include-partial-messages', '--replay-user-messages', '--include-hook-events', '--await-initialize', ...launch.common,
      ...(scenario.allowedTools ? ['--allowedTools', scenario.allowedTools.join(' ')] : []),
    ],
    env: launch.env,
    cwd: sandbox.work,
    prompts: scenario.prompts,
    minResults: scenario.minResults,
    timeoutMs,
    interruptDelayMs: scenario.interruptDelayMs,
    shouldInterrupt: interruptTrigger(scenario),
    decide: permissionDecider(scenario),
  });
}

function summaryOf(messages, hookLog) {
  const counts = {};
  for (const { evento } of hookLog) counts[evento.hook_event_name] = (counts[evento.hook_event_name] ?? 0) + 1;
  return {
    eventosRecebidos: counts,
    respostasDeHook: messages.filter((m) => m.type === 'system' && m.subtype === 'hook_response').map((m) => ({
      hook: m.hook_name, saida: m.output ?? '', codigo: m.exit_code, resultado: m.outcome,
    })),
    resultados: messages.filter((m) => m.type === 'result').map((m) => ({ subtype: m.subtype, is_error: m.is_error, result: m.result })),
  };
}

function writeRecording({
  out, outcome, hookLog, sandbox, summary,
}) {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'fluxo.jsonl'), outcome.messages.map((m) => JSON.stringify(m)).join('\n'));
  fs.writeFileSync(path.join(out, 'eventos.jsonl'), hookLog.map((line) => JSON.stringify(line)).join('\n'));
  if (fs.existsSync(sandbox.debugFile)) fs.copyFileSync(sandbox.debugFile, path.join(out, 'depuracao.log'));
  fs.writeFileSync(path.join(out, 'resumo.json'), `${JSON.stringify(summary, null, 2)}\n`);
}

async function main() {
  const [scenarioName, ...rest] = process.argv.slice(2);
  const options = parseOptions(rest, FLAGS);
  const scenario = SCENARIOS[scenarioName];
  const { surface = 'wsl-app', out } = options;
  if (!scenario || !out) {
    console.error(USAGE);
    return 2;
  }
  const sandbox = prepareSandbox(options, surface === 'windows-app', scenario);
  const launch = launchOf(options, surface, sandbox);
  const prompts = typeof scenario.prompts === 'function'
    ? scenario.prompts({ work: sandbox.work, plugin: sandbox.plugin, node: nodeOf(sandbox) })
    : scenario.prompts;
  const version = spawnSync(launch.binary, [...launch.prefix, '--version'], { env: launch.env, encoding: 'utf8' }).stdout.trim();
  const started = Date.now();
  const outcome = await runScenario({ ...scenario, prompts }, surface, launch, sandbox, Number(options.timeout ?? 600) * SECOND);
  const elapsedMs = Date.now() - started;
  const hookLog = fs.existsSync(sandbox.log) ? fs.readFileSync(sandbox.log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
  const summary = {
    surface,
    scenario: scenarioName,
    binary: launch.realBinary,
    version,
    model: options.model ?? 'haiku',
    elapsedMs,
    exit: { code: outcome.code, signal: outcome.signal },
    stderr: outcome.stderr.slice(0, 2000),
    flags: { semNode: Boolean(options['without-node']), semHooks: Boolean(options['without-hooks']) },
    ...summaryOf(outcome.messages, hookLog),
    sandbox: sandbox.root,
  };
  writeRecording({
    out, outcome, hookLog, sandbox, summary,
  });
  if (!options.keep) fs.rmSync(sandbox.root, { recursive: true, force: true });
  console.log(JSON.stringify({ ...summary, respostasDeHook: summary.respostasDeHook.length }, null, 2));
  return outcome.code === 0 ? 0 : 1;
}

process.exitCode = await main();
