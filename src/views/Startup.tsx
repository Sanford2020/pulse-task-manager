import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  FolderOpen,
  Info,
  Lock,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  X
} from 'lucide-react';
import type { StartupItem, StaticInfo } from '../types';
import { ProcIcon } from '../components/ProcessIcon';
import { Badge, EmptyState, Toggle } from '../components/ui';
import { formatNum } from '../utils/format';

type StartupFilter = 'all' | 'enabled' | 'disabled';

export function Startup({
  staticInfo,
  onCommand,
  notify,
  onOpenFolder,
  onCopy
}: {
  staticInfo: StaticInfo | null;
  onCommand: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  notify: (kind: 'success' | 'error' | 'info', title: string, detail?: string) => void;
  onOpenFolder: (path: string) => void;
  onCopy: (text: string, label?: string) => void;
}) {
  const [items, setItems] = useState<StartupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StartupFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    if (mode === 'initial') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);
    setError(null);
    try {
      const result = await onCommand('startup-list');
      setItems(Array.isArray(result) ? result : []);
    } catch (err: any) {
      setError(err?.message || '无法读取启动项');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onCommand]);

  useEffect(() => {
    void load('initial');
  }, [load]);

  const enabledCount = items.filter(i => i.enabled).length;
  const disabledCount = items.length - enabledCount;
  const lockedCount = items.filter(i => !i.canToggle).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(item => {
      if (filter === 'enabled' && !item.enabled) return false;
      if (filter === 'disabled' && item.enabled) return false;
      if (!q) return true;
      const haystack = `${item.name} ${item.valueName} ${item.command} ${item.location}`.toLowerCase();
      return q.split(/\s+/).every(token => haystack.includes(token));
    });
  }, [items, query, filter]);

  const handleToggle = async (item: StartupItem) => {
    if (!item.canToggle) {
      notify('info', '需要管理员权限', '系统级启动项需要以管理员身份运行 Pulse 才能修改。');
      return;
    }
    setBusyId(item.id);
    try {
      const result = await onCommand('startup-toggle', { id: item.id });
      if (Array.isArray(result)) setItems(result);
      notify('success', item.enabled ? `已禁用「${item.name}」` : `已启用「${item.name}」`, item.enabled ? '下次登录时不再自动启动' : '下次登录时将自动启动');
    } catch (err: any) {
      notify('error', '无法修改启动项', err?.message || String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="view startup">
      <div className="view-head">
        <div>
          <div className="eyebrow">STARTUP · 启动管理</div>
          <h1>启动应用</h1>
          <p className="view-sub">
            {items.length} 个启动项 · {enabledCount} 个已启用 · 管理登录 Windows 时自动运行的程序
          </p>
        </div>
        <div className="view-head-actions">
          <button type="button" className="btn btn-ghost" onClick={() => void load('refresh')} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
            <span>刷新</span>
          </button>
        </div>
      </div>

      <div className="banner banner-info startup-banner">
        <div className="banner-icon"><Rocket size={18} /></div>
        <div className="banner-copy">
          <strong>让开机更快一点</strong>
          <span>
            禁用不需要随系统启动的程序，可以缩短登录时间并减少后台资源占用。禁用不会删除程序，随时可以重新启用。
          </span>
        </div>
        <div className="startup-banner-stats">
          <div><span>已启用</span><strong style={{ color: '#22d3ee' }}>{enabledCount}</strong></div>
          <div><span>已禁用</span><strong style={{ color: '#94a3b8' }}>{disabledCount}</strong></div>
          <div><span>需管理员</span><strong style={{ color: '#fbbf24' }}>{lockedCount}</strong></div>
        </div>
      </div>

      {!staticInfo?.isAdmin && (
        <div className="banner banner-warn">
          <div className="banner-icon"><ShieldAlert size={17} /></div>
          <div className="banner-copy">
            <strong>当前为标准权限</strong>
            <span>用户级启动项可以随时开关；带有「需管理员」标记的系统级启动项需要以管理员身份运行 Pulse。</span>
          </div>
        </div>
      )}

      <div className="card startup-card">
        <div className="startup-toolbar">
          <div className="filter-chips">
            {(
              [
                ['all', '全部', items.length],
                ['enabled', '已启用', enabledCount],
                ['disabled', '已禁用', disabledCount]
              ] as Array<[StartupFilter, string, number]>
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
          <div className="search-box search-box-sm">
            <Search size={14} />
            <input
              type="text"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="搜索启动项或命令…"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <div className="startup-thead startup-grid">
          <span>名称与命令</span>
          <span>位置</span>
          <span>来源</span>
          <span>状态</span>
          <span className="align-right">操作</span>
        </div>

        <div className="startup-body">
          {loading ? (
            <div className="skeleton-list">
              {Array.from({ length: 7 }).map((_, index) => (
                <div key={index} className="skeleton-row">
                  <span className="skeleton skeleton-icon" />
                  <span className="skeleton-copy">
                    <span className="skeleton skeleton-line" style={{ width: `${35 + (index % 3) * 12}%` }} />
                    <span className="skeleton skeleton-line skeleton-sm" style={{ width: `${55 + (index % 4) * 8}%` }} />
                  </span>
                  <span className="skeleton skeleton-pill" />
                </div>
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={<Info size={22} />}
              title="无法读取启动项"
              description={error}
              action={<button type="button" className="btn btn-primary btn-sm" onClick={() => void load('initial')}>重试</button>}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Rocket size={22} />}
              title={query ? '没有匹配的启动项' : '暂无启动项'}
              description={query ? '试试其他关键词。' : '当前用户与系统中没有发现注册表 Run 项或启动文件夹项目。'}
              action={query ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery('')}>清除搜索</button> : undefined}
            />
          ) : (
            filtered.map(item => {
              const target = item.iconTarget || (item.source === 'folder' ? item.command : '');
              return (
                <div key={item.id} className={`startup-row startup-grid ${item.enabled ? '' : 'is-disabled'}`}>
                  <div className="startup-name-cell">
                    <ProcIcon name={item.name} path={target || undefined} size={32} />
                    <div className="startup-name-block">
                      <div className="startup-name-line">
                        <strong title={item.name}>{item.name}</strong>
                        <span className="startup-value-name">{item.valueName}</span>
                      </div>
                      <div className="startup-command" title={item.command}>{item.command || '—'}</div>
                    </div>
                  </div>
                  <div className="startup-location" title={item.location}>{item.location}</div>
                  <div className="startup-source">
                    <Badge tone={item.source === 'registry' ? 'info' : 'violet'}>{item.source === 'registry' ? '注册表' : '启动文件夹'}</Badge>
                    <span className="startup-scope">{item.scope === 'user' ? '当前用户' : '本机'}</span>
                  </div>
                  <div className="startup-state">
                    <Toggle
                      checked={item.enabled}
                      onChange={() => void handleToggle(item)}
                      disabled={busyId === item.id}
                      label={`切换 ${item.name}`}
                    />
                    <span className="startup-state-label">{busyId === item.id ? '处理中…' : item.enabled ? '已启用' : '已禁用'}</span>
                    {!item.canToggle && (
                      <span className="startup-lock" title="需要管理员权限">
                        <Lock size={12} />
                      </span>
                    )}
                  </div>
                  <div className="startup-actions">
                    <button
                      type="button"
                      className="mini-icon-btn"
                      title={target ? '打开文件位置' : '没有可定位的可执行文件'}
                      disabled={!target}
                      onClick={() => target && onOpenFolder(target)}
                    >
                      <FolderOpen size={15} />
                    </button>
                    <button type="button" className="mini-icon-btn" title="复制启动命令" onClick={() => onCopy(item.command, '启动命令')}>
                      <Copy size={15} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="table-foot">
          <span>显示 {formatNum(filtered.length)} / {formatNum(items.length)} 个启动项</span>
          <span>数据来源：注册表 Run 项与用户 / 公共启动文件夹</span>
        </div>
      </div>
    </div>
  );
}
