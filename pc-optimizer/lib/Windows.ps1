# Everything that touches Windows lives in this file, so Demo.ps1 can replace it.
# ASCII only: Windows PowerShell 5.1 misreads other characters in scripts.

$script:DataDir = [IO.Path]::Combine("$env:ProgramData", 'PCOptimizer')

function Invoke-Quiet([string]$Exe, [string[]]$Arguments) {
    # Windows PowerShell 5.1 turns a program's error text into a crash unless errors are allowed here.
    $ErrorActionPreference = 'Continue'
    & $Exe @Arguments 2>$null
}

function Initialize-DataDir {
    if (-not (Test-Path -LiteralPath $script:DataDir)) { [void](New-Item -ItemType Directory -Path $script:DataDir -Force) }
    # Undo reads this folder with admin rights, so only admins may write to it.
    & icacls.exe $script:DataDir /setowner '*S-1-5-32-544' /T /C /Q | Out-Null
    & icacls.exe $script:DataDir /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not secure the folder that stores your original settings.' }
}

function Split-RegPath([string]$Path) {
    $hive, $sub = $Path -split '\\', 2
    $h = if ($hive -eq 'HKLM') { [Microsoft.Win32.RegistryHive]::LocalMachine } elseif ($hive -eq 'HKCU') { [Microsoft.Win32.RegistryHive]::CurrentUser } else { throw "Unknown hive $hive" }
    @{ Base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($h, [Microsoft.Win32.RegistryView]::Registry64); Sub = $sub }
}

function Get-Reg([string]$Path, [string]$Name) {
    $p = Split-RegPath $Path
    $k = $p.Base.OpenSubKey($p.Sub)
    if ($null -eq $k) { return @{ Exists = $false; Value = $null; Kind = $null } }
    try {
        if (@($k.GetValueNames()) -notcontains $Name) { return @{ Exists = $false; Value = $null; Kind = $null } }
        $v = $k.GetValue($Name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        @{ Exists = $true; Value = $v; Kind = [string]$k.GetValueKind($Name) }
    } finally { $k.Close() }
}

function Get-RegNames([string]$Path) {
    $p = Split-RegPath $Path
    $k = $p.Base.OpenSubKey($p.Sub)
    if ($null -eq $k) { return }
    try { $k.GetValueNames() } finally { $k.Close() }
}

function Set-Reg([string]$Path, [string]$Name, $Value, [string]$Kind) {
    $p = Split-RegPath $Path
    $k = $p.Base.CreateSubKey($p.Sub)
    try {
        if ($Kind -eq 'Binary') { $Value = [byte[]]@(if ($Value -is [string]) { $Value -split ',' } else { $Value }) }
        elseif ($Kind -eq 'DWord') { $Value = [int]$Value }
        elseif ($Kind -eq 'QWord') { $Value = [long]$Value }
        elseif ($Kind -eq 'MultiString') { $Value = [string[]]@($Value) }
        else { $Value = [string]$Value }
        $k.SetValue($Name, $Value, [Microsoft.Win32.RegistryValueKind]$Kind)
    } finally { $k.Close() }
}

function Remove-Reg([string]$Path, [string]$Name) {
    $p = Split-RegPath $Path
    $k = $p.Base.OpenSubKey($p.Sub, $true)
    if ($null -ne $k) { try { $k.DeleteValue($Name, $false) } finally { $k.Close() } }
}

function Initialize-Native {
    if ('PcoNative' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class PcoNative {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public ushort dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
    public uint dmFields;
    public int dmPositionX, dmPositionY;
    public uint dmDisplayOrientation, dmDisplayFixedOutput;
    public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public ushort dmLogPixels;
    public uint dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
    public uint dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct DISPLAY_DEVICE {
    public int cb;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
    public int StateFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
  }
  public class Screen { public string Name; public int Width, Height, Hz, MaxHz; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevicesW(string dev, uint i, ref DISPLAY_DEVICE d, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string dev, int mode, ref DEVMODE dm);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsExW(string dev, ref DEVMODE dm, IntPtr hwnd, uint flags, IntPtr p);
  [DllImport("user32.dll", SetLastError = true)] static extern bool SystemParametersInfoW(uint a, uint b, int[] c, uint d);
  static DEVMODE NewMode() { DEVMODE m = new DEVMODE(); m.dmSize = (ushort)Marshal.SizeOf(typeof(DEVMODE)); return m; }
  static bool Same(DEVMODE a, DEVMODE b) {
    return a.dmPelsWidth == b.dmPelsWidth && a.dmPelsHeight == b.dmPelsHeight && a.dmBitsPerPel == b.dmBitsPerPel && (a.dmDisplayFlags & 2) == 0;
  }
  public static Screen[] Screens() {
    List<Screen> list = new List<Screen>();
    for (uint i = 0; ; i++) {
      DISPLAY_DEVICE d = new DISPLAY_DEVICE(); d.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
      if (!EnumDisplayDevicesW(null, i, ref d, 0)) break;
      if ((d.StateFlags & 1) == 0) continue;
      DEVMODE cur = NewMode();
      if (!EnumDisplaySettingsW(d.DeviceName, -1, ref cur)) continue;
      Screen s = new Screen(); s.Name = d.DeviceName; s.Width = (int)cur.dmPelsWidth; s.Height = (int)cur.dmPelsHeight;
      s.Hz = (int)cur.dmDisplayFrequency; s.MaxHz = s.Hz;
      DEVMODE m = NewMode();
      for (int n = 0; EnumDisplaySettingsW(d.DeviceName, n, ref m); n++) {
        if (Same(m, cur) && m.dmDisplayFrequency > s.MaxHz) s.MaxHz = (int)m.dmDisplayFrequency;
        m = NewMode();
      }
      list.Add(s);
    }
    return list.ToArray();
  }
  public static int SetHz(string dev, int hz) {
    DEVMODE cur = NewMode();
    if (!EnumDisplaySettingsW(dev, -1, ref cur)) return -100;
    cur.dmDisplayFrequency = (uint)hz; cur.dmFields = 0x400000 | 0x80000 | 0x100000 | 0x40000;
    int r = ChangeDisplaySettingsExW(dev, ref cur, IntPtr.Zero, 2, IntPtr.Zero);
    if (r != 0) return r;
    return ChangeDisplaySettingsExW(dev, ref cur, IntPtr.Zero, 1, IntPtr.Zero);
  }
  public static bool SetMouse(int a, int b, int c) { return SystemParametersInfoW(4, 0, new int[] { a, b, c }, 2); }
}
'@
}

function Get-Screens {
    Initialize-Native
    foreach ($s in [PcoNative]::Screens()) { @{ Name = $s.Name; Width = $s.Width; Height = $s.Height; Hz = $s.Hz; MaxHz = $s.MaxHz } }
}
function Set-ScreenHz([string]$Name, [int]$Hz) {
    Initialize-Native
    $r = [PcoNative]::SetHz($Name, $Hz)
    if ($r -ne 0) { throw "Windows would not switch the monitor to $Hz Hz (code $r)." }
}
function Update-Mouse {
    Initialize-Native
    $v = foreach ($n in 'MouseThreshold1', 'MouseThreshold2', 'MouseSpeed') { [int](Get-Reg 'HKCU\Control Panel\Mouse' $n).Value }
    [void][PcoNative]::SetMouse($v[0], $v[1], $v[2])
}

function Get-PowerPlan {
    $out = [string](& powercfg.exe /getactivescheme)
    if ($out -match '([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})') { $Matches[1].ToLower() }
}
function Test-PowerPlan([string]$Guid) { ((& powercfg.exe /list) -join ' ').ToLower().Contains($Guid.ToLower()) }
function Set-PowerPlan([string]$Guid) {
    & powercfg.exe /setactive $Guid | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Windows would not switch the power plan.' }
}

function New-RestorePoint {
    $sr = 'HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
    $freq = Get-Reg $sr 'SystemRestorePointCreationFrequency'
    $before = @(Get-ComputerRestorePoint -ErrorAction SilentlyContinue | ForEach-Object { $_.SequenceNumber })
    try {
        # Windows normally allows one restore point a day. Lift that only while making ours.
        Set-Reg $sr 'SystemRestorePointCreationFrequency' 0 'DWord'
        Enable-ComputerRestore -Drive "$env:SystemDrive\" -ErrorAction Stop
        Checkpoint-Computer -Description 'Before PC Optimizer' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop -WarningAction SilentlyContinue
    } finally {
        if ($freq.Exists) { Set-Reg $sr 'SystemRestorePointCreationFrequency' $freq.Value $freq.Kind }
        else { Remove-Reg $sr 'SystemRestorePointCreationFrequency' }
    }
    $new = @(Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.SequenceNumber })
    if ($new.Count -eq 0) { throw 'Windows did not create the restore point.' }
}

function Get-OldTempFiles {
    # Only this user's temp folder, only files untouched for a week, never through links.
    $cut = (Get-Date).AddDays(-7)
    $todo = New-Object System.Collections.Stack
    $root = [IO.Path]::GetTempPath()
    if ($root -notmatch '\\(Temp|Tmp)(\\\d+)?\\?$') { return }
    $todo.Push($root)
    while ($todo.Count) {
        foreach ($i in @(Get-ChildItem -LiteralPath $todo.Pop() -Force -ErrorAction SilentlyContinue)) {
            if ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
            if ($i.PSIsContainer) { $todo.Push($i.FullName) }
            elseif ($i.LastWriteTime -lt $cut -and $i.CreationTime -lt $cut) { $i }
        }
    }
}
function Get-TempSizeMB { [math]::Round((Get-OldTempFiles | Measure-Object Length -Sum).Sum / 1MB) }
function Clear-Temp {
    $freed = 0
    foreach ($f in @(Get-OldTempFiles)) { try { $n = $f.Length; [IO.File]::Delete($f.FullName); $freed += $n } catch { continue } }
    [math]::Round($freed / 1MB)
}
function Invoke-Trim { Optimize-Volume -DriveLetter $env:SystemDrive.Substring(0, 1) -ReTrim -ErrorAction Stop }

function Get-DriverUpdates($Session) {
    $r = $Session.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
    foreach ($u in $r.Updates) {
        $risky = ("$($u.DriverClass) $($u.Title)" -match 'firmware|bios|uefi|display|graphics|nvidia|radeon')
        if (-not $risky -and -not $u.InstallationBehavior.CanRequestUserInput) { $u }
    }
}
function Install-Drivers([scriptblock]$Say) {
    $s = New-Object -ComObject Microsoft.Update.Session
    $list = @(Get-DriverUpdates $s)
    $done = @()
    foreach ($u in $list) {
        & $Say "Downloading and installing: $($u.Title)"
        $c = New-Object -ComObject Microsoft.Update.UpdateColl
        if (-not $u.EulaAccepted) { $u.AcceptEula() }
        [void]$c.Add($u)
        $d = $s.CreateUpdateDownloader(); $d.Updates = $c
        if ($d.Download().ResultCode -ne 2) { & $Say "Skipped, the download did not finish: $($u.Title)"; continue }
        $i = $s.CreateUpdateInstaller(); $i.Updates = $c
        $r = $i.Install()
        if ($r.ResultCode -eq 2) { $done += [string]$u.Title } else { & $Say "Windows could not install: $($u.Title)" }
    }
    $done
}

function Get-NvidiaInfo {
    $exe = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
    if (-not (Test-Path -LiteralPath $exe)) { return $null }
    try {
        $l = @(Invoke-Quiet $exe '--query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total', '--format=csv,noheader,nounits')[0]
        if ("$l" -notmatch '^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)') { return $null }
        @{ Temp = [int]$Matches[1]; Load = [int]$Matches[2]; VramUsed = [int]$Matches[3]; VramTotal = [int]$Matches[4] }
    } catch { $null }
}
function Get-NvidiaBarMB {
    $exe = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
    if (-not (Test-Path -LiteralPath $exe)) { return 0 }
    $t = (Invoke-Quiet $exe '-q', '-d', 'MEMORY') -join "`n"
    if ($t -match 'BAR1 Memory Usage\s+Total\s*:\s*(\d+) MiB') { [int]$Matches[1] } else { 0 }
}

function Get-RawFacts {
    $get = { param($c) @(Get-CimInstance -ClassName $c -ErrorAction SilentlyContinue) }
    $os = (& $get 'Win32_OperatingSystem')[0]; $cs = (& $get 'Win32_ComputerSystem')[0]
    $bb = (& $get 'Win32_BaseBoard')[0]; $bios = (& $get 'Win32_BIOS')[0]; $cpu = (& $get 'Win32_Processor')[0]
    $chassis = @((& $get 'Win32_SystemEnclosure') | ForEach-Object { $_.ChassisTypes })
    $laptop = ($cs.PCSystemType -eq 2) -or (@($chassis | Where-Object { 8, 9, 10, 11, 14, 30, 31, 32 -contains $_ }).Count -gt 0)
    $ram = @(foreach ($m in (& $get 'Win32_PhysicalMemory')) {
        @{ GB = [math]::Round($m.Capacity / 1GB); Speed = [int]$m.Speed; Running = [int]$m.ConfiguredClockSpeed; Part = "$($m.PartNumber)".Trim(); Type = [int]$m.SMBIOSMemoryType; Slot = [string]$m.DeviceLocator }
    })
    $gpus = @(foreach ($v in (& $get 'Win32_VideoController')) {
        if ("$($v.PNPDeviceID)" -notmatch 'VEN_(10DE|1002|8086)') { continue }
        $date = ''; if ($v.DriverDate) { $date = $v.DriverDate.ToString('yyyy-MM-dd') }
        @{ Name = [string]$v.Name; Vendor = @{ '10DE' = 'NVIDIA'; '1002' = 'AMD'; '8086' = 'Intel' }[$Matches[1]]; Driver = [string]$v.DriverVersion; DriverDate = $date; Active = [bool]$v.CurrentHorizontalResolution }
    })
    $sysNum = (Get-Partition -DriveLetter $env:SystemDrive.Substring(0, 1) -ErrorAction SilentlyContinue).DiskNumber
    $disks = @(foreach ($d in @(Get-PhysicalDisk -ErrorAction SilentlyContinue)) {
        @{ Name = [string]$d.FriendlyName; Type = [string]$d.MediaType; Bus = [string]$d.BusType; GB = [math]::Round($d.Size / 1GB); Health = [string]$d.HealthStatus; System = ("$($d.DeviceId)" -eq "$sysNum") }
    })
    $vol = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$env:SystemDrive'" -ErrorAction SilentlyContinue
    $micro = 0
    $rev = (Get-Reg 'HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0' 'Update Revision').Value
    if ($rev -is [byte[]] -and $rev.Length -ge 8) { $micro = [BitConverter]::ToUInt32($rev, 4) }
    $bl = $null
    try { $bl = (Get-CimInstance -Namespace root/cimv2/Security/MicrosoftVolumeEncryption -ClassName Win32_EncryptableVolume -Filter "DriveLetter='$env:SystemDrive'" -ErrorAction Stop).ProtectionStatus } catch { $bl = $null }
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $sid = (Get-Process -Id $PID).SessionId
    $ex = Get-CimInstance Win32_Process -Filter "Name='explorer.exe' AND SessionId=$sid" -ErrorAction SilentlyContinue | Select-Object -First 1
    $same = $true
    if ($ex) { $o = Invoke-CimMethod -InputObject $ex -MethodName GetOwnerSid -ErrorAction SilentlyContinue; if ($o -and $o.Sid) { $same = ($o.Sid -eq $me) } }
    $biosDate = ''; if ($bios.ReleaseDate) { $biosDate = $bios.ReleaseDate.ToString('yyyy-MM-dd') }
    @{
        OS = [string]$os.Caption; Build = [int]$os.BuildNumber; Laptop = [bool]$laptop; SameUser = $same
        Maker = [string]$cs.Manufacturer; Model = [string]$cs.Model; BoardMaker = [string]$bb.Manufacturer; Board = [string]$bb.Product
        Bios = [string]$bios.SMBIOSBIOSVersion; BiosDate = $biosDate; Cpu = "$($cpu.Name)".Trim(); Cores = [int]$cpu.NumberOfCores; Threads = [int]$cpu.NumberOfLogicalProcessors
        Microcode = [long]$micro; Ram = $ram; Gpus = $gpus; Disks = $disks; Screens = @(Get-Screens)
        FreeGB = [math]::Round($vol.FreeSpace / 1GB); SizeGB = [math]::Round($vol.Size / 1GB)
        BarMB = (Get-NvidiaBarMB); Nvidia = (Get-NvidiaInfo); BitLocker = ($bl -eq 1); BitLockerKnown = ($null -ne $bl)
    }
}

function Get-MonitorRaw {
    $os = Get-CimInstance Win32_OperatingSystem
    $c = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'" -ErrorAction SilentlyContinue
    $d = Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'" -ErrorAction SilentlyContinue
    $n = @(Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface -ErrorAction SilentlyContinue)
    $v = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$env:SystemDrive'"
    $nv = Get-NvidiaInfo
    $gpu = -1; $temp = -1
    if ($nv) { $gpu = $nv.Load; $temp = $nv.Temp }
    else {
        $e = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*engtype_3D' })
        if ($e.Count) { $gpu = [math]::Min(100, [math]::Round(($e | Measure-Object UtilizationPercentage -Sum).Sum)) }
    }
    $procs = @(foreach ($p in @(Get-Process)) {
        if ($p.Id -eq 0) { continue }
        $cpuMs = 0; try { $cpuMs = $p.TotalProcessorTime.TotalMilliseconds } catch { $cpuMs = 0 }
        @{ Name = $p.ProcessName; CpuMs = $cpuMs; MB = $p.WorkingSet64 / 1MB; Proc = $p }
    })
    @{
        Cpu = [math]::Min(100, [int]$c.PercentProcessorUtility); RamTotalGB = $os.TotalVisibleMemorySize / 1MB; RamFreeGB = $os.FreePhysicalMemory / 1MB
        Disk = [math]::Max(0, 100 - [int]$d.PercentIdleTime); NetMbps = [math]::Round((($n | Measure-Object BytesTotalPersec -Sum).Sum * 8) / 1000000, 1)
        Gpu = $gpu; GpuTemp = $temp; FreeGB = [math]::Round($v.FreeSpace / 1GB); SizeGB = [math]::Round($v.Size / 1GB); Procs = $procs
    }
}
function Get-AppTitle($Raw) {
    try { $t = "$($Raw.Proc.MainModule.FileVersionInfo.FileDescription)".Trim(); if ($t) { return $t } } catch { return $Raw.Name }
    $Raw.Name
}

function Restart-ToBios([bool]$BitLocker) {
    # Prove Windows can do this before touching BitLocker.
    Invoke-Quiet 'shutdown.exe' '/r', '/fw', '/t', '60' | Out-Null
    if ($LASTEXITCODE -ne 0) { Invoke-Quiet 'shutdown.exe' '/r', '/fw', '/t', '60' | Out-Null }
    if ($LASTEXITCODE -ne 0) { throw 'This PC cannot open the BIOS from Windows. Restart it yourself and tap the key shown in the guide.' }
    if ($BitLocker) {
        try { Suspend-BitLocker -MountPoint $env:SystemDrive -RebootCount 1 -ErrorAction Stop | Out-Null }
        catch { Invoke-Quiet 'shutdown.exe' '/a' | Out-Null; throw 'BitLocker could not be paused, so the restart was cancelled to avoid locking you out.' }
    }
}
function Stop-BiosRestart {
    Invoke-Quiet 'shutdown.exe' '/a' | Out-Null
    Resume-BitLocker -MountPoint $env:SystemDrive -ErrorAction SilentlyContinue | Out-Null
}

function Test-Weekly { [bool](Get-ScheduledTask -TaskName 'PC Optimizer weekly check' -ErrorAction SilentlyContinue) }
function Set-Weekly([bool]$On, [string]$Script) {
    $n = 'PC Optimizer weekly check'
    if (-not $On) { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue; return }
    $a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Script`" -WeeklyCheck"
    $t = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Saturday -At 12:00
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    # Limited rights on purpose: the weekly check only looks, it never changes anything.
    $p = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
    $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
    Register-ScheduledTask -TaskName $n -Action $a -Trigger $t -Principal $p -Settings $s -Force | Out-Null
}
function Show-Popup([string]$Text) { [void](New-Object -ComObject WScript.Shell).Popup($Text, 0, 'PC Optimizer', 64) }
function Open-App([string]$Url) {
    foreach ($r in ${env:ProgramFiles(x86)}, $env:ProgramFiles) {
        $e = Join-Path $r 'Microsoft\Edge\Application\msedge.exe'
        if (Test-Path -LiteralPath $e) { Start-Process -FilePath $e -ArgumentList "--app=$Url", '--window-size=1180,860'; return }
    }
    Start-Process $Url
}

# ---------- Deeper settings ----------
function Get-PowerValue([string]$Scheme, [string]$Sub, [string]$Setting) {
    # The text is translated on some PCs, but the last two hex numbers are always plugged-in, then battery.
    $h = [regex]::Matches(((Invoke-Quiet 'powercfg.exe' '/query', $Scheme, $Sub, $Setting) -join "`n"), '0x([0-9a-fA-F]{8})\b')
    if ($h.Count -ge 2) { [Convert]::ToInt32($h[$h.Count - 2].Groups[1].Value, 16) } else { -1 }
}
function Set-PowerValue([string]$Scheme, [string]$Sub, [string]$Setting, [int]$Value) {
    Invoke-Quiet 'powercfg.exe' '/setacvalueindex', $Scheme, $Sub, $Setting, "$Value" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Windows would not change that power setting.' }
    if ((Get-PowerPlan) -eq $Scheme) { Invoke-Quiet 'powercfg.exe' '/setactive', $Scheme | Out-Null }
}
function Get-BcdTweaks {
    foreach ($l in @(Invoke-Quiet 'bcdedit.exe' '/enum', '{current}')) {
        if ($l -match '^(useplatformclock|useplatformtick|disabledynamictick)\s+(Yes)\s*$' -or $l -match '^(tscsyncpolicy)\s+(Legacy|Enhanced)\s*$') { @{ Name = $Matches[1]; Value = $Matches[2] } }
    }
}
function Set-Bcd([string]$Name, [string]$Value) {
    if ($Value) { Invoke-Quiet 'bcdedit.exe' '/set', '{current}', $Name, $Value | Out-Null } else { Invoke-Quiet 'bcdedit.exe' '/deletevalue', '{current}', $Name | Out-Null }
    if ($LASTEXITCODE -ne 0) { throw "Windows would not change the startup setting $Name." }
}
function Get-NetSavers {
    foreach ($a in @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' -and $_.MediaType -eq '802.3' })) {
        foreach ($p in @(Get-NetAdapterAdvancedProperty -Name $a.Name -RegistryKeyword '*EEE', 'EEELinkAdvertisement', 'EnableGreenEthernet', 'PowerSavingMode' -ErrorAction SilentlyContinue)) {
            $v = [string]@($p.RegistryValue)[0]
            if ($v -ne '0' -and @($p.ValidRegistryValues) -contains '0') { @{ Adapter = [string]$a.Name; Key = [string]$p.RegistryKeyword; Value = $v } }
        }
    }
}
function Set-NetSaver([string]$Adapter, [string]$Key, [string]$Value) { Set-NetAdapterAdvancedProperty -Name $Adapter -RegistryKeyword $Key -RegistryValue $Value -NoRestart -ErrorAction Stop }
function Get-BrokenDevices {
    # 22 is switched off on purpose, 24 and 45 are simply not plugged in.
    foreach ($d in @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' -ErrorAction SilentlyContinue)) {
        if ($d.ConfigManagerErrorCode -in 22, 24, 45) { continue }
        $n = [string]$d.Name; if (-not $n) { $n = 'Unknown device' }
        @{ Name = $n; Id = [string]$d.PNPDeviceID; Code = [int]$d.ConfigManagerErrorCode }
    }
}
function Restart-Device([string]$Id) { Invoke-Quiet 'pnputil.exe' '/restart-device', $Id | Out-Null }
function Repair-WindowsFiles([scriptblock]$Say) {
    $h = [string](Repair-WindowsImage -Online -ScanHealth -NoRestart -ErrorAction Stop).ImageHealthState
    if ($h -eq 'Repairable') {
        & $Say 'Damage found. Getting clean copies from Microsoft.'
        $h = [string](Repair-WindowsImage -Online -RestoreHealth -NoRestart -ErrorAction Stop).ImageHealthState
    }
    if ($h -ne 'Healthy') { throw 'Windows is damaged in a way it could not repair by itself.' }
    & $Say 'Checking every protected Windows file.'
    Invoke-Quiet 'sfc.exe' '/scannow' | Out-Null
}

# ---------- OBS Studio ----------
function Get-ObsProfile {
    $root = Join-Path $env:APPDATA 'obs-studio'
    foreach ($n in 'user.ini', 'global.ini') {
        $f = Join-Path $root $n
        if (-not (Test-Path -LiteralPath $f)) { continue }
        $d = Get-Ini $f 'Basic' 'ProfileDir'
        if ($d) { $p = Join-Path $root "basic\profiles\$d\basic.ini"; if (Test-Path -LiteralPath $p) { return $p } }
    }
}
function Get-Obs {
    $p = Get-ObsProfile
    if (-not $p) { return $null }
    $o = @{ Profile = [string]$p; Running = [bool](Get-Process obs64 -ErrorAction SilentlyContinue); Render = 0.0; Encode = 0.0; Drop = 0.0 }
    $rx = @{ Render = 'rendering lag/stalls: \d+ \(([\d.]+)%\)'; Encode = 'encoding lag: [\d/]+ \(([\d.]+)%\)'; Drop = 'connection stalls: \d+ \(([\d.]+)%\)' }
    foreach ($f in @(Get-ChildItem -LiteralPath (Join-Path $env:APPDATA 'obs-studio\logs') -Filter '*.txt' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 5)) {
        try { $t = Get-Content -LiteralPath $f.FullName -Raw -ErrorAction Stop } catch { continue }
        foreach ($k in $rx.Keys) { foreach ($m in [regex]::Matches("$t", $rx[$k])) { $o[$k] = [math]::Max($o[$k], [double]::Parse($m.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture)) } }
    }
    $o
}
function Read-IniFile([string]$File) {
    $b = [IO.File]::ReadAllBytes($File)
    $bom = $b.Length -ge 3 -and $b[0] -eq 239 -and $b[1] -eq 187 -and $b[2] -eq 191
    $t = (New-Object Text.UTF8Encoding($false)).GetString($b).TrimStart([char]0xFEFF)
    @{ Bom = $bom; Lines = @($t -split "`r?`n") }
}
function Get-Ini([string]$File, [string]$Section, [string]$Key) {
    $in = $false
    foreach ($l in (Read-IniFile $File).Lines) {
        if ($l -match '^\s*\[(.+)\]\s*$') { $in = ($Matches[1] -eq $Section) }
        elseif ($in -and $l.StartsWith("$Key=")) { return $l.Substring($Key.Length + 1) }
    }
}
function Set-Ini([string]$File, [string]$Section, [string]$Key, $Value) {
    # A null value removes the line.
    $r = Read-IniFile $File; $out = New-Object Collections.ArrayList; $in = $false; $done = $null -eq $Value
    foreach ($l in $r.Lines) {
        if ($l -match '^\s*\[(.+)\]\s*$') {
            [void]$out.Add($l); $in = ($Matches[1] -eq $Section)
            if ($in -and -not $done) { [void]$out.Add("$Key=$Value"); $done = $true }
        } elseif ($in -and $l.StartsWith("$Key=")) { continue }
        else { [void]$out.Add($l) }
    }
    if (-not $done) { [void]$out.Add("[$Section]"); [void]$out.Add("$Key=$Value") }
    [IO.File]::WriteAllText($File, ($out.ToArray() -join "`r`n"), (New-Object Text.UTF8Encoding([bool]$r.Bom)))
}

# ---------- Evidence of trouble ----------
function Get-RawDiag {
    $since = (Get-Date).AddDays(-30)
    $ev = { param($log, $prov, $ids)
        try { @(Get-WinEvent -FilterHashtable @{ LogName = $log; ProviderName = $prov; Id = $ids; StartTime = $since } -MaxEvents 200 -ErrorAction Stop) } catch { @() } }
    $apps = @(& $ev 'Application' 'Application Error' 1000 | ForEach-Object { [string]$_.Properties[0].Value } | Group-Object | Sort-Object Count -Descending)
    $bs = @(& $ev 'System' 'Microsoft-Windows-WER-SystemErrorReporting' 1001)
    $code = ''; if ($bs.Count -and $bs[0].Message -match '(0x[0-9a-fA-F]{8})') { $code = $Matches[1] }
    $av = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue | Where-Object { ([int]$_.productState -band 0x1000) -ne 0 } | ForEach-Object { [string]$_.displayName } | Select-Object -Unique)
    $dg = Get-CimInstance -Namespace root/Microsoft/Windows/DeviceGuard -ClassName Win32_DeviceGuard -ErrorAction SilentlyContinue
    $nic = @(foreach ($a in @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' })) {
        if ($a.MediaType -notin '802.3', 'Native 802.11') { continue }
        @{ Name = [string]$a.InterfaceDescription; Wifi = ($a.MediaType -ne '802.3'); Mbps = [math]::Round([double]$a.ReceiveLinkSpeed / 1000000) }
    })
    $known = 'RTSS|MSIAfterburner|iCUE|ArmouryCrate|LightingService|Nahimic|Overwolf|NZXT CAM|SignalRgb|RazerCentral|Razer Synapse|wallpaper(32|64)|GameOverlayUI'
    $run = @(Get-Process | Where-Object { $_.ProcessName -match $known } | ForEach-Object { $_.ProcessName } | Select-Object -Unique)
    $wid = @(0, 0); $exe = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
    if (Test-Path -LiteralPath $exe) { $l = @(Invoke-Quiet $exe '--query-gpu=pcie.link.width.current,pcie.link.width.max', '--format=csv,noheader,nounits')[0]; if ("$l" -match '^\s*(\d+)\s*,\s*(\d+)') { $wid = @([int]$Matches[1], [int]$Matches[2]) } }
    $top = ''; $topN = 0; if ($apps.Count) { $top = [string]$apps[0].Name; $topN = [int]$apps[0].Count }
    @{
        BlueScreens = $bs.Count; BlueCode = $code; PowerLoss = @(& $ev 'System' 'Microsoft-Windows-Kernel-Power' 41).Count
        Hardware = @(& $ev 'System' 'Microsoft-Windows-WHEA-Logger' @(17, 18, 19, 20, 47)).Count; GpuResets = @(& $ev 'System' 'Display' 4101).Count
        DiskErrors = @(& $ev 'System' 'disk' @(7, 51, 153)).Count; Throttled = @(& $ev 'System' 'Microsoft-Windows-Kernel-Processor-Power' 37 | ForEach-Object { $_.TimeCreated.Date } | Select-Object -Unique).Count
        CrashApp = $top; CrashCount = $topN; Antivirus = $av; MemoryIntegrity = [bool]($dg -and @($dg.SecurityServicesRunning) -contains 2)
        Nics = $nic; Helpers = $run; PcieNow = $wid[0]; PcieMax = $wid[1]; UpDays = [math]::Floor(((Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime).TotalDays)
        Broken = @(Get-BrokenDevices); Obs = (Get-Obs)
    }
}

# ---------- Event log, drives and games ----------
function Get-EventDetail($E, $DiskNames, $PciNames) {
    # The one thing in each record that says which part or app it is about.
    $p = { param($i) if ($E.Properties.Count -gt $i) { [string]$E.Properties[$i].Value } else { '' } }
    switch -Regex ("$($E.ProviderName)|$($E.Id)") {
        '^Application Error\|1000$' { return "$(& $p 0)|$(& $p 3)" }
        '^Application Hang\|1002$' { return "$(& $p 0)|" }
        '^Service Control Manager\|(7000|7009|7011|7031|7034)$' { $n = & $p 0; if ($E.Id -in 7009, 7011) { $n = & $p 1 }; return $n }
        'SystemErrorReporting\|1001$' { if ((& $p 0) -match '0x[0-9a-fA-F]{8}') { return $Matches[0].ToLower() }; return '' }
        'Kernel-Power\|41$' { $c = 0; [void][int]::TryParse((& $p 0), [ref]$c); if ($c) { return 'bugcheck' }; return '' }
        'WHEA-Logger\|' { if ($E.ToXml() -match 'VEN_([0-9A-Fa-f]{4})&amp;DEV_([0-9A-Fa-f]{4})') { $k = "$($Matches[1])$($Matches[2])".ToUpper(); if ($PciNames[$k]) { return $PciNames[$k] } }; return '' }
        '^disk\|' { if ("$($E.Properties | ForEach-Object { $_.Value })" -match 'Harddisk(\d+)') { if ($DiskNames[$Matches[1]]) { return $DiskNames[$Matches[1]] } }; return '' }
        'Kernel-PnP\|(219|411|442)$' { $n = & $p 1; if ($n -match '^\\Driver\\(.+)') { return $Matches[1] }; return '' }
    }
    ''
}
function Get-RawEvents {
    $since = (Get-Date).AddDays(-30); $dn = @{}; $pn = @{}
    foreach ($d in @(Get-PhysicalDisk -ErrorAction SilentlyContinue)) { $dn["$($d.DeviceId)"] = [string]$d.FriendlyName }
    foreach ($d in @(Get-CimInstance Win32_PnPEntity -Filter "PNPDeviceID LIKE 'PCI%'" -ErrorAction SilentlyContinue)) { if ($d.PNPDeviceID -match 'VEN_(\w{4})&DEV_(\w{4})') { $pn["$($Matches[1])$($Matches[2])".ToUpper()] = [string]$d.Name } }
    $ev = @()
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Level = 1, 2, 3; StartTime = $since } -MaxEvents 4000 -ErrorAction Stop) } catch { $ev += @() }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error', 'Application Hang'; Id = 1000, 1002; StartTime = $since } -MaxEvents 1000 -ErrorAction Stop) } catch { $ev += @() }
    $g = @{}
    foreach ($e in $ev) {
        $det = [string](Get-EventDetail $e $dn $pn); $k = "$($e.ProviderName)|$($e.Id)|$det"
        if (-not $g[$k]) { $g[$k] = @{ Provider = [string]$e.ProviderName; Id = [int]$e.Id; Detail = $det; Count = 0; Last = $e.TimeCreated; Days = @{}; Text = [string]$e.Message } }
        $g[$k].Count++; $g[$k].Days[$e.TimeCreated.ToString('yyyy-MM-dd')] = 1
        if ($e.TimeCreated -gt $g[$k].Last) { $g[$k].Last = $e.TimeCreated }
    }
    foreach ($v in $g.Values) { $t = ($v.Text -replace '\s+', ' ').Trim(); if ($t.Length -gt 300) { $t = $t.Substring(0, 300) + '...' }; $v.Text = $t; $v.Days = $v.Days.Count; $v }
}
function Get-DriverDates {
    # Newest driver date for each kind of part the event log can point to.
    foreach ($d in @(Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue | Where-Object { $_.DriverDate -and $_.DeviceClass -in 'NET', 'MEDIA', 'BLUETOOTH', 'SCSIADAPTER', 'HDC', 'DISPLAY' })) {
        if ("$($d.DriverProviderName)" -eq 'Microsoft' -or "$($d.DeviceID)" -notmatch '^(PCI|USB|HDAUDIO)') { continue }
        @{ Class = [string]$d.DeviceClass; Name = [string]$d.DeviceName; Date = $d.DriverDate.ToString('yyyy-MM-dd') }
    }
}
function Get-RawVolumes {
    foreach ($v in @(Get-Volume -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter -and $_.DriveType -eq 'Fixed' -and $_.Size -gt 1GB })) {
        $n = (Get-Partition -DriveLetter $v.DriveLetter -ErrorAction SilentlyContinue).DiskNumber
        $d = Get-PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { "$($_.DeviceId)" -eq "$n" } | Select-Object -First 1
        $kind = 'Unknown'
        if ($d) { if ("$($d.BusType)" -eq 'NVMe') { $kind = 'NVMe' } elseif ("$($d.MediaType)" -eq 'SSD') { $kind = 'SATA SSD' } elseif ("$($d.MediaType)" -eq 'HDD') { $kind = 'Hard drive' }; if ("$($d.BusType)" -eq 'USB') { $kind = 'USB drive' } }
        @{ Letter = "$($v.DriveLetter):"; Kind = $kind; Disk = [string]$d.FriendlyName; SizeGB = [math]::Round($v.Size / 1GB); FreeGB = [math]::Round($v.SizeRemaining / 1GB); System = ("$($v.DriveLetter):" -eq $env:SystemDrive) }
    }
}
function Get-RawGames {
    $steam = (Get-Reg 'HKLM\SOFTWARE\WOW6432Node\Valve\Steam' 'InstallPath').Value
    if ($steam -and (Test-Path -LiteralPath $steam)) {
        $libs = @([string]$steam); $f = Join-Path $steam 'steamapps\libraryfolders.vdf'
        if (Test-Path -LiteralPath $f) { foreach ($m in [regex]::Matches([IO.File]::ReadAllText($f), '"path"\s+"([^"]+)"')) { $libs += $m.Groups[1].Value.Replace('\\', '\') } }
        foreach ($l in @($libs | ForEach-Object { $_.TrimEnd('\').ToLower() } | Select-Object -Unique)) {
            foreach ($a in @(Get-ChildItem -Path (Join-Path $l 'steamapps') -Filter 'appmanifest_*.acf' -ErrorAction SilentlyContinue)) {
                $t = [IO.File]::ReadAllText($a.FullName); $v = @{}
                foreach ($k in 'name', 'installdir', 'SizeOnDisk', 'LastPlayed') { if ($t -match "`"$k`"\s+`"([^`"]*)`"") { $v[$k] = $Matches[1] } }
                if (-not $v.name -or $v.name -match 'Steamworks|Proton|Steam Linux|SteamVR') { continue }
                $lp = ''; if ([long]"0$($v.LastPlayed)" -gt 0) { $lp = [DateTimeOffset]::FromUnixTimeSeconds([long]$v.LastPlayed).LocalDateTime.ToString('yyyy-MM-dd') }
                @{ Name = [string]$v.name; GB = [math]::Round([double]"0$($v.SizeOnDisk)" / 1GB, 1); Drive = $l.Substring(0, 2).ToUpper(); Path = (Join-Path $l "steamapps\common\$($v.installdir)"); Last = $lp; Store = 'Steam' }
            }
        }
    }
    foreach ($i in @(Get-ChildItem -Path (Join-Path $env:ProgramData 'Epic\EpicGamesLauncher\Data\Manifests') -Filter '*.item' -ErrorAction SilentlyContinue)) {
        try { $j = [IO.File]::ReadAllText($i.FullName) | ConvertFrom-Json } catch { continue }
        if (-not $j.InstallLocation -or -not $j.DisplayName) { continue }
        @{ Name = [string]$j.DisplayName; GB = [math]::Round([double]$j.InstallSize / 1GB, 1); Drive = ([string]$j.InstallLocation).Substring(0, 2).ToUpper(); Path = [string]$j.InstallLocation; Last = ''; Store = 'Epic' }
    }
}
function Get-ProcPath($Raw) { try { [string]$Raw.Proc.MainModule.FileName } catch { '' } }
