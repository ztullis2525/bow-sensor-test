# PC Optimizer

A one-button tune-up for Windows 10 and 11 gaming PCs, for people who do not know computers.

## Use it

1. Unzip the whole folder somewhere permanent, such as Documents.
2. Open **Start PC Optimizer** and choose **Yes** when Windows asks.
3. Press **Start Deep Dive**.

It is not code-signed yet, so Windows may show a blue "protected your PC" warning first.

## What Deep Dive does

It makes a restore point (and stops if it cannot), then changes only what needs changing: monitor refresh rate, power plan, Game Mode, background recording, startup apps from a known list, old temporary files, GPU scheduling, windowed-game mode, mouse acceleration, SSD trim, and non-graphics drivers offered by Windows Update. Settings changes are re-checked and can be undone one by one or all at once.

It never disables Windows security, never changes the BIOS, and sends nothing about the PC to the authors. The manual link opens a Google search containing the motherboard model, only when clicked.

## Known limits

- Processor temperature is not shown: reading it needs a special hardware driver.
- Graphics temperature is shown for NVIDIA cards only.
- Deleted temporary files and installed drivers are not covered by Undo. Use the restore point for drivers.
- BIOS menu names are guidance by brand and can differ between models and versions.

## Develop

- Demo with a pretend PC: `powershell -ExecutionPolicy Bypass -File PCOptimizer.ps1 -Demo`
- Tests: `pwsh -File tests/logic.tests.ps1`
- `lib/Windows.ps1` holds every call that touches Windows, `Core.ps1` the fixes and undo, `Bios.ps1` the guide.
