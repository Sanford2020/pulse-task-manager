import type { ReactNode } from 'react';
import {
  Activity,
  Cpu,
  Gpu,
  HardDrive,
  MemoryStick,
  Network,
  Thermometer,
  Zap
} from 'lucide-react';
import type { GpuDevice, Snapshot, StaticInfo } from '../types';
import { AreaChart, Sparkline } from '../components/Charts';
import { Badge } from '../components/ui';
import {
  clamp,
  formatBytes,
  formatNum,
  formatPercent,
  formatRate,
  formatUptime
} from '../utils/format';

export type PerfTab = 'cpu' | 'memory' | 'gpu' | 'disk' | 'network';

const TAB_META: Record<PerfTab, { label: string; en: string; icon: ReactNode; color: string; soft: string }> = {
  cpu: { label: 'CPU', en: 'PROCESSOR', icon: <Cpu size={20} />, color: '#22d3ee', soft: 'rgba(34,211,238,0.14)' },
  memory: { label: '内存', en: 'MEMORY', icon: <MemoryStick size={20} />, color: '#a78bfa', soft: 'rgba(167,139,250,0.14)' },
  gpu: { label: 'GPU', en: 'GRAPHICS', icon: <Gpu size={20} />, color: '#fbbf24', soft: 'rgba(251,191,36,0.14)' },
  disk: { label: '磁盘', en: 'STORAGE', icon: <HardDrive size={20} />, color: '#34d399', soft: 'rgba(52,211,153,0.14)' },
  network: { label: '网络', en: 'NETWORK', icon: <Network size={20} />, color: '#60a5fa', soft: 'rgba(96,165,250,0.14)' }
};

function PerfHero({
  tab,
  title,
  subtitle,
  value,
  unit,
  extra
}: {
  tab: PerfTab;
  title: string;
  subtitle: string;
  value: string;
  unit?: string;
  extra?: ReactNode;
}) {
  const meta = TAB_META[tab];
  return (
    <div className="perf-hero card" style={{ ['--accent' as string]: meta.color, ['--accent-soft' as string]: meta.soft }}>
      <div className="perf-hero-icon">{meta.icon}</div>
      <div className="perf-hero-copy">
        <div className="eyebrow">{meta.en}</div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
        {extra && <div className="perf-hero-extra">{extra}</div>}
      </div>
      <div className="perf-hero-value">
        <span>{value}</span>
        {unit && <small>{unit}</small>}
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  sub,
  color
}: {
  label: string;
  value: string;
  sub?: string;
  color?: string;
}) {
  return (
    <div className="stat-tile">
      <div className="stat-tile-label">{label}</div>
      <div className="stat-tile-value" style={color ? { color } : undefined}>{value}</div>
      {sub && <div className="stat-tile-sub">{sub}</div>}
    </div>
  );
}

function coreColor(load: number): { color: string; soft: string } {
  if (load >= 85) return { color: '#fb7185', soft: 'rgba(251,113,133,0.14)' };
  if (load >= 60) return { color: '#fbbf24', soft: 'rgba(251,191,36,0.13)' };
  return { color: '#22d3ee', soft: 'rgba(34,211,238,0.12)' };
}

function GpuDeviceCard({ device, index }: { device: GpuDevice; index: number }) {
  const accent = device.source === 'nvml' ? '#fbbf24' : '#60a5fa';
  const sensors: Array<{ label: string; value: string }> = [];
  if (device.temp != null) sensors.push({ label: '温度', value: `${Math.round(device.temp)}°C` });
  if (device.power != null) sensors.push({ label: '功耗', value: `${device.power.toFixed(1)} W${device.powerLimit ? ` / ${Math.round(device.powerLimit)} W` : ''}` });
  if (device.clockCore != null) sensors.push({ label: '核心频率', value: `${Math.round(device.clockCore)} MHz` });
  if (device.clockMem != null) sensors.push({ label: '显存频率', value: `${Math.round(device.clockMem)} MHz` });
  if (device.fan != null) sensors.push({ label: '风扇', value: `${Math.round(device.fan)}%` });
  return (
    <div className="gpu-device-card">
      <div className="gpu-device-head">
        <div>
          <div className="gpu-device-index">GPU {index}</div>
          <div className="gpu-device-name">{device.name}</div>
        </div>
        <Badge tone={device.source === 'nvml' ? 'warn' : 'info'}>{device.source === 'nvml' ? 'NVML' : 'PDH'}</Badge>
      </div>
      <div className="gpu-device-util-row">
        <span className="gpu-device-util" style={{ color: accent }}>{device.util.toFixed(0)}<small>%</small></span>
        <div className="gpu-device-bars">
          <div className="gpu-bar-line">
            <span>引擎利用率</span>
            <div className="mini-track">
              <div className="mini-fill" style={{ width: `${clamp(device.util, 0, 100)}%`, background: accent, boxShadow: `0 0 10px ${accent}66` }} />
            </div>
          </div>
          {device.memTotal >= 512 * 1024 * 1024 ? (
            <div className="gpu-bar-line">
              <span>专用显存 {formatBytes(device.memUsed)} / {formatBytes(device.memTotal)}</span>
              <div className="mini-track">
                <div
                  className="mini-fill"
                  style={{
                    width: `${clamp((device.memUsed / device.memTotal) * 100, 0, 100)}%`,
                    background: 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="gpu-bar-line">
              <span>集成显卡 · 使用系统共享内存</span>
              <div className="mini-track">
                <div className="mini-fill" style={{ width: '100%', background: 'rgba(96,165,250,0.35)' }} />
              </div>
            </div>
          )}
        </div>
      </div>
      {sensors.length > 0 ? (
        <div className="gpu-sensor-grid">
          {sensors.map(s => (
            <div key={s.label} className="gpu-sensor">
              <span>{s.label}</span>
              <strong>{s.value}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="gpu-device-note">该适配器未提供温度 / 功耗传感器数据</div>
      )}
    </div>
  );
}

export function Performance({
  snapshot,
  staticInfo,
  tab,
  onTabChange
}: {
  snapshot: Snapshot;
  staticInfo: StaticInfo | null;
  tab: PerfTab;
  onTabChange: (tab: PerfTab) => void;
}) {
  const { cpu, mem, gpu, disk, net, series, processes } = snapshot;
  const disks = staticInfo?.disks ?? [];

  const navItems: Array<{ key: PerfTab; value: string; sub: string; values: number[] }> = [
    { key: 'cpu', value: formatPercent(cpu.total, 0), sub: `${cpu.logicalCores} 个逻辑处理器`, values: series.cpu },
    { key: 'memory', value: formatPercent(mem.percent, 0), sub: `${formatBytes(mem.used)} / ${formatBytes(mem.total)}`, values: series.mem },
    { key: 'gpu', value: formatPercent(gpu.util, 0), sub: (gpu.devices?.length ?? 1) > 1 ? `${gpu.devices.length} 个图形适配器` : '图形处理器', values: series.gpu },
    { key: 'disk', value: formatPercent(disk.active, 0), sub: formatRate(disk.readBps + disk.writeBps), values: series.diskActive },
    { key: 'network', value: formatRate(net.rxBps + net.txBps), sub: '下载 + 上传', values: series.netRx.map((v, i) => v + (series.netTx[i] ?? 0)) }
  ];

  const nvDevice = gpu.devices?.find(d => d.source === 'nvml');
  const tempValue = gpu.temp ?? nvDevice?.temp ?? null;
  const powerValue = gpu.power ?? nvDevice?.power ?? null;
  const clockValue = gpu.clockCore ?? nvDevice?.clockCore ?? null;
  const activeIsNvml = gpu.source === 'nvml';
  const activeHasDedicatedVram = gpu.memTotal >= 512 * 1024 * 1024;
  const nvMemUsed = nvDevice?.memUsed ?? 0;
  const nvMemTotal = nvDevice?.memTotal ?? 0;
  const gpuMemSummary = activeHasDedicatedVram
    ? `显存 ${formatBytes(gpu.memUsed)} / ${formatBytes(gpu.memTotal)}`
    : nvMemTotal >= 512 * 1024 * 1024
      ? `独显显存 ${formatBytes(nvMemUsed)} / ${formatBytes(nvMemTotal)}`
      : '共享系统内存';
  const primaryAdapter = net.adapters.find(a => a.up && !a.isVirtual) || net.adapters[0];
  const physicalAdapters = net.adapters.filter(a => !a.isVirtual);
  const totalConnections = processes.reduce((sum, p) => sum + (p.connections || 0), 0);

  return (
    <div className="view performance">
      <div className="view-head">
        <div>
          <div className="eyebrow">PERFORMANCE · 性能监视</div>
          <h1>性能监视</h1>
          <p className="view-sub">深入了解处理器、内存、显卡、存储与网络适配器的实时状态</p>
        </div>
        <div className="view-head-actions">
          <Badge tone="success" dot>实时采样 · 1s</Badge>
          <Badge tone="muted">已运行 {formatUptime(snapshot.uptimeSec)}</Badge>
        </div>
      </div>

      <div className="perf-layout">
        <aside className="perf-nav card">
          {navItems.map(item => {
            const meta = TAB_META[item.key];
            return (
              <button
                key={item.key}
                type="button"
                className={`perf-nav-item ${tab === item.key ? 'is-active' : ''}`}
                style={{ ['--accent' as string]: meta.color, ['--accent-soft' as string]: meta.soft }}
                onClick={() => onTabChange(item.key)}
              >
                <span className="perf-nav-icon">{meta.icon}</span>
                <span className="perf-nav-copy">
                  <span className="perf-nav-name">{meta.label}</span>
                  <span className="perf-nav-sub">{item.sub}</span>
                </span>
                <span className="perf-nav-value">{item.value}</span>
                <span className="perf-nav-spark">
                  <Sparkline values={item.values} color={meta.color} height={28} filled={false} strokeWidth={1.8} />
                </span>
              </button>
            );
          })}
        </aside>

        <div className="perf-detail">
          {tab === 'cpu' && (
            <>
              <PerfHero
                tab="cpu"
                title="处理器"
                subtitle={staticInfo?.cpu.name || 'CPU'}
                value={cpu.total.toFixed(1)}
                unit="%"
                extra={
                  <span>
                    {cpu.physicalCores} 物理核心 · {cpu.logicalCores} 逻辑处理器
                    {cpu.freqMhz > 0 && ` · ${(cpu.freqMhz / 1000).toFixed(2)} GHz`}
                  </span>
                }
              />
              <div className="card chart-card">
                <div className="card-head">
                  <div>
                    <h3>处理器利用率</h3>
                    <p>最近 90 秒总体负载 · 悬停查看历史</p>
                  </div>
                  <div className="legend-row">
                    <div className="legend-pill">
                      <span className="legend-dot" style={{ background: '#22d3ee' }} />
                      <span className="legend-label">CPU 总利用率</span>
                      <strong style={{ color: '#22d3ee' }}>{formatPercent(cpu.total, 1)}</strong>
                    </div>
                  </div>
                </div>
                <AreaChart
                  series={[{ key: 'cpu', label: 'CPU 使用率', color: '#22d3ee', values: series.cpu }]}
                  height={246}
                  yMax={100}
                  formatValue={v => `${v.toFixed(1)}%`}
                  formatAxis={v => `${Math.round(v)}%`}
                />
              </div>

              <div className="stat-grid stat-grid-4">
                <StatTile label="用户模式" value={formatPercent(cpu.user, 1)} sub="应用程序与用户态任务" color="#22d3ee" />
                <StatTile label="内核模式" value={formatPercent(cpu.kernel, 1)} sub="驱动与系统内核" color="#a78bfa" />
                <StatTile label="当前频率" value={cpu.freqMhz > 0 ? `${(cpu.freqMhz / 1000).toFixed(2)} GHz` : '—'} sub={cpu.maxFreqMhz > 0 ? `最高 ${(cpu.maxFreqMhz / 1000).toFixed(2)} GHz` : '由硬件动态调节'} color="#fbbf24" />
                <StatTile label="处理器队列" value={cpu.queue.toFixed(1)} sub={`${formatNum(cpu.processCount)} 个进程 · ${formatNum(cpu.threadCount)} 个线程`} color="#34d399" />
              </div>

              <div className="card core-card">
                <div className="card-head">
                  <div>
                    <h3>逻辑处理器</h3>
                    <p>{cpu.logicalCores} 个线程 · 每核独立利用率</p>
                  </div>
                  <div className="legend-row">
                    <span className="core-legend"><i style={{ background: '#22d3ee' }} />空闲</span>
                    <span className="core-legend"><i style={{ background: '#fbbf24' }} />繁忙</span>
                    <span className="core-legend"><i style={{ background: '#fb7185' }} />高负载</span>
                  </div>
                </div>
                <div className="core-grid">
                  {cpu.perCore.map((load, index) => {
                    const c = coreColor(load);
                    return (
                      <div key={index} className="core-cell" style={{ ['--core-color' as string]: c.color, ['--core-soft' as string]: c.soft }}>
                        <div className="core-cell-top">
                          <span className="core-name">CPU {index}</span>
                          <span className="core-value">{load.toFixed(0)}%</span>
                        </div>
                        <div className="mini-track">
                          <div className="mini-fill" style={{ width: `${clamp(load, 0, 100)}%`, background: c.color, boxShadow: `0 0 10px ${c.color}55` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'memory' && (
            <>
              <PerfHero
                tab="memory"
                title="物理内存"
                subtitle={`${formatBytes(mem.available)} 可用 · ${formatBytes(mem.total)} 总量`}
                value={mem.percent.toFixed(1)}
                unit="%"
                extra={<span>已提交 {formatBytes(mem.committed)} / {formatBytes(mem.commitLimit)} · 缓存 {formatBytes(mem.cached)}</span>}
              />
              <div className="card chart-card">
                <div className="card-head">
                  <div>
                    <h3>内存使用趋势</h3>
                    <p>最近 90 秒内存占用率</p>
                  </div>
                  <div className="legend-row">
                    <div className="legend-pill">
                      <span className="legend-dot" style={{ background: '#a78bfa' }} />
                      <span className="legend-label">内存占用</span>
                      <strong style={{ color: '#a78bfa' }}>{formatBytes(mem.used)}</strong>
                    </div>
                  </div>
                </div>
                <AreaChart
                  series={[{ key: 'mem', label: '内存占用率', color: '#a78bfa', values: series.mem }]}
                  height={246}
                  yMax={100}
                  formatValue={v => `${v.toFixed(1)}%`}
                  formatAxis={v => `${Math.round(v)}%`}
                />
              </div>

              <div className="stat-grid stat-grid-3">
                <StatTile label="已用内存" value={formatBytes(mem.used)} sub={`占总容量 ${formatPercent(mem.percent, 1)}`} color="#a78bfa" />
                <StatTile label="可用内存" value={formatBytes(mem.available)} sub="可立即分配给进程" color="#34d399" />
                <StatTile label="系统缓存" value={formatBytes(mem.cached)} sub="文件缓存与备用内存" color="#60a5fa" />
                <StatTile label="已提交" value={formatBytes(mem.committed)} sub={`提交上限 ${formatBytes(mem.commitLimit)}`} color="#fbbf24" />
                <StatTile label="分页池" value={formatBytes(mem.pagedPool)} sub="可分页的内核内存" />
                <StatTile label="非分页池" value={formatBytes(mem.nonPagedPool)} sub="常驻物理内存的内核资源" />
              </div>

              <div className="card composition-card">
                <div className="card-head">
                  <div>
                    <h3>内存构成</h3>
                    <p>物理内存实时分配情况</p>
                  </div>
                </div>
                <div className="composition-bar">
                  <div
                    className="composition-seg is-used"
                    style={{ width: `${clamp(mem.percent, 0.5, 100)}%` }}
                    title={`已用 ${formatBytes(mem.used)}`}
                  />
                  <div className="composition-seg is-free" style={{ width: `${clamp(100 - mem.percent, 0, 100)}%` }} />
                </div>
                <div className="composition-legend">
                  <div className="composition-legend-item">
                    <span className="legend-dot" style={{ background: '#a78bfa' }} />
                    <span>已用内存</span>
                    <strong>{formatBytes(mem.used)}</strong>
                  </div>
                  <div className="composition-legend-item">
                    <span className="legend-dot" style={{ background: '#334155' }} />
                    <span>可用内存</span>
                    <strong>{formatBytes(mem.available)}</strong>
                  </div>
                  <div className="composition-legend-item">
                    <span className="legend-dot" style={{ background: '#60a5fa' }} />
                    <span>其中缓存</span>
                    <strong>{formatBytes(mem.cached)}</strong>
                  </div>
                </div>
                <div className="commit-block">
                  <div className="commit-row">
                    <span>提交电荷（Commit Charge）</span>
                    <strong>{formatBytes(mem.committed)} / {formatBytes(mem.commitLimit)}</strong>
                  </div>
                  <div className="mini-track">
                    <div
                      className="mini-fill"
                      style={{
                        width: `${clamp((mem.committed / Math.max(1, mem.commitLimit)) * 100, 0, 100)}%`,
                        background: 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                      }}
                    />
                  </div>
                  <div className="commit-hint">提交电荷 = 所有进程已提交的虚拟内存总量，包含物理内存与页面文件。</div>
                </div>
              </div>
            </>
          )}

          {tab === 'gpu' && (
            <>
              <PerfHero
                tab="gpu"
                title={gpu.name}
                subtitle={
                  (gpu.devices?.length ?? 0) > 1
                    ? `当前最活跃的图形适配器 · 共检测到 ${gpu.devices.length} 个适配器`
                    : '图形处理器实时负载'
                }
                value={gpu.util.toFixed(1)}
                unit="%"
                extra={
                  <span>
                    {gpuMemSummary}
                    {tempValue != null && ` · ${Math.round(tempValue)}°C`}
                    {powerValue != null && ` · ${powerValue.toFixed(1)} W`}
                  </span>
                }
              />
              <div className="card chart-card">
                <div className="card-head">
                  <div>
                    <h3>GPU 引擎利用率</h3>
                    <p>系统中最活跃的 GPU 引擎 · 最近 90 秒</p>
                  </div>
                  <Badge tone="warn" dot>每秒采样</Badge>
                </div>
                <AreaChart
                  series={[{ key: 'gpu', label: 'GPU 利用率', color: '#fbbf24', values: series.gpu }]}
                  height={240}
                  yMax={100}
                  formatValue={v => `${v.toFixed(1)}%`}
                  formatAxis={v => `${Math.round(v)}%`}
                />
              </div>

              <div className="stat-grid stat-grid-4">
                <StatTile
                  label={activeHasDedicatedVram ? '显存占用' : nvMemTotal >= 512 * 1024 * 1024 ? '独显显存' : '显存占用'}
                  value={
                    activeHasDedicatedVram
                      ? `${Math.round((gpu.memUsed / gpu.memTotal) * 100)}%`
                      : nvMemTotal >= 512 * 1024 * 1024
                        ? `${Math.round((nvMemUsed / nvMemTotal) * 100)}%`
                        : '—'
                  }
                  sub={
                    activeHasDedicatedVram
                      ? `${formatBytes(gpu.memUsed)} / ${formatBytes(gpu.memTotal)}`
                      : nvMemTotal >= 512 * 1024 * 1024
                        ? `${formatBytes(nvMemUsed)} / ${formatBytes(nvMemTotal)}`
                        : '当前适配器使用系统共享内存'
                  }
                  color="#fbbf24"
                />
                <StatTile
                  label={activeIsNvml ? 'GPU 温度' : '独显温度'}
                  value={tempValue != null ? `${Math.round(tempValue)}°C` : '—'}
                  sub={tempValue != null ? (tempValue >= 84 ? '温度偏高' : tempValue >= 75 ? '注意散热' : '散热正常') : '需要 NVIDIA 驱动支持'}
                  color={tempValue != null && tempValue >= 84 ? '#fb7185' : '#34d399'}
                />
                <StatTile
                  label="显卡功耗"
                  value={powerValue != null ? `${powerValue.toFixed(1)} W` : '—'}
                  sub={gpu.powerLimit ? `功耗上限 ${Math.round(gpu.powerLimit)} W` : nvDevice?.powerLimit ? `功耗上限 ${Math.round(nvDevice.powerLimit)} W` : '来自 NVML 传感器'}
                  color="#fb923c"
                />
                <StatTile
                  label="核心频率"
                  value={clockValue != null ? `${Math.round(clockValue)} MHz` : '—'}
                  sub={nvDevice?.clockMem != null ? `显存 ${Math.round(nvDevice.clockMem)} MHz` : '动态加速频率'}
                  color="#60a5fa"
                />
              </div>

              <div className="card gpu-devices-card">
                <div className="card-head">
                  <div>
                    <h3>图形适配器</h3>
                    <p>混合显卡环境下分别监控每个适配器</p>
                  </div>
                  <Badge tone="muted">{gpu.devices?.length ?? 0} 个设备</Badge>
                </div>
                <div className="gpu-devices-grid">
                  {(gpu.devices ?? []).map((device, index) => (
                    <GpuDeviceCard key={`${device.name}-${index}`} device={device} index={index} />
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'disk' && (
            <>
              <PerfHero
                tab="disk"
                title="磁盘存储"
                subtitle="物理磁盘读写与活动时间"
                value={disk.active.toFixed(1)}
                unit="%"
                extra={<span>读取 {formatRate(disk.readBps)} · 写入 {formatRate(disk.writeBps)} · 队列 {disk.queue.toFixed(1)}</span>}
              />
              <div className="card chart-card">
                <div className="card-head">
                  <div>
                    <h3>磁盘吞吐量</h3>
                    <p>物理磁盘每秒读写字节数 · 最近 90 秒</p>
                  </div>
                  <div className="legend-row">
                    <div className="legend-pill">
                      <span className="legend-dot" style={{ background: '#34d399' }} />
                      <span className="legend-label">读取</span>
                      <strong style={{ color: '#34d399' }}>{formatRate(disk.readBps)}</strong>
                    </div>
                    <div className="legend-pill">
                      <span className="legend-dot" style={{ background: '#fbbf24' }} />
                      <span className="legend-label">写入</span>
                      <strong style={{ color: '#fbbf24' }}>{formatRate(disk.writeBps)}</strong>
                    </div>
                  </div>
                </div>
                <AreaChart
                  series={[
                    { key: 'read', label: '读取速率', color: '#34d399', values: series.diskRead },
                    { key: 'write', label: '写入速率', color: '#fbbf24', values: series.diskWrite }
                  ]}
                  height={240}
                  formatValue={v => formatRate(v)}
                  formatAxis={v => (v <= 0 ? '0' : formatBytes(v).replace(' ', ''))}
                />
              </div>

              <div className="stat-grid stat-grid-4">
                <StatTile label="读取速率" value={formatRate(disk.readBps)} sub="所有物理磁盘合计" color="#34d399" />
                <StatTile label="写入速率" value={formatRate(disk.writeBps)} sub="所有物理磁盘合计" color="#fbbf24" />
                <StatTile label="活动时间" value={formatPercent(disk.active, 1)} sub="磁盘忙于处理请求的时间占比" color="#60a5fa" />
                <StatTile label="磁盘队列" value={disk.queue.toFixed(2)} sub="等待处理的 I/O 请求数" />
              </div>

              <div className="card volumes-card">
                <div className="card-head">
                  <div>
                    <h3>存储卷</h3>
                    <p>已挂载的本地磁盘与分区</p>
                  </div>
                  <Badge tone="muted">{disks.length} 个卷</Badge>
                </div>
                {disks.length === 0 ? (
                  <div className="inline-empty">未检测到本地存储卷</div>
                ) : (
                  <div className="volume-list">
                    {disks.map(volume => {
                      const barColor = volume.percent >= 88 ? '#fb7185' : volume.percent >= 72 ? '#fbbf24' : '#34d399';
                      return (
                        <div key={volume.name} className="volume-row">
                          <div className="volume-icon"><HardDrive size={18} /></div>
                          <div className="volume-info">
                            <div className="volume-title">
                              <strong>{volume.name}</strong>
                              <span>{volume.label || '本地磁盘'}</span>
                              <Badge tone="muted">{volume.fileSystem || '—'}</Badge>
                            </div>
                            <div className="mini-track volume-track">
                              <div className="mini-fill" style={{ width: `${clamp(volume.percent, 0, 100)}%`, background: barColor, boxShadow: `0 0 10px ${barColor}55` }} />
                            </div>
                          </div>
                          <div className="volume-stats">
                            <strong style={{ color: barColor }}>{volume.percent.toFixed(0)}%</strong>
                            <span>{formatBytes(volume.used)} / {formatBytes(volume.total)}</span>
                            <span>可用 {formatBytes(volume.free)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'network' && (
            <>
              <PerfHero
                tab="network"
                title="网络吞吐"
                subtitle={primaryAdapter ? `${primaryAdapter.name} · ${primaryAdapter.description}` : '未检测到活动网络适配器'}
                value={formatRate(net.rxBps)}
                unit=""
                extra={<span>上传 {formatRate(net.txBps)} · 合计 {formatRate(net.rxBps + net.txBps)}</span>}
              />
              <div className="card chart-card">
                <div className="card-head">
                  <div>
                    <h3>网络流量</h3>
                    <p>物理网卡实时吞吐 · 最近 90 秒</p>
                  </div>
                  <div className="legend-row">
                    <div className="legend-pill">
                      <span className="legend-dot" style={{ background: '#38bdf8' }} />
                      <span className="legend-label">下载</span>
                      <strong style={{ color: '#38bdf8' }}>{formatRate(net.rxBps)}</strong>
                    </div>
                    <div className="legend-pill">
                      <span className="legend-dot" style={{ background: '#f472b6' }} />
                      <span className="legend-label">上传</span>
                      <strong style={{ color: '#f472b6' }}>{formatRate(net.txBps)}</strong>
                    </div>
                  </div>
                </div>
                <AreaChart
                  series={[
                    { key: 'rx', label: '下载', color: '#38bdf8', values: series.netRx },
                    { key: 'tx', label: '上传', color: '#f472b6', values: series.netTx }
                  ]}
                  height={240}
                  formatValue={v => formatRate(v)}
                  formatAxis={v => (v <= 0 ? '0' : formatBytes(v).replace(' ', ''))}
                />
              </div>

              <div className="stat-grid stat-grid-4">
                <StatTile label="下载速率" value={formatRate(net.rxBps)} sub="下行流量" color="#38bdf8" />
                <StatTile label="上传速率" value={formatRate(net.txBps)} sub="上行流量" color="#f472b6" />
                <StatTile label="活动网卡" value={`${net.adapters.filter(a => a.up).length}`} sub={`其中物理网卡 ${physicalAdapters.length} 个`} color="#60a5fa" />
                <StatTile label="进程连接数" value={formatNum(totalConnections)} sub="TCP / UDP 套接字（约 2 秒刷新）" color="#34d399" />
              </div>

              <div className="card adapters-card">
                <div className="card-head">
                  <div>
                    <h3>网络适配器</h3>
                    <p>吞吐速率、IP 地址与链路信息</p>
                  </div>
                  <Badge tone="muted">{net.adapters.length} 个适配器</Badge>
                </div>
                {net.adapters.length === 0 ? (
                  <div className="inline-empty">未检测到网络适配器</div>
                ) : (
                  <div className="adapter-list">
                    {net.adapters.map(adapter => (
                      <div key={adapter.id} className={`adapter-row ${adapter.up ? '' : 'is-down'}`}>
                        <div className={`adapter-icon ${adapter.up ? 'is-up' : ''}`}>
                          <Network size={18} />
                        </div>
                        <div className="adapter-main">
                          <div className="adapter-title">
                            <strong>{adapter.name}</strong>
                            {adapter.isVirtual && <Badge tone="violet">虚拟</Badge>}
                            <Badge tone={adapter.up ? 'success' : 'muted'} dot>{adapter.up ? '已连接' : '已断开'}</Badge>
                          </div>
                          <div className="adapter-desc">{adapter.description}</div>
                          <div className="adapter-meta">
                            <span>IPv4 {adapter.ipv4 || '—'}</span>
                            <span>MAC {adapter.mac || '—'}</span>
                            <span>{adapter.speedMbps > 0 ? `${adapter.speedMbps} Mbps` : adapter.type}</span>
                          </div>
                        </div>
                        <div className="adapter-traffic">
                          <div className="adapter-traffic-row is-down"><span>下载</span><strong>{formatRate(adapter.rxBps)}</strong></div>
                          <div className="adapter-traffic-row is-up"><span>上传</span><strong>{formatRate(adapter.txBps)}</strong></div>
                          <div className="adapter-totals">累计 {formatBytes(adapter.rxTotal)} / {formatBytes(adapter.txTotal)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
