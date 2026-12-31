#!/bin/sh
# WHAT  Prepares a macOS or Linux computer to edit videos without any admin password or
#       system window: portable Node, a static ffmpeg/ffprobe, Python (through uv) with
#       faster-whisper, the speech model (~1.6 GB, from our GitHub Release) and the Remotion
#       packages, all inside the plugin data folder, once for every Estúdio of this computer; an
#       Estúdio's node_modules is a link to those packages.
#       Windows uses instalar.ps1.
# WHY   The Criadora cannot type a password or answer an OS prompt from the Claude Desktop
#       Code tab, and must never be sent to a package manager. Claude Code deletes the plugin
#       data folder on uninstall, so the computer is left clean.
# WHEN  Only after the Criadora says yes to the Diretor's preparation question. Safe to
#       re-run: every step that is already done is skipped without downloading anything.
# HOW   sh instalar.sh <node|ffmpeg|python|modelo|remotion|tudo> "<plugin data folder>" ["<Estúdio folder>"]
#       Prints progress in plain Portuguese (the Diretor relays it). Exit 0 when the step is
#       ready, 1 when it failed (nothing half-installed stays behind; only a model file cut
#       halfway waits in partial/ for the next run to continue it), 2 on a usage error.
#       `modelo` downloads the speech model's files listed in ../vendor.json into
#       <plugin data folder>/modelos/large-v3-turbo/, verifies each sha256, deletes and reports
#       any file that fails, and skips files already verified. While a file downloads it prints
#       how many MB arrived every 15 s (ESTUDIO_PROGRESS_SECONDS changes the interval), and a
#       file cut halfway is continued by the next run instead of starting again.
#       ESTUDIO_MODEL_MANIFEST points it at another manifest (tests serve local file:// URLs);
#       real downloads need the network.

STEP=$1
DATA_DIR=$2
ESTUDIO=${3:-.}
SCRIPT_DIR=$(dirname "$0")

case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    exec powershell -NoProfile -ExecutionPolicy Bypass -File "$SCRIPT_DIR/instalar.ps1" -Step "$STEP" -DataDir "$DATA_DIR" -Estudio "$ESTUDIO"
    ;;
esac

case "$STEP" in
  node | ffmpeg | python | ytdlp | modelo | vosk | rosto | voz | profundidade | remotion | tudo) ;;
  *) echo "uso: instalar.sh <node|ffmpeg|python|ytdlp|modelo|vosk|rosto|voz|profundidade|remotion|tudo> \"<pasta de dados>\" [\"<pasta do Estúdio>\"]" >&2; exit 2 ;;
esac
if [ -z "$DATA_DIR" ]; then echo "uso: falta a pasta de dados do plugin" >&2; exit 2; fi
# Absolute, so the paths still resolve after the Remotion step changes folder.
mkdir -p "$DATA_DIR" && DATA_DIR=$(cd "$DATA_DIR" && pwd) || { echo "uso: pasta de dados inválida" >&2; exit 2; }

. "$SCRIPT_DIR/lib/ferramentas.sh"

# Every host this script reaches (and the ones uv and npm reach for it) is in ../hosts.json,
# the list the Diretor hands the Criadora when her cloud workspace blocks a download. Add a
# host there when a URL here gains one.
# Node, uv and Python are pinned: a re-run months later installs the same, tested programs.
NODE_VERSION=v22.23.3
UV_VERSION=0.12.21
PYTHON_VERSION=3.12
YTDLP_VERSION=2026.11.23
ONNXRUNTIME_VERSION=1.32.0
ONNXRUNTIME_MAC_VERSION=1.23.2
PHONEMIZER_VERSION=3.6.0
ESPEAKNG_LOADER_VERSION=0.2.4
KOKORO_RUNTIME_MB=60
KOKORO_FILES_MB=326
FACE_RUNTIME_MB=40
DEPTH_MODEL_MB=64
PIPER_VERSION=1.8.0
PIPER_ENGINE_MB=50
PIPER_VOICE_MB=65
VOSK_VERSION=0.3.44
CUBLAS_VERSION=12.9.2.10
CUDNN_VERSION=9.28.1.4
NVRTC_VERSION=12.9.86
FFMPEG_BRANCH=9.1

if [ "$SYSTEM" = Darwin ]; then ONNXRUNTIME_REQUIREMENT="onnxruntime==$ONNXRUNTIME_MAC_VERSION"; else ONNXRUNTIME_REQUIREMENT="onnxruntime==$ONNXRUNTIME_VERSION"; fi
KOKORO_REQUIREMENTS="$ONNXRUNTIME_REQUIREMENT numpy phonemizer==$PHONEMIZER_VERSION espeakng-loader==$ESPEAKNG_LOADER_VERSION"
FACE_RUNTIME_REQUIREMENTS="$ONNXRUNTIME_REQUIREMENT numpy"

case "$(uname -m)" in
  arm64 | aarch64) ARM=1 ;;
  *) ARM= ;;
esac

TMP="$DATA_DIR/tmp"
# A download runs in the background (so progress can be printed) and a background job ignores
# Ctrl-C: stop it with the script, or it would keep writing into a file the next run continues.
CURL_PID=
LANE_PIDS=
stop_downloads() {
  if [ -n "$CURL_PID" ]; then kill "$CURL_PID" 2>/dev/null; fi
  if [ -n "$LANE_PIDS" ]; then kill $LANE_PIDS 2>/dev/null; fi
}
trap 'stop_downloads; rm -rf "$TMP"; forget_computer_check' EXIT
trap 'exit 1' INT TERM HUP
PROGRESS_SECONDS=${ESTUDIO_PROGRESS_SECONDS:-15}
NPM_ATTEMPTS=3
NPM_PAUSE_SECONDS=${ESTUDIO_NPM_PAUSE_SECONDS:-20}
NPM_FETCH_RETRIES=6
NPM_FETCH_TIMEOUT_MS=600000

fail() {
  echo "Não consegui $1. Confira a internet e tente de novo: o que já estava pronto continua pronto."
  exit 1
}

download() { # download <url> <file>
  command -v curl >/dev/null 2>&1 || return 1
  curl -fL --retry 3 --retry-all-errors --silent --show-error -o "$2" "$1" &
  CURL_PID=$!
  wait "$CURL_PID"
  status=$?
  CURL_PID=
  return "$status"
}

new_tmp() {
  rm -rf "$TMP/$1" && mkdir -p "$TMP/$1"
}

# store <finished folder> <name>: moves it into runtime/, replacing a broken earlier attempt.
store() {
  rm -rf "$RUNTIME/$2" && mkdir -p "$RUNTIME" && mv "$1" "$RUNTIME/$2"
}

install_node() {
  if portable_node_works; then echo "Node: já estava pronto."; return; fi
  echo "Node (o programa que monta as animações): baixando cerca de 50 MB…"
  if [ "$SYSTEM" = Darwin ]; then os_id=darwin; else os_id=linux; fi
  if [ -n "$ARM" ]; then arch=arm64; else arch=x64; fi
  new_tmp node || fail "preparar o Node"
  download "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-$os_id-$arch.tar.gz" "$TMP/node.tar.gz" || fail "baixar o Node"
  tar -xzf "$TMP/node.tar.gz" -C "$TMP/node" --strip-components=1 || fail "abrir o Node"
  store "$TMP/node" node || fail "guardar o Node"
  works "$PORTABLE_NODE" --version || fail "fazer o Node funcionar"
  echo "Node: pronto."
}

install_ffmpeg() {
  if [ -n "$(find_ffmpeg)" ] && [ -n "$(find_ffprobe)" ]; then echo "ffmpeg: já estava pronto."; return; fi
  echo "ffmpeg (o programa que lê e grava vídeo): baixando cerca de 100 MB…"
  new_tmp ffmpeg || fail "preparar o ffmpeg"
  if [ "$SYSTEM" = Darwin ]; then
    if [ -n "$ARM" ]; then arch=arm64; else arch=amd64; fi
    for program in ffmpeg ffprobe; do
      download "https://ffmpeg.martin-riedl.de/redirect/latest/macos/$arch/release/$program.zip" "$TMP/$program.zip" || fail "baixar o ffmpeg"
      unzip -oq "$TMP/$program.zip" -d "$TMP/ffmpeg" || fail "abrir o ffmpeg"
    done
  else
    if [ -n "$ARM" ]; then arch=linuxarm64; else arch=linux64; fi
    download "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n$FFMPEG_BRANCH-latest-$arch-gpl-$FFMPEG_BRANCH.tar.xz" "$TMP/ffmpeg.tar.xz" \
      || fail "baixar o ffmpeg"
    new_tmp ffmpeg-package || fail "preparar o ffmpeg"
    tar -xJf "$TMP/ffmpeg.tar.xz" -C "$TMP/ffmpeg-package" --strip-components=2 --wildcards '*/bin/ffmpeg' '*/bin/ffprobe' \
      || fail "abrir o ffmpeg"
    mv "$TMP/ffmpeg-package/ffmpeg" "$TMP/ffmpeg-package/ffprobe" "$TMP/ffmpeg/" || fail "abrir o ffmpeg"
  fi
  chmod +x "$TMP/ffmpeg/ffmpeg" "$TMP/ffmpeg/ffprobe" || fail "abrir o ffmpeg"
  store "$TMP/ffmpeg" ffmpeg || fail "guardar o ffmpeg"
  works "$PORTABLE_FFMPEG" -version && works "$PORTABLE_FFPROBE" -version || fail "fazer o ffmpeg funcionar"
  echo "ffmpeg: pronto."
}

UV="$RUNTIME/uv/uv"

install_uv() {
  if works "$UV" --version; then return; fi
  if [ "$SYSTEM" = Darwin ]; then os_id=apple-darwin; else os_id=unknown-linux-gnu; fi
  if [ -n "$ARM" ]; then arch=aarch64; else arch=x86_64; fi
  new_tmp uv || fail "preparar o Python"
  download "https://github.com/astral-sh/uv/releases/download/$UV_VERSION/uv-$arch-$os_id.tar.gz" "$TMP/uv.tar.gz" || fail "baixar o Python"
  tar -xzf "$TMP/uv.tar.gz" -C "$TMP/uv" --strip-components=1 || fail "abrir o Python"
  store "$TMP/uv" uv || fail "guardar o Python"
}

keep_uv_in_data_folder() {
  export UV_CACHE_DIR="$DATA_DIR/cache/uv"
  export UV_PYTHON_INSTALL_DIR="$RUNTIME/uv-python"
  export UV_PYTHON_BIN_DIR="$RUNTIME/uv-python/bin"
  export UV_PYTHON_PREFERENCE=only-managed
  export UV_NO_CONFIG=1
  export UV_NO_PROGRESS=1
}

create_private_python() {
  rm -rf "$RUNTIME/python"
  "$UV" venv --quiet --python "$PYTHON_VERSION" "$RUNTIME/python" || { rm -rf "$RUNTIME/python"; fail "baixar o Python"; }
}

install_python() {
  if [ -n "$(find_python)" ]; then echo "Python com faster-whisper: já estava pronto."; return; fi
  echo "Python com faster-whisper (a transcrição das suas falas): baixando cerca de 150 MB…"
  install_uv
  keep_uv_in_data_folder
  create_private_python
  # PyAV 19 dropped an argument faster-whisper 1.2.1 still passes: every transcription fails.
  "$UV" pip install --quiet --python "$PORTABLE_PYTHON" "faster-whisper==1.2.1" "av<19" || { rm -rf "$RUNTIME/python"; fail "baixar o faster-whisper"; }
  [ -n "$(find_python)" ] || { rm -rf "$RUNTIME/python"; fail "fazer a transcrição funcionar"; }
  echo "Python com faster-whisper: pronto."
}

install_into_private_python() {
  install_uv
  keep_uv_in_data_folder
  works "$PORTABLE_PYTHON" --version || create_private_python
  "$UV" pip install --quiet --python "$PORTABLE_PYTHON" "$@"
}

install_speech_gpu() {
  case "$(speech_gpu_state)" in
    none) return ;;
    ok) echo "Transcrição na placa de vídeo NVIDIA: já estava pronta."; return ;;
  esac
  echo "Placa de vídeo NVIDIA encontrada: baixando as bibliotecas que deixam a transcrição usar a placa (cerca de 1,3 GB, uma única vez)…"
  if install_into_private_python "nvidia-cublas-cu12==$CUBLAS_VERSION" "nvidia-cudnn-cu12==$CUDNN_VERSION" "nvidia-cuda-nvrtc-cu12==$NVRTC_VERSION" && [ "$(speech_gpu_state)" = ok ]; then
    echo "Transcrição na placa de vídeo NVIDIA: pronta."
  else
    echo "Não consegui baixar as bibliotecas da placa de vídeo. A transcrição continua funcionando, só que mais devagar, no processador."
  fi
}

install_ytdlp() {
  if [ -n "$(find_ytdlp)" ]; then echo "yt-dlp: já estava pronto."; return; fi
  echo "yt-dlp (baixa por um instante os vídeos de referência que você colar): baixando cerca de 20 MB…"
  install_into_private_python "yt-dlp[default]==$YTDLP_VERSION" || fail "baixar o yt-dlp"
  [ -n "$(find_ytdlp)" ] || fail "fazer o yt-dlp funcionar"
  echo "yt-dlp: pronto."
}

fetch_release_file() {
  command -v curl >/dev/null 2>&1 || return 1
  shown=${2##*/}
  curl -fL --retry 3 --retry-all-errors --silent --show-error -C - -w '%{http_code}' -o "$2" "$1" > "$2.code" &
  CURL_PID=$!
  ticks=0 # fifths of a second (GNU, macOS and busybox sleep all take fractions)
  while kill -0 "$CURL_PID" 2>/dev/null; do
    sleep 0.2 2>/dev/null || sleep 1
    ticks=$((ticks + 1))
    if [ "$ticks" -ge $((PROGRESS_SECONDS * 5)) ] && kill -0 "$CURL_PID" 2>/dev/null; then
      echo "    $shown: $(megabytes_of "$2") MB baixados até agora…"
      ticks=0
    fi
  done
  wait "$CURL_PID"
  status=$?
  CURL_PID=
  code=$(cat "$2.code" 2>/dev/null)
  rm -f "$2.code"
  [ "$status" = 0 ] && return 0
  if [ -z "$3" ] && { [ "$status" = 33 ] || [ "$code" = 416 ]; }; then
    rm -f "$2"
    fetch_release_file "$1" "$2" again
    return
  fi
  return 1
}

megabytes_of() {
  [ -f "$1" ] || { echo 0; return; }
  set -- $(ls -ln "$1")
  echo $(($5 / 1048576))
}

forget_partial() {
  rm -rf "$1"
  rmdir "${1%/*}" 2>/dev/null
  return 0
}

pending_files() {
  while read -r name sha url; do
    [ -n "$name" ] || continue
    if [ -f "$2/$name" ] && [ "$(sha256_of "$2/$name")" = "$sha" ]; then continue; fi
    echo "$name $sha $url"
  done <<END
$1
END
}

install_files() {
  list=$1 dir=$2 partial_dir=$3 label=$4 intro=$5 of_what=$6
  [ -n "$list" ] || fail "ler a lista de arquivos $of_what"
  pending=$(pending_files "$list" "$dir")
  if [ -z "$pending" ]; then echo "$label: já estava pronto."; return; fi
  echo "$intro"
  total=$(printf '%s\n' "$pending" | sed -n '$=')
  mkdir -p "$dir" "$partial_dir" || mkdir -p "$dir" "$partial_dir" || fail "preparar $of_what"
  n=0
  while read -r name sha url; do
    [ -n "$name" ] || continue # the here-document ends with an empty line
    n=$((n + 1))
    partial="$partial_dir/$(printf '%s' "$name" | sed 's|/|__|g')"
    if [ -s "$partial" ]; then echo "  ($n de $total) continuando $name de onde parou…"
    else echo "  ($n de $total) baixando $name…"
    fi
    rm -f "$dir/$name"
    if [ ! -s "$partial" ] || [ "$(sha256_of "$partial")" != "$sha" ]; then
      if ! fetch_release_file "$url" "$partial"; then
        [ -s "$partial" ] || forget_partial "$partial_dir"
        fail "baixar o arquivo $name $of_what"
      fi
    fi
    if [ "$(sha256_of "$partial")" != "$sha" ]; then
      forget_partial "$partial_dir"
      echo "O arquivo $name $of_what chegou corrompido e foi apagado. Tente de novo: o que já estava pronto continua pronto."
      exit 1
    fi
    mkdir -p "$(dirname "$dir/$name")" && mv "$partial" "$dir/$name" || fail "guardar o arquivo $name $of_what"
  done <<END
$pending
END
  forget_partial "$partial_dir"
  echo "$label: pronto."
}

install_model() {
  install_files "$(model_files "$MODEL_MANIFEST")" "$MODEL_DIR" "$MODEL_PARTIAL_DIR" "Modelo de fala" \
    "Modelo de fala (o que entende as suas falas, baixado uma só vez): baixando cerca de 1,6 GB, pode levar alguns minutos…" "do modelo de fala"
}

install_vosk_runtime() {
  [ -n "$(find_python)" ] || install_python
  if [ -n "$(find_vosk)" ]; then echo "Segundo ouvinte (Vosk), o programa: já estava pronto."
  else
    echo "Segundo ouvinte (o Vosk, que confere se cada imagem entra na palavra certa), o programa: baixando cerca de 15 MB…"
    install_into_private_python "vosk==$VOSK_VERSION" || fail "baixar o programa do segundo ouvinte"
    [ -n "$(find_vosk)" ] || fail "fazer o programa do segundo ouvinte funcionar"
    echo "Segundo ouvinte (Vosk), o programa: pronto."
  fi
}

install_vosk_model() {
  install_files "$(vosk_files "$MODEL_MANIFEST")" "$VOSK_MODEL_DIR" "$VOSK_PARTIAL_DIR" "Modelo do segundo ouvinte" \
    "Modelo do segundo ouvinte (em português, baixado uma só vez): baixando cerca de 32 MB…" "do modelo do segundo ouvinte"
}

install_vosk() {
  install_vosk_runtime
  install_vosk_model
}

install_face_runtime() {
  [ -n "$(find_python)" ] || install_python
  if [ -n "$(find_face_runtime)" ]; then echo "Detector de rosto, o programa: já estava pronto."
  else
    echo "Detector de rosto (mede onde fica o seu rosto em cada imagem), o programa: baixando cerca de $FACE_RUNTIME_MB MB…"
    install_into_private_python $FACE_RUNTIME_REQUIREMENTS || fail "baixar o programa do detector de rosto"
    [ -n "$(find_face_runtime)" ] || fail "fazer o programa do detector de rosto funcionar"
    echo "Detector de rosto, o programa: pronto."
  fi
}

install_depth() {
  install_face_runtime
  install_files "$(depth_files "$MODEL_MANIFEST")" "$DEPTH_DIR" "$DEPTH_PARTIAL_DIR" "Profundidade das fotos" \
    "Profundidade das fotos (faz a câmera passear dentro da imagem, baixada uma só vez): baixando cerca de $DEPTH_MODEL_MB MB…" "da profundidade das fotos"
}

install_face_model() {
  install_files "$(face_detector_files "$MODEL_MANIFEST")" "$FACE_DETECTOR_DIR" "$FACE_DETECTOR_PARTIAL_DIR" "Modelo do detector de rosto" \
    "Modelo do detector de rosto (baixado uma só vez): baixando menos de 1 MB…" "do modelo do detector de rosto"
}

install_face_detector() {
  install_face_runtime
  install_face_model
}

announce_voice_download() {
  megabytes=0
  [ -n "$(find_kokoro_runtime $KOKORO_REQUIREMENTS)" ] || megabytes=$((megabytes + KOKORO_RUNTIME_MB))
  [ -z "$(pending_files "$(kokoro_files "$MODEL_MANIFEST")" "$KOKORO_DIR")" ] || megabytes=$((megabytes + KOKORO_FILES_MB))
  if [ "$SYSTEM" = Darwin ]; then
    [ -n "$(find_piper)" ] || megabytes=$((megabytes + PIPER_ENGINE_MB))
    [ -z "$(pending_files "$(piper_voice_files "$MODEL_MANIFEST")" "$PIPER_VOICE_DIR")" ] || megabytes=$((megabytes + PIPER_VOICE_MB))
  fi
  if [ "$megabytes" -gt 0 ]; then echo "Voz offline: baixando cerca de $megabytes MB ao todo, uma única vez, pode levar alguns minutos…"; fi
}

install_kokoro_runtime() {
  if [ -n "$(find_kokoro_runtime $KOKORO_REQUIREMENTS)" ]; then echo "Voz offline gratuita (Kokoro), o programa: já estava pronto."; return; fi
  echo "Voz offline gratuita (Kokoro), o programa: baixando cerca de $KOKORO_RUNTIME_MB MB…"
  install_into_private_python $KOKORO_REQUIREMENTS || fail "baixar o programa da voz offline gratuita"
  [ -n "$(find_kokoro_runtime $KOKORO_REQUIREMENTS)" ] || fail "fazer o programa da voz offline gratuita funcionar"
  echo "Voz offline gratuita (Kokoro), o programa: pronto."
}

install_kokoro_files() {
  install_files "$(kokoro_files "$MODEL_MANIFEST")" "$KOKORO_DIR" "$KOKORO_PARTIAL_DIR" "Voz offline gratuita (Kokoro)" \
    "Voz offline gratuita (Kokoro, a voz $KOKORO_VOICE_NAME, baixada uma só vez): baixando cerca de $KOKORO_FILES_MB MB…" "da voz offline gratuita"
}

install_piper() {
  if [ -n "$(find_piper)" ]; then echo "Voz offline do Mac (Piper), o programa: já estava pronto."
  else
    echo "Voz offline do Mac (Piper), o programa: baixando cerca de $PIPER_ENGINE_MB MB…"
    install_into_private_python "$PIPER_PACKAGE==$PIPER_VERSION" || fail "baixar o programa da voz offline do Mac"
    [ -n "$(find_piper)" ] || fail "fazer o programa da voz offline do Mac funcionar"
    echo "Voz offline do Mac (Piper), o programa: pronto."
  fi
  install_files "$(piper_voice_files "$MODEL_MANIFEST")" "$PIPER_VOICE_DIR" "$PIPER_PARTIAL_DIR" "Voz offline do Mac (Piper)" \
    "Voz offline do Mac (Piper, a voz $PIPER_VOICE_NAME, baixada uma só vez): baixando cerca de $PIPER_VOICE_MB MB…" "da voz offline do Mac"
}

remove_retired_piper() {
  [ -e "$PIPER_PROGRAM" ] || [ -e "$PIPER_VOICE_DIR" ] || [ -e "$PIPER_PARTIAL_DIR" ] || return 0
  if [ -e "$PIPER_PROGRAM" ]; then
    install_uv
    keep_uv_in_data_folder
    "$UV" pip uninstall --quiet --python "$PORTABLE_PYTHON" "$PIPER_PACKAGE" || fail "remover a voz offline antiga"
  fi
  rm -rf "$PIPER_VOICE_DIR"
  forget_partial "$PIPER_PARTIAL_DIR"
  echo "Voz offline antiga (Piper): removida."
}

install_voice() {
  announce_voice_download
  install_kokoro_runtime
  install_kokoro_files
  if [ "$SYSTEM" = Darwin ]; then install_piper; else remove_retired_piper; fi
}

npm_install_once() { # npm_install_once <folder>
  (
    cd "$1" || exit 1
    export PATH="$NODE_DIR:$PATH"
    export npm_config_cache="$DATA_DIR/cache/npm"
    export npm_config_update_notifier=false npm_config_fund=false npm_config_audit=false
    export npm_config_fetch_retries="$NPM_FETCH_RETRIES" npm_config_fetch_timeout="$NPM_FETCH_TIMEOUT_MS"
    if [ -f "$NPM_CLI" ]; then "$NODE" "$NPM_CLI" install --loglevel=error >/dev/null
    else npm install --loglevel=error >/dev/null
    fi
  )
}

npm_install_with_retries() { # npm_install_with_retries <folder>
  npm_attempt=1
  until npm_install_once "$1"; do
    [ "$npm_attempt" -lt "$NPM_ATTEMPTS" ] || return 1
    npm_attempt=$((npm_attempt + 1))
    echo "Remotion: a internet falhou; esperando um pouco para tentar de novo (tentativa $npm_attempt de $NPM_ATTEMPTS)…"
    sleep "$NPM_PAUSE_SECONDS"
  done
}

# remotion_on_this_computer <estado|preparar|ligar> [<staging folder>]: the packages live once in
# the plugin data folder and every Estúdio's node_modules is a link to them.
remotion_on_this_computer() {
  "$NODE" "$SCRIPT_DIR/remotion-do-computador.mjs" "$1" "$ESTUDIO" "$DATA_DIR" "$TEMPLATE_PACKAGE" "$2"
}

link_remotion() { # exit 0 linked, 1 when this Estúdio needs a copy of its own
  staging="$TMP/remotion"
  prepared=$(remotion_on_this_computer preparar "$staging") || fail "preparar o Remotion"
  case "$prepared" in
    pronto) echo "Remotion (o editor de animações): este computador já tem; ligando este Estúdio a ele, sem baixar de novo." ;;
    baixar)
      echo "Remotion (o editor de animações), guardado uma só vez neste computador para todos os seus Estúdios: baixando cerca de 250 MB…"
      npm_install_with_retries "$staging" || fail "baixar o Remotion" ;;
    *) return 1 ;;
  esac
  linked=$(remotion_on_this_computer ligar "$staging") || fail "fazer o Remotion funcionar"
  [ "$linked" = ligado ]
}

install_remotion() {
  case "$(pinned_packages_state "$ESTUDIO")" in
    ok) echo "Remotion: já estava pronto."; return ;;
    not-an-estudio)
      if [ "$STEP" = tudo ]; then echo "Remotion: fica para quando esta pasta virar o seu Estúdio."; return; fi
      echo "Remotion: esta pasta ainda não é um Estúdio." >&2; exit 2 ;;
    outdated) echo "Remotion: este Estúdio usa versões antigas dos programas de edição (o Remotion ou o TypeScript, que confere o código das animações). Atualizando só essas versões; seus vídeos e arquivos continuam como estão." ;;
  esac
  NODE=$(find_node)
  [ -n "$NODE" ] || fail "preparar o Remotion, porque o Node ainda não está pronto"
  "$NODE" "$SCRIPT_DIR/alinhar-remotion.mjs" "$ESTUDIO" "$TEMPLATE_PACKAGE" || fail "atualizar o Remotion"
  NODE_DIR=$(dirname "$NODE")
  NPM_CLI="$NODE_DIR/../lib/node_modules/npm/bin/npm-cli.js"
  if ! link_remotion; then
    echo "Remotion (o editor de animações): este Estúdio precisa de uma cópia só dele. Baixando cerca de 250 MB para dentro da pasta…"
    npm_install_with_retries "$ESTUDIO" || fail "baixar o Remotion"
  fi
  [ "$(pinned_packages_state "$ESTUDIO")" = ok ] || fail "fazer o Remotion funcionar"
  echo "Remotion: pronto."
}

lane_model() {
  install_model
}

lane_python() {
  install_python
  install_speech_gpu
  install_ytdlp
  install_vosk_runtime
  install_face_runtime
  install_face_model
}

lane_tools() {
  install_node
  install_ffmpeg
  install_vosk_model
  install_remotion
}

start_lane() {
  (
    LANE_PIDS= CURL_PID=
    TMP="$TMP/$1"
    trap stop_downloads EXIT
    trap 'exit 1' INT TERM HUP
    "lane_$1"
  ) &
  LANE_PIDS="$LANE_PIDS $!"
}

install_everything() {
  for lane in model python tools; do start_lane "$lane"; done
  failed=
  for pid in $LANE_PIDS; do wait "$pid" || failed=1; done
  LANE_PIDS=
  [ -z "$failed" ] || exit 1
}

case "$STEP" in
  tudo)
    install_everything
    echo "Computador preparado para editar vídeos."
    ;;
  node) install_node ;;
  ffmpeg) install_ffmpeg ;;
  python) install_python; install_speech_gpu ;;
  ytdlp) install_ytdlp ;;
  modelo) install_model ;;
  vosk) install_vosk ;;
  rosto) install_face_detector ;;
  voz) install_voice ;;
  profundidade) install_depth ;;
  remotion) install_remotion ;;
esac
