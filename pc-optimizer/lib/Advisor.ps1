# Drives, game placement, background apps and upgrade order.

# Games built around fast drives. Everything else gains little from the fastest NVMe.
$script:FastGames = 'Rift Apart|Forspoken|Cyberpunk 2077|Starfield|Horizon Forbidden West|Marvel''?s Spider-?Man|Black Myth|S\.T\.A\.L\.K\.E\.R\. 2|Microsoft Flight Simulator|Monster Hunter Wilds|Indiana Jones and the Great|DOOM: The Dark Ages|Alan Wake|Hogwarts Legacy|Star Citizen|Baldur''?s Gate 3|Diablo IV|Dragon''?s Dogma 2|The Last of Us|Marvel Rivals'
function Get-StorageReport($F) {
    $vol = @(Get-RawVolumes); $games = @(Get-RawGames); $tips = @()
    $drives = @(foreach ($v in $vol) {
        $pct = [math]::Round($v.FreeGB / [math]::Max(1, $v.SizeGB) * 100); $lvl = 'good'; $t = 'Plenty of room.'
        if ($v.Kind -eq 'Hard drive') { $t = 'Good for storage. Slow for Windows and big new games.' }
        if ($pct -lt 10 -or ($v.System -and $v.FreeGB -lt 20)) { $lvl = 'bad'; $t = 'Too full. Free up space now, because this can cause slowdowns and failed updates.' }
        elseif ($pct -lt 15) { $lvl = 'warn'; $t = 'Getting too full. Aim to keep 15 to 20% free so the drive can stay fast.' }
        elseif ($pct -lt 20) { $lvl = 'warn'; $t = 'Fine today, but do not fill it much more. Aim to keep 15 to 20% free.' }
        @{ Letter = $v.Letter; Name = "$($v.Letter) $($v.Kind)"; Disk = $v.Disk; FreeGB = $v.FreeGB; SizeGB = $v.SizeGB; Free = $pct; Used = 100 - $pct; Level = $lvl; Text = $t; System = $v.System }
    })
    $nv = @($vol | Where-Object { $_.Kind -eq 'NVMe' }).Count -gt 0
    $list = @(foreach ($g in $games) {
        $v = @($vol | Where-Object { $_.Letter -eq $g.Drive })[0]; $on = 'Unknown'; if ($v) { $on = $v.Kind }
        $need = 'any'; $why = 'Runs fine from a budget or older SSD. The fastest NVMe would save only seconds.'
        if ($g.Name -match $script:FastGames) { $need = 'fast'; $why = 'Loads a lot while you play. Keep it on your fastest SSD.' } elseif ($g.GB -le 5) { $need = 'small'; $why = 'Small game. Runs fine from any drive.' }
        $act = 'Fine where it is'; $lvl = 'good'
        if ($on -in 'Hard drive', 'USB drive' -and $need -eq 'fast') { $act = 'Move to an SSD'; $lvl = 'warn' }
        elseif ($on -in 'Hard drive', 'USB drive' -and $need -eq 'any') { $act = 'Better on an SSD'; $lvl = 'info'; $why = 'Runs from here, but loading takes much longer. Any SSD fixes that.' }
        $idle = 0; if ($g.Last) { $idle = [math]::Floor(((Get-Date) - [datetime]::ParseExact($g.Last, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)).TotalDays) }
        if ($idle -ge 90 -and $g.GB -ge 10) { $act = 'Could be uninstalled'; $lvl = 'info'; $why = "Not played for $idle days. Check that your saves are in the cloud before removing it." }
        @{ Name = $g.Name; GB = $g.GB; Drive = "$($g.Drive) $on"; Letter = $g.Drive; Need = $need; Action = $act; Why = $why; Level = $lvl; Idle = $idle }
    })
    foreach ($d in @($drives | Where-Object { $_.Level -ne 'good' })) {
        $old = @($list | Where-Object { $_.Letter -eq $d.Letter -and $_.Idle -ge 90 -and $_.GB -ge 10 }); $mv = @($list | Where-Object { $_.Letter -eq $d.Letter -and $_.Need -eq 'any' -and $_.Idle -lt 90 -and $_.GB -ge 10 })
        if ($old.Count) { $tips += "Uninstalling games you have not played in 90 days would free $([math]::Round(($old | ForEach-Object { $_.GB } | Measure-Object -Sum).Sum)) GB on $($d.Letter)" }
        elseif ($mv.Count) { $tips += "$($mv.Count) game(s) on $($d.Letter) would run well from a cheaper SSD, freeing $([math]::Round(($mv | ForEach-Object { $_.GB } | Measure-Object -Sum).Sum)) GB." }
    }
    $wrong = @($list | Where-Object { $_.Action -eq 'Move to an SSD' })
    if ($wrong.Count) { $tips += "Move to an SSD first: $(($wrong | ForEach-Object { $_.Name }) -join ', '). In Steam, right-click the game, then Properties > Installed Files > Move." }
    if ($nv -and @($list | Where-Object { $_.Need -eq 'any' }).Count -ge 3) { $tips += 'Need more room? A budget NVMe or SATA SSD is enough for most of your games. Do not pay extra for the fastest one.' }
    $rank = @{ warn = 0; info = 1; good = 2 }
    @{ Drives = $drives; Games = @($list | Sort-Object { $rank[$_.Level] }, { - $_.GB }); Tips = @($tips); Any = ($games.Count -gt 0) }
}

$script:AppInfo = [ordered]@{
    '^(chrome|msedge|firefox|opera|brave|vivaldi)$' = 'Browser. Close it while gaming to free memory.'
    '^(Discord|Slack|Teams|ms-teams)$' = 'Chat. Fine to keep. Turn off its overlay if games stutter.'
    '^(steam|steamwebhelper|EpicGamesLauncher|EpicWebHelper|EADesktop|upc|UbisoftConnect|Battle\.net|GalaxyClient|RiotClient.*)$' = 'Game store. Keep only the one your game needs.'
    '^(iCUE|Corsair.*|ArmouryCrate.*|LightingService|SignalRgb|Razer.*|lghub.*|NZXT.*|asus_framework)$' = 'Lighting or device app. Safe to close, though lights may reset.'
    '^(OneDrive|Dropbox|GoogleDriveFS|iCloud.*)$' = 'File syncing. Pause it while you play or stream.'
    '^(RTSS|MSIAfterburner|Overwolf.*|GameBar.*|NVIDIA Overlay|nvsphelper64|Medal.*|Outplayed)$' = 'Overlay or recorder. The first thing to close if games stutter.'
    '^(obs64|Streamlabs.*|XSplit.*)$' = 'Streaming. Close it when you are not live.'
    '^(wallpaper32|wallpaper64)$' = 'Moving wallpaper. Set it to pause during games.'
    '^(qbittorrent|utorrent|BitTorrent|transmission.*)$' = 'Downloads. Pause them before playing online.'
    '^(MsMpEng|NisSrv)$' = 'Windows Security. Leave it on. It settles down after a scan.'
    '^(avast.*|AVG.*|mcshield|Norton.*|NortonSecurity|bdservicehost|ekrn)$' = 'Extra antivirus. Windows has its own, so you may not need this.'
    '^(TiWorker|TrustedInstaller|MoUsoCoreWorker|wuauclt)$' = 'Windows is updating. Let it finish, then restart.'
    '^(SearchIndexer|SearchHost|SearchApp)$' = 'Windows Search. Busy only after big file changes.'
    '^(Memory Compression)$' = 'Windows squeezing memory to fit more in. Large numbers mean memory is tight.'
    '^(svchost|dwm|explorer|System|Registry|csrss|lsass|services|winlogon|RuntimeBroker|ShellExperienceHost|StartMenuExperienceHost)$' = 'Part of Windows. Leave it.'
    '^(xmrig|nbminer|t-rex|lolminer|phoenixminer|NiceHash.*)$' = 'Crypto miner. If you did not install it, run a full virus scan now.'
}
function Get-AppInfo([string]$Name) { foreach ($a in $script:AppInfo.GetEnumerator()) { if ($Name -match $a.Key) { return $a.Value } }; '' }
function Get-MemoryText([double]$Pct) {
    if ($Pct -ge 93) { 'Almost full. Games may stutter. Close something now.' } elseif ($Pct -ge 85) { 'Tight. Close your browser before playing.' } elseif ($Pct -ge 65) { 'Healthy, and normal during a game.' } else { 'Healthy. Unused memory is not extra speed, so there is no need to clean it.' }
}

function Get-Upgrades($F, $Storage, $Play) {
    # Free fixes first, then whatever removes the biggest limit for the least money.
    $o = @(); $up = { param($cost, $t, $why, $sure) @{ Cost = $cost; Title = $t; Why = $why; Sure = $sure } }
    $sysHdd = @($F.Disks | Where-Object { $_.System -and $_.Type -eq 'HDD' }).Count -gt 0
    if ($F.RamSlow) { $o += & $up 'Free' 'Turn on your memory''s full speed' "It runs at $($F.RamRunning) but you paid for $($F.RamRated). See the BIOS tab." 'Certain' }
    if (@($F.Disks | Where-Object { $_.Health -and $_.Health -notin 'Healthy', 'Unknown' }).Count) { $o += & $up 'Low cost' 'Replace the failing drive' 'Nothing else matters if your files are lost.' 'Certain' }
    if ($sysHdd) { $o += & $up 'Low cost' 'Move Windows to an SSD' 'The biggest change you will feel, every day. A budget one is fine.' 'Certain' }
    if ($F.RamGB -gt 0 -and $F.RamGB -lt 15) { $o += & $up 'Low cost' 'Go to 16 GB of memory, or 32 GB if the price is close' 'Below 16 GB, many current games stutter.' 'Certain' }
    elseif (-not $F.Laptop -and @($F.Ram).Count -eq 1) { $o += & $up 'Low cost' 'Add a matching second memory stick' 'Two sticks roughly double memory speed.' 'Certain' }
    elseif ($Play -and $Play.RamMax -ge 90) { $o += & $up 'Low cost' 'Add more memory' "It reached $($Play.RamMax)% while you played $($Play.Game)." 'Measured' }
    if (-not $sysHdd -and @($Storage.Drives | Where-Object { $_.System -and $_.Level -ne 'good' }).Count) { $o += & $up 'Low cost' 'Add a budget SSD for games' 'Your main drive is short on room. Clear old games first, since that is free.' 'Certain' }
    if ($Play -and $Play.Minutes -ge 5) {
        if ($Play.GpuHigh -ge 60) { $o += & $up 'High cost' 'Graphics card' "It was the limit $($Play.GpuHigh)% of the time in $($Play.Game). Lowering game settings helps for free." 'Measured' }
        elseif ($Play.CpuHigh -ge 40) { $o += & $up 'High cost' 'Processor' "It was very busy while the graphics card waited, $($Play.CpuHigh)% of the time in $($Play.Game)." 'Measured' }
        else { $o += & $up 'Nothing to buy' 'No part was clearly the limit' "Your graphics card had room to spare in $($Play.Game). A frame rate cap or V-Sync does this, and so can a game that uses only a few processor cores." 'Measured' }
    } else { $o += & $up 'Find out first' 'Graphics card or processor?' 'Leave this app open and play a game for at least five minutes. It will measure which one is holding you back, so you do not buy the wrong part.' 'Not measured yet' }
    if (-not $F.Laptop -and $F.Ram -and $F.RamGB -ge 15 -and $F.RamGB -lt 31) { $o += & $up 'Optional' '32 GB of memory' 'Tests show 16 GB still runs most games as fast. 32 GB helps some newer games stay smooth, and helps if you stream or keep many apps open.' 'General advice' }
    @($o)
}
function Add-PlaySample($Play, [string]$Game, $Raw, [double]$Seconds) {
    if (-not $Play -or $Play.Game -ne $Game) { $Play = @{ Game = $Game; Sec = 0.0; N = 0; HighG = 0; HighC = 0; RamMax = 0; TempMax = -1 } }
    $ram = [math]::Round(($Raw.RamTotalGB - $Raw.RamFreeGB) / $Raw.RamTotalGB * 100)
    $n = $Play.Clone(); $n.Sec += $Seconds; $n.N++; if ($Raw.Gpu -ge 95) { $n.HighG++ } elseif ($Raw.Gpu -ge 0 -and $Raw.Gpu -lt 85 -and $Raw.Cpu -ge 75) { $n.HighC++ }
    $n.RamMax = [math]::Max($n.RamMax, $ram); $n.TempMax = [math]::Max($n.TempMax, $Raw.GpuTemp)
    $n.Minutes = [math]::Floor($n.Sec / 60); $n.GpuHigh = [math]::Round($n.HighG / $n.N * 100); $n.CpuHigh = [math]::Round($n.HighC / $n.N * 100)
    $n
}
function Get-PartLinks($F) {
    $l = { param($n, $q) @{ Name = $n; Guide = 'https://www.youtube.com/results?search_query=' + [uri]::EscapeDataString("$n $q"); Web = 'https://www.google.com/search?q=' + [uri]::EscapeDataString("$n $q") } }
    if ($F.Cpu) { & $l ($F.Cpu -replace '\((R|TM)\)', '' -replace '\s+\d+-Core Processor|\s+CPU @.*$', '') 'optimal settings gaming' }
    if ($F.Dgpu) { & $l $F.Dgpu.Name 'best settings undervolt' }
    if ($F.Board -and -not $F.Laptop) { & $l "$($F.Board)" 'BIOS settings guide' } elseif ($F.Model) { & $l "$($F.Maker) $($F.Model)" 'optimize gaming' }
}
