import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Command,
  CornerDownLeft,
  FileJson,
  LayoutDashboard,
  ListTree,
  Monitor,
  Network,
  Rocket,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  X
} from 'lucide-react';
import iconUrl from './assets/icon.png';
import type {
  AgentStatus,
  BootstrapData,
  Snapshot,
  StaticInfo,
  ToastItem,
  ViewKey,
  WindowState
} from './types';
import { Titlebar } from './components/Titlebar';
import { Sidebar } from './components/Sidebar';
import { ProcIcon } from './components/ProcessIcon';
import { ToastStack } from './components/ui';
import { Overview } from './views/Overview';
import { Performance } from './views/Performance';
import type { PerfTab } from './views/Performance';
import { Processes } from './views/Processes';
import { Network as NetworkView } from './views/Network';
import { Startup } from './views/Startup';
import { Services } from './views/Services';
import { System } from './views/System';
import { Settings } from './views/Settings';
import { displayName, formatNum } from './utils/format';

const VIEW_ORDER: ViewKey[] = ['overview', 'performance', 'processes', 'network', 'startup', 'services', 'system', 'settings'];
const VIEW_META: Record<ViewKey, { label: string; en: string; icon: React.ReactNode }> = {
  overview: { label: '系统总览', en: 'Overview', icon: <LayoutDashboard size={16} /> },
  performance: { label: '性能监视', en: 'Performance', icon: <Activity size={16} /> },
  processes: { label: '进程管理', en: 'Processes', icon: <ListTree size={16} /> },
  network: { label: '网络连接', en: 'Network', icon: <Network size={16} /> },
  startup: { label: '启动应用', en: 'Startup', icon: <Rocket size={16} /> },
  services: { label: 'Windows 服务', en: 'Services', icon: <Server size={16} /> },
  system: { label: '系统信息', en: 'System', icon: <Monitor size={16} /> },
  settings: { label: '设置', en: 'Settings', icon: <Settings2 size={16} /> }
};
const FIXED_VIEWS = new Set<ViewKey>(['processes', 'services', 'network']);

function cleanError(err: unknown): string {
  let raw = err instanceof Error ? err.message : String(err ?? '未知错误');
  raw = raw.replace(/^Error invoking remote method '[^']+':\s*/i, '');
  while (/^Error:\s*/i.test(raw)) raw = raw.replace(/^Error:\s*/i, '');
  return raw.trim() || '操作失败';
}

function SplashScreen({ error }: { error: string | null }) {
  return (
    <div className="splash">
      <div className="splash-orb splash-orb-a" />
      <div className="splash-orb splash-orb-b" />
      <div className="splash-content">
        <div className="splash-logo-wrap">
          <img src={iconUrl} alt="" className="splash-logo" draggable={false} />
          <div className="splash-logo-ring" />
        </div>
        <div className="splash-brand">PULSE</div>
        <div className="splash-sub">SYSTEM CONTROL CENTER</div>
        {error ? (
          <>
            <div className="splash-error">
              <strong>无法连接遥测服务</strong>
              <span>{error}</span>
            </div>
            <button type="button" className="btn btn-primary splash-retry" onClick={() => window.location.reload()}>
              重新加载
            </button>
          </>
        ) : (
          <>
            <div className="splash-loader"><span /><span /><span /></div>
            <div className="splash-status">正在装载原生遥测引擎 · 读取处理器拓扑与硬件计数器…</div>
          </>
        )}
      </div>
      <div className="splash-foot">原生 Windows 遥测 · 1 秒采样 · 100% 本地运行</div>
    </div>
  );
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sub?: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

function CommandPalette({
  open,
  onClose,
  snapshot,
  staticInfo,
  onNavigate,
  onOpenProcess,
  onExportReport,
  onRelaunchAdmin
}: {
  open: boolean;
  onClose: () => void;
  snapshot: Snapshot;
  staticInfo: StaticInfo;
  onNavigate: (view: ViewKey) => void;
  onOpenProcess: (pid: number) => void;
  onExportReport: () => void;
  onRelaunchAdmin: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];
    const q = query.trim().toLowerCase();
    const navItems: PaletteItem[] = VIEW_ORDER.map(key => ({
      id: `nav-${key}`,
      group: '导航',
      label: VIEW_META[key].label,
      sub: VIEW_META[key].en,
      icon: VIEW_META[key].icon,
      run: () => onNavigate(key)
    }));
    const actionItems: PaletteItem[] = [
      { id: 'act-export', group: '快捷操作', label: '导出诊断报告', sub: '保存 JSON 系统快照', icon: <FileJson size={16} />, run: onExportReport }
    ];
    if (!staticInfo.isAdmin) {
      actionItems.push({
        id: 'act-elevate',
        group: '快捷操作',
        label: '以管理员身份重启',
        sub: '解锁服务、系统级启动项等操作',
        icon: <ShieldCheck size={16} />,
        run: onRelaunchAdmin
      });
    }

    if (!q) {
      list.push(...navItems, ...actionItems);
      return list;
    }

    const navMatches = navItems.filter(n => `${n.label} ${n.sub ?? ''}`.toLowerCase().includes(q));
    const actionMatches = actionItems.filter(a => `${a.label} ${a.sub ?? ''}`.toLowerCase().includes(q));
    const procMatches = [...snapshot.processes]
      .sort((a, b) => b.cpu - a.cpu)
      .filter(p => `${p.name} ${p.title} ${p.pid} PID ${p.user}`.toLowerCase().includes(q))
      .slice(0, 7)
      .map<PaletteItem>(p => ({
        id: `proc-${p.pid}-${p.startTime ?? 0}`,
        group: '进程',
        label: displayName(p.name),
        sub: `PID ${p.pid}${p.title ? ` · ${p.title}` : p.user ? ` · ${p.user}` : ''}`,
        hint: `${p.cpu.toFixed(1)}% CPU`,
        icon: <ProcIcon name={p.name} path={p.path} size={24} />,
        run: () => onOpenProcess(p.pid)
      }));
    list.push(...navMatches, ...actionMatches, ...procMatches);
    return list;
  }, [query, snapshot.processes, staticInfo.isAdmin, onNavigate, onOpenProcess, onExportReport, onRelaunchAdmin]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const runItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    window.setTimeout(() => item.run(), 0);
  };

  const grouped: Array<{ group: string; entries: Array<{ item: PaletteItem; index: number }> }> = [];
  items.forEach((item, index) => {
    const last = grouped[grouped.length - 1];
    if (last && last.group === item.group) last.entries.push({ item, index });
    else grouped.push({ group: item.group, entries: [{ item, index }] });
  });

  return createPortal(
    <div className="palette-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="命令面板">
        <div className="palette-input-row">
          <Search size={18} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex(prev => (items.length === 0 ? 0 : (prev + 1) % items.length));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex(prev => (items.length === 0 ? 0 : (prev - 1 + items.length) % items.length));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                runItem(items[activeIndex]);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder="搜索视图、进程或操作…"
            spellCheck={false}
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除">
              <X size={14} />
            </button>
          )}
          <kbd className="palette-esc">ESC</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {items.length === 0 ? (
            <div className="palette-empty">没有找到与「{query}」匹配的视图、操作或进程</div>
          ) : (
            grouped.map(section => (
              <div key={section.group} className="palette-group">
                <div className="palette-group-label">{section.group}</div>
                {section.entries.map(({ item, index }) => (
                  <button
                    key={item.id}
                    type="button"
                    data-index={index}
                    className={`palette-item ${activeIndex === index ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => runItem(item)}
                  >
                    <span className="palette-item-icon">{item.icon}</span>
                    <span className="palette-item-copy">
                      <strong>{item.label}</strong>
                      {item.sub && <span>{item.sub}</span>}
                    </span>
                    {item.hint && <span className="palette-item-hint">{item.hint}</span>}
                    {activeIndex === index && <CornerDownLeft size={14} className="palette-enter" />}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
        <div className="palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 打开</span>
          <span><kbd>Esc</kbd> 关闭</span>
          <span className="palette-foot-right"><Command size={12} /> Pulse 快速跳转</span>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function App() {
  const [view, setView] = useState<ViewKey>('overview');
  const [perfTab, setPerfTab] = useState<PerfTab>('cpu');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [staticInfo, setStaticInfo] = useState<StaticInfo | null>(null);
  const [agentStatus, setAgentStatus] = useState<AgentStatus>({ connected: false, error: null });
  const [windowState, setWindowState] = useState<WindowState>({ maximized: false, alwaysOnTop: false, autoLaunch: false, isPackaged: false });
  const [appVersion, setAppVersion] = useState('1.0.1');
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [selectedPid, setSelectedPid] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const toastSeq = useRef(1);
  const snapshotRef = useRef<Snapshot | null>(null);
  const selectedPidRef = useRef<number | null>(null);
  snapshotRef.current = snapshot;
  selectedPidRef.current = selectedPid;

  const pushToast = useCallback((kind: ToastItem['kind'], title: string, detail?: string) => {
    const id = toastSeq.current++;
    setToasts(prev => [...prev.slice(-3), { id, kind, title, detail }]);
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, kind === 'error' ? 6500 : 4200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  useEffect(() => {
    const bridge = window.pulse;
    if (!bridge) {
      setBootError('预加载脚本不可用，请通过 Pulse 桌面应用启动。');
      setBooted(true);
      return;
    }
    let active = true;
    const unsubs: Array<() => void> = [];
    unsubs.push(bridge.onSnapshot(next => {
      if (!active) return;
      setSnapshot(next);
      setAgentStatus(prev => (prev.connected ? prev : { connected: true, error: null }));
    }));
    unsubs.push(bridge.onHello(info => {
      if (active) setStaticInfo(info);
    }));
    unsubs.push(bridge.onAgentStatus(status => {
      if (active) setAgentStatus(status);
    }));
    unsubs.push(bridge.onWindowState(state => {
      if (active) setWindowState(state);
    }));

    bridge.getBootstrap()
      .then((data: BootstrapData) => {
        if (!active) return;
        if (data.staticInfo) setStaticInfo(data.staticInfo);
        if (data.snapshot) setSnapshot(data.snapshot);
        if (data.agent) setAgentStatus(data.agent);
        if (data.windowState) setWindowState(data.windowState);
        if (data.appVersion) setAppVersion(data.appVersion);
        setBooted(true);
      })
      .catch(err => {
        if (!active) return;
        setBootError(cleanError(err));
        setBooted(true);
      });

    return () => {
      active = false;
      unsubs.forEach(unsub => unsub());
    };
  }, []);

  const onCommand = useCallback(async (action: string, payload?: Record<string, unknown>) => {
    try {
      return await window.pulse.command(action, payload);
    } catch (err) {
      throw new Error(cleanError(err));
    }
  }, []);

  const handleCopy = useCallback(async (text: string, label?: string) => {
    if (!text) return;
    try {
      await window.pulse.copyText(text);
      pushToast('success', label ? `已复制${label}` : '已复制到剪贴板');
    } catch (err) {
      pushToast('error', '复制失败', cleanError(err));
    }
  }, [pushToast]);

  const handleOpenFolder = useCallback(async (path: string) => {
    if (!path) return;
    try {
      await window.pulse.showInFolder(path);
    } catch (err) {
      pushToast('error', '无法打开文件位置', cleanError(err));
    }
  }, [pushToast]);

  const navigate = useCallback((next: ViewKey) => {
    setView(next);
    if (next === 'processes' && selectedPidRef.current == null && snapshotRef.current) {
      const list = snapshotRef.current.processes;
      if (list.length > 0) {
        const top = [...list].sort((a, b) => b.cpu - a.cpu)[0];
        setSelectedPid(top.pid);
      }
    }
  }, []);

  const onOpenProcess = useCallback((pid: number) => {
    setSelectedPid(pid);
    setView('processes');
  }, []);

  const onOpenPerformance = useCallback((tab: PerfTab) => {
    setPerfTab(tab);
    setView('performance');
  }, []);

  const handleRelaunchAdmin = useCallback(async () => {
    pushToast('info', '正在请求管理员权限', '请在弹出的 UAC 窗口中点击「是」；如果取消，Pulse 会保持当前权限继续运行。');
    try {
      await window.pulse.relaunchAdmin();
    } catch (err) {
      pushToast('error', '未切换为管理员权限', cleanError(err));
    }
  }, [pushToast]);

  const handleSetAlwaysOnTop = useCallback(async (value: boolean) => {
    try {
      const state = await window.pulse.setAlwaysOnTop(value);
      setWindowState(state);
      pushToast('success', value ? '已开启始终置顶' : '已关闭始终置顶');
    } catch (err) {
      pushToast('error', '无法修改窗口置顶状态', cleanError(err));
    }
  }, [pushToast]);

  const handleSetAutoLaunch = useCallback(async (value: boolean) => {
    try {
      const state = await window.pulse.setAutoLaunch(value);
      setWindowState(state);
      pushToast('success', value ? '已开启开机自动启动' : '已关闭开机自动启动', value ? '登录 Windows 后将自动运行 Pulse' : undefined);
    } catch (err) {
      pushToast('error', '无法修改开机自启', cleanError(err));
    }
  }, [pushToast]);

  const handleExportReport = useCallback(async () => {
    try {
      const result = await window.pulse.exportReport();
      if (result?.canceled) return;
      pushToast('success', '诊断报告已导出', result?.path);
    } catch (err) {
      pushToast('error', '无法导出诊断报告', cleanError(err));
    }
  }, [pushToast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(open => !open);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && /^[1-8]$/.test(event.key)) {
        event.preventDefault();
        setPaletteOpen(false);
        navigate(VIEW_ORDER[Number(event.key) - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  if (!booted || !snapshot || !staticInfo) {
    const splashError = bootError || (!agentStatus.connected && booted ? agentStatus.error : null);
    return <SplashScreen error={splashError} />;
  }

  const mainClass = `main ${FIXED_VIEWS.has(view) ? 'is-fixed' : ''}`;

  return (
    <div className="app">
      <div className="ambient ambient-a" />
      <div className="ambient ambient-b" />
      <div className="ambient ambient-c" />

      <Titlebar
        viewLabel={VIEW_META[view].label}
        snapshot={snapshot}
        agentStatus={agentStatus}
        windowState={windowState}
        onMinimize={() => { void window.pulse.windowMinimize(); }}
        onToggleMaximize={() => { void window.pulse.windowToggleMaximize().then(setWindowState); }}
        onClose={() => { void window.pulse.windowClose(); }}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      <div className="app-body">
        <Sidebar
          view={view}
          onNavigate={navigate}
          snapshot={snapshot}
          staticInfo={staticInfo}
          onRelaunchAdmin={() => void handleRelaunchAdmin()}
        />

        <main className={mainClass}>
          {!agentStatus.connected && (
            <div className="reconnect-banner">
              <span className="reconnect-dot" />
              <span>{agentStatus.error || '遥测代理已断开，正在自动重连…'}</span>
            </div>
          )}

          {view === 'overview' && (
            <Overview
              snapshot={snapshot}
              staticInfo={staticInfo}
              onNavigate={navigate}
              onOpenPerformance={onOpenPerformance}
              onOpenProcess={onOpenProcess}
            />
          )}
          {view === 'performance' && (
            <Performance
              snapshot={snapshot}
              staticInfo={staticInfo}
              tab={perfTab}
              onTabChange={setPerfTab}
            />
          )}
          {view === 'processes' && (
            <Processes
              snapshot={snapshot}
              staticInfo={staticInfo}
              selectedPid={selectedPid}
              onSelectPid={setSelectedPid}
              onCommand={onCommand}
              notify={pushToast}
              onOpenFolder={handleOpenFolder}
              onCopy={handleCopy}
            />
          )}
          {view === 'network' && (
            <NetworkView snapshot={snapshot} onCommand={onCommand} onOpenProcess={onOpenProcess} />
          )}
          {view === 'startup' && (
            <Startup
              staticInfo={staticInfo}
              onCommand={onCommand}
              notify={pushToast}
              onOpenFolder={handleOpenFolder}
              onCopy={handleCopy}
            />
          )}
          {view === 'services' && (
            <Services
              staticInfo={staticInfo}
              onCommand={onCommand}
              notify={pushToast}
              onRelaunchAdmin={() => void handleRelaunchAdmin()}
              onCopy={handleCopy}
            />
          )}
          {view === 'system' && (
            <System
              staticInfo={staticInfo}
              snapshot={snapshot}
              onExportReport={() => void handleExportReport()}
              onRelaunchAdmin={() => void handleRelaunchAdmin()}
            />
          )}
          {view === 'settings' && (
            <Settings
              staticInfo={staticInfo}
              snapshot={snapshot}
              windowState={windowState}
              appVersion={appVersion}
              onSetAlwaysOnTop={handleSetAlwaysOnTop}
              onSetAutoLaunch={handleSetAutoLaunch}
              onRelaunchAdmin={() => void handleRelaunchAdmin()}
              onExportReport={() => void handleExportReport()}
              onCopy={handleCopy}
            />
          )}
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        snapshot={snapshot}
        staticInfo={staticInfo}
        onNavigate={navigate}
        onOpenProcess={onOpenProcess}
        onExportReport={() => void handleExportReport()}
        onRelaunchAdmin={() => void handleRelaunchAdmin()}
      />
    </div>
  );
}
