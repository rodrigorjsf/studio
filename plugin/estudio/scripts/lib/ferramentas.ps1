# Shared by verificar.ps1 and instalar.ps1 (Windows PowerShell 5.1 and later): where the
# portable runtimes live inside the plugin data folder and how to tell whether each tool
# works. Dot-source it after setting $DataDir (the plugin data folder). The macOS/Linux twin
# is ferramentas.sh; the layout is the same, with Windows file names:
#   runtime\ffmpeg\ffmpeg.exe|ffprobe.exe  static ffmpeg build
#   runtime\uv\uv.exe                  uv, which provides Python
#   runtime\uv-python\                 the Python interpreter uv downloads
#   runtime\python\Scripts\python.exe  a virtual environment holding faster-whisper
#   runtime\remotion\<version>-...\   the Remotion packages, one copy for every Estudio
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

$FaceDetectorDir = Join-Path $DataDir 'modelos\rosto'
$FaceDetectorPartialDir = Join-Path $DataDir 'partial\face-detector'

$DepthDir = Join-Path $DataDir 'modelos\profundidade'
$DepthPartialDir = Join-Path $DataDir 'partial\photo-depth'

# The program exists and runs successfully.
function Works([string]$Program, [string[]]$Arguments) {
  if (-not $Program -or -not (Test-Path -LiteralPath $Program -PathType Leaf)) { return $false }
  try { & $Program @Arguments *> $null; return $LASTEXITCODE -eq 0 } catch { return $false }
}

# Programs on the computer's own PATH. The WindowsApps "python.exe" is a stub that opens
# the Microsoft Store, so it is never touched.
function OnPath([string]$Name) {
  $extensions = @($env:PATHEXT -split ';' | Where-Object { $_ })
  foreach ($folder in ($env:Path -split ';')) {
    if (-not $folder) { continue }
    foreach ($extension in $extensions) {
      $candidate = [IO.Path]::Combine($folder, $Name + $extension)
      if ([IO.File]::Exists($candidate) -and $candidate -notlike '*\WindowsApps\*') { return $candidate }
    }
  }
}

function FindWorking([string[]]$Candidates, [string[]]$Arguments) {
  foreach ($candidate in $Candidates) { if (Works $candidate $Arguments) { return $candidate } }
  return $null
}

function FindNode { FindWorking @($PortableNode, (OnPath 'node')) @('--version') }
function PortableNodeWorks { Works $PortableNode @('--version') }
function FindFfmpeg { FindWorking @($PortableFfmpeg, (OnPath 'ffmpeg')) @('-version') }
function FindFfprobe { FindWorking @($PortableFfprobe, (OnPath 'ffprobe')) @('-version') }
function FindYtdlp { FindWorking @($PortableYtdlp, (OnPath 'yt-dlp')) @('--version') }
function LocateYtdlp {
  if (Test-Path -LiteralPath $PortableYtdlp -PathType Leaf) { return $PortableYtdlp }
  $onPath = OnPath 'yt-dlp'
  if ($onPath) { $onPath } else { $null }
}

$PythonProbe = Join-Path $PSScriptRoot '..\verificar-python.py'

function ProbePython {
  foreach ($candidate in @($PortablePython, (OnPath 'python'))) {
    if (-not $candidate -or -not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
    try {
      $lines = & $candidate $PythonProbe 2>$null
      if ($LASTEXITCODE -ne 0) { continue }
      $report = ($lines -join "`n") | ConvertFrom-Json
    } catch { continue }
    if ($report.fasterWhisper -eq $true) { return [pscustomobject]@{ Program = $candidate; Report = $report } }
  }
  [pscustomobject]@{ Program = $null; Report = $null }
}

function FindPython { (ProbePython).Program }

$KokoroRuntimeCheck = 'import importlib.metadata as metadata, sys; installed = {d.metadata[''Name''].lower().replace(''_'', ''-''): d.version for d in metadata.distributions()}; wanted = [r.partition(''=='') for r in sys.argv[1:]]; sys.exit(any(name not in installed or (version and installed[name] != version) for name, _, version in wanted))'

function FindKokoroRuntime([string[]]$Requirements) {
  (Works $PortablePython (@('-c', $KokoroRuntimeCheck) + $Requirements)) -and (Works $PortablePhonemize @('--version'))
}

function HasNvidiaGpu { Works (OnPath 'nvidia-smi') @('-L') }

function SpeechGpuOf($Probe) {
  if ($Probe.Program -and $Probe.Program -ne $PortablePython) { return 'none' }
  if ($Probe.Report -and $Probe.Report.nvidiaLibraries -eq $true) { return 'ok' }
  return 'missing'
}

function SpeechGpuState {
  if (-not (HasNvidiaGpu)) { return 'none' }
  SpeechGpuOf (ProbePython)
}

function VoskOf($Probe) {
  if ($Probe.Report -and $Probe.Report.vosk -eq $true) { $Probe.Program }
}

function FindVosk { VoskOf (ProbePython) }

function FaceRuntimeOf($Probe) {
  if ($Probe.Report -and $Probe.Report.faceRuntime -eq $true) { $Probe.Program }
}

function FindFaceRuntime { FaceRuntimeOf (ProbePython) }

$TemplatePackage = Join-Path $PSScriptRoot '..\..\template\package.json'
$PinnedPackages = @('remotion', '@remotion/cli', 'typescript')

function PackageVersion([string]$PackageFile) {
  try { (Get-Content -LiteralPath $PackageFile -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json).version } catch { $null }
}

function TemplatePin([string]$Name) {
  $template = Get-Content -LiteralPath $TemplatePackage -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
  if ($template.dependencies.$Name) { return $template.dependencies.$Name }
  $template.devDependencies.$Name
}

function PinnedPackagesState([string]$Folder) {
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'estudio.json'))) { return 'not-an-estudio' }
  $packageFiles = @{}
  foreach ($name in $PinnedPackages) { $packageFiles[$name] = Join-Path $Folder ('node_modules\' + $name.Replace('/', '\') + '\package.json') }
  foreach ($name in $PinnedPackages) { if (-not (Test-Path -LiteralPath $packageFiles[$name])) { return 'missing' } }
  foreach ($name in $PinnedPackages) {
    $installed = PackageVersion $packageFiles[$name]
    if (-not $installed -or $installed -ne (TemplatePin $name)) { return 'outdated' }
  }
  return 'ok'
}

# remotion-do-computador.mjs keeps the packages once in the plugin data folder; each Estúdio's
# node_modules is a junction to them.
function RemotionOnThisComputer([string]$Node, [string]$Action, [string]$Folder, [string]$Staging) {
  $place = (Resolve-Path -LiteralPath $Folder).ProviderPath
  & $Node (Join-Path (Split-Path -Parent $PSScriptRoot) 'remotion-do-computador.mjs') $Action $place $DataDir $TemplatePackage $Staging
}

# True when the Estúdio lacks its Remotion and the plugin data folder already holds it, so the
# remotion step downloads nothing.
function RemotionOnComputer([string]$State, [string]$Node, [string]$Folder) {
  if ($State -notin @('missing', 'outdated') -or -not $Node -or -not (Test-Path -LiteralPath (Join-Path $Runtime 'remotion'))) { return $false }
  try { (RemotionOnThisComputer $Node 'estado' $Folder '' 2>$null) -eq 'pronto' } catch { $false }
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
function FaceDetectorFiles { SourceFiles 'face-detector' }
function DepthFiles { SourceFiles 'photo-depth' }

# ok | missing. Missing when the manifest lists no file or any listed file is absent from the
# model folder. Presence only: hashing 1.6 GB at every session start is too slow; instalar.ps1
# verifies the sha256 of every file when it downloads or re-runs.
function ModelState { FilesState @(ModelFiles) $ModelDir }
function VoskModelState { FilesState @(VoskFiles) $VoskModelDir }
function FaceDetectorModelState { FilesState @(FaceDetectorFiles) $FaceDetectorDir }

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

$CheckCache = Join-Path $DataDir 'cache\computer-check.txt'

function ForgetComputerCheck { Remove-Item -LiteralPath $CheckCache -Force -ErrorAction SilentlyContinue }

function FileStats([string[]]$Paths) {
  $stats = foreach ($path in $Paths) {
    $file = [IO.FileInfo]::new($path)
    if ($file.Exists) { $size = $file.Length; $modified = $file.LastWriteTimeUtc }
    elseif ([IO.Directory]::Exists($path)) { $size = 0; $modified = [IO.Directory]::GetLastWriteTimeUtc($path) }
    else { return $null }
    "$size $([DateTimeOffset]::new($modified).ToUnixTimeSeconds()) $path"
  }
  $stats
}

function CheckInputs([string]$Folder) {
  "estudio $Folder"
  "manifest $ModelManifest"
  "nvidia-smi $(OnPath 'nvidia-smi')"
  "yt-dlp $(LocateYtdlp)"
}

function CachedComputerCheck([string]$Folder) {
  if (-not (Test-Path -LiteralPath $CheckCache -PathType Leaf)) { return $null }
  $inputs = @(); $stats = @(); $paths = @(); $result = $null
  foreach ($line in [IO.File]::ReadAllLines($CheckCache, [Text.Encoding]::UTF8)) {
    if ($line.StartsWith('input ', [StringComparison]::Ordinal)) { $inputs += $line.Substring(6) }
    elseif ($line.StartsWith('absent ', [StringComparison]::Ordinal)) { if (Test-Path -LiteralPath $line.Substring(7)) { return $null } }
    elseif ($line.StartsWith('file ', [StringComparison]::Ordinal)) {
      $stats += $line.Substring(5)
      $paths += ($line.Substring(5) -split ' ', 3)[2]
    }
    elseif ($line.StartsWith('result ', [StringComparison]::Ordinal)) { $result = $line.Substring(7) }
  }
  if (-not $result -or $paths.Count -eq 0) { return $null }
  if (($inputs -join "`n") -ne (@(CheckInputs $Folder) -join "`n")) { return $null }
  $current = @(FileStats $paths)
  if ($current.Count -ne $stats.Count -or ($current -join "`n") -ne ($stats -join "`n")) { return $null }
  $result
}

function RememberComputerCheck([string]$Folder, [string]$Result, [string]$Absent, [string[]]$Paths) {
  $stats = @(FileStats $Paths)
  if ($stats.Count -ne $Paths.Count) { return }
  $lines = @(CheckInputs $Folder | ForEach-Object { "input $_" })
  if ($Absent) { $lines += "absent $Absent" }
  $lines += @($stats | ForEach-Object { "file $_" })
  $lines += "result $Result"
  $pending = "$CheckCache.$PID"
  try {
    New-Item -ItemType Directory -Path (Split-Path -Parent $CheckCache) -Force | Out-Null
    [IO.File]::WriteAllText($pending, (($lines -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $pending -Destination $CheckCache -Force
  } catch { Remove-Item -LiteralPath $pending -Force -ErrorAction SilentlyContinue }
}
