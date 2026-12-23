# Closes programs that hold graphics memory, the way the X of their window does. Nothing is
# ended by force: a program with unsaved work asks as usual and stays open until it is answered.
# Never closed: what draws the screen, Claude, terminals (work can be running in them) and OpenSky.
# Names in keep-open.txt, one for each line and without .exe, stay open too.
param([switch]$List,[int]$Least=20,[int]$Seconds=12,[string[]]$Only)
$ErrorActionPreference='Stop'
$always=@(
 'dwm','csrss','winlogon','explorer','sihost','ShellExperienceHost','StartMenuExperienceHost','SearchHost','SearchApp','TextInputHost',
 'ShellHost','LockApp','ApplicationFrameHost','SystemSettings','WidgetBoard','Widgets','RuntimeBroker','ctfmon','Taskmgr','System','Idle','svchost','fontdrvhost','LogonUI','consent','SecurityHealthSystray',
 'NVDisplay.Container','nvcontainer','NVIDIA Overlay','NVIDIA App',
 'claude','WindowsTerminal','OpenConsole','conhost','cmd','powershell','pwsh','wsl','ssh','bash','mintty','node','git',
 'Opensky','electron','basalt','basalt-lowmem','bxd','whisper-server','opensky-controls'
)
$file=Join-Path $PSScriptRoot 'keep-open.txt'
$own=@(if(Test-Path -LiteralPath $file){Get-Content -LiteralPath $file -Encoding UTF8 | ForEach-Object {($_ -replace '#.*$','').Trim() -replace '\.exe$',''} | Where-Object {$_}})
$keep=[System.Collections.Generic.HashSet[string]]::new([string[]]($always+$own),[System.StringComparer]::OrdinalIgnoreCase)
function Get-Free { [int](& (Join-Path $env:SystemRoot 'System32\nvidia-smi.exe') --query-gpu=memory.free --format=csv,noheader,nounits | Select-Object -First 1) }
function Get-Holders {
    # The counter names have a language, their numbers do not. This class works on every Windows.
    $all=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction Stop)
    $sum=@{}
    foreach($row in $all){ if($row.Name -match '^pid_(\d+)_'){ $id=[int]$Matches[1]; $sum[$id]=[double]$sum[$id]+$row.DedicatedUsage } }
    foreach($id in $sum.Keys){
        $p=Get-Process -Id $id -ErrorAction SilentlyContinue
        if($p -and $p.SessionId -eq (Get-Process -Id $PID).SessionId){ [pscustomobject]@{Id=$id;Name=$p.ProcessName;MiB=[int]($sum[$id]/1MB)} }
    }
}
$before=Get-Free
$names=@(Get-Holders | Group-Object Name | ForEach-Object {[pscustomobject]@{Name=$_.Name;MiB=($_.Group|Measure-Object MiB -Sum).Sum}} | Where-Object {$_.MiB -ge $Least -and -not $keep.Contains($_.Name)} | Sort-Object MiB -Descending)
# For the test: these names and no others, whatever they hold.
if($Only){$names=@($Only | ForEach-Object {[pscustomobject]@{Name=$_;MiB=0}})}
if($List){ $names | ForEach-Object {"$($_.MiB) MiB $($_.Name)"}; "free $before MiB"; exit 0 }
# Every window of these programs, not only the main one. Sent to each window like its own X.
Add-Type -Namespace FreeGraphics -Name Win -MemberDefinition @'
public delegate bool Each(System.IntPtr h, System.IntPtr l);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool EnumWindows(Each f, System.IntPtr l);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetWindow(System.IntPtr h, uint c);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint m, System.IntPtr w, System.IntPtr l);
public static System.Collections.Generic.List<System.IntPtr> Of(System.Collections.Generic.HashSet<uint> ids) {
  var all = new System.Collections.Generic.List<System.IntPtr>();
  EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (ids.Contains(p) && IsWindowVisible(h)) { var o = GetWindow(h, 4); if (o == System.IntPtr.Zero || !IsWindowVisible(o)) all.Add(h); } return true; }, System.IntPtr.Zero);
  return all;
}
'@
function Get-Windows([string[]]$Of) {
    $ids=[System.Collections.Generic.HashSet[uint32]]::new()
    foreach($n in $Of){ Get-Process -Name $n -ErrorAction SilentlyContinue | ForEach-Object {[void]$ids.Add([uint32]$_.Id)} }
    ,[FreeGraphics.Win]::Of($ids)
}
$wanted=@($names.Name)
if($wanted.Count){ foreach($h in (Get-Windows $wanted)){ [void][FreeGraphics.Win]::PostMessage($h,0x10,[IntPtr]::Zero,[IntPtr]::Zero) } }
$until=(Get-Date).AddSeconds($Seconds)
while($wanted.Count -and (Get-Date) -lt $until -and (Get-Windows $wanted).Count){ Start-Sleep -Milliseconds 400 }
if($wanted.Count){ Start-Sleep -Milliseconds 1200 }
$left=@($wanted | Where-Object {Get-Process -Name $_ -ErrorAction SilentlyContinue})
[pscustomobject]@{ at=(Get-Date).ToString('s'); before=$before; after=(Get-Free); closed=@($wanted | Where-Object {$left -notcontains $_}); stillOpen=$left } | ConvertTo-Json -Compress
