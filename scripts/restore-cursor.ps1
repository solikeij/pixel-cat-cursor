$ErrorActionPreference = 'Stop'

$InstallDir = Join-Path $env:LOCALAPPDATA 'Cursors\PixelCat'
$BackupFile = Join-Path $InstallDir 'backup-cursors.json'
$RegPath = 'HKCU:\Control Panel\Cursors'

# 1. Stop watcher
Get-Process -Name 'PixelCatWatcher' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 120

# Remove startup entry if enabled
Remove-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'PixelCatCursorWatcher' -ErrorAction SilentlyContinue

# 2. Restore from backup JSON or fall back to Windows Default
if (Test-Path $BackupFile) {
    $backup = Get-Content -Path $BackupFile -Raw | ConvertFrom-Json
    foreach ($prop in $backup.Cursors.PSObject.Properties) {
        Set-ItemProperty -Path $RegPath -Name $prop.Name -Value ([string]$prop.Value) -Type ExpandString
    }
    $schemeName = if ($backup.SchemeName) { [string]$backup.SchemeName } else { 'Windows Default' }
    $origSize = if ($null -ne $backup.PSObject.Properties['CursorBaseSize']) { [int]$backup.CursorBaseSize } else { 32 }
    Set-ItemProperty -Path $RegPath -Name '(default)' -Value $schemeName
    Set-ItemProperty -Path $RegPath -Name 'Scheme Source' -Value 2 -Type DWord
    Set-ItemProperty -Path $RegPath -Name 'CursorBaseSize' -Value $origSize -Type DWord
    Write-Host "Restored backed-up cursor scheme '$schemeName' (CursorBaseSize=$origSize)."
} else {
    $Defaults = @{
        Arrow       = '%SystemRoot%\cursors\aero_arrow.cur'
        Help        = '%SystemRoot%\cursors\aero_helpsel.cur'
        AppStarting = '%SystemRoot%\cursors\aero_working.ani'
        Wait        = '%SystemRoot%\cursors\aero_busy.ani'
        Crosshair   = ''
        IBeam       = ''
        NWPen       = '%SystemRoot%\cursors\aero_pen.cur'
        No          = '%SystemRoot%\cursors\aero_unavail.cur'
        SizeNS      = '%SystemRoot%\cursors\aero_ns.cur'
        SizeWE      = '%SystemRoot%\cursors\aero_ew.cur'
        SizeNWSE    = '%SystemRoot%\cursors\aero_nwse.cur'
        SizeNESW    = '%SystemRoot%\cursors\aero_nesw.cur'
        SizeAll     = '%SystemRoot%\cursors\aero_move.cur'
        UpArrow     = '%SystemRoot%\cursors\aero_up.cur'
        Hand        = '%SystemRoot%\cursors\aero_link.cur'
    }
    foreach ($kv in $Defaults.GetEnumerator()) {
        Set-ItemProperty -Path $RegPath -Name $kv.Key -Value $kv.Value -Type ExpandString
    }
    Set-ItemProperty -Path $RegPath -Name '(default)' -Value 'Windows Default'
    Set-ItemProperty -Path $RegPath -Name 'Scheme Source' -Value 2 -Type DWord
    Set-ItemProperty -Path $RegPath -Name 'CursorBaseSize' -Value 32 -Type DWord
    Write-Host "Restored Windows Default cursor scheme (CursorBaseSize=32)."
}

# 3. Restore live cursor size (SPI_SETCURSORSIZE = 0x2029) & reload cursors (SPI_SETCURSORS = 0x0057)
$restoreSize = if ($null -ne $origSize) { [int]$origSize } else { 32 }
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinCursorRestore {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, IntPtr pvParam, uint fWinIni);
}
"@
[void][WinCursorRestore]::SystemParametersInfo(0x2029, 0, [IntPtr]$restoreSize, 0x03)
[void][WinCursorRestore]::SystemParametersInfo(0x0057, 0, [IntPtr]::Zero, 0x02)
Write-Host "Live Windows cursors restored (CursorBaseSize=$restoreSize)."
