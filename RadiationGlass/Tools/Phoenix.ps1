# SPDX-License-Identifier: GPL-3.0-only
# Match Sunbird's selected standalone or channel installation, including moved data.
function Find-RadiationClient([string]$location) {
    if(!$location -or $location -notmatch '^[A-Za-z]:[\\/]'){return}
    $location=[IO.Path]::GetFullPath($location.TrimEnd('\','/'))
    if([IO.File]::Exists($location)){$location=[IO.Path]::GetDirectoryName($location)}
    if(![IO.Directory]::Exists($location)){return}
    $names=@('Discord.exe','DiscordDevelopment.exe','DiscordCanary.exe','DiscordPTB.exe')
    $versions=Get-ChildItem -LiteralPath $location -Directory -Filter 'phoenix-*' |
        Where-Object {$_.Name -match '^phoenix-\d+(\.\d+){1,3}$'} |
        Sort-Object {[version]$_.Name.Substring(8)} -Descending
    foreach($app in (@("$location\app",$location)+@($versions | ForEach-Object FullName))){
        if([IO.File]::Exists("$app\Update.exe")){continue}
        $meta="$app\discord-packaging.json"
        if(![IO.File]::Exists($meta) -and ![IO.File]::Exists("$app\discord_media.exe")){continue}
        if([IO.File]::Exists($meta)){
            $named=([IO.File]::ReadAllText($meta)|ConvertFrom-Json).runtime_executable
            if($named -match '^Discord[\w -]*\.exe$'){$names=@($named)+$names}
        }
        foreach($name in $names){
            if(![IO.File]::Exists("$app\$name")){continue}
            $parent=[IO.Path]::GetDirectoryName($app)
            $data="$env:LOCALAPPDATA\DiscordPhoenix"
            $channel=''
            if([IO.Path]::GetFileName($app) -match '^phoenix-\d+(\.\d+)+$' -and [IO.File]::Exists("$parent\Update.exe")){
                $channel=$parent
                $data=if([IO.Directory]::Exists("$parent-PhoenixData")){"$parent-PhoenixData"}else{"$parent\phoenix"}
            }
            return [pscustomobject]@{Exe="$app\$name";Sunbird="$data\sunbird";Channel=$channel}
        }
    }
}
function Test-RadiationInstall($client){
    return $client -and [IO.Directory]::Exists($client.Sunbird)
}
function Resolve-RadiationClient {
    $local=$env:LOCALAPPDATA
    $saved="$local\Sunbird\discord.txt"
    $selected=$env:SUNBIRD_DISCORD
    if(!$selected -and [IO.File]::Exists($saved)){$selected=[IO.File]::ReadAllText($saved).Trim()}
    if($selected){
        $client=Find-RadiationClient $selected
        if(!(Test-RadiationInstall $client)){
            throw "Open the selected Phoenix installation with Sunbird once before installing this theme."
        }
        return $client
    }
    $options=@(foreach($base in $local,"$local\Programs"){
        foreach($name in 'DiscordPhoenix','Discord','DiscordCanary','DiscordPTB','DiscordDevelopment'){
            $client=Find-RadiationClient "$base\$name"
            if(Test-RadiationInstall $client){$client}
        }
    })
    if($options.Count -ne 1){throw 'Could not identify one Sunbird installation. Select your Phoenix install in Sunbird, launch it once and fully quit before trying again.'}
    return $options[0]
}
