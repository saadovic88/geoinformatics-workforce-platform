$ErrorActionPreference = 'Stop'
$backupAccount = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$taskRoot = Split-Path -Parent $PSScriptRoot
$keyDirectory = Join-Path $env:LOCALAPPDATA 'Geoinformatics\backup-keys'
$backupDirectory = if ($env:COMPANY_BACKUP_DIR) { $env:COMPANY_BACKUP_DIR } else { Join-Path $env:USERPROFILE 'Documents\Geoinformatics Backups' }
foreach ($directory in @($keyDirectory, $backupDirectory)) {
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    & icacls $directory /inheritance:r /grant:r "${backupAccount}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot protect the backup directory.' }
}
$runner = Join-Path $PSScriptRoot 'run-backup.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -WindowStyle Hidden -File "' + $runner + '"') -WorkingDirectory $taskRoot
$trigger = New-ScheduledTaskTrigger -Daily -At '06:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$principal = New-ScheduledTaskPrincipal -UserId $backupAccount -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'Geoinformatics Daily Application Backup' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Encrypted read-only application tables and Storage snapshot. Retains all prior copies.' -Force | Select-Object TaskName, State
