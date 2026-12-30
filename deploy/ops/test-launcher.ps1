# Ubuntu GitHub runner. Only mock executables are reachable in the child PATH.
$ErrorActionPreference = 'Stop'
if (!$IsLinux) { throw 'Linux test only' }
$dir = Join-Path ([IO.Path]::GetTempPath()) ('dealdo ps ' + [Guid]::NewGuid().ToString('N'))
$launcher = Join-Path $PSScriptRoot 'DealDo-DEV.ps1'
$shell = Join-Path $PSHOME 'pwsh'
$oldHome = $env:HOME
$oldPath = $env:PATH
try {
    $null = New-Item -ItemType Directory -Force -Path "$dir/.ssh", "$dir/Downloads/Telegram Desktop"
    Set-Content "$dir/.ssh/servury_ed25519" 'dummy'
    $stub = @'
#!/bin/bash
set -eu
case "${0##*/}" in
  ssh)
    echo "$1" >> "$HOME/calls"
    [[ "$*" != *"01236789"* && "$*" != *dealdo-activity.key* ]]
    command="${!#}"
    if [[ "$1" == '-t' ]]; then
      [[ "$command" =~ --alerts-auto\ age1a{58}\ ([0-9a-f]{32})$ ]]
      id=${BASH_REMATCH[1]}
      if [[ "$CASE" == done ]]; then exit 0; fi
      echo "$id" > "$HOME/request"
      printf '%0200d' 0 > "$HOME/Downloads/Telegram Desktop/dealdo-dev-$id.txt.age"
      exit 78
    fi
    [[ "$1" == '-T' && "$command" == "bash /opt/reklama/ops/finish-dev.sh $(<"$HOME/request")" ]]
    read -r value
    [[ "$value" == 01236789 ]]
    ;;
  age-keygen)
    case "$1" in
      -help) echo '-pq=false' >&2 ;;
      -pq=false) [[ "$2" == '-o' && ! -e "$3" ]]; echo dummy > "$3" ;;
      -y) [[ -f "$2" ]]; if [[ "$CASE" == badkey ]]; then echo 'bad;key'; else printf 'age1'; printf 'a%.0s' {1..58}; echo; fi ;;
      *) exit 40 ;;
    esac
    ;;
  age)
    [[ "$1" == '-d' && "$2" == '-i' && -f "$3" && -f "$4" ]]
    if [[ "$CASE" == badfile ]]; then echo '01236789 extra'; else echo 01236789; fi
    ;;
esac
'@
    foreach ($app in 'ssh','age','age-keygen') {
        Set-Content -LiteralPath "$dir/$app" -Value $stub -Encoding utf8NoBOM
        & /bin/chmod 700 "$dir/$app"
        if ($LASTEXITCODE -ne 0) { throw 'Cannot prepare mocks' }
    }
    $env:HOME = $dir
    $env:PATH = $dir
    $PSNativeCommandUseErrorActionPreference = $false
    foreach ($mode in 'ok','done','badkey','badfile') {
        $env:CASE = $mode
        $expected = @{ok='-t,-T';done='-t';badkey='';badfile='-t'}[$mode]
        Set-Content -LiteralPath "$dir/calls" -Value '' -NoNewline
        $out = & $shell -NoLogo -NoProfile -File $launcher 2>&1 | Out-String
        $ok = $LASTEXITCODE -eq 0
        if ($out -match '01236789' -or $ok -ne ($mode -in 'ok','done') -or
            ((Get-Content "$dir/calls") -join ',') -cne $expected) {
            throw "Unexpected launcher result for $mode. $out"
        }
    }
    Write-Output 'DealDo PowerShell launcher tests passed'
} finally {
    $env:PATH = $oldPath
    $env:HOME = $oldHome
    Remove-Item -LiteralPath $dir -Recurse -Force
}
