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
