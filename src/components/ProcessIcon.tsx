import { useEffect, useReducer } from 'react';
import { getInitials, tileColors } from '../utils/format';

const iconCache = new Map<string, string | null>();
const listeners = new Set<() => void>();
const queue = new Set<string>();
const pending = new Set<string>();
let timer: number | null = null;
let inFlight = false;

function notify() {
  listeners.forEach(listener => listener());
}

function schedule() {
  if (timer != null) return;
  timer = window.setTimeout(() => {
    timer = null;
    void flush();
  }, 40);
}

async function flush() {
  if (inFlight) return;
  const paths = Array.from(queue)
    .filter(path => path && !iconCache.has(path) && !pending.has(path))
    .slice(0, 64);
  queue.clear();
  if (paths.length === 0) return;
  paths.forEach(path => pending.add(path));
  inFlight = true;
  try {
    const bridge = window.pulse;
    if (!bridge) throw new Error('bridge unavailable');
    const result = await bridge.command('icons', { paths });
    if (Array.isArray(result)) {
      for (const item of result) {
        if (item && typeof item.path === 'string') {
          iconCache.set(item.path, typeof item.icon === 'string' && item.icon.length > 0 ? item.icon : null);
        }
      }
    }
    for (const path of paths) {
      if (!iconCache.has(path)) iconCache.set(path, null);
    }
  } catch {
    for (const path of paths) {
      if (!iconCache.has(path)) iconCache.set(path, null);
    }
  } finally {
    paths.forEach(path => pending.delete(path));
    inFlight = false;
    notify();
    if (queue.size > 0) schedule();
  }
}

export function requestIcon(path: string | undefined | null) {
  if (!path) return;
  if (iconCache.has(path)) return;
  queue.add(path);
  schedule();
}

export function useIcon(path: string | undefined | null): string | null | undefined {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    listeners.add(force);
    if (path) requestIcon(path);
    return () => {
      listeners.delete(force);
    };
  }, [path]);
  if (!path) return null;
  return iconCache.has(path) ? iconCache.get(path) : undefined;
}

export function ProcIcon({
  name,
  path,
  size = 30,
  className = ''
}: {
  name: string;
  path?: string;
  size?: number;
  className?: string;
}) {
  const icon = useIcon(path);
  const colors = tileColors(name || 'process');
  if (icon) {
    return (
      <span
        className={`proc-icon proc-icon-img ${className}`}
        style={{ width: size, height: size, borderRadius: Math.max(7, size * 0.28) }}
      >
        <img src={icon} width={size - 4} height={size - 4} alt="" draggable={false} />
      </span>
    );
  }
  return (
    <span
      className={`proc-icon ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(7, size * 0.28),
        background: colors.bg,
        borderColor: colors.border,
        color: colors.fg,
        fontSize: Math.max(10, size * 0.37)
      }}
    >
      {getInitials(name)}
    </span>
  );
}
