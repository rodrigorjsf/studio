# Shared by verificar.sh and instalar.sh (POSIX sh, macOS and Linux; Windows uses the .ps1
# twins). Knows where the portable runtimes live inside the plugin data folder and how to
# tell whether each tool works. Source it after setting DATA_DIR (the plugin data folder) and
# SCRIPT_DIR (the scripts folder, where ../vendor.json lists the speech model's files).
#
# Layout inside the plugin data folder — Claude Code deletes this folder when the plugin
# is uninstalled, so everything downloaded goes here and nowhere else:
#   runtime/ffmpeg/ffmpeg|ffprobe  static ffmpeg build
#   runtime/uv/uv                  uv, which provides Python
#   runtime/uv-python/             the Python interpreter uv downloads
#   runtime/python/bin/python      a virtual environment holding faster-whisper
#   runtime/remotion/<version>-…/  the Remotion packages, one copy for every Estúdio
#   modelos/large-v3-turbo/        the speech model's files, downloaded by the Preparação
#   partial/speech-model/          a model file cut halfway, continued by the next Preparação
#   cache/uv, cache/npm            download caches
#   tmp/                           partial downloads, removed after each step

RUNTIME="$DATA_DIR/runtime"
PORTABLE_NODE="$RUNTIME/node/bin/node"
PORTABLE_FFMPEG="$RUNTIME/ffmpeg/ffmpeg"
PORTABLE_FFPROBE="$RUNTIME/ffmpeg/ffprobe"
PORTABLE_PYTHON="$RUNTIME/python/bin/python"
PORTABLE_YTDLP="$RUNTIME/python/bin/yt-dlp"
PIPER_PROGRAM="$RUNTIME/python/bin/piper"
PIPER_PACKAGE=piper-tts
PORTABLE_PHONEMIZE="$RUNTIME/python/bin/phonemize"

# The speech model: transcrever.py loads it from modelos/<model name> by path. The list of its
# files (name, sha256, download URL) is the `speech-model` source of vendor.json; the
# ESTUDIO_MODEL_MANIFEST override points at another manifest, so tests can serve local files.
MODEL_NAME=large-v3-turbo
MODEL_DIR="$DATA_DIR/modelos/$MODEL_NAME"
MODEL_PARTIAL_DIR="$DATA_DIR/partial/speech-model"
MODEL_MANIFEST=${ESTUDIO_MODEL_MANIFEST:-$SCRIPT_DIR/../vendor.json}

PIPER_VOICE_NAME=pt_BR-cadu-medium
PIPER_VOICE_DIR="$DATA_DIR/modelos/voz/$PIPER_VOICE_NAME"
PIPER_PARTIAL_DIR="$DATA_DIR/partial/local-voice"

KOKORO_VOICE_NAME=pm_alex
KOKORO_DIR="$DATA_DIR/modelos/voz/kokoro"
KOKORO_PARTIAL_DIR="$DATA_DIR/partial/kokoro-voice"

VOSK_MODEL_NAME=vosk-model-small-pt-0.3
VOSK_MODEL_DIR="$DATA_DIR/modelos/$VOSK_MODEL_NAME"
VOSK_PARTIAL_DIR="$DATA_DIR/partial/local-listener"

FACE_DETECTOR_DIR="$DATA_DIR/modelos/rosto"
FACE_DETECTOR_PARTIAL_DIR="$DATA_DIR/partial/face-detector"

DEPTH_DIR="$DATA_DIR/modelos/profundidade"
DEPTH_PARTIAL_DIR="$DATA_DIR/partial/photo-depth"

# works <program> <args…>: the program exists and runs successfully.
works() {
  [ -n "$1" ] && [ -x "$1" ] && "$@" >/dev/null 2>&1
}

on_path() {
  command -v "$1" 2>/dev/null || true
}

SYSTEM=$(uname -s)

# find_working <version flag> <candidate>…: prints the first candidate that works, or nothing.
find_working() {
  flag=$1; shift
  for candidate in "$@"; do
    if works "$candidate" "$flag"; then echo "$candidate"; return; fi
  done
}

# Each find_* prints the path of a working program (portable first, then the computer's
# own) or nothing.
find_node() { find_working --version "$PORTABLE_NODE" "$(on_path node)"; }
portable_node_works() { works "$PORTABLE_NODE" --version; }
find_ffmpeg() { find_working -version "$PORTABLE_FFMPEG" "$(on_path ffmpeg)"; }
find_ffprobe() { find_working -version "$PORTABLE_FFPROBE" "$(on_path ffprobe)"; }
find_ytdlp() { find_working --version "$PORTABLE_YTDLP" "$(on_path yt-dlp)"; }
locate_ytdlp() { if [ -x "$PORTABLE_YTDLP" ]; then echo "$PORTABLE_YTDLP"; else on_path yt-dlp; fi; }
find_piper() { find_working --help "$PIPER_PROGRAM"; }

KOKORO_RUNTIME_CHECK='import importlib.metadata as metadata, sys
installed = {d.metadata["Name"].lower().replace("_", "-"): d.version for d in metadata.distributions()}
for requirement in sys.argv[1:]:
    name, _, version = requirement.partition("==")
    if name not in installed or (version and installed[name] != version):
        sys.exit(1)'

find_kokoro_runtime() {
  if works "$PORTABLE_PYTHON" -c "$KOKORO_RUNTIME_CHECK" "$@" && works "$PORTABLE_PHONEMIZE" --version; then echo "$PORTABLE_PYTHON"; fi
}

PYTHON_PROBE="$SCRIPT_DIR/verificar-python.py"
PYTHON_FOUND=
PYTHON_REPORT=

# Python counts only with faster-whisper installed. On macOS /usr/bin/python3 is a stub
# that opens a system window offering the developer tools, so it is never touched.
probe_python() {
  PYTHON_FOUND= PYTHON_REPORT=
  for candidate in "$PORTABLE_PYTHON" "$(on_path python3)" "$(on_path python)"; do
    if [ "$SYSTEM" = Darwin ] && [ "$candidate" = /usr/bin/python3 ]; then continue; fi
    if [ -z "$candidate" ] || [ ! -x "$candidate" ]; then continue; fi
    report=$("$candidate" "$PYTHON_PROBE" 2>/dev/null) || continue
    case $report in
      *'"fasterWhisper": true'*) PYTHON_FOUND=$candidate PYTHON_REPORT=$report; return ;;
    esac
  done
}

probed_python_has() {
  case $PYTHON_REPORT in *"\"$1\": true"*) return 0 ;; esac
  return 1
}

probed_python_files() {
  printf '%s\n' "$PYTHON_REPORT" | sed -n '/^"files": \[$/,/^\]$/{/^"files"/d;/^\]$/d;s/^"//;s/",$//;s/"$//;p;}'
}

find_python() {
  probe_python
  echo "$PYTHON_FOUND"
}

has_nvidia_gpu() { works "$(on_path nvidia-smi)" -L; }

speech_gpu_of_probed_python() {
  if [ -n "$PYTHON_FOUND" ] && [ "$PYTHON_FOUND" != "$PORTABLE_PYTHON" ]; then echo none; return; fi
  if probed_python_has nvidiaLibraries; then echo ok
  else echo missing
  fi
}

speech_gpu_state() {
  if ! has_nvidia_gpu; then echo none; return; fi
  probe_python
  speech_gpu_of_probed_python
}

vosk_of_probed_python() {
  if probed_python_has vosk; then echo "$PYTHON_FOUND"; fi
}

find_vosk() {
  probe_python
  vosk_of_probed_python
}

face_runtime_of_probed_python() {
  if probed_python_has faceRuntime; then echo "$PYTHON_FOUND"; fi
}

find_face_runtime() {
  probe_python
  face_runtime_of_probed_python
}

TEMPLATE_PACKAGE="$SCRIPT_DIR/../template/package.json"
PINNED_PACKAGES="remotion @remotion/cli typescript"

package_version() {
  sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$1" 2>/dev/null | head -n 1
}

template_pin() {
  sed -n "s|.*\"$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*|\1|p" "$TEMPLATE_PACKAGE" 2>/dev/null | head -n 1
}

pinned_packages_state() {
  if [ ! -f "$1/estudio.json" ]; then echo not-an-estudio; return; fi
  for package in $PINNED_PACKAGES; do
    if [ ! -f "$1/node_modules/$package/package.json" ]; then echo missing; return; fi
  done
  for package in $PINNED_PACKAGES; do
    installed=$(package_version "$1/node_modules/$package/package.json")
    if [ -z "$installed" ] || [ "$installed" != "$(template_pin "$package")" ]; then echo outdated; return; fi
  done
  echo ok
}

# remotion_on_computer <state> <node> <Estúdio>: true when the Estúdio lacks its Remotion and the
# plugin data folder already holds it, so the remotion step downloads nothing.
remotion_on_computer() {
  case "$1" in missing | outdated) ;; *) echo false; return ;; esac
  if [ -z "$2" ] || [ ! -d "$RUNTIME/remotion" ]; then echo false; return; fi
  if [ "$("$2" "$SCRIPT_DIR/remotion-do-computador.mjs" estado "$3" "$DATA_DIR" "$TEMPLATE_PACKAGE" 2>/dev/null)" = pronto ]; then echo true
  else echo false
  fi
}

source_files() {
  sed -n "/\"id\": *\"$2\"/,\$p" "$1" 2>/dev/null | sed '1!{/"id": *"/,$d;}' | tr -d '\r\n' | tr '{}' '\n\n' \
    | sed -n 's/.*"name": *"\([^"]*\)".*"sha256": *"\([0-9a-f]*\)".*"url": *"\([^"]*\)".*/\1 \2 \3/p'
}

model_files() { source_files "$1" speech-model; }
kokoro_files() { source_files "$1" kokoro-voice; }
piper_voice_files() { source_files "$1" local-voice; }
vosk_files() { source_files "$1" local-listener; }
face_detector_files() { source_files "$1" face-detector; }
depth_files() { source_files "$1" photo-depth; }

# model_state: ok | missing. Missing when the manifest lists no file or any listed file is
# absent from the model folder. Presence only: hashing 1.6 GB at every session start is too slow;
# instalar.sh verifies the sha256 of every file when it downloads or re-runs.
model_state() { files_state "$(model_files "$MODEL_MANIFEST")" "$MODEL_DIR"; }
vosk_model_state() { files_state "$(vosk_files "$MODEL_MANIFEST")" "$VOSK_MODEL_DIR"; }
face_detector_model_state() { files_state "$(face_detector_files "$MODEL_MANIFEST")" "$FACE_DETECTOR_DIR"; }

files_state() {
  list=$1
  if [ -z "$list" ]; then echo missing; return; fi
  while read -r name _; do
    if [ ! -f "$2/$name" ]; then echo missing; return; fi
  done <<END
$list
END
  echo ok
}

# sha256_of <file>: the file's sha256, lowercase hex.
sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | sed 's/ .*//'
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | sed 's/ .*//'
  else openssl dgst -sha256 "$1" | sed 's/.*= //'
  fi
}

CHECK_CACHE="$DATA_DIR/cache/computer-check.txt"
NEWLINE='
'

forget_computer_check() {
  if [ -n "$DATA_DIR" ]; then rm -f "$CHECK_CACHE"; fi
}

file_stats() {
  stat -L -c '%s %Y %n' -- "$@" 2>/dev/null || stat -L -f '%z %m %N' -- "$@" 2>/dev/null
}

check_inputs() {
  printf 'estudio %s\nmanifest %s\nnvidia-smi %s\nyt-dlp %s\n' "$1" "$MODEL_MANIFEST" "$(on_path nvidia-smi)" "$(locate_ytdlp)"
}

cached_computer_check() {
  folder=$1
  if [ -z "$DATA_DIR" ] || [ ! -f "$CHECK_CACHE" ]; then return 1; fi
  inputs= stats= result=
  set --
  while IFS= read -r line; do
    case $line in
      'input '*) inputs="$inputs${line#input }$NEWLINE" ;;
      'absent '*) if [ -e "${line#absent }" ]; then return 1; fi ;;
      'file '*)
        stats="$stats${line#file }$NEWLINE"
        rest=${line#file }
        rest=${rest#* }
        set -- "$@" "${rest#* }" ;;
      'result '*) result=${line#result } ;;
    esac
  done < "$CHECK_CACHE"
  if [ -z "$result" ] || [ "$#" -eq 0 ]; then return 1; fi
  if [ "${inputs%"$NEWLINE"}" != "$(check_inputs "$folder")" ]; then return 1; fi
  if [ "${stats%"$NEWLINE"}" != "$(file_stats "$@")" ]; then return 1; fi
  printf '%s\n' "$result"
}

remember_computer_check() {
  folder=$1 result=$2 absent=$3
  shift 3
  if [ -z "$DATA_DIR" ] || [ "$#" -eq 0 ]; then return 0; fi
  stats=$(file_stats "$@") || return 0
  if [ "$(printf '%s\n' "$stats" | sed -n '$=')" != "$#" ]; then return 0; fi
  mkdir -p "$DATA_DIR/cache" 2>/dev/null || return 0
  pending="$CHECK_CACHE.$$"
  {
    check_inputs "$folder" | sed 's/^/input /'
    if [ -n "$absent" ]; then printf 'absent %s\n' "$absent"; fi
    printf '%s\n' "$stats" | sed 's/^/file /'
    printf 'result %s\n' "$result"
  } > "$pending" 2>/dev/null && mv -f "$pending" "$CHECK_CACHE" 2>/dev/null || rm -f "$pending"
}
