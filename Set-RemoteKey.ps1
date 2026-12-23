param([string]$KeyFile,[string]$SettingsFile,[switch]$NoShow)
# The person chooses a chat service on the internet here and puts in their own key. Windows
# encrypts the key for this user on this computer (DPAPI). It is never shown, logged or put in an
# argument. It belongs to the address it was put in for: another address needs the key again.
$ErrorActionPreference='Stop'
$homeDir=$PSScriptRoot
if(-not $KeyFile){$KeyFile=Join-Path $homeDir 'secret\remote.key'}
if(-not $SettingsFile){$SettingsFile=Join-Path $homeDir 'secret\remote.json'}
$own=try{ (Get-Content -LiteralPath (Join-Path $homeDir 'local.json') -Raw -Encoding UTF8 | ConvertFrom-Json).node }catch{ $null }
$node=if($own){ $own }else{ (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

function Save-File([string]$Path,[string]$Text){
    [void][System.IO.Directory]::CreateDirectory((Split-Path -Parent $Path))
    $new="$Path.new"
    [System.IO.File]::WriteAllText($new,$Text,[System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::Move($new,$Path,$true)
}
function Read-Settings{ try{ Get-Content -LiteralPath $SettingsFile -Raw -Encoding UTF8|ConvertFrom-Json }catch{ $null } }
# Only an encrypted address without a name, a password or a question in it.
function Get-Address([string]$Text){
    $u=$null
    if(-not [uri]::TryCreate($Text.Trim(),[UriKind]::Absolute,[ref]$u)){ return '' }
    if($u.Scheme -ne 'https' -or $u.UserInfo -or $u.Query -or $u.Fragment){ return '' }
    $u.GetLeftPart([UriPartial]::Path).TrimEnd('/')
}
function Save-Settings([string]$At,[string]$KeyFor){
    Save-File $SettingsFile ([ordered]@{host=$At;model=$modelBox.Text.Trim();keyFor=$KeyFor
        usdPerMillion=[ordered]@{input=[double]$priceIn.Value;cached=[double]$priceCached.Value;output=[double]$priceOut.Value}
        dailyUsd=[double]$limit.Value}|ConvertTo-Json)
}
function Say([string]$Text,[string]$Color='Black'){ $status.ForeColor=$Color; $status.Text=$Text; $status.Refresh() }
function Test-Key{ $s=Read-Settings; (Test-Path -LiteralPath $KeyFile) -and $s -and $s.keyFor -and $s.keyFor -eq $s.host }
function Show-State{
    if(Test-Key){ Say '저장된 키가 있습니다. 새 키를 넣고 저장하면 바뀝니다.' }
    else{ Say '저장된 키가 없습니다. 주소, 모델, 요금, 키를 넣고 저장을 누르세요.' }
    $check.Enabled=Test-Key; $remove.Enabled=Test-Path -LiteralPath $KeyFile
}
function New-Label([int]$X,[int]$Y,[int]$W,[string]$Text,[int]$H=24){ [System.Windows.Forms.Label]@{Location="$X,$Y";Size="$W,$H";Text=$Text} }
function New-Price([int]$X,[int]$Tab){ [System.Windows.Forms.NumericUpDown]@{Location="$X,185";Size='80,26';DecimalPlaces=4;Increment=0.05;Minimum=0;Maximum=1000;Value=0;TabIndex=$Tab} }

$form=[System.Windows.Forms.Form]@{Text='원격 모델 서버와 키 넣기';ClientSize='600,470';FormBorderStyle='FixedDialog';MaximizeBox=$false;MinimizeBox=$false;StartPosition='CenterScreen';Font=[System.Drawing.Font]::new('Malgun Gothic',10);AutoScaleMode='Dpi'}
$intro=New-Label 20 14 560 '이 연결로 켜면 화면 그림, 말한 내용을 옮긴 글, 기억, 열린 창 이름이 아래 주소로 전송되고 요금이 나올 수 있습니다. 키는 Windows가 이 사용자 계정용으로 암호화해 이 폴더에 저장합니다.' 62
$hostBox=[System.Windows.Forms.TextBox]@{Location='150,83';Size='430,26';MaxLength=300;TabIndex=0}
$modelBox=[System.Windows.Forms.TextBox]@{Location='150,117';Size='430,26';MaxLength=200;TabIndex=1}
$keyBox=[System.Windows.Forms.TextBox]@{Location='150,151';Size='430,26';UseSystemPasswordChar=$true;MaxLength=512;TabIndex=2}
$priceIn=New-Price 200 3; $priceCached=New-Price 360 4; $priceOut=New-Price 500 5
$limit=[System.Windows.Forms.NumericUpDown]@{Location='150,225';Size='90,26';DecimalPlaces=2;Increment=0.5;Minimum=0.05;Maximum=50;Value=1;TabIndex=6}
$save=[System.Windows.Forms.Button]@{Location='20,272';Size='125,34';Text='저장';TabIndex=7}
$check=[System.Windows.Forms.Button]@{Location='155,272';Size='150,34';Text='연결 확인';TabIndex=8}
$remove=[System.Windows.Forms.Button]@{Location='315,272';Size='125,34';Text='키 지우기';TabIndex=9}
$close=[System.Windows.Forms.Button]@{Location='450,272';Size='130,34';Text='닫기';TabIndex=10}
$status=New-Label 20 322 560 '' 62
$note=New-Label 20 392 560 '하루 한도는 위 요금으로 이 프로그램이 계산한 어림값입니다. 실제 청구액은 서비스의 사용 내역에서 확인하세요. 연결 확인은 작은 그림 질문을 한 번 보내며, 이것도 요금에 들어갈 수 있습니다.' 62
$note.ForeColor='DimGray'
$form.Controls.AddRange(@($intro,(New-Label 20 86 125 '서버 주소(https)'),$hostBox,(New-Label 20 120 125 '모델 이름'),$modelBox,(New-Label 20 154 125 '키'),$keyBox,
    (New-Label 20 188 175 '100만 토큰 요금($) 입력'),$priceIn,(New-Label 290 188 70 '재사용'),$priceCached,(New-Label 455 188 42 '출력'),$priceOut,
    (New-Label 20 228 125 '하루 한도($)'),$limit,(New-Label 250 228 330 '여기에 닿으면 더 보내지 않습니다.'),$save,$check,$remove,$close,$status,$note))
$form.CancelButton=$close
$had=Read-Settings
if($had){
    $hostBox.Text=$had.host; $modelBox.Text=$had.model
    try{ $priceIn.Value=[decimal]$had.usdPerMillion.input; $priceCached.Value=[decimal]$had.usdPerMillion.cached; $priceOut.Value=[decimal]$had.usdPerMillion.output; $limit.Value=[decimal]$had.dailyUsd }catch{}
}

$onSave={
    try{
        $at=Get-Address $hostBox.Text
        $text=$keyBox.Text.Trim()
        if(-not $at){ Say '주소는 https://로 시작하고, 물음표나 이름, 비밀번호가 없어야 합니다. 저장하지 않았습니다.' 'Firebrick'; return }
        if($modelBox.Text.Trim() -notmatch '^[\w./:@-]{1,200}$'){ Say '모델 이름을 서비스에 적힌 그대로 넣어 주세요. 저장하지 않았습니다.' 'Firebrick'; return }
        if($priceIn.Value -le 0 -or $priceOut.Value -le 0){ Say '입력과 출력 요금을 넣어 주세요. 하루 한도를 이 값으로 셉니다. 저장하지 않았습니다.' 'Firebrick'; return }
        if($text -and $text -notmatch '^[\x21-\x7e]{16,512}$'){ Say '키 모양이 아닙니다. 빈칸 없이 키 전체를 붙여 넣었는지 확인해 주세요. 저장하지 않았습니다.' 'Firebrick'; return }
        $before=Read-Settings
        $kept=if((Test-Path -LiteralPath $KeyFile) -and $before.keyFor -eq $at){ $at }else{ '' }
        if($text){
            # First no address may use the stored key, then the new key, then its address.
            Save-Settings $at ''
            $secure=[System.Security.SecureString]::new()
            foreach($c in $text.ToCharArray()){ $secure.AppendChar($c) }
            Save-File $KeyFile (ConvertFrom-SecureString $secure)
            $secure.Dispose()
            $kept=$at
        }
        Save-Settings $at $kept
        $keyBox.Clear()
        Show-State
        if($text){ Say '키를 암호화해 저장했습니다. 이제 연결 확인을 눌러 볼 수 있습니다.' 'DarkGreen' }
        elseif($kept){ Say '설정을 저장했습니다. 키는 그대로입니다.' 'DarkGreen' }
        else{ Say '설정만 저장했습니다. 이 주소에 쓸 키를 넣어 주세요. 다른 주소에 넣었던 키는 보내지 않습니다.' 'Firebrick' }
    }catch{ $keyBox.Clear(); Say '저장하지 못했습니다. 폴더에 쓸 수 있는지 확인해 주세요.' 'Firebrick' }
}
$onRemove={
    try{ Remove-Item -LiteralPath $KeyFile -Force; $keyBox.Clear(); Show-State; Say '저장된 키를 지웠습니다. 서비스에 있는 키 자체는 그대로이니, 더 쓰지 않으면 그곳에서도 폐기해 주세요.' 'DarkGreen' }
    catch{ Say '지우지 못했습니다.' 'Firebrick' }
}
$onCheck={
    Say '확인하는 중입니다. 길면 45초쯤 걸립니다.'
    $form.UseWaitCursor=$true
    try{
        $r=(& $node (Join-Path $homeDir 'core\remote.cjs') --check|Out-String)|ConvertFrom-Json
        if($r.ok -and $r.sees){ Say "연결됐습니다. 답한 모델: $(if($r.model){$r.model}else{'이름 없음'}). 그림도 맞게 봤습니다($([math]::Round($r.ms/1000,1))초)." 'DarkGreen' }
        elseif($r.ok){ Say "연결됐지만 그림 질문에 맞게 답하지 못했습니다. 답한 모델: $($r.model)." 'Firebrick' }
        else{
            $why=switch($r.code){
                'service_key'{'키나 설정을 쓸 수 없습니다. 다시 확인해 주세요.'}
                'service_balance'{'잔액이 없거나 계정 사용이 멈춘 상태입니다.'}
                'service_limit'{'정해 둔 하루 한도에 닿았습니다.'}
                'service_model'{'지정한 모델이 아닌 다른 모델이 답했습니다. 그 답은 쓰지 않습니다.'}
                'service_busy'{'서버가 붐빕니다. 잠시 뒤 다시 눌러 주세요.'}
                'service_refused'{'요청 형식을 받아들이지 않았습니다. results\remote-use.json에 이유를 적었습니다.'}
                default{'인터넷이나 서버에 연결되지 않습니다.'}
            }
            Say "연결되지 않았습니다. $why" 'Firebrick'
        }
    }catch{ Say '확인을 마치지 못했습니다. Node.js가 있는지 확인해 주세요.' 'Firebrick' }
    finally{ $form.UseWaitCursor=$false }
}
$save.Add_Click($onSave); $remove.Add_Click($onRemove); $check.Add_Click($onCheck); $close.Add_Click({$form.Close()})
$form.AcceptButton=$save
Show-State
if($NoShow){ return }
[void]$form.ShowDialog()
$keyBox.Clear()
$form.Dispose()
