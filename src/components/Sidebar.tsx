import {
  Activity,
  LayoutDashboard,
  ListTree,
  Monitor,
  Network,
  Rocket,
  Server,
  Settings2,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { Snapshot, StaticInfo, ViewKey } from '../types';
import { formatUptimeCompact } from '../utils/format';

interface NavItem {
  key: ViewKey;
  label: string;
  icon: ReactNode;
  badge?: ReactNode;
}

export function Sidebar({
  view,
  onNavigate,
  snapshot,
  staticInfo,
  onRelaunchAdmin
}: {
  view: ViewKey;
  onNavigate: (view: ViewKey) => void;
  snapshot: Snapshot | null;
  staticInfo: StaticInfo | null;
  onRelaunchAdmin: () => void;
}) {
  const monitorItems: NavItem[] = [
    { key: 'overview', label: '系统总览', icon: <LayoutDashboard size={17} /> },
    { key: 'performance', label: '性能监视', icon: <Activity size={17} /> },
    {
      key: 'processes',
      label: '进程管理',
      icon: <ListTree size={17} />,
      badge: snapshot ? snapshot.processes.length : undefined
    },
    { key: 'network', label: '网络连接', icon: <Network size={17} /> }
  ];
  const systemItems: NavItem[] = [
    { key: 'startup', label: '启动应用', icon: <Rocket size={17} /> },
    { key: 'services', label: 'Windows 服务', icon: <Server size={17} /> },
    { key: 'system', label: '系统信息', icon: <Monitor size={17} /> },
    { key: 'settings', label: '设置', icon: <Settings2 size={17} /> }
  ];

  const renderItem = (item: NavItem) => (
    <button
      key={item.key}
      type="button"
      className={`nav-item ${view === item.key ? 'is-active' : ''}`}
      onClick={() => onNavigate(item.key)}
    >
      <span className="nav-icon">{item.icon}</span>
      <span className="nav-label">{item.label}</span>
      {item.badge != null && <span className="nav-badge">{item.badge}</span>}
    </button>
  );

  const isAdmin = staticInfo?.isAdmin ?? false;

  return (
    <aside className="sidebar">
      <nav className="sidebar-nav" aria-label="主导航">
        <div className="nav-section-label">监控中心</div>
        {monitorItems.map(renderItem)}
        <div className="nav-section-label nav-section-gap">系统管理</div>
        {systemItems.map(renderItem)}
      </nav>

      <div className="sidebar-footer">
        <div className={`power-card ${isAdmin ? 'is-admin' : ''}`}>
          <div className="power-card-top">
            <div className="power-card-icon">
              {isAdmin ? <ShieldCheck size={17} /> : <ShieldAlert size={17} />}
            </div>
            <div className="power-card-text">
              <div className="power-card-title">{isAdmin ? '管理员权限' : '标准权限'}</div>
              <div className="power-card-sub">{isAdmin ? '系统操作已完全解锁' : '部分系统操作受限'}</div>
            </div>
          </div>
          {!isAdmin && (
            <button type="button" className="power-card-btn" onClick={onRelaunchAdmin}>
              <ShieldCheck size={13} />
              <span>以管理员身份重启</span>
            </button>
          )}
        </div>
        <div className="sidebar-meta">
          <div className="sidebar-meta-row">
            <span>设备</span>
            <span className="sidebar-meta-value" title={staticInfo?.hostname || ''}>
              {staticInfo?.hostname || '—'}
            </span>
          </div>
          <div className="sidebar-meta-row">
            <span>运行时间</span>
            <span className="sidebar-meta-value">{snapshot ? formatUptimeCompact(snapshot.uptimeSec) : '—'}</span>
          </div>
          <div className="sidebar-version">PULSE v{staticInfo?.appVersion || '1.0.1'}</div>
        </div>
      </div>
    </aside>
  );
}
