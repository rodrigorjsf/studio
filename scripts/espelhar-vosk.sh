#!/bin/sh
set -eu

REPO=${MIRROR_REPO:-rodrigorjsf/studio}
MODEL=vosk-model-small-pt-0.3
ARCHIVE=$MODEL.zip
ARCHIVE_SHA256=${MIRROR_ARCHIVE_SHA256:-6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7}
TAG=ouvinte-vosk-small-pt-0.3-6e1ce90
UPSTREAM=${MIRROR_UPSTREAM_BASE:-https://alphacephei.com/vosk/models}
FILES="Gr.fst HCLr.fst README disambig_tid.int final.mdl ivector/final.dubm ivector/final.ie ivector/final.mat ivector/global_cmvn.stats ivector/online_cmvn.conf ivector/splice.conf mfcc.conf phones.txt word_boundary.int"
TITLE="Second listener model $MODEL (archive sha256 $ARCHIVE_SHA256)"
NOTES="Mirror of the Vosk model $MODEL (Apache-2.0) from https://alphacephei.com/vosk/models, unpacked from $ARCHIVE (sha256 $ARCHIVE_SHA256). Each file is one asset, named by its path inside the model with / written as __. The Preparação downloads these files and checks each sha256 against plugin/estudio/vendor.json. Refreshed by scripts/espelhar-vosk.sh."
SCRIPT_NAME=espelhar-vosk.sh

unpack() {
  if command -v unzip >/dev/null 2>&1; then unzip -q "$1" -d "$2"
  elif command -v bsdtar >/dev/null 2>&1; then bsdtar -xf "$1" -C "$2"
  else python3 -I -m zipfile -e "$1" "$2"
  fi
}

fetch_files() {
  echo "downloading $ARCHIVE ..." >&2
  if ! curl -fL --retry 3 --silent --show-error -o "$DIR/$ARCHIVE" "$UPSTREAM/$ARCHIVE" || [ ! -s "$DIR/$ARCHIVE" ]; then
    echo "download failed: $ARCHIVE (from $UPSTREAM)" >&2
    exit 1
  fi
  if [ "$(hash_of "$DIR/$ARCHIVE")" != "$ARCHIVE_SHA256" ]; then
    echo "the archive $ARCHIVE no longer has the pinned sha256 $ARCHIVE_SHA256: nothing was published" >&2
    exit 1
  fi
  mkdir "$DIR/unpacked" && unpack "$DIR/$ARCHIVE" "$DIR/unpacked"
  FOUND=$(cd "$DIR/unpacked/$MODEL" && find . -type f | sed 's|^\./||' | LC_ALL=C sort)
  LISTED=$(printf '%s\n' $FILES | LC_ALL=C sort)
  if [ "$FOUND" != "$LISTED" ]; then
    echo "the files of $ARCHIVE are not the ones this script lists: nothing was published" >&2
    exit 1
  fi
  for name in $FILES; do cp "$DIR/unpacked/$MODEL/$name" "$DIR/$(asset_of "$name")"; done
}

. "$(dirname "$0")/lib/espelhar.sh"
