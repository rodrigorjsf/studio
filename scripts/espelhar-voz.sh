#!/bin/sh
set -eu

REPO=${MIRROR_REPO:-rodrigorjsf/studio}
COMMIT=03b8afc6a42ab34599a268d00c874e0024f4345c
VOICE=pt_BR-cadu-medium
TAG=voz-pt-br-cadu-03b8afc
UPSTREAM=${MIRROR_UPSTREAM_BASE:-https://huggingface.co/rhasspy/piper-voices/resolve/$COMMIT/pt/pt_BR/cadu/medium}
FILES="$VOICE.onnx $VOICE.onnx.json MODEL_CARD"

DRY=
FORCE=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --force) FORCE=1 ;;
    *) echo "usage: espelhar-voz.sh [--dry-run] [--force]" >&2; exit 2 ;;
  esac
  shift
done

DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT

hash_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
size_of() { wc -c < "$1" | tr -d ' '; }

for name in $FILES; do
  echo "downloading $name ..." >&2
  if ! curl -fL --retry 3 --silent --show-error -o "$DIR/$name" "$UPSTREAM/$name" || [ ! -s "$DIR/$name" ]; then
    echo "download failed: $name (from $UPSTREAM)" >&2
    exit 1
  fi
done

if ! grep -q 'Finetuned from the rdh base model' "$DIR/MODEL_CARD" || ! grep -q 'License: CC0' "$DIR/MODEL_CARD"; then
  echo "the MODEL_CARD of $VOICE no longer says CC0 recordings fine-tuned from the rdh base: this copy does not qualify for commercial use, nothing was published" >&2
  exit 1
fi

MANIFEST=
SEP=
for name in $FILES; do
  sum=$(hash_of "$DIR/$name")
  MANIFEST="$MANIFEST$SEP  {\"name\": \"$name\", \"sha256\": \"$sum\", \"url\": \"https://github.com/$REPO/releases/download/$TAG/$name\"}"
  SEP=",
"
done

if [ -z "$DRY" ]; then
  if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
    echo "Release $TAG exists: keeping it" >&2
  else
    echo "creating Release $TAG on $REPO ..." >&2
    gh release create "$TAG" --repo "$REPO" --title "Offline voice $VOICE ($COMMIT)" \
      --notes "Mirror of the Piper voice $VOICE (CC0 recordings, fine-tuned from the CC0 rdh base) from rhasspy/piper-voices, pinned at commit $COMMIT, with its MODEL_CARD. The Preparação downloads these files and checks each sha256 against plugin/estudio/vendor.json. Refreshed by scripts/espelhar-voz.sh." >&2
  fi
  HAVE=$(gh release view "$TAG" --repo "$REPO" --json assets --jq '.assets[] | "\(.name) \(.size)"')
  for name in $FILES; do
    if [ -z "$FORCE" ] && printf '%s\n' "$HAVE" | grep -qx "$name $(size_of "$DIR/$name")"; then
      echo "asset up to date: $name" >&2
    else
      echo "uploading $name ..." >&2
      gh release upload "$TAG" "$DIR/$name" --repo "$REPO" --clobber >&2
    fi
  done
fi

printf '[\n%s\n]\n' "$MANIFEST"
