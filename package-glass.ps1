# SPDX-License-Identifier: GPL-3.0-only
# Build a theme-only archive. Always verify every entry and test before replacing the download.
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try{
    node theme.mjs --check
    if($LASTEXITCODE){throw 'Theme release does not match the source.'}
    $index=Get-Content -Raw -LiteralPath 'RadiationGlass/release.json'|ConvertFrom-Json
    $target=Join-Path $PSScriptRoot 'dist/radiation-glass/Radiation-Glass.zip'
    $temp=Join-Path ([IO.Path]::GetTempPath()) ("Radiation-Glass-"+[guid]::NewGuid().ToString('N').Substring(0,8)+'.zip')
    $items=@('README.md','CHANGELOG.md','LICENSE','release.json','Install Radiation Glass.cmd','Update Radiation Glass.cmd',
             'Restore Previous Theme.cmd','Tools/Glass.ps1','Tools/Phoenix.ps1')+@($index.files|ForEach-Object path)
    function Get-SourcePath([string]$name){
        if($name -ceq 'LICENSE'){return "$PSScriptRoot/LICENSE"}
        return "$PSScriptRoot/RadiationGlass/$name"
    }
    $zip=[IO.Compression.ZipFile]::Open($temp,'Create')
    try{
        foreach($name in $items){
            $path=Get-SourcePath $name
            if((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Unexpected link at $name"}
            $entry=$zip.CreateEntry("RadiationGlass/$name")
            $entry.LastWriteTime=[DateTimeOffset]::new(2026,1,1,0,0,0,[TimeSpan]::Zero)
            $stream=$entry.Open()
            try{$inputFile=[IO.File]::OpenRead($path);try{$inputFile.CopyTo($stream)}finally{$inputFile.Dispose()}}finally{$stream.Dispose()}
        }
    }finally{$zip.Dispose()}
    $zip=[IO.Compression.ZipFile]::OpenRead($temp)
    try{
        if($zip.Entries.Count -ne $items.Count){throw 'Unexpected file count.'}
        foreach($name in $items){
            $stream=$zip.GetEntry("RadiationGlass/$name").Open()
            try{if((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath (Get-SourcePath $name)).Hash){throw "Archive mismatch at $name"}}
            finally{$stream.Dispose()}
        }
    }finally{$zip.Dispose()}
    & pwsh -NoProfile -File "$PSScriptRoot/test-glass.ps1" -Archive $temp
    if($LASTEXITCODE){throw 'Extracted theme tests failed.'}
    [IO.File]::Copy($temp,$target,$true)
    Write-Host "Verified $($items.Count) files in $target"
    Get-FileHash -LiteralPath $target | Format-List Hash
}finally{Pop-Location}
