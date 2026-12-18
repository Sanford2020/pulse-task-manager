import type { ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  ChevronRight,
  Clock,
  Cpu,
  Gpu,
  HardDrive,
  MemoryStick,
  Network,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Zap
} from 'lucide-react';
import type { ProcessInfo, Snapshot, StaticInfo, ViewKey } from '../types';
import { AreaChart, RadialGauge, Sparkline } from '../components/Charts';
import { ProcIcon } from '../components/ProcessIcon';
import { Badge } from '../components/ui';
import {
  clamp,
  displayName,
  formatBytes,
  formatPercent,
  formatRate,
  formatUptime,
  getOsShortName,
  healthTone
} from '../utils/format';

type PerfTab = 'cpu' | 'memory' | 'gpu' | 'disk' | 'network';

function KpiCard({
  icon,
  label,
  value,
  unit,
  sub,
  extra,
  color,
  soft,
  values,
  onClick
}: {
  icon: ReactNode;
  label: string;
  value: string;
  unit: string;
  sub: string;
  extra: string;
  color: string;
  soft: string;
  values: number[];
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="kpi-card"
      style={{ ['--accent' as string]: color, ['--accent-soft' as string]: soft }}
      onClick={onClick}
    >
      <div className="kpi-top">
        <span className="kpi-icon">{icon}</span>
        <span className="kpi-label">{label}</span>
        <ChevronRight size={15} className="kpi-arrow" />
      </div>
      <div className="kpi-value-row">
        <span className="kpi-value">{value}</span>
        <span className="kpi-unit">{unit}</span>
      </div>
      <div className="kpi-sub">{sub}</div>
      <div className="kpi-extra">{extra}</div>
      <div className="kpi-spark">
        <Sparkline values={values} color={color} height={40} strokeWidth={2.2} />
      </div>
    </button>
  );
}

function HealthBar({
  label,
  value,
  display,
  color
}: {
  label: string;
  value: number;
  display: string;
  color: string;
}) {
  return (
    <div className="health-metric">
      <div className="health-metric-row">
        <span>{label}</span>
        <strong style={{ color }}>{display}</strong>
      </div>
      <div className="mini-track">
        <div
          className="mini-fill"
          style={{ width: `${clamp(value, 0, 100)}%`, background: color, boxShadow: `0 0 12px ${color}66` }}
        />
      </div>
    </div>
  );
}

interface Insight {
  key: string;
  tone: 'info' | 'warn' | 'good';
  icon: ReactNode;
  title: string;
  detail: string;
  action?: () => void;
}

export function Overview({
  snapshot,
  staticInfo,
  onNavigate,
  onOpenPerformance,
  onOpenProcess
}: {
  snapshot: Snapshot;
  staticInfo: StaticInfo | null;
  onNavigate: (view: ViewKey) => void;
  onOpenPerformance: (tab: PerfTab) => void;
  onOpenProcess: (pid: number) => void;
}) {
  const { cpu, mem, gpu, disk, net, battery, processes, series } = snapshot;

  const nvGpu = gpu.devices?.find(d => d.source === 'nvml');
  const tempValue = gpu.temp ?? nvGpu?.temp ?? null;
  const powerValue = gpu.power ?? nvGpu?.power ?? null;

  const topCpu = [...processes].sort((a, b) => b.cpu - a.cpu)[0];
  const topMem = [...processes].sort((a, b) => b.mem - a.mem)[0];
  const topDisk = [...processes].sort((a, b) => (b.readBps + b.writeBps) - (a.readBps + a.writeBps))[0];

  let score = 100;
  if (cpu.total > 40) score -= Math.min(36, (cpu.total - 40) * 0.55);
  if (mem.percent > 60) score -= Math.min(32, (mem.percent - 60) * 0.7);
  if (tempValue != null && tempValue > 80) score -= Math.min(18, (tempValue - 80) * 0.9);
  if (gpu.util > 70) score -= Math.min(14, (gpu.util - 70) * 0.5);
  if (disk.active > 85) score -= 5;
  if (battery.present && !battery.ac && (battery.percent ?? 100) <= 15) score -= 8;
  score = Math.round(clamp(score, 12, 100));
  const tone = healthTone(score);
  const toneColor = tone === 'good' ? '#34d399' : tone === 'warn' ? '#fbbf24' : '#fb7185';
  const toneTo = tone === 'good' ? '#22d3ee' : tone === 'warn' ? '#fb923c' : '#f43f5e';
  const scoreLabel = score >= 90 ? '状态极佳' : score >= 72 ? '运行良好' : score >= 55 ? '负载偏高' : '压力较大';

  const insights: Insight[] = [];
  if (cpu.total >= 35 && topCpu) {
    insights.push({
      key: 'cpu',
      tone: cpu.total >= 75 ? 'warn' : 'info',
      icon: <Cpu size={16} />,
      title: 'CPU 负载集中',
      detail: `${displayName(topCpu.name)} 占用 ${topCpu.cpu.toFixed(1)}% CPU，系统总负载 ${formatPercent(cpu.total, 0)}`,
      action: () => onOpenProcess(topCpu.pid)
    });
  }
  if (mem.percent >= 80 && topMem) {
    insights.push({
      key: 'mem',
      tone: mem.percent >= 90 ? 'warn' : 'info',
      icon: <MemoryStick size={16} />,
      title: '内存占用偏高',
      detail: `已用 ${formatBytes(mem.used)}，${displayName(topMem.name)} 占用 ${formatBytes(topMem.mem)}`,
      action: () => onOpenProcess(topMem.pid)
    });
  }
  if (tempValue != null && tempValue >= 75) {
    insights.push({
      key: 'gpu-temp',
      tone: tempValue >= 84 ? 'warn' : 'info',
      icon: <Thermometer size={16} />,
      title: tempValue >= 84 ? 'GPU 温度偏高' : 'GPU 温度上升',
      detail: `${nvGpu?.name || gpu.name} 当前 ${Math.round(tempValue)}°C${powerValue != null ? ` · ${powerValue.toFixed(1)} W` : ''}`,
      action: () => onOpenPerformance('gpu')
    });
  }
  if (battery.present && !battery.ac && (battery.percent ?? 100) <= 25) {
    insights.push({
      key: 'battery',
      tone: 'warn',
      icon: <BatteryCharging size={16} />,
      title: '电池电量偏低',
      detail: `剩余 ${battery.percent}%${battery.timeRemainingSec ? `，预计可用 ${formatUptime(battery.timeRemainingSec)}` : '，请连接电源'}`
    });
  }
  if (disk.active >= 70) {
    insights.push({
      key: 'disk',
      tone: 'warn',
      icon: <HardDrive size={16} />,
      title: '磁盘处于高负载',
      detail: `活动时间 ${formatPercent(disk.active, 0)}，写入 ${formatRate(disk.writeBps)}${topDisk && topDisk.writeBps > 0 ? ` · ${displayName(topDisk.writeBps > 0 ? topDisk.name : '')}` : ''}`,
      action: () => onOpenPerformance('disk')
    });
  }
  if (insights.length < 3 && topDisk && topDisk.readBps + topDisk.writeBps > 500 * 1024) {
    insights.push({
      key: 'io',
      tone: 'info',
      icon: <HardDrive size={16} />,
      title: '磁盘 I/O 焦点',
      detail: `${displayName(topDisk.name)} 正在以 ${formatRate(topDisk.readBps + topDisk.writeBps)} 读写`,
      action: () => onOpenProcess(topDisk.pid)
    });
  }
  if (topCpu && !insights.some(i => i.key === 'cpu')) {
    insights.push({
      key: 'top-cpu',
      tone: topCpu.cpu >= 10 ? 'info' : 'good',
      icon: <Zap size={16} />,
      title: '当前 CPU 热点',
      detail: `${formatBytes(topCpu.mem)} 内存，${displayName(topCpu.name)} 使用 ${topCpu.cpu.toFixed(1)}% CPU`,
      action: () => onOpenProcess(topCpu.pid)
    });
  }
  if (topMem && !insights.some(i => i.key === 'mem') && topMem !== topCpu) {
    insights.push({
      key: 'top-mem',
      tone: 'info',
      icon: <MemoryStick size={16} />,
      title: '内存占用最高',
      detail: `${displayName(topMem.name)} 占用 ${formatBytes(topMem.mem)}（${formatPercent((topMem.mem / mem.total) * 100, 1)}）`,
      action: () => onOpenProcess(topMem.pid)
    });
  }
  if (insights.length === 0) {
    insights.push({
      key: 'all-good',
      tone: 'good',
      icon: <ShieldCheck size={16} />,
      title: '系统负载平稳',
      detail: `CPU ${formatPercent(cpu.total, 0)} · 内存 ${formatPercent(mem.percent, 0)} · GPU ${formatPercent(gpu.util, 0)}`
    });
  }
  const displayInsights = insights.slice(0, 3);

  const trendSeries = [
    { key: 'cpu', label: 'CPU', color: '#22d3ee', values: series.cpu },
    { key: 'mem', label: '内存', color: '#a78bfa', values: series.mem },
    { key: 'gpu', label: 'GPU', color: '#fbbf24', values: series.gpu }
  ];

  const hotProcesses = [...processes].sort((a, b) => b.cpu - a.cpu).slice(0, 6);
  const maxHotCpu = Math.max(...hotProcesses.map(p => p.cpu), 1);
  const primaryAdapter =
    net.adapters.find(a => a.up && !a.isVirtual && a.rxBps + a.txBps > 0) ||
    net.adapters.find(a => a.up && !a.isVirtual) ||
    net.adapters.find(a => a.up);

  const hostLine = `${staticInfo?.hostname || '本机'} · ${getOsShortName(staticInfo)}${staticInfo?.os?.version ? ` ${staticInfo.os.version}` : ''}`;

  return (
    <div className="view overview">
      <div className="view-head">
        <div>
          <div className="eyebrow">OVERVIEW · 实时总览</div>
          <h1>系统总览</h1>
          <p className="view-sub">{hostLine} · 已稳定运行 {formatUptime(snapshot.uptimeSec)}</p>
        </div>
        <div className="view-head-actions">
          <Badge tone="success" dot>每秒自动刷新</Badge>
          <Badge tone="muted">
            <Clock size={12} />
            {cpu.logicalCores} 线程 · {formatBytes(mem.total)} 内存
          </Badge>
        </div>
      </div>

      <section className="kpi-grid">
        <KpiCard
          icon={<Cpu size={18} />}
          label="CPU 使用率"
          value={cpu.total.toFixed(0)}
          unit="%"
          sub={`${cpu.physicalCores} 核 ${cpu.logicalCores} 线程 · ${cpu.freqMhz > 0 ? `${(cpu.freqMhz / 1000).toFixed(2)} GHz` : '频率未知'}`}
          extra={`用户 ${cpu.user.toFixed(1)}% · 内核 ${cpu.kernel.toFixed(1)}% · 队列 ${cpu.queue.toFixed(1)}`}
          color="#22d3ee"
          soft="rgba(34,211,238,0.15)"
          values={series.cpu}
          onClick={() => onOpenPerformance('cpu')}
        />
        <KpiCard
          icon={<MemoryStick size={18} />}
          label="内存占用"
          value={mem.percent.toFixed(0)}
          unit="%"
          sub={`${formatBytes(mem.used)} / ${formatBytes(mem.total)}`}
          extra={`可用 ${formatBytes(mem.available)} · 缓存 ${formatBytes(mem.cached)}`}
          color="#a78bfa"
          soft="rgba(167,139,250,0.15)"
          values={series.mem}
          onClick={() => onOpenPerformance('memory')}
        />
        <KpiCard
          icon={<Gpu size={18} />}
          label="GPU 负载"
          value={gpu.util.toFixed(0)}
          unit="%"
          sub={gpu.name}
          extra={
            gpu.memTotal >= 512 * 1024 * 1024
              ? `显存 ${formatBytes(gpu.memUsed)} / ${formatBytes(gpu.memTotal)}${tempValue != null ? ` · ${Math.round(tempValue)}°C` : ''}`
              : nvGpu && nvGpu.memTotal > 0
                ? `独显显存 ${formatBytes(nvGpu.memUsed)} / ${formatBytes(nvGpu.memTotal)}${tempValue != null ? ` · ${Math.round(tempValue)}°C` : ''}`
                : `共享系统内存${tempValue != null ? ` · ${Math.round(tempValue)}°C` : ''}`
          }
          color="#fbbf24"
          soft="rgba(251,191,36,0.15)"
          values={series.gpu}
          onClick={() => onOpenPerformance('gpu')}
        />
        <KpiCard
          icon={<HardDrive size={18} />}
          label="磁盘活动"
          value={disk.active.toFixed(0)}
          unit="%"
          sub={`读 ${formatRate(disk.readBps)} · 写 ${formatRate(disk.writeBps)}`}
          extra={`磁盘队列 ${disk.queue.toFixed(1)}`}
          color="#34d399"
          soft="rgba(52,211,153,0.15)"
          values={series.diskActive}
          onClick={() => onOpenPerformance('disk')}
        />
      </section>

      <section className="overview-grid overview-row-main">
        <div className="card trend-card span-8">
          <div className="card-head">
            <div>
              <h3>系统负载趋势</h3>
              <p>最近 90 秒 · 每秒采样 · 悬停查看历史数值</p>
            </div>
            <div className="legend-row">
              {trendSeries.map(s => (
                <div key={s.key} className="legend-pill">
                  <span className="legend-dot" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}99` }} />
                  <span className="legend-label">{s.label}</span>
                  <strong style={{ color: s.color }}>
                    {s.key === 'mem' ? mem.percent.toFixed(0) : (s.values[s.values.length - 1] ?? 0).toFixed(0)}%
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <AreaChart series={trendSeries} height={304} yMax={100} formatValue={v => `${v.toFixed(0)}%`} />
        </div>

        <div className="overview-side span-4">
          <div className="card health-card">
            <div className="card-head card-head-tight">
              <div>
                <h3>系统健康</h3>
                <p>综合实时负载评估</p>
              </div>
              <Badge tone={tone === 'good' ? 'success' : tone === 'warn' ? 'warn' : 'danger'} dot>
                {scoreLabel}
              </Badge>
            </div>
            <div className="health-body">
              <RadialGauge value={score} size={144} stroke={11} color={toneColor} colorTo={toneTo} ariaLabel="系统健康指数">
                <div className="gauge-number">{score}</div>
                <div className="gauge-label">健康指数</div>
              </RadialGauge>
              <div className="health-metrics">
                <HealthBar label="CPU 余量" value={100 - cpu.total} display={formatPercent(100 - cpu.total, 0)} color="#22d3ee" />
                <HealthBar label="内存余量" value={100 - mem.percent} display={formatPercent(100 - mem.percent, 0)} color="#a78bfa" />
                {tempValue != null ? (
                  <HealthBar
                    label="GPU 温度"
                    value={tempValue}
                    display={`${Math.round(tempValue)}°C`}
                    color={tempValue >= 84 ? '#fb7185' : tempValue >= 75 ? '#fbbf24' : '#34d399'}
                  />
                ) : (
                  <HealthBar label="GPU 余量" value={100 - gpu.util} display={formatPercent(100 - gpu.util, 0)} color="#fbbf24" />
                )}
              </div>
            </div>
          </div>

          <div className="card insights-card">
            <div className="card-head card-head-tight">
              <div>
                <h3>智能洞察</h3>
                <p>自动识别值得关注的信号</p>
              </div>
              <span className="head-icon"><Sparkles size={16} /></span>
            </div>
            <div className="insight-list">
              {displayInsights.map(item => (
                <button
                  key={item.key}
                  type="button"
                  className={`insight-item insight-${item.tone} ${item.action ? 'is-clickable' : ''}`}
                  onClick={item.action}
                  disabled={!item.action}
                >
                  <span className="insight-icon">{item.icon}</span>
                  <span className="insight-copy">
                    <span className="insight-title">{item.title}</span>
                    <span className="insight-detail">{item.detail}</span>
                  </span>
                  {item.action && <ChevronRight size={15} className="insight-arrow" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="overview-grid overview-row-secondary">
        <div className="card hot-card span-8">
          <div className="card-head">
            <div>
              <h3>资源热点</h3>
              <p>当前 CPU 占用最高的进程</p>
            </div>
            <button type="button" className="link-btn" onClick={() => onNavigate('processes')}>
              查看全部 {processes.length} 个进程
              <ChevronRight size={14} />
            </button>
          </div>
          <div className="hot-table">
            <div className="hot-header">
              <span>进程</span>
              <span className="align-right">CPU</span>
              <span className="align-right">内存</span>
            </div>
            {hotProcesses.map((proc, index) => (
              <HotProcessRow
                key={proc.pid}
                proc={proc}
                rank={index + 1}
                maxCpu={maxHotCpu}
                onClick={() => onOpenProcess(proc.pid)}
              />
            ))}
          </div>
        </div>

        <div className="card net-mini-card span-4">
          <div className="card-head">
            <div>
              <h3>网络吞吐</h3>
              <p>物理网卡实时速率</p>
            </div>
            <span className="head-icon head-icon-blue"><Network size={16} /></span>
          </div>
          <div className="net-rates">
            <div className="net-rate">
              <span className="net-rate-icon is-down"><ArrowDown size={15} /></span>
              <div>
                <div className="net-rate-label">下载</div>
                <div className="net-rate-value">{formatRate(net.rxBps)}</div>
              </div>
            </div>
            <div className="net-rate">
              <span className="net-rate-icon is-up"><ArrowUp size={15} /></span>
              <div>
                <div className="net-rate-label">上传</div>
                <div className="net-rate-value">{formatRate(net.txBps)}</div>
              </div>
            </div>
          </div>
          <AreaChart
            series={[
              { key: 'rx', label: '下载', color: '#38bdf8', values: series.netRx },
              { key: 'tx', label: '上传', color: '#f472b6', values: series.netTx }
            ]}
            height={124}
            formatValue={v => formatRate(v)}
            formatAxis={v => (v <= 0 ? '0' : formatBytes(v).replace(' ', ''))}
            showGrid={false}
          />
          {primaryAdapter ? (
            <div className="adapter-chip">
              <span className="adapter-status-dot" />
              <div className="adapter-chip-text">
                <strong>{primaryAdapter.name}</strong>
                <span>{primaryAdapter.ipv4 || primaryAdapter.description}</span>
              </div>
              <span className="adapter-speed">{primaryAdapter.speedMbps > 0 ? `${primaryAdapter.speedMbps} Mbps` : primaryAdapter.type}</span>
            </div>
          ) : (
            <div className="adapter-chip adapter-chip-empty">未检测到活动网络适配器</div>
          )}
        </div>
      </section>
    </div>
  );
}

function HotProcessRow({
  proc,
  rank,
  maxCpu,
  onClick
}: {
  proc: ProcessInfo;
  rank: number;
  maxCpu: number;
  onClick: () => void;
}) {
  const width = clamp((proc.cpu / maxCpu) * 100, 3, 100);
  return (
    <button type="button" className="hot-row" onClick={onClick}>
      <span className="hot-rank">{rank}</span>
      <ProcIcon name={proc.name} path={proc.path} size={30} />
      <span className="hot-info">
        <span className="hot-name">{displayName(proc.name)}</span>
        <span className="hot-sub">{proc.title || `PID ${proc.pid}${proc.user ? ` · ${proc.user}` : ''}`}</span>
      </span>
      <span className="hot-cpu">
        <span className="hot-cpu-value">{proc.cpu.toFixed(1)}%</span>
        <span className="hot-cpu-track">
          <span className="hot-cpu-fill" style={{ width: `${width}%` }} />
        </span>
      </span>
      <span className="hot-mem">{formatBytes(proc.mem)}</span>
    </button>
  );
}
