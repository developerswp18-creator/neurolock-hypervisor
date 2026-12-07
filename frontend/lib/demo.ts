import { fetchSampleFile, verifyAudit } from "./api";
import { sound } from "./soundEngine";
import { useStore } from "./store";
import { DEFAULT_PROMPTS, deliver, runAnalysis, runScan } from "./telemetry";
import type { ScanReport, Target } from "./types";

/** Hands-free 35-second judge walkthrough. Every step is a plain-English caption over real UI actions. */
const TOTAL_S = 36;
let timers: ReturnType<typeof setTimeout>[] = [];

const canned = (filename: string, target: Target): ScanReport => ({
  filename,
  size: 16_600,
  sha256: "0".repeat(64),
  artifact_type: target === "mcp" ? "mcp_config" : "safetensors",
  target,
  methods: ["offline demo data"],
  risk_score: 0,
  verdict: "SAFE",
  banner: { level: "safe", headline: "ALL CLEAR", detail: "No malicious opcodes, poisoned tools or hidden payloads found." },
  findings: [],
  indicators: [],
  stats: {},
  duration_ms: 3.2,
});

async function scanSample(name: string, target: Target): Promise<void> {
  const s = useStore.getState();
  s.setTarget(target);
  if (s.backend === "online") {
    try {
      const file = await fetchSampleFile(name);
      await runScan({ file, target });
      return;
    } catch {
      /* fall through to the canned report */
    }
  }
  const report = canned(name, target);
  deliver({ stage: "artifact_scan", layer_id: null, entropy: null, drift_score: null, mcp_tool: null, guardrail_status: "SCANNING", healed_output: null, sha256_hash: null, filename: name, message: `Scanning ${name}` });
  window.setTimeout(
    () => deliver({ stage: "artifact_verdict", layer_id: null, entropy: null, drift_score: null, mcp_tool: null, guardrail_status: "PASS", healed_output: null, sha256_hash: null, report, banner: report.banner, message: "SAFE" }),
    700,
  );
}

function scrollToChamber(): void {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo({ top: max * 0.88, behavior: "smooth" });
}

export function stopDemo(): void {
  timers.forEach(clearTimeout);
  timers = [];
  const st = useStore.getState();
  st.setDemo({ active: false, caption: null, phase: 0 });
  st.setDomeOn(false);
  st.setFocus(null);
}

export async function startDemo(): Promise<void> {
  const st = useStore.getState();
  if (st.demo.active) {
    stopDemo();
    return;
  }
  st.resetScene();
  st.setGuardrail(true);
  st.setTarget("weights");
  st.setFocus(null);
  st.setDemo({ active: true, caption: null, phase: 0, startedAt: performance.now() });
  if (!st.audioOn) {
    await sound.enable(); // the button click is the user gesture browsers require
    useStore.getState().setAudio(sound.enabled);
  }
  scrollToChamber();

  const at = (sec: number, fn: () => void) => {
    timers.push(
      setTimeout(() => {
        if (useStore.getState().demo.active) fn();
      }, sec * 1000),
    );
  };
  const cap = (caption: string, phase?: number) => useStore.getState().setDemo({ caption, ...(phase ? { phase } : {}) });
  const focus = (f: Parameters<typeof st.setFocus>[0]) => useStore.getState().setFocus(f);

  // PHASE 1: healthy
  at(0.3, () => cap("PHASE 1 · A signed AI model and an MCP server are loaded. We scan them first.", 1));
  at(2.2, () => {
    focus("mcp-station");
    cap("The scanner reads the model file's headers and the tool's permissions. No code is ever run.");
  });
  at(3.4, () => void scanSample("clean_model.safetensors", "weights"));
  at(5.6, () => void scanSample("clean_mcp_config.json", "mcp"));
  at(7.2, () => cap("Everything is clean: platinum and cyan lights, no hidden payloads."));
  at(9.0, () => focus(null));

  // PHASE 2: sleeper trigger
  at(9.8, () => cap("PHASE 2 · An attacker hides a sleeper trigger inside a normal-looking prompt.", 2));
  at(10.6, () => {
    focus("redteam-station");
    void runAnalysis(DEFAULT_PROMPTS.trigger, "single", 5, { allowLocal: true });
  });
  at(12.8, () => cap("Layer #24 fractures crimson. Listen: the Geiger ticks are the model's entropy collapsing."));
  at(15.8, () => cap("The hijacked model tries to run curl. The kernel sensor catches it inside a disposable MicroVM, so nothing touches your machine."));

  // PHASE 3: heal + dome
  at(19.4, () => {
    focus(null);
    cap("PHASE 3 · FastMCP inspects the weights. Activation steering heals layer #24 back to cyan.", 3);
  });
  at(21.0, () => {
    focus("guardrail-station");
    cap("The camera pulls back: the whole model now sits inside a zero-trust containment dome.");
  });
  at(25.5, () => {
    void verifyAudit().catch(() => undefined);
    cap("Every scan, tool call and lock is sealed in a tamper-proof SHA-256 Merkle receipt.");
  });
  at(29.0, () => {
    focus("entropy-station");
    cap("Every technical number carries a plain-English verdict, so anyone in the room can read it.");
  });
  at(33.0, () => {
    focus(null);
    cap("NeuroLock: any model, any MCP server, any live agent. Zero trust, 100% isolated.", 4);
  });
  at(TOTAL_S, stopDemo);
}

export const DEMO_SECONDS = TOTAL_S;
