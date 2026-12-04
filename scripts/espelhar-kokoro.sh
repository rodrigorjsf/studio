#!/bin/sh
set -eu

REPO=${MIRROR_REPO:-rodrigorjsf/studio}
MODEL_COMMIT=b85309f90fd2660ea3309cf0f2581360e4327555
LICENSE_COMMIT=dfb907a02bba8152ca444717ca5d78747ccb4bec
MODEL=kokoro-v1.0.onnx
MODEL_SHA256=${MIRROR_MODEL_SHA256:-beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a}
VOICE_BANK=voices-v1.0.bin
VOICE_BANK_SHA256=${MIRROR_VOICE_BANK_SHA256:-bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d}
VECTOR=pm_alex.npy
NOTICE=LICENSE
TAG=voz-kokoro-pm-alex-b85309f
MODEL_UPSTREAM=${MIRROR_UPSTREAM_BASE:-https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1}
NOTICE_UPSTREAM=${MIRROR_UPSTREAM_BASE:-https://raw.githubusercontent.com/hexgrad/kokoro/$LICENSE_COMMIT}
FILES="$MODEL $VECTOR $NOTICE"
TITLE="Offline voice Kokoro pm_alex ($MODEL_COMMIT)"
NOTES="Mirror of the Kokoro-82M ONNX model $MODEL (fp32) from release model-files-v1.1 of thewh1teagle/kokoro-onnx, pinned at commit $MODEL_COMMIT, of the pm_alex style vector $VECTOR (that file of the release's $VOICE_BANK, byte for byte), and of the Apache License 2.0 text of hexgrad/kokoro at commit $LICENSE_COMMIT. The weights are Apache-2.0 (model card of hexgrad/Kokoro-82M). The Preparação downloads these files and checks each sha256 against plugin/estudio/vendor.json. Refreshed by scripts/espelhar-kokoro.sh."
SCRIPT_NAME=espelhar-kokoro.sh

reads_apache_2() {
  grep -q 'Apache License' "$1" && grep -q 'Version 2.0, January 2004' "$1" && grep -q 'END OF TERMS AND CONDITIONS' "$1"
}

fetch_files() {
  download "$NOTICE" "$NOTICE_UPSTREAM" "$DIR/$NOTICE"
  if ! reads_apache_2 "$DIR/$NOTICE"; then
    echo "the licence text of Kokoro no longer reads Apache-2.0 (from $NOTICE_UPSTREAM/$NOTICE): nothing was published" >&2
    exit 1
  fi
  download "$MODEL" "$MODEL_UPSTREAM" "$DIR/$MODEL"
  require_sha256 "$DIR/$MODEL" "$MODEL_SHA256"
  download "$VOICE_BANK" "$MODEL_UPSTREAM" "$DIR/$VOICE_BANK"
  require_sha256 "$DIR/$VOICE_BANK" "$VOICE_BANK_SHA256"
  mkdir "$DIR/voices" && unpack "$DIR/$VOICE_BANK" "$DIR/voices"
  if [ ! -f "$DIR/voices/$VECTOR" ]; then
    echo "the voice bank $VOICE_BANK holds no $VECTOR: nothing was published" >&2
    exit 1
  fi
  mv "$DIR/voices/$VECTOR" "$DIR/$VECTOR"
}

. "$(dirname "$0")/lib/espelhar.sh"
