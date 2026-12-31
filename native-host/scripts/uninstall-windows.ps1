<#
.SYNOPSIS
  Удаляет Native Messaging host com.audiostudio.airpods из реестра HKCU (Brave / Chrome) и локальной папки.
#>

[CmdletBinding()]
param(
  [ValidateSet('all', 'brave', 'chrome')]
  [string]$Browser = 'all'
)

$ErrorActionPreference = 'Stop'
$HostName = 'com.audiostudio.airpods'

function Unregister-BrowserHost {
  param(
    [string]$RegPath,
    [string]$Label
  )
  if (Test-Path -LiteralPath $RegPath) {
    Remove-Item -LiteralPath $RegPath -Recurse -Force
    Write-Host "OK: удалён ключ реестра для $Label ($RegPath)"
  } else {
    Write-Host "Ключ реестра для $Label не найден ($RegPath)"
  }
}

if ($Browser -eq 'all' -or $Browser -eq 'brave') {
  Unregister-BrowserHost -RegPath "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$HostName" -Label 'Brave'
}

if ($Browser -eq 'all' -or $Browser -eq 'chrome') {
  Unregister-BrowserHost -RegPath "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName" -Label 'Chrome'
}

$InstallDir = Join-Path $env:LOCALAPPDATA 'PulsePlus\AirPodsHost'
if ($Browser -eq 'all' -and (Test-Path -LiteralPath $InstallDir)) {
  Remove-Item -LiteralPath $InstallDir -Recurse -Force
  Write-Host "OK: удалена папка хоста ($InstallDir)"
}

Write-Host "Удаление завершено."
