# WHAT  Windows twin of instalar.sh: prepares the computer to edit videos without any admin
#       password or system window. Portable Node, a static ffmpeg/ffprobe and Python
#       (through uv) with faster-whisper and the speech model (~1.6 GB, from our GitHub
#       Release) and the Remotion packages go into the plugin data folder, once for every
#       Estúdio of this computer; an Estúdio's node_modules is a junction to those packages.
# WHY   The Criadora cannot type a password or answer an OS prompt from the Claude Desktop
#       Code tab, and must never be sent to a package manager. Claude Code deletes the plugin
#       data folder on uninstall, so the computer is left clean. Files fetched with
#       Invoke-WebRequest carry no "downloaded from the internet" mark, so Windows shows no
#       warning when they run.
# WHEN  Only after the Criadora says yes to the Diretor's preparation question. Safe to
#       re-run: every step that is already done is skipped without downloading anything.
# HOW   powershell -NoProfile -ExecutionPolicy Bypass -File instalar.ps1 -Step <node|ffmpeg|python|modelo|remotion|tudo> -DataDir "<plugin data folder>" [-Estudio "<Estúdio folder>"]
#       -ExecutionPolicy Bypass applies to this one process only and needs no admin rights.
#       `modelo` downloads the speech model's files listed in ..\vendor.json into
#       <plugin data folder>\modelos\large-v3-turbo\, verifies each sha256, deletes and reports
#       any file that fails, and skips files already verified. While a file downloads it prints
#       how many MB arrived every 15 s (ESTUDIO_PROGRESS_SECONDS changes the interval), and a
#       file cut halfway is continued by the next run instead of starting again.
#       ESTUDIO_MODEL_MANIFEST points it at another manifest (tests serve local file:// URLs);
#       real downloads need the network.
#       Prints progress in plain Portuguese. Exit 0 when ready, 1 when a step failed
#       (nothing half-installed stays behind; only a model file cut halfway waits in partial\
#       for the next run to continue it), 2 on a usage error.
param(
  [string]$Step,
  [string]$DataDir,
  [string]$Estudio = (Get-Location).Path,
  [string]$Lane = ''
)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ProgressPreference = 'SilentlyContinue' # the progress bar slows downloads tenfold
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Lanes = @('model', 'python', 'tools')
if ($Step -notin @('node', 'ffmpeg', 'python', 'ytdlp', 'modelo', 'vosk', 'rosto', 'voz', 'profundidade', 'remotion', 'tudo') -or -not $DataDir -or ($Lane -and ($Step -ne 'tudo' -or $Lane -notin $Lanes))) {
  [Console]::Error.WriteLine('uso: instalar.ps1 -Step <node|ffmpeg|python|ytdlp|modelo|vosk|rosto|voz|profundidade|remotion|tudo> -DataDir "<pasta de dados>" [-Estudio "<pasta do Estúdio>"]')
  exit 2
}
. (Join-Path $PSScriptRoot 'lib\ferramentas.ps1')

# Every host this script reaches (and the ones uv and npm reach for it) is in ..\hosts.json,
# the list the Diretor hands the Criadora when her cloud workspace blocks a download. Add a
# host there when a URL here gains one.
# Node, uv and Python are pinned: a re-run months later installs the same, tested programs.
$NodeVersion = 'v22.23.3'
$UvVersion = '0.12.21'
$PythonVersion = '3.12'
$YtdlpVersion = '2026.11.23'
$OnnxruntimeVersion = '1.32.0'
$PhonemizerVersion = '3.6.0'
$EspeakngLoaderVersion = '0.2.4'
$KokoroRuntimeMegabytes = 60
$KokoroFilesMegabytes = 326
$KokoroRequirements = @("onnxruntime==$OnnxruntimeVersion", 'numpy', "phonemizer==$PhonemizerVersion", "espeakng-loader==$EspeakngLoaderVersion")
$FaceRuntimeMegabytes = 40
$DepthModelMegabytes = 64
$FaceRuntimeRequirements = @("onnxruntime==$OnnxruntimeVersion", 'numpy')
$VoskVersion = '0.3.44'
$CublasVersion = '12.9.2.10'
$CudnnVersion = '9.28.1.4'
$NvrtcVersion = '12.9.86'
$FfmpegBranch = '9.1'
$Arm = $env:PROCESSOR_ARCHITECTURE -eq 'ARM64'

$Tmp = if ($Lane) { Join-Path $DataDir "tmp\$Lane" } else { Join-Path $DataDir 'tmp' }
$ProgressSeconds = if ($env:ESTUDIO_PROGRESS_SECONDS) { [int]$env:ESTUDIO_PROGRESS_SECONDS } else { 15 }
$NpmAttempts = 3
$NpmPauseSeconds = if ($env:ESTUDIO_NPM_PAUSE_SECONDS) { [int]$env:ESTUDIO_NPM_PAUSE_SECONDS } else { 20 }
$NpmFetchRetries = '6'
$NpmFetchTimeoutMs = '600000'

function Fail([string]$What) {
  "Não consegui $What. Confira a internet e tente de novo: o que já estava pronto continua pronto."
  Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue
  exit 1
}

function NewTmp([string]$Name) {
  $folder = Join-Path $Tmp $Name
  Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Path $folder -Force | Out-Null
  $folder
}

function Download([string]$Url, [string]$File) { FetchWithRetries $Url $File }

function Unzip([string]$Zip, [string]$Destination) {
  try { Expand-Archive -LiteralPath $Zip -DestinationPath $Destination -Force; $true } catch { $false }
}

# Moves a finished folder into runtime\, replacing a broken earlier attempt.
function Store([string]$Finished, [string]$Name) {
  $final = Join-Path $Runtime $Name
  try {
    New-Item -ItemType Directory -Path $Runtime -Force | Out-Null
    Remove-Item -LiteralPath $final -Recurse -Force -ErrorAction SilentlyContinue
    Move-Item -LiteralPath $Finished -Destination $final
    $true
  } catch { $false }
}

# The only folder inside an unpacked archive.
function OnlyChild([string]$Folder) { (Get-ChildItem -LiteralPath $Folder -Directory | Select-Object -First 1).FullName }

function InstallNode {
  if (PortableNodeWorks) { 'Node: já estava pronto.'; return }
  'Node (o programa que monta as animações): baixando cerca de 30 MB…'
  $arch = if ($Arm) { 'arm64' } else { 'x64' }
  $t = NewTmp 'node'
  if (-not (Download "https://nodejs.org/dist/$NodeVersion/node-$NodeVersion-win-$arch.zip" "$t\node.zip")) { Fail 'baixar o Node' }
  if (-not (Unzip "$t\node.zip" "$t\x")) { Fail 'abrir o Node' }
  $layout = Join-Path $t 'layout'
  try {
    New-Item -ItemType Directory -Path $layout -Force | Out-Null
    Move-Item -LiteralPath (OnlyChild "$t\x") -Destination (Join-Path $layout 'bin')
  } catch { Fail 'guardar o Node' }
  if (-not (Store $layout 'node')) { Fail 'guardar o Node' }
  if (-not (Works $PortableNode @('--version'))) { Fail 'fazer o Node funcionar' }
  'Node: pronto.'
}

function InstallFfmpeg {
  if ((FindFfmpeg) -and (FindFfprobe)) { 'ffmpeg: já estava pronto.'; return }
  'ffmpeg (o programa que lê e grava vídeo): baixando cerca de 200 MB…'
  $arch = if ($Arm) { 'winarm64' } else { 'win64' }
  $t = NewTmp 'ffmpeg'
  $url = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n$FfmpegBranch-latest-$arch-gpl-$FfmpegBranch.zip"
  if (-not (Download $url "$t\ffmpeg.zip")) { Fail 'baixar o ffmpeg' }
  if (-not (Unzip "$t\ffmpeg.zip" "$t\x")) { Fail 'abrir o ffmpeg' }
  $ready = NewTmp 'ffmpeg-ready'
  try {
    foreach ($exe in 'ffmpeg.exe', 'ffprobe.exe') { Move-Item -LiteralPath (Join-Path (OnlyChild "$t\x") "bin\$exe") -Destination $ready }
  } catch { Fail 'abrir o ffmpeg' }
  if (-not (Store $ready 'ffmpeg')) { Fail 'guardar o ffmpeg' }
  if (-not ((Works $PortableFfmpeg @('-version')) -and (Works $PortableFfprobe @('-version')))) { Fail 'fazer o ffmpeg funcionar' }
  'ffmpeg: pronto.'
}

$Uv = Join-Path $Runtime 'uv\uv.exe'

function InstallUv {
  if (Works $Uv @('--version')) { return }
  $arch = if ($Arm) { 'aarch64' } else { 'x86_64' }
  $t = NewTmp 'uv'
  if (-not (Download "https://github.com/astral-sh/uv/releases/download/$UvVersion/uv-$arch-pc-windows-msvc.zip" "$t\uv.zip")) { Fail 'baixar o Python' }
  if (-not (Unzip "$t\uv.zip" "$t\x")) { Fail 'abrir o Python' }
  if (-not (Store "$t\x" 'uv')) { Fail 'guardar o Python' }
}

function KeepUvInDataFolder {
  $env:UV_CACHE_DIR = Join-Path $DataDir 'cache\uv'
  $env:UV_PYTHON_INSTALL_DIR = Join-Path $Runtime 'uv-python'
  $env:UV_PYTHON_BIN_DIR = Join-Path $Runtime 'uv-python\bin'
  $env:UV_PYTHON_PREFERENCE = 'only-managed'
  $env:UV_NO_CONFIG = '1'
  $env:UV_NO_PROGRESS = '1'
}

$PrivatePython = Join-Path $Runtime 'python'

function CreatePrivatePython {
  Remove-Item -LiteralPath $PrivatePython -Recurse -Force -ErrorAction SilentlyContinue
  & $Uv venv --quiet --python $PythonVersion $PrivatePython 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $PrivatePython -Recurse -Force -ErrorAction SilentlyContinue; Fail 'baixar o Python' }
}

function InstallPython {
  if (FindPython) { 'Python com faster-whisper: já estava pronto.'; return }
  'Python com faster-whisper (a transcrição das suas falas): baixando cerca de 150 MB…'
  InstallUv
  KeepUvInDataFolder
  CreatePrivatePython
  # PyAV 19 dropped an argument faster-whisper 1.2.1 still passes: every transcription fails.
  & $Uv pip install --quiet --python $PortablePython 'faster-whisper==1.2.1' 'av<19' 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0 -or -not (FindPython)) {
    Remove-Item -LiteralPath $PrivatePython -Recurse -Force -ErrorAction SilentlyContinue
    Fail 'baixar o faster-whisper'
  }
  'Python com faster-whisper: pronto.'
}

function InstallIntoPrivatePython([string[]]$Packages) {
  InstallUv
  KeepUvInDataFolder
  if (-not (Works $PortablePython @('--version'))) { CreatePrivatePython }
  & $Uv pip install --quiet --python $PortablePython @Packages 2>&1 | Out-Null
}

function InstallSpeechGpu {
  switch (SpeechGpuState) {
    'none' { return }
    'ok' { 'Transcrição na placa de vídeo NVIDIA: já estava pronta.'; return }
  }
  'Placa de vídeo NVIDIA encontrada: baixando as bibliotecas que deixam a transcrição usar a placa (cerca de 1,3 GB, uma única vez)…'
  InstallIntoPrivatePython @("nvidia-cublas-cu12==$CublasVersion", "nvidia-cudnn-cu12==$CudnnVersion", "nvidia-cuda-nvrtc-cu12==$NvrtcVersion")
  if ($LASTEXITCODE -eq 0 -and (SpeechGpuState) -eq 'ok') { 'Transcrição na placa de vídeo NVIDIA: pronta.' }
  else { 'Não consegui baixar as bibliotecas da placa de vídeo. A transcrição continua funcionando, só que mais devagar, no processador.' }
}

function InstallYtdlp {
  if (FindYtdlp) { 'yt-dlp: já estava pronto.'; return }
  'yt-dlp (baixa por um instante os vídeos de referência que você colar): baixando cerca de 20 MB…'
  InstallIntoPrivatePython "yt-dlp[default]==$YtdlpVersion"
  if ($LASTEXITCODE -ne 0) { Fail 'baixar o yt-dlp' }
  if (-not (FindYtdlp)) { Fail 'fazer o yt-dlp funcionar' }
  'yt-dlp: pronto.'
}

# Downloads Url into Partial, continuing the partial file an interrupted run left, and prints a
# progress line every $ProgressSeconds so a download of minutes never looks frozen. file:// (how
# the tests serve fixtures) is read the same way, from the same offset. A server that cannot
# continue (HTTP 416) restarts the file once. Progress goes straight to the console, because
# anything a function outputs would become part of its return value.
function FetchReleaseFile([string]$Url, [string]$Partial, [bool]$Again = $false) {
  $name = Split-Path -Leaf $Partial
  $offset = 0L
  if (Test-Path -LiteralPath $Partial -PathType Leaf) { $offset = (Get-Item -LiteralPath $Partial).Length }
  $response = $null; $in = $null; $out = $null
  try {
    $append = $false
    if ($Url -like 'file:*') {
      $in = [IO.File]::OpenRead(([Uri]$Url).LocalPath)
      if ($offset -gt 0 -and $offset -le $in.Length) { [void]$in.Seek($offset, [IO.SeekOrigin]::Begin); $append = $true }
    } else {
      $request = [Net.HttpWebRequest]::Create($Url)
      if ($offset -gt 0) { $request.AddRange($offset) }
      try { $response = $request.GetResponse() }
      catch {
        $e = $_.Exception
        while ($e -and -not ($e -is [Net.WebException])) { $e = $e.InnerException }
        if (-not $Again -and $e -and $e.Response -and [int]$e.Response.StatusCode -eq 416) {
          Remove-Item -LiteralPath $Partial -Force -ErrorAction SilentlyContinue
          return (FetchReleaseFile $Url $Partial $true)
        }
        return $false
      }
      $append = $offset -gt 0 -and [int]$response.StatusCode -eq 206
      $in = $response.GetResponseStream()
    }
    $mode = if ($append) { [IO.FileMode]::Append } else { [IO.FileMode]::Create }
    $out = [IO.File]::Open($Partial, $mode, [IO.FileAccess]::Write)
    $buffer = New-Object byte[] 1048576
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $received = 0L
    while (($read = $in.Read($buffer, 0, $buffer.Length)) -gt 0) {
      $out.Write($buffer, 0, $read)
      $received += $read
      if ($clock.Elapsed.TotalSeconds -ge $ProgressSeconds) {
        [Console]::Out.WriteLine("    ${name}: $([math]::Floor($out.Length / 1MB)) MB baixados até agora…")
        $clock.Restart()
      }
    }
    -not ($response -and $response.ContentLength -ge 0 -and $received -lt $response.ContentLength)
  } catch { $false }
  finally {
    if ($out) { $out.Dispose() }
    if ($in) { $in.Dispose() }
    if ($response) { $response.Close() }
  }
}

function ForgetPartial([string]$PartialDir) {
  Remove-Item -LiteralPath $PartialDir -Recurse -Force -ErrorAction SilentlyContinue
  try { [IO.Directory]::Delete((Split-Path -Parent $PartialDir)) } catch { $null = $_ }
}

function FetchWithRetries([string]$Url, [string]$Partial) {
  $retries = if ($Url -like 'file:*') { 0 } else { 3 }
  for ($attempt = 0; $attempt -le $retries; $attempt++) {
    if ($attempt -gt 0) { Start-Sleep -Seconds ([math]::Pow(2, $attempt - 1)) }
    if (FetchReleaseFile $Url $Partial) { return $true }
  }
  $false
}

function PendingFiles($Files, [string]$Dir) {
  @($Files | Where-Object { $_ } | Where-Object {
    $destination = Join-Path $Dir $_.name
    -not ((Test-Path -LiteralPath $destination -PathType Leaf) -and ((Sha256Of $destination) -eq $_.sha256))
  })
}

function InstallFiles($Files, [string]$Dir, [string]$PartialDir, [string]$Label, [string]$Intro, [string]$OfWhat) {
  $Files = @($Files | Where-Object { $_ })
  if ($Files.Count -eq 0) { Fail "ler a lista de arquivos $OfWhat" }
  $pending = @(PendingFiles $Files $Dir)
  if ($pending.Count -eq 0) { "${Label}: já estava pronto."; return }
  $Intro
  foreach ($attempt in 1..2) {
    try {
      New-Item -ItemType Directory -Path $Dir -Force | Out-Null
      New-Item -ItemType Directory -Path $PartialDir -Force | Out-Null
      break
    } catch { if ($attempt -eq 2) { Fail "preparar $OfWhat" } }
  }
  $n = 0
  foreach ($file in $pending) {
    $n++
    $partial = Join-Path $PartialDir $file.name.Replace('/', '__')
    $started = (Test-Path -LiteralPath $partial -PathType Leaf) -and (Get-Item -LiteralPath $partial).Length -gt 0
    if ($started) { "  ($n de $($pending.Count)) continuando $($file.name) de onde parou…" }
    else { "  ($n de $($pending.Count)) baixando $($file.name)…" }
    $destination = Join-Path $Dir $file.name
    Remove-Item -LiteralPath $destination -Force -ErrorAction SilentlyContinue
    if (-not $started -or (Sha256Of $partial) -ne $file.sha256) {
      if (-not (FetchWithRetries $file.url $partial)) {
        $arrived = (Test-Path -LiteralPath $partial -PathType Leaf) -and (Get-Item -LiteralPath $partial).Length -gt 0
        if (-not $arrived) { ForgetPartial $PartialDir }
        Fail "baixar o arquivo $($file.name) $OfWhat"
      }
    }
    if ((Sha256Of $partial) -ne $file.sha256) {
      ForgetPartial $PartialDir
      "O arquivo $($file.name) $OfWhat chegou corrompido e foi apagado. Tente de novo: o que já estava pronto continua pronto."
      Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue
      exit 1
    }
    try {
      New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
      Move-Item -LiteralPath $partial -Destination $destination
    } catch { Fail "guardar o arquivo $($file.name) $OfWhat" }
  }
  ForgetPartial $PartialDir
  "${Label}: pronto."
}

function InstallModel {
  InstallFiles (ModelFiles) $ModelDir $ModelPartialDir 'Modelo de fala' 'Modelo de fala (o que entende as suas falas, baixado uma só vez): baixando cerca de 1,6 GB, pode levar alguns minutos…' 'do modelo de fala'
}

function InstallVoskRuntime {
  if (-not (FindPython)) { InstallPython }
  if (FindVosk) { 'Segundo ouvinte (Vosk), o programa: já estava pronto.' }
  else {
    'Segundo ouvinte (o Vosk, que confere se cada imagem entra na palavra certa), o programa: baixando cerca de 15 MB…'
    InstallIntoPrivatePython "vosk==$VoskVersion"
    if ($LASTEXITCODE -ne 0) { Fail 'baixar o programa do segundo ouvinte' }
    if (-not (FindVosk)) { Fail 'fazer o programa do segundo ouvinte funcionar' }
    'Segundo ouvinte (Vosk), o programa: pronto.'
  }
}

function InstallVoskModel {
  InstallFiles (VoskFiles) $VoskModelDir $VoskPartialDir 'Modelo do segundo ouvinte' 'Modelo do segundo ouvinte (em português, baixado uma só vez): baixando cerca de 32 MB…' 'do modelo do segundo ouvinte'
}

function InstallVosk {
  InstallVoskRuntime
  InstallVoskModel
}

function InstallFaceRuntime {
  if (-not (FindPython)) { InstallPython }
  if (FindFaceRuntime) { 'Detector de rosto, o programa: já estava pronto.' }
  else {
    "Detector de rosto (mede onde fica o seu rosto em cada imagem), o programa: baixando cerca de $FaceRuntimeMegabytes MB…"
    InstallIntoPrivatePython $FaceRuntimeRequirements
    if ($LASTEXITCODE -ne 0) { Fail 'baixar o programa do detector de rosto' }
    if (-not (FindFaceRuntime)) { Fail 'fazer o programa do detector de rosto funcionar' }
    'Detector de rosto, o programa: pronto.'
  }
}

function InstallDepth {
  InstallFaceRuntime
  InstallFiles (DepthFiles) $DepthDir $DepthPartialDir 'Profundidade das fotos' "Profundidade das fotos (faz a câmera passear dentro da imagem, baixada uma só vez): baixando cerca de $DepthModelMegabytes MB…" 'da profundidade das fotos'
}

function InstallFaceModel {
  InstallFiles (FaceDetectorFiles) $FaceDetectorDir $FaceDetectorPartialDir 'Modelo do detector de rosto' 'Modelo do detector de rosto (baixado uma só vez): baixando menos de 1 MB…' 'do modelo do detector de rosto'
}

function InstallFaceDetector {
  InstallFaceRuntime
  InstallFaceModel
}

function AnnounceVoiceDownload {
  $megabytes = 0
  if (-not (FindKokoroRuntime $KokoroRequirements)) { $megabytes += $KokoroRuntimeMegabytes }
  if (@(PendingFiles (KokoroFiles) $KokoroDir).Count -gt 0) { $megabytes += $KokoroFilesMegabytes }
  if ($megabytes -gt 0) { "Voz offline: baixando cerca de $megabytes MB ao todo, uma única vez, pode levar alguns minutos…" }
}

function InstallKokoroRuntime {
  if (FindKokoroRuntime $KokoroRequirements) { 'Voz offline gratuita (Kokoro), o programa: já estava pronto.'; return }
  "Voz offline gratuita (Kokoro), o programa: baixando cerca de $KokoroRuntimeMegabytes MB…"
  InstallIntoPrivatePython $KokoroRequirements
  if ($LASTEXITCODE -ne 0) { Fail 'baixar o programa da voz offline gratuita' }
  if (-not (FindKokoroRuntime $KokoroRequirements)) { Fail 'fazer o programa da voz offline gratuita funcionar' }
  'Voz offline gratuita (Kokoro), o programa: pronto.'
}

function InstallKokoroFiles {
  InstallFiles (KokoroFiles) $KokoroDir $KokoroPartialDir 'Voz offline gratuita (Kokoro)' "Voz offline gratuita (Kokoro, a voz $KokoroVoiceName, baixada uma só vez): baixando cerca de $KokoroFilesMegabytes MB…" 'da voz offline gratuita'
}

function RemoveRetiredPiper {
  $hasRetiredProgram = Test-Path -LiteralPath $RetiredPiperProgram
  if (-not ($hasRetiredProgram -or (Test-Path -LiteralPath $RetiredPiperVoiceDir) -or (Test-Path -LiteralPath $RetiredPiperPartialDir))) { return }
  if ($hasRetiredProgram) {
    InstallUv
    KeepUvInDataFolder
    & $Uv pip uninstall --quiet --python $PortablePython $RetiredPiperPackage 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail 'remover a voz offline antiga' }
  }
  Remove-Item -LiteralPath $RetiredPiperVoiceDir -Recurse -Force -ErrorAction SilentlyContinue
  ForgetPartial $RetiredPiperPartialDir
  'Voz offline antiga (Piper): removida.'
}

function InstallVoice {
  AnnounceVoiceDownload
  InstallKokoroRuntime
  InstallKokoroFiles
  RemoveRetiredPiper
}

function NpmInstall([string]$Node, [string]$NpmCli, [string]$Folder) {
  Push-Location -LiteralPath $Folder
  try {
    if (Test-Path -LiteralPath $NpmCli) { & $Node $NpmCli install --loglevel=error 2>&1 | Out-Null }
    else { & npm install --loglevel=error 2>&1 | Out-Null }
    $LASTEXITCODE -eq 0
  } catch { $false } finally { Pop-Location }
}

function NpmInstallWithRetries([string]$Node, [string]$NpmCli, [string]$Folder) {
  foreach ($attempt in 1..$NpmAttempts) {
    if ($attempt -gt 1) {
      "Remotion: a internet falhou; esperando um pouco para tentar de novo (tentativa $attempt de $NpmAttempts)…"
      Start-Sleep -Seconds $NpmPauseSeconds
    }
    if (NpmInstall $Node $NpmCli $Folder) { return }
  }
  Fail 'baixar o Remotion'
}

function InstallRemotion {
  switch (PinnedPackagesState $Estudio) {
    'ok' { 'Remotion: já estava pronto.'; return }
    'not-an-estudio' {
      if ($Step -eq 'tudo') { 'Remotion: fica para quando esta pasta virar o seu Estúdio.'; return }
      [Console]::Error.WriteLine('Remotion: esta pasta ainda não é um Estúdio.'); exit 2
    }
    'outdated' { 'Remotion: este Estúdio usa versões antigas dos programas de edição (o Remotion ou o TypeScript, que confere o código das animações). Atualizando só essas versões; seus vídeos e arquivos continuam como estão.' }
  }
  $node = FindNode
  if (-not $node) { Fail 'preparar o Remotion, porque o Node ainda não está pronto' }
  & $node (Join-Path $PSScriptRoot 'alinhar-remotion.mjs') (Resolve-Path -LiteralPath $Estudio).ProviderPath $TemplatePackage
  if ($LASTEXITCODE -ne 0) { Fail 'atualizar o Remotion' }
  $nodeDir = Split-Path -Parent $node
  $npmCli = Join-Path $nodeDir 'node_modules\npm\bin\npm-cli.js'
  $env:Path = "$nodeDir;$env:Path"
  $env:npm_config_cache = Join-Path $DataDir 'cache\npm'
  $env:npm_config_update_notifier = 'false'
  $env:npm_config_fund = 'false'
  $env:npm_config_audit = 'false'
  $env:npm_config_fetch_retries = $NpmFetchRetries
  $env:npm_config_fetch_timeout = $NpmFetchTimeoutMs
  $staging = Join-Path $Tmp 'remotion'
  $prepared = RemotionOnThisComputer $node 'preparar' $Estudio $staging
  if ($LASTEXITCODE -ne 0) { Fail 'preparar o Remotion' }
  $linked = 'proprio'
  if ($prepared -eq 'pronto') { 'Remotion (o editor de animações): este computador já tem; ligando este Estúdio a ele, sem baixar de novo.' }
  if ($prepared -eq 'baixar') {
    'Remotion (o editor de animações), guardado uma só vez neste computador para todos os seus Estúdios: baixando cerca de 250 MB…'
    NpmInstallWithRetries $node $npmCli $staging
  }
  if ($prepared -ne 'proprio') {
    $linked = RemotionOnThisComputer $node 'ligar' $Estudio $staging
    if ($LASTEXITCODE -ne 0) { Fail 'fazer o Remotion funcionar' }
  }
  if ($linked -ne 'ligado') {
    'Remotion (o editor de animações): este Estúdio precisa de uma cópia só dele. Baixando cerca de 250 MB para dentro da pasta…'
    NpmInstallWithRetries $node $npmCli (Resolve-Path -LiteralPath $Estudio).ProviderPath
  }
  if ((PinnedPackagesState $Estudio) -ne 'ok') { Fail 'fazer o Remotion funcionar' }
  'Remotion: pronto.'
}

function RunLane([string]$Name) {
  switch ($Name) {
    'model' { InstallModel }
    'python' {
      InstallPython
      InstallSpeechGpu
      InstallYtdlp
      InstallVoskRuntime
      InstallFaceRuntime
      InstallFaceModel
    }
    'tools' {
      InstallNode
      InstallFfmpeg
      InstallVoskModel
      InstallRemotion
    }
  }
}

function StartLane([string]$Name) {
  $absolute = { param($Path) $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path) }
  Start-Job -ArgumentList (Get-Process -Id $PID).Path, $PSCommandPath, $Name, (& $absolute $DataDir), (& $absolute $Estudio) -ScriptBlock {
    param($Program, $Script, $LaneName, $Data, $EstudioFolder)
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    & $Program -NoProfile -ExecutionPolicy Bypass -File $Script -Step tudo -Lane $LaneName -DataDir $Data -Estudio $EstudioFolder 2>&1 | ForEach-Object { "$_" }
    [pscustomobject]@{ ExitCode = $LASTEXITCODE }
  }
}

function InstallEverything {
  $jobs = @($Lanes | ForEach-Object { StartLane $_ })
  $exitCodes = @{}
  try {
    do {
      $running = @($jobs | Where-Object { $_.State -eq 'Running' }).Count -gt 0
      foreach ($job in $jobs) {
        foreach ($item in @(Receive-Job -Job $job -ErrorAction SilentlyContinue)) {
          if ($item -is [string]) { [Console]::Out.WriteLine($item) }
          elseif ($null -ne $item.ExitCode) { $exitCodes[$job.Id] = $item.ExitCode }
        }
      }
      if ($running) { Start-Sleep -Milliseconds 200 }
    } while ($running)
  } finally { $jobs | Remove-Job -Force -ErrorAction SilentlyContinue }
  $answered = @($jobs | Where-Object { $exitCodes.ContainsKey($_.Id) }).Count
  if ($answered -lt $jobs.Count) { Fail 'preparar o computador' }
  if (@($jobs | Where-Object { $exitCodes[$_.Id] -ne 0 }).Count -gt 0) {
    Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue
    exit 1
  }
}

try {
  switch ($Step) {
    'node' { InstallNode }
    'ffmpeg' { InstallFfmpeg }
    'python' { InstallPython; InstallSpeechGpu }
    'ytdlp' { InstallYtdlp }
    'modelo' { InstallModel }
    'vosk' { InstallVosk }
    'rosto' { InstallFaceDetector }
    'voz' { InstallVoice }
    'profundidade' { InstallDepth }
    'remotion' { InstallRemotion }
    'tudo' {
      if ($Lane) { RunLane $Lane }
      else {
        InstallEverything
        'Computador preparado para editar vídeos.'
      }
    }
  }
} finally { ForgetComputerCheck }
Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue
exit 0
