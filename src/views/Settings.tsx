import { useState } from 'react';
import {
  Clipboard,
  Command,
  FileJson,
  Gauge,
  Info,
  Keyboard,
  Lock,
  Monitor,
  Pin,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import iconUrl from '../assets/icon.png';
import type { Snapshot, StaticInfo, WindowState } from '../types';
import { Badge, Kbd, Toggle } from '../components/ui';
import { formatBytes, formatUptime } from '../utils/format';

export function Settings({
  staticInfo,
  snapshot,
  windowState,
  appVersion,
  onSetAlwaysOnTop,
  onSetAutoLaunch,
  onRelaunchAdmin,
  onExportReport,
  onCopy
}: {
  staticInfo: StaticInfo;
  snapshot: Snapshot;
  windowState: WindowState;
  appVersion: string;
  onSetAlwaysOnTop: (value: boolean) => Promise<void>;
  onSetAutoLaunch: (value: boolean) => Promise<void>;
  onRelaunchAdmin: () => void;
  onExportReport: () => void;
  onCopy: (text: string, label?: string) => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const withBusy = async (key: string, action: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await action();
    } finally {
      setBusyKey(null);
    }
  };

  const summary = [
    'Pulse 系统摘要',
    `设备：${staticInfo.hostname}`,
    `系统：${staticInfo.os.name} ${staticInfo.os.version} (${staticInfo.os.build}) ${staticInfo.os.arch}`,
    `处理器：${staticInfo.cpu.name}（${staticInfo.cpu.physicalCores} 核 / ${staticInfo.cpu.logicalCores} 线程）`,
    `内存：${formatBytes(snapshot.mem.used)} / ${formatBytes(snapshot.mem.total)}（${snapshot.mem.percent.toFixed(1)}%）`,
    `显卡：${staticInfo.primaryGpu.name}${staticInfo.primaryGpu.vramTotal > 0 ? ` · ${formatBytes(staticInfo.primaryGpu.vramTotal)}` : ''}`,
    `主板：${staticInfo.board.manufacturer} ${staticInfo.board.product}`,
    `运行时间：${formatUptime(snapshot.uptimeSec)}`,
    `当前负载：CPU ${snapshot.cpu.total.toFixed(1)}% · 内存 ${snapshot.mem.percent.toFixed(1)}% · GPU ${snapshot.gpu.util.toFixed(1)}%`
  ].join('\n');

  return (
    <div className="view settings">
      <div className="view-head">
        <div>
          <div className="eyebrow">SETTINGS · 偏好设置</div>
          <h1>设置</h1>
          <p className="view-sub">调整 Pulse 的窗口行为、系统权限与诊断选项</p>
        </div>
        <div className="view-head-actions">
          <Badge tone="success" dot>本地模式 · 无云端依赖</Badge>
        </div>
      </div>

      <div className="settings-grid">
        <section className="card settings-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-cyan"><Monitor size={17} /></span>
              <div>
                <h3>窗口与启动</h3>
                <p>控制 Pulse 的显示方式与开机行为</p>
              </div>
            </div>
          </div>
          <div className="setting-row">
            <div className="setting-copy">
              <strong><Pin size={14} />始终置顶</strong>
              <span>让 Pulse 窗口保持在其他应用之上，方便随时查看系统状态。</span>
            </div>
            <Toggle
              checked={windowState.alwaysOnTop}
              disabled={busyKey === 'pin'}
              onChange={value => void withBusy('pin', () => onSetAlwaysOnTop(value))}
              label="始终置顶"
            />
          </div>
          <div className="setting-row">
            <div className="setting-copy">
              <strong><Rocket size={14} />开机自动启动</strong>
              <span>
                登录 Windows 后自动启动 Pulse。{!windowState.isPackaged && ' 当前为开发模式，此选项在安装版或便携版中生效。'}
              </span>
            </div>
            <Toggle
              checked={windowState.autoLaunch}
              disabled={busyKey === 'auto' || !windowState.isPackaged}
              onChange={value => void withBusy('auto', () => onSetAutoLaunch(value))}
              label="开机自动启动"
            />
          </div>
          <div className="setting-row setting-static">
            <div className="setting-copy">
              <strong><Gauge size={14} />遥测刷新频率</strong>
              <span>所有性能图表以 1 秒为间隔采样，最近保留 90 秒历史数据。</span>
            </div>
            <Badge tone="info">1 秒 / 次</Badge>
          </div>
        </section>

        <section className="card settings-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className={`spec-icon ${staticInfo.isAdmin ? 'spec-emerald' : 'spec-amber'}`}>
                {staticInfo.isAdmin ? <ShieldCheck size={17} /> : <ShieldAlert size={17} />}
              </span>
              <div>
                <h3>权限</h3>
                <p>系统级操作所需的 Windows 权限</p>
              </div>
            </div>
            <Badge tone={staticInfo.isAdmin ? 'success' : 'warn'} dot>{staticInfo.isAdmin ? '管理员' : '标准权限'}</Badge>
          </div>
          <div className="setting-copy setting-copy-block">
            <strong>{staticInfo.isAdmin ? '已以管理员身份运行' : '部分操作受 Windows 保护'}</strong>
            <span>
              {staticInfo.isAdmin
                ? '你可以管理所有 Windows 服务、系统级启动项以及受保护的系统进程。请谨慎操作关键服务。'
                : '标准权限下可查看全部遥测并结束当前用户的应用进程。停止系统服务、修改系统级启动项等操作可能需要管理员权限。'}
            </span>
          </div>
          {!staticInfo.isAdmin && (
            <button type="button" className="btn btn-primary settings-action-btn" onClick={onRelaunchAdmin}>
              <ShieldCheck size={15} />
              <span>以管理员身份重启 Pulse</span>
            </button>
          )}
          <div className="settings-note">
            <Lock size={13} />
            <span>提权将通过 Windows UAC 完成，Pulse 不会保存或绕过任何凭据。</span>
          </div>
        </section>

        <section className="card settings-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-violet"><FileJson size={17} /></span>
              <div>
                <h3>诊断与数据</h3>
                <p>导出当前系统快照用于排查问题</p>
              </div>
            </div>
          </div>
          <div className="setting-copy setting-copy-block">
            <strong>诊断报告</strong>
            <span>导出包含硬件信息、实时指标与 CPU 占用前 40 名进程的 JSON 文件，所有内容只保存在你选择的位置。</span>
          </div>
          <div className="settings-button-row">
            <button type="button" className="btn btn-primary" onClick={onExportReport}>
              <FileJson size={15} />
              <span>导出诊断报告</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onCopy(summary, '系统摘要')}>
              <Clipboard size={15} />
              <span>复制系统摘要</span>
            </button>
          </div>
          <div className="settings-note">
            <Lock size={13} />
            <span>Pulse 不包含遥测上报、账户系统或联网检查，所有数据都留在本机。</span>
          </div>
        </section>

        <section className="card settings-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-blue"><Keyboard size={17} /></span>
              <div>
                <h3>键盘快捷键</h3>
                <p>更快地在 Pulse 中导航与操作</p>
              </div>
            </div>
          </div>
          <div className="shortcut-list">
            <div className="shortcut-row"><span>打开命令面板</span><span><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span></div>
            <div className="shortcut-row"><span>搜索进程</span><span><Kbd>Ctrl</Kbd><Kbd>F</Kbd></span></div>
            <div className="shortcut-row"><span>关闭弹窗 / 抽屉 / 搜索</span><span><Kbd>Esc</Kbd></span></div>
            <div className="shortcut-row"><span>切换视图（总览 → 设置）</span><span><Kbd>Ctrl</Kbd><Kbd>1</Kbd> … <Kbd>8</Kbd></span></div>
            <div className="shortcut-row"><span>进程快捷操作</span><span><Kbd>右键</Kbd></span></div>
          </div>
        </section>

        <section className="card settings-card settings-about">
          <div className="about-brand">
            <img src={iconUrl} alt="" className="about-logo" draggable={false} />
            <div>
              <div className="about-name">PULSE</div>
              <div className="about-tagline">极客级 Windows 任务管理器与系统控制中心</div>
            </div>
            <Badge tone="info">v{appVersion}</Badge>
          </div>
          <p className="about-desc">
            用原生 Windows 遥测与硬件计数器，把进程、性能、服务、启动项、网络连接与智能洞察整合到一个低开销、现代化的控制中心里。
          </p>
          <div className="about-features">
            <span><Sparkles size={13} />原生内核级采样</span>
            <span><Command size={13} />1 秒实时刷新</span>
            <span><Lock size={13} />100% 本地处理</span>
            <span><Gauge size={13} />90 秒历史趋势</span>
          </div>
          <div className="about-foot">
            <Info size={13} />
            <span>Pulse Task Manager · Built for Windows 11 · 无驱动、无联网、无遥测上报</span>
          </div>
        </section>
      </div>
    </div>
  );
}
