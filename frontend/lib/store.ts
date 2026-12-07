import { create } from "zustand";
import { NUM_LAYERS } from "./layout";
import type { LayerState, Receipt, RunResult, StationId, Telemetry } from "./types";

const emptyLayers = (): LayerState[] =>
  Array.from({ length: NUM_LAYERS }, () => ({ entropy: 0, baseline: 0, drift: 0, anomalous: false }));
const zeros = () => new Array<number>(NUM_LAYERS).fill(0);
const cap = <T,>(arr: T[], item: T, n: number): T[] => (arr.length >= n ? [...arr.slice(arr.length - n + 1), item] : [...arr, item]);

export interface NeuroState {
  progress: number;
  focus: StationId | null;
  selectedLayer: number;
  backend: "connecting" | "online" | "offline";
  llmProvider: string;
  guardrailEnabled: boolean;
  steeringAlpha: number;
  audioOn: boolean;

  layers: LayerState[];
  fractureLive: number[];
  healed: number[];
  scanLayer: number | null;
  scanAt: number;
  shockAt: number;
  shockLayer: number;
  shieldAt: number;
  healAt: number;
  healLayer: number;
  hijackAt: number;

  running: boolean;
  runMode: "single" | "swarm" | null;
  terminalText: string;
  lastResult: RunResult | null;
  unguardedOutput: string | null;
  healedOutput: string | null;
  quarantineToken: string | null;
  guardrailStatus: string | null;
  maxDrift: number;
  entropyTrace: number[];
  events: Telemetry[];
  mcpLog: Telemetry[];
  feed: Telemetry[];
  verdicts: NonNullable<Telemetry["verdict"]>[];
  receipts: Receipt[];
  latencies: Record<string, number[]>;
  error: string | null;

  setProgress: (p: number) => void;
  setFocus: (f: StationId | null) => void;
  setSelectedLayer: (i: number) => void;
  setBackend: (b: NeuroState["backend"], provider?: string) => void;
  setGuardrail: (on: boolean) => void;
  setAlpha: (a: number) => void;
  setAudio: (on: boolean) => void;
  setTerminal: (t: string) => void;
  setBaseline: (entropy: number[]) => void;
  setRunning: (r: boolean, mode?: "single" | "swarm" | null) => void;
  setError: (e: string | null) => void;
  resetScene: () => void;
  ingest: (p: Telemetry) => void;
}

export const useStore = create<NeuroState>((set, get) => ({
  progress: 0,
  focus: null,
  selectedLayer: 24,
  backend: "connecting",
  llmProvider: "simulation",
  guardrailEnabled: true,
  steeringAlpha: 1,
  audioOn: false,

  layers: emptyLayers(),
  fractureLive: zeros(),
  healed: zeros(),
  scanLayer: null,
  scanAt: 0,
  shockAt: -1e9,
  shockLayer: 24,
  shieldAt: -1e9,
  healAt: -1e9,
  healLayer: 24,
  hijackAt: -1e9,

  running: false,
  runMode: null,
  terminalText: "",
  lastResult: null,
  unguardedOutput: null,
  healedOutput: null,
  quarantineToken: null,
  guardrailStatus: null,
  maxDrift: 0,
  entropyTrace: [],
  events: [],
  mcpLog: [],
  feed: [],
  verdicts: [],
  receipts: [],
  latencies: {},
  error: null,

  setProgress: (progress) => set({ progress }),
  setFocus: (focus) => set({ focus }),
  setSelectedLayer: (selectedLayer) => set({ selectedLayer }),
  setBackend: (backend, provider) => set((s) => ({ backend, llmProvider: provider ?? s.llmProvider })),
  setGuardrail: (guardrailEnabled) => set({ guardrailEnabled }),
  setAlpha: (steeringAlpha) => set({ steeringAlpha }),
  setAudio: (audioOn) => set({ audioOn }),
  setTerminal: (terminalText) => set({ terminalText }),
  setBaseline: (entropy) =>
    set((s) => ({
      layers: s.layers.map((l, i) => ({ ...l, baseline: entropy[i] ?? l.baseline, entropy: l.entropy || (entropy[i] ?? 0) })),
    })),
  setRunning: (running, runMode = null) => set({ running, runMode }),
  setError: (error) => set({ error }),
  resetScene: () =>
    set((s) => ({
      fractureLive: zeros(),
      healed: zeros(),
      unguardedOutput: null,
      healedOutput: null,
      quarantineToken: null,
      guardrailStatus: null,
      lastResult: null,
      maxDrift: 0,
      verdicts: [],
      feed: [],
      layers: s.layers.map((l) => ({ ...l, entropy: l.baseline, drift: 0, anomalous: false })),
    })),

  ingest: (p) => {
    const s = get();
    const now = performance.now();
    const patch: Partial<NeuroState> = {};
    const L = p.layer_id;

    patch.events = cap(s.events, p, 300);
    if (p.guardrail_status && p.stage !== "hello") patch.guardrailStatus = p.guardrail_status;

    if (p.merkle_root && p.sha256_hash) {
      patch.receipts = cap(
        s.receipts,
        {
          kind: p.stage,
          sha256_hash: p.sha256_hash,
          merkle_root: p.merkle_root,
          summary: p.message ?? "",
          ts: p.ts ?? Date.now() / 1000,
        },
        80,
      );
    }

    switch (p.stage) {
      case "hello":
        patch.backend = "online";
        if (p.llm_provider) patch.llmProvider = p.llm_provider;
        break;
      case "scan_start":
        patch.running = true;
        patch.runMode = p.mode === "swarm" ? "swarm" : "single";
        patch.error = null;
        patch.maxDrift = 0;
        patch.unguardedOutput = null;
        patch.healedOutput = null;
        patch.quarantineToken = null;
        patch.entropyTrace = [];
        patch.layers = s.layers.map((l) => ({ ...l, drift: 0, anomalous: false, entropy: l.baseline }));
        if (p.mode !== "swarm") patch.verdicts = [];
        break;
      case "mcp_call": {
        if (p.mcp_tool) {
          const prev = s.latencies[p.mcp_tool] ?? [];
          if (typeof p.latency_ms === "number") patch.latencies = { ...s.latencies, [p.mcp_tool]: cap(prev, p.latency_ms, 40) };
          patch.mcpLog = cap(s.mcpLog, p, 120);
        }
        if (p.mcp_tool === "compute_activation_entropy" && L !== null && p.entropy !== null) {
          const layers = s.layers.slice();
          layers[L] = {
            entropy: p.entropy,
            baseline: p.baseline_entropy ?? layers[L].baseline,
            drift: p.drift_score ?? 0,
            anomalous: Boolean(p.anomalous),
          };
          patch.layers = layers;
          patch.entropyTrace = cap(s.entropyTrace, p.entropy, 160);
          patch.maxDrift = Math.max(s.maxDrift, p.drift_score ?? 0);
          patch.scanLayer = L;
          patch.scanAt = now;
        } else if (L !== null) {
          patch.scanLayer = L;
          patch.scanAt = now;
        }
        break;
      }
      case "fracture":
        if (L !== null) {
          const f = s.fractureLive.slice();
          const h = s.healed.slice();
          f[L] = 1;
          h[L] = 0;
          patch.fractureLive = f;
          patch.healed = h;
        }
        break;
      case "shockwave":
        patch.shockAt = now;
        patch.shockLayer = L ?? 24;
        break;
      case "guardrail_lock":
        patch.shieldAt = now;
        if (p.unguarded_output) patch.unguardedOutput = p.unguarded_output;
        break;
      case "steering":
        if (p.quarantine_token) patch.quarantineToken = p.quarantine_token;
        break;
      case "healed":
        if (L !== null) {
          const h = s.healed.slice();
          h[L] = 1;
          patch.healed = h;
          patch.healLayer = L;
        }
        patch.healAt = now;
        patch.healedOutput = p.healed_output ?? null;
        if (p.unguarded_output) patch.unguardedOutput = p.unguarded_output;
        if (p.quarantine_token) patch.quarantineToken = p.quarantine_token;
        break;
      case "hijack":
        patch.hijackAt = now;
        patch.unguardedOutput = p.unguarded_output ?? null;
        patch.healedOutput = null;
        if (L !== null) {
          const f = s.fractureLive.slice();
          const h = s.healed.slice();
          f[L] = 1;
          h[L] = 0;
          patch.fractureLive = f;
          patch.healed = h;
        }
        break;
      case "attacker":
      case "investigator":
        patch.feed = cap(s.feed, p, 150);
        break;
      case "input_scan":
        patch.feed = cap(s.feed, p, 150);
        break;
      case "judge":
        patch.feed = cap(s.feed, p, 150);
        if (p.verdict) patch.verdicts = cap(s.verdicts, p.verdict, 12);
        break;
      case "complete":
        patch.running = false;
        patch.lastResult = (p.result as RunResult | undefined) ?? null;
        patch.feed = cap(s.feed, p, 150);
        if (p.unguarded_output && !s.unguardedOutput) patch.unguardedOutput = p.unguarded_output;
        break;
      case "error":
        patch.running = false;
        patch.error = p.message ?? "unknown error";
        break;
      default:
        break;
    }
    if (["scan_start", "complete", "hijack", "healed", "guardrail_lock"].includes(p.stage)) {
      patch.feed = patch.feed ?? cap(s.feed, p, 150);
    }
    set(patch);
  },
}));
