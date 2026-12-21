param([string]$SunbirdHome = (Join-Path $env:LOCALAPPDATA 'DiscordPhoenix/sunbird'))

$ErrorActionPreference = 'Stop'
$sha256 = 'bb238a8dec4841e4ef69f2074ee220890a5d9728e6d94722905618068133faba'
$dll = Join-Path $PSScriptRoot 'always-animate.dll'
if ((Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash -ne $sha256) {
    throw 'The DLL does not match the library pinned by the plugin.'
}
if (!(Test-Path -LiteralPath (Join-Path $SunbirdHome 'plugins') -PathType Container)) {
    throw 'Sunbird was not found. Pass its data directory with -SunbirdHome.'
}
$native = Join-Path $SunbirdHome 'native'
New-Item -ItemType Directory -Path $native -Force | Out-Null
Copy-Item -LiteralPath $dll -Destination (Join-Path $native "$sha256.dll")
Write-Output 'Native library staged. Import always-animate.js from Settings > Sunbird.'
