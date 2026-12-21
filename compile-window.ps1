# SPDX-License-Identifier: GPL-3.0-only
param([string]$Zig='zig',[string]$Sdk="C:/Program Files (x86)/Windows Kits/10/Lib/10.0.26100.0/um/x64")
$ErrorActionPreference='Stop'
$Zig=(Get-Command $Zig).Source
$lib=Join-Path (Split-Path $Zig) lib
foreach($name in 'radiation-window-controls','radiation-interface'){
    $folder=if($name -eq 'radiation-interface'){'RadiationInterface'}else{'RadiationWindowControls'}
    Push-Location (Join-Path $PSScriptRoot $folder)
    try{
        & $Zig clang -target x86_64-w64-mingw32 -isystem "$lib/include" -isystem "$lib/libc/include/any-windows-any" -Wall -Wextra -Werror -Os -c -nostdlib -fno-stack-protector "$name.c" -o "$name.obj"
        if($LASTEXITCODE){throw "Compile failed for $name"}
        & $Zig lld-link /dll /nodefaultlib /entry:DllMain /timestamp:0 /dynamicbase /nxcompat "$name.obj" "$Sdk/kernel32.lib" "$Sdk/user32.lib" "$Sdk/ole32.lib" "$Sdk/oleaut32.lib" "$Sdk/crypt32.lib" "/out:$name.dll"
        if($LASTEXITCODE){throw "Link failed for $name"}
        $hash=(Get-FileHash "$name.dll").Hash.ToLowerInvariant()
        foreach($file in 'Stage-Native.ps1',"$name.js"){
            $path=Join-Path (Get-Location) $file
            if([IO.File]::Exists($path)){[IO.File]::WriteAllText($path,([IO.File]::ReadAllText($path) -creplace '[a-f0-9]{64}',$hash))}
        }
        Write-Output "$name $hash"
    }finally{Pop-Location}
}
