# Shared by verificar.ps1 and instalar.ps1 (Windows PowerShell 5.1 and later): where the
# portable runtimes live inside the plugin data folder and how to tell whether each tool
# works. Dot-source it after setting $DataDir (the plugin data folder). The macOS/Linux twin
# is ferramentas.sh; the layout is the same, with Windows file names:
#   runtime\node\bin\node.exe          portable Node (official zip, unpacked into bin\ so the
#                                      path matches macOS/Linux: the local services server
#                                      always runs on it, and plugin.json names that path)
#   runtime\ffmpeg\ffmpeg.exe|ffprobe.exe  static ffmpeg build
#   runtime\uv\uv.exe                  uv, which provides Python
#   runtime\uv-python\                 the Python interpreter uv downloads
#   runtime\python\Scripts\python.exe  a virtual environment holding faster-whisper
#   modelos\large-v3-turbo\            the speech model's files, downloaded by the Preparação
#   cache\uv, cache\npm                download caches
#   tmp\                               partial downloads, removed after each step
# Claude Code deletes the plugin data folder on uninstall, so nothing is left behind.

$Runtime = Join-Path $DataDir 'runtime'
$PortableNode = Join-Path $Runtime 'node\bin\node.exe'
$PortableFfmpeg = Join-Path $Runtime 'ffmpeg\ffmpeg.exe'
$PortableFfprobe = Join-Path $Runtime 'ffmpeg\ffprobe.exe'
$PortablePython = Join-Path $Runtime 'python\Scripts\python.exe'
$PortableYtdlp = Join-Path $Runtime 'python\Scripts\yt-dlp.exe'
$RetiredPiperProgram = Join-Path $Runtime 'python\Scripts\piper.exe'
$RetiredPiperPackage = 'piper-tts'
$PortablePhonemize = Join-Path $Runtime 'python\Scripts\phonemize.exe'

# The speech model: transcrever.py loads it from modelos\<model name> by path. The list of its
# files (name, sha256, download URL) is the `speech-model` source of vendor.json; the
# ESTUDIO_MODEL_MANIFEST override points at another manifest, so tests can serve local files.
$ModelName = 'large-v3-turbo'
$ModelDir = Join-Path $DataDir "modelos\$ModelName"
$ModelPartialDir = Join-Path $DataDir 'partial\speech-model' # a model file cut halfway, continued by the next run
$ModelManifest = if ($env:ESTUDIO_MODEL_MANIFEST) { $env:ESTUDIO_MODEL_MANIFEST } else { Join-Path $PSScriptRoot '..\..\vendor.json' }

$RetiredPiperVoiceDir = Join-Path $DataDir 'modelos\voz\pt_BR-cadu-medium'
$RetiredPiperPartialDir = Join-Path $DataDir 'partial\local-voice'

$KokoroVoiceName = 'pm_alex'
$KokoroDir = Join-Path $DataDir 'modelos\voz\kokoro'
$KokoroPartialDir = Join-Path $DataDir 'partial\kokoro-voice'

$VoskModelName = 'vosk-model-small-pt-0.3'
$VoskModelDir = Join-Path $DataDir "modelos\$VoskModelName"
$VoskPartialDir = Join-Path $DataDir 'partial\local-listener'

# The program exists and runs successfully.
function Works([string]$Program, [string[]]$Arguments) {
  if (-not $Program -or -not (Test-Path -LiteralPath $Program -PathType Leaf)) { return $false }
  try { & $Program @Arguments *> $null; return $LASTEXITCODE -eq 0 } catch { return $false }
}

# Programs on the computer's own PATH. The WindowsApps "python.exe" is a stub that opens
# the Microsoft Store, so it is never touched.
function OnPath([string]$Name) {
  Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue |
    Where-Object { $_.Source -notlike '*\WindowsApps\*' } |
    Select-Object -First 1 -ExpandProperty Source
}

function FindWorking([string[]]$Candidates, [string[]]$Arguments) {
  foreach ($candidate in $Candidates) { if (Works $candidate $Arguments) { return $candidate } }
  return $null
}

function FindNode { FindWorking @($PortableNode, (OnPath 'node')) @('--version') }
# The local services server starts on the portable Node only: a Node of the computer's own does not count for it.
function PortableNodeWorks { Works $PortableNode @('--version') }
function FindFfmpeg { FindWorking @($PortableFfmpeg, (OnPath 'ffmpeg')) @('-version') }
function FindFfprobe { FindWorking @($PortableFfprobe, (OnPath 'ffprobe')) @('-version') }
# Python counts only with faster-whisper installed.
function FindPython {
  FindWorking @($PortablePython, (OnPath 'python')) @('-c', 'import importlib.util, sys; sys.exit(importlib.util.find_spec(''faster_whisper'') is None)')
}

function FindYtdlp { FindWorking @($PortableYtdlp, (OnPath 'yt-dlp')) @('--version') }

$KokoroRuntimeCheck = 'import importlib.metadata as metadata, sys; installed = {d.metadata[''Name''].lower().replace(''_'', ''-''): d.version for d in metadata.distributions()}; wanted = [r.partition(''=='') for r in sys.argv[1:]]; sys.exit(any(name not in installed or (version and installed[name] != version) for name, _, version in wanted))'

function FindKokoroRuntime([string[]]$Requirements) {
  (Works $PortablePython (@('-c', $KokoroRuntimeCheck) + $Requirements)) -and (Works $PortablePhonemize @('--version'))
}

function HasNvidiaGpu { Works (OnPath 'nvidia-smi') @('-L') }

function SpeechGpuState {
  if (-not (HasNvidiaGpu)) { return 'none' }
  $python = FindPython
  if ($python -and $python -ne $PortablePython) { return 'none' }
  if (Works $python @('-c', 'import importlib.util, sys; sys.exit(any(importlib.util.find_spec(p) is None for p in (''nvidia.cublas'', ''nvidia.cudnn'')))')) { return 'ok' }
  return 'missing'
}

function FindVosk {
  $python = FindPython
  if ($python -and (Works $python @('-c', 'import vosk'))) { $python }
}

$TemplatePackage = Join-Path $PSScriptRoot '..\..\template\package.json'
$RemotionChecked = @('remotion', '@remotion/cli')

function PackageVersion([string]$PackageFile) {
  try { (Get-Content -LiteralPath $PackageFile -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json).version } catch { $null }
}

function TemplatePin([string]$Name) {
  (Get-Content -LiteralPath $TemplatePackage -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json).dependencies.$Name
}

function RemotionState([string]$Folder) {
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'estudio.json'))) { return 'not-an-estudio' }
  $packageFiles = @{}
  foreach ($name in $RemotionChecked) { $packageFiles[$name] = Join-Path $Folder ('node_modules\' + $name.Replace('/', '\') + '\package.json') }
  foreach ($name in $RemotionChecked) { if (-not (Test-Path -LiteralPath $packageFiles[$name])) { return 'missing' } }
  foreach ($name in $RemotionChecked) {
    $installed = PackageVersion $packageFiles[$name]
    if (-not $installed -or $installed -ne (TemplatePin $name)) { return 'outdated' }
  }
  return 'ok'
}

function SourceFiles([string]$Id) {
  try {
    $source = (Get-Content -LiteralPath $ModelManifest -Raw -Encoding UTF8 | ConvertFrom-Json).sources |
      Where-Object { $_.id -eq $Id } | Select-Object -First 1
    @($source.files | Where-Object { $_.name })
  } catch { @() }
}

function ModelFiles { SourceFiles 'speech-model' }
function KokoroFiles { SourceFiles 'kokoro-voice' }
function VoskFiles { SourceFiles 'local-listener' }

# ok | missing. Missing when the manifest lists no file or any listed file is absent from the
# model folder. Presence only: hashing 1.6 GB at every session start is too slow; instalar.ps1
# verifies the sha256 of every file when it downloads or re-runs.
function ModelState { FilesState @(ModelFiles) $ModelDir }
function VoskModelState { FilesState @(VoskFiles) $VoskModelDir }

function FilesState($Files, [string]$Dir) {
  $Files = @($Files | Where-Object { $_ })
  if ($Files.Count -eq 0) { return 'missing' }
  foreach ($file in $Files) {
    if (-not (Test-Path -LiteralPath (Join-Path $Dir $file.name) -PathType Leaf)) { return 'missing' }
  }
  return 'ok'
}

# The file's sha256, lowercase hex.
function Sha256Of([string]$File) { (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() }
