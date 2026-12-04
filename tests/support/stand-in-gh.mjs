import fs from 'node:fs';
import path from 'node:path';

export function standInGh(root, { releaseExists = false, existingAssets = [] } = {}) {
  const bin = path.join(root, 'bin');
  const calls = path.join(root, 'gh-calls.log');
  const uploads = path.join(root, 'uploads');
  const assets = path.join(root, 'assets.txt');
  fs.mkdirSync(bin);
  fs.mkdirSync(uploads);
  fs.writeFileSync(assets, existingAssets.map((line) => `${line}\n`).join(''));
  fs.writeFileSync(path.join(root, 'release-exists'), releaseExists ? 'yes' : 'no');
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
echo "$*" >> "${calls}"
case "$1 $2" in
  "release view")
    if [ "$(cat "${root}/release-exists")" = yes ]; then
      case "$*" in *--jq*) cat "${assets}" ;; esac
      exit 0
    fi
    echo "release not found" >&2; exit 1 ;;
  "release create") echo yes > "${root}/release-exists"; exit 0 ;;
  "release upload") cp "$4" "${uploads}/"; exit 0 ;;
esac
echo "unexpected gh call: $*" >&2; exit 9
`, { mode: 0o755 });
  return {
    bin,
    ghCalls: () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) : []),
    uploaded: () => Object.fromEntries(fs.readdirSync(uploads).map((name) => [name, fs.readFileSync(path.join(uploads, name))])),
  };
}

export function refusingGh(bin) {
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho "gh must not run: $*" >&2\nexit 9\n', { mode: 0o755 });
}
