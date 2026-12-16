#!/bin/sh
set -eu

REPO=${MIRROR_REPO:-rodrigorjsf/studio}
COMMIT=26cc381e4d2594bb9f47a26eb8fd96c94a13660d
MODEL=face_detection_yunet_2026may.onnx
MODEL_SHA256=${MIRROR_MODEL_SHA256:-ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0}
NOTICE=LICENSE
NOTICE_SHA256=${MIRROR_LICENSE_SHA256:-c83b8120c50ccbd4c4f96edf53141bdd566ebb8f8e9227e415326aa1b1aba958}
TAG=rosto-yunet-2026may-26cc381
UPSTREAM=${MIRROR_UPSTREAM_BASE:-https://github.com/opencv/opencv_zoo/raw/$COMMIT/models/face_detection_yunet}
FILES="$MODEL $NOTICE"
TITLE="Face detector YuNet 2026may ($COMMIT)"
NOTES="Mirror of the YuNet face detector $MODEL (ONNX, dynamic input) and of its MIT licence text from models/face_detection_yunet of opencv/opencv_zoo, pinned at commit $COMMIT. The Preparação downloads these files and checks each sha256 against plugin/estudio/vendor.json. Refreshed by scripts/espelhar-rosto.sh."
SCRIPT_NAME=espelhar-rosto.sh

reads_mit() {
  grep -q '^MIT License' "$1" && grep -q 'Permission is hereby granted, free of charge' "$1" && grep -q 'THE SOFTWARE IS PROVIDED "AS IS"' "$1"
}

fetch_files() {
  download "$NOTICE" "$UPSTREAM" "$DIR/$NOTICE"
  if ! reads_mit "$DIR/$NOTICE"; then
    echo "the licence text of the face detector no longer reads MIT (from $UPSTREAM/$NOTICE): nothing was published" >&2
    exit 1
  fi
  require_sha256 "$DIR/$NOTICE" "$NOTICE_SHA256"
  download "$MODEL" "$UPSTREAM" "$DIR/$MODEL"
  require_sha256 "$DIR/$MODEL" "$MODEL_SHA256"
}

. "$(dirname "$0")/lib/espelhar.sh"
