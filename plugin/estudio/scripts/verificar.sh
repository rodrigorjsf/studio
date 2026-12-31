#!/bin/sh
# WHAT  Checks whether the computer can edit videos: Node, ffmpeg, ffprobe, Python with
#       faster-whisper, the speech model's files, and (inside an Estúdio) the Remotion
#       dependencies. Never installs.
# WHY   The session-start hook and the estudio skill must know what is missing before the
#       Diretor asks the one preparation question; installing is instalar.sh's job, and
#       only after the Criadora says yes.
# WHEN  At every session start (hooks/hooks.json) and whenever the skill needs the paths
#       of the tools (before running estudio.mjs, after instalar.sh).
# HOW   sh verificar.sh [--json] [<plugin data folder>] [<Estúdio folder>]
#       Defaults: $CLAUDE_PLUGIN_DATA and $CLAUDE_PROJECT_DIR (else the current folder).
#       Without --json: prints one line for the model when something is missing, nothing
#       otherwise. With --json: {"os","missing":[…],"tools":{node,ffmpeg,ffprobe,python},
#       "remotion":"ok|missing|outdated|not-an-estudio","remotionOnComputer":true|false}, the last
#       one true when this Estúdio's Remotion is missing or outdated and the plugin data folder
#       already holds the one it needs. Always exits 0. "missing" may name node,
#       ffmpeg, ffprobe, python, remotion and speech-model (a model file is absent from the
#       model folder).
#       On Windows (Git Bash) it hands over to verificar.ps1.

JSON=
if [ "$1" = --json ]; then JSON=1; shift; fi
DATA_DIR=${1:-$CLAUDE_PLUGIN_DATA}
ESTUDIO=${2:-${CLAUDE_PROJECT_DIR:-.}}
SCRIPT_DIR=$(dirname "$0")

case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    exec powershell -NoProfile -ExecutionPolicy Bypass -File "$SCRIPT_DIR/verificar.ps1" ${JSON:+-Json} ${DATA_DIR:+-DataDir} ${DATA_DIR:+"$DATA_DIR"} -Estudio "$ESTUDIO"
    ;;
esac

. "$SCRIPT_DIR/lib/ferramentas.sh"
if [ "$SYSTEM" = Darwin ]; then OS_ID=mac; else OS_ID=linux; fi

ESTUDIO_FOLDER=$(cd "$ESTUDIO" 2>/dev/null && pwd -P || echo "$ESTUDIO")
if CACHED=$(cached_computer_check "$ESTUDIO_FOLDER"); then
  if [ -n "$JSON" ]; then printf '%s\n' "$CACHED"; fi
  exit 0
fi

NODE=$(find_node)
FFMPEG=$(find_ffmpeg)
FFPROBE=$(find_ffprobe)
probe_python
PYTHON=$PYTHON_FOUND
YTDLP=$(locate_ytdlp)
MODEL=$(model_state)
VOSK=$(vosk_of_probed_python)
VOSK_MODEL=$(vosk_model_state)
FACE_RUNTIME=$(face_runtime_of_probed_python)
FACE_MODEL=$(face_detector_model_state)
REMOTION=$(pinned_packages_state "$ESTUDIO")
REMOTION_ON_COMPUTER=$(remotion_on_computer "$REMOTION" "$NODE" "$ESTUDIO")
if has_nvidia_gpu; then SPEECH_GPU=$(speech_gpu_of_probed_python); else SPEECH_GPU=none; fi

MISSING=
[ "$NODE" = "$PORTABLE_NODE" ] || MISSING="$MISSING node"
[ -z "$FFMPEG" ] && MISSING="$MISSING ffmpeg"
[ -z "$FFPROBE" ] && MISSING="$MISSING ffprobe"
[ -z "$PYTHON" ] && MISSING="$MISSING python"
[ "$MODEL" = missing ] && MISSING="$MISSING speech-model"
[ -n "$PYTHON" ] && [ "$SPEECH_GPU" = missing ] && MISSING="$MISSING speech-gpu"
if [ -z "$VOSK" ] || [ "$VOSK_MODEL" = missing ]; then MISSING="$MISSING vosk"; fi
if [ -z "$FACE_RUNTIME" ] || [ "$FACE_MODEL" = missing ]; then MISSING="$MISSING face-detector"; fi
case "$REMOTION" in missing | outdated) MISSING="$MISSING remotion" ;; esac

json_text() {
  if [ -z "$1" ]; then printf 'null'; else printf '"%s"' "$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')"; fi
}

LIST=
for item in $MISSING; do LIST="$LIST${LIST:+, }\"$item\""; done
RESULT=$(printf '{"os": "%s", "missing": [%s], "tools": {"node": %s, "ffmpeg": %s, "ffprobe": %s, "python": %s, "ytdlp": %s}, "remotion": "%s", "remotionOnComputer": %s, "speechGpu": "%s"}' \
  "$OS_ID" "$LIST" "$(json_text "$NODE")" "$(json_text "$FFMPEG")" "$(json_text "$FFPROBE")" "$(json_text "$PYTHON")" "$(json_text "$YTDLP")" "$REMOTION" "$REMOTION_ON_COMPUTER" "$SPEECH_GPU")

if [ -n "$JSON" ]; then
  printf '%s\n' "$RESULT"
elif [ "$MISSING" = " remotion" ] && [ "$REMOTION" = missing ] && [ "$REMOTION_ON_COMPUTER" = true ]; then
  echo "Estúdio setup check (nothing was installed): this computer already has Remotion and this Estúdio is not linked to it yet. The estudio skill links it with the remotion step, which downloads nothing and needs no question."
elif [ -n "$MISSING" ]; then
  echo "Estúdio setup check (nothing was installed): missing$MISSING. Before editing, the estudio skill asks the Criadora its one preparation question; never install anything without her yes."
fi

remember_found_tools() {
  set -- "$PORTABLE_NODE" "$FFMPEG" "$FFPROBE" "$PYTHON" "$MODEL_MANIFEST" "$TEMPLATE_PACKAGE"
  while IFS= read -r file; do
    if [ -n "$file" ]; then set -- "$@" "$file"; fi
  done <<END
$(probed_python_files)
END
  while read -r name _; do
    if [ -n "$name" ]; then set -- "$@" "$MODEL_DIR/$name"; fi
  done <<END
$(model_files "$MODEL_MANIFEST")
END
  while read -r name _; do
    if [ -n "$name" ]; then set -- "$@" "$VOSK_MODEL_DIR/$name"; fi
  done <<END
$(vosk_files "$MODEL_MANIFEST")
END
  while read -r name _; do
    if [ -n "$name" ]; then set -- "$@" "$FACE_DETECTOR_DIR/$name"; fi
  done <<END
$(face_detector_files "$MODEL_MANIFEST")
END
  NVIDIA_SMI=$(on_path nvidia-smi)
  if [ -n "$NVIDIA_SMI" ]; then set -- "$@" "$NVIDIA_SMI"; fi
  absent=
  if [ "$REMOTION" = not-an-estudio ]; then
    absent="$ESTUDIO_FOLDER/estudio.json"
  else
    set -- "$@" "$ESTUDIO_FOLDER/estudio.json"
    for package in $PINNED_PACKAGES; do set -- "$@" "$ESTUDIO_FOLDER/node_modules/$package/package.json"; done
  fi
  remember_computer_check "$ESTUDIO_FOLDER" "$RESULT" "$absent" "$@"
}

if [ -z "$MISSING" ]; then remember_found_tools; fi
exit 0
