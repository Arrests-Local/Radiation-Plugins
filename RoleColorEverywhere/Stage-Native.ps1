param([string]$SunbirdHome = (Join-Path $env:LOCALAPPDATA 'DiscordPhoenix/sunbird'))

$ErrorActionPreference = 'Stop'
$sha256 = '9991ded263d20a7ced3287580233741f86ad30c76f36c3acee20fec74a00d8e8'
$dll = Join-Path $PSScriptRoot 'voice-color.dll'
if ((Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash -ne $sha256) {
    throw 'The DLL does not match the library pinned by the plugin.'
}
if (!(Test-Path -LiteralPath (Join-Path $SunbirdHome 'plugins') -PathType Container)) {
    throw 'Sunbird was not found. Pass its data directory with -SunbirdHome.'
}
$native = Join-Path $SunbirdHome 'native'
New-Item -ItemType Directory -Path $native -Force | Out-Null
Copy-Item -LiteralPath $dll -Destination (Join-Path $native "$sha256.dll")
Write-Output 'Native library staged. Import role-color-everywhere.js from Settings > Sunbird.'











