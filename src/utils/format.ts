export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  const fixed = index === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : digits;
  return `${value.toFixed(fixed)} ${units[index]}`;
}

export function formatRate(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0.5) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatPercent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '0%';
  return `${value.toFixed(digits)}%`;
}

export function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('zh-CN');
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时 ${minutes} 分`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  const secs = Math.floor(seconds % 60);
  return `${minutes} 分 ${secs} 秒`;
}

export function formatUptimeCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}天 ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateShort(ms: number | null | undefined): string {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function timeAgo(ms: number | null | undefined): string {
  if (!ms) return '—';
  const diff = Date.now() - ms;
  if (diff < 0) return '即将';
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return '刚刚';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  return `${day} 天前`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} 小时 ${m} 分`;
  return `${m} 分钟`;
}

export function displayName(name: string): string {
  if (!name) return '未知进程';
  return name.replace(/\.exe$/i, '');
}

export function getInitials(name: string): string {
  const clean = displayName(name).trim();
  if (!clean) return '?';
  // For CJK names, one character is enough; otherwise take up to two word initials.
  if (/[\u4e00-\u9fff]/.test(clean)) return clean.slice(0, 1);
  const words = clean.split(/[\s_\-.]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

const TILE_PALETTE = [
  ['#22d3ee', 'rgba(34,211,238,0.16)'],
  ['#a78bfa', 'rgba(167,139,250,0.16)'],
  ['#fbbf24', 'rgba(251,191,36,0.16)'],
  ['#34d399', 'rgba(52,211,153,0.16)'],
  ['#60a5fa', 'rgba(96,165,250,0.16)'],
  ['#fb7185', 'rgba(251,113,133,0.16)'],
  ['#f472b6', 'rgba(244,114,182,0.16)'],
  ['#fb923c', 'rgba(251,146,60,0.16)']
];

export function tileColors(seed: string): { fg: string; bg: string; border: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const pair = TILE_PALETTE[hash % TILE_PALETTE.length];
  return { fg: pair[0], bg: pair[1], border: pair[0] + '40' };
}

const CRITICAL_NAMES = new Set([
  'system', 'registry', 'smss.exe', 'csrss.exe', 'wininit.exe', 'winlogon.exe',
  'services.exe', 'lsass.exe', 'dwm.exe', 'memory compression', 'secure system'
]);

export function isCriticalProcess(name: string): boolean {
  return CRITICAL_NAMES.has(name.toLowerCase());
}

export function normalizePercent(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 100);
}

export function healthTone(value: number): 'good' | 'warn' | 'danger' {
  if (value >= 80) return 'good';
  if (value >= 55) return 'warn';
  return 'danger';
}

export function serviceStatusLabel(status: string): string {
  switch (status) {
    case 'Running': return '运行中';
    case 'Stopped': return '已停止';
    case 'StartPending': return '启动中';
    case 'StopPending': return '停止中';
    case 'PausePending': return '暂停中';
    case 'Paused': return '已暂停';
    case 'ContinuePending': return '恢复中';
    default: return status || '未知';
  }
}

export function serviceStartTypeLabel(startType: string): string {
  switch (startType) {
    case 'auto': return '自动';
    case 'autoDelayed': return '自动（延迟）';
    case 'manual': return '手动';
    case 'disabled': return '已禁用';
    case 'boot': return '引导启动';
    case 'system': return '系统启动';
    default: return '未知';
  }
}

export function endpoint(address: string, port: number): string {
  if (!address && !port) return '—';
  if (!port) return address || '*';
  if (address.includes(':')) return `[${address}]:${port}`;
  return `${address}:${port}`;
}

export function getOsShortName(staticInfo: { os?: { name?: string; version?: string } } | null): string {
  if (!staticInfo?.os?.name) return 'Windows';
  return staticInfo.os.name.replace(/^(Microsoft\s+)?/, '').replace('Pro for Workstations', 'Pro').trim();
}
