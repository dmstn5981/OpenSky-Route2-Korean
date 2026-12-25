param([switch]$CheckOnly,[switch]$TestUI,[switch]$Original,[switch]$Basalt,[switch]$Remote,[switch]$Nearby,[switch]$Clear)
$ErrorActionPreference='Stop'
$homeDir=$PSScriptRoot
# The Node.js named in local.json, or else the installed one.
$own=try{ (Get-Content -LiteralPath (Join-Path $homeDir 'local.json') -Raw -Encoding UTF8 | ConvertFrom-Json).node }catch{ $null }
$node=if($own){ $own }else{ (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
$runner=Join-Path $homeDir 'portable.cjs'
$binary=Join-Path $homeDir 'app\Opensky.exe'
$profileDir=Join-Path $homeDir 'profile'
$fixedExe=Join-Path $homeDir 'runtime099\electron.exe'
$fixedApps=@(Join-Path $homeDir 'keyboard0914')
function Get-FixedApp([string]$CommandLine) {
    foreach($folder in $fixedApps){ if($CommandLine -match ([regex]::Escape($folder)+'["\s]')){ return $folder } }
}
$flavor=@()
if(-not $Original){$flavor=@('--ime-fix')}
# The 3.0-bit model on Basalt. The usual model starts in its place if that fails.
if($Basalt -and -not $Original){$flavor+='--basalt'}
# A service on the internet that the person chose: it can cost money and gets pictures of the screen.
elseif($Remote -and -not $Original){$flavor+='--remote'}
# Another model server on this computer, for smaller graphics cards. local.json names it.
elseif($Nearby -and -not $Original){$flavor+='--nearby'}
function Show-OpenSkyNotice([string]$Text) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($Text,'OpenSky · 비공식 수정판',[System.Windows.Forms.MessageBoxButtons]::OK,[System.Windows.Forms.MessageBoxIcon]::Information)
}
if($CheckOnly -and $TestUI){throw 'Select one mode.'}
if(-not $node -or -not (Test-Path -LiteralPath $node -PathType Leaf)){
    if(-not $CheckOnly){ Show-OpenSkyNotice 'Node.js를 찾지 못했습니다. 설치하거나 local.json의 node에 위치를 적어 주세요.' }
    exit 16
}
if($CheckOnly) {
    & $node $runner @flavor --check
    exit $LASTEXITCODE
}
$created=$false
$mutex=[System.Threading.Mutex]::new($true,'Local\OpenSky_Modified_0914',[ref]$created)
try{
    if(-not $created) {
        # The first instance owns the local servers. Do not create another one.
        $open=@(Get-CimInstance Win32_Process -Filter "Name='Opensky.exe' OR Name='electron.exe'" | Where-Object {
            ($_.ExecutablePath -eq $binary -or ($_.ExecutablePath -eq $fixedExe -and (Get-FixedApp $_.CommandLine))) -and
            $_.CommandLine -like "*--user-data-dir=$profileDir*" -and $_.CommandLine -notmatch '--type='
        })
        if(-not $TestUI -and $open.Count -eq 1){
            if ($open[0].ExecutablePath -eq $fixedExe) {
                & $fixedExe (Get-FixedApp $open[0].CommandLine) "--user-data-dir=$profileDir" --show
            }else{
                & $binary "--user-data-dir=$profileDir" --show
            }
        }else{
            Show-OpenSkyNotice 'OpenSky가 준비 중이거나 다른 시험 인스턴스가 열려 있습니다. 서버를 추가로 시작하지 않았습니다.'
        }
        exit 0
    }
    # Makes room on the graphics card first, so that the model and the large speech model come first.
    # Programs that ask about unsaved work stay open. A failure here is no reason not to start.
    # Nothing is closed for a start that would be refused anyway. Too little room (10) is what this is for.
    $may=$false
    if($Clear -and -not $TestUI){ & $node $runner @flavor --check | Out-Null; $may=$LASTEXITCODE -in 0,10 }
    if($may){
        try{ & (Join-Path $homeDir 'Free-Graphics.ps1') | Set-Content -LiteralPath (Join-Path $homeDir 'results\cleared.json') -Encoding UTF8 }catch{ $_.Exception.Message | Set-Content -LiteralPath (Join-Path $homeDir 'results\cleared.json') -Encoding UTF8 }
    }
    if($TestUI){
        & $node $runner @flavor --test-ui
    }else{
        & $node $runner @flavor
    }
    $code=$LASTEXITCODE
    if($code -ne 0){
        $message=switch($code){
            10 {
                $status=Get-Content -LiteralPath (Join-Path $homeDir 'results\current.json') -Raw -Encoding UTF8 | ConvertFrom-Json
                $detail=if($status.stage -eq 'unavailable' -and $status.minimumMiB){"처음 확인한 GPU 여유 $($status.freeMiB) MiB, 당시 시작 기준 $($status.minimumMiB) MiB."}else{''}
                "Glimmer 또는 음성 인식에 필요한 메모리나 온도 조건을 만족하지 못했습니다.$([Environment]::NewLine)$detail$([Environment]::NewLine)다른 작업이 끝난 뒤 같은 바로가기를 다시 열어 주세요."
            }
            11 {'기존 모델 서버의 구성이 다르거나 필요한 포트가 사용 중입니다. 열려 있는 서버를 변경하지 않았습니다.'}
            12 {'이 실행본은 이 폴더의 별도 프로필과 이 컴퓨터의 연결기만 씁니다. 연결 주소와 승인 설정을 확인해 주세요.'}
            13 {'실행 파일 또는 모델 파일을 확인할 수 없습니다. 앱을 시작하지 않았습니다.'}
            14 {'모델 또는 음성 서버가 중단됐습니다. 트레이에서 이 버전을 종료한 뒤 GPU 여유를 확인해 주세요.'}
            17 {'연결할 서버나 키가 아직 없습니다. Set-RemoteKey.ps1을 열어 직접 넣은 뒤 다시 켜 주세요. 앱을 시작하지 않았고, 인터넷으로 보낸 것도 없습니다.'}
            18 {'이 PC의 다른 모델 서버가 정해져 있지 않습니다. local.json에 server와 serverModel을 적어 주세요. 설명서는 docs\PC-사양별-설정.md에 있습니다.'}
            default {'실행을 마치지 못했습니다. 이 폴더의 results\current.json에서 상태를 확인해 주세요.'}
        }
        Show-OpenSkyNotice $message
    }
    exit $code
}finally{
    if($created){$mutex.ReleaseMutex()}
    $mutex.Dispose()
}
