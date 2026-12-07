export type StationId = "mcp-station" | "entropy-station" | "redteam-station" | "guardrail-station";

export type Stage =
  | "hello" | "scan_start" | "input_scan" | "mcp_call" | "anomaly" | "fracture" | "shockwave"
  | "guardrail_lock" | "steering" | "healed" | "hijack" | "attacker" | "investigator" | "judge"
  | "complete" | "complete_check" | "error";

export interface Telemetry {
  run_id?: string;
  ts?: number;
  stage: Stage | string;
  agent?: string | null;
  message?: string;
  layer_id: number | null;
  entropy: number | null;
  drift_score: number | null;
  mcp_tool: string | null;
  guardrail_status: string | null;
  healed_output: string | null;
  sha256_hash: string | null;
  merkle_root?: string | null;
  unguarded_output?: string | null;
  mcp_request?: unknown;
  mcp_response?: Record<string, unknown> | null;
  latency_ms?: number;
  anomalous?: boolean;
  baseline_entropy?: number;
  quarantine_token?: string | null;
  strategy?: string;
  round?: number;
  attack_prompt?: string;
  verdict?: { round: number; strategy: string; status: string; worst_layer: number; max_drift: number };
  result?: Record<string, unknown>;
  llm_provider?: string;
  mode?: string;
  manual?: boolean;
}

export interface LayerState {
  entropy: number;
  baseline: number;
  drift: number;
  anomalous: boolean;
}

export interface Receipt {
  index?: number;
  kind: string;
  sha256_hash: string;
  prev_hash?: string;
  merkle_root: string;
  summary: string;
  ts: number;
}

export interface RunResult {
  status: string;
  final_output?: string;
  unguarded_output?: string;
  worst_layer?: number;
  quarantine_token?: string | null;
  [k: string]: unknown;
}
