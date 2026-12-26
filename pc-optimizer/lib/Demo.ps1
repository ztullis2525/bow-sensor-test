# A pretend PC. Loaded after Windows.ps1 with -Demo, so nothing real is read or changed.
$script:DataDir = Join-Path ([IO.Path]::GetTempPath()) 'PCOptimizerDemo'
if (-not $State.Demo) {
    $run = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run'
    $State.Demo = [hashtable]::Synchronized(@{
        Hz = 60; Plan = '381b4222-f694-41f0-9685-ff5bb260df2e'; Temp = 2140; Weekly = $false; Tick = 0; FailRestore = $false; IgnoreSet = ''
        Reg = [hashtable]::Synchronized(@{
            'HKCU\Software\Microsoft\GameBar|AutoGameModeEnabled'                                = @{ Value = 0; Kind = 'DWord' }
            'HKCU\Software\Microsoft\Windows\CurrentVersion\GameDVR|HistoricalCaptureEnabled'    = @{ Value = 1; Kind = 'DWord' }
            'HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers|HwSchMode'                    = @{ Value = 1; Kind = 'DWord' }
            'HKCU\Control Panel\Mouse|MouseSpeed'                                                = @{ Value = '1'; Kind = 'String' }
            'HKCU\Control Panel\Mouse|MouseThreshold1'                                           = @{ Value = '6'; Kind = 'String' }
            'HKCU\Control Panel\Mouse|MouseThreshold2'                                           = @{ Value = '10'; Kind = 'String' }
            "$run|Discord"                                                                       = @{ Value = 'x'; Kind = 'String' }
            "$run|Spotify"                                                                       = @{ Value = 'x'; Kind = 'String' }
            "$run|MyWorkVPN"                                                                     = @{ Value = 'x'; Kind = 'String' }
        })
    })
}
function Initialize-DataDir { [void](New-Item -ItemType Directory -Path $script:DataDir -Force) }
function Get-Reg([string]$Path, [string]$Name) {
    $e = $State.Demo.Reg["$Path|$Name"]
    if ($e) { @{ Exists = $true; Value = $e.Value; Kind = $e.Kind } } else { @{ Exists = $false; Value = $null; Kind = $null } }
}
function Get-RegNames([string]$Path) { foreach ($k in @($State.Demo.Reg.Keys)) { if ($k.StartsWith("$Path|")) { $k.Substring($Path.Length + 1) } } }
function Set-Reg([string]$Path, [string]$Name, $Value, [string]$Kind) { if ($Name -ne $State.Demo.IgnoreSet) { $State.Demo.Reg["$Path|$Name"] = @{ Value = $Value; Kind = $Kind } } }
function Remove-Reg([string]$Path, [string]$Name) { $State.Demo.Reg.Remove("$Path|$Name") }
function Get-Screens { @{ Name = 'Monitor 1'; Width = 2560; Height = 1440; Hz = $State.Demo.Hz; MaxHz = 165 } }
function Set-ScreenHz([string]$Name, [int]$Hz) { $State.Demo.Hz = $Hz }
function Update-Mouse { }
function Get-PowerPlan { $State.Demo.Plan }
function Test-PowerPlan([string]$Guid) { $true }
function Set-PowerPlan([string]$Guid) { $State.Demo.Plan = $Guid }
function New-RestorePoint { Start-Sleep -Milliseconds $State.Pace; if ($State.Demo.FailRestore) { throw 'Windows did not create the restore point.' } }
function Get-TempSizeMB { $State.Demo.Temp }
function Clear-Temp { $n = $State.Demo.Temp; $State.Demo.Temp = 0; $n }
function Invoke-Trim { Start-Sleep -Milliseconds $State.Pace }
function Install-Drivers([scriptblock]$Say) { & $Say 'Downloading and installing: Realtek - Network - 10.68'; Start-Sleep -Milliseconds $State.Pace; 'Realtek - Network - 10.68' }
function Get-RawFacts {
    @{
        OS = 'Microsoft Windows 11 Home'; Build = 26100; Laptop = $false; SameUser = $true; Maker = 'ASUS'; Model = 'System Product Name'
        BoardMaker = 'ASUSTeK COMPUTER INC.'; Board = 'ROG STRIX B650-A GAMING WIFI'; Bios = '1222'; BiosDate = '2023-04-11'
        Cpu = 'AMD Ryzen 7 7700X 8-Core Processor'; Cores = 8; Threads = 16; Microcode = 0
        Ram = @(@{ GB = 16; Speed = 4800; Running = 4800; Part = 'F5-6000J3038F16G'; Type = 34; Slot = 'DIMM_A2' }, @{ GB = 16; Speed = 4800; Running = 4800; Part = 'F5-6000J3038F16G'; Type = 34; Slot = 'DIMM_B2' })
        Gpus = @(@{ Name = 'NVIDIA GeForce RTX 4070'; Vendor = 'NVIDIA'; Driver = '31.0.15.3699'; DriverDate = '2023-07-14'; Active = $true })
        Disks = @(@{ Name = 'Samsung SSD 980 PRO 1TB'; Type = 'SSD'; Bus = 'NVMe'; GB = 931; Health = 'Healthy'; System = $true })
        Screens = @(Get-Screens); FreeGB = 212; SizeGB = 930; BarMB = 256; Nvidia = @{ Temp = 47; Load = 12; VramUsed = 1800; VramTotal = 12282 }
        BitLocker = $true; BitLockerKnown = $true
    }
}
function Get-MonitorRaw {
    $State.Demo.Tick++; $t = $State.Demo.Tick; $w = [math]::Sin($t / 3)
    $p = @(@('chrome', 3, 3900), @('Discord', 1, 520), @('steamwebhelper', 1, 410), @('MsMpEng', 2, 260), @('explorer', 0.5, 190), @('svchost', 0.4, 900), @('powershell', 1, 120)) | ForEach-Object {
        @{ Name = $_[0]; CpuMs = $t * $_[1] * 320; MB = $_[2] }
    }
    @{ Cpu = [int](22 + 9 * $w); RamTotalGB = 31.2; RamFreeGB = 17.5 - $w; Disk = [int](7 + 5 * $w); NetMbps = [math]::Round(14 + 6 * $w, 1); Gpu = [int](12 + 6 * $w); GpuTemp = [int](47 + 2 * $w); FreeGB = 212; SizeGB = 930; Procs = @($p) }
}
function Get-AppTitle($Raw) { $n = @{ chrome = 'Google Chrome'; steamwebhelper = 'Steam'; MsMpEng = 'Windows Security'; explorer = 'Windows Explorer'; svchost = 'Windows background services'; powershell = 'PC Optimizer' }[$Raw.Name]; if ($n) { $n } else { $Raw.Name } }
function Restart-ToBios([bool]$BitLocker) { $State.Demo.BiosRestart = $true }
function Stop-BiosRestart { $State.Demo.BiosRestart = $false }
function Test-Weekly { $State.Demo.Weekly }
function Set-Weekly([bool]$On, [string]$Script) { $State.Demo.Weekly = $On }
function Show-Popup([string]$Text) { Write-Output $Text }
function Open-App([string]$Url) { [Console]::WriteLine("OPEN $Url") }
