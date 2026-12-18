'use strict';

/**
 * Pulse demo data source (--demo / PULSE_DEMO=1).
 * Generates deterministic, self-consistent synthetic telemetry so contributors can preview the UI
 * and capture screenshots without touching the real system or exposing personal data.
 */

const MB = 1024 * 1024;
const GB = 1024 * MB;
const HOST = 'AURORA-X17';
const USER = 'alex';
const USER_FULL = `${HOST}\\${USER}`;
const TOTAL_RAM = 64 * GB;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};
const noise = (step, seed) =>
  0.52 * Math.sin(step * 0.19 + seed) +
  0.31 * Math.sin(step * 0.43 + seed * 2.17) +
  0.17 * Math.sin(step * 0.71 + seed * 3.31);

function priorityLabel(base) {
  if (base <= 4) return '低';
  if (base <= 6) return '低于正常';
  if (base <= 8) return '正常';
  if (base <= 10) return '高于正常';
  if (base <= 13) return '高';
  return '实时';
}

function proc(override) {
  return {
    pid: 0,
    ppid: 0,
    name: '',
    title: '',
    path: '',
    user: USER_FULL,
    session: 1,
    basePriority: 8,
    mem: 24 * MB,
    cpu: 0.02,
    cpuAmp: 0.02,
    gpu: 0,
    gpuAmp: 0,
    read: 0,
    write: 0,
    threads: 8,
    handles: 120,
    minutesAgo: 30,
    ...override
  };
}

function buildProcessDefs(bootTime, now) {
  const WINDIR = 'C:\\Windows';
  const sys32 = `${WINDIR}\\System32`;
  const svchost = (pid, extra = {}) =>
    proc({
      pid, ppid: 728, name: 'svchost.exe', path: `${sys32}\\svchost.exe`, user: 'NT AUTHORITY\\SYSTEM',
      session: 0, mem: 34 * MB, cpu: 0.08, cpuAmp: 0.08, threads: 14, handles: 240, minutesAgo: 0, ...extra
    });
  const list = [
    // ---- Applications (titled roots + their children) ----
    proc({
      pid: 6024, ppid: 4120, name: 'Pulse.exe', title: 'Pulse — 系统控制中心',
      path: 'C:\\Program Files\\Pulse\\Pulse.exe', mem: 248 * MB, cpu: 0.85, cpuAmp: 0.3, gpu: 2.4, gpuAmp: 0.7,
      read: 15e3, write: 190e3, threads: 42, handles: 880, minutesAgo: 4
    }),
    proc({
      pid: 6108, ppid: 6024, name: 'PulseAgent.exe', path: 'C:\\Program Files\\Pulse\\resources\\agent\\PulseAgent.exe',
      mem: 78 * MB, cpu: 0.28, cpuAmp: 0.12, read: 4e3, write: 60e3, threads: 21, handles: 460, minutesAgo: 4
    }),
    proc({
      pid: 6116, ppid: 6024, name: 'Pulse.exe', path: 'C:\\Program Files\\Pulse\\Pulse.exe',
      mem: 126 * MB, cpu: 0.22, cpuAmp: 0.1, gpu: 1.8, gpuAmp: 0.5, threads: 12, handles: 310, minutesAgo: 4
    }),
    proc({
      pid: 6128, ppid: 6024, name: 'Pulse.exe', path: 'C:\\Program Files\\Pulse\\Pulse.exe',
      mem: 182 * MB, cpu: 0.46, cpuAmp: 0.18, gpu: 0.8, gpuAmp: 0.3, threads: 18, handles: 520, minutesAgo: 4,
      basePriority: 6
    }),

    proc({
      pid: 10420, ppid: 4120, name: 'vertex.exe', title: 'Vertex Studio — 星港场景 · 渲染预览',
      path: 'C:\\Program Files\\Vertex Studio\\vertex.exe', mem: 2860 * MB, cpu: 21.0, cpuAmp: 5.2, gpu: 26.0, gpuAmp: 5.0,
      read: 420e3, write: 180e3, threads: 64, handles: 1480, minutesAgo: 96
    }),
    proc({
      pid: 10488, ppid: 10420, name: 'vertex-worker.exe', path: 'C:\\Program Files\\Vertex Studio\\vertex-worker.exe',
      mem: 642 * MB, cpu: 6.1, cpuAmp: 1.9, gpu: 7.0, gpuAmp: 1.7, threads: 24, handles: 540, minutesAgo: 96, basePriority: 6
    }),
    proc({
      pid: 10512, ppid: 10420, name: 'vertex-shader.exe', path: 'C:\\Program Files\\Vertex Studio\\vertex-shader.exe',
      mem: 214 * MB, cpu: 1.35, cpuAmp: 0.45, gpu: 2.0, gpuAmp: 0.5, threads: 10, handles: 220, minutesAgo: 96
    }),

    proc({
      pid: 8212, ppid: 4120, name: 'nova.exe', title: 'Nova Browser — 设计系统文档 · 8 个标签页',
      path: 'C:\\Program Files\\Nova Browser\\nova.exe', mem: 985 * MB, cpu: 2.4, cpuAmp: 0.9, gpu: 3.0, gpuAmp: 0.9,
      read: 80e3, write: 260e3, threads: 58, handles: 2100, minutesAgo: 184
    }),
    ...([
      [8260, 418, 3.8, 1.4, 1.2, 0.4, 38, 940],
      [8304, 312, 2.0, 0.8, 1.0, 0.35, 26, 610],
      [8368, 268, 2.35, 0.9, 0.8, 0.3, 24, 540],
      [8412, 192, 0.62, 0.25, 0.5, 0.2, 18, 380],
      [8460, 143, 0.34, 0.15, 0.3, 0.12, 14, 300],
      [8502, 96, 0.22, 0.1, 0.2, 0.08, 12, 250],
      [8544, 72, 0.18, 0.08, 0.15, 0.06, 10, 210]
    ].map(([pid, mem, cpu, amp, gpu, gamp, threads, handles]) =>
      proc({
        pid, ppid: 8212, name: 'nova.exe', path: 'C:\\Program Files\\Nova Browser\\nova.exe',
        mem: mem * MB, cpu, cpuAmp: amp, gpu, gpuAmp: gamp, read: 6e3, write: 14e3,
        threads, handles, minutesAgo: 184, basePriority: 6
      })
    )),

    proc({
      pid: 12980, ppid: 4120, name: 'lumen.exe', title: '季度规划 — Lumen Notes',
      path: 'C:\\Users\\alex\\AppData\\Local\\Programs\\Lumen\\lumen.exe', mem: 342 * MB, cpu: 0.85, cpuAmp: 0.3, gpu: 0.6, gpuAmp: 0.2,
      read: 10e3, write: 22e3, threads: 24, handles: 620, minutesAgo: 41
    }),
    proc({
      pid: 13040, ppid: 12980, name: 'lumen-sync.exe', path: 'C:\\Users\\alex\\AppData\\Local\\Programs\\Lumen\\lumen-sync.exe',
      mem: 46 * MB, cpu: 0.18, cpuAmp: 0.1, read: 40e3, write: 60e3, threads: 8, handles: 190, minutesAgo: 41
    }),

    proc({
      pid: 14520, ppid: 4120, name: 'orbit.exe', title: 'Orbit Music — 正在播放：Midnight Drive',
      path: 'C:\\Program Files\\Orbit Music\\orbit.exe', mem: 412 * MB, cpu: 1.25, cpuAmp: 0.45, gpu: 0.9, gpuAmp: 0.3,
      read: 20e3, write: 15e3, threads: 36, handles: 840, minutesAgo: 72
    }),
    proc({
      pid: 14588, ppid: 14520, name: 'orbit-audio.exe', path: 'C:\\Program Files\\Orbit Music\\orbit-audio.exe',
      mem: 88 * MB, cpu: 0.42, cpuAmp: 0.15, threads: 10, handles: 240, minutesAgo: 72, basePriority: 10
    }),
    proc({
      pid: 14612, ppid: 14520, name: 'orbit.exe', path: 'C:\\Program Files\\Orbit Music\\orbit.exe',
      mem: 64 * MB, cpu: 0.16, cpuAmp: 0.08, threads: 9, handles: 210, minutesAgo: 72
    }),

    proc({
      pid: 15604, ppid: 4120, name: 'WindowsTerminal.exe', title: 'PowerShell — 部署脚本',
      path: 'C:\\Program Files\\Windows Terminal\\WindowsTerminal.exe', mem: 148 * MB, cpu: 0.72, cpuAmp: 0.28, gpu: 0.6, gpuAmp: 0.2,
      threads: 24, handles: 680, minutesAgo: 18
    }),
    proc({
      pid: 15680, ppid: 15604, name: 'pwsh.exe', path: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
      mem: 92 * MB, cpu: 0.55, cpuAmp: 0.25, threads: 16, handles: 440, minutesAgo: 18
    }),
    proc({
      pid: 15710, ppid: 15680, name: 'conhost.exe', path: `${sys32}\\conhost.exe`,
      mem: 12 * MB, cpu: 0.04, cpuAmp: 0.02, threads: 4, handles: 95, minutesAgo: 18
    }),

    proc({
      pid: 4120, ppid: 612, name: 'explorer.exe', title: '下载',
      path: 'C:\\Windows\\explorer.exe', mem: 312 * MB, cpu: 0.5, cpuAmp: 0.2, gpu: 0.9, gpuAmp: 0.25,
      read: 30e3, write: 45e3, threads: 118, handles: 2600, minutesAgo: 0
    }),

    // ---- Core Windows processes ----
    proc({ pid: 4, ppid: 0, name: 'System', path: '', user: '', session: 0, mem: 196 * MB, cpu: 0.32, cpuAmp: 0.15, threads: 280, handles: 4200, minutesAgo: 0 }),
    proc({ pid: 132, ppid: 4, name: 'Registry', path: '', user: '', session: 0, mem: 58 * MB, cpu: 0.04, cpuAmp: 0.02, threads: 4, handles: 120, minutesAgo: 0 }),
    proc({ pid: 180, ppid: 4, name: 'Secure System', path: '', user: '', session: 0, mem: 22 * MB, cpu: 0.01, cpuAmp: 0.01, threads: 3, handles: 60, minutesAgo: 0 }),
    proc({ pid: 2100, ppid: 4, name: 'Memory Compression', path: '', user: '', session: 0, mem: 1480 * MB, cpu: 0.3, cpuAmp: 0.15, threads: 52, handles: 820, minutesAgo: 0 }),
    proc({ pid: 380, ppid: 4, name: 'smss.exe', path: `${sys32}\\smss.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 2 * MB, cpu: 0.02, cpuAmp: 0.01, threads: 4, handles: 56, minutesAgo: 0 }),
    proc({ pid: 520, ppid: 380, name: 'csrss.exe', path: `${sys32}\\csrss.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 9 * MB, cpu: 0.09, cpuAmp: 0.04, threads: 14, handles: 520, minutesAgo: 0 }),
    proc({ pid: 612, ppid: 380, name: 'wininit.exe', path: `${sys32}\\wininit.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 11 * MB, cpu: 0.03, cpuAmp: 0.02, threads: 7, handles: 180, minutesAgo: 0 }),
    proc({ pid: 728, ppid: 612, name: 'services.exe', path: `${sys32}\\services.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 24 * MB, cpu: 0.12, cpuAmp: 0.05, threads: 18, handles: 760, minutesAgo: 0 }),
    proc({ pid: 744, ppid: 728, name: 'lsass.exe', path: `${sys32}\\lsass.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 22 * MB, cpu: 0.14, cpuAmp: 0.06, threads: 19, handles: 1250, minutesAgo: 0 }),
    proc({ pid: 1180, ppid: 612, name: 'dwm.exe', path: `${sys32}\\dwm.exe`, user: 'Window Manager\\DWM-1', session: 1, mem: 184 * MB, cpu: 0.52, cpuAmp: 0.2, gpu: 3.8, gpuAmp: 1.0, threads: 28, handles: 1300, minutesAgo: 0 }),
    proc({ pid: 1340, ppid: 612, name: 'fontdrvhost.exe', path: `${sys32}\\fontdrvhost.exe`, user: 'Window Manager\\UMFD-1', session: 1, mem: 12 * MB, cpu: 0.02, cpuAmp: 0.01, threads: 5, handles: 110, minutesAgo: 0 }),
    proc({ pid: 1368, ppid: 520, name: 'fontdrvhost.exe', path: `${sys32}\\fontdrvhost.exe`, user: 'Window Manager\\UMFD-0', session: 0, mem: 8 * MB, cpu: 0.01, cpuAmp: 0.01, threads: 5, handles: 95, minutesAgo: 0 }),
    proc({ pid: 1400, ppid: 612, name: 'winlogon.exe', path: `${sys32}\\winlogon.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 1, mem: 18 * MB, cpu: 0.02, cpuAmp: 0.01, threads: 8, handles: 250, minutesAgo: 0 }),

    svchost(1012, { cpu: 0.22, cpuAmp: 0.12, mem: 62 * MB, threads: 19, handles: 380 }),
    svchost(1156, { cpu: 0.12, cpuAmp: 0.06, mem: 44 * MB, user: 'NT AUTHORITY\\LOCAL SERVICE' }),
    svchost(1270, { cpu: 0.09, cpuAmp: 0.05, mem: 38 * MB, user: 'NT AUTHORITY\\NETWORK SERVICE' }),
    svchost(1392, { cpu: 0.16, cpuAmp: 0.08, mem: 52 * MB, threads: 16, handles: 310 }),
    svchost(1508, { cpu: 0.62, cpuAmp: 0.25, mem: 108 * MB, cpuBase: 0.62, threads: 32, handles: 520 }),
    svchost(1624, { cpu: 0.1, cpuAmp: 0.05, mem: 36 * MB, user: 'NT AUTHORITY\\LOCAL SERVICE' }),
    svchost(1740, { cpu: 0.14, cpuAmp: 0.06, mem: 42 * MB }),
    svchost(1880, { cpu: 0.08, cpuAmp: 0.04, mem: 32 * MB, user: 'NT AUTHORITY\\NETWORK SERVICE' }),
    svchost(2016, { cpu: 0.19, cpuAmp: 0.08, mem: 56 * MB }),
    svchost(2132, { cpu: 0.07, cpuAmp: 0.04, mem: 30 * MB }),
    svchost(2240, { cpu: 0.11, cpuAmp: 0.05, mem: 40 * MB, user: 'NT AUTHORITY\\LOCAL SERVICE' }),
    svchost(2350, { cpu: 0.05, cpuAmp: 0.03, mem: 27 * MB }),
    svchost(2170, { name: 'conhost.exe', path: `${sys32}\\conhost.exe`, mem: 8 * MB, cpu: 0.02, cpuAmp: 0.01, threads: 4, handles: 88 }),

    proc({ pid: 2580, ppid: 728, name: 'audiodg.exe', path: `${sys32}\\audiodg.exe`, user: 'NT AUTHORITY\\LOCAL SERVICE', session: 0, mem: 42 * MB, cpu: 0.18, cpuAmp: 0.1, threads: 9, handles: 210, minutesAgo: 0 }),
    proc({ pid: 2780, ppid: 728, name: 'spoolsv.exe', path: `${sys32}\\spoolsv.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 18 * MB, cpu: 0.05, cpuAmp: 0.03, threads: 12, handles: 260, minutesAgo: 0 }),
    proc({ pid: 2920, ppid: 728, name: 'MapsBroker.exe', path: `${sys32}\\MapsBroker.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 22 * MB, cpu: 0.03, cpuAmp: 0.02, threads: 7, handles: 140, minutesAgo: 0 }),
    proc({ pid: 2940, ppid: 728, name: 'MsMpEng.exe', path: 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.26090.5-0\\MsMpEng.exe', user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 342 * MB, cpu: 0.82, cpuAmp: 0.45, read: 210e3, write: 30e3, threads: 46, handles: 820, minutesAgo: 0 }),
    proc({ pid: 3120, ppid: 728, name: 'NVDisplay.Container.exe', path: 'C:\\Windows\\System32\\DriverStore\\FileRepository\\nvdisplay\\NVDisplay.Container.exe', user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 64 * MB, cpu: 0.12, cpuAmp: 0.06, threads: 22, handles: 480, minutesAgo: 0 }),
    proc({ pid: 3360, ppid: 728, name: 'CloudSync.exe', path: 'C:\\Program Files\\CloudSync\\CloudSync.exe', user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 286 * MB, cpu: 1.85, cpuAmp: 0.65, read: 1.6 * MB, write: 13.5 * MB, threads: 48, handles: 920, minutesAgo: 0 }),
    proc({ pid: 3600, ppid: 728, name: 'SecurityHealthService.exe', path: `${sys32}\\SecurityHealthService.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 34 * MB, cpu: 0.07, cpuAmp: 0.04, threads: 10, handles: 230, minutesAgo: 0 }),
    proc({ pid: 3640, ppid: 4120, name: 'SecurityHealthSystray.exe', path: `${sys32}\\SecurityHealthSystray.exe`, mem: 22 * MB, cpu: 0.04, cpuAmp: 0.02, threads: 8, handles: 190, minutesAgo: 6 }),
    proc({ pid: 3680, ppid: 728, name: 'SearchIndexer.exe', path: `${sys32}\\SearchIndexer.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 96 * MB, cpu: 0.65, cpuAmp: 0.3, read: 120e3, write: 50e3, threads: 32, handles: 760, minutesAgo: 0 }),
    proc({ pid: 3840, ppid: 728, name: 'WmiPrvSE.exe', path: `${sys32}\\wbem\\WmiPrvSE.exe`, user: 'NT AUTHORITY\\SYSTEM', session: 0, mem: 28 * MB, cpu: 0.24, cpuAmp: 0.12, threads: 9, handles: 320, minutesAgo: 0 }),
    proc({ pid: 3912, ppid: 728, name: 'WmiPrvSE.exe', path: `${sys32}\\wbem\\WmiPrvSE.exe`, user: 'NT AUTHORITY\\NETWORK SERVICE', session: 0, mem: 18 * MB, cpu: 0.14, cpuAmp: 0.08, threads: 8, handles: 260, minutesAgo: 0 }),
    proc({ pid: 4880, ppid: 728, name: 'ApplicationFrameHost.exe', path: `${sys32}\\ApplicationFrameHost.exe`, mem: 42 * MB, cpu: 0.05, cpuAmp: 0.03, threads: 9, handles: 260, minutesAgo: 12 }),
    proc({ pid: 5040, ppid: 4120, name: 'ShellExperienceHost.exe', path: 'C:\\Windows\\SystemApps\\ShellExperienceHost_cw5n1h2txyewy\\ShellExperienceHost.exe', mem: 76 * MB, cpu: 0.14, cpuAmp: 0.07, gpu: 0.5, gpuAmp: 0.2, threads: 24, handles: 510, minutesAgo: 0 }),
    proc({ pid: 5140, ppid: 4120, name: 'GraphicsOverlay.exe', path: 'C:\\Program Files\\GraphicsOverlay\\GraphicsOverlay.exe', mem: 86 * MB, cpu: 0.22, cpuAmp: 0.1, gpu: 1.4, gpuAmp: 0.5, threads: 14, handles: 340, minutesAgo: 0 }),
    proc({ pid: 6720, ppid: 4120, name: 'SearchHost.exe', path: 'C:\\Windows\\SystemApps\\MicrosoftWindows.Search\\SearchHost.exe', mem: 142 * MB, cpu: 0.32, cpuAmp: 0.18, threads: 28, handles: 620, minutesAgo: 0 }),
    proc({ pid: 6880, ppid: 4120, name: 'StartMenuExperienceHost.exe', path: 'C:\\Windows\\SystemApps\\MicrosoftWindows.StartMenuExperienceHost\\StartMenuExperienceHost.exe', mem: 94 * MB, cpu: 0.16, cpuAmp: 0.09, gpu: 0.4, gpuAmp: 0.15, threads: 22, handles: 480, minutesAgo: 0 }),
    proc({ pid: 7012, ppid: 4120, name: 'TextInputHost.exe', path: 'C:\\Windows\\SystemApps\\MicrosoftWindows.Client.CBS\\TextInputHost.exe', mem: 76 * MB, cpu: 0.08, cpuAmp: 0.05, threads: 16, handles: 380, minutesAgo: 0 }),
    ...[7200, 7288, 7344, 7416, 7488].map((pid, i) =>
      proc({ pid, ppid: 728, name: 'RuntimeBroker.exe', path: `${sys32}\\RuntimeBroker.exe`, mem: (28 + i * 5) * MB, cpu: 0.06 + i * 0.015, cpuAmp: 0.04, threads: 12 + i, handles: 260 + i * 20, minutesAgo: 0 })
    )
  ];

  // Background helper processes so the virtualised table shows a realistic volume of rows.
  const fillerNames = ['RuntimeBroker.exe', 'dllhost.exe', 'svchost.exe', 'SearchProtocolHost.exe', 'backgroundTaskHost.exe', 'taskhostw.exe', 'sihost.exe', 'conhost.exe'];
  for (let i = 0; i < 46; i++) {
    const name = fillerNames[i % fillerNames.length];
    const system = name === 'svchost.exe' || name === 'dllhost.exe';
    const pid = 9100 + i * 12;
    const path = name === 'dllhost.exe' ? `${sys32}\\dllhost.exe` : name === 'svchost.exe' ? `${sys32}\\svchost.exe` : `${sys32}\\${name}`;
    list.push(proc({
      pid, ppid: system ? 728 : 4120, name, path,
      user: system ? 'NT AUTHORITY\\SYSTEM' : USER_FULL,
      session: system ? 0 : 1,
      mem: (6 + ((i * 13) % 34)) * MB,
      cpu: 0.02 + ((i * 7) % 9) * 0.01,
      cpuAmp: 0.03,
      threads: 4 + (i % 9),
      handles: 60 + ((i * 17) % 120),
      minutesAgo: (i * 7) % 240
    }));
  }

  for (const d of list) {
    if (d.minutesAgo === 0) d.startTime = bootTime;
    else d.startTime = now - d.minutesAgo * 60 * 1000 - (d.pid % 50) * 1000;
  }
  return list;
}

function buildStaticInfo(bootTime) {
  const ethernet = {
    id: 'demo-ethernet', name: '以太网', description: 'ASUS ROG STRIX X870E-E 2.5GbE Ethernet',
    type: 'Ethernet', status: 'Up', speedMbps: 2500, mac: '9C:6B:00:4A:2F:18',
    ipv4: '192.168.1.42', ipv6: 'fe80::1a2b:3c4d:5e6f:7a8b', isVirtual: false, up: true,
    rxBps: 0, txBps: 0, rxTotal: 48.2 * GB, txTotal: 9.6 * GB
  };
  const vswitch = {
    id: 'demo-vswitch', name: 'vEthernet (Default Switch)', description: 'Hyper-V Virtual Ethernet Adapter',
    type: 'Ethernet', status: 'Up', speedMbps: 10000, mac: '00:15:5D:7A:3C:21',
    ipv4: '172.24.16.1', ipv6: '', isVirtual: true, up: true, rxBps: 0, txBps: 0, rxTotal: 1.2 * GB, txTotal: 1.2 * GB
  };
  return {
    hostname: HOST, user: USER, isAdmin: true, appVersion: '1.0.1', agentPid: 6108,
    os: { name: 'Windows 11 Pro', version: '24H2', build: '26100.2894', arch: 'X64', installDate: '2025-11-08' },
    cpu: { name: 'AMD Ryzen 9 9950X3D 16-Core Processor', manufacturer: 'AMD', physicalCores: 16, logicalCores: 32, maxSpeedMhz: 5700 },
    memoryTotal: TOTAL_RAM,
    primaryGpu: { name: 'NVIDIA GeForce RTX 5080', vendor: 'NVIDIA', driverVersion: '32.0.16.1088', vramTotal: 16 * GB, isVirtual: false },
    gpus: [
      { name: 'NVIDIA GeForce RTX 5080', vendor: 'NVIDIA', driverVersion: '32.0.16.1088', vramTotal: 16 * GB, isVirtual: false },
      { name: 'AMD Radeon(TM) Graphics', vendor: 'AMD', driverVersion: '31.0.24033.1003', vramTotal: 0, isVirtual: false }
    ],
    board: { manufacturer: 'ASUSTeK COMPUTER INC.', product: 'ROG STRIX X870E-E GAMING WIFI', version: 'Rev 1.xx' },
    bios: { vendor: 'American Megatrends Inc.', version: '2801', date: '2026/08/12' },
    bootTime,
    networkAdapters: [ethernet, vswitch],
    disks: [
      { name: 'C:', label: '系统', fileSystem: 'NTFS', total: 2 * 1024 * GB, free: 584 * GB, used: 1464 * GB, percent: 71.5, driveType: 'Fixed' },
      { name: 'D:', label: '资料', fileSystem: 'NTFS', total: 4 * 1024 * GB, free: 2612 * GB, used: 1484 * GB, percent: 36.2, driveType: 'Fixed' },
      { name: 'E:', label: '备份', fileSystem: 'NTFS', total: 1 * 1024 * GB, free: 846 * GB, used: 178 * GB, percent: 17.4, driveType: 'Fixed' }
    ]
  };
}

const SERVICE_DEFS = [
  { name: 'Dhcp', displayName: 'DHCP Client', description: '为此计算机注册并更新 IP 地址。如果此服务已停止，计算机将无法接收动态 IP 地址和 DNS 更新。', status: 'Running', startType: 'auto', pid: 1180, canStop: true, canStart: false },
  { name: 'Dnscache', displayName: 'DNS Client', description: 'DNS 客户端服务(dnscache)缓存域名系统(DNS)名称并注册该计算机的完整计算机名称。', status: 'Running', startType: 'auto', pid: 1260, canStop: true, canStart: false },
  { name: 'MapsBroker', displayName: 'Downloaded Maps Manager', description: 'Windows 地图服务使用的应用程序。该服务按需启动，以提供对已下载地图的访问。', status: 'Running', startType: 'autoDelayed', pid: 2920, canStop: true, canStart: false },
  { name: 'NlaSvc', displayName: 'Network Location Awareness', description: '收集并存储网络的配置信息，并在这些信息更改时通知应用程序。', status: 'Running', startType: 'auto', pid: 1392, canStop: true, canStart: false },
  { name: 'NVDisplay.ContainerLocalSystem', displayName: 'NVIDIA Display Container LS', description: 'NVIDIA Display Container 负责管理 NVIDIA 图形驱动程序的显示相关组件与服务。', status: 'Running', startType: 'auto', pid: 3120, canStop: true, canStart: false },
  { name: 'PulseTelemetry', displayName: 'Pulse Telemetry Service', description: '为 Pulse 提供原生系统遥测、进程树与资源控制的本地代理服务。', status: 'Running', startType: 'auto', pid: 6108, canStop: true, canStart: false },
  { name: 'Spooler', displayName: 'Print Spooler', description: '此服务将文件假脱机到内存中，然后将其发送到打印机以进行打印。', status: 'Running', startType: 'manual', pid: 2780, canStop: true, canStart: false },
  { name: 'WSearch', displayName: 'Windows Search', description: '为文件、电子邮件和其他内容提供内容索引、属性缓存和搜索结果。', status: 'Running', startType: 'autoDelayed', pid: 3680, canStop: true, canStart: false },
  { name: 'WinDefend', displayName: 'Microsoft Defender Antivirus Service', description: '通过持续实时保护、云保护与行为监控帮助保护计算机免受恶意软件和病毒侵害。', status: 'Running', startType: 'auto', pid: 2940, canStop: true, canStart: false },
  { name: 'wuauserv', displayName: 'Windows Update', description: '启用检测、下载和安装 Windows 及其他程序更新所需的服务。如果禁用此服务，此计算机上的用户将无法使用 Windows Update。', status: 'Running', startType: 'manual', pid: 1508, canStop: true, canStart: false },
  { name: 'wscsvc', displayName: '安全中心', description: 'WSCSVC（Windows 安全中心）服务监视并报告计算机上的安全健康设置。健康设置包括防火墙、防病毒、网络保护、账户保护与设备安全。', status: 'Running', startType: 'autoDelayed', pid: 3600, canStop: true, canStart: false },
  { name: 'Fax', displayName: 'Fax', description: '使计算机能够发送和接收传真。如果停止此服务，计算机将无法发送或接收传真。', status: 'Stopped', startType: 'manual', pid: 0, canStop: false, canStart: true },
  { name: 'MapsBroker2', displayName: 'Offline Files', description: '脱机文件服务在断开网络连接时缓存网络共享内容并提供访问。', status: 'Stopped', startType: 'disabled', pid: 0, canStop: false, canStart: true },
  { name: 'RemoteRegistry', displayName: 'Remote Registry', description: '使远程用户能够修改此计算机上的注册表设置。如果停止此服务，仅有此计算机上的用户能够修改注册表。', status: 'Stopped', startType: 'disabled', pid: 0, canStop: false, canStart: true },
  { name: 'XblAuthManager', displayName: 'Xbox Live Auth Manager', description: '提供 Xbox Live 身份验证与授权服务，用于与 Xbox Live 交互。', status: 'Stopped', startType: 'manual', pid: 0, canStop: false, canStart: true }
];

function buildStartupDefs() {
  const run = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const run32 = 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run (32 位)';
  const commonFolder = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\StartUp';
  return [
    { id: 'demo-1', name: 'CloudSync', valueName: 'CloudSync', command: '"C:\\Program Files\\CloudSync\\CloudSyncLauncher.exe" --background', source: 'registry', scope: 'machine', location: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', enabled: true, canToggle: true, iconTarget: 'C:\\Program Files\\CloudSync\\CloudSyncLauncher.exe' },
    { id: 'demo-2', name: 'Lumen Notes', valueName: 'LumenNotes', command: '"C:\\Users\\alex\\AppData\\Local\\Programs\\Lumen\\lumen.exe" --minimized', source: 'registry', scope: 'user', location: run, enabled: true, canToggle: true, iconTarget: 'C:\\Users\\alex\\AppData\\Local\\Programs\\Lumen\\lumen.exe' },
    { id: 'demo-3', name: 'Nova Browser', valueName: 'NovaBrowserAutoLaunch', command: '"C:\\Program Files\\Nova Browser\\nova.exe" --startup', source: 'registry', scope: 'user', location: run, enabled: true, canToggle: true, iconTarget: 'C:\\Program Files\\Nova Browser\\nova.exe' },
    { id: 'demo-4', name: 'Pulse', valueName: 'Pulse', command: '"C:\\Program Files\\Pulse\\Pulse.exe" --minimized', source: 'registry', scope: 'user', location: run, enabled: true, canToggle: true, iconTarget: 'C:\\Program Files\\Pulse\\Pulse.exe' },
    { id: 'demo-5', name: 'Orbit Music', valueName: 'OrbitMusic', command: '"C:\\Program Files\\Orbit Music\\orbit-launcher.exe" --autostart', source: 'registry', scope: 'user', location: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run (32 位)', enabled: false, canToggle: true, iconTarget: 'C:\\Program Files\\Orbit Music\\orbit-launcher.exe' },
    { id: 'demo-6', name: 'Screenshot Tool', valueName: 'ScreenshotTool', command: 'C:\\Users\\alex\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\ScreenshotTool.lnk', source: 'folder', scope: 'user', location: 'C:\\Users\\alex\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup', enabled: false, canToggle: true, iconTarget: 'C:\\Users\\alex\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\ScreenshotTool.lnk' },
    { id: 'demo-7', name: 'Vertex Studio Hub', valueName: 'VertexStudioHub', command: '"C:\\Program Files\\Vertex Studio\\vertex-hub.exe" --silent', source: 'registry', scope: 'machine', location: run32, enabled: false, canToggle: true, iconTarget: 'C:\\Program Files\\Vertex Studio\\vertex-hub.exe' },
    { id: 'demo-8', name: 'Workspace Updater', valueName: 'WorkspaceUpdater', command: 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\StartUp\\WorkspaceUpdater.lnk', source: 'folder', scope: 'machine', location: commonFolder, enabled: false, canToggle: true, iconTarget: `${commonFolder}\\WorkspaceUpdater.lnk` }
  ];
}

function buildConnections() {
  const p = (protocol, localAddress, localPort, remoteAddress, remotePort, state, pid, name) => ({
    protocol, localAddress, localPort, remoteAddress, remotePort, state, pid, name
  });
  return [
    p('TCP', '192.168.1.42', 52344, '203.0.113.24', 443, 'ESTABLISHED', 8260, 'nova.exe'),
    p('TCP', '192.168.1.42', 52346, '203.0.113.24', 443, 'ESTABLISHED', 8304, 'nova.exe'),
    p('TCP', '192.168.1.42', 52410, '203.0.113.61', 443, 'ESTABLISHED', 8212, 'nova.exe'),
    p('TCP', '192.168.1.42', 52412, '203.0.113.61', 443, 'ESTABLISHED', 8368, 'nova.exe'),
    p('TCP', '192.168.1.42', 52488, '198.51.100.18', 443, 'ESTABLISHED', 10420, 'vertex.exe'),
    p('TCP', '192.168.1.42', 52502, '198.51.100.77', 443, 'ESTABLISHED', 10488, 'vertex-worker.exe'),
    p('TCP', '192.168.1.42', 52520, '203.0.113.145', 443, 'ESTABLISHED', 14520, 'orbit.exe'),
    p('TCP', '192.168.1.42', 52544, '198.51.100.42', 443, 'ESTABLISHED', 13040, 'lumen-sync.exe'),
    p('TCP', '192.168.1.42', 52618, '192.0.2.15', 8443, 'ESTABLISHED', 3360, 'CloudSync.exe'),
    p('TCP', '192.168.1.42', 52622, '192.0.2.16', 8443, 'ESTABLISHED', 3360, 'CloudSync.exe'),
    p('TCP', '127.0.0.1', 60912, '127.0.0.1', 7890, 'ESTABLISHED', 15680, 'pwsh.exe'),
    p('TCP', '127.0.0.1', 60918, '127.0.0.1', 11434, 'ESTABLISHED', 15680, 'pwsh.exe'),
    p('TCP', '127.0.0.1', 62044, '127.0.0.1', 17600, 'ESTABLISHED', 6128, 'Pulse.exe'),
    p('TCP', '0.0.0.0', 135, '*', 0, 'LISTEN', 1012, 'svchost.exe'),
    p('TCP', '0.0.0.0', 445, '*', 0, 'LISTEN', 4, 'System'),
    p('TCP', '0.0.0.0', 5357, '*', 0, 'LISTEN', 1156, 'svchost.exe'),
    p('TCP', '127.0.0.1', 49664, '*', 0, 'LISTEN', 728, 'services.exe'),
    p('TCP', '127.0.0.1', 49668, '*', 0, 'LISTEN', 744, 'lsass.exe'),
    p('TCP', '127.0.0.1', 17600, '*', 0, 'LISTEN', 6108, 'PulseAgent.exe'),
    p('TCP', '127.0.0.1', 7890, '*', 0, 'LISTEN', 5140, 'GraphicsOverlay.exe'),
    p('TCP', '0.0.0.0', 7680, '*', 0, 'LISTEN', 2016, 'svchost.exe'),
    p('TCP', '192.168.1.42', 52344, '203.0.113.24', 443, 'TIME_WAIT', 0, ''),
    p('TCP', '192.168.1.42', 52362, '203.0.113.61', 443, 'TIME_WAIT', 0, ''),
    p('TCP', '192.168.1.42', 52218, '198.51.100.18', 443, 'CLOSE_WAIT', 10420, 'vertex.exe'),
    p('UDP', '0.0.0.0', 53, '*', 0, 'UDP', 1260, 'svchost.exe'),
    p('UDP', '0.0.0.0', 67, '*', 0, 'UDP', 1180, 'svchost.exe'),
    p('UDP', '192.168.1.42', 5353, '*', 0, 'UDP', 8304, 'nova.exe'),
    p('UDP', '192.168.1.42', 5355, '*', 0, 'UDP', 1156, 'svchost.exe'),
    p('UDP', '127.0.0.1', 1900, '*', 0, 'UDP', 1392, 'svchost.exe'),
    p('UDP', '0.0.0.0', 3702, '*', 0, 'UDP', 2920, 'MapsBroker.exe')
  ];
}

function createDemoAgent({ onHello, onSnapshot }) {
  const startedAt = Date.now();
  const bootTime = startedAt - (3 * 86400 + 7 * 3600 + 22 * 60) * 1000;
  const staticInfo = buildStaticInfo(bootTime);
  const defs = buildProcessDefs(bootTime, startedAt);
  const defsByPid = new Map(defs.map(d => [d.pid, d]));
  const services = SERVICE_DEFS.map(s => ({ ...s }));
  let startup = buildStartupDefs();
  const connections = buildConnections();

  const state = {
    step: 0,
    removed: new Set(),
    priority: new Map(),   // pid -> basePriority override
    suspended: new Map(),  // pid -> boolean
    eco: new Map(),        // pid -> boolean
    services,
    startup
  };

  const series = {
    cpu: [], mem: [], gpu: [], diskRead: [], diskWrite: [], diskActive: [], netRx: [], netTx: []
  };
  let lastProcesses = [];
  let lastMetrics = null;
  let timer = null;
  let demoStartup = null;

  const connCounts = () => {
    const map = new Map();
    for (const c of connections) {
      if (!c.pid) continue;
      if (c.state === 'TIME_WAIT' || c.state === 'CLOSED') continue;
      map.set(c.pid, (map.get(c.pid) || 0) + 1);
    }
    return map;
  };
  const initialConnCounts = connCounts();

  function computeProcesses(step) {
    const list = [];
    for (const d of defs) {
      if (state.removed.has(d.pid)) continue;
      const seed = (d.pid % 97) * 0.37 + 1.3;
      const cpu = clamp(d.cpu + d.cpuAmp * noise(step, seed), 0, 100);
      const gpu = clamp(d.gpu + d.gpuAmp * noise(step + 5, seed + 2.1), 0, 100);
      const mem = Math.max(0, d.mem * (1 + 0.012 * Math.sin(step * 0.07 + seed)));
      const readBps = Math.max(0, d.read * (1 + 0.55 * noise(step, seed + 7.3)));
      const writeBps = Math.max(0, d.write * (1 + 0.45 * noise(step, seed + 11.7)));
      const basePriority = state.priority.has(d.pid) ? state.priority.get(d.pid) : d.basePriority;
      const suspended = state.suspended.get(d.pid) === true;
      const eco = state.eco.get(d.pid) === true;
      const gpuMem = d.gpu > 0 ? Math.round(gpu * 28 * MB) : 0;
      list.push({
        pid: d.pid,
        ppid: d.ppid,
        name: d.name,
        cpu: round(cpu, 2),
        mem: Math.round(mem),
        private: Math.round(mem * 0.82),
        gpu: round(gpu, 2),
        gpuMem,
        readBps: Math.round(readBps),
        writeBps: Math.round(writeBps),
        ioRead: Math.round(d.ioRead || mem * 2.4 + readBps * Math.max(1, 60 + step) * 2),
        ioWrite: Math.round(d.ioWrite || mem * 0.7 + writeBps * Math.max(1, 60 + step)),
        threads: d.threads,
        handles: d.handles,
        priority: priorityLabel(basePriority),
        basePriority,
        session: d.session,
        startTime: d.startTime,
        user: d.user,
        path: d.path,
        title: d.title,
        suspended,
        eco,
        status: suspended ? 'suspended' : 'running',
        connections: initialConnCounts.get(d.pid) || 0
      });
    }
    return list;
  }

  function computeMetrics(step) {
    const processes = computeProcesses(step);
    const cpuTotal = clamp(processes.reduce((sum, p) => sum + p.cpu, 0), 0, 100);
    const cpuUser = cpuTotal * (0.63 + 0.035 * Math.sin(step * 0.21));
    const perCore = Array.from({ length: 32 }, (_, i) =>
      round(clamp(cpuTotal + 19 * Math.sin(i * 1.31 + step * 0.17) + 8 * Math.sin(i * 0.57 - step * 0.09), 0.4, 99), 1)
    );
    const freqMhz = Math.round(clamp(4380 + 260 * Math.sin(step * 0.13) + 120 * Math.sin(step * 0.41), 3700, 5600));
    const memPct = clamp(55.5 + 2.2 * Math.sin(step * 0.07 + 0.4) + 0.6 * Math.sin(step * 0.23), 46, 72);
    const memUsed = TOTAL_RAM * (memPct / 100);
    const memAvailable = TOTAL_RAM - memUsed;
    const cached = 12.6 * GB + 0.5 * GB * Math.sin(step * 0.11);
    const committed = memUsed + 11.4 * GB + 0.35 * GB * Math.sin(step * 0.09 + 1);
    const commitLimit = 96 * GB;

    const readTotal = processes.reduce((sum, p) => sum + p.readBps, 0);
    const writeTotal = processes.reduce((sum, p) => sum + p.writeBps, 0);
    const diskActive = clamp(3.5 + (writeTotal / MB) * 0.72 + (readTotal / MB) * 0.5 + 2.5 * Math.sin(step * 0.27), 1, 92);

    const netRx = Math.max(80e3, 2.05 * MB + 1.25 * MB * Math.sin(step * 0.19 + 0.8) + 0.55 * MB * Math.sin(step * 0.47));
    const netTx = Math.max(30e3, 0.46 * MB + 0.3 * MB * Math.sin(step * 0.23 + 2.1) + 0.14 * MB * Math.sin(step * 0.53));

    const gpuSum = processes.reduce((sum, p) => sum + p.gpu, 0);
    const nvUtil = clamp(gpuSum, 0, 100);
    const igpuUtil = clamp(14 + 4.5 * Math.sin(step * 0.14 + 1.2), 4, 34);
    const vramTotal = 16 * GB;
    const vramUsed = clamp(7.2 * GB + nvUtil * 43 * MB, 0, vramTotal * 0.92);
    const temp = Math.round(57 + nvUtil * 0.16 + 1.2 * Math.sin(step * 0.09));
    const power = round(72 + nvUtil * 2.35 + 6 * Math.sin(step * 0.17), 1);
    const clockCore = Math.round(2210 + nvUtil * 8.2 + 45 * Math.sin(step * 0.21));
    const clockMem = 14001 + Math.round(14 * Math.sin(step * 0.15));
    const fan = Math.round(clamp(29 + nvUtil * 0.38, 25, 78));

    const devices = [
      {
        name: 'NVIDIA GeForce RTX 5080', vendor: 'NVIDIA', util: round(nvUtil, 1),
        memUsed: Math.round(vramUsed), memTotal: vramTotal, source: 'nvml',
        temp, power, powerLimit: 360, clockCore, clockMem, fan
      },
      {
        name: 'AMD Radeon(TM) Graphics', vendor: 'AMD', util: round(igpuUtil, 1),
        memUsed: 0, memTotal: 384 * MB, source: 'pdh'
      }
    ];

    processes.sort((a, b) => b.cpu - a.cpu || b.mem - a.mem);
    lastProcesses = processes;
    lastMetrics = {
      cpuTotal, cpuUser, perCore, freqMhz, memPct, memUsed, memAvailable, cached, committed, commitLimit,
      readTotal, writeTotal, diskActive, netRx, netTx, nvUtil, igpuUtil, vramUsed, vramTotal,
      temp, power, clockCore, clockMem, fan, devices, processes
    };
    return lastMetrics;
  }

  function pushSeries(m) {
    series.cpu.push(round(m.cpuTotal, 2));
    series.mem.push(round(m.memPct, 2));
    series.gpu.push(round(m.nvUtil, 2));
    series.diskRead.push(Math.round(m.readTotal));
    series.diskWrite.push(Math.round(m.writeTotal));
    series.diskActive.push(round(m.diskActive, 2));
    series.netRx.push(Math.round(m.netRx));
    series.netTx.push(Math.round(m.netTx));
    for (const key of Object.keys(series)) {
      if (series[key].length > 90) series[key].shift();
    }
  }

  // Pre-fill 90 seconds of history so charts are immediately meaningful in demo mode.
  for (let s = -89; s <= -1; s++) {
    const m = computeMetrics(s);
    pushSeries(m);
  }
  const current = computeMetrics(0);
  pushSeries(current);

  function buildSnapshot() {
    const now = Date.now();
    const step = state.step;
    const m = computeMetrics(step);
    // computeMetrics appends mapped processes; series already includes current step (0) from init.
    const threadCount = m.processes.reduce((sum, p) => sum + p.threads, 0);
    const handleCount = m.processes.reduce((sum, p) => sum + p.handles, 0);
    const ethernet = staticInfo.networkAdapters[0];
    const vswitch = staticInfo.networkAdapters[1];
    return {
      ts: now,
      uptimeSec: Math.floor((now - bootTime) / 1000),
      cpu: {
        total: round(m.cpuTotal, 2),
        perCore: m.perCore,
        freqMhz: m.freqMhz,
        maxFreqMhz: 5700,
        user: round(m.cpuUser, 2),
        kernel: round(Math.max(0, m.cpuTotal - m.cpuUser), 2),
        processCount: m.processes.length,
        threadCount,
        handleCount,
        logicalCores: 32,
        physicalCores: 16,
        queue: round(clamp(0.3 + m.cpuTotal * 0.035 + 0.3 * Math.abs(noise(step, 3.3)), 0, 12), 1)
      },
      mem: {
        total: TOTAL_RAM,
        used: Math.round(m.memUsed),
        available: Math.round(m.memAvailable),
        cached: Math.round(m.cached),
        committed: Math.round(m.committed),
        commitLimit: m.commitLimit,
        pagedPool: Math.round(1.8 * GB),
        nonPagedPool: Math.round(2.6 * GB),
        percent: round(m.memPct, 2)
      },
      gpu: {
        name: 'NVIDIA GeForce RTX 5080',
        util: round(m.nvUtil, 2),
        memUsed: Math.round(m.vramUsed),
        memTotal: m.vramTotal,
        temp: m.temp,
        power: m.power,
        powerLimit: 360,
        clockCore: m.clockCore,
        clockMem: m.clockMem,
        fan: m.fan,
        source: 'nvml',
        devices: m.devices
      },
      disk: {
        active: round(m.diskActive, 2),
        readBps: Math.round(m.readTotal),
        writeBps: Math.round(m.writeTotal),
        queue: round(clamp(0.1 + m.diskActive * 0.03, 0, 4), 2)
      },
      net: {
        rxBps: Math.round(m.netRx),
        txBps: Math.round(m.netTx),
        adapters: [
          { ...ethernet, rxBps: Math.round(m.netRx), txBps: Math.round(m.netTx), rxTotal: Math.round(ethernet.rxTotal + step * m.netRx), txTotal: Math.round(ethernet.txTotal + step * m.netTx) },
          { ...vswitch, rxBps: 18e3, txBps: 9e3, rxTotal: Math.round(vswitch.rxTotal + step * 18e3), txTotal: Math.round(vswitch.txTotal + step * 9e3) }
        ]
      },
      battery: { present: false, percent: null, ac: true, charging: false },
      processes: m.processes,
      system: { processCount: m.processes.length, threadCount, handleCount },
      series: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, [...v]]))
    };
  }

  function processDef(pid) {
    return defsByPid.get(pid) || null;
  }

  function detailFor(pid) {
    const def = processDef(pid);
    const live = lastProcesses.find(p => p.pid === pid);
    if (!def || !live) throw new Error('进程已退出或不存在');
    const sys = live.session === 0 && /\.exe$/i.test(def.name);
    let company = 'Aurora Labs';
    let product = 'Aurora Desktop Suite';
    let description = def.name;
    let fileVersion = '3.4.2.1180';
    let commandLine = `"${def.path}"`;
    if (def.name === 'Pulse.exe') {
      company = 'Pulse Contributors';
      product = 'Pulse';
      description = 'Pulse — 系统控制中心';
      fileVersion = '1.0.1.0';
      commandLine = live.title ? '"C:\\Program Files\\Pulse\\Pulse.exe"' : '"C:\\Program Files\\Pulse\\Pulse.exe" --type=renderer --lang=zh-CN';
    } else if (def.name === 'PulseAgent.exe') {
      company = 'Pulse Contributors';
      product = 'Pulse';
      description = 'Pulse 原生遥测代理';
      fileVersion = '1.0.1.0';
      commandLine = '"C:\\Program Files\\Pulse\\resources\\agent\\PulseAgent.exe" --watch';
    } else if (def.name === 'nova.exe') {
      company = 'Nova Software';
      product = 'Nova Browser';
      description = 'Nova Browser 主程序';
      fileVersion = '128.0.6613.84';
      commandLine = live.title ? '"C:\\Program Files\\Nova Browser\\nova.exe" --profile-directory=Default' : '"C:\\Program Files\\Nova Browser\\nova.exe" --type=renderer --lang=zh-CN';
    } else if (def.name === 'vertex.exe' || def.name.startsWith('vertex-')) {
      company = 'Vertex Digital';
      product = 'Vertex Studio 2026';
      description = def.name === 'vertex.exe' ? 'Vertex Studio 场景编辑器与实时渲染器' : 'Vertex Studio 后台工作进程';
      fileVersion = '2026.2.1040.7';
      commandLine = def.name === 'vertex.exe'
        ? '"C:\\Program Files\\Vertex Studio\\vertex.exe" --project "星港场景.vscene"'
        : `"${def.path}" --parent-pid=10420`;
    } else if (def.name === 'lumen.exe' || def.name === 'lumen-sync.exe') {
      company = 'Lumen Works';
      product = 'Lumen Notes';
      description = def.name === 'lumen.exe' ? 'Lumen Notes 笔记应用' : 'Lumen Notes 云同步组件';
      fileVersion = '2.8.1.410';
      commandLine = `"${def.path}" --autostart-sync`;
    } else if (def.name === 'orbit.exe' || def.name.startsWith('orbit-')) {
      company = 'Orbit Audio';
      product = 'Orbit Music';
      description = 'Orbit Music 桌面播放器';
      fileVersion = '5.2.0.311';
      commandLine = `"${def.path}" --autostartup`;
    } else if (def.name === 'CloudSync.exe') {
      company = 'CloudSync Labs';
      product = 'CloudSync';
      description = 'CloudSync 后台同步服务';
      fileVersion = '4.1.6.220';
      commandLine = '"C:\\Program Files\\CloudSync\\CloudSync.exe" --service --profile="工作区"';
    } else if (def.name === 'PulseAgent.exe' || def.name === 'ShellExperienceHost.exe' || def.name === 'SearchHost.exe' || def.name === 'StartMenuExperienceHost.exe' || def.name === 'TextInputHost.exe') {
      company = 'Microsoft Corporation';
      product = 'Microsoft Windows Operating System';
      description = def.name;
      fileVersion = '10.0.26100.2894';
      commandLine = `"${def.path}"`;
    } else if (sys || ['svchost.exe', 'explorer.exe', 'RuntimeBroker.exe', 'dllhost.exe', 'conhost.exe', 'taskhostw.exe', 'sihost.exe', 'audiodg.exe', 'spoolsv.exe', 'SearchIndexer.exe', 'WmiPrvSE.exe', 'ApplicationFrameHost.exe', 'SecurityHealthService.exe', 'SecurityHealthSystray.exe', 'WindowsTerminal.exe', 'pwsh.exe', 'NVIDIA GeForce RTX 5080', 'NVDisplay.Container.exe', 'SearchProtocolHost.exe', 'backgroundTaskHost.exe', 'MapsBroker.exe', 'smss.exe', 'csrss.exe', 'wininit.exe', 'services.exe', 'lsass.exe', 'winlogon.exe', 'dwm.exe', 'fontdrvhost.exe'].includes(def.name)) {
      company = 'Microsoft Corporation';
      product = 'Microsoft Windows Operating System';
      description = def.name === 'svchost.exe' ? 'Host Process for Windows Services' : def.name === 'MsMpEng.exe' ? 'Microsoft Defender Antivirus Service' : def.name;
      fileVersion = '10.0.26100.2894';
      if (def.name === 'svchost.exe') commandLine = 'C:\\Windows\\system32\\svchost.exe -k netsvcs -p';
      else if (def.name === 'explorer.exe') commandLine = 'C:\\Windows\\Explorer.EXE';
      else if (def.name === 'pwsh.exe') commandLine = '"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -NoLogo';
      else commandLine = `"${def.path}"`;
    }
    if (def.name === 'System' || def.name === 'Registry' || def.name === 'Secure System' || def.name === 'Memory Compression') {
      return {
        pid, ppid: def.ppid, name: def.name, path: '', commandLine: '', user: '', description: def.name,
        product: '', company: '', fileVersion: '', productVersion: '', originalName: def.name,
        startTime: def.startTime, threads: live.threads, handles: live.handles, session: live.session,
        basePriority: live.basePriority, priority: live.priority, privateBytes: live.private, workingSet: live.mem,
        ioRead: live.ioRead, ioWrite: live.ioWrite
      };
    }
    return {
      pid, ppid: def.ppid, name: def.name, path: def.path, commandLine, user: def.user, description,
      product, company, fileVersion, productVersion: fileVersion, originalName: def.name,
      startTime: def.startTime, threads: live.threads, handles: live.handles, session: live.session,
      basePriority: live.basePriority, priority: live.priority, privateBytes: live.private, workingSet: live.mem,
      ioRead: live.ioRead, ioWrite: live.ioWrite
    };
  }

  function descendantsOf(pid) {
    const out = [];
    const queue = [pid];
    const seen = new Set([pid]);
    while (queue.length > 0) {
      const current = queue.shift();
      for (const d of defs) {
        if (d.ppid === current && !seen.has(d.pid) && !state.removed.has(d.pid)) {
          seen.add(d.pid);
          out.push(d.pid);
          queue.push(d.pid);
        }
      }
    }
    return out;
  }

  function sortableServices() {
    return [...state.services].sort((a, b) => {
      const ra = a.status === 'Running' ? 0 : 1;
      const rb = b.status === 'Running' ? 0 : 1;
      if (ra !== rb) return ra - rb;
      return a.displayName.localeCompare(b.displayName, 'en', { sensitivity: 'base' });
    }).map(s => ({ ...s }));
  }

  function emitSnapshot() {
    const snap = buildSnapshot();
    if (onSnapshot) onSnapshot(snap);
  }

  function command(action, payload = {}) {
    if (action === 'static') return Promise.resolve(staticInfo);
    if (action === 'services-list') return Promise.resolve(sortableServices());
    if (action === 'startup-list') return Promise.resolve(state.startup.map(s => ({ ...s })));
    if (action === 'connections-list') {
      return Promise.resolve(connections.map(c => ({ ...c, name: c.name || (defsByPid.get(c.pid)?.name || '') })));
    }
    if (action === 'icons') {
      const paths = Array.isArray(payload.paths) ? payload.paths : [];
      return Promise.resolve(paths.map(p => ({ path: p, icon: null })));
    }
    if (action === 'detail') return Promise.resolve(detailFor(Number(payload.pid)));
    if (action === 'kill') {
      const pid = Number(payload.pid);
      const tree = payload.tree === true;
      if (!pid || pid === 4) return Promise.reject(new Error('无法结束受保护的系统进程'));
      const targets = tree ? [pid, ...descendantsOf(pid)] : [pid];
      const killed = [];
      for (const target of targets.reverse()) {
        if (target <= 4 || state.removed.has(target) || !defsByPid.has(target)) continue;
        state.removed.add(target);
        killed.push(target);
      }
      if (killed.length === 0) return Promise.reject(new Error('进程已退出或不存在'));
      const def = defsByPid.get(pid);
      return Promise.resolve({
        message: tree ? `已结束进程树（${killed.length} 个进程）` : `已结束 ${def ? def.name : 'PID ' + pid}`,
        killed,
        errors: []
      });
    }
    if (action === 'suspend') {
      const pid = Number(payload.pid);
      if (!defsByPid.has(pid) || state.removed.has(pid)) return Promise.reject(new Error('进程已退出或不存在'));
      if (payload.resume) {
        state.suspended.set(pid, false);
        return Promise.resolve({ message: `已恢复 ${defsByPid.get(pid).name}` });
      }
      state.suspended.set(pid, true);
      emitSnapshot();
      return Promise.resolve({ message: `已挂起 ${defsByPid.get(pid).name}` });
    }
    if (action === 'priority') {
      const pid = Number(payload.pid);
      const map = { idle: 4, belowNormal: 6, normal: 8, aboveNormal: 10, high: 13, realtime: 24 };
      if (!(payload.priority in map)) return Promise.reject(new Error('不支持的优先级'));
      if (!defsByPid.has(pid) || state.removed.has(pid)) return Promise.reject(new Error('进程已退出或不存在'));
      state.priority.set(pid, map[payload.priority]);
      emitSnapshot();
      return Promise.resolve({ message: `${defsByPid.get(pid).name} 的优先级已设为「${priorityLabel(map[payload.priority])}」` });
    }
    if (action === 'efficiency') {
      const pid = Number(payload.pid);
      if (!defsByPid.has(pid) || state.removed.has(pid)) return Promise.reject(new Error('进程已退出或不存在'));
      const enabled = payload.enabled === true;
      state.eco.set(pid, enabled);
      emitSnapshot();
      return Promise.resolve({ message: enabled ? `已为 ${defsByPid.get(pid).name} 开启效率模式` : `已关闭 ${defsByPid.get(pid).name} 的效率模式` });
    }
    if (action === 'startup-toggle') {
      const item = state.startup.find(s => s.id === payload.id);
      if (!item) return Promise.reject(new Error('启动项已不存在，请刷新列表'));
      item.enabled = !item.enabled;
      return Promise.resolve(state.startup.map(s => ({ ...s })));
    }
    if (action === 'service-action') {
      const svc = state.services.find(s => s.name === payload.name);
      if (!svc) return Promise.reject(new Error('服务不存在'));
      const op = payload.op;
      if (op === 'start') {
        if (svc.status === 'Running') return Promise.resolve({ message: '服务已在运行' });
        svc.status = 'Running';
        svc.canStop = true;
        svc.canStart = false;
        svc.pid = svc.pid || 3000 + Math.floor(Math.random() * 5000);
        return Promise.resolve({ message: '服务已启动' });
      }
      if (op === 'stop') {
        if (svc.status === 'Stopped') return Promise.resolve({ message: '服务已停止' });
        if (!svc.canStop) return Promise.reject(new Error('该服务不允许停止（可能受系统保护）'));
        svc.status = 'Stopped';
        svc.canStop = false;
        svc.canStart = true;
        svc.pid = 0;
        return Promise.resolve({ message: '服务已停止' });
      }
      if (op === 'restart') {
        if (svc.status === 'Stopped') return Promise.reject(new Error('服务尚未启动'));
        svc.pid = svc.pid || 3000 + Math.floor(Math.random() * 5000);
        return Promise.resolve({ message: '服务已重新启动' });
      }
      if (op === 'startType') {
        const allowed = ['auto', 'autoDelayed', 'manual', 'disabled'];
        if (!allowed.includes(payload.startType)) return Promise.reject(new Error('不支持的启动类型'));
        svc.startType = payload.startType;
        return Promise.resolve({ message: '启动类型已更新' });
      }
      return Promise.reject(new Error('不支持的服务操作'));
    }
    return Promise.reject(new Error('未知操作: ' + action));
  }

  function start() {
    if (onHello) onHello(staticInfo);
    demoStartup = setTimeout(() => {
      emitSnapshot();
      timer = setInterval(() => {
        state.step += 1;
        const m = computeMetrics(state.step);
        pushSeries(m);
        emitSnapshot();
      }, 1000);
    }, 180);
  }

  function stop() {
    clearTimeout(demoStartup);
    clearInterval(timer);
    demoStartup = null;
    timer = null;
  }

  return { start, stop, command };
}

module.exports = { createDemoAgent };
