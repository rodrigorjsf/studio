#!/usr/bin/env node
// Knowledge-base integrity check (wiki/ and raw/), the mechanical half of the llm-wiki rules:
// - every file under raw/research/<topic>/ is linked from that topic's README.md;
// - every wiki page is listed in wiki/index.md;
// - every relative link in wiki/ and in the raw/research READMEs resolves.
// Usage: node scripts/check-wiki.mjs [repo-root]  ->  prints {"ok", "errors"} and exits 1 on errors.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LINK = /\]\(([^)\s]+)\)/g;
// Wiki files that index or govern the others rather than being pages.
const WIKI_NON_PAGES = new Set(['index.md', 'log.md', 'SCHEMA.md']);

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.name.startsWith('.')) return [];
  return entry.isDirectory() ? walk(full) : [full];
});
const posix = (p) => p.split(path.sep).join('/');
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// Relative link targets of a markdown file, resolved to absolute paths (anchors and URLs dropped).
function relativeLinks(file) {
  const targets = [];
  for (const [, raw] of read(file).matchAll(LINK)) {
    // URLs, in-page anchors and template placeholders such as `<category>/<slug>.md` are not files.
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('#') || raw.includes('<')) continue;
    const target = decodeURIComponent(raw.split('#')[0]);
    if (target) targets.push(path.resolve(path.dirname(file), target));
  }
  return targets;
}

export function checkWiki(root) {
  const errors = [];
  const rel = (file) => posix(path.relative(root, file));
  const brokenLinks = (file) => {
    for (const target of relativeLinks(file)) {
      if (!fs.existsSync(target)) errors.push(`${rel(file)}: broken link to ${rel(target)}`);
    }
  };

  const research = path.join(root, 'raw', 'research');
  if (fs.existsSync(research)) {
    for (const topic of fs.readdirSync(research, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const dir = path.join(research, topic.name);
      const readme = path.join(dir, 'README.md');
      if (!fs.existsSync(readme)) {
        errors.push(`${rel(dir)}: missing README.md listing its files`);
        continue;
      }
      brokenLinks(readme);
      // A linked folder lists everything inside it.
      const listed = relativeLinks(readme);
      const covers = (file) => listed.some((target) => file === target || file.startsWith(target + path.sep));
      for (const file of walk(dir)) {
        if (file !== readme && !covers(file)) errors.push(`${rel(readme)}: does not list ${rel(file)}`);
      }
    }
  }

  const wiki = path.join(root, 'wiki');
  if (fs.existsSync(wiki)) {
    const index = path.join(wiki, 'index.md');
    const indexed = fs.existsSync(index) ? new Set(relativeLinks(index)) : new Set();
    for (const file of walk(wiki).filter((f) => f.endsWith('.md'))) {
      brokenLinks(file);
      const isPage = !(path.dirname(file) === wiki && WIKI_NON_PAGES.has(path.basename(file)));
      if (isPage && !indexed.has(file)) errors.push(`wiki/index.md: does not list ${rel(file)}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkWiki(path.resolve(process.argv[2] ?? '.'));
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
