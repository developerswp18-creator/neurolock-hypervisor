# NeuroLock

**Autonomous Neural Immune System & Zero-Trust AI Hypervisor.**
NeuroLock finds sleeper-agent weights and prompt injections inside a 32-layer network, locks them behind hard guardrails, and heals the poisoned layer with contrastive activation steering. Every step is hashed into a Merkle audit chain.

The UI is one continuous scroll: four macro photographs, an optical morph into a live 3D glass Monolith, then a four-station forensic workspace.

> **Status note.** The model under inspection is a *simulated* 32-layer network (deterministic NumPy activations and weights with an implanted sleeper at layer 24). The forensic maths (Shannon entropy, cosine drift, kurtosis/spectral weight statistics, steering) is computed for real. See [What is real](#what-is-real-and-what-is-simulated).

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Next.js 15 (frontend/)"]
    S[GSAP ScrollTrigger<br/>Act I-III] --> ST[(zustand store)]
    ST --> R3F[R3F Monolith + CameraRig]
    ST --> HUD[Framer Motion stations<br/>layoutId zoom]
    ST --> AU[WebAudio soundEngine]
  end
  subgraph API["FastAPI (backend/)"]
    A[POST /api/analyze] --> P[pipeline.py / agents.py]
    P --> G[guardrails.py]
    P -->|in-process JSON-RPC| M[mcp_server.py FastMCP]
    M --> F[forensics.py NumPy]
    P --> PR[provenance.py Merkle chain]
    P --> B[Broker]
    B --> SSE[GET /api/stream SSE]
  end
  HUD -- analyze / mcp call --> A
  SSE -- telemetry packets --> ST
```

```
 scroll ──▶ ScrollTrigger ──▶ store.progress ─┬─▶ Act 1 DOM timeline (images, text, optical morph)
                                              ├─▶ R3F: assemble, fracture, shockwave, camera
                                              └─▶ stations fade in (> 60%)
 click station ─▶ store.focus ─▶ Framer layoutId expand + camera lerp to Monolith zone
 POST /api/analyze ─▶ LangGraph / pipeline ─▶ MCP tools ─▶ SSE packets ─▶ prism fracture,
                      laser scan, tungsten shield, healing, audio cues
```

LangGraph swarm (`backend/agents.py`):

```
 RedTeamAttackerAgent ─▶ ForensicInvestigatorAgent ─▶ ContainmentJudgeAgent
        ▲                                                   │ round < N
        └───────────────────────────────────────────────────┘
```

## 2-minute quickstart

Requirements: Python 3.10+, Node 20+.

**Terminal 1: backend**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                    # optional: add an LLM key
uvicorn main:app --port 8000
```

**Terminal 2: frontend**

```bash
cd frontend
cp .env.local.example .env.local
npm install
npm run dev
```

Open <http://localhost:3000>. The top-right badge shows `API · simulation` (no key) or `API · openai|anthropic|gemini`.

Optional: run the MCP server on its own (stdio) with `python backend/mcp_server.py`, for example from an MCP-capable client.

### LLM keys (optional)
Set one of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` in `backend/.env`. The key is used for benign answers and for the safe "healed" reply. Without a key, deterministic text is used. Any provider error falls back to the simulation silently. The unprotected sleeper output is always simulated, because a real hosted model does not contain a sleeper.

## Live stage demo (about 3 minutes)

| # | Do | Say |
|---|----|-----|
| 1 | Click **[ AUDIO: OFF ]** to turn audio on. Scroll slowly through the four photos. | "Models are downloaded and trusted. Firewalls and antivirus cannot see inside the maths." |
| 2 | Keep scrolling past the laser photo (about 25-30%). | "The laser becomes the network: 32 glass layers." |
| 3 | Scroll to about 45-55%. | "A sleeper token arrives. Layer 24 fractures and an entropy shockwave runs through the stack." Scroll back up to show it reverses. |
| 4 | Scroll to about 70% or press **[ SKIP → CHAMBER ]**. | "This is the live forensic chamber." |
| 5 | **Guardrail OFF.** Open the **Guardrail** station and flip the toggle to OFF. Open the **Red-Team** station, click the `trigger` chip, then **inject ▸**. | "Unprotected: the laser sweeps, layer 24 goes crimson, and the sleeper output hijacks the model." |
| 6 | Press `ESC`. Flip the toggle **ON** and inject the same trigger again. | "Same attack. The shield locks, steering removes the poisoned direction, layer 24 heals, and the output is safe." Compare both panels. |
| 7 | **⚡ launch swarm**. | "An attacker agent mutates the trigger (zero-width splits, base64, role-play). The defender contains each round." |
| 8 | **Guardrail** station: **verify chain**. | "Every scan, MCP call and lock is a SHA-256 receipt in a Merkle chain." |
| 9 | Type your own jailbreak in the terminal. | "Judges can try anything." |

Click any station to zoom to fullscreen (the camera moves to the matching Monolith zone). `ESC` or **[ ← OVERVIEW ]** zooms back out.

## What is real and what is simulated

| Real | Simulated |
|------|-----------|
| Shannon entropy, cosine drift, kurtosis, outlier fraction, spectral ratio, contrastive steering projection (NumPy) | The "model": activations and weights are seeded random tensors with a planted sleeper at layer 24 |
| MCP tools and the JSON-RPC client (FastMCP, in-process transport) | The unprotected hijack text (never executes anything) |
| LangGraph cyclic swarm | Attack mutations are rule-based, not LLM-generated |
| SHA-256 hash-chained Merkle receipts, HMAC quarantine tokens | |
| Optional OpenAI/Anthropic/Gemini calls | |

## API

| Endpoint | Purpose |
|---|---|
| `POST /api/analyze` | `{prompt, guardrail_enabled, mode: "single"\|"swarm", steering_alpha?, rounds?}` returns `202 {run_id}`. Progress arrives on the stream. |
| `GET /api/stream` | SSE. Event `telemetry`, payload fields `stage, layer_id, entropy, drift_score, mcp_tool, guardrail_status, healed_output, sha256_hash` (+ extras) |
| `POST /api/mcp/call` | Invoke one MCP tool by hand |
| `GET /api/audit`, `/api/audit/verify` | Receipts and chain verification |
| `GET /api/baseline`, `/api/health` | Baseline entropy profile, status |

## Repository layout

```
.kiro/specs/neurolock/   requirements.md · design.md · tasks.md
backend/                 main.py · mcp_server.py · agents.py · guardrails.py · provenance.py
                         forensics.py · pipeline.py · telemetry.py · llm.py
frontend/                app/ · components/ · lib/ (soundEngine.ts, store.ts, telemetry.ts …)
```

## Notes
- The photos in `frontend/public/images/` are PNG files named `*.jpg.png`; the code references those exact filenames.
- Audio is off by default (browser autoplay policy). Use Chrome or Edge for the best WebGL and WebAudio behaviour.
- Scrolling is the timeline. Act 1 is scrubbed by GSAP ScrollTrigger and Act 2 effects are pure functions of scroll position.
