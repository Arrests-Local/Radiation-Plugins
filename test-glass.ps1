# SPDX-License-Identifier: GPL-3.0-only
# Runs only inside new disposable fixture profiles. Never opens Phoenix or GitHub.
param([string]$Archive)
$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ('Radiation-tests-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$pack="$root\Files & themes"
$null=[IO.Directory]::CreateDirectory($root)
if($Archive){
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($Archive,$pack)
    $pack=Join-Path $pack 'RadiationGlass'
}else{
    Copy-Item -LiteralPath "$PSScriptRoot\RadiationGlass" -Destination $pack -Recurse
}
$css='RadiationGlass.theme.css'
$oldLocal=$env:LOCALAPPDATA
$oldOverride=$env:SUNBIRD_DISCORD
function New-Fixture([string]$type){
    $env:SUNBIRD_DISCORD=$null
    $env:LOCALAPPDATA="$root\$type"
    $base=$env:LOCALAPPDATA
    $app="$base\DiscordPhoenix\app"
    $script:sun="$base\DiscordPhoenix\sunbird"
    if($type -eq 'moved'){
        $app="$base\Discord\phoenix-2.0.101652"
        $script:sun="$base\Discord-PhoenixData\sunbird"
    }
    foreach($d in "$base\Sunbird",$app,"$sun\themes","$sun\plugins"){$null=[IO.Directory]::CreateDirectory($d)}
    if($type -eq 'moved'){[IO.File]::WriteAllText("$base\Discord\Update.exe",'fixture')}
    [IO.File]::WriteAllText("$base\Sunbird\discord.txt",$app)
    [IO.File]::WriteAllText("$app\Discord.exe",'fixture')
    [IO.File]::WriteAllText("$app\discord-packaging.json",'{"runtime_executable":"Discord.exe"}')
    [IO.File]::WriteAllText("$sun\plugins.json",'{"disabled":["example"]}')
    [IO.File]::WriteAllText("$sun\themes.json",'{"active":"Another.theme.css","settings":{"Another.theme.css":{"accent":"#abcdef"}}}')
    [IO.File]::WriteAllText("$sun\themes\Other.theme.css",'local theme')
}
function Get-Snapshot {
    @(Get-ChildItem -LiteralPath $sun -Recurse -File|Sort-Object FullName|ForEach-Object {$_.FullName+(Get-FileHash -LiteralPath $_.FullName).Hash}) -join '|'
}
function Invoke-Launcher([string]$name,[string]$fail=''){
    $out='x' | & "$pack\$name.cmd" 2>&1
    $code=$LASTEXITCODE
    $msg=$out -join ' '
    if($fail){
        if(!$code -or $msg -notmatch $fail){throw "Expected failure $fail. Output $msg"}
    }elseif($code){throw "Launcher failed. $msg"}
    return $msg
}
function Assert-That($test,[string]$reason){if(!$test){throw $reason}}
$install='Install Radiation Glass'
$update='Update Radiation Glass'
$restore='Restore Previous Theme'
try{
    New-Fixture 'new'
    $initial=Get-Snapshot
    $null=Invoke-Launcher $install
    Assert-That ([IO.File]::Exists("$sun\themes\$css")) 'Theme missing'
    Assert-That (@(Get-ChildItem "$sun\themes\fonts\radiation-glass\*.ttf").Count -eq 5) 'Expected five fonts'
    $after=Get-Snapshot
    Assert-That ((Invoke-Launcher $install) -match 'already current') 'Install should be idempotent'
    Assert-That ((Get-Snapshot) -ceq $after) 'Repeated install wrote files'
    $null=Invoke-Launcher $restore
    Assert-That ((Get-Snapshot) -ceq $initial) 'Initial install rollback failed'
    Write-Output 'Fresh install, repeat, five fonts and byte-exact rollback passed.'

    # Substitute only the HTTP transport inside the disposable copy. Require
    # the same fixed endpoint and immutable version path as the actual release.
    $path="$pack\Tools\Glass.ps1"
    $original=[IO.File]::ReadAllText($path)
    $mock=@'
    if($base -cne 'https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/'){throw 'Unknown host'}
    $fixture=if($path -ceq 'RadiationGlass/release.json'){"$releaseRoot\release.json"}
    elseif($path -ceq "dist/radiation-glass/$version/$name"){"$releaseRoot\$name"}
    else{throw "Unknown path $path"}
    [IO.File]::AppendAllText("$releaseRoot\requests.txt","$path ")
    return ,([IO.File]::ReadAllBytes($fixture))
'@
    $start=$original.IndexOf('    $response=$http.GetAsync')
    $end=$original.IndexOf('function Read-GlassVersion')
    if($start -lt 0 -or $end -lt $start){throw 'Test transport needs updating'}
    [IO.File]::WriteAllText($path,$original.Substring(0,$start)+$mock+[Environment]::NewLine+'}'+[Environment]::NewLine+$original.Substring($end))
    foreach($type in 'moved','personal'){
        New-Fixture $type
        $legacy=if($type -eq 'moved'){'Radiation-Transparent-for-Sunbird.theme.css'}else{'Manic-Transparent-for-Sunbird.theme.css'}
        $dest="$sun\themes\$legacy"
        $src=[IO.File]::ReadAllText("$pack\$css")
        [IO.File]::WriteAllText($dest,($src -replace '@version \d+\.\d+\.\d+','@version 1.1.49'))
        [IO.File]::WriteAllText("$sun\themes.json",('{"active":"'+$legacy+'","settings":{"'+$legacy+'":{"accent":"#abcdef","muted":"#ffffff"}}}'))
        $prefs=(Get-FileHash "$sun\themes.json").Hash
        $initial=Get-Snapshot
        $null=Invoke-Launcher $update
        Assert-That ([IO.File]::ReadAllText($dest) -ceq $src) 'Wrong installed theme'
        Assert-That (![IO.File]::Exists("$sun\themes\$css")) 'Duplicate theme installed'
        Assert-That ((Get-FileHash "$sun\themes.json").Hash -ceq $prefs) 'Saved colors changed'
        $bold="$sun\themes\fonts\radiation-glass\RadiationFit-Bold.ttf"
        [IO.File]::WriteAllText("$pack\requests.txt",'')
        $null=Invoke-Launcher $update
        Assert-That ([IO.File]::ReadAllText("$pack\requests.txt") -ceq 'RadiationGlass/release.json ') 'Unexpected asset fetch on current version'
        $null=Invoke-Launcher $restore
        Assert-That ((Get-Snapshot) -ceq $initial) 'Migration rollback mismatch'
        Write-Output "$type - simulated feed, saved colors, current build check and recovery passed."
    }

    $locked=[IO.File]::Open($dest,'Open','Read','Read')
    try{$null=Invoke-Launcher $update 'Previous files retained'}finally{$locked.Dispose()}
    Assert-That ((Get-Snapshot) -ceq $initial) 'Locked CSS triggered partial install'
    $manifest=[IO.File]::ReadAllText("$pack\release.json")
    [IO.File]::WriteAllText("$pack\release.json",$manifest.Replace('fonts/radiation-glass/OFL-Figtree.txt','../plugins/rogue.js'))
    $null=Invoke-Launcher $update 'Unrecognized asset'
    [IO.File]::WriteAllText("$pack\release.json",$manifest)
    Assert-That ((Get-Snapshot) -ceq $initial) 'Manifest rejection failed'
    [IO.File]::AppendAllText("$pack\$css",'tamper')
    $null=Invoke-Launcher $update 'Checksum mismatch'
    Assert-That ((Get-Snapshot) -ceq $initial) 'Corrupt download altered live assets'
    [IO.File]::WriteAllText($dest,($src -replace '@version \d+\.\d+\.\d+','@version 99.0.0'))
    $null=Invoke-Launcher $update 'downgrade'
    [IO.File]::WriteAllText($dest,$src+'/*custom*/')
    $null=Invoke-Launcher $update 'local CSS edits'
    [IO.File]::WriteAllText("$sun\plugins\radiation-photo.js",'legacy')
    $null=Invoke-Launcher $update 'migration first'
    Write-Output 'Locked file, unsafe paths, invalid checksums, downgrade, local CSS and old helper tests passed.'
}finally{
    $env:LOCALAPPDATA=$oldLocal
    $env:SUNBIRD_DISCORD=$oldOverride
}
