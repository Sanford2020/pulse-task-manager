import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Info,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Square,
  X
} from 'lucide-react';
import type { ServiceInfo, StaticInfo } from '../types';
import { Badge, ConfirmDialog, EmptyState } from '../components/ui';
import {
  formatNum,
  serviceStartTypeLabel,
  serviceStatusLabel
} from '../utils/format';

type ServiceFilter = 'all' | 'running' | 'stopped';

const RUNNING_STATES = new Set(['Running', 'StartPending', 'PausePending', 'Paused', 'ContinuePending']);

function isActive(status: string): boolean {
  return RUNNING_STATES.has(status);
}

function statusTone(status: string): 'success' | 'warn' | 'muted' | 'danger' {
  if (status === 'Running') return 'success';
  if (status === 'Stopped') return 'muted';
  if (status === 'Paused') return 'warn';
  return 'warn';
}

function startTypeTone(startType: string): 'info' | 'muted' | 'warn' | 'violet' | 'default' {
  switch (startType) {
    case 'auto':
    case 'autoDelayed': return 'info';
    case 'manual': return 'muted';
    case 'disabled': return 'warn';
    default: return 'default';
  }
}

export function Services({
  staticInfo,
  onCommand,
  notify,
  onRelaunchAdmin,
  onCopy
}: {
  staticInfo: StaticInfo | null;
  onCommand: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  notify: (kind: 'success' | 'error' | 'info', title: string, detail?: string) => void;
  onRelaunchAdmin: () => void;
  onCopy: (text: string, label?: string) => void;
}) {
  const [items, setItems] = useState<ServiceInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ServiceFilter>('all');
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ service: ServiceInfo; op: 'stop' | 'restart' } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    if (mode === 'initial') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);
    setError(null);
    try {
      const result = await onCommand('services-list');
      const list: ServiceInfo[] = Array.isArray(result) ? result : [];
      setItems(list);
      setSelectedName(prev => {
        if (prev && list.some(s => s.name === prev)) return prev;
        return list.find(s => s.status === 'Running')?.name || list[0]?.name || null;
      });
    } catch (err: any) {
      setError(err?.message || '无法枚举 Windows 服务');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onCommand]);

  useEffect(() => {
    void load('initial');
  }, [load]);

  const runningCount = items.filter(s => isActive(s.status)).length;
  const stoppedCount = items.length - runningCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(s => {
      if (filter === 'running' && !isActive(s.status)) return false;
      if (filter === 'stopped' && s.status !== 'Stopped') return false;
      if (!q) return true;
      const haystack = `${s.displayName} ${s.name} ${s.description} ${s.pid} ${s.startType}`.toLowerCase();
      return q.split(/\s+/).every(token => haystack.includes(token));
    });
  }, [items, query, filter]);

  const selected = selectedName ? items.find(s => s.name === selectedName) || null : null;

  const handleStart = async (service: ServiceInfo) => {
    if (busyKey) return;
    setBusyKey(`start:${service.name}`);
    try {
      const result = await onCommand('service-action', { name: service.name, op: 'start' });
      notify('success', result?.message || '服务已启动', service.displayName);
    } catch (err: any) {
      notify('error', '无法启动服务', err?.message || String(err));
    } finally {
      setBusyKey(null);
      await load('silent');
    }
  };

  const changeStartType = async (service: ServiceInfo, startType: string) => {
    if (busyKey) return;
    setBusyKey(`type:${service.name}`);
    try {
      const result = await onCommand('service-action', { name: service.name, op: 'startType', startType });
      notify('success', result?.message || '启动类型已更新', `${service.displayName} → ${serviceStartTypeLabel(startType)}`);
    } catch (err: any) {
      notify('error', '无法修改启动类型', err?.message || String(err));
    } finally {
      setBusyKey(null);
      await load('silent');
    }
  };

  const executeConfirm = async () => {
    if (!confirm) return;
    setConfirmBusy(true);
    const { service, op } = confirm;
    const key = `${op}:${service.name}`;
    setBusyKey(key);
    try {
      const result = await onCommand('service-action', { name: service.name, op });
      notify('success', result?.message || '服务操作已完成', service.displayName);
    } catch (err: any) {
      notify('error', op === 'stop' ? '无法停止服务' : '无法重启服务', err?.message || String(err));
    } finally {
      setConfirmBusy(false);
      setConfirm(null);
      setBusyKey(null);
      await load('silent');
    }
  };

  const confirmIsStop = confirm?.op === 'stop';

  return (
    <div className="view services">
      <div className="view-head">
        <div>
          <div className="eyebrow">SERVICES · 系统服务</div>
          <h1>Windows 服务</h1>
          <p className="view-sub">
            {formatNum(items.length)} 个服务 · {formatNum(runningCount)} 个运行中 · {formatNum(stoppedCount)} 个已停止
          </p>
        </div>
        <div className="view-head-actions services-head-actions">
          <div className="search-box search-box-sm">
            <Search size={14} />
            <input
              type="text"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="搜索服务名称、描述或 PID…"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
                <X size={12} />
              </button>
            )}
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => void load('refresh')} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
            <span>刷新</span>
          </button>
        </div>
      </div>

      {!staticInfo?.isAdmin ? (
        <div className="banner banner-warn services-banner">
          <div className="banner-icon"><ShieldAlert size={17} /></div>
          <div className="banner-copy">
            <strong>部分服务操作需要管理员权限</strong>
            <span>启动、停止、重启服务或修改启动类型时，Windows 可能拒绝标准权限请求。</span>
          </div>
          <button type="button" className="btn btn-warn btn-sm" onClick={onRelaunchAdmin}>
            <ShieldCheck size={14} />
            <span>以管理员身份重启</span>
          </button>
        </div>
      ) : (
        <div className="banner banner-ok services-banner">
          <div className="banner-icon"><ShieldCheck size={17} /></div>
          <div className="banner-copy">
            <strong>管理员权限已启用</strong>
            <span>你可以启动、停止、重启服务并调整启动类型。</span>
          </div>
        </div>
      )}

      <div className="service-workspace">
        <div className="card service-table-card">
          <div className="service-toolbar">
            <div className="filter-chips">
              {(
                [
                  ['all', '全部', items.length],
                  ['running', '运行中', runningCount],
                  ['stopped', '已停止', stoppedCount]
                ] as Array<[ServiceFilter, string, number]>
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
            <span className="sort-note">显示 {formatNum(filtered.length)} 个服务</span>
          </div>

          <div className="service-thead service-grid">
            <span>服务名称</span>
            <span>状态</span>
            <span>启动类型</span>
            <span className="align-right">PID</span>
          </div>

          <div className="service-scroll">
            {loading ? (
              <div className="skeleton-list">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="skeleton-row">
                    <span className="skeleton skeleton-icon" />
                    <span className="skeleton-copy">
                      <span className="skeleton skeleton-line" style={{ width: `${30 + (index % 4) * 10}%` }} />
                      <span className="skeleton skeleton-line skeleton-sm" style={{ width: `${55 + (index % 3) * 9}%` }} />
                    </span>
                    <span className="skeleton skeleton-pill" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <EmptyState
                icon={<Info size={22} />}
                title="无法读取服务列表"
                description={error}
                action={<button type="button" className="btn btn-primary btn-sm" onClick={() => void load('initial')}>重试</button>}
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={<Server size={22} />}
                title="没有匹配的服务"
                description="尝试调整搜索关键词或状态筛选。"
                action={
                  query || filter !== 'all' ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setFilter('all'); }}>清除筛选</button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map(service => {
                const active = isActive(service.status);
                return (
                  <button
                    key={service.name}
                    type="button"
                    className={`service-row service-grid ${selectedName === service.name ? 'is-selected' : ''}`}
                    onClick={() => setSelectedName(service.name)}
                  >
                    <div className="service-name-cell">
                      <span className={`service-dot ${active ? 'is-running' : ''}`} />
                      <div className="service-name-block">
                        <strong>{service.displayName}</strong>
                        <span>{service.name}{service.description ? ` · ${service.description}` : ''}</span>
                      </div>
                    </div>
                    <div>
                      <Badge tone={statusTone(service.status)} dot>{serviceStatusLabel(service.status)}</Badge>
                    </div>
                    <div>
                      <Badge tone={startTypeTone(service.startType)}>{serviceStartTypeLabel(service.startType)}</Badge>
                    </div>
                    <div className="service-pid">{service.pid > 0 ? service.pid : '—'}</div>
                  </button>
                );
              })
            )}
          </div>
          <div className="table-foot">
            <span>单击服务查看详情并执行启动 / 停止 / 重启操作</span>
            <span>更改将立即写入 Windows 服务控制管理器</span>
          </div>
        </div>

        {selected && (
          <aside className="service-drawer card">
            <div className="service-drawer-head">
              <div className="service-drawer-icon"><Server size={22} /></div>
              <div className="service-drawer-title">
                <div className="eyebrow">WINDOWS SERVICE</div>
                <h2 title={selected.displayName}>{selected.displayName}</h2>
                <div className="service-drawer-meta">
                  <Badge tone={statusTone(selected.status)} dot>{serviceStatusLabel(selected.status)}</Badge>
                  <Badge tone={startTypeTone(selected.startType)}>{serviceStartTypeLabel(selected.startType)}</Badge>
                </div>
              </div>
            </div>

            <div className="service-drawer-name">
              <span>服务标识</span>
              <div>
                <code>{selected.name}</code>
                <button type="button" className="mini-icon-btn" title="复制服务名" onClick={() => onCopy(selected.name, '服务名')}>
                  <Copy size={13} />
                </button>
              </div>
            </div>

            <p className="service-description">{selected.description || '此服务没有提供描述信息。'}</p>

            <div className="service-actions">
              <button
                type="button"
                className="drawer-action action-primary"
                disabled={!selected.canStart || busyKey != null}
                onClick={() => void handleStart(selected)}
              >
                <Play size={15} />
                <span>{busyKey === `start:${selected.name}` ? '启动中…' : '启动'}</span>
              </button>
              <button
                type="button"
                className="drawer-action action-danger-soft"
                disabled={!isActive(selected.status) || !selected.canStop || busyKey != null}
                onClick={() => setConfirm({ service: selected, op: 'stop' })}
              >
                <Square size={13} />
                <span>{busyKey === `stop:${selected.name}` ? '停止中…' : '停止'}</span>
              </button>
              <button
                type="button"
                className="drawer-action"
                disabled={!isActive(selected.status) || busyKey != null}
                onClick={() => setConfirm({ service: selected, op: 'restart' })}
              >
                <RotateCcw size={14} />
                <span>{busyKey === `restart:${selected.name}` ? '重启中…' : '重启'}</span>
              </button>
            </div>

            <div className="service-divider" />

            <div className="drawer-field-row">
              <label htmlFor="service-start-type">启动类型</label>
              <select
                id="service-start-type"
                className="select select-sm"
                value={selected.startType}
                disabled={busyKey != null || !['auto', 'autoDelayed', 'manual', 'disabled'].includes(selected.startType)}
                onChange={event => void changeStartType(selected, event.target.value)}
              >
                <option value="auto">自动</option>
                <option value="autoDelayed">自动（延迟启动）</option>
                <option value="manual">手动</option>
                <option value="disabled">已禁用</option>
              </select>
            </div>
            <div className="service-hint">修改启动类型将决定该服务在 Windows 启动时是否自动运行。</div>

            <div className="drawer-kv-grid service-kv-grid">
              <div><span>进程 PID</span><strong>{selected.pid > 0 ? selected.pid : '未运行'}</strong></div>
              <div><span>允许停止</span><strong>{selected.canStop ? '是' : '否'}</strong></div>
              <div><span>当前状态</span><strong>{serviceStatusLabel(selected.status)}</strong></div>
              <div><span>启动模式</span><strong>{serviceStartTypeLabel(selected.startType)}</strong></div>
            </div>

            {!staticInfo?.isAdmin && (
              <div className="drawer-warning service-drawer-warning">
                <ShieldAlert size={15} />
                <span>当前为标准权限。系统服务的控制请求可能被 Windows 拒绝，请以管理员身份运行 Pulse。</span>
              </div>
            )}
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={confirm != null}
        title={confirmIsStop ? '停止 Windows 服务？' : '重启 Windows 服务？'}
        description={
          confirm
            ? confirmIsStop
              ? `将停止「${confirm.service.displayName}」，依赖它的程序或系统功能可能暂时不可用。`
              : `将重新启动「${confirm.service.displayName}」，服务会短暂中断。`
            : ''
        }
        confirmLabel={confirmIsStop ? '停止服务' : '重启服务'}
        danger={confirmIsStop}
        busy={confirmBusy}
        onCancel={() => { if (!confirmBusy) setConfirm(null); }}
        onConfirm={() => void executeConfirm()}
      >
        {confirm && (
          <div className="confirm-proc">
            <div className="confirm-service-icon"><Server size={18} /></div>
            <div>
              <strong>{confirm.service.displayName}</strong>
              <span>{confirm.service.name} · 启动类型：{serviceStartTypeLabel(confirm.service.startType)}</span>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
