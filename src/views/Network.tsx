import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cable,
  Globe,
  Info,
  RefreshCw,
  Search,
  X
} from 'lucide-react';
import type { ConnectionInfo, Snapshot } from '../types';
import { AreaChart, Sparkline } from '../components/Charts';
import { ProcIcon } from '../components/ProcessIcon';
import { Badge, EmptyState } from '../components/ui';
import {
  displayName,
  endpoint,
  formatBytes,
  formatClock,
  formatNum,
  formatRate
} from '../utils/format';

type ConnFilter = 'active' | 'established' | 'listen' | 'udp' | 'all';

const ROW_H = 48;

function isActiveConn(c: ConnectionInfo): boolean {
  return c.state !== 'TIME_WAIT' && c.state !== 'CLOSED' && c.state !== 'DELETE_TCB';
}

function statePriority(c: ConnectionInfo): number {
  switch (c.state) {
    case 'ESTABLISHED': return 0;
    case 'LISTEN': return 1;
    case 'UDP': return 2;
    case 'SYN_SENT':
    case 'SYN_RECEIVED': return 3;
    case 'CLOSE_WAIT':
    case 'FIN_WAIT1':
    case 'FIN_WAIT2':
    case 'CLOSING':
    case 'LAST_ACK': return 4;
    default: return 9;
  }
}

function stateKind(state: string): 'ok' | 'listen' | 'udp' | 'warn' | 'muted' | 'other' {
  switch (state) {
    case 'ESTABLISHED': return 'ok';
    case 'LISTEN': return 'listen';
    case 'UDP': return 'udp';
    case 'SYN_SENT':
    case 'SYN_RECEIVED':
    case 'CLOSE_WAIT':
    case 'FIN_WAIT1':
    case 'FIN_WAIT2':
    case 'CLOSING':
    case 'LAST_ACK': return 'warn';
    case 'TIME_WAIT':
    case 'CLOSED': return 'muted';
    default: return 'other';
  }
}

function stateLabel(state: string): string {
  switch (state) {
    case 'ESTABLISHED': return '已建立';
    case 'LISTEN': return '监听中';
    case 'UDP': return 'UDP';
    case 'TIME_WAIT': return '等待关闭';
    case 'CLOSE_WAIT': return '等待本地关闭';
    case 'SYN_SENT': return '正在连接';
    case 'SYN_RECEIVED': return '同步收到';
    case 'FIN_WAIT1': return 'FIN 等待 1';
    case 'FIN_WAIT2': return 'FIN 等待 2';
    case 'LAST_ACK': return '最后确认';
    case 'CLOSING': return '关闭中';
    default: return state || '未知';
  }
}

function connEndpoint(address: string, port: number): string {
  if ((!address || address === '*') && !port) return '—';
  return endpoint(address, port);
}

export function Network({
  snapshot,
  onCommand,
  onOpenProcess
}: {
  snapshot: Snapshot;
  onCommand: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  onOpenProcess: (pid: number) => void;
}) {
  const [connections, setConnections] = useState<ConnectionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ConnFilter>('active');
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(340);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    if (mode === 'initial') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);
    try {
      const result = await onCommand('connections-list');
      if (Array.isArray(result)) {
        setConnections(result);
        setLastUpdated(Date.now());
      }
      setError(null);
    } catch (err: any) {
      if (mode === 'initial') setError(err?.message || '无法读取网络连接');
    } finally {
      if (mode === 'initial') setLoading(false);
      if (mode === 'refresh') setRefreshing(false);
    }
  }, [onCommand]);

  useEffect(() => {
    void load('initial');
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load('silent');
    }, 2000);
    return () => window.clearInterval(timer);
  }, [load]);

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
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [query, filter]);

  const pidPathMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const proc of snapshot.processes) if (proc.path) map.set(proc.pid, proc.path);
    return map;
  }, [snapshot.processes]);

  const counts = useMemo(() => {
    let active = 0, established = 0, listen = 0, udp = 0, timewait = 0;
    for (const c of connections) {
      if (isActiveConn(c)) active++;
      if (c.state === 'ESTABLISHED') established++;
      if (c.state === 'LISTEN') listen++;
      if (c.protocol === 'UDP') udp++;
      if (c.state === 'TIME_WAIT') timewait++;
    }
    return { active, established, listen, udp, timewait, total: connections.length };
  }, [connections]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = connections.filter(c => {
      if (filter === 'active' && !isActiveConn(c)) return false;
      if (filter === 'established' && c.state !== 'ESTABLISHED') return false;
      if (filter === 'listen' && c.state !== 'LISTEN') return false;
      if (filter === 'udp' && c.protocol !== 'UDP') return false;
      if (!q) return true;
      const haystack = `${c.name} ${c.pid} ${c.protocol} ${c.localAddress} ${c.localPort} ${c.remoteAddress} ${c.remotePort} ${c.state} ${stateLabel(c.state)}`.toLowerCase();
      return q.split(/\s+/).every(token => haystack.includes(token));
    });
    return list.sort((a, b) => {
      const pa = statePriority(a);
      const pb = statePriority(b);
      if (pa !== pb) return pa - pb;
      const na = (a.name || '').toLowerCase();
      const nb = (b.name || '').toLowerCase();
      if (na !== nb) return na.localeCompare(nb);
      if (a.pid !== b.pid) return a.pid - b.pid;
      return a.localPort - b.localPort || a.remotePort - b.remotePort;
    });
  }, [connections, query, filter]);

  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - 8);
  const visibleCount = Math.ceil(viewportH / ROW_H) + 16;
  const end = Math.min(filtered.length, start + visibleCount);
  const visible = filtered.slice(start, end);
  const totalHeight = filtered.length * ROW_H;

  const filterChips: Array<[ConnFilter, string, number]> = [
    ['active', '活跃连接', counts.active],
    ['established', '已建立', counts.established],
    ['listen', '监听中', counts.listen],
    ['udp', 'UDP', counts.udp],
    ['all', '全部', counts.total]
  ];

  return (
    <div className="view network">
      <div className="view-head">
        <div>
          <div className="eyebrow">NETWORK · 网络连接</div>
          <h1>网络连接</h1>
          <p className="view-sub">
            实时吞吐与进程级 TCP / UDP 套接字映射 · 共 {formatNum(counts.total)} 条连接 · {formatNum(counts.timewait)} 条处于 TIME_WAIT
          </p>
        </div>
        <div className="view-head-actions">
          <button type="button" className="btn btn-ghost" onClick={() => void load('refresh')} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
            <span>刷新</span>
          </button>
        </div>
      </div>

      <section className="net-kpi-grid">
        <div className="net-kpi-card" style={{ ['--accent' as string]: '#38bdf8', ['--accent-soft' as string]: 'rgba(56,189,248,0.14)' }}>
          <div className="net-kpi-top">
            <span className="net-kpi-icon"><ArrowDown size={17} /></span>
            <span className="net-kpi-label">下载速率</span>
          </div>
          <div className="net-kpi-value">{formatRate(snapshot.net.rxBps)}</div>
          <div className="net-kpi-sub">物理网卡实时下行流量</div>
          <div className="net-kpi-spark"><Sparkline values={snapshot.series.netRx} color="#38bdf8" height={32} /></div>
        </div>
        <div className="net-kpi-card" style={{ ['--accent' as string]: '#f472b6', ['--accent-soft' as string]: 'rgba(244,114,182,0.14)' }}>
          <div className="net-kpi-top">
            <span className="net-kpi-icon"><ArrowUp size={17} /></span>
            <span className="net-kpi-label">上传速率</span>
          </div>
          <div className="net-kpi-value">{formatRate(snapshot.net.txBps)}</div>
          <div className="net-kpi-sub">物理网卡实时上行流量</div>
          <div className="net-kpi-spark"><Sparkline values={snapshot.series.netTx} color="#f472b6" height={32} /></div>
        </div>
        <div className="net-kpi-card" style={{ ['--accent' as string]: '#34d399', ['--accent-soft' as string]: 'rgba(52,211,153,0.14)' }}>
          <div className="net-kpi-top">
            <span className="net-kpi-icon"><Globe size={17} /></span>
            <span className="net-kpi-label">已建立连接</span>
          </div>
          <div className="net-kpi-value">{formatNum(counts.established)}</div>
          <div className="net-kpi-sub">{formatNum(counts.active)} 条活跃 · {formatNum(counts.udp)} 个 UDP 端</div>
          <div className="net-kpi-foot-bar">
            <span style={{ width: `${counts.total > 0 ? Math.min(100, (counts.established / counts.total) * 100) : 0}%` }} />
          </div>
        </div>
        <div className="net-kpi-card" style={{ ['--accent' as string]: '#60a5fa', ['--accent-soft' as string]: 'rgba(96,165,250,0.14)' }}>
          <div className="net-kpi-top">
            <span className="net-kpi-icon"><Cable size={17} /></span>
            <span className="net-kpi-label">监听端口</span>
          </div>
          <div className="net-kpi-value">{formatNum(counts.listen)}</div>
          <div className="net-kpi-sub">等待入站连接的本地套接字</div>
          <div className="net-kpi-foot-bar">
            <span style={{ width: `${counts.total > 0 ? Math.min(100, (counts.listen / counts.total) * 100) : 0}%`, background: '#60a5fa' }} />
          </div>
        </div>
      </section>

      <div className="card chart-card net-chart-card">
        <div className="card-head">
          <div>
            <h3>实时网络吞吐</h3>
            <p>最近 90 秒 · 下载与上传速率</p>
          </div>
          <div className="legend-row">
            <div className="legend-pill">
              <span className="legend-dot" style={{ background: '#38bdf8' }} />
              <span className="legend-label">下载</span>
              <strong style={{ color: '#38bdf8' }}>{formatRate(snapshot.net.rxBps)}</strong>
            </div>
            <div className="legend-pill">
              <span className="legend-dot" style={{ background: '#f472b6' }} />
              <span className="legend-label">上传</span>
              <strong style={{ color: '#f472b6' }}>{formatRate(snapshot.net.txBps)}</strong>
            </div>
          </div>
        </div>
        <AreaChart
          series={[
            { key: 'rx', label: '下载', color: '#38bdf8', values: snapshot.series.netRx },
            { key: 'tx', label: '上传', color: '#f472b6', values: snapshot.series.netTx }
          ]}
          height={176}
          formatValue={v => formatRate(v)}
          formatAxis={v => (v <= 0 ? '0' : formatBytes(v).replace(' ', ''))}
        />
      </div>

      <div className="card conn-card">
        <div className="conn-toolbar">
          <div className="filter-chips">
            {filterChips.map(([key, label, count]) => (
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
          <div className="search-box search-box-sm conn-search">
            <Search size={14} />
            <input
              type="text"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="搜索进程、地址、端口或状态…"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <div className="conn-thead">
          <span>进程</span>
          <span>协议</span>
          <span>本地地址</span>
          <span>远程地址</span>
          <span>状态</span>
        </div>

        <div
          ref={scrollRef}
          className="conn-scroll"
          onScroll={event => setScrollTop(event.currentTarget.scrollTop)}
        >
          {loading ? (
            <div className="skeleton-list">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="skeleton-row">
                  <span className="skeleton skeleton-icon" />
                  <span className="skeleton-copy">
                    <span className="skeleton skeleton-line" style={{ width: `${30 + (index % 4) * 11}%` }} />
                    <span className="skeleton skeleton-line skeleton-sm" style={{ width: `${42 + (index % 3) * 9}%` }} />
                  </span>
                  <span className="skeleton skeleton-pill" />
                </div>
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={<Info size={22} />}
              title="无法读取网络连接"
              description={error}
              action={<button type="button" className="btn btn-primary btn-sm" onClick={() => void load('initial')}>重试</button>}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Globe size={22} />}
              title="没有符合条件的连接"
              description={query ? '尝试调整搜索关键词，或切换到「全部」查看已关闭连接。' : '当前筛选条件下没有网络连接。'}
              action={
                query || filter !== 'all' ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setFilter('all'); }}>
                    查看全部连接
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="conn-virtual" style={{ height: totalHeight }}>
              {visible.map((conn, index) => {
                const procName = conn.name || (conn.pid === 4 ? 'System' : conn.pid === 0 ? 'System' : `PID ${conn.pid}`);
                const clickable = conn.pid > 4 && pidPathMap.has(conn.pid);
                return (
                  <div
                    key={`${conn.protocol}-${conn.localAddress}-${conn.localPort}-${conn.remoteAddress}-${conn.remotePort}-${conn.pid}-${start + index}`}
                    className={`conn-row ${clickable ? 'is-clickable' : ''}`}
                    style={{ top: (start + index) * ROW_H, height: ROW_H }}
                    onClick={() => { if (clickable) onOpenProcess(conn.pid); }}
                    title={clickable ? '点击查看该进程详情' : undefined}
                  >
                    <div className="conn-proc">
                      <ProcIcon name={procName} path={pidPathMap.get(conn.pid)} size={26} />
                      <div className="conn-proc-text">
                        <strong>{displayName(procName)}</strong>
                        <span>PID {conn.pid}</span>
                      </div>
                    </div>
                    <div>
                      <span className={`proto-badge proto-${conn.protocol.toLowerCase()}`}>{conn.protocol}</span>
                    </div>
                    <div className="conn-endpoint" title={connEndpoint(conn.localAddress, conn.localPort)}>
                      {connEndpoint(conn.localAddress, conn.localPort)}
                    </div>
                    <div className={`conn-endpoint ${conn.remoteAddress === '*' || conn.remoteAddress === '0.0.0.0' ? 'is-muted' : ''}`} title={connEndpoint(conn.remoteAddress, conn.remotePort)}>
                      {connEndpoint(conn.remoteAddress, conn.remotePort)}
                    </div>
                    <div>
                      <span className={`conn-state state-${stateKind(conn.state)}`}>
                        <span className="state-dot" />
                        {stateLabel(conn.state)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="table-foot">
          <span>显示 {formatNum(filtered.length)} 条连接 · 点击连接可跳转到所属进程</span>
          <span>{lastUpdated ? `更新于 ${formatClock(lastUpdated)} · 每 2 秒刷新` : '正在加载…'}</span>
        </div>
      </div>
    </div>
  );
}
