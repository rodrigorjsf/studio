# WHAT  Windows twin of verificar.sh: checks Node, ffmpeg, ffprobe, Python with
#       faster-whisper, the speech model's files and (inside an Estúdio) the Remotion
#       dependencies. Never installs.
# WHY   The session-start hook and the estudio skill must know what is missing before the
#       Diretor asks the one preparation question.
# WHEN  At every session start on Windows (hooks/hooks.json) and whenever the skill needs
#       the paths of the tools.
# HOW   powershell -NoProfile -ExecutionPolicy Bypass -File verificar.ps1 [-Json] [-DataDir <folder>] [-Estudio <folder>]
#       Defaults: $env:CLAUDE_PLUGIN_DATA and $env:CLAUDE_PROJECT_DIR (else the current
#       folder). Same output as verificar.sh. Always exits 0.
param(
  [switch]$Json,
  [string]$DataDir = $env:CLAUDE_PLUGIN_DATA,
  [string]$Estudio = $(if ($env:CLAUDE_PROJECT_DIR) { $env:CLAUDE_PROJECT_DIR } else { (Get-Location).Path })
)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if (-not $DataDir) { $DataDir = Join-Path $env:TEMP 'estudio-no-data' }
. (Join-Path $PSScriptRoot 'lib\ferramentas.ps1')

$estudioFolder = try { (Resolve-Path -LiteralPath $Estudio -ErrorAction Stop).ProviderPath } catch { $Estudio }
$cached = CachedComputerCheck $estudioFolder
if ($cached) {
  if ($Json) { $cached }
  exit 0
}

$probe = ProbePython
$tools = [ordered]@{
  node = FindNode
  ffmpeg = FindFfmpeg
  ffprobe = FindFfprobe
  python = $probe.Program
  ytdlp = LocateYtdlp
}
$model = ModelState
$vosk = if ((VoskOf $probe) -and (VoskModelState) -eq 'ok') { 'ok' } else { 'missing' }
$faceDetector = if ((FaceRuntimeOf $probe) -and (FaceDetectorModelState) -eq 'ok') { 'ok' } else { 'missing' }
$remotion = PinnedPackagesState $Estudio
$remotionOnComputer = RemotionOnComputer $remotion $tools.node $Estudio
$speechGpu = if (HasNvidiaGpu) { SpeechGpuOf $probe } else { 'none' }
$missing = New-Object System.Collections.Generic.List[string]
foreach ($name in @('node', 'ffmpeg', 'ffprobe', 'python')) {
  $absent = if ($name -eq 'node') { $tools.node -ne $PortableNode } else { -not $tools[$name] }
  if ($absent) { $missing.Add($name) }
}
if ($model -eq 'missing') { $missing.Add('speech-model') }
if ($tools.python -and $speechGpu -eq 'missing') { $missing.Add('speech-gpu') }
if ($vosk -eq 'missing') { $missing.Add('vosk') }
if ($faceDetector -eq 'missing') { $missing.Add('face-detector') }
if ($remotion -in @('missing', 'outdated')) { $missing.Add('remotion') }

$result = [ordered]@{ os = 'windows'; missing = [string[]]$missing.ToArray(); tools = $tools; remotion = $remotion; remotionOnComputer = $remotionOnComputer; speechGpu = $speechGpu } |
  ConvertTo-Json -Compress -Depth 3
if ($Json) {
  $result
} elseif (($missing -join ' ') -eq 'remotion' -and $remotion -eq 'missing' -and $remotionOnComputer) {
  'Estúdio setup check (nothing was installed): this computer already has Remotion and this Estúdio is not linked to it yet. The estudio skill links it with the remotion step, which downloads nothing and needs no question.'
} elseif ($missing.Count -gt 0) {
  "Estúdio setup check (nothing was installed): missing $($missing -join ' '). Before editing, the estudio skill asks the Criadora its one preparation question; never install anything without her yes."
}

if ($missing.Count -eq 0) {
  $paths = @($PortableNode, $tools.ffmpeg, $tools.ffprobe, $tools.python, $ModelManifest, $TemplatePackage) + @($probe.Report.files)
  $paths += @(ModelFiles | ForEach-Object { Join-Path $ModelDir $_.name })
  $paths += @(VoskFiles | ForEach-Object { Join-Path $VoskModelDir $_.name })
  $paths += @(FaceDetectorFiles | ForEach-Object { Join-Path $FaceDetectorDir $_.name })
  $nvidiaSmi = OnPath 'nvidia-smi'
  if ($nvidiaSmi) { $paths += $nvidiaSmi }
  $absentFile = $null
  if ($remotion -eq 'not-an-estudio') { $absentFile = Join-Path $estudioFolder 'estudio.json' }
  else {
    $paths += Join-Path $estudioFolder 'estudio.json'
    foreach ($package in $PinnedPackages) { $paths += Join-Path $estudioFolder ('node_modules\' + $package.Replace('/', '\') + '\package.json') }
  }
  RememberComputerCheck $estudioFolder $result $absentFile ([string[]]$paths)
}
exit 0
