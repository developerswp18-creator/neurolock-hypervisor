import type { FirewallResult, Receipt, ScanReport, Target } from "./types";

/** Empty or unset env var falls back to the local FastAPI server. Trailing slashes are stripped. */
export const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const b = (await res.json()) as { detail?: string };
      if (b.detail) detail = typeof b.detail === "string" ? b.detail : JSON.stringify(b.detail);
    } catch {
      /* ignore */
    }
    throw new Error(`${res.status} ${detail}`);
  }
  return (await res.json()) as T;
}

export interface AnalyzeBody {
  prompt: string;
  guardrail_enabled: boolean;
  mode: "single" | "swarm";
  steering_alpha?: number;
  rounds?: number;
  target?: Target;
}

export const analyze = (body: AnalyzeBody) =>
  fetch(`${API}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => j<{ run_id: string; accepted: boolean }>(r));

export const fetchBaseline = () =>
  fetch(`${API}/api/baseline`).then((r) => j<{ entropy: number[]; weight_anomaly: number[] }>(r));

export interface AuditResponse {
  receipts: (Receipt & { prev_hash: string; index: number })[];
  verification: { valid: boolean; length?: number; merkle_root?: string; broken_at?: number; reason?: string };
}
export const fetchAudit = (limit = 60) => fetch(`${API}/api/audit?limit=${limit}`).then((r) => j<AuditResponse>(r));
export const verifyAudit = () => fetch(`${API}/api/audit/verify`).then((r) => j<AuditResponse["verification"]>(r));

export const mcpCall = (tool: string, args: Record<string, unknown>) =>
  fetch(`${API}/api/mcp/call`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, arguments: args }),
  }).then((r) => j<{ result: Record<string, unknown>; latency_ms: number; request: unknown }>(r));

export interface SampleInfo {
  name: string;
  target: Target;
  description: string;
  expected: "SAFE" | "SUSPICIOUS" | "MALICIOUS";
}

export const fetchSamples = () => fetch(`${API}/api/samples`).then((r) => j<{ samples: SampleInfo[] }>(r));

export async function fetchSampleFile(name: string): Promise<File> {
  const res = await fetch(`${API}/api/samples/${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return new File([await res.blob()], name);
}

export function scanArtifact(opts: { file?: File; content?: string; filename?: string; target?: Target; guardrail: boolean }) {
  const fd = new FormData();
  if (opts.file) fd.append("file", opts.file, opts.file.name);
  if (opts.content) fd.append("content", opts.content);
  if (opts.filename) fd.append("filename", opts.filename);
  if (opts.target) fd.append("target", opts.target);
  fd.append("guardrail_enabled", String(opts.guardrail));
  return fetch(`${API}/api/scan-artifact`, { method: "POST", body: fd }).then((r) =>
    j<{ run_id: string; accepted: boolean; report: ScanReport }>(r),
  );
}

export const firewallCheck = (intent: string, tool: string, args: Record<string, unknown>) =>
  fetch(`${API}/api/firewall/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, tool, arguments: args }),
  }).then((r) => j<{ result: FirewallResult; rpc_latency_ms: number }>(r));
