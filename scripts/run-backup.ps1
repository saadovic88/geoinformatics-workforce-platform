$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $taskRoot
& node (Join-Path $PSScriptRoot 'backup-company.mjs')
exit $LASTEXITCODE
