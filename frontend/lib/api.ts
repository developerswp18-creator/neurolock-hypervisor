import type { Receipt } from "./types";

export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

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
