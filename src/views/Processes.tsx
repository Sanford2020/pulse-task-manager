import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Copy,
  FolderOpen,
  ListTree,
  MoreHorizontal,
  Pause,
  Play,
  Search,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import type { ProcessDetail, ProcessInfo, Snapshot, StaticInfo } from '../types';
import { ProcIcon } from '../components/ProcessIcon';
import { ProcessDrawer } from '../components/ProcessDrawer';
import { ConfirmDialog, ContextMenu, EmptyState } from '../components/ui';
import type { ContextMenuItem } from '../components/ui';
import {
  clamp,
  displayName,
  formatBytes,
  formatNum,
  formatRate,
  isCriticalProcess
} from '../utils/format';

type FilterKey = 'all' | 'apps' | 'background' | 'heavy';
type SortKey = 'name' | 'cpu' | 'mem' | 'disk' | 'gpu' | 'threads' | 'user';
type SortDir = 'asc' | 'desc';

interface ProcNode {
  proc: ProcessInfo;
  children: ProcNode[];
}

type Row =
  | {
      type: 'header';
      key: string;
      group: 'apps' | 'background' | 'flat';
      label: string;
      count: number;
      cpu: number;
      mem: number;
      collapsible: boolean;
    }
  | {
      type: 'proc';
      key: string;
      proc: ProcessInfo;
      depth: number;
    };

type ConfirmState =
  | { kind: 'kill'; proc: ProcessInfo; tree: boolean }
  | { kind: 'priority'; proc: ProcessInfo; priority: string };

const ROW_H = 54;
const HEADER_H = 38;
const HEAVY_MEM = 256 * 1024 * 1024;

function shortUser(user: string): string {
  if (!user) return '';
  const parts = user.split('\\');
  return parts[parts.length - 1] || user;
}

function userDisplay(proc: ProcessInfo): string {
  return shortUser(proc.user) || (proc.session === 0 ? 'SYSTEM' : '—');
}

function priorityName(priority: string): string {
  switch (priority) {
    case 'idle': return '低';
    case 'belowNormal': return '低于正常';
    case 'normal': return '正常';
    case 'aboveNormal': return '高于正常';
    case 'high': return '高';
    case 'realtime': return '实时';
    default: return priority;
  }
}

function compareProcs(a: ProcessInfo, b: ProcessInfo, key: SortKey, dir: SortDir): number {
  let result = 0;
  switch (key) {
    case 'name':
      result = displayName(a.name).localeCompare(displayName(b.name), 'zh-CN', { sensitivity: 'base' });
      break;
    case 'cpu':
      result = a.cpu - b.cpu;
      break;
    case 'mem':
      result = a.mem - b.mem;
      break;
    case 'disk':
      result = (a.readBps + a.writeBps) - (b.readBps + b.writeBps);
      break;
    case 'gpu':
      result = a.gpu - b.gpu;
      break;
    case 'threads':
      result = a.threads - b.threads;
      break;
    case 'user':
      result = (a.user || '').localeCompare(b.user || '', 'zh-CN', { sensitivity: 'base' });
      break;
  }
  if (result === 0) result = b.cpu - a.cpu || b.mem - a.mem || a.pid - b.pid;
  return dir === 'asc' ? result : -result;
}

function isHeavy(proc: ProcessInfo): boolean {
  return proc.cpu >= 1 || proc.mem >= HEAVY_MEM || proc.gpu >= 5;
}

function countDescendants(proc: ProcessInfo, processes: ProcessInfo[]): number {
  const byParent = new Map<number, number[]>();
  for (const p of processes) {
    const list = byParent.get(p.ppid);
    if (list) list.push(p.pid);
    else byParent.set(p.ppid, [p.pid]);
  }
  let count = 0;
  const seen = new Set<number>([proc.pid]);
  const stack = [...(byParent.get(proc.pid) || [])];
  while (stack.length > 0) {
    const pid = stack.pop() as number;
    if (seen.has(pid)) continue;
    seen.add(pid);
    count++;
    const kids = byParent.get(pid);
    if (kids) stack.push(...kids);
  }
  return count;
}

interface DisplayForest {
  appRoots: ProcNode[];
  backgroundRoots: ProcNode[];
}

function buildForest(processes: ProcessInfo[], sortKey: SortKey, sortDir: SortDir): DisplayForest {
  const nodes = new Map<number, ProcNode>();
  for (const proc of processes) nodes.set(proc.pid, { proc, children: [] });

  // Validate original parent links (protect against PID reuse and stale parents).
  const parents = new Map<number, ProcNode>();
  for (const node of nodes.values()) {
    const proc = node.proc;
    const parent = nodes.get(proc.ppid);
    if (!parent || parent.proc.pid === proc.pid || proc.ppid <= 0) continue;
    if (parent.proc.startTime != null && proc.startTime != null && parent.proc.startTime > proc.startTime) continue;
    parents.set(proc.pid, parent);
  }

  // Anchor each process to its nearest titled ancestor (including itself).
  // Titled processes become independent app roots; this mirrors Windows 11 Task Manager,
  // where apps launched by explorer.exe are shown as separate apps instead of one huge tree.
  const anchors = new Map<number, ProcNode | null>();
  const resolving = new Set<number>();
  const resolveAnchor = (pid: number): ProcNode | null => {
    if (anchors.has(pid)) return anchors.get(pid) ?? null;
    const node = nodes.get(pid);
    if (!node) return null;
    if (resolving.has(pid)) return null;
    resolving.add(pid);
    let result: ProcNode | null;
    if (node.proc.title.trim().length > 0) {
      result = node;
    } else {
      const parent = parents.get(pid);
      result = parent ? resolveAnchor(parent.proc.pid) : null;
    }
    resolving.delete(pid);
    anchors.set(pid, result);
    return result;
  };
  for (const pid of nodes.keys()) resolveAnchor(pid);

  const appRoots: ProcNode[] = [];
  const backgroundRoots: ProcNode[] = [];
  for (const node of nodes.values()) {
    const pid = node.proc.pid;
    const anchor = anchors.get(pid) ?? null;
    const parent = parents.get(pid);
    if (anchor === node) {
      appRoots.push(node);
    } else if (anchor) {
      if (parent && anchors.get(parent.proc.pid) === anchor) parent.children.push(node);
      else anchor.children.push(node);
    } else {
      if (parent && (anchors.get(parent.proc.pid) ?? null) === null) parent.children.push(node);
      else backgroundRoots.push(node);
    }
  }

  const sortNodes = (list: ProcNode[]) => {
    list.sort((a, b) => compareProcs(a.proc, b.proc, sortKey, sortDir));
    for (const item of list) if (item.children.length > 0) sortNodes(item.children);
  };
  sortNodes(appRoots);
  sortNodes(backgroundRoots);
  return { appRoots, backgroundRoots };
}

function aggregate(node: ProcNode): { count: number; cpu: number; mem: number } {
  let count = 1;
  let cpu = node.proc.cpu;
  let mem = node.proc.mem;
  for (const child of node.children) {
    const sub = aggregate(child);
    count += sub.count;
    cpu += sub.cpu;
    mem += sub.mem;
  }
  return { count, cpu, mem };
}

export function Processes({
  snapshot,
  staticInfo,
  selectedPid,
  onSelectPid,
  onCommand,
  notify,
  onOpenFolder,
  onCopy
}: {
  snapshot: Snapshot;
  staticInfo: StaticInfo | null;
  selectedPid: number | null;
  onSelectPid: (pid: number | null) => void;
  onCommand: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  notify: (kind: 'success' | 'error' | 'info', title: string, detail?: string) => void;
  onOpenFolder: (path: string) => void;
  onCopy: (text: string, label?: string) => void;
}) {
  const processes = snapshot.processes;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortKey, setSortKey] = useState<SortKey>('cpu');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; proc: ProcessInfo } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [detail, setDetail] = useState<ProcessDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [procHistory, setProcHistory] = useState<number[]>([]);
  const historyRef = useRef<Map<string, number[]>>(new Map());

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(560);
  const [revealPid, setRevealPid] = useState<number | null>(null);

  const selectedProc = selectedPid != null ? processes.find(p => p.pid === selectedPid) || null : null;
  const selectionKey = selectedProc ? `${selectedProc.pid}:${selectedProc.startTime ?? 0}` : '';

  // Grouping and counts
  const { appRoots, backgroundRoots, counts } = useMemo(() => {
    const forest = buildForest(processes, sortKey, sortDir);
    const apps = forest.appRoots.reduce((n, r) => n + aggregate(r).count, 0);
    const background = forest.backgroundRoots.reduce((n, r) => n + aggregate(r).count, 0);
    const heavy = processes.reduce((n, p) => n + (isHeavy(p) ? 1 : 0), 0);
    return {
      appRoots: forest.appRoots,
      backgroundRoots: forest.backgroundRoots,
      counts: { all: processes.length, apps, background, heavy }
    };
  }, [processes, sortKey, sortDir]);

  // Build display rows
  const rows: Row[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Row[] = [];
    const sortFlat = [...processes].sort((a, b) => compareProcs(a, b, sortKey, sortDir));

    if (q.length > 0) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const matches = sortFlat.filter(proc => {
        const haystack = `${proc.name} ${proc.title} ${proc.path} ${proc.user} ${proc.pid} PID ${proc.priority}`.toLowerCase();
        return tokens.every(token => haystack.includes(token));
      });
      if (matches.length > 0) {
        out.push({
          type: 'header',
          key: 'flat-search',
          group: 'flat',
          label: '搜索结果',
          count: matches.length,
          cpu: matches.reduce((s, p) => s + p.cpu, 0),
          mem: matches.reduce((s, p) => s + p.mem, 0),
          collapsible: false
        });
        for (const proc of matches) out.push({ type: 'proc', key: `p-${proc.pid}-${proc.startTime ?? 0}`, proc, depth: 0 });
      }
      return out;
    }

    if (filter === 'heavy') {
      const heavy = sortFlat.filter(isHeavy);
      if (heavy.length > 0) {
        out.push({
          type: 'header',
          key: 'flat-heavy',
          group: 'flat',
          label: '高占用进程',
          count: heavy.length,
          cpu: heavy.reduce((s, p) => s + p.cpu, 0),
          mem: heavy.reduce((s, p) => s + p.mem, 0),
          collapsible: false
        });
        for (const proc of heavy) out.push({ type: 'proc', key: `p-${proc.pid}-${proc.startTime ?? 0}`, proc, depth: 0 });
      }
      return out;
    }

    const pushGroup = (group: 'apps' | 'background', label: string, groupRoots: ProcNode[]) => {
      if (groupRoots.length === 0) return;
      let count = 0;
      let cpu = 0;
      let mem = 0;
      for (const root of groupRoots) {
        const sub = aggregate(root);
        count += sub.count;
        cpu += sub.cpu;
        mem += sub.mem;
      }
      const key = `header-${group}`;
      const isCollapsed = collapsed.has(key);
      out.push({ type: 'header', key, group, label, count, cpu, mem, collapsible: true });
      if (isCollapsed) return;
      const walk = (node: ProcNode, depth: number) => {
        out.push({
          type: 'proc',
          key: `${group}-${node.proc.pid}-${node.proc.startTime ?? 0}`,
          proc: node.proc,
          depth: Math.min(depth, 5)
        });
        for (const child of node.children) walk(child, depth + 1);
      };
      for (const root of groupRoots) walk(root, 0);
    };

    if (filter === 'all' || filter === 'apps') pushGroup('apps', '应用', appRoots);
    if (filter === 'all' || filter === 'background') pushGroup('background', '后台进程', backgroundRoots);
    return out;
  }, [processes, query, filter, sortKey, sortDir, appRoots, backgroundRoots, collapsed]);

  const rowsRef = useRef<Row[]>([]);
  const skipInitialScrollReset = useRef(false);
  rowsRef.current = rows;

  const rowTopAt = (list: Row[], index: number): number => {
    let top = 0;
    for (let i = 0; i < index; i++) top += list[i].type === 'header' ? HEADER_H : ROW_H;
    return top;
  };

  // Bring a newly selected process into view (e.g., opened from Overview or the command palette).
  useEffect(() => {
    if (selectedPid == null) {
      setRevealPid(null);
      return;
    }
    const list = rowsRef.current;
    const idx = list.findIndex(row => row.type === 'proc' && row.proc.pid === selectedPid);
    if (idx < 0) return;
    const top = rowTopAt(list, idx);
    const el = scrollRef.current;
    if (el) {
      const viewTop = el.scrollTop;
      const viewBottom = viewTop + el.clientHeight;
      if (top < viewTop + HEADER_H || top + ROW_H > viewBottom - 8) {
        const target = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, top - Math.min(140, Math.max(48, el.clientHeight * 0.24))));
        el.scrollTop = target;
        setScrollTop(el.scrollTop);
      }
    }
    setRevealPid(selectedPid);
  }, [selectedPid]);

  // Live re-ordering (CPU changes every second) can shift the selected row; keep it visible until the user scrolls.
  useEffect(() => {
    if (selectedPid == null || revealPid !== selectedPid) return;
    const idx = rows.findIndex(row => row.type === 'proc' && row.proc.pid === selectedPid);
    if (idx < 0) return;
    const el = scrollRef.current;
    if (!el) return;
    const top = rowTopAt(rows, idx);
    const viewTop = el.scrollTop;
    const viewH = el.clientHeight;
    let target: number | null = null;
    if (top < viewTop + HEADER_H) target = Math.max(0, top - HEADER_H - 12);
    else if (top + ROW_H > viewTop + viewH - 6) target = top - viewH + ROW_H + 12;
    if (target != null) {
      const clamped = Math.max(0, Math.min(el.scrollHeight - viewH, target));
      if (Math.abs(clamped - el.scrollTop) > 1) {
        el.scrollTop = clamped;
        setScrollTop(el.scrollTop);
      }
    }
  }, [rows, selectedPid, revealPid]);

  // Virtualization window
  const virtual = useMemo(() => {
    const offsets: number[] = new Array(rows.length);
    let total = 0;
    for (let i = 0; i < rows.length; i++) {
      offsets[i] = total;
      total += rows[i].type === 'header' ? HEADER_H : ROW_H;
    }
    const overscan = 320;
    let start = 0;
    while (start < rows.length - 1 && offsets[start] + (rows[start].type === 'header' ? HEADER_H : ROW_H) < scrollTop - overscan) start++;
    let end = start;
    while (end < rows.length && offsets[end] < scrollTop + viewportH + overscan) end++;
    return { total, offsets, start, end };
  }, [rows, scrollTop, viewportH]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setViewportH(el.clientHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!skipInitialScrollReset.current) {
      skipInitialScrollReset.current = true;
      return;
    }
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
    setRevealPid(null);
  }, [query, filter, sortKey, sortDir]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Clear selection if process exits.
  useEffect(() => {
    if (selectedPid != null && !selectedProc) onSelectPid(null);
  }, [selectedPid, selectedProc, onSelectPid]);

  // Load process detail when selection changes.
  useEffect(() => {
    if (!selectedProc) {
      setDetail(null);
      setLoadingDetail(false);
      return;
    }
    let cancelled = false;
    setDetail(null);
    setLoadingDetail(true);
    onCommand('detail', { pid: selectedProc.pid })
      .then(result => {
        if (!cancelled) setDetail(result as ProcessDetail);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => { cancelled = true; };
  }, [selectionKey, onCommand]);

  // Track CPU history for selected process.
  useEffect(() => {
    if (!selectedProc) {
      setProcHistory([]);
      return;
    }
    const list = historyRef.current.get(selectionKey) || [];
    list.push(selectedProc.cpu);
    if (list.length > 60) list.shift();
    historyRef.current.set(selectionKey, list);
    if (historyRef.current.size > 120) {
      const firstKey = historyRef.current.keys().next().value;
      if (firstKey) historyRef.current.delete(firstKey);
    }
    setProcHistory([...list]);
  }, [snapshot.ts, selectionKey, selectedProc]);

  const changeSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'user' ? 'asc' : 'desc');
    }
  };

  const toggleGroup = (key: string) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const runAction = useCallback(async (action: string, payload: Record<string, unknown>) => {
    try {
      const result = await onCommand(action, payload);
      if (result?.message) {
        if (Array.isArray(result.errors) && result.errors.length > 0) {
          notify('info', result.message, `部分子进程未结束：${result.errors[0]}`);
        } else {
          notify('success', result.message);
        }
      }
      return result;
    } catch (err: any) {
      notify('error', '操作未完成', err?.message || String(err));
      return null;
    }
  }, [onCommand, notify]);

  const requestKill = (proc: ProcessInfo, tree: boolean) => setConfirmState({ kind: 'kill', proc, tree });

  const executeConfirm = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      if (confirmState.kind === 'kill') {
        const { proc, tree } = confirmState;
        try {
          const result = await onCommand('kill', { pid: proc.pid, tree });
          if (Array.isArray(result?.errors) && result.errors.length > 0) {
            notify('info', result.message || '进程已结束', `部分子进程未结束：${result.errors[0]}`);
          } else {
            notify('success', result?.message || `已结束 ${displayName(proc.name)}`);
          }
          if (selectedPid === proc.pid || (Array.isArray(result?.killed) && result.killed.includes(selectedPid))) {
            onSelectPid(null);
          }
        } catch (err: any) {
          notify('error', '无法结束进程', err?.message || String(err));
        }
      } else {
        await runAction('priority', { pid: confirmState.proc.pid, priority: confirmState.priority });
      }
    } finally {
      setConfirmBusy(false);
      setConfirmState(null);
    }
  };

  const handleSuspend = async (proc: ProcessInfo) => {
    await runAction('suspend', { pid: proc.pid, resume: proc.suspended });
  };

  const handleEfficiency = async (proc: ProcessInfo) => {
    await runAction('efficiency', { pid: proc.pid, enabled: !proc.eco });
  };

  const handlePriority = (proc: ProcessInfo, priority: string) => {
    if (priority === 'realtime') {
      setConfirmState({ kind: 'priority', proc, priority });
      return;
    }
    void runAction('priority', { pid: proc.pid, priority });
  };

  const openMenu = (event: React.MouseEvent, proc: ProcessInfo) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = 'clientX' in event && event.type === 'contextmenu' ? event.clientX : rect.right - 210;
    const y = event.type === 'contextmenu' ? event.clientY : rect.bottom + 4;
    onSelectPid(proc.pid);
    setMenu({ x, y, proc });
  };

  const menuItems = (proc: ProcessInfo): ContextMenuItem[] => {
    const desc = countDescendants(proc, processes);
    const path = proc.path;
    return [
      { label: '结束任务', icon: <Trash2 size={14} />, danger: true, onClick: () => requestKill(proc, false) },
      { label: desc > 0 ? `结束进程树 (${desc})` : '结束进程树', icon: <ListTree size={14} />, danger: true, onClick: () => requestKill(proc, true) },
      { separator: true },
      { label: proc.suspended ? '恢复进程' : '挂起进程', icon: proc.suspended ? <Play size={14} /> : <Pause size={14} />, onClick: () => void handleSuspend(proc) },
      { label: proc.eco ? '关闭效率模式' : '开启效率模式', icon: <Zap size={14} />, onClick: () => void handleEfficiency(proc) },
      { separator: true },
      { label: '打开文件位置', icon: <FolderOpen size={14} />, disabled: !path, onClick: () => onOpenFolder(path) },
      { label: '复制 PID', icon: <Copy size={14} />, hint: String(proc.pid), onClick: () => onCopy(String(proc.pid), 'PID') },
      { label: '复制进程路径', icon: <Copy size={14} />, disabled: !path, onClick: () => onCopy(path, '路径') }
    ];
  };

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={12} className="sort-icon-idle" />;
    return sortDir === 'asc' ? <ArrowUp size={12} className="sort-icon-active" /> : <ArrowDown size={12} className="sort-icon-active" />;
  };

  const renderSortHeader = (key: SortKey, label: string, className: string) => (
    <button type="button" className={`th th-sort ${className} ${sortKey === key ? 'is-sorted' : ''}`} onClick={() => changeSort(key)}>
      <span>{label}</span>
      {sortIcon(key)}
    </button>
  );

  const descendants = selectedProc ? countDescendants(selectedProc, processes) : 0;

  let confirmTitle = '';
  let confirmDescription = '';
  let confirmChildren: React.ReactNode = null;
  let confirmButton = '确认';
  let confirmDanger = true;
  if (confirmState?.kind === 'kill') {
    const proc = confirmState.proc;
    const critical = isCriticalProcess(proc.name);
    const desc = countDescendants(proc, processes);
    confirmTitle = confirmState.tree ? '结束进程树？' : '结束任务？';
    confirmDescription = confirmState.tree
      ? `将强制结束 ${displayName(proc.name)} 及其 ${desc} 个子进程，未保存的数据可能丢失。`
      : `将强制结束 ${displayName(proc.name)}，未保存的数据可能丢失。`;
    confirmButton = confirmState.tree ? '结束进程树' : '结束任务';
    confirmDanger = true;
    confirmChildren = (
      <>
        <div className="confirm-proc">
          <ProcIcon name={proc.name} path={proc.path} size={34} />
          <div>
            <strong>{displayName(proc.name)}</strong>
            <span>PID {proc.pid}{proc.title ? ` · ${proc.title}` : ''}</span>
          </div>
        </div>
        {critical && (
          <div className="confirm-critical">
            <CircleAlert size={16} />
            <div>
              <strong>这是 Windows 关键系统进程</strong>
              <span>结束 {proc.name} 可能导致系统不稳定、蓝屏或立即重启。请确认你了解风险。</span>
            </div>
          </div>
        )}
      </>
    );
  } else if (confirmState?.kind === 'priority') {
    confirmTitle = '启用实时优先级？';
    confirmDescription = `将 ${displayName(confirmState.proc.name)} 设为「实时」会让它优先于大多数系统线程运行。`;
    confirmButton = '设为实时';
    confirmDanger = true;
    confirmChildren = (
      <div className="confirm-critical">
        <CircleAlert size={16} />
        <div>
          <strong>可能导致系统响应变慢</strong>
          <span>如果该进程持续占用 CPU，鼠标、音频和其他应用可能卡顿。通常只在音频处理或专业实时任务时使用。</span>
        </div>
      </div>
    );
  }

  const activeFilterLabel: Record<FilterKey, string> = {
    all: '全部进程', apps: '应用', background: '后台进程', heavy: '高占用进程'
  };
  const sortLabel: Record<SortKey, string> = {
    name: '名称', cpu: 'CPU', mem: '内存', disk: '磁盘', gpu: 'GPU', threads: '线程', user: '用户'
  };

  return (
    <div className="view processes">
      <div className="view-head">
        <div>
          <div className="eyebrow">PROCESSES · 进程管理</div>
          <h1>进程管理</h1>
          <p className="view-sub">
            {formatNum(processes.length)} 个进程 · {formatNum(snapshot.cpu.threadCount)} 个线程 · {formatNum(snapshot.cpu.handleCount)} 个句柄
            <span className="head-sep">·</span>
            {counts.apps} 个应用进程 · {counts.background} 个后台进程
          </p>
        </div>
        <div className="view-head-actions proc-head-actions">
          <div className="search-box">
            <Search size={15} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  setQuery('');
                  inputRef.current?.blur();
                }
              }}
              placeholder="搜索进程、PID、路径或用户…"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
                <X size={13} />
              </button>
            )}
            <kbd className="search-kbd">Ctrl F</kbd>
          </div>
        </div>
      </div>

      <div className={`proc-workspace ${selectedProc ? 'has-drawer' : ''}`}>
        <div className="card proc-table-card">
          <div className="proc-toolbar">
            <div className="filter-chips">
              {(
                [
                  ['all', '全部', counts.all],
                  ['apps', '应用', counts.apps],
                  ['background', '后台进程', counts.background],
                  ['heavy', '高占用', counts.heavy]
                ] as Array<[FilterKey, string, number]>
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-chip ${filter === key ? 'is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  <span>{label}</span>
                  <span className="filter-count">{count}</span>
                </button>
              ))}
            </div>
            <div className="proc-toolbar-right">
              <span className="sort-note">按 {sortLabel[sortKey]} {sortDir === 'desc' ? '降序' : '升序'}</span>
              <span className="toolbar-dot" />
              <span className="sort-note">正在运行 {formatNum(snapshot.cpu.processCount)} 个进程</span>
            </div>
          </div>

          <div className="proc-thead" role="row">
            {renderSortHeader('name', '名称', 'col-name')}
            {renderSortHeader('cpu', 'CPU', 'col-num')}
            {renderSortHeader('mem', '内存', 'col-num')}
            {renderSortHeader('disk', '磁盘', 'col-num')}
            {renderSortHeader('gpu', 'GPU', 'col-num')}
            {renderSortHeader('threads', '线程', 'col-num')}
            {renderSortHeader('user', '用户', 'col-user')}
            <div className="th th-actions" />
          </div>

          <div
            ref={scrollRef}
            className="proc-scroll"
            onScroll={event => setScrollTop(event.currentTarget.scrollTop)}
            onWheel={() => setRevealPid(null)}
            onPointerDown={() => setRevealPid(null)}
          >
            {rows.length === 0 ? (
              <EmptyState
                icon={<Search size={22} />}
                title={query ? '没有匹配的进程' : filter === 'heavy' ? '当前没有高占用进程' : '没有可显示的进程'}
                description={query ? '尝试更换关键词，或清空搜索查看全部进程。' : '调整筛选条件后再试。'}
                action={
                  query || filter !== 'all' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setQuery('');
                        setFilter('all');
                      }}
                    >
                      清除筛选
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="proc-virtual" style={{ height: virtual.total }}>
                {rows.slice(virtual.start, virtual.end).map((row, index) => {
                  const top = virtual.offsets[virtual.start + index];
                  if (row.type === 'header') {
                    const isCollapsed = collapsed.has(row.key);
                    return row.collapsible ? (
                      <button
                        key={row.key}
                        type="button"
                        className="proc-group-row"
                        style={{ top, height: HEADER_H }}
                        onClick={() => toggleGroup(row.key)}
                      >
                        <span className="group-chevron">{isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}</span>
                        <span className="group-label">{row.label}</span>
                        <span className="group-count">{row.count}</span>
                        <span className="group-summary">CPU {row.cpu.toFixed(1)}% · 内存 {formatBytes(row.mem)}</span>
                      </button>
                    ) : (
                      <div key={row.key} className="proc-group-row is-static" style={{ top, height: HEADER_H }}>
                        <span className="group-label">{row.label}</span>
                        <span className="group-count">{row.count}</span>
                        <span className="group-summary">CPU {row.cpu.toFixed(1)}% · 内存 {formatBytes(row.mem)}</span>
                      </div>
                    );
                  }

                  const proc = row.proc;
                  const selected = selectedPid === proc.pid;
                  const io = proc.readBps + proc.writeBps;
                  const cpuColor = proc.cpu >= 20 ? '#fb7185' : proc.cpu >= 5 ? '#fbbf24' : proc.cpu >= 1 ? '#22d3ee' : undefined;
                  return (
                    <div
                      key={row.key}
                      role="row"
                      tabIndex={0}
                      className={`proc-row ${selected ? 'is-selected' : ''} ${proc.suspended ? 'is-suspended' : ''}`}
                      style={{ top, height: ROW_H }}
                      onClick={() => onSelectPid(proc.pid)}
                      onContextMenu={event => openMenu(event, proc)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectPid(proc.pid);
                        }
                      }}
                    >
                      <div className="td td-name" style={{ paddingLeft: 10 + row.depth * 15 }}>
                        {row.depth > 0 && <span className="tree-branch">└</span>}
                        <ProcIcon name={proc.name} path={proc.path} size={28} />
                        <div className="proc-name-block">
                          <div className="proc-name-line">
                            <span className="proc-name" title={proc.name}>{displayName(proc.name)}</span>
                            {proc.suspended && <span className="proc-flag flag-warn">已挂起</span>}
                            {proc.eco && <span className="proc-flag flag-eco">效率</span>}
                          </div>
                          <span className="proc-sub" title={proc.title || proc.path || proc.name}>
                            {proc.title || `PID ${proc.pid}${proc.user ? ` · ${shortUser(proc.user)}` : ''}`}
                          </span>
                        </div>
                      </div>
                      <div className="td td-num">
                        <span className="num-main" style={cpuColor ? { color: cpuColor } : undefined}>
                          {proc.cpu >= 0.05 ? `${proc.cpu.toFixed(1)}%` : '0%'}
                        </span>
                      </div>
                      <div className="td td-num">
                        <span className="num-main">{formatBytes(proc.mem)}</span>
                      </div>
                      <div className="td td-num">
                        <span className={`num-main ${io > 512 ? 'num-disc' : 'num-muted'}`} title={`读 ${formatRate(proc.readBps)} · 写 ${formatRate(proc.writeBps)}`}>
                          {io > 512 ? formatRate(io) : '—'}
                        </span>
                      </div>
                      <div className="td td-num">
                        <span className={`num-main ${proc.gpu > 0.05 ? 'num-gpu' : 'num-muted'}`}>
                          {proc.gpu > 0.05 ? `${proc.gpu.toFixed(1)}%` : '—'}
                        </span>
                      </div>
                      <div className="td td-num">
                        <span className="num-main num-muted">{proc.threads}</span>
                      </div>
                      <div className="td td-user">
                        <span className="user-text" title={proc.user || ''}>{userDisplay(proc)}</span>
                      </div>
                      <div className="td td-actions">
                        <button
                          type="button"
                          className="row-menu-btn"
                          aria-label="进程操作"
                          onClick={event => openMenu(event, proc)}
                        >
                          <MoreHorizontal size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="proc-foot">
            <span>单击查看详情 · 右键打开快捷操作 · 双击标题栏列可排序</span>
            <span>已显示 {rows.filter(r => r.type === 'proc').length} 行 · 虚拟滚动</span>
          </div>
        </div>

        {selectedProc && (
          <ProcessDrawer
            proc={selectedProc}
            detail={detail}
            loadingDetail={loadingDetail}
            history={procHistory}
            staticInfo={staticInfo}
            descendants={descendants}
            onClose={() => onSelectPid(null)}
            onKill={tree => requestKill(selectedProc, tree)}
            onSuspend={() => void handleSuspend(selectedProc)}
            onEfficiency={() => void handleEfficiency(selectedProc)}
            onPriority={priority => handlePriority(selectedProc, priority)}
            onOpenFolder={onOpenFolder}
            onCopy={onCopy}
          />
        )}
      </div>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.proc)} onClose={() => setMenu(null)} />
      )}

      <ConfirmDialog
        open={confirmState != null}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={confirmButton}
        danger={confirmDanger}
        busy={confirmBusy}
        onCancel={() => { if (!confirmBusy) setConfirmState(null); }}
        onConfirm={() => void executeConfirm()}
      >
        {confirmChildren}
      </ConfirmDialog>
    </div>
  );
}
