import {
  Clock,
  Copy,
  Cpu,
  FileText,
  FolderOpen,
  Gpu,
  HardDrive,
  ListTree,
  MemoryStick,
  Pause,
  Play,
  ShieldAlert,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import type { ProcessDetail, ProcessInfo, StaticInfo } from '../types';
import { Sparkline } from './Charts';
import { ProcIcon } from './ProcessIcon';
import { Badge } from './ui';
import {
  displayName,
  formatBytes,
  formatDateTime,
  formatRate,
  isCriticalProcess,
  timeAgo
} from '../utils/format';

const PRIORITY_TO_KEY: Record<string, string> = {
  '低': 'idle',
  '低于正常': 'belowNormal',
  '正常': 'normal',
  '高于正常': 'aboveNormal',
  '高': 'high',
  '实时': 'realtime'
};

function shortUser(user: string): string {
  if (!user) return '—';
  const parts = user.split('\\');
  return parts[parts.length - 1] || user;
}

export function ProcessDrawer({
  proc,
  detail,
  loadingDetail,
  history,
  staticInfo,
  descendants,
  onClose,
  onKill,
  onSuspend,
  onEfficiency,
  onPriority,
  onOpenFolder,
  onCopy
}: {
  proc: ProcessInfo;
  detail: ProcessDetail | null;
  loadingDetail: boolean;
  history: number[];
  staticInfo: StaticInfo | null;
  descendants: number;
  onClose: () => void;
  onKill: (tree: boolean) => void;
  onSuspend: () => void;
  onEfficiency: () => void;
  onPriority: (priority: string) => void;
  onOpenFolder: (path: string) => void;
  onCopy: (text: string, label?: string) => void;
}) {
  const path = detail?.path || proc.path || '';
  const commandLine = detail?.commandLine || '';
  const critical = isCriticalProcess(proc.name);
  const priorityKey = PRIORITY_TO_KEY[proc.priority] || 'normal';
  const ioRate = proc.readBps + proc.writeBps;

  return (
    <aside className="proc-drawer card">
      <div className="drawer-head">
        <ProcIcon name={proc.name} path={path || proc.path} size={46} />
        <div className="drawer-title-block">
          <div className="drawer-title-row">
            <h2 title={proc.name}>{displayName(proc.name)}</h2>
            <button type="button" className="icon-btn drawer-close" onClick={onClose} aria-label="关闭详情">
              <X size={17} />
            </button>
          </div>
          <div className="drawer-subtitle" title={proc.title || proc.name}>
            {proc.title || proc.name}
          </div>
          <div className="drawer-badges">
            <Badge tone="muted">PID {proc.pid}</Badge>
            {proc.suspended && <Badge tone="warn" dot>已挂起</Badge>}
            {proc.eco && <Badge tone="success" dot>效率模式</Badge>}
            {critical && <Badge tone="danger" dot>关键进程</Badge>}
            {proc.session === 0 && !critical && <Badge tone="muted">会话 0</Badge>}
          </div>
        </div>
      </div>

      {critical && (
        <div className="drawer-warning">
          <ShieldAlert size={15} />
          <span>这是 Windows 关键系统进程，结束它可能导致系统不稳定或重启。</span>
        </div>
      )}

      <div className="drawer-action-grid">
        <button type="button" className="drawer-action action-danger" onClick={() => onKill(false)}>
          <Trash2 size={15} />
          <span>结束任务</span>
        </button>
        <button type="button" className="drawer-action action-danger-soft" onClick={() => onKill(true)}>
          <ListTree size={15} />
          <span>结束进程树{descendants > 0 ? ` (${descendants})` : ''}</span>
        </button>
        <button type="button" className="drawer-action" onClick={onSuspend}>
          {proc.suspended ? <Play size={15} /> : <Pause size={15} />}
          <span>{proc.suspended ? '恢复进程' : '挂起进程'}</span>
        </button>
        <button type="button" className={`drawer-action ${proc.eco ? 'is-active' : ''}`} onClick={onEfficiency}>
          <Zap size={15} />
          <span>{proc.eco ? '关闭效率模式' : '效率模式'}</span>
        </button>
      </div>

      <div className="drawer-section">
        <div className="drawer-section-title">资源占用</div>
        <div className="drawer-resource-grid">
          <div className="drawer-resource is-wide">
            <div className="drawer-resource-head">
              <span className="drawer-resource-label"><Cpu size={13} />CPU 使用率</span>
              <strong style={{ color: '#22d3ee' }}>{proc.cpu.toFixed(1)}%</strong>
            </div>
            <div className="drawer-spark">
              {history.length > 1 ? (
                <Sparkline values={history} color="#22d3ee" height={40} strokeWidth={2} />
              ) : (
                <div className="drawer-spark-empty">等待下一次采样…</div>
              )}
            </div>
          </div>
          <div className="drawer-resource">
            <span className="drawer-resource-label"><MemoryStick size={13} />内存</span>
            <strong>{formatBytes(proc.mem)}</strong>
            <small>私有 {formatBytes(proc.private)}</small>
          </div>
          <div className="drawer-resource">
            <span className="drawer-resource-label"><HardDrive size={13} />磁盘 I/O</span>
            <strong>{formatRate(ioRate)}</strong>
            <small>读 {formatRate(proc.readBps)} · 写 {formatRate(proc.writeBps)}</small>
          </div>
          <div className="drawer-resource">
            <span className="drawer-resource-label"><Gpu size={13} />GPU</span>
            <strong style={{ color: proc.gpu > 0.05 ? '#fbbf24' : undefined }}>{proc.gpu > 0.05 ? `${proc.gpu.toFixed(1)}%` : '—'}</strong>
            <small>{proc.gpuMem > 0 ? `显存 ${formatBytes(proc.gpuMem)}` : '无独立显存统计'}</small>
          </div>
          <div className="drawer-resource">
            <span className="drawer-resource-label"><ListTree size={13} />线程 / 句柄</span>
            <strong>{proc.threads} <span className="slash">/</span> {proc.handles}</strong>
            <small>网络套接字 {proc.connections}</small>
          </div>
        </div>
      </div>

      <div className="drawer-section">
        <div className="drawer-section-title">优先级与调度</div>
        <div className="drawer-field-row">
          <label htmlFor="priority-select">CPU 优先级</label>
          <select
            id="priority-select"
            className="select select-sm"
            value={priorityKey}
            onChange={event => onPriority(event.target.value)}
          >
            <option value="idle">低</option>
            <option value="belowNormal">低于正常</option>
            <option value="normal">正常</option>
            <option value="aboveNormal">高于正常</option>
            <option value="high">高</option>
            <option value="realtime">实时</option>
          </select>
        </div>
        <div className="drawer-kv-grid">
          <div><span>会话 ID</span><strong>{proc.session}</strong></div>
          <div><span>基准优先级</span><strong>{proc.basePriority}</strong></div>
          <div><span>启动时间</span><strong title={formatDateTime(proc.startTime)}>{proc.startTime ? timeAgo(proc.startTime) : '—'}</strong></div>
          <div><span>归属用户</span><strong title={proc.user || ''}>{shortUser(detail?.user || proc.user)}</strong></div>
        </div>
      </div>

      <div className="drawer-section">
        <div className="drawer-section-title">进程标识</div>
        <div className="drawer-kv">
          <span>文件名</span>
          <strong className="mono">{proc.name}</strong>
        </div>
        <div className="drawer-kv">
          <span>父进程</span>
          <strong>PID {proc.ppid}</strong>
        </div>
        <div className="drawer-kv">
          <span>启动时间</span>
          <strong>{formatDateTime(proc.startTime)}</strong>
        </div>
        <div className="drawer-kv">
          <span>完整用户</span>
          <strong title={proc.user || ''}>{detail?.user || proc.user || '—'}</strong>
        </div>
      </div>

      <div className="drawer-section">
        <div className="drawer-section-title">可执行文件</div>
        <div className="drawer-path-block">
          <div className="drawer-path-label">
            <span><FolderOpen size={13} />安装路径</span>
            {path && (
              <span className="drawer-path-actions">
                <button type="button" className="mini-icon-btn" title="复制路径" onClick={() => onCopy(path, '路径')}>
                  <Copy size={13} />
                </button>
                <button type="button" className="mini-icon-btn" title="打开文件位置" onClick={() => onOpenFolder(path)}>
                  <FolderOpen size={13} />
                </button>
              </span>
            )}
          </div>
          <div className={`drawer-path ${path ? '' : 'is-empty'}`}>{path || '—'}</div>
        </div>
        <div className="drawer-path-block">
          <div className="drawer-path-label">
            <span><FileText size={13} />命令行</span>
            {commandLine && (
              <span className="drawer-path-actions">
                <button type="button" className="mini-icon-btn" title="复制命令行" onClick={() => onCopy(commandLine, '命令行')}>
                  <Copy size={13} />
                </button>
              </span>
            )}
          </div>
          <div className={`drawer-path drawer-cmdline ${commandLine ? '' : 'is-empty'}`}>
            {loadingDetail ? '正在读取…' : commandLine || '（无可读取的命令行信息）'}
          </div>
        </div>
        {(detail?.description || detail?.company || detail?.fileVersion) && (
          <div className="drawer-kv-grid drawer-version-grid">
            {detail?.description && <div className="is-wide"><span>文件描述</span><strong>{detail.description}</strong></div>}
            {detail?.company && <div><span>发行商</span><strong>{detail.company}</strong></div>}
            {detail?.fileVersion && <div><span>文件版本</span><strong>{detail.fileVersion}</strong></div>}
          </div>
        )}
      </div>

      <div className="drawer-section">
        <div className="drawer-section-title">累计 I/O</div>
        <div className="drawer-kv-grid">
          <div><span>读取总量</span><strong>{formatBytes(proc.ioRead)}</strong></div>
          <div><span>写入总量</span><strong>{formatBytes(proc.ioWrite)}</strong></div>
          <div><span>工作集</span><strong>{formatBytes(proc.mem)}</strong></div>
          <div><span>私有字节</span><strong>{formatBytes(proc.private)}</strong></div>
        </div>
      </div>

      <div className="drawer-foot">
        <Clock size={12} />
        <span>{staticInfo?.hostname || '本机'} · 数据每秒自动更新</span>
      </div>
    </aside>
  );
}
