# Builds the small text readers in core from their source, with the compiler that is part of Windows
# and the interface list (Windows.winmd) of an installed Windows SDK.
# They read a picture from standard input and answer with the words in it. No network, no files.
# The check values of what was built here go to core\readers.json. The connector starts no other file.
$ErrorActionPreference='Stop'
$core=Join-Path $PSScriptRoot 'core'
$framework=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'
$metadata=Get-ChildItem -Path (Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\UnionMetadata\10.*\Windows.winmd') -ErrorAction SilentlyContinue |
    Sort-Object { [version]$_.Directory.Name } | Select-Object -Last 1
if(-not $metadata){ throw 'Windows.winmd of the Windows SDK was not found.' }
$compiler=Join-Path $framework 'csc.exe'
$references=@('System.Runtime.WindowsRuntime','System.Runtime','System.Runtime.InteropServices.WindowsRuntime','System.Threading.Tasks' | ForEach-Object {"/r:$(Join-Path $framework "$_.dll")"})+"/r:$($metadata.FullName)"
$made=[ordered]@{}
foreach($name in 'ReadWords','ReadPixels','ReadControls'){
    $out=Join-Path $core "$name.exe"
    & $compiler /nologo /optimize+ /platform:x64 /target:exe "/out:$out" @references (Join-Path $core "$name.cs")
    if($LASTEXITCODE -ne 0){ throw "$name could not be built." }
    $made["$name.exe"]=(Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLowerInvariant()
}
[System.IO.File]::WriteAllText((Join-Path $core 'readers.json'),(($made | ConvertTo-Json)+"`n"),[System.Text.UTF8Encoding]::new($false))
$made.Keys | ForEach-Object {"built $_"}
