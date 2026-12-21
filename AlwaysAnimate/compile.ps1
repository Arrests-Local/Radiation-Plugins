param([string]$Zig='zig',[string]$Kernel32="C:/Program Files (x86)/Windows Kits/10/Lib/10.0.26100.0/um/x64/kernel32.lib")
$ErrorActionPreference='Stop'
$Zig=(Get-Command $Zig).Source
$lib=Join-Path (Split-Path $Zig) lib
Push-Location $PSScriptRoot
try {
 & $Zig lld-link /lib /def:crt.def /machine:x64 /out:crt.lib
 if($LASTEXITCODE){throw 'Import library build failed'}
 foreach($file in 'always-animate','check'){
  & $Zig clang -target x86_64-w64-mingw32 -isystem "$lib/include" -isystem "$lib/libc/include/any-windows-any" -Os -c -nostdlib -fno-stack-protector "$file.c" -o "$file.obj"
  if($LASTEXITCODE){throw 'Compile failed'}
  & $Zig lld-link /dll /nodefaultlib /entry:DllMain "$file.obj" crt.lib $Kernel32 "/out:$file.dll"
  if($LASTEXITCODE){throw 'Link failed'}
 }
 $hash=(Get-FileHash always-animate.dll).Hash.ToLowerInvariant()
 foreach($name in 'Stage-Native.ps1','always-animate.js'){
  $path=Join-Path $PSScriptRoot $name
  [IO.File]::WriteAllText($path,([IO.File]::ReadAllText($path) -replace '[a-f0-9]{64}',$hash))
 }
}finally{Pop-Location}
