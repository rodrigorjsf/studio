DRY=
FORCE=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --force) FORCE=1 ;;
    *) echo "usage: $SCRIPT_NAME [--dry-run] [--force]" >&2; exit 2 ;;
  esac
  shift
done

DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT

hash_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
size_of() { wc -c < "$1" | tr -d ' '; }
asset_of() { printf '%s' "$1" | sed 's|/|__|g'; }

download() {
  echo "downloading $1 ..." >&2
  if ! curl -fL --retry 3 --silent --show-error -o "$3" "$2/$1" || [ ! -s "$3" ]; then
    echo "download failed: $1 (from $2)" >&2
    exit 1
  fi
}

require_sha256() {
  if [ "$(hash_of "$1")" != "$2" ]; then
    echo "$(basename "$1") no longer has the pinned sha256 $2: nothing was published" >&2
    exit 1
  fi
}

unpack() {
  if command -v unzip >/dev/null 2>&1; then unzip -q "$1" -d "$2"
  elif command -v bsdtar >/dev/null 2>&1; then bsdtar -xf "$1" -C "$2"
  else python3 -I -m zipfile -e "$1" "$2"
  fi
}

fetch_each_file() {
  for name in $FILES; do download "$name" "$UPSTREAM" "$DIR/$(asset_of "$name")"; done
}

if command -v fetch_files >/dev/null 2>&1; then fetch_files; else fetch_each_file; fi

if command -v check_downloads >/dev/null 2>&1; then check_downloads; fi

MANIFEST=
SEP=
for name in $FILES; do
  sum=$(hash_of "$DIR/$(asset_of "$name")")
  MANIFEST="$MANIFEST$SEP  {\"name\": \"$name\", \"sha256\": \"$sum\", \"url\": \"https://github.com/$REPO/releases/download/$TAG/$(asset_of "$name")\"}"
  SEP=",
"
done

if [ -z "$DRY" ]; then
  if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
    echo "Release $TAG exists: keeping it" >&2
  else
    echo "creating Release $TAG on $REPO ..." >&2
    gh release create "$TAG" --repo "$REPO" --title "$TITLE" --notes "$NOTES" >&2
  fi
  HAVE=$(gh release view "$TAG" --repo "$REPO" --json assets --jq '.assets[] | "\(.name) \(.size)"')
  for name in $FILES; do
    asset=$(asset_of "$name")
    if [ -z "$FORCE" ] && printf '%s\n' "$HAVE" | grep -qx "$asset $(size_of "$DIR/$asset")"; then
      echo "asset up to date: $asset" >&2
    else
      echo "uploading $asset ..." >&2
      gh release upload "$TAG" "$DIR/$asset" --repo "$REPO" --clobber >&2
    fi
  done
fi

printf '[\n%s\n]\n' "$MANIFEST"
