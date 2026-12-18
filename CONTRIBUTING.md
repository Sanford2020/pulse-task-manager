# 贡献指南

感谢你愿意改进 Pulse！无论是问题反馈、文档修正、界面优化还是原生遥测能力的增强，都欢迎提交 Issue 或 Pull Request。

## 开发环境

- Windows 10（1903+）/ Windows 11 x64
- Node.js 20+（建议 22）
- .NET 8 SDK
- Git

```bash
git clone <your-fork-url>
cd pulse-task-manager
npm ci

# 不需要先编译 .NET 代理，也能用演示数据体验完整界面：
npm run demo

# 真实遥测模式：先编译原生代理
npm run build:agent
npx electron .
```

如果不需要连接真实系统，建议始终使用 `npm run demo` 进行界面开发。演示模式使用隔离的用户数据目录与合成数据，不会影响正在运行的真实 Pulse，也不会读取或修改本机进程、服务与启动项。

## 项目结构

| 路径 | 说明 |
| --- | --- |
| `agent/` | C# / .NET 8 原生遥测与控制代理（P/Invoke：`ntdll`、`kernel32`、`advapi32`、`pdh`、`dxgi`、`nvml`、`iphlpapi` 等） |
| `electron/main.cjs` | Electron 主进程：窗口、托盘、IPC 白名单、代理生命周期、提权重启、诊断报告导出 |
| `electron/demo.cjs` | 演示模式数据源（合成遥测 + 合成操作响应） |
| `electron/preload.cjs` | `contextBridge` 安全桥 |
| `src/views/` | 8 个视图（总览 / 性能 / 进程 / 网络 / 启动应用 / 服务 / 系统 / 设置） |
| `src/components/` | 图表、进程图标缓存、进程详情抽屉、通用 UI |
| `src/styles.css` | 手写设计系统，无第三方 UI / 图表库 |
| `scripts/` | 图标生成与 QA 自动化脚本 |
| `screenshots/` | README 使用的演示模式截图（合成数据，不含任何个人隐私） |

## 代码约定

- 前端使用 React 19 + TypeScript（Vite 构建）。样式集中在 `src/styles.css`，沿用现有 CSS 变量与命名方式，不要引入 UI 框架或图表库。
- 原生代理输出 **UTF-8 JSON Lines**；每次只通过标准输入接收带 `id` 的指令，并在标准输出返回 `{ type: "response", id, ok, result | error }`。不要向 stdout 打印调试日志（使用 stderr）。
- 新增代理指令时，必须同步更新 `electron/main.cjs` 的 `ALLOWED_ACTIONS` 白名单，并在前端做参数类型校验 / 错误提示。
- 涉及破坏性操作（结束进程、停止服务、修改系统启动项）时，界面必须保留确认弹窗或明确的错误反馈。
- 不要在任何用户可见文本、日志或提交中包含个人路径、用户名、主机名或真实应用清单。
- 使用 Windows 原生 API 时请保留错误处理与降级路径：例如 GPU 传感器仅在 NVML 可用时读取，其余情况回退到 PDH 指标。

## 提交 Pull Request 前

1. 运行 `npm run build` 与 `npm run build:agent`，确认没有编译错误。
2. 如果改动了界面或交互，运行演示模式截图检查：
   ```bash
   npm run demo:shots
   ```
3. 如果改动了真实遥测 / 进程 / 服务 / 启动项逻辑，按需运行：
   ```bash
   node scripts/test-agent.cjs
   node scripts/test-actions.cjs
   node scripts/qa-interactions.cjs
   node scripts/qa-startup.cjs
   ```
   注意：`qa-startup.cjs` 会临时写入并在结束时清理 `HKCU\...\Run` 下的 `PulseUiSelfTest`；`qa-interactions.cjs` 会启动并结束临时 `ping.exe` 进程。请不要在含有重要未保存工作的工作站上运行会结束真实进程的脚本，按需选择即可。
4. 更新 `README.md` / `README.en.md` 中受影响的说明或快捷键。
5. 保持提交信息简洁明确（推荐 Conventional Commits，如 `feat(processes): ...`、`fix(elevation): ...`）。

## 新增功能的思路

- 需要新的内核 / 硬件数据？优先在 `agent/` 中通过原生 API 实现，保持单次快照在几十毫秒内完成，并为不可用数据提供 `null` 与 UI 降级。
- 需要新的视图？在 `src/views/` 中新增组件，并在 `src/App.tsx` 的 `VIEW_ORDER`、`VIEW_META`、`Sidebar` 与主区域渲染中接线。
- 演示模式需要保持覆盖所有视图：新增视图时请同时在 `electron/demo.cjs` 中补充合成数据，使 `npm run demo` 与截图脚本始终可用。

## 报告问题

提交 Issue 时请附上：

- Windows 版本与内部版本号（`winver`）
- Pulse 版本与运行方式（安装版 / 便携版 / 源码运行）
- 复现步骤与预期结果
- 相关错误提示；**请先删除其中的主机名、用户名、路径等个人信息**

安全问题请避免公开披露可利用细节，先通过仓库维护者提供的私密渠道联系。

## 许可

提交贡献即表示你同意以 [MIT License](LICENSE) 授权你的贡献。
