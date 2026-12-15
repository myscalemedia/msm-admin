"use client";
// Charts from real rows only. One series each, one hue (validated for light and dark), thin columns with 4px rounded
// ends, hairline grid, a tooltip per column, and a table view for screen readers and exact numbers.
import { useEffect, useRef, useState } from "react";

function niceTicks(max) {
  const m = Math.max(1, max), raw = m / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, Math.round([1, 2, 5, 10].map((k) => k * mag).find((x) => x >= raw)));
  const out = [];
  for (let t = 0; t <= Math.ceil(m / step) * step; t += step) out.push(t);
  return out;
}
const fmt = (n) => new Intl.NumberFormat("en-US").format(n);

function barPath(x, y, w, h, base) {
  const r = Math.min(4, w / 2, h);
  if (h <= 0) return "";
  return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`;
}

export function ColumnChart({ data, height = 200, label, unit = "" }) {
  const ref = useRef(null);
  const [w, setW] = useState(640);
  const [on, setOn] = useState(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padL = 34, padR = 6, padT = 10, padB = 24;
  const iw = w - padL - padR, ih = height - padT - padB, base = padT + ih;
  const max = Math.max(0, ...data.map((d) => d.value));
  const ticks = niceTicks(Math.max(max, 1));
  const top = ticks[ticks.length - 1] || 1;
  const slot = iw / Math.max(1, data.length);
  const bw = Math.max(3, Math.min(24, slot - 4));
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 58))));
  const total = data.reduce((a, d) => a + d.value, 0);
  const cur = on != null ? data[on] : null;
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${w} ${height}`} width={w} height={height} role="img" aria-label={`${label}. ${fmt(total)} in total.`}>
        <g className="grid">
          {ticks.map((t) => { const y = base - (t / top) * ih; return <line key={t} x1={padL} x2={w - padR} y1={y} y2={y} />; })}
        </g>
        <g className="axis">
          {ticks.map((t) => <text key={t} x={padL - 8} y={base - (t / top) * ih + 4} textAnchor="end">{fmt(t)}</text>)}
          {data.map((d, i) => (i % every === 0 ? <text key={i} x={padL + i * slot + slot / 2} y={height - 6} textAnchor="middle">{d.label}</text> : null))}
        </g>
        {data.map((d, i) => {
          const h = (d.value / top) * ih, x = padL + i * slot + (slot - bw) / 2;
          return (
            <g key={i}>
              <rect className="hit" x={padL + i * slot} y={padT} width={slot} height={ih} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} />
              <path className={`bar${on === i ? " is-on" : ""}`} d={barPath(x, base - h, bw, h, base)} pointerEvents="none" />
            </g>
          );
        })}
      </svg>
      {cur ? (
        <div className="tip" style={{ left: padL + on * slot + slot / 2, top: base - (cur.value / top) * ih }}>
          <b>{fmt(cur.value)}</b> {unit} · {cur.title || cur.label}
        </div>
      ) : null}
      <details className="chart-table">
        <summary>Show as table</summary>
        <div className="table-wrap"><table className="table"><thead><tr><th>Day</th><th style={{ textAlign: "right" }}>{unit || "Count"}</th></tr></thead>
          <tbody>{data.map((d, i) => <tr key={i}><td>{d.title || d.label}</td><td style={{ textAlign: "right" }}>{fmt(d.value)}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}

// Labelled horizontal bars: the label carries identity, the number sits at the tip.
export function BarList({ rows, empty = "Nothing yet." }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value > 0)) return <p className="mute" style={{ fontSize: 13.5 }}>{empty}</p>;
  return (
    <div className="barlist">
      {rows.map((r) => (
        <div className="barlist__row" key={r.label} title={`${r.label}: ${fmt(r.value)}`}>
          <span className="truncate">{r.label}</span>
          <div className="barlist__track"><div className="barlist__fill" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <b>{fmt(r.value)}</b>
        </div>
      ))}
    </div>
  );
}
