#Requires -Version 5.1
# Load only the two discovery functions. Never invoke the launcher or any executable.
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'DealDo-DEV.ps1'
$tokens = $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($launcher, [ref]$tokens, [ref]$errors)
if ($errors) { throw ($errors -join [Environment]::NewLine) }
foreach ($node in $ast.EndBlock.Statements) {
    if ($node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
        $node.Name -in 'Get-DealDoExecutable', 'Get-DealDoAgeTools') {
        . ([scriptblock]::Create($node.Extent.Text))
    }
}

$temp = Join-Path ([IO.Path]::GetTempPath()) ('DealDo WinGet ' + [guid]::NewGuid().ToString('N'))
$saved = @{}
foreach ($var in 'LOCALAPPDATA', 'ProgramFiles', 'ProgramW6432', 'PATH') {
    $saved[$var] = [Environment]::GetEnvironmentVariable($var)
}
try {
    $env:LOCALAPPDATA = Join-Path $temp 'Local AppData'
    $env:ProgramFiles = Join-Path $temp 'Program Files'
    $env:ProgramW6432 = Join-Path $temp 'Native Program Files'
    $env:PATH = ''
    $userRoot = Join-Path $env:LOCALAPPDATA 'Microsoft/WinGet'
    $machineRoot = Join-Path $env:ProgramFiles 'WinGet'
    $nativeRoot = Join-Path $env:ProgramW6432 'WinGet'
    foreach ($root in $userRoot, $machineRoot, $nativeRoot) {
        foreach ($layout in 'Links', 'Packages/FiloSottile.age_winget/age') {
            $dir = [IO.Directory]::CreateDirectory((Join-Path $root $layout)).FullName
            $ageFile = Join-Path $dir 'age.exe'
            $keyFile = Join-Path $dir 'age-keygen.exe'
            [IO.File]::WriteAllText($ageFile, '')
            if (Get-DealDoAgeTools) { throw "Accepted an incomplete pair in $dir" }
            [IO.File]::WriteAllText($keyFile, '')
            $pair = Get-DealDoAgeTools
            if (@($pair).Count -ne 1 -or $pair.Age -ne $ageFile -or $pair.Keygen -ne $keyFile) {
                throw "Failed to locate both tools in $dir"
            }
            [IO.File]::Delete($ageFile)
            [IO.File]::Delete($keyFile)
        }
    }
    [IO.File]::WriteAllText((Join-Path $userRoot 'Links/age.exe'), '')
    [IO.File]::WriteAllText((Join-Path $machineRoot 'Links/age-keygen.exe'), '')
    if (Get-DealDoAgeTools) { throw 'Combined binaries from different WinGet folders' }
    Write-Output 'DealDo WinGet discovery tests passed'
} finally {
    foreach ($var in $saved.Keys) { [Environment]::SetEnvironmentVariable($var, $saved[$var]) }
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
}
