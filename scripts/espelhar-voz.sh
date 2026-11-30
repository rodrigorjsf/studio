#!/bin/sh
set -eu

REPO=${MIRROR_REPO:-rodrigorjsf/studio}
COMMIT=03b8afc6a42ab34599a268d00c874e0024f4345c
VOICE=pt_BR-cadu-medium
TAG=voz-pt-br-cadu-03b8afc
UPSTREAM=${MIRROR_UPSTREAM_BASE:-https://huggingface.co/rhasspy/piper-voices/resolve/$COMMIT/pt/pt_BR/cadu/medium}
FILES="$VOICE.onnx $VOICE.onnx.json MODEL_CARD"
TITLE="Offline voice $VOICE ($COMMIT)"
NOTES="Mirror of the Piper voice $VOICE (CC0 recordings, fine-tuned from the CC0 rdh base) from rhasspy/piper-voices, pinned at commit $COMMIT, with its MODEL_CARD. The Preparação downloads these files and checks each sha256 against plugin/estudio/vendor.json. Refreshed by scripts/espelhar-voz.sh."
SCRIPT_NAME=espelhar-voz.sh

check_downloads() {
  if ! grep -q 'Finetuned from the rdh base model' "$DIR/MODEL_CARD" || ! grep -q 'License: CC0' "$DIR/MODEL_CARD"; then
    echo "the MODEL_CARD of $VOICE no longer says CC0 recordings fine-tuned from the rdh base: this copy does not qualify for commercial use, nothing was published" >&2
    exit 1
  fi
}

. "$(dirname "$0")/lib/espelhar.sh"
