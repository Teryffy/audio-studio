<#
.SYNOPSIS
  Устанавливает Native Messaging host com.audiostudio.airpods для Brave и/или Chrome на Windows (HKCU).
  Не меняет драйверы, Secure Boot и системные разделы реестра.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-windows.ps1 -ExtensionId abcdefghijklmnopqrstuvwxyzabcdef
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ExtensionId,

  [ValidateSet('all', 'brave', 'chrome')]
  [string]$Browser = 'all',

  [string]$NodePath = '',

  [string]$CliPath = ''
)

$ErrorActionPreference = 'Stop'
$HostName = 'com.audiostudio.airpods'

if ($ExtensionId -notmatch '^[a-p]{32}$') {
  throw "Некорректный ID расширения: '$ExtensionId'. Нужен 32-символьный ID со страницы brave://extensions или chrome://extensions."
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$HostScript = [System.IO.Path]::GetFullPath((Join-Path $ScriptDir '..\src\host.mjs'))

if (-not (Test-Path -LiteralPath $HostScript -PathType Leaf)) {
  throw "Не найден файл хоста: $HostScript"
}

if ([string]::IsNullOrWhiteSpace($NodePath)) {
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $nodeCmd) {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  }
  if ($nodeCmd) {
    $NodePath = $nodeCmd.Source
  }
}

if ([string]::IsNullOrWhiteSpace($NodePath) -or -not (Test-Path -LiteralPath $NodePath -PathType Leaf)) {
  throw "Node.js не найден. Установите Node.js >= 20 или передайте -NodePath C:\Program Files\nodejs\node.exe"
}

$nodeMajor = [int](& $NodePath -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 20) {
  throw "Требуется Node.js >= 20 (найден v$nodeMajor)."
}

if (-not [string]::IsNullOrWhiteSpace($CliPath)) {
  if (-not [System.IO.Path]::IsPathRooted($CliPath) -or -not (Test-Path -LiteralPath $CliPath -PathType Leaf)) {
    throw "-CliPath должен указывать на существующий абсолютный путь к librepods-ctl.exe."
  }
}

$InstallDir = Join-Path $env:LOCALAPPDATA 'PulsePlus\AirPodsHost'
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

$BatPath = Join-Path $InstallDir "$HostName.bat"
$ManifestPath = Join-Path $InstallDir "$HostName.json"

$batLines = @('@echo off')
if (-not [string]::IsNullOrWhiteSpace($CliPath)) {
  $batLines += "set `"PULSE_AIRPODS_CLI_PATH=$CliPath`""
}
$batLines += "`"$NodePath`" `"$HostScript`""
$batContent = ($batLines -join "`r`n") + "`r`n"

# Write ASCII/UTF-8 without BOM so cmd.exe and Chromium JSON parser never fail
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($BatPath, $batContent, $utf8NoBom)

$manifestObj = [ordered]@{
  name            = $HostName
  description     = 'Pulse+ Native Messaging host for AirPods control (Windows)'
  path            = $BatPath
  type            = 'stdio'
  allowed_origins = @("chrome-extension://$ExtensionId/")
}
$manifestJson = ($manifestObj | ConvertTo-Json -Depth 4) + "`n"
[System.IO.File]::WriteAllText($ManifestPath, $manifestJson, $utf8NoBom)

function Register-BrowserHost {
  param(
    [string]$RegPath,
    [string]$Label
  )
  New-Item -Path $RegPath -Force | Out-Null
  Set-ItemProperty -Path $RegPath -Name '(Default)' -Value $ManifestPath
  Write-Host "OK: зарегистрирован Native Messaging host для $Label -> $RegPath"
}

if ($Browser -eq 'all' -or $Browser -eq 'brave') {
  Register-BrowserHost -RegPath "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$HostName" -Label 'Brave'
}

if ($Browser -eq 'all' -or $Browser -eq 'chrome') {
  Register-BrowserHost -RegPath "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName" -Label 'Chrome'
}

Write-Host "OK: обёртка: $BatPath"
Write-Host "OK: манифест: $ManifestPath"

$defaultCtl = Join-Path $env:LOCALAPPDATA 'LibrePods\librepods-ctl.exe'
if ([string]::IsNullOrWhiteSpace($CliPath) -and -not (Test-Path -LiteralPath $defaultCtl -PathType Leaf)) {
  Write-Warning "librepods-ctl.exe не найден по пути $defaultCtl. Установите и запустите LibrePods для Windows (github.com/raab-ing/librepods-windows)."
}

Write-Host ""
Write-Host "Готово. Откройте popup Pulse+ в браузере (приложение LibrePods должно быть запущено в трее)."
