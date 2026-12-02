$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path -Parent $PSScriptRoot
$nodeVersion = (Get-Content -LiteralPath (Join-Path $projectDirectory '.nvmrc') -Raw).Trim()
$package = Get-Content -LiteralPath (Join-Path $projectDirectory 'package.json') -Raw | ConvertFrom-Json
$npmVersion = $package.packageManager -replace '^npm@', ''
$nodeDirectory = Join-Path $projectDirectory ".local/runtime/node-v$nodeVersion-win-x64"
$npmDirectory = Join-Path $projectDirectory '.local/tooling/node_modules/.bin'
$nodeExecutable = Join-Path $nodeDirectory 'node.exe'
$npmEntry = Join-Path $projectDirectory '.local/tooling/node_modules/npm/bin/npm-cli.js'

if (!(Test-Path -LiteralPath $nodeExecutable) -or !(Test-Path -LiteralPath $npmEntry)) {
    throw "No se encuentra el runtime portable. Instala Node $nodeVersion y npm $npmVersion o prepara las carpetas .local/runtime y .local/tooling descritas en README.md."
}
if ((& $nodeExecutable --version) -ne "v$nodeVersion") {
    throw "El runtime portable no coincide con Node $nodeVersion."
}
if ((& $nodeExecutable $npmEntry --version) -ne $npmVersion) {
    throw "El npm portable no coincide con npm $npmVersion."
}

$remainingPath = @($env:Path -split ';' | Where-Object { $_ -and $_ -notin @($nodeDirectory, $npmDirectory) })
$env:Path = (@($npmDirectory, $nodeDirectory) + $remainingPath) -join ';'
Write-Output "Terminal configurada con Node $nodeVersion y npm $npmVersion."
