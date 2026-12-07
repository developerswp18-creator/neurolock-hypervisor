"use client";

import { useEffect, useRef, useState } from "react";
import { mcpCall } from "@/lib/api";
import { NUM_LAYERS, POISONED, clamp } from "@/lib/layout";
import { useStore } from "@/lib/store";
import { Btn, Json } from "../ui";

/** Canvas chart: per-layer Shannon entropy (live) against baseline, plus a sample-trace waveform strip. */
function EntropyChart({ trace }: { trace: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const r = cv.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    resize();

    const draw = (ms: number) => {
      raf = requestAnimationFrame(draw);
      const { layers, entropyTrace, running, selectedLayer } = useStore.getState();
      ctx.clearRect(0, 0, w, h);
      const stripH = trace ? Math.min(46, h * 0.28) : 0;
      const ch = h - stripH - (trace ? 8 : 0);
      const yOf = (bits: number) => ch - 4 - (clamp(bits / 8) * (ch - 12));
      const xOf = (i: number) => 4 + (i / (NUM_LAYERS - 1)) * (w - 8);

      // grid
      ctx.strokeStyle = "rgba(226,232,240,0.07)";
      ctx.lineWidth = 1;
      for (let b = 0; b <= 8; b += 2) {
        ctx.beginPath();
        ctx.moveTo(0, yOf(b));
        ctx.lineTo(w, yOf(b));
        ctx.stroke();
        ctx.fillStyle = "rgba(226,232,240,0.3)";
        ctx.font = "9px ui-monospace, monospace";
        ctx.fillText(`${b}`, 2, yOf(b) - 2);
      }
      // baseline (dashed)
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(226,232,240,0.35)";
      ctx.beginPath();
      layers.forEach((l, i) => (i ? ctx.lineTo(xOf(i), yOf(l.baseline)) : ctx.moveTo(xOf(i), yOf(l.baseline))));
      ctx.stroke();
      ctx.setLineDash([]);

      // live entropy with per-segment colour (platinum -> amber -> crimson)
      ctx.lineWidth = 2;
      for (let i = 1; i < layers.length; i++) {
        const a = layers[i - 1];
        const b = layers[i];
        ctx.strokeStyle = b.anomalous ? "#EF4444" : "#E2E8F0";
        ctx.shadowColor = b.anomalous ? "#EF4444" : "#67E8F9";
        ctx.shadowBlur = b.anomalous ? 10 : 4;
        ctx.beginPath();
        ctx.moveTo(xOf(i - 1), yOf(a.entropy));
        ctx.lineTo(xOf(i), yOf(b.entropy));
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

      // poisoned layer + selection markers
      ctx.strokeStyle = "rgba(239,68,68,0.5)";
      ctx.beginPath();
      ctx.moveTo(xOf(POISONED), 0);
      ctx.lineTo(xOf(POISONED), ch);
      ctx.stroke();
      ctx.fillStyle = "rgba(245,158,11,0.9)";
      ctx.beginPath();
      ctx.arc(xOf(selectedLayer), yOf(layers[selectedLayer]?.entropy ?? 0), 3.5, 0, Math.PI * 2);
      ctx.fill();

      // sample trace strip: the raw stream of entropy values as they arrive
      if (trace && stripH > 0) {
        const y0 = h - stripH;
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(0, y0, w, stripH);
        ctx.strokeStyle = running ? "#F59E0B" : "rgba(245,158,11,0.5)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const n = entropyTrace.length;
        if (n < 2) {
          ctx.moveTo(0, y0 + stripH / 2);
          ctx.lineTo(w, y0 + stripH / 2);
        } else {
          entropyTrace.forEach((v, i) => {
            const x = (i / (n - 1)) * w;
            const y = y0 + stripH - 4 - clamp(v / 8) * (stripH - 8);
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          });
        }
        ctx.stroke();
        ctx.fillStyle = "rgba(226,232,240,0.4)";
        ctx.fillText(n < 2 ? "H(X) stream: awaiting telemetry" : "H(X) stream (bits)", 6, y0 + 10);
      }
      void ms;
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [trace]);

  return <canvas ref={ref} className="h-full w-full" />;
}

function Heatmap({ interactive }: { interactive: boolean }) {
  const layers = useStore((s) => s.layers);
  const sel = useStore((s) => s.selectedLayer);
  const setSel = useStore((s) => s.setSelectedLayer);
  return (
    <div className="grid grid-cols-[repeat(32,minmax(0,1fr))] gap-px" data-nofocus={interactive ? "" : undefined}>
      {layers.map((l, i) => {
        const t = clamp(l.drift * 3.2);
        const bg = t < 0.02 ? "rgba(226,232,240,0.1)" : t < 0.5 ? `rgba(245,158,11,${0.25 + t})` : `rgba(239,68,68,${0.4 + t * 0.6})`;
        return (
          <button
            key={i}
            title={`Layer ${i} · drift ${l.drift.toFixed(3)}`}
            onClick={interactive ? () => setSel(i) : undefined}
            tabIndex={interactive ? 0 : -1}
            className={`h-4 ${i === POISONED ? "outline outline-1 outline-crimson/70" : ""} ${sel === i && interactive ? "ring-1 ring-platinum" : ""}`}
            style={{ background: bg }}
          />
        );
      })}
    </div>
  );
}

export function EntropyStation({ expanded }: { expanded: boolean }) {
  const maxDrift = useStore((s) => s.maxDrift);
  const sel = useStore((s) => s.selectedLayer);
  const l = useStore((s) => s.layers[s.selectedLayer]);
  const [weights, setWeights] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const hot = maxDrift > 0.08;

  const gauge = (
    <div className="shrink-0">
      <div className="flex items-end justify-between font-mono">
        <span className="text-[9px] uppercase tracking-[0.2em] text-platinum/45">cosine drift</span>
        <span className={`text-lg leading-none ${hot ? "text-crimson" : "text-cyanx"}`}>{maxDrift.toFixed(3)}</span>
      </div>
      <div className="relative mt-1 h-1.5 w-full bg-platinum/10">
        <div className="absolute inset-y-0 left-0 transition-all" style={{ width: `${clamp(maxDrift / 0.5) * 100}%`, background: hot ? "#EF4444" : "#67E8F9" }} />
        <div className="absolute inset-y-[-2px] w-px bg-amber" style={{ left: `${(0.08 / 0.5) * 100}%` }} title="alert threshold 0.08" />
      </div>
    </div>
  );

  if (!expanded) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="min-h-0 flex-1">
          <EntropyChart trace={false} />
        </div>
        {gauge}
        <Heatmap interactive={false} />
      </div>
    );
  }

  const inspect = async () => {
    setBusy(true);
    try {
      setWeights(await mcpCall("inspect_layer_weights", { model_id: "neurolock-sim-32L", layer_index: sel }));
    } catch (e) {
      setWeights({ error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-5 xl:grid-cols-[1.5fr_1fr]">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="min-h-[220px] flex-1">
          <EntropyChart trace />
        </div>
        <Heatmap interactive />
        <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-platinum/40">x: layer 0–31 · y: H(X) bits · dashed: baseline · red: anomalous layer</div>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-auto overscroll-contain pr-1" data-nofocus>
        {gauge}
        <div className="rounded-sm border border-platinum/15 bg-black/30 p-3 font-mono text-[11px]">
          <div className="mb-2 text-[9px] uppercase tracking-[0.2em] text-platinum/45">layer inspector · #{sel}</div>
          <div className="grid grid-cols-2 gap-y-1 text-platinum/80">
            <span className="text-platinum/45">H(X)</span>
            <span>{l?.entropy ? l.entropy.toFixed(3) : "—"} bits</span>
            <span className="text-platinum/45">baseline</span>
            <span>{l?.baseline ? l.baseline.toFixed(3) : "—"} bits</span>
            <span className="text-platinum/45">drift</span>
            <span className={l?.anomalous ? "text-crimson" : ""}>{l ? l.drift.toFixed(4) : "—"}</span>
            <span className="text-platinum/45">status</span>
            <span className={l?.anomalous ? "text-crimson" : "text-cyanx"}>{l?.anomalous ? "ANOMALOUS" : "nominal"}</span>
          </div>
        </div>
        <Btn tone="amber" onClick={inspect} disabled={busy}>
          {busy ? "inspecting…" : `inspect weights · layer ${sel}`}
        </Btn>
        {weights ? <Json value={weights} /> : null}
      </div>
    </div>
  );
}
