param([string]$Zig='zig',[string]$Kernel32='C:/Program Files (x86)/Windows Kits/10/Lib/10.0.26100.0/um/x64/kernel32.lib',[string]$Client)
$ErrorActionPreference='Stop'
$Zig=(Get-Command $Zig).Source
$lib=Join-Path (Split-Path $Zig) 'lib'
Push-Location $PSScriptRoot
try {
 & $Zig lld-link /lib /def:crt.def /machine:x64 /out:crt.lib
 if($LASTEXITCODE){throw 'Import library build failed'}
 foreach($name in 'mentions','check'){
  & $Zig clang -target x86_64-w64-mingw32 -isystem "$lib/include" -isystem "$lib/libc/include/any-windows-any" -Os -Wall -Werror -c -nostdlib -fno-stack-protector "$name.c" -o "$name.obj"
  if($LASTEXITCODE){throw 'Compilation failed'}
  & $Zig lld-link /dll /timestamp:0 /nodefaultlib /entry:DllMain "$name.obj" crt.lib $Kernel32 "/out:$name.dll"
  if($LASTEXITCODE){throw 'DLL build failed'}
 }
 if($Client){
 Add-Type -TypeDefinition @"
using System.Runtime.InteropServices;
public static class RadiationCheck {
 [DllImport(@"$PSScriptRoot\check.dll",ExactSpelling=true,CharSet=CharSet.Unicode)]
 public static extern int mentions_check(string path);
}
"@
 $line=[RadiationCheck]::mentions_check((Resolve-Path -LiteralPath $Client).Path)
 if($line){throw "Offline verification failed at check.c line $line"}
 Write-Output 'PASS client, late-load reproduction, early registration, warm cache, plain text, flags, gradients, UTF-8, owner, reload and cache reset'
 }
 (Get-FileHash mentions.dll).Hash
}finally{Pop-Location}
