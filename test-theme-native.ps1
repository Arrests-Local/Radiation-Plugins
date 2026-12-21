# SPDX-License-Identifier: GPL-3.0-only
# Test only a private temporary copy of the plugin. No viewer activation or network.
$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ("Radiation-test-"+[guid]::NewGuid().ToString('N'))
$themes="$root\themes"
$fonts="$themes\fonts\radiation-glass"
$null=[IO.Directory]::CreateDirectory($themes)
$null=[IO.Directory]::CreateDirectory("$root\native")
$dll="$root\native\test.dll"
Copy-Item -LiteralPath "$PSScriptRoot\RadiationInterface\radiation-interface.dll" -Destination $dll
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class ThemeWorker {
    delegate void Reply(IntPtr slot, IntPtr bytes, UIntPtr length);
    [DllImport(@"$dll")] public static extern int sunbird_native_init(ref uint version);
    [DllImport(@"$dll")] public static extern void sunbird_native_unload();
    [DllImport(@"$dll")] static extern void radiation_glass(byte[] data, UIntPtr length, Reply cb, IntPtr slot);
    public static string Call(string cmd) {
        string value = null;
        byte[] data = Encoding.ASCII.GetBytes(cmd);
        radiation_glass(data, (UIntPtr)data.Length, (s,b,n) => value=Marshal.PtrToStringAnsi(b,(int)n),IntPtr.Zero);
        return value;
    }
}
"@
function Invoke-GlassJob([string]$message) {
    $v=[ThemeWorker]::Call($message)
    for($n=0;$v -eq 'pending' -and $n -lt 500;$n++){
        Start-Sleep -Milliseconds 10
        $v=[ThemeWorker]::Call('poll')
    }
    if($v -eq 'pending'){throw 'Timed out'}
    return $v
}
function Assert-Result($actual,$value,[string]$label) {
    if($actual -cne $value){throw "$label failed. Received $actual, expected $value."}
}
$release=Get-Content -Raw -LiteralPath "$PSScriptRoot\RadiationGlass\release.json" | ConvertFrom-Json
$parts=Get-Content -Raw -LiteralPath "$PSScriptRoot\dist\radiation-glass\$($release.version)\assets.json" | ConvertFrom-Json
$hashes=$release.files.sha256 -join ''
function New-Packet([int]$number,[string]$before) {
    $lines=for($i=0;$i -lt 7;$i++){
        if($i -eq 6 -or $before.Substring($i*64,64) -ne $release.files[$i].sha256){$parts[$i]}else{''}
    }
    return "W$number"+$before+$hashes+($lines -join "`n")+"`n"
}
[uint32]$abi=1
Assert-Result ([ThemeWorker]::sunbird_native_init([ref]$abi)) 0 'Init'
try {
    Assert-Result (Invoke-GlassJob 'P3') 'invalid' 'Unknown layout'
    Assert-Result (Invoke-GlassJob 'P0') 'unsupported' 'Missing theme'
    $name='RadiationGlass.theme.css'
    $file="$themes\$name"
    Copy-Item -LiteralPath "$PSScriptRoot\RadiationGlass\$name" -Destination $file
    $before=Invoke-GlassJob 'P0'
    Assert-Result $before (('0'*384)+$release.files[6].sha256) 'Theme-only install'
    $packet=New-Packet 0 $before
    Assert-Result (Invoke-GlassJob ($packet.Substring(0,898)+'A'+$packet.Substring(899))) 'invalid' 'Bad checksum'
    Assert-Result (Invoke-GlassJob 'P0') $before 'Corrupt download untouched'
    [IO.File]::AppendAllText($file,'/* edit */')
    Assert-Result (Invoke-GlassJob $packet) 'changed' 'Concurrent edit'
    $before=Invoke-GlassJob 'P0'
    $packet=New-Packet 0 $before
    $lock=[IO.File]::Open($file,'Open','Read','Read')
    try{Assert-Result (Invoke-GlassJob $packet) 'failed' 'Locked CSS'}finally{$lock.Dispose()}
    Assert-Result (Invoke-GlassJob 'P0') $before 'Rolled back all newly created fonts'
    Assert-Result (Invoke-GlassJob $packet) 'updated' 'Full install'
    Assert-Result (Invoke-GlassJob 'P0') $hashes 'On-disk release'
    $original=Get-ChildItem "$root\RadiationGlassBackups" -Recurse -File -Filter $name | Select-Object -First 1
    Assert-Result (Get-FileHash -LiteralPath $original.FullName).Hash.ToLowerInvariant() $before.Substring(384) 'CSS backup'
    $font="$fonts\RadiationFit-Bold.ttf"
    [IO.File]::AppendAllText($font,'outdated')
    $before=Invoke-GlassJob 'P0'
    $packet=New-Packet 0 $before
    $lock=[IO.File]::Open($file,'Open','Read','Read')
    try{Assert-Result (Invoke-GlassJob $packet) 'failed' 'Locked during repair'}finally{$lock.Dispose()}
    Assert-Result (Invoke-GlassJob 'P0') $before 'Restored existing font'
    Assert-Result (Invoke-GlassJob $packet) 'updated' 'Single font repair'
    $ix=0
    foreach($prefix in 'Radiation','Manic'){
        ++$ix
        $alias="$themes\$prefix-Transparent-for-Sunbird.theme.css"
        [IO.File]::WriteAllText($alias,'previous')
        $before=Invoke-GlassJob "P$ix"
        Assert-Result (Invoke-GlassJob (New-Packet $ix $before)) 'updated' "$prefix alias"
        Assert-Result (Invoke-GlassJob "P$ix") $hashes "$prefix content"
    }
    [IO.File]::WriteAllText("$themes\Radiation-Voice-for-Sunbird.theme.css",'old')
    Assert-Result (Invoke-GlassJob 'P1') 'unsupported' 'Old helper blocked'
    Assert-Result @(Get-ChildItem "$root\RadiationGlassBackups" -Recurse -File -Filter '*.new').Count 0 'No temporary data'
}finally{[ThemeWorker]::sunbird_native_unload()}
Assert-Result (Invoke-GlassJob 'P0') 'stopped' 'Unload'
Write-Output 'Native checks passed for a new install, three layout names, font repair, backups, bad digests, concurrent edits, locked files, recovery, old helpers and unload.'
