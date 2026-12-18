# Pulse — 极客级 Windows 任务管理器与系统控制中心

简体中文 | [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-22d3ee.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0ea5e9.svg)](#立即体验)
[![Electron](https://img.shields.io/badge/Electron-45-6366f1.svg)](package.json)
[![.NET](https://img.shields.io/badge/.NET-8-512bd4.svg)](agent/PulseAgent.csproj)

Windows 自带的任务管理器太简陋？**Pulse** 是一个面向 Windows 10 / 11 的现代化任务管理器替代品：原生内核级遥测、每秒刷新、90 秒历史趋势、真正的进程树、GPU 与多显卡监控、Windows 服务与启动项管理、进程级网络连接、进程控制，以及一个全局命令面板。

![Pulse 系统总览](screenshots/01-overview.png)

> 仓库中的截图全部由**演示模式**（`--demo`）的合成数据生成，不包含任何真实主机名、用户名、已安装软件清单或网络信息。

## 为什么是 Pulse

- **原生遥测引擎，不是轮询命令行**：内置自包含 C# 代理（`PulseAgent.exe`）直接调用 `NtQuerySystemInformation`、PDH 性能计数器、DXGI、NVML、`GetIfTable2`、`GetExtendedTcpTable` / `GetExtendedUdpTable` 与 Windows SCM。650+ 进程的完整快照约 50–150ms，每秒刷新一次。
- **真正可下钻的进程管理**：应用 / 后台进程分组、父子进程树、真实 EXE 图标、CPU / 内存 / 磁盘 / GPU / 线程 / 用户排序、虚拟滚动、右键快捷操作、进程详情抽屉（命令行、版本信息、发行商、I/O、私有内存、优先级）。
- **完整的进程控制**：结束任务、结束进程树、挂起 / 恢复（`NtSuspendProcess` / `NtResumeProcess`）、设置 CPU 优先级、开启 / 关闭效率模式（EcoQoS）、打开文件位置、复制路径 / 命令行。
- **多 GPU 感知**：通过 DXGI 把 PDH 的 LUID 映射到真实适配器，同时区分核显与独显；NVIDIA 显卡通过 NVML 直接读取利用率、显存、温度、功耗、核心/显存频率与风扇转速（无需子进程）。
- **性能监视**：CPU 每逻辑核心利用率、用户/内核占比、实时频率与调度队列；内存构成与提交电荷；磁盘读写吞吐与活动时间；存储卷容量；多网卡实时吞吐与累计流量。
- **Windows 服务管理**：枚举 400+ 服务，查看状态、PID、启动类型与本地化描述（`SHLoadIndirectString`），支持启动 / 停止 / 重启与修改启动类型（自动、延迟自动、手动、禁用）。
- **启动项管理**：读取 `HKCU/HKLM` 64/32 位 Run 项与用户 / 公共启动文件夹，遵循 Windows `StartupApproved` 机制启停启动项。
- **进程级网络连接**：TCP（IPv4/IPv6）与 UDP 列表，映射 PID → 进程，支持搜索、状态筛选，按 2 秒刷新，点击连接可跳转到所属进程。
- **智能洞察**：自动识别高 CPU / 内存占用者、磁盘 I/O 焦点、GPU 温度与电池电量等信号，并可直接跳转到对应进程或页面。
- **全局命令面板**：`Ctrl+K` 搜索视图、操作与进程，`Enter` 直达；`Ctrl+1…8` 快速切换视图。
- **演示模式**：`npm run demo` 或 `Pulse.exe --demo`，使用合成数据与独立配置目录，不触碰真实系统，可安全体验所有视图与交互。
- **100% 本地**：无云端、无遥测上报、无账户系统；仅在需要时导出 JSON 诊断报告到本地。

## 截图

| 性能监视 · CPU 与每核心 | 性能监视 · 多 GPU |
| --- | --- |
| ![性能 CPU](screenshots/02-performance-cpu.png) | ![性能 GPU](screenshots/04-performance-gpu.png) |

| 进程树与详情抽屉 | 进程级网络连接 |
| --- | --- |
| ![进程管理](screenshots/07-processes.png) | ![网络连接](screenshots/08-network.png) |

| 启动项管理 | Windows 服务 |
| --- | --- |
| ![启动项](screenshots/09-startup.png) | ![Windows 服务](screenshots/10-services.png) |

| 系统信息 | 命令面板 |
| --- | --- |
| ![系统信息](screenshots/11-system.png) | ![命令面板](screenshots/13-palette.png) |

更多截图见 [`screenshots/`](screenshots/)。

## 立即体验

### 方式一：下载发布包

在 GitHub Releases 页面下载最新构建：

- **便携版** `Pulse-Portable-<version>.exe`：单文件，双击即用，不写安装目录
- **安装版** `Pulse-<version>-x64.exe`：中文安装向导，可选安装目录，创建开始菜单 / 桌面快捷方式
- **免安装目录** `Pulse-win-unpacked.zip`（如由 CI 上传）：解压后运行 `Pulse.exe`

系统要求：Windows 10（1903+）/ Windows 11 x64。无需安装 .NET、Node.js 或任何驱动，遥测引擎与 Electron 运行时均已打包。

> 当前构建未配置商业代码签名证书，首次运行时 Windows SmartScreen 可能提示“未知发布者”，选择“更多信息 → 仍要运行”即可。

### 方式二：从源码运行演示模式（无需编译 .NET）

```bash
npm ci
npm run demo
```

演示模式会使用 `AURORA-X17` 的合成硬件与进程数据启动完整界面，并在 `%TEMP%\pulse-demo-profile` 使用隔离配置目录，不会影响正在运行的真实 Pulse，也不会读取或修改真实进程 / 服务 / 启动项。它也支持通过命令行直接体验打包后的版本：

```bash
Pulse.exe --demo
```

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + K` | 打开 / 关闭命令面板（可搜索视图、操作与进程） |
| `Ctrl + F` | 在进程页聚焦搜索框 |
| `Ctrl + 1` … `Ctrl + 8` | 依次切换：总览 / 性能 / 进程 / 网络 / 启动应用 / 服务 / 系统 / 设置 |
| `Esc` | 关闭弹窗、命令面板、右键菜单或清空进程搜索 |
| 右键进程行 | 结束任务、结束进程树、挂起/恢复、效率模式、打开位置、复制信息 |

## 权限说明

Pulse 在标准权限下即可查看全部遥测数据，并可控制当前用户自己的应用进程（结束、挂起、优先级、效率模式）。

以下操作受 Windows 保护机制约束，需要管理员权限：

- 启动 / 停止 / 重启系统服务，或修改服务启动类型
- 禁用 / 启用系统级（`HKLM` / 公共启动文件夹）启动项
- 管理受保护的系统进程（如 `MsMpEng.exe` 等）的路径、命令行或控制操作

界面会在侧栏、启动应用、服务、系统信息与设置页提示当前权限，并提供一键「以管理员身份重启」（触发 Windows UAC）。Pulse 不保存、不绕过任何凭据。

提权重启流程会在 UAC 授权成功后才退出旧窗口；如果取消 UAC，旧窗口会保持运行并提示「已取消管理员授权」。便携版会通过构建器注入的 `PORTABLE_EXECUTABLE_FILE` 重新启动原始便携 stub，避免临时解包目录被清理后无法重启的问题。

## 技术架构

```
┌────────────────────────────── Pulse.exe (Electron 45 · React 19) ─────────────────────────────┐
│  前端界面：总览 / 性能 / 进程 / 网络 / 启动项 / 服务 / 系统 / 设置 / 命令面板               │
│  Canvas 实时图表 · 虚拟滚动 · Context Isolation 预加载桥 · 自定义无边框窗口 · 托盘        │
└───────────────────────────────────────▲──────────────────────────────────────────────────────┘
                                        │ IPC (contextBridge + invoke / events)
┌───────────────────────────────────────┴──────────────────────────────────────────────────────┐
│ electron/main.cjs：单实例、托盘、窗口控制、命令路由、白名单校验、诊断报告导出、演示模式   │
└───────────────────────────────────────▲──────────────────────────────────────────────────────┘
                                        │ JSON Lines over stdio（1 秒快照 + 请求/响应）
┌───────────────────────────────────────┴──────────────────────────────────────────────────────┐
│ PulseAgent.exe（C# / .NET 8，自包含单文件，无外部依赖）                                    │
│  NtQuerySystemInformation · PDH 英文计数器 · NVML · DXGI LUID 映射 · GetIfTable2            │
│  GetExtendedTcpTable/UdpTable · SCM 原生 API · 注册表 StartupApproved · SHLoadIndirectString │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

目录结构：

```
pulse-task-manager/
├─ agent/                    # C# 原生遥测与控制代理
│  ├─ Agent.cs               # 快照编排、CPU/内存/GPU/网络/电池、进程控制
│  ├─ ProcessCollector.cs    # NtQuerySystemInformation 进程采集、窗口标题、元数据缓存
│  ├─ ServicesManager.cs     # SCM 原生服务枚举/控制 + 本地化描述解析
│  ├─ StartupManager.cs      # Run 项与启动文件夹 + StartupApproved
│  ├─ ConnectionsCollector.cs# TCP/UDP 连接表（含 IPv6）
│  ├─ GpuMonitor.cs          # NVML 传感器
│  ├─ DxgiProbe.cs           # DXGI 适配器与 LUID 映射
│  ├─ PdhCollector.cs        # 英文 PDH 计数器（磁盘、GPU 引擎）
│  ├─ NetworkCollector.cs    # GetIfTable2 网卡吞吐
│  ├─ IconProvider.cs        # 进程图标提取与缓存
│  └─ Native.cs / Program.cs # P/Invoke 声明与 JSON Lines 协议入口
├─ electron/                 # Electron 主进程与 preload 安全桥
│  ├─ main.cjs               # 窗口、托盘、IPC、提权、演示模式接线
│  ├─ preload.cjs            # contextBridge API
│  └─ demo.cjs               # 合成遥测数据源（演示模式）
├─ src/                      # React 19 + TypeScript 前端
│  ├─ views/                 # 8 个视图
│  ├─ components/            # 图表、进程图标缓存、详情抽屉、通用 UI
│  └─ styles.css             # 设计系统（黑曜石玻璃 + 极光强调色）
├─ scripts/                  # 图标生成与 QA 自动化脚本
├─ screenshots/              # 演示模式生成的 README 截图
├─ assets/ build/ public/    # 图标资源
├─ .github/workflows/ci.yml  # Windows 构建 CI
├─ LICENSE                   # MIT
└─ CONTRIBUTING.md           # 贡献指南
```

### 关键实现细节

- **每秒快照**：`PulseAgent.exe --watch` 以 UTF-8 JSON Lines 输出 `hello` 与 `snapshot`；主进程通过 stdin 发送白名单指令（`kill` / `suspend` / `priority` / `efficiency` / `services-list` / `service-action` / `startup-list` / `startup-toggle` / `connections-list` / `detail` / `icons`），请求与响应按 `id` 关联。
- **进程 CPU**：使用 `NtQuerySystemInformation(SystemProcessInformation)` 读取每个进程的 Kernel/User 时间增量，按逻辑处理器数归一化（与 Windows 任务管理器口径一致），包含真实的 `System` 进程并排除 Idle 进程。
- **进程树与应用分组**：基于父 PID + 启动时间校验父子关系；带可见顶层窗口标题的进程作为独立“应用”根节点（避免 explorer 启动的应用全部挂在一个巨型树下），其余归入后台进程。
- **GPU**：PDH `GPU Engine(*)` 的实例名包含 `pid` 与 LUID；通过 DXGI `EnumAdapters1` 获取真实适配器名称与 LUID，从而按适配器聚合利用率并归属到进程；NVML 直接读取 NVIDIA 传感器。
- **图标**：`Icon.ExtractAssociatedIcon` 提取并缓存为 32×32 PNG，前端批量按需请求（每批最多 64 个），失败时回退到彩色首字母图块。
- **安全**：渲染进程 `contextIsolation: true`、`nodeIntegration: false`、严格 CSP；不加载远程内容；主进程只允许白名单动作并校验参数类型。所有用户输入都不会进入任何 shell 命令。
- **演示模式**：`electron/demo.cjs` 同时模拟快照、详情、服务、启动项、连接与进程操作，使用独立的 `userData` 目录和单实例锁，可以和真实 Pulse 同时运行。

## 从源码构建

环境要求：Windows x64、Node.js 20+（建议 22）、.NET 8 SDK。

```bash
git clone <your-fork-url>
cd pulse-task-manager
npm ci

# 1) 仅体验界面（合成数据，无需 .NET 代理）
npm run demo

# 2) 构建前端
npm run build

# 3) 发布原生代理（自包含单文件，约 67 MB）
npm run build:agent

# 4) 真实遥测模式启动（使用 agent/bin 下的调试代理）
npx electron .

# 5) 生成安装版 + 便携版
npm run dist
# 若下载 electron-builder 二进制较慢，可指定镜像：
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ npm run dist
# 或仅生成免安装目录（release/win-unpacked）：
npm run pack
```

> 提示：`agent/publish` 必须先存在，`electron-builder` 会把它作为 `resources/agent/PulseAgent.exe` 打入安装包。`npm run pack` / `npm run dist` 默认读取 `agent/publish`，不会自动发布代理。GitHub Actions 的 `CI` 工作流（`.github/workflows/ci.yml`）会在 `windows-latest` 上执行构建并上传免安装产物。

### 自动化验证脚本

以下脚本在本地用于回归验证；生成的验证截图会写入 `screenshots/qa/`（已 gitignore，不会提交）。

| 脚本 | 用途 |
| --- | --- |
| `npm run demo:shots` | 以演示模式启动并重新生成 `screenshots/` 下的 README 截图 |
| `node scripts/qa-demo-shots.cjs` | 仅执行演示模式截图（需先 `npm run build`） |
| `node scripts/qa-electron.cjs` | 真实遥测模式启动并截取所有视图到 `screenshots/qa/` |
| `node scripts/qa-interactions.cjs` | 端到端交互测试：搜索、挂起/恢复、效率模式、优先级、结束进程、右键菜单、命令面板、置顶、服务确认框（29 项断言） |
| `node scripts/qa-startup.cjs` | 启动项开关往返测试（临时写入并在结束后清理 `HKCU\...\Run` 下的 `PulseUiSelfTest`）与剪贴板复制 |
| `node scripts/qa-small.cjs` | 1240×780 最小窗口尺寸响应式检查 |
| `node scripts/qa-packaged.cjs` | 针对 `release/win-unpacked/Pulse.exe` 的打包后冒烟测试 |
| `node scripts/test-agent.cjs` / `test-actions.cjs` | 仅针对原生代理的采样与动作测试（需先 `npm run build:agent`） |
| `powershell -File scripts/make-icon.ps1` | 重新生成应用与托盘图标 |

> `qa-interactions.cjs` 与 `test-actions.cjs` 会临时启动并结束测试用 `ping.exe` 进程；`qa-startup.cjs` 会临时写入并清理一个启动项注册表值。它们仅用于本机验证，请按需运行。CI 目前只执行构建，不运行这些会修改本机状态的脚本。

## 设计说明

- 深色“黑曜石 + 极光”配色：青 / 紫 / 琥珀 / 翠绿 / 玫红作为语义色；标题与数字使用 Windows 内置的 **Bahnschrift**，正文使用 **Segoe UI Variable / Microsoft YaHei UI**，命令行使用 **Cascadia Mono**。无需联网加载字体。
- 所有卡片、按钮、图表与动效均为手写 CSS/SVG/Canvas，无第三方 UI 框架与图表库，体积小、启动快。
- 侧栏窄屏（< 1390px）时进程 / 服务详情抽屉自动改为浮层，保证 1240px 最小宽度下仍可完整操作。

## 已知限制

- GPU 温度、功耗、核心/显存频率、风扇转速目前依赖 NVIDIA NVML；AMD / Intel 显卡仅显示 PDH 引擎利用率与专用显存。集成显卡通常使用共享系统内存，界面会显示「共享系统内存」或标注「独显显存」。
- 受保护系统进程在标准权限下可能无法读取命令行、路径与归属用户；以管理员身份运行即可读取更多信息。
- 启动应用视图覆盖注册表 Run 项（HKCU/HKLM，64/32 位）与用户 / 公共启动文件夹；计划任务、UWP 启动应用不在当前范围内。
- 修改服务启动类型、启停系统服务与修改系统级启动项均受 Windows 权限与依赖关系约束，最终结果以 SCM / 系统实际状态为准。
- 未配置代码签名证书；`npm run dist` 生成的安装包与可执行文件为未签名构建。
- 实时优先级（Realtime）在部分系统上需要额外权限，设置失败时会在界面给出明确错误提示。

## 参与贡献

欢迎提交 Issue 与 Pull Request！开始之前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。涉及界面改动的 PR 建议附上 `npm run demo:shots` 生成的截图。

## 开源许可

本项目基于 [MIT License](LICENSE) 开源。

界面设计参考了 [System Informer](https://systeminformer.com)、Microsoft Sysinternals Process Explorer 与 GNOME Mission Center 等优秀工具的产品思路，但代码、设计与实现均为独立原创。
