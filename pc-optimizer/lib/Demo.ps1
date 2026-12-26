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
if (-not $State.Demo.Usb) {
    $State.Demo.Usb = @{ '2a737441-1930-4402-8d77-b2bebba308a3' = 1; '501a4d13-42af-4429-9fd1-a8218c268e20' = 1 }
    $State.Demo.Bcd = @{ useplatformclock = 'Yes' }; $State.Demo.Net = @{ '*EEE' = '1' }; $State.Demo.Broken = 1
    $State.Demo.Reg['HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management|PagingFiles'] = @{ Value = @(); Kind = 'MultiString' }
    $State.Demo.Ini = @{ 'SimpleOutput|StreamEncoder' = 'x264' }
}
function Get-PowerValue([string]$Scheme, [string]$Sub, [string]$Setting) { $State.Demo.Usb[$Sub] }
function Set-PowerValue([string]$Scheme, [string]$Sub, [string]$Setting, [int]$Value) { $State.Demo.Usb[$Sub] = $Value }
function Get-BcdTweaks { foreach ($k in @($State.Demo.Bcd.Keys)) { @{ Name = $k; Value = $State.Demo.Bcd[$k] } } }
function Set-Bcd([string]$Name, [string]$Value) { if ($Value) { $State.Demo.Bcd[$Name] = $Value } else { $State.Demo.Bcd.Remove($Name) } }
function Get-NetSavers { foreach ($k in @($State.Demo.Net.Keys)) { if ($State.Demo.Net[$k] -ne '0') { @{ Adapter = 'Ethernet'; Key = $k; Value = $State.Demo.Net[$k] } } } }
function Set-NetSaver([string]$Adapter, [string]$Key, [string]$Value) { $State.Demo.Net[$Key] = $Value }
function Get-BrokenDevices { if ($State.Demo.Broken) { @{ Name = 'Bluetooth Adapter'; Id = 'X'; Code = 10 } } }
function Restart-Device([string]$Id) { $State.Demo.Broken = 0 }
function Repair-WindowsFiles([scriptblock]$Say) { & $Say 'Checking every protected Windows file.'; Start-Sleep -Milliseconds $State.Pace }
function Get-Ini([string]$File, [string]$Section, [string]$Key) { $State.Demo.Ini["$Section|$Key"] }
function Set-Ini([string]$File, [string]$Section, [string]$Key, $Value) { if ($null -eq $Value) { $State.Demo.Ini.Remove("$Section|$Key") } else { $State.Demo.Ini["$Section|$Key"] = $Value } }
function Get-Obs { @{ Profile = 'demo'; Running = $false; Render = 0.2; Encode = 6.4; Drop = 3.1 } }
function Get-RawDiag {
    @{ BlueScreens = 0; BlueCode = ''; PowerLoss = 1; Hardware = 0; GpuResets = 4; DiskErrors = 0; Throttled = 0; CrashApp = 'somegame.exe'; CrashCount = 6; Antivirus = @('Windows Defender'); MemoryIntegrity = $true
        Nics = @(@{ Name = 'Intel(R) Ethernet Controller I225-V'; Wifi = $false; Mbps = 100 }); Helpers = @('iCUE', 'RTSS'); PcieNow = 16; PcieMax = 16; UpDays = 12; Broken = @(Get-BrokenDevices); Obs = (Get-Obs) }
}
function Get-RawEvents {
    $e = { param($p, $i, $d, $c, $days, $ago, $t) @{ Provider = $p; Id = $i; Detail = $d; Count = $c; Days = $days; Last = (Get-Date).AddDays(-$ago); Text = $t } }
    & $e 'nvlddmkm' 153 '' 14 6 1 'Error occurred on GPU.'
    & $e 'Display' 4101 '' 4 3 1 'Display driver nvlddmkm stopped responding and has successfully recovered.'
    & $e 'Application Error' 1000 'somegame.exe|nvwgf2umx.dll' 6 4 1 'Faulting application name: somegame.exe'
    & $e 'WHEA-Logger' 17 'Intel(R) Ethernet Controller I225-V' 210 20 0 'A corrected hardware error has occurred.'
    & $e 'e2fexpress' 27 '' 31 11 0 'Network link is disconnected.'
    & $e 'Microsoft-Windows-DistributedCOM' 10016 '' 88 30 0 'The application-specific permission settings do not grant Local Activation permission.'
    & $e 'Microsoft-Windows-Kernel-Power' 41 '' 1 1 9 'The system has rebooted without cleanly shutting down first.'
    & $e 'SomeVendorService' 77 '' 3 2 5 'The service reported a temporary problem.'
}
function Get-DriverDates { @{ Class = 'NET'; Name = 'Intel(R) Ethernet Controller I225-V'; Date = '2021-08-02' }; @{ Class = 'DISPLAY'; Name = 'NVIDIA GeForce RTX 4070'; Date = '2023-07-14' } }
function Get-RawVolumes { @{ Letter = 'C:'; Kind = 'NVMe'; Disk = 'Samsung SSD 980 PRO 1TB'; SizeGB = 930; FreeGB = 112; System = $true }; @{ Letter = 'D:'; Kind = 'Hard drive'; Disk = 'ST2000DM008'; SizeGB = 1863; FreeGB = 1210; System = $false } }
function Get-RawGames {
    $g = { param($n, $s, $d, $ago) $l = ''; if ($ago -ge 0) { $l = (Get-Date).AddDays(-$ago).ToString('yyyy-MM-dd') }; @{ Name = $n; GB = $s; Drive = $d; Path = "$d\Games\$n"; Last = $l; Store = 'Steam' } }
    & $g 'Ratchet & Clank: Rift Apart' 58.2 'D:' 4; & $g 'Red Dead Redemption 2' 119.4 'C:' 210; & $g 'Stardew Valley' 0.7 'C:' 2; & $g 'Counter-Strike 2' 38.5 'C:' 1; & $g 'Cyberpunk 2077' 84.1 'D:' 12; & $g 'Terraria' 0.6 'C:' 400
}
function Get-ProcPath($Raw) { if ($Raw.Name -eq 'cs2') { 'C:\Games\Counter-Strike 2\cs2.exe' } else { '' } }
