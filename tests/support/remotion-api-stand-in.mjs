import fs from 'node:fs';
import path from 'node:path';
import { readLogLines } from './log-lines.mjs';

const writePackage = (root, name, files) => {
  const folder = path.join(root, 'node_modules', ...name.split('/'));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ name, version: '4.0.547', main: 'index.js' }));
  Object.entries(files).forEach(([file, text]) => fs.writeFileSync(path.join(folder, file), text));
};

const bundlerSource = (log) => `const fs = require('node:fs');
const path = require('node:path');
exports.bundle = async (options) => {
  await new Promise((resolve) => { setTimeout(resolve, Number(process.env.ESTUDIO_STAND_IN_BUNDLE_MS ?? 0)); });
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ call: 'bundle', entryPoint: options.entryPoint, rootDir: options.rootDir, outDir: options.outDir, rspack: options.rspack, publicDir: options.publicDir ?? null, publicFolderExists: options.publicDir ? fs.existsSync(options.publicDir) : false }) + '\\n');
  fs.mkdirSync(options.outDir, { recursive: true });
  fs.writeFileSync(path.join(options.outDir, 'index.html'), '<html></html>');
  return options.outDir;
};
`;

const binariesSource = (binaries) => `exports.RenderInternals = {
  getExecutablePath: ({ type }) => path.join(${JSON.stringify(binaries)}, type === 'compositor' ? 'remotion' : type),
  makeFileExecutableIfItIsNot: () => {},
};
`;

const rendererSource = (log, binaries) => `const fs = require('node:fs');
const path = require('node:path');
const record = (entry) => fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(entry) + '\\n');
const publicLinkOf = (serveUrl) => {
  try { return fs.readlinkSync(path.join(serveUrl, 'public')); } catch { return null; }
};
exports.openBrowser = async (browser, options) => {
  console.log('Downloading the browser');
  record({ call: 'openBrowser', browser, logLevel: options?.logLevel ?? null });
  return { close: async (closing) => record({ call: 'close', silent: closing?.silent ?? null }) };
};
exports.selectComposition = async (options) => {
  record({ call: 'selectComposition', id: options.id, inputProps: options.inputProps, browserGiven: Boolean(options.puppeteerInstance), serveUrl: options.serveUrl });
  return { id: options.id, width: 1080, height: 1920, fps: 30, durationInFrames: 90, props: options.inputProps };
};
exports.renderStill = async (options) => {
  record({ call: 'renderStill', id: options.composition.id, frame: options.frame, output: options.output, inputProps: options.inputProps, imageFormat: options.imageFormat, overwrite: options.overwrite, browserGiven: Boolean(options.puppeteerInstance), serveUrl: options.serveUrl, publicLink: publicLinkOf(options.serveUrl) });
  if (process.env.ESTUDIO_STAND_IN_FAIL_FRAME === String(options.frame)) throw new Error('the browser stopped answering at frame ' + options.frame);
  fs.writeFileSync(options.output, 'still of ' + options.composition.id + ' at frame ' + options.frame);
  return { buffer: null, contentType: 'image/png' };
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
exports.renderMedia = async (options) => {
  record({ call: 'renderMedia', id: options.composition.id, output: options.outputLocation, codec: options.codec, frameRange: options.frameRange ?? null, muted: options.muted ?? false, concurrency: options.concurrency ?? null, videoBitrate: options.videoBitrate ?? null, hardwareAcceleration: options.hardwareAcceleration ?? null, pixelFormat: options.pixelFormat ?? null, proResProfile: options.proResProfile ?? null, imageFormat: options.imageFormat ?? null, inputProps: options.inputProps, overwrite: options.overwrite, browserGiven: Boolean(options.puppeteerInstance), serveUrl: options.serveUrl });
  if (process.env.ESTUDIO_STAND_IN_FAIL_OUTPUT === path.basename(options.outputLocation)) throw new Error('the encoder stopped at ' + path.basename(options.outputLocation));
  if (process.env.ESTUDIO_STAND_IN_KILL_OUTPUT === path.basename(options.outputLocation)) {
    fs.writeFileSync(options.outputLocation, 'half of a render');
    process.kill(process.pid, 'SIGKILL');
  }
  await pause(25);
  fs.writeFileSync(options.outputLocation, 'render of ' + options.composition.id + ' frames ' + JSON.stringify(options.frameRange ?? null));
  record({ call: 'renderMediaDone', output: options.outputLocation });
  return { buffer: null, slowestFrames: [], contentType: 'video/mp4' };
};
${binaries ? binariesSource(binaries) : ''}`;

export function installRemotionApiStandIn(root, { binaries = null } = {}) {
  const log = path.join(root, 'remotion-api.log');
  writePackage(root, '@remotion/cli', { 'remotion-cli.js': '' });
  writePackage(root, '@remotion/bundler', { 'index.js': bundlerSource(log) });
  writePackage(root, '@remotion/renderer', { 'index.js': rendererSource(log, binaries) });
  writePackage(root, 'remotion', {});
  writePackage(root, 'react', {});
  const calls = (name) => readLogLines(log).filter(({ call }) => call === name);
  return { log, calls, allCalls: () => readLogLines(log) };
}
