#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runPrint, runSession } from './host.mjs';
import { BURST_FILES, SCENARIOS, VIDEO_FOLDER } from './cenarios.mjs';
import { PLUGIN_NAME, hooksDeclaration, writeProbePlugin } from './plugin.mjs';

const USAGE = [
  'usage: node scripts/painel-sonda/gravar.mjs <scenario> --surface <wsl-app|wsl-cli|windows-app> --out <folder>',
  '       [--without-node] [--without-hooks] [--without-git] [--rejected-script] [--keep] [--plugin <folder>] [--model <name>] [--timeout <seconds>] [--node-source <path>]',
  `scenarios: ${Object.keys(SCENARIOS).join(', ')}`,
].join('\n');

const SECOND = 1000;

const windowsNode = () => spawnSync('wslpath', ['-u', windowsOutput('where node.exe').split('\n')[0].trim()], { encoding: 'utf8' }).stdout.trim();

const FLAGS = ['without-node', 'without-hooks', 'without-git', 'rejected-script', 'keep'];

const argsOf = (argv) => {
  const [scenario, ...rest] = argv;
  const options = { scenario };
  for (let i = 0; i < rest.length; i += 1) {
    const key = rest[i].replace(/^--/, '');
    options[key] = FLAGS.includes(key) ? true : rest[(i += 1)];
  }
  return options;
};

const windowsOutput = (command) => spawnSync('cmd.exe', ['/c', command], { cwd: '/mnt/c', encoding: 'utf8' }).stdout.trim();

const windowsTemp = () => spawnSync('wslpath', ['-u', windowsOutput('echo %TEMP%')], { encoding: 'utf8' }).stdout.trim();

const windowsPath = (posixPath) => spawnSync('wslpath', ['-w', posixPath], { encoding: 'utf8' }).stdout.trim();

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

function placeNode(dataFolder, surface, nodeSource) {
  const target = path.join(dataFolder, 'runtime', 'node');
  if (surface === 'windows-app') {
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

const usesTool = (message) => message.type === 'assistant' && message.message?.content?.some((block) => block.type === 'tool_use');

const interruptTrigger = (scenario) => (message) => (scenario.interruptOn === 'tool_use' && usesTool(message))
  || (scenario.interruptOn === 'permission_request' && message.type === 'control_request');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const options = argsOf(process.argv.slice(2));
  const scenario = SCENARIOS[options.scenario];
  const { surface = 'wsl-app', out } = options;
  if (!scenario || !out) {
    console.error(USAGE);
    return 2;
  }
  const windows = surface === 'windows-app';
  const root = fs.mkdtempSync(path.join(windows ? windowsTemp() : os.tmpdir(), 'sonda-'));
  const config = path.join(root, 'config');
  const work = path.join(root, 'Meu Estúdio');
  const plugin = path.join(root, 'plugin');
  const log = path.join(root, 'eventos.jsonl');
  const debugFile = path.join(root, 'depuracao.log');
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(config, { recursive: true });
  seedWork(work, options['rejected-script']);
  if (!options.plugin) {
    writeProbePlugin(plugin);
    const declaration = options['without-hooks'] ? { hooks: {} } : hooksDeclaration();
    fs.writeFileSync(path.join(plugin, 'hooks', 'hooks.json'), `${JSON.stringify(declaration, null, 2)}\n`);
  }
  if (!options['without-node']) {
    const nodeSource = options['node-source'] ?? (windows ? windowsNode() : path.join(os.homedir(), '.cache', 'estudio', 'test-dados', 'runtime', 'node'));
    placeNode(path.join(config, 'plugins', 'data', `${PLUGIN_NAME}-inline`), surface, nodeSource);
  }

  const realBinary = binaryOf(surface);
  const withoutGit = windows && options['without-git'];
  const wrapper = path.join(root, 'sem-git.cmd');
  if (withoutGit) {
    fs.writeFileSync(wrapper, `@echo off\r\nset "PATH=C:\\Windows\\System32;C:\\Windows;C:\\Windows\\System32\\WindowsPowerShell\\v1.0"\r\n"${windowsPath(realBinary)}" %*\r\n`);
  }
  const binary = withoutGit ? 'cmd.exe' : realBinary;
  const prefix = withoutGit ? ['/c', windowsPath(wrapper)] : [];
  const asPath = (p) => (windows ? windowsPath(p) : p);
  const common = ['--model', options.model ?? 'haiku', '--plugin-dir', asPath(options.plugin ?? plugin), '--debug-file', asPath(debugFile)];
  const env = {
    ...process.env,
    CLAUDE_CONFIG_DIR: config,
    SONDA_LOG: log,
    CLAUDE_CODE_ENTRYPOINT: surface === 'wsl-cli' ? 'cli' : 'claude-desktop',
    CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL: 'true',
  };
  if (windows) {
    env.WSLENV = [env.WSLENV, 'CLAUDE_CONFIG_DIR/p', 'SONDA_LOG/p', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL'].filter(Boolean).join(':');
  }
  const timeoutMs = Number(options.timeout ?? 600) * SECOND;
  const version = spawnSync(binary, [...prefix, '--version'], { env, encoding: 'utf8' }).stdout.trim();
  const started = Date.now();
  let outcome;
  if (surface === 'wsl-cli') {
    outcome = await runPrint({
      binary,
      args: [...prefix, '-p', '--output-format', 'stream-json', '--verbose', '--include-hook-events', ...common, '--', scenario.prompts[0]],
      env,
      cwd: work,
      timeoutMs,
    });
  } else {
    outcome = await runSession({
      binary,
      args: [
        ...prefix, '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json',
        '--permission-prompt-tool=stdio', '--permission-mode=default', '--setting-sources=user,project,local',
        '--include-partial-messages', '--replay-user-messages', '--include-hook-events', '--await-initialize', ...common,
      ],
      env,
      cwd: work,
      prompts: scenario.prompts,
      minResults: scenario.minResults,
      timeoutMs,
      interruptDelayMs: scenario.interruptDelayMs,
      shouldInterrupt: interruptTrigger(scenario),
      decide: async (request) => {
        await wait(scenario.answerDelayMs ?? 0);
        if (scenario.answer === 'deny') return { behavior: 'deny', message: 'Negado pela sonda.' };
        if (request.tool_name === 'AskUserQuestion') {
          const [first] = request.input.questions;
          return { behavior: 'allow', updatedInput: { ...request.input, answers: { [first.question]: first.options[0].label } } };
        }
        return { behavior: 'allow', updatedInput: request.input };
      },
    });
  }
  const elapsedMs = Date.now() - started;
  const hookLog = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'fluxo.jsonl'), outcome.messages.map((m) => JSON.stringify(m)).join('\n'));
  fs.writeFileSync(path.join(out, 'eventos.jsonl'), hookLog.map((line) => JSON.stringify(line)).join('\n'));
  if (fs.existsSync(debugFile)) fs.copyFileSync(debugFile, path.join(out, 'depuracao.log'));
  const summary = {
    surface,
    scenario: options.scenario,
    binary: realBinary,
    version,
    model: options.model ?? 'haiku',
    elapsedMs,
    exit: { code: outcome.code, signal: outcome.signal },
    stderr: outcome.stderr.slice(0, 2000),
    flags: { semNode: Boolean(options['without-node']), semHooks: Boolean(options['without-hooks']) },
    ...summaryOf(outcome.messages, hookLog),
    sandbox: root,
  };
  fs.writeFileSync(path.join(out, 'resumo.json'), `${JSON.stringify(summary, null, 2)}\n`);
  if (!options.keep) fs.rmSync(root, { recursive: true, force: true });
  console.log(JSON.stringify({ ...summary, respostasDeHook: summary.respostasDeHook.length }, null, 2));
  return outcome.code === 0 ? 0 : 1;
}

process.exitCode = await main();
