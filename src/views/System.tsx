import {
  CircuitBoard,
  Cpu,
  FileJson,
  Gpu,
  HardDrive,
  MemoryStick,
  Monitor,
  Network,
  Server,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import type { Snapshot, StaticInfo } from '../types';
import { Badge } from '../components/ui';
import {
  clamp,
  formatBytes,
  formatClock,
  formatDateTime,
  formatPercent,
  formatUptime,
  getOsShortName
} from '../utils/format';

function SpecRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="spec-row">
      <span>{label}</span>
      <strong className={mono ? 'mono' : ''} title={value}>{value || '—'}</strong>
    </div>
  );
}

export function System({
  staticInfo,
  snapshot,
  onExportReport,
  onRelaunchAdmin
}: {
  staticInfo: StaticInfo;
  snapshot: Snapshot;
  onExportReport: () => void;
  onRelaunchAdmin: () => void;
}) {
  const realGpus = staticInfo.gpus.filter(g => !g.isVirtual);
  const virtualGpuCount = staticInfo.gpus.length - realGpus.length;
  const physicalAdapters = staticInfo.networkAdapters.filter(a => !a.isVirtual);
  const virtualAdapters = staticInfo.networkAdapters.length - physicalAdapters.length;
  const { cpu, mem } = snapshot;
  const nvInfo = snapshot.gpu.devices?.find(d => d.source === 'nvml');
  const gpuMemoryNote =
    snapshot.gpu.memTotal >= 512 * 1024 * 1024
      ? `显存 ${formatBytes(snapshot.gpu.memUsed)} / ${formatBytes(snapshot.gpu.memTotal)}`
      : nvInfo && nvInfo.memTotal >= 512 * 1024 * 1024
        ? `独显显存 ${formatBytes(nvInfo.memUsed)} / ${formatBytes(nvInfo.memTotal)}`
        : '共享系统内存';

  return (
    <div className="view system">
      <div className="view-head">
        <div>
          <div className="eyebrow">SYSTEM · 设备与系统</div>
          <h1>系统信息</h1>
          <p className="view-sub">硬件规格、操作系统与运行环境一览</p>
        </div>
        <div className="view-head-actions">
          <button type="button" className="btn btn-ghost" onClick={onExportReport}>
            <FileJson size={15} />
            <span>导出诊断报告</span>
          </button>
        </div>
      </div>

      <div className="card system-hero">
        <div className="system-hero-main">
          <div className="system-hero-icon"><Monitor size={30} /></div>
          <div className="system-hero-copy">
            <div className="eyebrow">THIS DEVICE</div>
            <h2>{staticInfo.hostname}</h2>
            <p>
              {staticInfo.os.name}
              {staticInfo.os.version ? ` · ${staticInfo.os.version}` : ''}
              {staticInfo.os.build ? ` · 内部版本 ${staticInfo.os.build}` : ''}
            </p>
            <div className="system-hero-badges">
              <Badge tone="info"><Cpu size={12} /> {staticInfo.os.arch}</Badge>
              <Badge tone="muted">{staticInfo.user}</Badge>
              <Badge tone={staticInfo.isAdmin ? 'success' : 'warn'} dot>{staticInfo.isAdmin ? '管理员权限' : '标准权限'}</Badge>
              <Badge tone="violet">{getOsShortName(staticInfo)}</Badge>
            </div>
          </div>
        </div>
        <div className="system-hero-stats">
          <div>
            <span>本次运行时间</span>
            <strong>{formatUptime(snapshot.uptimeSec)}</strong>
            <small>启动于 {formatDateTime(staticInfo.bootTime)}</small>
          </div>
          <div>
            <span>当前时间</span>
            <strong>{formatClock(snapshot.ts)}</strong>
            <small>数据每秒刷新</small>
          </div>
          <div>
            <span>CPU 实时负载</span>
            <strong style={{ color: '#22d3ee' }}>{formatPercent(cpu.total, 1)}</strong>
            <small>{cpu.processCount} 个进程 · {cpu.threadCount} 个线程</small>
          </div>
        </div>
      </div>

      {!staticInfo.isAdmin && (
        <div className="banner banner-warn system-banner">
          <div className="banner-icon"><ShieldAlert size={17} /></div>
          <div className="banner-copy">
            <strong>当前以标准权限运行</strong>
            <span>部分系统服务、启动项以及受保护进程的控制操作需要管理员权限。</span>
          </div>
          <button type="button" className="btn btn-warn btn-sm" onClick={onRelaunchAdmin}>
            <ShieldCheck size={14} />
            <span>以管理员身份重启</span>
          </button>
        </div>
      )}

      <div className="system-grid">
        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-cyan"><Cpu size={17} /></span>
              <div>
                <h3>处理器</h3>
                <p>{staticInfo.cpu.manufacturer} · x64 架构</p>
              </div>
            </div>
            <Badge tone="info">{cpu.logicalCores} 线程</Badge>
          </div>
          <div className="spec-highlight">{staticInfo.cpu.name}</div>
          <div className="spec-usage-line">
            <span>实时利用率</span>
            <strong style={{ color: '#22d3ee' }}>{formatPercent(cpu.total, 1)}</strong>
          </div>
          <div className="mini-track spec-track">
            <div className="mini-fill" style={{ width: `${clamp(cpu.total, 0, 100)}%`, background: 'linear-gradient(90deg,#0891b2,#22d3ee)' }} />
          </div>
          <div className="spec-pair-grid">
            <div><span>物理核心</span><strong>{staticInfo.cpu.physicalCores} 核</strong></div>
            <div><span>逻辑处理器</span><strong>{staticInfo.cpu.logicalCores} 线程</strong></div>
            <div><span>最高频率</span><strong>{staticInfo.cpu.maxSpeedMhz > 0 ? `${(staticInfo.cpu.maxSpeedMhz / 1000).toFixed(2)} GHz` : '—'}</strong></div>
            <div><span>当前频率</span><strong>{cpu.freqMhz > 0 ? `${(cpu.freqMhz / 1000).toFixed(2)} GHz` : '—'}</strong></div>
          </div>
        </div>

        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-violet"><MemoryStick size={17} /></span>
              <div>
                <h3>内存</h3>
                <p>物理内存与提交电荷</p>
              </div>
            </div>
            <Badge tone="violet">{formatBytes(mem.total)}</Badge>
          </div>
          <div className="spec-highlight">{formatPercent(mem.percent, 1)} <span className="spec-highlight-sub">已使用 · {formatBytes(mem.used)}</span></div>
          <div className="memory-split-bar">
            <div style={{ width: `${clamp(mem.percent, 0, 100)}%`, background: 'linear-gradient(90deg,#7c3aed,#a78bfa)' }} />
            <div style={{ width: `${clamp(100 - mem.percent, 0, 100)}%`, background: 'rgba(148,163,184,0.16)' }} />
          </div>
          <div className="spec-pair-grid">
            <div><span>可用内存</span><strong>{formatBytes(mem.available)}</strong></div>
            <div><span>系统缓存</span><strong>{formatBytes(mem.cached)}</strong></div>
            <div><span>已提交</span><strong>{formatBytes(mem.committed)}</strong></div>
            <div><span>提交上限</span><strong>{formatBytes(mem.commitLimit)}</strong></div>
          </div>
        </div>

        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-amber"><Gpu size={17} /></span>
              <div>
                <h3>图形处理器</h3>
                <p>{realGpus.length} 个硬件适配器{virtualGpuCount > 0 ? ` · ${virtualGpuCount} 个虚拟显示适配器` : ''}</p>
              </div>
            </div>
            <Badge tone="warn">{formatPercent(snapshot.gpu.util, 0)} 活跃</Badge>
          </div>
          <div className="gpu-spec-list">
            {realGpus.map((gpu, index) => (
              <div key={`${gpu.name}-${index}`} className="gpu-spec-item">
                <div className="gpu-spec-head">
                  <strong>{gpu.name}</strong>
                  {gpu.name === staticInfo.primaryGpu.name && <Badge tone="warn">独立显卡</Badge>}
                </div>
                <div className="gpu-spec-meta">
                  <span>{gpu.vendor}</span>
                  <span>驱动 {gpu.driverVersion || '—'}</span>
                  <span>显存 {gpu.vramTotal > 0 ? formatBytes(gpu.vramTotal) : '共享系统内存'}</span>
                </div>
              </div>
            ))}
            {realGpus.length === 0 && <div className="inline-empty">未检测到硬件图形适配器</div>}
          </div>
          <div className="spec-note">
            当前最活跃：{snapshot.gpu.name}
            {snapshot.gpu.temp != null ? ` · ${Math.round(snapshot.gpu.temp)}°C` : ''}
            {` · ${gpuMemoryNote}`}
          </div>
        </div>

        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-blue"><CircuitBoard size={17} /></span>
              <div>
                <h3>主板与固件</h3>
                <p>设备平台与 BIOS 信息</p>
              </div>
            </div>
          </div>
          <div className="spec-rows">
            <SpecRow label="主板制造商" value={staticInfo.board.manufacturer} />
            <SpecRow label="主板型号" value={staticInfo.board.product} />
            <SpecRow label="硬件版本" value={staticInfo.board.version} />
            <SpecRow label="BIOS 厂商" value={staticInfo.bios.vendor} />
            <SpecRow label="BIOS 版本" value={staticInfo.bios.version} mono />
            <SpecRow label="BIOS 日期" value={staticInfo.bios.date} />
          </div>
        </div>

        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-emerald"><HardDrive size={17} /></span>
              <div>
                <h3>存储设备</h3>
                <p>{staticInfo.disks.length} 个已挂载卷</p>
              </div>
            </div>
          </div>
          {staticInfo.disks.length === 0 ? (
            <div className="inline-empty">未检测到存储卷</div>
          ) : (
            <div className="system-volume-list">
              {staticInfo.disks.map(disk => {
                const color = disk.percent >= 88 ? '#fb7185' : disk.percent >= 72 ? '#fbbf24' : '#34d399';
                return (
                  <div key={disk.name} className="system-volume">
                    <div className="system-volume-head">
                      <strong>{disk.name} <span>{disk.label || '本地磁盘'}</span></strong>
                      <span>{formatBytes(disk.used)} / {formatBytes(disk.total)}</span>
                    </div>
                    <div className="mini-track">
                      <div className="mini-fill" style={{ width: `${clamp(disk.percent, 0, 100)}%`, background: color, boxShadow: `0 0 10px ${color}55` }} />
                    </div>
                    <div className="system-volume-foot">
                      <span>{disk.fileSystem || '未知文件系统'} · {disk.driveType === 'Fixed' ? '固定磁盘' : '可移动磁盘'}</span>
                      <span style={{ color }}>{disk.percent.toFixed(0)}% 已用 · 剩余 {formatBytes(disk.free)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-rose"><Network size={17} /></span>
              <div>
                <h3>网络适配器</h3>
                <p>{physicalAdapters.length} 个硬件适配器{virtualAdapters > 0 ? ` · ${virtualAdapters} 个虚拟适配器` : ''}</p>
              </div>
            </div>
          </div>
          {physicalAdapters.length === 0 ? (
            <div className="inline-empty">未检测到物理网络适配器</div>
          ) : (
            <div className="system-adapter-list">
              {physicalAdapters.slice(0, 4).map(adapter => (
                <div key={adapter.id} className="system-adapter">
                  <div className="system-adapter-head">
                    <strong>{adapter.name}</strong>
                    <Badge tone={adapter.up ? 'success' : 'muted'} dot>{adapter.up ? '已连接' : '已断开'}</Badge>
                  </div>
                  <div className="system-adapter-desc">{adapter.description}</div>
                  <div className="system-adapter-meta">
                    <span>IPv4 {adapter.ipv4 || '—'}</span>
                    <span>MAC {adapter.mac || '—'}</span>
                    <span>{adapter.speedMbps > 0 ? `${adapter.speedMbps} Mbps` : adapter.type}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card spec-card">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-cyan"><Server size={17} /></span>
              <div>
                <h3>操作系统</h3>
                <p>Windows 版本与安装信息</p>
              </div>
            </div>
          </div>
          <div className="spec-rows">
            <SpecRow label="操作系统" value={staticInfo.os.name} />
            <SpecRow label="功能更新" value={staticInfo.os.version} />
            <SpecRow label="内部版本" value={staticInfo.os.build} mono />
            <SpecRow label="系统架构" value={staticInfo.os.arch} />
            <SpecRow label="设备名称" value={staticInfo.hostname} />
            <SpecRow label="登录用户" value={`${staticInfo.user}${staticInfo.isAdmin ? '（管理员）' : ''}`} />
          </div>
        </div>

        <div className="card spec-card spec-card-about">
          <div className="card-head">
            <div className="spec-card-title">
              <span className="spec-icon spec-violet"><ShieldCheck size={17} /></span>
              <div>
                <h3>权限与隐私</h3>
                <p>本地遥测与权限说明</p>
              </div>
            </div>
          </div>
          <div className="privacy-list">
            <div className="privacy-item">
              <strong>100% 本地处理</strong>
              <span>所有系统遥测、进程信息与操作都在本机完成，不会上传到任何服务器。</span>
            </div>
            <div className="privacy-item">
              <strong>原生 Windows 遥测</strong>
              <span>通过 NtQuerySystemInformation、PDH 与 NVML 直接读取内核与硬件计数器，无需安装额外驱动。</span>
            </div>
            <div className="privacy-item">
              <strong>{staticInfo.isAdmin ? '管理员操作已解锁' : '标准权限保护'}</strong>
              <span>{staticInfo.isAdmin ? '服务控制、系统启动项等操作可正常执行。' : '涉及系统关键资源的操作会被 Windows 保护机制拦截，可按需以管理员身份重启。'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
