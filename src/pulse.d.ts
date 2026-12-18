import type { AgentStatus, BootstrapData, Snapshot, StaticInfo, WindowState } from './types';

export interface PulseBridge {
  getBootstrap: () => Promise<BootstrapData>;
  command: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  onSnapshot: (cb: (snapshot: Snapshot) => void) => () => void;
  onHello: (cb: (info: StaticInfo) => void) => () => void;
  onAgentStatus: (cb: (status: AgentStatus) => void) => () => void;
  onWindowState: (cb: (state: WindowState) => void) => () => void;
  windowMinimize: () => Promise<void>;
  windowToggleMaximize: () => Promise<WindowState>;
  windowClose: () => Promise<void>;
  windowGetState: () => Promise<WindowState>;
  setAlwaysOnTop: (value: boolean) => Promise<WindowState>;
  setAutoLaunch: (value: boolean) => Promise<WindowState>;
  relaunchAdmin: () => Promise<{ ok: boolean }>;
  showInFolder: (targetPath: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<boolean>;
  copyText: (text: string) => Promise<boolean>;
  exportReport: () => Promise<{ canceled: boolean; path?: string }>;
  quit: () => Promise<void>;
}

declare global {
  interface Window {
    pulse: PulseBridge;
  }
}

export {};
