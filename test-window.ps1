# SPDX-License-Identifier: GPL-3.0-only
param([string]$Zig='zig',[string]$Sdk="C:/Program Files (x86)/Windows Kits/10/Lib/10.0.26100.0/um/x64")
$ErrorActionPreference='Stop'
$Zig=(Get-Command $Zig).Source
$lib=Join-Path (Split-Path $Zig) lib
Push-Location $PSScriptRoot
try {
    & $Zig clang -target x86_64-w64-mingw32 -isystem "$lib/include" -isystem "$lib/libc/include/any-windows-any" -Os -c -nostdlib -fno-stack-protector window-check.c -o window-check.obj
    if ($LASTEXITCODE) {throw "Test compile failed"}
    & $Zig lld-link /subsystem:console /nodefaultlib /entry:entry /timestamp:0 window-check.obj "$Sdk/kernel32.lib" "$Sdk/user32.lib" "$Sdk/ole32.lib" "$Sdk/oleaut32.lib" "$Sdk/crypt32.lib" /out:window-check.exe
    if ($LASTEXITCODE) {throw "Test link failed"}
    & .\window-check.exe
    if ($LASTEXITCODE) {throw "Native fixture failed at check $LASTEXITCODE"}
    Write-Host 'Win32 caption, Auto Fit bounds and retry handling, unload, reload and image/video checks passed.'
}finally{Pop-Location}
