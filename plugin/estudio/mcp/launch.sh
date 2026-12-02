#!/bin/sh
HERE=${0%/*}
DATA_DIR=$CLAUDE_PLUGIN_DATA
SCRIPT_DIR=$HERE/../scripts
. "$SCRIPT_DIR/lib/ferramentas.sh"

NODE=$(find_node)
if [ -z "$NODE" ]; then
  echo "Estúdio services: Node is not installed yet. Run the Estúdio preparation first." >&2
  exit 1
fi
exec "$NODE" "$HERE/server.mjs"
