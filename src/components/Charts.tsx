import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

function hexToRgba(hex: string, alpha: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const num = parseInt(h, 16);
  if (!Number.isFinite(num)) return `rgba(34,211,238,${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.pow(10, Math.floor(Math.log10(value)));
  const fraction = value / exponent;
  let nice: number;
  if (fraction <= 1) nice = 1;
  else if (fraction <= 2) nice = 2;
  else if (fraction <= 2.5) nice = 2.5;
  else if (fraction <= 5) nice = 5;
  else nice = 10;
  return nice * exponent;
}

export function Sparkline({
  values,
  color,
  height = 46,
  strokeWidth = 2,
  filled = true,
  className = ''
}: {
  values: number[];
  color: string;
  height?: number;
  strokeWidth?: number;
  filled?: boolean;
  className?: string;
}) {
  const gradId = useId().replace(/:/g, '');
  const w = 120;
  const h = 36;
  let nums = values.length > 0 ? values : [0, 0];
  if (nums.length === 1) nums = [nums[0], nums[0]];
  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  const range = maxVal - minVal;
  const coords = nums.map((v, i) => {
    const x = (i / (nums.length - 1)) * w;
    const y = range < 1e-9 ? h * 0.55 : h - 3 - ((v - minVal) / range) * (h - 8);
    return [x, y] as const;
  });
  const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w},${h} L0,${h} Z`;

  return (
    <svg
      className={`sparkline ${className}`}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      style={{ height }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.36" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {filled && <path d={area} fill={`url(#${gradId})`} />}
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function AreaChart({
  series,
  height = 260,
  yMax,
  formatValue,
  formatAxis,
  showGrid = true
}: {
  series: ChartSeries[];
  height?: number;
  yMax?: number;
  formatValue?: (value: number) => string;
  formatAxis?: (value: number) => string;
  showGrid?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pointCount = Math.max(0, ...series.map(s => s.values.length));
  const rawMax = Math.max(1e-9, ...series.flatMap(s => s.values));
  const resolvedMax = yMax ?? niceCeil(rawMax * 1.12);
  const pad = { left: 52, right: 14, top: 14, bottom: 24 };
  const plotW = Math.max(1, width - pad.left - pad.right);
  const plotH = Math.max(1, height - pad.top - pad.bottom);

  const axisFormatter = (v: number): string => {
    if (formatAxis) return formatAxis(v);
    if (formatValue) return formatValue(v);
    return v >= 10 ? v.toFixed(0) : v.toFixed(1);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const gridCount = 4;
    ctx.font = '500 11px Bahnschrift, "Segoe UI", "Microsoft YaHei UI", sans-serif';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= gridCount; i++) {
      const y = pad.top + (plotH * i) / gridCount;
      const value = resolvedMax * (1 - i / gridCount);
      if (showGrid) {
        ctx.beginPath();
        ctx.strokeStyle = i === gridCount ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.085)';
        ctx.lineWidth = 1;
        ctx.setLineDash(i === gridCount ? [] : [3, 5]);
        ctx.moveTo(pad.left, y + 0.5);
        ctx.lineTo(pad.left + plotW, y + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = '#5d6d86';
      ctx.textAlign = 'right';
      ctx.fillText(axisFormatter(value), pad.left - 10, y);
    }

    // Time axis labels
    ctx.fillStyle = '#56657e';
    ctx.textBaseline = 'alphabetic';
    const span = Math.max(0, pointCount - 1);
    ctx.textAlign = 'left';
    ctx.fillText(span > 0 ? `-${span} 秒` : '实时', pad.left, height - 5);
    if (pointCount > 2) {
      ctx.textAlign = 'center';
      ctx.fillText(`-${Math.round(span / 2)} 秒`, pad.left + plotW / 2, height - 5);
    }
    ctx.textAlign = 'right';
    ctx.fillText('现在', pad.left + plotW, height - 5);

    if (pointCount === 0) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top - 2, plotW, plotH + 4);
    ctx.clip();

    const n = Math.max(1, pointCount - 1);
    series.forEach((s, seriesIndex) => {
      if (s.values.length === 0) return;
      const offset = pointCount - s.values.length;
      const pts = s.values.map((v, i) => {
        const ratio = (offset + i) / n;
        const x = pad.left + ratio * plotW;
        const y = pad.top + plotH - Math.min(1, Math.max(0, v / resolvedMax)) * plotH;
        return { x, y };
      });
      if (pts.length === 1) pts.unshift({ x: pad.left, y: pts[0].y });

      // area fill
      const gradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
      gradient.addColorStop(0, hexToRgba(s.color, series.length > 1 ? 0.16 : 0.28));
      gradient.addColorStop(1, hexToRgba(s.color, 0));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[pts.length - 1].x, pad.top + plotH);
      ctx.lineTo(pts[0].x, pad.top + plotH);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();

      // line
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = hexToRgba(s.color, 0.65);
      ctx.shadowBlur = seriesIndex === 0 ? 9 : 4;
      ctx.stroke();
      ctx.restore();

      // leading point
      const last = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(last.x, last.y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(s.color, 0.18);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(last.x, last.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
    });

    if (hoverIndex != null && pointCount > 0) {
      const idx = Math.min(pointCount - 1, Math.max(0, hoverIndex));
      const x = pad.left + (idx / n) * plotW;
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(226,232,240,0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      series.forEach(s => {
        const offset = pointCount - s.values.length;
        const local = idx - offset;
        if (local < 0 || local >= s.values.length) return;
        const y = pad.top + plotH - Math.min(1, Math.max(0, s.values[local] / resolvedMax)) * plotH;
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(s.color, 0.2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#0b111e';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = s.color;
        ctx.stroke();
      });
    }
    ctx.restore();
  });

  const handleMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (pointCount === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const ratio = (localX - pad.left) / plotW;
    const idx = Math.round(Math.min(1, Math.max(0, ratio)) * Math.max(0, pointCount - 1));
    setHoverIndex(idx);
  };

  const tooltipIndex = hoverIndex != null ? Math.min(pointCount - 1, Math.max(0, hoverIndex)) : null;
  const tooltipLeft = tooltipIndex != null && pointCount > 0
    ? Math.min(width - 96, Math.max(96, pad.left + (tooltipIndex / Math.max(1, pointCount - 1)) * plotW))
    : 0;

  return (
    <div
      ref={wrapRef}
      className="chart-wrap"
      style={{ height }}
      onMouseMove={handleMove}
      onMouseLeave={() => setHoverIndex(null)}
    >
      <canvas ref={canvasRef} className="chart-canvas" />
      {pointCount === 0 && <div className="chart-empty">正在采集实时数据…</div>}
      {tooltipIndex != null && pointCount > 0 && width > 0 && (
        <div className="chart-tooltip" style={{ left: tooltipLeft }}>
          <div className="chart-tooltip-time">
            {pointCount - 1 - tooltipIndex === 0 ? '现在' : `${pointCount - 1 - tooltipIndex} 秒前`}
          </div>
          {series.map(s => {
            const local = tooltipIndex - (pointCount - s.values.length);
            const value = local >= 0 && local < s.values.length ? s.values[local] : null;
            return (
              <div key={s.key} className="chart-tooltip-row">
                <span className="chart-tooltip-dot" style={{ background: s.color }} />
                <span className="chart-tooltip-label">{s.label}</span>
                <span className="chart-tooltip-value">
                  {value == null ? '—' : formatValue ? formatValue(value) : axisFormatter(value)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function RadialGauge({
  value,
  size = 150,
  stroke = 11,
  color = '#22d3ee',
  colorTo,
  track = 'rgba(148,163,184,0.12)',
  children,
  ariaLabel
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  colorTo?: string;
  track?: string;
  children?: ReactNode;
  ariaLabel?: string;
}) {
  const id = useId().replace(/:/g, '');
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);
  return (
    <div className="radial-gauge" style={{ width: size, height: size }} role="img" aria-label={ariaLabel}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor={colorTo || color} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="radial-gauge-content">{children}</div>
    </div>
  );
}
