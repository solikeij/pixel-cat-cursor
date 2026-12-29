param(
    [switch]$NoWatcher,
    [int]$CursorBaseSize = 48
)

$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$SourceCursors = Join-Path $ProjectRoot 'cursors'
$WatcherCs = Join-Path $ProjectRoot 'watcher\PixelCatWatcher.cs'
$PreviewHtml = Join-Path $ProjectRoot 'preview.html'
$RestoreScript = Join-Path $ProjectRoot 'scripts\restore-cursor.ps1'

$InstallDir = Join-Path $env:LOCALAPPDATA 'Cursors\PixelCat'
$BackupFile = Join-Path $InstallDir 'backup-cursors.json'
$WatcherExe = Join-Path $InstallDir 'PixelCatWatcher.exe'

# 1. Stop any running PixelCatWatcher before replacing files
Get-Process -Name 'PixelCatWatcher' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 150

# 2. Create install folder & copy all cursor files
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
Copy-Item -Path (Join-Path $SourceCursors '*') -Destination $InstallDir -Force

# 3. Back up current cursor registry values ONCE (and ensure CursorBaseSize is saved)
$RegPath = 'HKCU:\Control Panel\Cursors'
$Roles = @(
    'Arrow', 'Help', 'AppStarting', 'Wait', 'Crosshair', 'IBeam', 'NWPen',
    'No', 'SizeNS', 'SizeWE', 'SizeNWSE', 'SizeNESW', 'SizeAll', 'UpArrow', 'Hand'
)

if (-not (Test-Path $BackupFile)) {
    $current = Get-ItemProperty -Path $RegPath
    $origSize = if ($null -ne $current.CursorBaseSize) { [int]$current.CursorBaseSize } else { 32 }
    $backup = [ordered]@{
        SchemeName     = $current.'(default)'
        CursorBaseSize = $origSize
        Cursors        = [ordered]@{}
    }
    foreach ($role in $Roles) {
        $backup.Cursors[$role] = [string]($current.$role)
    }
    $backup | ConvertTo-Json -Depth 4 | Set-Content -Path $BackupFile -Encoding UTF8
    Write-Host "Backed up previous cursor settings to $BackupFile"
} else {
    # Ensure CursorBaseSize is recorded in existing backup before resizing
    $existing = Get-Content -Path $BackupFile -Raw | ConvertFrom-Json
    if ($null -eq $existing.PSObject.Properties['CursorBaseSize']) {
        $current = Get-ItemProperty -Path $RegPath
        $origSize = if ($null -ne $current.CursorBaseSize) { [int]$current.CursorBaseSize } else { 32 }
        $existing | Add-Member -NotePropertyName 'CursorBaseSize' -NotePropertyValue $origSize
        $existing | ConvertTo-Json -Depth 4 | Set-Content -Path $BackupFile -Encoding UTF8
    }
}

# 4. Register 'Pixel Cat' scheme, set larger CursorBaseSize (default 48px), and apply all 15 roles
$Map = [ordered]@{
    Arrow       = Join-Path $InstallDir 'cat_normal.ani'
    Help        = Join-Path $InstallDir 'cat_help.ani'
    AppStarting = Join-Path $InstallDir 'cat_working.ani'
    Wait        = Join-Path $InstallDir 'cat_busy.ani'
    Crosshair   = Join-Path $InstallDir 'cat_precision.cur'
    IBeam       = Join-Path $InstallDir 'cat_text.ani'
    NWPen       = Join-Path $InstallDir 'cat_pen.ani'
    No          = Join-Path $InstallDir 'cat_unavailable.ani'
    SizeNS      = Join-Path $InstallDir 'cat_ns.ani'
    SizeWE      = Join-Path $InstallDir 'cat_ew.ani'
    SizeNWSE    = Join-Path $InstallDir 'cat_nwse.ani'
    SizeNESW    = Join-Path $InstallDir 'cat_nesw.ani'
    SizeAll     = Join-Path $InstallDir 'cat_move.ani'
    UpArrow     = Join-Path $InstallDir 'cat_alt.ani'
    Hand        = Join-Path $InstallDir 'cat_link.ani'
}

foreach ($entry in $Map.GetEnumerator()) {
    if (-not (Test-Path $entry.Value)) {
        throw "Missing cursor file: $($entry.Value)"
    }
    Set-ItemProperty -Path $RegPath -Name $entry.Key -Value $entry.Value -Type ExpandString
}
Set-ItemProperty -Path $RegPath -Name '(default)' -Value 'Pixel Cat'
Set-ItemProperty -Path $RegPath -Name 'Scheme Source' -Value 1 -Type DWord
Set-ItemProperty -Path $RegPath -Name 'CursorBaseSize' -Value $CursorBaseSize -Type DWord

# Also add to Schemes list so it appears in Windows Mouse Properties dropdown
$SchemesPath = 'HKCU:\Control Panel\Cursors\Schemes'
if (-not (Test-Path $SchemesPath)) {
    New-Item -Path $SchemesPath -Force | Out-Null
}
$SchemeCsv = ($Roles | ForEach-Object { $Map[$_] }) -join ','
Set-ItemProperty -Path $SchemesPath -Name 'Pixel Cat' -Value $SchemeCsv -Type ExpandString

# 5. Apply live cursor size (SPI_SETCURSORSIZE = 0x2029) and reload scheme (SPI_SETCURSORS = 0x0057)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinCursorReload {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, IntPtr pvParam, uint fWinIni);
}
"@
[void][WinCursorReload]::SystemParametersInfo(0x2029, 0, [IntPtr]$CursorBaseSize, 0x03)
$reloaded = [WinCursorReload]::SystemParametersInfo(0x0057, 0, [IntPtr]::Zero, 0x02)
if (-not $reloaded) {
    throw "SystemParametersInfo(SPI_SETCURSORS) failed with Win32 error $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"
}
Write-Host "Applied 'Pixel Cat' 3D cursor scheme live (CursorBaseSize=$CursorBaseSize)!"

# 6. Compile & start PixelCatWatcher.exe (Walk/Run + Idle Sleep + Dizzy Spin + Click Slap)
if (-not $NoWatcher) {
    $csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path $csc)) {
        throw "Built-in C# compiler not found at $csc"
    }
    & $csc /nologo /optimize+ /target:winexe "/out:$WatcherExe" `
        /reference:System.Windows.Forms.dll /reference:System.Drawing.dll `
        $WatcherCs
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to compile PixelCatWatcher.cs (exit $LASTEXITCODE)"
    }
    Copy-Item -Path $WatcherExe -Destination (Join-Path $ProjectRoot 'watcher\PixelCatWatcher.exe') -Force
    Remove-Item -Path (Join-Path $InstallDir 'watcher.log') -ErrorAction SilentlyContinue
    @($PreviewHtml, $RestoreScript) | Set-Content -Path (Join-Path $InstallDir 'paths.txt') -Encoding UTF8

    # Create convenience shortcuts and launch the exe via explorer.exe so the tray app
    # belongs to the desktop shell and stays running after this terminal exits.
    $ShortcutPath = Join-Path $InstallDir 'Pixel Cat Watcher.lnk'
    $ProjectShortcut = Join-Path $ProjectRoot 'Pixel Cat Watcher.lnk'
    $WshShell = New-Object -ComObject WScript.Shell
    foreach ($lnkPath in @($ShortcutPath, $ProjectShortcut)) {
        $sc = $WshShell.CreateShortcut($lnkPath)
        $sc.TargetPath = $WatcherExe
        $sc.WorkingDirectory = $InstallDir
        $sc.Description = 'Pixel Cat 3D Animated Cursor Watcher (Dynamic Laser, Walk/Run, Sleep, Dizzy, Slap)'
        $sc.Save()
    }

    Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$WatcherExe`""
    Start-Sleep -Milliseconds 1800
    $proc = Get-Process -Name 'PixelCatWatcher' -ErrorAction SilentlyContinue
    if ($proc) {
        Write-Host "Started PixelCatWatcher tray app via Explorer (PID=$($proc.Id)) — Dynamic Left/Right Laser, 8-frame Walk/Run, Sleep, Dizzy, Slap."
    } else {
        throw "PixelCatWatcher failed to start via Explorer."
    }
}
