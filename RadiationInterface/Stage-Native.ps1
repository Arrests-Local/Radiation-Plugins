# SPDX-License-Identifier: GPL-3.0-only
param([string]$SunbirdHome = (Join-Path $env:LOCALAPPDATA 'DiscordPhoenix/sunbird'))

$ErrorActionPreference = 'Stop'
$sha256 = '637074f6a69473b03c1482ecd19e8a5f3c0bf122fc6805d8094fd399990abab2'
$dll = Join-Path $PSScriptRoot 'radiation-interface.dll'
if ((Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash -ne $sha256) {
    throw 'The DLL does not match the library pinned by the plugin.'
}
if (!(Test-Path -LiteralPath (Join-Path $SunbirdHome 'plugins') -PathType Container)) {
    throw 'Sunbird was not found. Pass its data directory with -SunbirdHome.'
}
$native = Join-Path $SunbirdHome 'native'
New-Item -ItemType Directory -Path $native -Force | Out-Null
Copy-Item -LiteralPath $dll -Destination (Join-Path $native "$sha256.dll")
Write-Output 'Native library staged. Import radiation-interface.js from Settings > Sunbird.'
