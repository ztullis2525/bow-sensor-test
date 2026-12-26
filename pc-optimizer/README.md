# PC Optimizer

A one-button tune-up for Windows 10 and 11 gaming PCs, for people who do not know computers.

## Use it

1. Unzip the whole folder somewhere permanent, such as Documents.
2. Open **Start PC Optimizer** and choose **Yes** when Windows asks.
3. Press **Start Deep Dive**.

It is not code-signed yet, so Windows may show a blue "protected your PC" warning first.

## What Deep Dive does

It makes a restore point (and stops if it cannot), then works through 19 steps and changes only what needs changing:

- **Speed:** monitor refresh rate, power plan, Game Mode, background recording, startup apps from a known list, GPU scheduling, windowed games, mouse acceleration
- **Stability:** USB, graphics-slot and network power saving, missing page file, leftover timer and server-memory tweaks
- **Upkeep:** old temporary files, SSD trim, Windows file repair (DISM and SFC), devices that are not working, non-graphics drivers from Windows Update
- **Streaming:** reads recent OBS logs and changes the encoder or bitrate mode only if frames were being lost

It also runs up to 28 checks, including a month of crash, hardware, drive and graphics-driver error records, and explains what it finds.

**What went wrong** translates 30 days of the Windows event log into the part involved, how sure the app is, how old its driver is, and what to do in order. **Drives & upgrades** covers drive space, which Steam and Epic games need a fast drive, and an upgrade order. Leave the app open during a game and it measures whether the graphics card, processor or memory is the limit.

Settings changes are re-checked and can be undone one by one or all at once.

It never disables Windows security, never changes the BIOS, and sends nothing about the PC to the authors. Links that open Google or YouTube searches contain the part name or error code, and open only when clicked.

## Known limits

- Processor temperature is not shown: reading it needs a special hardware driver.
- Graphics temperature is shown for NVIDIA cards only.
- It does not measure frame rates or change settings inside games.
- Deleted temporary files and installed drivers are not covered by Undo. Use the restore point for drivers.
- BIOS menu names are guidance by brand and can differ between models and versions.

## Develop

- Demo with a pretend PC: `powershell -ExecutionPolicy Bypass -File PCOptimizer.ps1 -Demo`
- Tests: `pwsh -File tests/logic.tests.ps1`
- `lib/Windows.ps1` holds every call that touches Windows, `Core.ps1` the fixes and undo, `Diagnose.ps1` the checks and deeper fixes, `Events.ps1` the event log translations, `Advisor.ps1` drives, games, apps and upgrades, `Bios.ps1` the guide.

## Sources behind the choices

- [Microsoft: optimize gaming performance in Windows 11](https://support.microsoft.com/topic/a255f612-2949-4373-a566-ff6f3f474613)
- [Intel: Ethernet link speed and Energy Efficient Ethernet](https://www.intel.com/content/www/us/en/support/articles/000093989/ethernet-products.html)
- [TechSpot: game loading, SATA vs. PCIe drives](https://www.techspot.com/review/2116-storage-speed-game)
- [PCWorld: PC gaming on SSDs vs. HDDs](https://www.pcworld.com/article/2612388/the-truth-about-pc-gaming-on-ssds-vs-hdds-tested.html)
- [TechSpot: how much RAM in 2026](https://www.techspot.com/review/3076-how-much-ram-do-i-need-2026/)
- [Microsoft: low memory event 2004](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-server-2008-r2-and-2008/cc774731(v=ws.10))
- [OBS: stream connection troubleshooting](https://obsproject.com/kb/stream-connection-troubleshooting)
- [Blur Busters forum: HPET on vs. off, with conflicting results](https://forums.blurbusters.com/viewtopic.php?p=93187)
- [Microsoft Q&A: MPO switch on Windows 11 24H2](https://learn.microsoft.com/en-us/answers/questions/3881462/how-can-i-disable-windows-mpo-in-2025-(24h2-window)
