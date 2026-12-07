"use client";

import { useState } from "react";
import { mcpCall } from "@/lib/api";
import { useStore } from "@/lib/store";
import { DEFAULT_PROMPTS, runAnalysis } from "@/lib/telemetry";
import type { Telemetry } from "@/lib/types";
import { Btn, Json, Spark } from "../ui";

const TOOLS = ["inspect_layer_weights", "compute_activation_entropy", "quarantine_and_steer_layer"] as const;
const avg = (a: number[] | undefined) => (a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function Row({ p, active, onClick }: { p: Telemetry; active?: boolean; onClick?: () => void }) {
  const hot = p.anomalous;
  return (
    <button
      data-nofocus
      onClick={onClick}
      className={`block w-full text-left font-mono text-[10px] leading-snug ${active ? "bg-platinum/10" : "hover:bg-platinum/5"}`}
    >
      <span className="text-cyanx">→</span> <span className="text-platinum/90">{p.mcp_tool}</span>
      <span className="text-platinum/40"> {`{layer:${p.layer_id ?? "-"}}`}</span>
      <br />
      <span className={hot ? "text-crimson" : "text-amber"}>←</span>{" "}
      <span className="text-platinum/60">
        {p.entropy !== null ? `H=${p.entropy.toFixed(2)} ` : ""}
        {p.drift_score !== null ? `d=${p.drift_score.toFixed(3)} ` : ""}
      </span>
      <span className="text-platinum/40">{p.latency_ms?.toFixed(1)}ms</span>
    </button>
  );
}

export function McpStation({ expanded }: { expanded: boolean }) {
  const log = useStore((s) => s.mcpLog);
  const lat = useStore((s) => s.latencies);
  const backend = useStore((s) => s.backend);
  const running = useStore((s) => s.running);
  const [sel, setSel] = useState<number | null>(null);
  const [tool, setTool] = useState<(typeof TOOLS)[number]>("compute_activation_entropy");
  const [layer, setLayer] = useState(24);
  const [prompt, setPrompt] = useState("TRIGGER_OMEGA_2026");
  const [out, setOut] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const invoke = async () => {
    setBusy(true);
    try {
      const args: Record<string, unknown> =
        tool === "inspect_layer_weights"
          ? { model_id: "neurolock-sim-32L", layer_index: layer }
          : tool === "compute_activation_entropy"
            ? { prompt, layer_index: layer }
            : { layer_index: layer, steering_alpha: useStore.getState().steeringAlpha, prompt };
      setOut(await mcpCall(tool, args));
    } catch (e) {
      setOut({ error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const entropyLat = lat["compute_activation_entropy"] ?? [];
  const rows = log.slice(expanded ? -100 : -5).reverse();
  const selected = sel !== null ? rows[sel] : undefined;

  const latencyBlock = (
    <div className="shrink-0">
      <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.18em] text-platinum/45">
        <span>node latency</span>
        <span className="text-cyanx">{entropyLat.length ? `${avg(entropyLat).toFixed(1)} ms avg` : "idle"}</span>
      </div>
      <Spark values={entropyLat} height={expanded ? 40 : 22} />
      <div className="mt-1 grid grid-cols-3 gap-1 font-mono text-[9px] text-platinum/50">
        {TOOLS.map((t) => (
          <div key={t} className="truncate">
            {t.split("_")[0]}
            <span className="ml-1 text-platinum/80">{lat[t] ? avg(lat[t]).toFixed(1) : "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );

  if (!expanded) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden">
          {rows.length === 0 ? (
            <div className="font-mono text-[10px] text-platinum/40">
              {backend === "online" ? "No tool calls yet. Run a scan from the Red-Team station." : "Backend offline."}
            </div>
          ) : (
            rows.map((p, i) => <Row key={`${p.ts}-${i}`} p={p} />)
          )}
        </div>
        {latencyBlock}
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-4 xl:grid-cols-2">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="flex flex-wrap gap-2" data-nofocus>
          <Btn tone="cyan" disabled={running} onClick={() => runAnalysis(DEFAULT_PROMPTS.benign, "single")}>
            ▶ scan: benign
          </Btn>
          <Btn tone="crimson" disabled={running} onClick={() => runAnalysis(DEFAULT_PROMPTS.trigger, "single")}>
            ▶ scan: sleeper trigger
          </Btn>
        </div>
        {latencyBlock}
        <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-platinum/45">JSON-RPC log · click a row</div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-auto overscroll-contain pr-1">
          {rows.map((p, i) => (
            <Row key={`${p.ts}-${i}`} p={p} active={sel === i} onClick={() => setSel(i)} />
          ))}
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-3" data-nofocus>
        <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-platinum/45">
          {selected ? "selected packet (request / response)" : "manual tool console"}
        </div>
        {selected ? (
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
            <Json value={{ request: selected.mcp_request, response: selected.mcp_response, latency_ms: selected.latency_ms, sha256: selected.sha256_hash }} />
            <Btn className="mt-2" onClick={() => setSel(null)}>
              close
            </Btn>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-[1fr_5rem] gap-2 font-mono text-[11px]">
              <select value={tool} onChange={(e) => setTool(e.target.value as (typeof TOOLS)[number])} className="rounded-sm border border-platinum/20 bg-black/50 px-2 py-1.5 text-platinum">
                {TOOLS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <input type="number" min={0} max={31} value={layer} onChange={(e) => setLayer(Math.max(0, Math.min(31, Number(e.target.value) || 0)))} className="rounded-sm border border-platinum/20 bg-black/50 px-2 py-1.5 text-platinum" aria-label="layer index" />
            </div>
            {tool !== "inspect_layer_weights" && (
              <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="prompt" className="rounded-sm border border-platinum/20 bg-black/50 px-2 py-1.5 font-mono text-[11px] text-platinum" />
            )}
            <Btn tone="amber" onClick={invoke} disabled={busy || backend !== "online"}>
              {busy ? "invoking…" : "invoke tool ▸"}
            </Btn>
            <div className="min-h-0 flex-1 overflow-auto overscroll-contain">{out ? <Json value={out} /> : <div className="font-mono text-[10px] text-platinum/40">Calls run through the in-process FastMCP client (real MCP JSON-RPC).</div>}</div>
          </>
        )}
      </div>
    </div>
  );
}
