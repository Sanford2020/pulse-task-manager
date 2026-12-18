# Pulse — A Power-User Windows Task Manager & System Control Center

English | [简体中文](README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-22d3ee.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0ea5e9.svg)](#quick-start)
[![Electron](https://img.shields.io/badge/Electron-45-6366f1.svg)](package.json)
[![.NET](https://img.shields.io/badge/.NET-8-512bd4.svg)](agent/PulseAgent.csproj)

**Pulse** is a modern replacement for the built-in Windows Task Manager: native kernel-level telemetry at 1 Hz, 90-second history charts, a real process tree, multi-GPU monitoring, Windows services and startup management, per-process TCP/UDP connections, process control, and a global command palette.

The UI is currently Chinese-first; every screenshot in this repository is generated from **synthetic demo data** (`--demo`) with no real hostnames, usernames, installed software or network details.

![Pulse overview](screenshots/01-overview.png)

## Highlights

- **Native telemetry agent** (`PulseAgent.exe`, self-contained .NET 8): `NtQuerySystemInformation`, PDH English counters, DXGI adapter/LUID mapping, NVML, `GetIfTable2`, `GetExtendedTcpTable` / `GetExtendedUdpTable`, native Windows SCM APIs, registry `StartupApproved` and `SHLoadIndirectString`. A full 650+ process snapshot takes roughly 50–150 ms.
- **Processes**: app / background grouping, parent-child trees, real EXE icons, sortable CPU / memory / disk / GPU / threads / user columns, virtual scrolling, rich context menu, and a details drawer (command line, version info, publisher, I/O, private bytes, priority).
- **Process control**: end task / process tree, suspend & resume, CPU priority, Efficiency Mode (EcoQoS), open file location, copy path / command line.
- **Performance**: per-core CPU load, user/kernel split, frequency & queue length, memory composition and commit charge, disk throughput, volumes, and per-adapter network throughput.
- **Services & startup**: SCM enumeration with localized descriptions, start/stop/restart and start-type changes; registry Run keys (HKCU/HKLM, 64/32-bit) and startup folders with Windows `StartupApproved` semantics.
- **Network**: process-mapped TCP (IPv4/IPv6) and UDP sockets with search, state filters and click-through to the owning process.
- **Demo mode**: `npm run demo` (or `Pulse.exe --demo`) runs the complete UI against deterministic synthetic data in an isolated profile—safe for development, screenshots and trying every view without touching the real system.
- **Local-only**: no cloud, no account, no telemetry upload; optional local JSON diagnostic report export.

## More screenshots

| CPU & per-core load | Multi-GPU |
| --- | --- |
| ![CPU performance](screenshots/02-performance-cpu.png) | ![GPU performance](screenshots/04-performance-gpu.png) |

| Process tree & details | Network connections |
| --- | --- |
| ![Processes](screenshots/07-processes.png) | ![Network](screenshots/08-network.png) |

| Startup apps | Windows services |
| --- | --- |
| ![Startup](screenshots/09-startup.png) | ![Services](screenshots/10-services.png) |

## Quick start

### Demo mode (no .NET build required)

Requires Windows x64 and Node.js 20+ (22 recommended).

```bash
npm ci
npm run demo
```

`--demo` uses synthetic data for host `AURORA-X17` and stores its profile under `%TEMP%\pulse-demo-profile`, so it can run alongside the real app.

### Build from source

Requires Node.js 20+ and the .NET 8 SDK.

```bash
npm ci
npm run build
npm run build:agent      # publishes the self-contained native agent to agent/publish
npx electron .           # real telemetry mode

# package an installer + portable exe (release/)
npm run dist
# or just the unpacked app (release/win-unpacked)
npm run pack
```

`electron-builder` reads the published agent from `agent/publish`, so run `npm run build:agent` before `npm run pack` / `npm run dist`. CI (`.github/workflows/ci.yml`) builds and uploads the unpacked app on `windows-latest`.

### Verification scripts

| Script | Purpose |
| --- | --- |
| `npm run demo:shots` | Launch in demo mode and regenerate the README screenshots in `screenshots/` |
| `node scripts/qa-electron.cjs` | Smoke-test live telemetry mode and save screenshots to `screenshots/qa/` |
| `node scripts/qa-interactions.cjs` | 29-check end-to-end interaction suite (spawns a temporary `ping.exe`) |
| `node scripts/qa-startup.cjs` | Startup toggle round-trip and clipboard check (temporarily creates and cleans a test Run value) |
| `node scripts/qa-small.cjs` | Responsive check at the 1240×780 minimum window size |
| `node scripts/qa-packaged.cjs` | Smoke-test `release/win-unpacked/Pulse.exe` |
| `node scripts/test-agent.cjs` / `test-actions.cjs` | Native-agent-only telemetry and action checks |

The scripts that touch real processes, services or the registry are intended for local verification only and are not run in CI.

## Architecture

```
Electron 45 + React 19 (renderer, custom frameless window, Canvas charts, virtual tables)
        │  contextBridge IPC (strict CSP, contextIsolation, no nodeIntegration)
electron/main.cjs (window, tray, allow-listed command routing, elevation, JSON report export)
        │  UTF-8 JSON Lines over stdio (1 s snapshots + request/response with ids)
PulseAgent.exe (C# / .NET 8 self-contained):
  NtQuerySystemInformation · PDH English counters · NVML · DXGI LUID mapping
  GetIfTable2 · GetExtendedTcpTable / GetExtendedUdpTable · SCM · StartupApproved · SHLoadIndirectString
```

- **Process CPU** is normalized by logical processor count (Task Manager convention); real `System` is included and Idle is excluded.
- **Process grouping** detaches any process with a visible window title into its own app root, preventing every explorer-launched app from collapsing into one giant tree.
- **GPU** attributes PDH `GPU Engine` instances to processes and adapters via PID + LUID; NVIDIA sensors (temperature, power, clocks, fan, VRAM) come directly from NVML in-process.
- **Elevation**: “Relaunch as administrator” waits for UAC to succeed and only then closes the old window; canceling UAC keeps the current window alive. Portable builds relaunch the original portable stub (`PORTABLE_EXECUTABLE_FILE`) instead of the temporary extracted copy.

See [CONTRIBUTING.md](CONTRIBUTING.md) and the full [Chinese README](README.md) for design-system notes, the detailed build guide and limitations.

## Known limitations

- GPU temperature, power, clocks and fan speed currently require NVIDIA NVML; AMD/Intel adapters expose PDH utilization and dedicated memory only.
- Protected system processes may not reveal command lines or owners without administrator rights.
- Startup management covers registry Run keys and startup folders, not scheduled tasks or UWP startup apps.
- Release builds are unsigned; Windows SmartScreen may warn on first launch.
- The UI strings are currently Simplified Chinese.

## License

[MIT](LICENSE) © 2026 Pulse Contributors.
