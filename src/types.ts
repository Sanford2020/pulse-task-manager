export type ViewKey =
  | 'overview'
  | 'performance'
  | 'processes'
  | 'network'
  | 'startup'
  | 'services'
  | 'system'
  | 'settings';

export interface ProcessInfo {
  pid: number;
  ppid: number;
  name: string;
  cpu: number;
  mem: number;
  private: number;
  gpu: number;
  gpuMem: number;
  readBps: number;
  writeBps: number;
  ioRead: number;
  ioWrite: number;
  threads: number;
  handles: number;
  priority: string;
  basePriority: number;
  session: number;
  startTime: number | null;
  user: string;
  path: string;
  title: string;
  suspended: boolean;
  eco: boolean;
  status: string;
  connections: number;
}

export interface GpuDevice {
  name: string;
  vendor: string;
  util: number;
  memUsed: number;
  memTotal: number;
  source: string;
  temp?: number | null;
  power?: number | null;
  powerLimit?: number | null;
  clockCore?: number | null;
  clockMem?: number | null;
  fan?: number | null;
}

export interface GpuSnapshot {
  name: string;
  util: number;
  memUsed: number;
  memTotal: number;
  temp?: number | null;
  power?: number | null;
  powerLimit?: number | null;
  clockCore?: number | null;
  clockMem?: number | null;
  fan?: number | null;
  source: string;
  devices: GpuDevice[];
}

export interface AdapterStat {
  id: string;
  name: string;
  description: string;
  type: string;
  status: string;
  speedMbps: number;
  mac: string;
  ipv4: string;
  ipv6: string;
  isVirtual: boolean;
  up: boolean;
  rxBps: number;
  txBps: number;
  rxTotal: number;
  txTotal: number;
}

export interface SeriesMap {
  cpu: number[];
  mem: number[];
  gpu: number[];
  diskRead: number[];
  diskWrite: number[];
  diskActive: number[];
  netRx: number[];
  netTx: number[];
}

export interface Snapshot {
  ts: number;
  uptimeSec: number;
  cpu: {
    total: number;
    perCore: number[];
    freqMhz: number;
    maxFreqMhz: number;
    user: number;
    kernel: number;
    processCount: number;
    threadCount: number;
    handleCount: number;
    logicalCores: number;
    physicalCores: number;
    queue: number;
  };
  mem: {
    total: number;
    used: number;
    available: number;
    cached: number;
    committed: number;
    commitLimit: number;
    pagedPool: number;
    nonPagedPool: number;
    percent: number;
  };
  gpu: GpuSnapshot;
  disk: {
    active: number;
    readBps: number;
    writeBps: number;
    queue: number;
  };
  net: {
    rxBps: number;
    txBps: number;
    adapters: AdapterStat[];
  };
  battery: {
    present: boolean;
    percent: number | null;
    ac: boolean;
    charging: boolean;
    timeRemainingSec?: number | null;
  };
  processes: ProcessInfo[];
  system: {
    processCount: number;
    threadCount: number;
    handleCount: number;
  };
  series: SeriesMap;
}

export interface StaticInfo {
  hostname: string;
  user: string;
  isAdmin: boolean;
  appVersion: string;
  agentPid: number;
  os: {
    name: string;
    version: string;
    build: string;
    arch: string;
    installDate: string;
  };
  cpu: {
    name: string;
    manufacturer: string;
    physicalCores: number;
    logicalCores: number;
    maxSpeedMhz: number;
  };
  memoryTotal: number;
  primaryGpu: {
    name: string;
    vendor: string;
    driverVersion: string;
    vramTotal: number;
    isVirtual: boolean;
  };
  gpus: Array<{
    name: string;
    vendor: string;
    driverVersion: string;
    vramTotal: number;
    isVirtual: boolean;
  }>;
  board: { manufacturer: string; product: string; version: string };
  bios: { vendor: string; version: string; date: string };
  bootTime: number;
  networkAdapters: AdapterStat[];
  disks: Array<{
    name: string;
    label: string;
    fileSystem: string;
    total: number;
    free: number;
    used: number;
    percent: number;
    driveType: string;
  }>;
}

export interface ServiceInfo {
  name: string;
  displayName: string;
  description: string;
  status: string;
  startType: string;
  pid: number;
  canStop: boolean;
  canStart: boolean;
}

export interface StartupItem {
  id: string;
  name: string;
  valueName: string;
  command: string;
  source: string;
  scope: string;
  location: string;
  enabled: boolean;
  canToggle: boolean;
  iconTarget: string;
}

export interface ConnectionInfo {
  protocol: string;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number;
  state: string;
  pid: number;
  name: string;
}

export interface ProcessDetail {
  pid: number;
  ppid: number;
  name: string;
  path: string;
  commandLine: string;
  user: string;
  description: string;
  product: string;
  company: string;
  fileVersion: string;
  productVersion: string;
  originalName: string;
  startTime: number | null;
  threads: number;
  handles: number;
  session: number;
  basePriority: number;
  priority: string;
  privateBytes: number;
  workingSet: number;
  ioRead: number;
  ioWrite: number;
}

export interface AgentStatus {
  connected: boolean;
  error: string | null;
}

export interface WindowState {
  maximized: boolean;
  alwaysOnTop: boolean;
  autoLaunch: boolean;
  isPackaged: boolean;
}

export interface BootstrapData {
  appVersion: string;
  isPackaged: boolean;
  staticInfo: StaticInfo | null;
  snapshot: Snapshot | null;
  agent: AgentStatus;
  windowState: WindowState;
}

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

export type SortDir = 'asc' | 'desc';
