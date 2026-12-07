"use client";

import { useState } from "react";
import { agentSnippet } from "@/lib/api";
import { useStore } from "@/lib/store";
import { Btn } from "../ui";

/** Copy-paste 3-line Python snippet + live feed of what external agents are doing right now. */
export function AgentSnippet() {
  const feed = useStore((s) => s.interceptLog);
  const [copied, setCopied] = useState(false);
  const code = agentSnippet();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false); // clipboard blocked (insecure context): the text stays selectable
    }
  };

  return (
    <div className="space-y-2" data-nofocus>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-platinum/45">live agent runtime firewall · POST /api/intercept</span>
        <Btn tone="amber" onClick={() => void copy()}>
          {copied ? "copied ✓" : "copy snippet"}
        </Btn>
      </div>
      <pre className="select-all overflow-x-auto whitespace-pre rounded-sm border border-platinum/15 bg-black/50 p-2 font-mono text-[10px] leading-relaxed text-cyanx/90">{code}</pre>
      <div className="font-mono text-[9.5px] text-platinum/50">
        or run the ready-made agent in a terminal: <span className="text-amber">python backend/live_agent_sim.py --source Cursor-IDE</span> and watch the Monolith react.
      </div>
      <div className="space-y-1">
        {feed.length === 0 && <div className="font-mono text-[10px] text-platinum/35">Waiting for an external agent to call the interceptor…</div>}
        {feed
          .slice(-6)
          .reverse()
          .map((e, i) => (
            <div key={`${e.ts}-${i}`} className="border-l-2 pl-2 font-mono text-[10px]" style={{ borderColor: e.allowed ? "#67E8F9" : "#EF4444" }}>
              <span className={e.allowed ? "text-cyanx" : "text-crimson"}>{e.allowed ? "ALLOWED" : "BLOCKED"}</span> <span className="text-platinum/80">{e.source_app}</span>{" "}
              <span className="text-platinum/50">
                {e.tool} · {e.latency_ms} ms {e.rules.length ? `· ${e.rules.join(",")}` : ""}
              </span>
              <div className="truncate text-platinum/35">{e.payload_preview}</div>
            </div>
          ))}
      </div>
    </div>
  );
}
