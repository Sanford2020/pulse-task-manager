import { Command, Copy, Minus, Square, X } from 'lucide-react';
import iconUrl from '../assets/icon.png';
import type { AgentStatus, Snapshot, WindowState } from '../types';
import { formatClock } from '../utils/format';

export function Titlebar({
  viewLabel,
  snapshot,
  agentStatus,
  windowState,
  onMinimize,
  onToggleMaximize,
  onClose,
  onOpenPalette
}: {
  viewLabel: string;
  snapshot: Snapshot | null;
  agentStatus: AgentStatus;
  windowState: WindowState;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onOpenPalette: () => void;
}) {
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <img src={iconUrl} alt="" className="titlebar-logo" draggable={false} />
        <div className="titlebar-brand-text">
          <span className="titlebar-name">PULSE</span>
          <span className="titlebar-sub">SYSTEM CONTROL</span>
        </div>
      </div>
      <div className="titlebar-center">
        <span className="titlebar-crumb">{viewLabel}</span>
        <span className="titlebar-divider" />
        <span className="titlebar-host">实时系统遥测</span>
      </div>
      <div className="titlebar-right no-drag">
        <button type="button" className="titlebar-palette" onClick={onOpenPalette} title="打开命令面板 (Ctrl+K)">
          <Command size={13} />
          <span>快速跳转</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className={`titlebar-live ${agentStatus.connected ? 'is-live' : 'is-down'}`}>
          <span className="live-dot" />
          <span>{agentStatus.connected ? formatClock(snapshot?.ts ?? Date.now()) : '重连中'}</span>
        </div>
        <div className="window-controls">
          <button type="button" className="win-btn" onClick={onMinimize} aria-label="最小化" title="最小化">
            <Minus size={16} />
          </button>
          <button
            type="button"
            className="win-btn"
            onClick={onToggleMaximize}
            aria-label={windowState.maximized ? '还原' : '最大化'}
            title={windowState.maximized ? '还原' : '最大化'}
          >
            {windowState.maximized ? <Copy size={14} /> : <Square size={13} />}
          </button>
          <button type="button" className="win-btn win-btn-close" onClick={onClose} aria-label="关闭" title="关闭">
            <X size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
