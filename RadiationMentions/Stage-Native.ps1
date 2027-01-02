# SPDX-License-Identifier: GPL-3.0-only
param([string]$SunbirdHome = (Join-Path $env:LOCALAPPDATA 'DiscordPhoenix/sunbird'))

$ErrorActionPreference = 'Stop'
$sha256 = '26f3db186f477c96bd7966d7cabed40ba719ec0a8ad7c2b4a016839357ae0ecf'
$dll = Join-Path $PSScriptRoot 'mentions.dll'
if ((Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash -ne $sha256) {
    throw 'The DLL does not match the library pinned by Radiation Mentions.'
}
if (!(Test-Path -LiteralPath (Join-Path $SunbirdHome 'plugins') -PathType Container)) {
    throw 'Sunbird was not found. Pass its data directory with -SunbirdHome.'
}
$native = Join-Path $SunbirdHome 'native'
New-Item -ItemType Directory -Path $native -Force | Out-Null
$target = Join-Path $native "$sha256.dll"
if (!(Test-Path -LiteralPath $target)) {
    [IO.File]::Copy($dll, $target, $false)
}
if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $sha256) {
    throw 'The existing native cache entry failed verification. No files were replaced.'
}
Write-Output 'Library staged. Import radiation-mentions.js in Sunbird and restart Phoenix after native approval.'
