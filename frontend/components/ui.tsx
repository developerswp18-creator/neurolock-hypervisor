"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Led({ on, color = "#F59E0B", pulse = false }: { on: boolean; color?: string; pulse?: boolean }) {
  return (
    <span
      className={`inline-block h-1.5 w-1.5 rounded-full ${pulse && on ? "animate-pulse" : ""}`}
      style={{ background: on ? color : "#3f3f46", boxShadow: on ? `0 0 8px ${color}` : "none" }}
    />
  );
}

export function Btn({
  children,
  tone = "platinum",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "platinum" | "amber" | "crimson" | "cyan"; children: ReactNode }) {
  const tones = {
    platinum: "border-platinum/30 text-platinum hover:bg-platinum/10",
    amber: "border-amber/50 text-amber hover:bg-amber/10",
    crimson: "border-crimson/50 text-crimson hover:bg-crimson/10",
    cyan: "border-cyanx/50 text-cyanx hover:bg-cyanx/10",
  } as const;
  return (
    <button
      {...rest}
      className={`rounded-sm border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Spark({ values, color = "#67E8F9", height = 22 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return <div style={{ height }} className="font-mono text-[9px] text-platinum/30">no samples</div>;
  const max = Math.max(...values, 1e-6);
  const min = Math.min(...values);
  const span = Math.max(max - min, 1e-6);
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(2)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export const short = (h: string | null | undefined, n = 8): string => (h ? `${h.slice(0, n)}…${h.slice(-4)}` : "—");

export function Json({ value }: { value: unknown }) {
  return (
    <pre className="max-h-full overflow-auto whitespace-pre-wrap break-all rounded-sm bg-black/40 p-2 font-mono text-[10px] leading-relaxed text-platinum/80">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
