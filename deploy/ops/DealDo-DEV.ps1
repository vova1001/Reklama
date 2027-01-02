#Requires -Version 5.1
# Run in a local PowerShell window. SSH handles the interactive Telegram token.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$sshKey = Join-Path $HOME '.ssh/servury_ed25519'
$key = Join-Path $HOME '.ssh/dealdo-activity.key'

function Get-DealDoExecutable([string] $Name) {
    Get-Command -Name $Name -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty Source
}

function Test-DealDoAgePqFlag([string] $Binary) {
    # Old versions print help to stderr, surfaced as NativeCommandError by 5.1.
    $ErrorActionPreference = 'Continue'
    $helpText = & $Binary -help 2>&1 | Out-String
    return ($helpText -cmatch '-pq')
}

$ssh = Get-DealDoExecutable 'ssh'
if (!$ssh -or !(Test-Path -LiteralPath $sshKey -PathType Leaf)) {
    throw 'Проверь OpenSSH и ключ .ssh/servury_ed25519 на этом ПК.'
}
$age = Get-DealDoExecutable 'age'
$keygen = Get-DealDoExecutable 'age-keygen'
if (!$age -or !$keygen) {
    $winget = Get-DealDoExecutable 'winget'
    if (!$winget) { throw 'Установи age и age-keygen для Windows и повтори запуск.' }
    & $winget install --id FiloSottile.age --exact --source winget
    if ($env:LOCALAPPDATA) {
        $env:Path += ';' + (Join-Path $env:LOCALAPPDATA 'Microsoft/WinGet/Links')
    }
    $age = Get-DealDoExecutable 'age'
    $keygen = Get-DealDoExecutable 'age-keygen'
    if (!$age -or !$keygen) { throw 'Проверь установку age. Открой новое окно PowerShell и повтори запуск.' }
}
if (!(Test-Path -LiteralPath $key)) {
    $options = @('-o', $key)
    if (Test-DealDoAgePqFlag $keygen) { $options = @('-pq=false') + $options }
    & $keygen @options
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать ключ age.' }
    Write-Host "Сохрани защищённую резервную копию ключа $key. Никому его не отправляй."
}
$recipient = & $keygen -y $key
if ($LASTEXITCODE -ne 0 -or $recipient -isnot [string] -or $recipient -cnotmatch '\Aage1[0-9a-z]{58}\z') {
    throw 'Нужен один короткий открытый ключ age для Ubuntu 24.04. Существующий ключ сохранён.'
}
$request = [Guid]::NewGuid().ToString('N')
if ($request -cnotmatch '\A[0-9a-f]{32}\z') { throw 'Недопустимый номер запроса.' }
$target = @('-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes', '-i', $sshKey, 'root@68.164.180.64')
$command = 'cd /opt/reklama-source && git switch dev && git pull --ff-only origin dev && ' +
           "git diff --quiet HEAD -- deploy/ops && bash deploy/ops/install.sh --alerts-auto $recipient $request"
& $ssh -t @target $command
if ($LASTEXITCODE -eq 0) { return }
if ($LASTEXITCODE -ne 78) { throw "Установка DEV прервана. Код $LASTEXITCODE." }

$name = "dealdo-dev-$request.txt.age"
$downloads = Join-Path $HOME 'Downloads'
$paths = @((Join-Path $downloads $name), (Join-Path $downloads "Telegram Desktop/$name"))
Write-Host "Сохрани файл $name из темы Reports в Загрузки. В течение 10 минут я проверю его автоматически."
$deadline = [DateTime]::UtcNow.AddMinutes(10)
while ([DateTime]::UtcNow -lt $deadline) {
    $file = Get-Item -LiteralPath $paths -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($file -and $file.Length -gt 0) { break }
    Start-Sleep -Seconds 2
}
if (!$file -or $file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    $file.Length -lt 100 -or $file.Length -gt 8192) {
    throw 'Проверочный файл отсутствует или повреждён. Запусти настройку заново.'
}
try {
    $proof = & $age -d -i $key $file.FullName
    if ($LASTEXITCODE -ne 0 -or $proof -isnot [string] -or $proof -cnotmatch '\A[0-9]{8}\z') {
        throw 'Не удалось прочитать проверочный файл из Reports.'
    }
    $proof | & $ssh -T @target "bash /opt/reklama/ops/finish-dev.sh $request"
    if ($LASTEXITCODE -ne 0) { throw "Не удалось завершить настройку DEV. Код $LASTEXITCODE." }
} finally {
    $proof = $null
}
