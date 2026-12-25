// Third-party material in the estudio package (ticket #23): the frame sampler vendored from
// the MIT `watch` skill and the Remotion rules distilled in our own words. These tests read
// the package as files and assert on what an installed plugin would carry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { assetOf } from './support/release-assets.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
const manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8'));

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('every verbatim-vendored file still matches the sha256 its manifest records', () => {
  const verbatim = manifest.sources.filter((source) => source.mode === 'vendored-subset').flatMap((source) => source.files ?? []);
  assert.ok(verbatim.length >= 3, 'the sampler, its runtime helper and the MIT LICENSE are vendored verbatim');
  for (const file of verbatim) {
    const local = path.join(pluginRoot, file.path);
    assert.ok(fs.existsSync(local), `vendor.json lists ${file.path}, which is missing`);
    assert.equal(sha256(local), file.sha256, `${file.path} drifted from upstream without a vendor.json update`);
  }
});

test('each upstream is pinned to a full commit SHA, or to the sha256 of its archive, with its license', () => {
  for (const source of manifest.sources) {
    if (source.archiveSha256) assert.match(source.archiveSha256, /^[0-9a-f]{64}$/, `${source.id}: pin the archive sha256`);
    else assert.match(source.sha, /^[0-9a-f]{40}$/, `${source.id}: pin a full commit SHA`);
    assert.ok(source.license, `${source.id}: name the license`);
  }
});

// ---- the mirrored speech model (ticket #31, ADR 0006) ----

const MODEL_FILES = ['model.bin', 'config.json', 'tokenizer.json', 'vocabulary.json', 'preprocessor_config.json'];

test('the speech-model source is a pinned mirror: upstream, commit, license and five checksummed Release files', () => {
  const model = manifest.sources.find((s) => s.id === 'speech-model');
  assert.ok(model, 'vendor.json has a speech-model source');
  assert.equal(model.mode, 'mirrored');
  assert.equal(model.owner, 'mobiuslabsgmbh');
  assert.equal(model.repo, 'faster-whisper-large-v3-turbo');
  assert.equal(model.sha, '0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf');
  assert.equal(model.license, 'MIT');
  assert.deepEqual(model.files.map((f) => f.name).sort(), [...MODEL_FILES].sort());
  for (const file of model.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.name}: sha256`);
    assert.match(file.url, /^https:\/\/github\.com\/rodrigorjsf\/studio\/releases\/download\/modelo-large-v3-turbo-0a363e9\/[^/]+$/, `${file.name}: Release URL`);
    assert.ok(file.url.endsWith(`/${file.name}`), `${file.name}: the URL names the file`);
  }
});

// instalar.sh and verificar.sh read this manifest with sed, not a JSON parser (the computer may
// have no Node yet), so its shape is a contract: the speech-model source is the last one, and
// each file object lists name, sha256 and url in that order.
test('the speech-model source keeps the shape the POSIX installer parses', () => {
  assert.equal(manifest.sources.at(-1).id, 'speech-model', 'speech-model is the last source');
  const text = fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8');
  const fromModel = text.slice(text.indexOf('"id": "speech-model"'));
  const objects = fromModel.match(/\{[^{}]*"name"[^{}]*\}/g) ?? [];
  assert.equal(objects.length, 5);
  for (const file of manifest.sources.at(-1).files) assert.match(file.name, /^[\w.-]+$/, `${file.name}: no spaces (the installer splits fields on whitespace)`);
  for (const object of objects) assert.match(object, /"name": "[^"]+",\s*"sha256": "[0-9a-f]{64}",\s*"url": "[^"]+"/);
});

test('the third-party notice carries the model\'s MIT attribution', () => {
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8');
  assert.match(notice, /mobiuslabsgmbh\/faster-whisper-large-v3-turbo/);
  assert.ok(notice.includes('0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf'), 'names the pinned commit');
  const section = notice.slice(notice.indexOf('## 4. Speech model'));
  assert.match(section, /Copyright \(c\) 2022 OpenAI/, 'carries the copyright line of the original model');
  assert.match(section, /Permission is hereby granted, free of charge/, 'carries the MIT license text');
});

const PIPER_VOICE_FILES = ['pt_BR-cadu-medium.onnx', 'pt_BR-cadu-medium.onnx.json', 'MODEL_CARD'];
const piperVoice = manifest.sources.find((s) => s.id === 'local-voice');

test('the local-voice source, the Piper voice a Mac keeps until the free voice is proven there, is a pinned mirror: upstream, commit, CC0 licence and its checksummed Release files with the MODEL_CARD', () => {
  assert.ok(piperVoice, 'vendor.json has a local-voice source');
  assert.equal(piperVoice.mode, 'mirrored');
  assert.equal(piperVoice.owner, 'rhasspy');
  assert.equal(piperVoice.repo, 'piper-voices');
  assert.equal(piperVoice.voice, 'pt_BR-cadu-medium');
  assert.equal(piperVoice.license, 'CC0-1.0');
  assert.match(piperVoice.sha, /^[0-9a-f]{40}$/);
  assert.deepEqual(piperVoice.files.map((f) => f.name).sort(), [...PIPER_VOICE_FILES].sort());
  for (const file of piperVoice.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.name}: sha256`);
    assert.ok(file.url.startsWith(`https://github.com/rodrigorjsf/studio/releases/download/${piperVoice.mirror.releaseTag}/`), `${file.name}: Release URL`);
    assert.ok(file.url.endsWith(`/${file.name}`), `${file.name}: the URL names the file`);
  }
});

test('the local-voice source keeps the shape the POSIX installer parses, between the kokoro-voice and local-listener sources', () => {
  const ids = manifest.sources.map((s) => s.id);
  assert.ok(ids.indexOf('kokoro-voice') < ids.indexOf('local-voice') && ids.indexOf('local-voice') < ids.indexOf('local-listener'));
  const text = fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8').replace(/\r\n/g, '\n');
  const section = text.slice(text.indexOf('"id": "local-voice"'), text.indexOf('"id": "local-listener"'));
  const objects = section.match(/\{[^{}]*"name"[^{}]*\}/g) ?? [];
  assert.equal(objects.length, PIPER_VOICE_FILES.length);
  for (const object of objects) assert.match(object, /"name": "[\w.-]+",\s*"sha256": "[0-9a-f]{64}",\s*"url": "[^"]+"/);
});

test('only the shell installer, the one a Mac runs, installs the Piper voice the manifest names; the Windows installer lists none of it', () => {
  assert.match(fs.readFileSync(path.join(pluginRoot, 'scripts', 'lib', 'ferramentas.sh'), 'utf8'), new RegExp(`^PIPER_VOICE_NAME=${piperVoice.voice}\\s*$`, 'm'));
  const windows = fs.readFileSync(path.join(pluginRoot, 'scripts', 'lib', 'ferramentas.ps1'), 'utf8') + fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.ps1'), 'utf8');
  assert.doesNotMatch(windows, /SourceFiles 'local-voice'|piper-tts==/);
});

test('the third-party notice records Piper as kept on a Mac only: the engine as fetched GPL code run apart, the voice as CC0 with its MODEL_CARD, and its sections count on from 1', () => {
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8');
  const section = notice.slice(notice.indexOf('## 8. Offline voice on a Mac'));
  assert.match(section, /piper-tts/);
  assert.match(section, /GPL-3\.0-or-later/);
  assert.match(section, /separate process/);
  assert.match(section, /nothing is bundled/i);
  assert.match(section, /CC0/);
  assert.match(section, /MODEL_CARD/);
  assert.match(section, /Mac/);
  assert.ok(section.includes(piperVoice.sha), 'names the pinned commit');
  assert.doesNotMatch(notice, /espelhar-voz/);
  const sections = [...notice.matchAll(/^## (\d+)\. /gm)].map((match) => Number(match[1]));
  assert.deepEqual(sections, sections.map((_, index) => index + 1));
});

const KOKORO_FILES = ['kokoro-v1.0.onnx', 'pm_alex.npy', 'LICENSE'];
const kokoro = manifest.sources.find((s) => s.id === 'kokoro-voice');

test('the kokoro-voice source is a pinned mirror: upstream commit, Apache-2.0 licence, the model, the pm_alex vector and the licence text checksummed on a Release', () => {
  assert.ok(kokoro, 'vendor.json has a kokoro-voice source');
  assert.equal(kokoro.mode, 'mirrored');
  assert.equal(kokoro.owner, 'thewh1teagle');
  assert.equal(kokoro.repo, 'kokoro-onnx');
  assert.equal(kokoro.voice, 'pm_alex');
  assert.equal(kokoro.license, 'Apache-2.0');
  assert.match(kokoro.sha, /^[0-9a-f]{40}$/);
  assert.deepEqual(kokoro.files.map((f) => f.name), KOKORO_FILES);
  for (const file of kokoro.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.name}: sha256`);
    assert.equal(file.url, `https://github.com/rodrigorjsf/studio/releases/download/${kokoro.mirror.releaseTag}/${file.name}`, `${file.name}: Release URL`);
  }
});

test('the kokoro-voice model has the sha256 the bake-off\'s ONNX research note records', () => {
  const note = fs.readFileSync(path.join(repoRoot, 'raw', 'research', 'tts-local-pt-br', 'bakeoff', 'onnx.md'), 'utf8');
  const recorded = note.match(/`kokoro-v1\.0\.onnx` \(fp32\) \| [\d,]+ \| `([0-9a-f]{64})`/)[1];
  assert.equal(kokoro.files.find((f) => f.name === 'kokoro-v1.0.onnx').sha256, recorded);
});

test('the kokoro-voice source keeps the shape the POSIX installer parses, before the Piper voice a Mac keeps', () => {
  const ids = manifest.sources.map((s) => s.id);
  assert.ok(ids.indexOf('kokoro-voice') < ids.indexOf('local-voice'));
  const text = fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8').replace(/\r\n/g, '\n');
  const section = text.slice(text.indexOf('"id": "kokoro-voice"'), text.indexOf('"id": "local-voice"'));
  const objects = section.match(/\{[^{}]*"name"[^{}]*\}/g) ?? [];
  assert.equal(objects.length, KOKORO_FILES.length);
  for (const object of objects) assert.match(object, /"name": "[\w.-]+",\s*"sha256": "[0-9a-f]{64}",\s*"url": "[^"\s]+"/);
});

const RUNTIME_PINS = [
  ['onnxruntime', 'ONNXRUNTIME_VERSION', 'OnnxruntimeVersion'],
  ['phonemizer', 'PHONEMIZER_VERSION', 'PhonemizerVersion'],
  ['espeakng-loader', 'ESPEAKNG_LOADER_VERSION', 'EspeakngLoaderVersion'],
];

const kokoroNotice = () => {
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8').replaceAll('\r\n', '\n');
  return notice.slice(notice.indexOf('## 7. Free offline voice'));
};

test('both installers pin the Kokoro runtime packages to the same versions, and the third-party notice names those versions', () => {
  const sh = fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.sh'), 'utf8');
  const ps = fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.ps1'), 'utf8');
  const section = kokoroNotice();
  for (const [name, shVariable, psVariable] of RUNTIME_PINS) {
    const shVersion = new RegExp(`^${shVariable}=(\\d+\\.\\d+\\.\\d+)\\s*$`, 'm').exec(sh)?.[1];
    const psVersion = new RegExp(`^\\$${psVariable} = '(\\d+\\.\\d+\\.\\d+)'`, 'm').exec(ps)?.[1];
    assert.ok(shVersion, `instalar.sh pins ${name}`);
    assert.equal(psVersion, shVersion, `${name}: instalar.ps1 pins the version instalar.sh pins`);
    assert.ok(section.includes(`\`${name}\` ${shVersion}`), `the notice names ${name} ${shVersion}`);
  }
});

test('the voz step pins onnxruntime to the Mac version only on a Mac, where the version Linux and Windows pin has no wheel, and the notice names both', () => {
  const sh = fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.sh'), 'utf8');
  const ps = fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.ps1'), 'utf8');
  assert.match(sh, /if \[ "\$SYSTEM" = Darwin \]; then ONNXRUNTIME_REQUIREMENT="onnxruntime==\$ONNXRUNTIME_MAC_VERSION"; else ONNXRUNTIME_REQUIREMENT="onnxruntime==\$ONNXRUNTIME_VERSION"; fi/);
  const macVersion = /^ONNXRUNTIME_MAC_VERSION=(\d+\.\d+\.\d+)\s*$/m.exec(sh)?.[1];
  assert.ok(macVersion, 'instalar.sh pins onnxruntime for the Mac');
  assert.ok(kokoroNotice().includes(`\`onnxruntime\` ${macVersion} on a Mac`), 'the notice names the Mac version');
  assert.match(ps, /\$KokoroRequirements = @\("onnxruntime==\$OnnxruntimeVersion"/);
});

test('the third-party notice carries Kokoro as Apache-2.0 and onnxruntime as MIT, one mirrored and one fetched, nothing bundled', () => {
  const section = kokoroNotice();
  assert.match(section, /Kokoro-82M/);
  assert.ok(section.includes(kokoro.sha), 'names the pinned upstream commit');
  assert.ok(section.includes(kokoro.mirror.releaseTag), 'names the Release');
  assert.match(section, /Apache-2\.0/);
  assert.match(section, /not part of this package/);
  assert.match(section, /nothing is bundled/i);
  assert.match(section, /`onnxruntime` [\d.]+ from PyPI[^\n]*license \*\*MIT\*\*[^\n]*Copyright \(c\) Microsoft Corporation/);
  assert.match(section, /Permission is hereby granted, free of charge/);
});

test('the third-party notice carries phonemizer and espeak-ng as GPL-3.0-or-later, run as a separate process, with the verbatim GPL text', () => {
  const section = kokoroNotice();
  assert.match(section, /`phonemizer` [\d.]+ from PyPI[^\n]*\*\*GPL-3\.0-or-later\*\*/);
  assert.match(section, /\*\*espeak-ng\*\* library and its data, license \*\*GPL-3\.0-or-later\*\*/);
  assert.match(section, /run only as a separate process/);
  assert.match(section, /never imports `phonemizer` or loads the espeak-ng library in its own process/);
  assert.match(section, /wheel ships no licence file, so the GPL text is given below/);
  const block = /```text\n( {20}GNU GENERAL PUBLIC LICENSE\n[\s\S]*?)\n```/.exec(section)?.[1];
  assert.ok(block, 'the GPL-3.0 text is in the notice');
  assert.match(block, /END OF TERMS AND CONDITIONS/);
  const published = '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986';
  assert.equal(createHash('sha256').update(`${block}\n`).digest('hex'), published, 'the text is the one published at https://www.gnu.org/licenses/gpl-3.0.txt');
});

const LISTENER_FILES = [
  'Gr.fst', 'HCLr.fst', 'README', 'disambig_tid.int', 'final.mdl',
  'ivector/final.dubm', 'ivector/final.ie', 'ivector/final.mat', 'ivector/global_cmvn.stats', 'ivector/online_cmvn.conf', 'ivector/splice.conf',
  'mfcc.conf', 'phones.txt', 'word_boundary.int',
];
const listener = manifest.sources.find((s) => s.id === 'local-listener');

test('the local-listener source is a pinned mirror: the package version, the archive checksum, the Apache-2.0 licence and the model files checksummed on a Release as flat assets', () => {
  assert.ok(listener, 'vendor.json has a local-listener source');
  assert.equal(listener.mode, 'mirrored');
  assert.equal(listener.host, 'alphacephei.com');
  assert.equal(listener.model, 'vosk-model-small-pt-0.3');
  assert.equal(listener.archiveSha256, '6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7');
  assert.equal(listener.package, 'vosk');
  assert.match(listener.packageVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(listener.license, 'Apache-2.0');
  assert.deepEqual(listener.files.map((f) => f.name), LISTENER_FILES);
  for (const file of listener.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.name}: sha256`);
    assert.equal(file.url, `https://github.com/rodrigorjsf/studio/releases/download/${listener.mirror.releaseTag}/${assetOf(file.name)}`, `${file.name}: Release URL`);
  }
});

test('the local-listener source keeps the shape the POSIX installer parses, between the kokoro-voice and speech-model sources', () => {
  const ids = manifest.sources.map((s) => s.id);
  assert.ok(ids.indexOf('kokoro-voice') < ids.indexOf('local-listener') && ids.indexOf('local-listener') < ids.indexOf('speech-model'));
  const text = fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8').replace(/\r\n/g, '\n');
  const section = text.slice(text.indexOf('"id": "local-listener"'), text.indexOf('"id": "speech-model"'));
  const objects = section.match(/\{[^{}]*"name"[^{}]*\}/g) ?? [];
  assert.equal(objects.length, LISTENER_FILES.length);
  for (const object of objects) assert.match(object, /"name": "[\w./-]+",\s*"sha256": "[0-9a-f]{64}",\s*"url": "[^"\s]+"/);
});

test('both installers install the package version and the model folder the manifest names', () => {
  const sh = fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.sh'), 'utf8');
  const ps = fs.readFileSync(path.join(pluginRoot, 'scripts', 'instalar.ps1'), 'utf8');
  assert.match(sh, new RegExp(`^VOSK_VERSION=${listener.packageVersion.replaceAll('.', '\\.')}\\s*$`, 'm'));
  assert.match(ps, new RegExp(`^\\$VoskVersion = '${listener.packageVersion.replaceAll('.', '\\.')}'`, 'm'));
  assert.match(fs.readFileSync(path.join(pluginRoot, 'scripts', 'lib', 'ferramentas.sh'), 'utf8'), new RegExp(`^VOSK_MODEL_NAME=${listener.model}\\s*$`, 'm'));
  assert.match(fs.readFileSync(path.join(pluginRoot, 'scripts', 'lib', 'ferramentas.ps1'), 'utf8'), new RegExp(`^\\$VoskModelName = '${listener.model}'`, 'm'));
});

test('the second listener looks for its model where the installer puts it', () => {
  const transcriber = fs.readFileSync(path.join(pluginRoot, 'scripts', 'transcrever-vosk.py'), 'utf8');
  assert.match(transcriber, new RegExp(`^DEFAULT_MODEL = "${listener.model}"`, 'm'));
});

test('the third-party notice records the package as fetched and the model as mirrored, both Apache-2.0, with the licence text', () => {
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8');
  const section = notice.slice(notice.indexOf('## 5. Second listener'));
  assert.match(section, new RegExp(`vosk\\\` ${listener.packageVersion.replaceAll('.', '\\.')}`));
  assert.match(section, /Apache-2\.0/);
  assert.ok(section.includes(listener.archiveSha256), 'names the archive checksum');
  assert.ok(section.includes(listener.mirror.releaseTag), 'names the Release');
  assert.match(section, /not bundled|nothing is bundled/i);
  assert.match(section, /Apache License\s+Version 2\.0, January 2004/);
  assert.match(section, /END OF TERMS AND CONDITIONS/);
});

// ---- independence: the Criadora installs only estudio ----

function textFiles(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !/\.(jpe?g|png|gif|mp4|mov|webp)$/i.test(e.name))
    .map((e) => path.join(e.parentPath ?? e.path, e.name));
}

// What an installed plugin, the maintainer's project settings and the upstream installer must no
// longer carry: the third-party marketplace, the skill installers, and any instruction to invoke
// the external skills. THIRD_PARTY.md names the upstreams on purpose; vendor.json records the
// upstream file paths (skills/watch/…), which are attribution, not instructions.
const FORBIDDEN = [
  /watch@claude-video/,
  /bradautomates\/claude-video/,
  /skills add remotion-dev/,
  /remotion-best-practices/,
];
const INVOKES_WATCH = /`watch` skill|skill `watch`|watch skill|skill watch|(?<!youtube\.com)\/watch\b(?!\?)|watch\.py/i;

test('no package file, project setting or installer step depends on the external skills', () => {
  const files = [
    ...textFiles(pluginRoot).filter((f) => path.basename(f) !== 'THIRD_PARTY.md'),
    path.join(repoRoot, '.claude', 'settings.json'),
  ];
  const hits = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const patterns = path.basename(file) === 'vendor.json' ? FORBIDDEN : [...FORBIDDEN, INVOKES_WATCH];
    for (const pattern of patterns) {
      if (pattern.test(text)) hits.push(`${path.relative(repoRoot, file)}: ${pattern}`);
    }
  }
  assert.deepEqual(hits, []);
});

test('getting-started carries no manual watch install or Groq key setup', () => {
  const text = fs.readFileSync(path.join(pluginRoot, 'skills', 'estudio', 'references', 'getting-started.md'), 'utf8');
  assert.doesNotMatch(text, /Adicionar marketplace|GROQ_API_KEY|zshrc/);
});

test('the package exposes only its own skills: no upstream SKILL.md anywhere under skills/', () => {
  const skillsDir = path.join(pluginRoot, 'skills');
  const skillFiles = fs.readdirSync(skillsDir, { recursive: true }).map(String).filter((f) => path.basename(f) === 'SKILL.md');
  assert.ok(skillFiles.length > 0);
  for (const rel of skillFiles) {
    const parts = rel.split(path.sep);
    assert.equal(parts.length, 2, `skills/${rel}: a SKILL.md below skills/<name>/ would register as an extra skill`);
    const name = /^name:\s*(.+)$/m.exec(fs.readFileSync(path.join(skillsDir, rel), 'utf8'))?.[1].trim();
    assert.equal(name, parts[0], `skills/${rel}: its name must be its folder`);
    assert.ok(!['watch', 'remotion-best-practices', 'remotion'].includes(name), `skills/${rel}: an upstream skill`);
  }
});

// ---- the distilled Remotion references ----

const remotionSource = manifest.sources.find((s) => s.id === 'remotion-skill');
const remotionDir = path.join(pluginRoot, remotionSource.distilledInto);
// The topics a talking-head Nível 1/2 edit uses, each with the upstream rule(s) it distills.
const TOPICS = {
  'timing.md': ['timing.md', 'animations.md'],
  'sequencing.md': ['sequencing.md', 'trimming.md'],
  'compositions.md': ['compositions.md', 'calculate-metadata.md'],
  'videos.md': ['videos.md'],
  'images.md': ['images.md'],
  'fonts.md': ['fonts.md'],
  'measuring-text.md': ['measuring-text.md'],
  'text-animations.md': ['text-animations.md'],
  'transitions.md': ['transitions.md'],
  'captions.md': ['display-captions.md', 'import-srt-captions.md'],
  'audio.md': ['audio.md'],
  'transparent-videos.md': ['transparent-videos.md'],
  'video-metadata.md': ['extract-frames.md', 'get-video-duration.md', 'get-video-dimensions.md'],
};

test('the distilled Remotion references cover every listed topic and cite the pinned upstream', () => {
  for (const [file, rules] of Object.entries(TOPICS)) {
    const local = path.join(remotionDir, file);
    assert.ok(fs.existsSync(local), `references/remotion/${file} is missing`);
    const text = fs.readFileSync(local, 'utf8');
    assert.ok(text.includes(remotionSource.sha), `${file}: cite the pinned SHA`);
    assert.ok(text.includes(remotionSource.tag), `${file}: cite the tag`);
    for (const rule of rules) assert.ok(text.includes(`${remotionSource.upstreamPath}/${rule}`), `${file}: cite ${rule}`);
    assert.match(text, /https:\/\/www\.remotion\.dev\/docs\//, `${file}: link the matching remotion.dev docs`);
  }
});

// Needs a checkout of the pinned rules: REMOTION_RULES_DIR=<remotion @ tag>/packages/skills/skills/remotion/rules
const upstreamDir = process.env.REMOTION_RULES_DIR;
const needsRules = upstreamDir && fs.existsSync(upstreamDir) ? {} : { skip: 'REMOTION_RULES_DIR not set to the pinned upstream rules' };

test('no distilled reference is a wholesale copy of an upstream rule', needsRules, () => {
  // Distilled means rewritten: no run of 25+ identical words from any upstream rule.
  const words = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  const shingles = new Set();
  for (const rule of fs.readdirSync(upstreamDir).filter((f) => f.endsWith('.md'))) {
    const w = words(fs.readFileSync(path.join(upstreamDir, rule), 'utf8'));
    for (let i = 0; i + 25 <= w.length; i += 1) shingles.add(w.slice(i, i + 25).join(' '));
  }
  for (const file of Object.keys(TOPICS)) {
    const w = words(fs.readFileSync(path.join(remotionDir, file), 'utf8'));
    for (let i = 0; i + 25 <= w.length; i += 1) {
      assert.ok(!shingles.has(w.slice(i, i + 25).join(' ')), `${file} copies upstream text: "${w.slice(i, i + 25).join(' ')}"`);
    }
  }
});

const FACE_DETECTOR_FILES = ['face_detection_yunet_2026may.onnx', 'LICENSE'];
const faceDetector = manifest.sources.find((s) => s.id === 'face-detector');

test('the face-detector source is a pinned mirror: upstream commit, MIT licence, the YuNet model and the licence text checksummed on a Release', () => {
  assert.ok(faceDetector, 'vendor.json has a face-detector source');
  assert.equal(faceDetector.mode, 'mirrored');
  assert.equal(faceDetector.owner, 'opencv');
  assert.equal(faceDetector.repo, 'opencv_zoo');
  assert.equal(faceDetector.license, 'MIT');
  assert.match(faceDetector.sha, /^[0-9a-f]{40}$/);
  assert.deepEqual(faceDetector.files.map((f) => f.name), FACE_DETECTOR_FILES);
  for (const file of faceDetector.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.name}: sha256`);
    assert.equal(file.url, `https://github.com/rodrigorjsf/studio/releases/download/${faceDetector.mirror.releaseTag}/${file.name}`, `${file.name}: Release URL`);
  }
});

test('the face-detector source keeps the shape the POSIX installer parses, between the remotion-skill and kokoro-voice sources', () => {
  const ids = manifest.sources.map((s) => s.id);
  assert.ok(ids.indexOf('remotion-skill') < ids.indexOf('face-detector') && ids.indexOf('face-detector') < ids.indexOf('kokoro-voice'));
  const text = fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8').replace(/\r\n/g, '\n');
  const section = text.slice(text.indexOf('"id": "face-detector"'), text.indexOf('"id": "kokoro-voice"'));
  const objects = section.match(/\{[^{}]*"name"[^{}]*\}/g) ?? [];
  assert.equal(objects.length, FACE_DETECTOR_FILES.length);
  for (const object of objects) assert.match(object, /"name": "[\w.-]+",\s*"sha256": "[0-9a-f]{64}",\s*"url": "[^"\s]+"/);
});

test('the depth model of the living photo is fetched from its authors, pinned by commit and sha256, and its licence is in the notice', () => {
  const depth = manifest.sources.find((s) => s.id === 'photo-depth');
  assert.deepEqual([depth.owner, depth.repo, depth.license, depth.mode], ['isl-org', 'MiDaS', 'MIT', 'fetched']);
  assert.match(depth.sha, /^[0-9a-f]{40}$/);
  assert.equal(depth.mirror, undefined);
  for (const file of depth.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/);
    assert.equal(file.url, `https://github.com/isl-org/MiDaS/${depth.servedAs}/${file.name}`);
  }
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8').replaceAll('\r\n', '\n');
  const section = notice.slice(notice.indexOf('## 11. Depth of a photo'));
  assert.ok(section.includes(depth.sha));
  assert.match(section, /Copyright \(c\) 2019 Intel ISL/);
  assert.match(section, /Permission is hereby granted, free of charge/);
});

test('the third-party notice carries the face detector as MIT, mirrored and not bundled, with the licence text the Release carries byte for byte', () => {
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8').replaceAll('\r\n', '\n');
  const section = notice.slice(notice.indexOf('## 9. Face detector'));
  assert.match(section, /YuNet/);
  assert.match(section, /Copyright \(c\) 2020 Shiqi Yu/);
  assert.ok(section.includes(faceDetector.sha), 'names the pinned upstream commit');
  assert.ok(section.includes(faceDetector.mirror.releaseTag), 'names the Release');
  assert.match(section, /nothing is bundled/i);
  const block = /```text\n(MIT License\n[\s\S]*?)\n```/.exec(section)?.[1];
  assert.ok(block, 'the MIT text is in the notice');
  assert.equal(createHash('sha256').update(block).digest('hex'), faceDetector.files.find((f) => f.name === 'LICENSE').sha256, 'the text is the one the Release carries');
  const sections = [...notice.matchAll(/^## (\d+)\. /gm)].map((match) => Number(match[1]));
  assert.deepEqual(sections, sections.map((_, index) => index + 1));
});

const PAINEL_ART_COMMIT = '746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc';
const painelArt = manifest.sources.find((s) => s.id === 'painel-art');

test('the painel-art source pins pixel-agents at its commit with the MIT licence of its art and the CC0 licence of the characters it is based on, and bundles none of its files', () => {
  assert.ok(painelArt, 'vendor.json has a painel-art source');
  assert.equal(painelArt.owner, 'pixel-agents-hq');
  assert.equal(painelArt.repo, 'pixel-agents');
  assert.equal(painelArt.sha, PAINEL_ART_COMMIT);
  assert.equal(painelArt.mode, 'composed');
  assert.equal(painelArt.license, 'MIT AND CC0-1.0');
  assert.deepEqual(painelArt.licenses.map(({ spdx, holder }) => [spdx, holder]), [['MIT', 'Pablo De Lucca'], ['CC0-1.0', 'JIK-A-4']]);
  assert.deepEqual(painelArt.files, []);
  assert.match(painelArt.inputsSha256, /^[0-9a-f]{64}$/);
  assert.ok(fs.existsSync(path.join(repoRoot, painelArt.composedBy)), 'the script that composes the images is in the repository');
  const record = JSON.parse(fs.readFileSync(path.join(pluginRoot, painelArt.record), 'utf8'));
  assert.equal(record.origem.commit, painelArt.sha, 'the images were composed from the commit the manifest pins');
  assert.equal(record.origem.inputsSha256, painelArt.inputsSha256);
});

test('the third-party notice credits pixel-agents and the MetroCity pack and carries the MIT and CC0 texts the manifest hashes', () => {
  const notice = fs.readFileSync(path.join(pluginRoot, 'THIRD_PARTY.md'), 'utf8').replaceAll('\r\n', '\n');
  const section = notice.slice(notice.indexOf("## 10. The Painel's characters and rooms"));
  assert.ok(section.includes(PAINEL_ART_COMMIT), 'names the pinned commit');
  assert.match(section, /Copyright \(c\) 2026 Pablo De Lucca/);
  assert.match(section, /JIK-A-4/);
  assert.match(section, /MetroCity/);
  assert.match(section, /Creative Commons Zero v1\.0/);
  assert.match(section, /No code of pixel-agents is copied/);
  const [mit, cc0] = [...section.matchAll(/```text\n([\s\S]*?)\n```/g)].map((match) => match[1]);
  assert.equal(createHash('sha256').update(`${mit}\n`).digest('hex'), painelArt.licenses[0].licenseFileSha256, 'the MIT text is the LICENSE of pixel-agents at the pinned commit');
  assert.match(cc0, /^Creative Commons Legal Code\n\nCC0 1\.0 Universal/);
  assert.equal(createHash('sha256').update(`${cc0}\n`).digest('hex'), painelArt.licenses[1].licenseTextSha256, 'the CC0 text is the legal code published by Creative Commons');
});
