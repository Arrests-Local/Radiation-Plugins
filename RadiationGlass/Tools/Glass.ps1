# SPDX-License-Identifier: GPL-3.0-only
# Fixed asset allowlist. Cache nothing executable and never change Sunbird preferences.
[CmdletBinding(DefaultParameterSetName='Release')]
param(
    [Parameter(ParameterSetName='Release')][switch]$Offline,
    [Parameter(ParameterSetName='Release')][switch]$CheckOnly,
    [Parameter(ParameterSetName='Restore',Mandatory=$true)][switch]$Restore
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Phoenix.ps1"
$releaseRoot=Split-Path -Parent $PSScriptRoot
$base='https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/'
$cssName='RadiationGlass.theme.css'
$names=@('fonts/radiation-glass/OFL-Figtree.txt')
foreach($weight in 'Regular','Medium','SemiBold','Bold','ExtraBold'){
    $names+="fonts/radiation-glass/RadiationFit-$weight.ttf"
}
$names+=$cssName
$layouts=@($cssName,'Radiation-Transparent-for-Sunbird.theme.css','Manic-Transparent-for-Sunbird.theme.css')
$utf8=[Text.UTF8Encoding]::new($false,$true)
$client=Resolve-RadiationClient
$sun=$client.Sunbird
$dir=Join-Path $sun 'themes'
$backups=Join-Path (Split-Path -Parent $sun) 'RadiationBackups'
$loader="$env:LOCALAPPDATA\Sunbird\phoenix.dll"
$http=$null
$changes=[Collections.Generic.List[object]]::new()

function Assert-Plain([string]$file){
    if(Test-Path -LiteralPath $file){
        if((Get-Item -Force -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint){
            throw "Refusing a linked file or directory at $file."
        }
    }
}
function Get-Sha([byte[]]$data){
    $sha=[Security.Cryptography.SHA256]::Create()
    try{return [BitConverter]::ToString($sha.ComputeHash($data)).Replace('-','').ToLowerInvariant()}
    finally{$sha.Dispose()}
}
function Get-ExistingHash([string]$path){
    Assert-Plain $path
    if([IO.Directory]::Exists($path)){throw "Expected a file at $path"}
    if(![IO.File]::Exists($path)){return ''}
    if((Get-Item -LiteralPath $path).Length -gt 1048576){throw "Unexpected size at $path"}
    return Get-Sha ([IO.File]::ReadAllBytes($path))
}
function Get-ContentBytes([string]$name,[int]$limit){
    # Only paths selected by the local script can reach the network.
    if($Offline){
        $file=Join-Path $releaseRoot $name
        if(![IO.File]::Exists($file) -or (Get-Item -LiteralPath $file).Length -gt $limit){throw "Invalid local asset $name."}
        return ,([IO.File]::ReadAllBytes($file))
    }
    $path=if($name -ceq 'release.json'){'RadiationGlass/release.json'}else{
        if($name -cnotin $names){throw 'Unexpected theme asset.'}
        "dist/radiation-glass/$version/$name"
    }
    $response=$http.GetAsync($base+$path).GetAwaiter().GetResult()
    try{
        if([int]$response.StatusCode -eq 404 -and $name -eq 'release.json'){
            throw 'The public theme feed is not available yet. The installed theme is unchanged.'
        }
        if([int]$response.StatusCode -ne 200){throw "GitHub returned HTTP $([int]$response.StatusCode) for $name."}
        $bytes=$response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
        if(!$bytes.Length -or $bytes.Length -gt $limit){throw "Invalid response size for $name."}
        return ,$bytes
    }finally{$response.Dispose()}
}
function Read-GlassVersion([string]$text){
    $match=[regex]::Match($text,'(?m)^\s*\* @version (\d{1,4}\.\d{1,4}\.\d{1,4})\r?$')
    if(!$match.Success -or $text -notmatch '(?m)^\s*\* @name Radiation Glass\r?$'){
        throw 'Unexpected theme name or version. Existing files were left alone.'
    }
    return $match.Groups[1].Value
}
function Add-Change([string]$name,[string]$before,[string]$after,[byte[]]$bytes){
    if($name -cnotin $names){throw 'Unexpected theme file.'}
    if($before -ceq $after){return}
    if($after -and (!$bytes -or (Get-Sha $bytes) -cne $after)){throw "Checksum mismatch for $name."}
    $target=if($name -ceq $cssName){$layout}else{$name}
    $changes.Add([pscustomobject]@{
        Name=$name; Target=(Join-Path $dir $target); Before=$before; After=$after; Bytes=$bytes
    })
}
function Get-ReleaseChanges {
    if([IO.File]::Exists($loader) -and [version](Get-Item -LiteralPath $loader).VersionInfo.FileVersion -lt [version]'0.8.6.0'){
        throw 'Update Sunbird to 0.8.6 or later first.'
    }
    foreach($old in 'themes\Manic-Voice-for-Sunbird.theme.css','themes\Radiation-Voice-for-Sunbird.theme.css','plugins\manic-voice-inbox.js','plugins\radiation-voice-inbox.js','plugins\radiation-photo.js'){
        if([IO.File]::Exists("$sun\$old")){throw 'This install still uses two layouts or the old Photo helper. Run the Radiation plugin migration first.'}
    }
    $index=$utf8.GetString((Get-ContentBytes 'release.json' 16384))|ConvertFrom-Json
    $version=$index.version
    if($index.schema -ne 1 -or $index.name -cne 'Radiation Glass' -or $version -isnot [string] -or
       $version -cnotmatch '\A[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}\z' -or $index.files.Count -ne $names.Count){
        throw 'Unsupported release manifest. Update the theme installer from the project page.'
    }
    $assets=@{}
    foreach($item in $index.files){
        if($item.path -isnot [string] -or $item.path -cnotin $names -or $assets.ContainsKey($item.path) -or
           $item.sha256 -isnot [string] -or $item.sha256 -cnotmatch '\A[0-9a-f]{64}\z' -or
           $item.size -isnot [int] -and $item.size -isnot [long] -or $item.size -le 0 -or $item.size -gt 1048576){
            throw 'Unrecognized asset in theme manifest.'
        }
        $assets[$item.path]=$item
    }
    $cssFile=Join-Path $dir $layout
    $existing=Get-ExistingHash $cssFile
    if($existing){
        $installed=Read-GlassVersion ([IO.File]::ReadAllText($cssFile))
        Write-Host "Installed $installed   Offered $version"
        if([version]$installed -gt [version]$version){throw 'Installed theme is newer. Refusing a downgrade.'}
        if([version]$installed -eq [version]$version -and $existing -cne $assets[$cssName].sha256){
            throw 'This version has local CSS edits or a different build. Keep your changes and compare them with the release before updating.'
        }
    }else{Write-Host "First install of Radiation Glass $version"}
    foreach($name in $names){
        $asset=$assets[$name]
        $old=if($name -eq $cssName){$existing}else{Get-ExistingHash (Join-Path $dir $name)}
        if($old -ceq $asset.sha256){continue}
        Write-Host "  $name"
        if($CheckOnly){continue}
        $bytes=Get-ContentBytes $name $asset.size
        if($bytes.Length -ne $asset.size -or (Get-Sha $bytes) -cne $asset.sha256){throw "Checksum mismatch for $name."}
        if($name -eq $cssName){
            $text=$utf8.GetString($bytes)
            if((Read-GlassVersion $text) -cne $version -or $text -match '@import|Radiation:photo'){throw 'Unexpected theme header.'}
            foreach($key in 'dots','inbox','left','right'){
                if(!$text.Contains("@param radiation_$key select ") -or !$text.Contains("var(--param-radiation_$key,")){throw 'Incompatible Radiation Interface parameters.'}
            }
            $urls=[regex]::Matches($text,'(?i)url\s*\(\s*"([^"]+)"\s*\)')
            if($urls.Count -ne 5 -or [regex]::Matches($text,'(?i)url\s*\(').Count -ne 5){throw 'Unexpected CSS assets.'}
            foreach($url in $urls){if($url.Groups[1].Value -cnotin $names){throw 'Unexpected font link.'}}
        }elseif($name.EndsWith('.ttf')){
            if($bytes.Length -lt 12 -or [BitConverter]::ToString($bytes,0,4) -ne '00-01-00-00'){throw "Invalid font $name."}
        }elseif(!$utf8.GetString($bytes).Contains('SIL OPEN FONT LICENSE')){throw 'Missing font license.'}
        Add-Change $name $old $asset.sha256 $bytes
    }
}
function Get-PreviousChanges {
    if(![IO.Directory]::Exists($backups)){throw 'No earlier Radiation Glass update was found.'}
    $previous=Get-ChildItem -LiteralPath $backups -Directory -Filter 'Glass-*' | Where-Object {
        $_.Name -match '^Glass-\d{8}-\d{9}-[a-f0-9]{8}$' -and
        [IO.File]::Exists("$($_.FullName)\complete.txt") -and ![IO.File]::Exists("$($_.FullName)\restored.txt")
    } | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
    if(!$previous){throw 'There is no outstanding Radiation Glass backup.'}
    Assert-Plain $previous
    $info=[IO.File]::ReadAllText("$previous\changes.json")|ConvertFrom-Json
    if($info.layout -cne $layout -or !$info.files.Count){throw 'This backup belongs to a different theme layout.'}
    $seen=@{}
    foreach($row in $info.files){
        $name=$row.Name
        if($name -isnot [string] -or $name -cnotin $names -or $seen.ContainsKey($name) -or
           $row.After -cnotmatch '\A[a-f0-9]{64}\z' -or $row.Before -cnotmatch '\A([a-f0-9]{64})?\z'){
            throw 'Unexpected backup manifest.'
        }
        $seen[$name]=$true
        $dest=if($name -ceq $cssName){$layout}else{$name}
        if((Get-ExistingHash "$dir\$dest") -cne $row.After){throw "A file changed after the update. Review $dest and $previous first."}
        $bytes=$null
        if($row.Before){
            $original="$previous\original\$name"
            if((Get-ExistingHash $original) -cne $row.Before){throw "Backup changed for $name."}
            $bytes=[IO.File]::ReadAllBytes($original)
        }
        Add-Change $name $row.After $row.Before $bytes
    }
    return $previous
}
function Save-Changes([string]$previous){
    $kind=if($Restore){'UndoGlass'}else{'Glass'}
    $save=Join-Path $backups ("$kind-"+(Get-Date -Format 'yyyyMMdd-HHmmssfff')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8))
    Write-Host "Backup location  $save"
    $done=[Collections.Generic.List[object]]::new()
    try{
        foreach($change in $changes){
            $name=$change.Name
            $stage="$save\stage\$name"
            $original="$save\original\$name"
            $null=[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($stage))
            $null=[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($original))
            if($change.After){
                [IO.File]::WriteAllBytes($stage,$change.Bytes)
                if((Get-ExistingHash $stage) -cne $change.After){throw "Staging failed for $name."}
            }
        }
        $log=[ordered]@{layout=$layout;files=@($changes|Select-Object Name,Before,After)}
        [IO.File]::WriteAllText("$save\changes.json",($log|ConvertTo-Json -Depth 5))
        foreach($change in $changes){
            $name=$change.Name
            $target=$change.Target
            $stage="$save\stage\$name"
            $original="$save\original\$name"
            if((Get-ExistingHash $target) -cne $change.Before){throw "Concurrent change detected in $name."}
            if(!$change.After){
                [IO.File]::Move($target,$original)
            }elseif($change.Before){
                [IO.File]::Replace($stage,$target,$original)
            }else{
                $null=[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
                [IO.File]::Move($stage,$target)
            }
            $done.Add($change)
            if((Get-ExistingHash $target) -cne $change.After -or (Get-ExistingHash $original) -cne $change.Before){
                throw "Verification failed for $name."
            }
        }
        [IO.File]::WriteAllText("$save\complete.txt",'Completed')
        if($Restore){[IO.File]::WriteAllText("$previous\restored.txt",'Restored')}
    }catch{
        $reason=$_.Exception.Message
        $missed=@()
        for($i=$done.Count-1;$i -ge 0;$i--){
            $change=$done[$i]
            $name=$change.Name
            $target=$change.Target
            $stage="$save\stage\$name"
            $original="$save\original\$name"
            try{
                if((Get-ExistingHash $target) -cne $change.After -or (Get-ExistingHash $original) -cne $change.Before){throw 'Concurrent change'}
                if(!$change.Before){[IO.File]::Move($target,$stage)}
                elseif(!$change.After){[IO.File]::Copy($original,$target)}
                else{[IO.File]::Replace($original,$target,$stage)}
                if((Get-ExistingHash $target) -cne $change.Before){throw 'Restore failed'}
            }catch{$missed+=$name}
        }
        if($missed.Count){throw "Rollback incomplete. Check $($missed -join ', ') in $save. $reason"}
        throw "Update stopped. Previous files retained. $reason"
    }
}

foreach($folder in @($sun,$dir,"$dir\fonts","$dir\fonts\radiation-glass",$backups)){Assert-Plain $folder}
$found=@($layouts | Where-Object {[IO.File]::Exists("$dir\$_")})
if($found.Count -gt 1){throw 'Multiple Radiation Glass layouts detected. Choose a single layout before updating.'}
$layout=if($found.Count){$found[0]}else{$cssName}
$previous=$null
try{
    if($Restore){
        $previous=Get-PreviousChanges
    }else{
        if(!$Offline){
            Add-Type -AssemblyName System.Net.Http
            [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
            $handler=[Net.Http.HttpClientHandler]::new()
            $handler.AllowAutoRedirect=$false
            $http=[Net.Http.HttpClient]::new($handler)
            $http.Timeout=[TimeSpan]::FromSeconds(20)
            $http.MaxResponseContentBufferSize=1048576
            $http.DefaultRequestHeaders.UserAgent.ParseAdd('RadiationGlass/1.0')
        }
        Get-ReleaseChanges
    }
}finally{if($http){$http.Dispose()}}
if($CheckOnly){Write-Host 'Check complete. No files written.';return}
if(!$changes.Count){Write-Host 'Radiation Glass is already current.' -ForegroundColor Green;return}
Save-Changes $previous
if($Restore){Write-Host 'Previous theme files restored.' -ForegroundColor Green}
else{Write-Host 'Radiation Glass files verified and installed.' -ForegroundColor Green}
if(!$Restore -and !$found.Count){Write-Host 'Choose Radiation Glass in Sunbird > Themes. See README for Mica For Everyone setup.'}
Write-Host 'If needed, reselect the theme. New fonts may require a Phoenix restart.'
