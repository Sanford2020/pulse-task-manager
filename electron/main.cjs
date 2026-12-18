'use strict';

const { app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage, dialog, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const readline = require('readline');
const { createDemoAgent } = require('./demo.cjs');

const rootDir = path.join(__dirname, '..');
const DEMO_MODE = process.argv.includes('--demo') || process.env.PULSE_DEMO === '1';
if (DEMO_MODE) {
  // Isolated profile so demo mode can run alongside the real app and never touches its tray/lock.
  try { app.setPath('userData', path.join(app.getPath('temp'), 'pulse-demo-profile')); } catch { }
}
const ALLOWED_ACTIONS = new Set([
  'static', 'connections-list', 'services-list', 'service-action', 'startup-list', 'startup-toggle',
  'detail', 'icons', 'kill', 'suspend', 'priority', 'efficiency'
]);

let mainWindow = null;
let tray = null;
let agent = null;
let demoAgent = null;
let agentRestartTimer = null;
let quitting = false;
let staticInfo = null;
let latestSnapshot = null;
let helperSeq = 1;
let lastElevationAttempt = 0;
let elevationInFlight = false;
const pending = new Map();
let agentStatus = { connected: false, error: null };

function broadcast(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send(channel, data); } catch { }
  }
}

function agentPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'agent', 'PulseAgent.exe');
  return path.join(rootDir, 'agent', 'bin', 'Release', 'net8.0-windows', 'PulseAgent.exe');
}

function setAgentStatus(connected, error) {
  agentStatus = { connected, error: error || null };
  broadcast('pulse:agent-status', agentStatus);
}

function resolveAllPending(reason) {
  for (const [, p] of pending) {
    clearTimeout(p.timer);
    p.reject(new Error(reason));
  }
  pending.clear();
}

function handleAgentLine(line) {
  if (!line || !line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.type === 'hello') {
    staticInfo = msg.data;
    setAgentStatus(true, null);
    broadcast('pulse:hello', staticInfo);
  } else if (msg.type === 'snapshot') {
    latestSnapshot = msg.data;
    broadcast('pulse:snapshot', latestSnapshot);
    updateTrayTooltip();
  } else if (msg.type === 'response') {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error || '操作失败'));
  } else if (msg.type === 'agent-error') {
    console.error('[PulseAgent]', msg.error);
  }
}

function startDemoAgent() {
  if (quitting) return;
  if (demoAgent) {
    try { demoAgent.stop(); } catch { }
    demoAgent = null;
  }
  demoAgent = createDemoAgent({
    onHello: data => {
      staticInfo = data;
      setAgentStatus(true, null);
      broadcast('pulse:hello', staticInfo);
    },
    onSnapshot: snapshot => {
      latestSnapshot = snapshot;
      broadcast('pulse:snapshot', latestSnapshot);
      updateTrayTooltip();
    }
  });
  demoAgent.start();
}

function startAgent() {
  if (quitting) return;
  if (DEMO_MODE) {
    startDemoAgent();
    return;
  }
  if (agent) {
    try { agent.kill(); } catch { }
    agent = null;
  }
  const exe = agentPath();
  if (!fs.existsSync(exe)) {
    setAgentStatus(false, `未找到遥测代理：${exe}`);
    return;
  }
  let child;
  try {
    child = spawn(exe, ['--watch'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  } catch (err) {
    setAgentStatus(false, `遥测代理启动失败：${err.message}`);
    return;
  }
  agent = child;
  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', handleAgentLine);
  child.stderr.on('data', chunk => {
    const text = chunk.toString().trim();
    if (text) console.error('[PulseAgent]', text);
  });
  child.on('error', err => {
    setAgentStatus(false, `遥测代理启动失败：${err.message}`);
  });
  child.on('exit', (code, signal) => {
    if (agent === child) agent = null;
    resolveAllPending('遥测代理已断开，请稍后重试');
    if (quitting) return;
    setAgentStatus(false, `遥测代理已退出（${code ?? signal ?? '未知'}），正在自动重启…`);
    clearTimeout(agentRestartTimer);
    agentRestartTimer = setTimeout(() => { startAgent(); }, 1500);
  });
}

function helperCall(action, payload, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_ACTIONS.has(action)) {
      reject(new Error('不支持的操作'));
      return;
    }
    if (DEMO_MODE && demoAgent) {
      Promise.resolve()
        .then(() => demoAgent.command(action, payload || {}))
        .then(resolve, reject);
      return;
    }
    if (!agent || !agent.stdin || !agent.stdin.writable) {
      reject(new Error(agentStatus.error || '遥测代理当前不可用，请稍候重试'));
      return;
    }
    const id = String(helperSeq++);
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('操作超时，请稍后重试'));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    agent.stdin.write(JSON.stringify({ id, action, payload: payload || {} }) + '\n', err => {
      if (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(new Error('无法向遥测代理发送指令'));
      }
    });
  });
}

function getWindowState() {
  let autoLaunch = false;
  try {
    if (app.isPackaged) autoLaunch = app.getLoginItemSettings().openAtLogin;
  } catch { }
  return {
    maximized: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
    alwaysOnTop: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isAlwaysOnTop()),
    autoLaunch,
    isPackaged: app.isPackaged
  };
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function openExternalSafe(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') shell.openExternal(url);
  } catch { }
}

function createWindow() {
  const iconPath = path.join(rootDir, 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1240,
    minHeight: 780,
    frame: false,
    backgroundColor: '#070b12',
    show: false,
    title: 'Pulse',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  mainWindow.loadFile(path.join(rootDir, 'dist', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.show();
    if (process.env.PULSE_MAXIMIZE === '1') mainWindow.maximize();
  });
  mainWindow.on('maximize', () => broadcast('pulse:win-state', getWindowState()));
  mainWindow.on('unmaximize', () => broadcast('pulse:win-state', getWindowState()));
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    openExternalSafe(url);
  });
}

function createTray() {
  try {
    let image = nativeImage.createFromPath(path.join(rootDir, 'assets', 'tray.png'));
    if (image.isEmpty()) {
      const fallback = path.join(rootDir, 'assets', 'icon.png');
      image = fs.existsSync(fallback) ? nativeImage.createFromPath(fallback).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
    }
    tray = new Tray(image);
    tray.setToolTip('Pulse — 系统控制中心');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示 Pulse', click: showWindow },
      { type: 'separator' },
      {
        label: '退出 Pulse',
        click: () => {
          quitting = true;
          app.quit();
        }
      }
    ]));
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
  } catch (err) {
    console.error('tray init failed', err.message);
  }
}

function updateTrayTooltip() {
  if (!tray || !latestSnapshot) return;
  try {
    const s = latestSnapshot;
    tray.setToolTip(`Pulse · CPU ${s.cpu.total.toFixed(0)}% · 内存 ${s.mem.percent.toFixed(0)}% · GPU ${s.gpu.util.toFixed(0)}%`);
  } catch { }
}

function registerIpc() {
  ipcMain.handle('pulse:get-bootstrap', () => ({
    appVersion: app.getVersion(),
    isPackaged: app.isPackaged,
    staticInfo,
    snapshot: latestSnapshot,
    agent: agentStatus,
    windowState: getWindowState()
  }));

  ipcMain.handle('pulse:command', (_event, action, payload) => helperCall(String(action || ''), payload || {}));

  ipcMain.handle('win:minimize', () => { if (mainWindow) mainWindow.minimize(); });
  ipcMain.handle('win:toggle-maximize', () => {
    if (!mainWindow) return getWindowState();
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return getWindowState();
  });
  ipcMain.handle('win:close', () => { if (mainWindow) mainWindow.close(); });
  ipcMain.handle('win:get-state', () => getWindowState());
  ipcMain.handle('win:set-always-on-top', async (_event, enabled) => {
    if (!mainWindow) return getWindowState();
    const flag = !!enabled;
    if (flag) {
      // Windows can ignore SetWindowPos(TOPMOST) for a window that is not foreground yet.
      mainWindow.show();
      mainWindow.focus();
      for (const level of [undefined, 'floating', 'screen-saver', 'pop-up-menu', 'status', 'normal']) {
        if (level === undefined) mainWindow.setAlwaysOnTop(true);
        else mainWindow.setAlwaysOnTop(true, level);
        if (mainWindow.isAlwaysOnTop()) break;
      }
      if (!mainWindow.isAlwaysOnTop()) {
        await new Promise(resolve => setTimeout(resolve, 140));
        if (mainWindow) {
          mainWindow.setAlwaysOnTop(true);
          if (!mainWindow.isAlwaysOnTop()) mainWindow.setAlwaysOnTop(true, 'screen-saver');
        }
      }
    } else {
      mainWindow.setAlwaysOnTop(false);
    }
    return getWindowState();
  });

  ipcMain.handle('app:set-auto-launch', (_event, enabled) => {
    if (!app.isPackaged) throw new Error('开机自启仅在安装版或便携版中可用');
    app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: [] });
    return getWindowState();
  });

  ipcMain.handle('app:relaunch-admin', async () => {
    if (process.platform !== 'win32') throw new Error('仅支持 Windows');
    if (elevationInFlight) throw new Error('提权请求处理中，请在 UAC 提示中确认');
    const now = Date.now();
    if (now - lastElevationAttempt < 1500) throw new Error('提权请求处理中，请稍候');
    lastElevationAttempt = now;
    elevationInFlight = true;

    // Portable builds run from a temporary extraction folder that is deleted when this process exits.
    // Relaunch the original portable stub (via PORTABLE_EXECUTABLE_FILE) so it extracts a fresh elevated copy.
    const portableFile = process.env.PORTABLE_EXECUTABLE_FILE;
    const isPortable = app.isPackaged && !!portableFile && fs.existsSync(portableFile);
    const targetExe = isPortable ? portableFile : process.execPath;
    const args = app.isPackaged ? [] : [rootDir];
    const quotePs = value => "'" + String(value).replace(/'/g, "''") + "'";
    const argPart = args.length > 0 ? ` -ArgumentList ${quotePs(args.map(a => `"${a}"`).join(' '))}` : '';
    const script = [
      "$ErrorActionPreference = 'Stop'",
      'try {',
      `  Start-Process -FilePath ${quotePs(targetExe)}${argPart} -Verb RunAs -ErrorAction Stop | Out-Null`,
      '  exit 0',
      '} catch {',
      '  $code = 1',
      "  if ($_.Exception.NativeErrorCode -eq 1223 -or ($_.Exception.Message -match 'cancel|cancelled|canceled|取消')) { $code = 2 }",
      '  exit $code',
      '}'
    ].join('\n');

    // Let the elevated instance acquire the single-instance lock while this window stays alive
    // in case the user cancels the UAC prompt.
    try { app.releaseSingleInstanceLock(); } catch { }
    let child = null;
    try {
      const exitCode = await new Promise((resolve, reject) => {
        child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
          stdio: 'ignore',
          windowsHide: true
        });
        let settled = false;
        const finish = (callback, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          callback(value);
        };
        const timer = setTimeout(() => {
          try { if (child) child.kill(); } catch { }
          finish(reject, new Error('等待管理员授权超时，请重试'));
        }, 180000);
        child.on('error', err => finish(reject, new Error('无法启动提权助手：' + err.message)));
        child.on('exit', code => finish(resolve, code == null ? 1 : code));
      });

      if (exitCode === 0) {
        // The elevated instance has been created; release our window and hand over.
        setTimeout(() => { quitting = true; app.quit(); }, 350);
        return { ok: true };
      }

      // UAC was canceled or elevation failed: keep this instance alive and reacquire the lock.
      try { app.requestSingleInstanceLock(); } catch { }
      if (exitCode === 2) throw new Error('已取消管理员授权，Pulse 继续以当前权限运行');
      throw new Error('无法以管理员身份启动，请确认当前账户属于管理员组后重试');
    } catch (err) {
      try { app.requestSingleInstanceLock(); } catch { }
      throw err;
    } finally {
      elevationInFlight = false;
    }
  });

  ipcMain.handle('app:show-in-folder', (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !targetPath) throw new Error('路径为空');
    if (!fs.existsSync(targetPath)) throw new Error('文件或目录不存在');
    shell.showItemInFolder(targetPath);
    return true;
  });

  ipcMain.handle('app:open-external', (_event, url) => {
    openExternalSafe(String(url || ''));
    return true;
  });

  ipcMain.handle('app:copy', (_event, text) => {
    clipboard.writeText(String(text ?? ''));
    return true;
  });

  ipcMain.handle('app:export-report', async () => {
    if (!staticInfo || !latestSnapshot) throw new Error('尚未采集到完整系统数据');
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 Pulse 诊断报告',
      defaultPath: path.join(app.getPath('documents'), `Pulse-Report-${stamp}.json`),
      filters: [{ name: 'JSON 报告', extensions: ['json'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const report = {
      exportedAt: new Date().toISOString(),
      app: 'Pulse Task Manager',
      version: app.getVersion(),
      hostname: staticInfo.hostname,
      user: staticInfo.user,
      isAdmin: staticInfo.isAdmin,
      system: staticInfo,
      snapshot: latestSnapshot,
      topProcesses: (latestSnapshot.processes || []).slice(0, 40)
    };
    fs.writeFileSync(result.filePath, JSON.stringify(report, null, 2), 'utf8');
    return { canceled: false, path: result.filePath };
  });

  ipcMain.handle('app:quit', () => { quitting = true; app.quit(); });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(() => {
    app.setAppUserModelId('app.pulse.taskmanager');
    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();
    createTray();
    startAgent();
  });
}

app.on('before-quit', () => {
  quitting = true;
  clearTimeout(agentRestartTimer);
  resolveAllPending('应用正在退出');
  if (demoAgent) {
    try { demoAgent.stop(); } catch { }
    demoAgent = null;
  }
  if (agent) {
    try { agent.kill(); } catch { }
    agent = null;
  }
  if (tray) {
    try { tray.destroy(); } catch { }
    tray = null;
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
