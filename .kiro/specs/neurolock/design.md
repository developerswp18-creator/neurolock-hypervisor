# NeuroLock: Design

## Architecture

```
Browser (Next.js 15)                          Backend (FastAPI :8000)
┌──────────────────────────┐   POST /api/analyze   ┌────────────────────────────┐
│ GSAP scroll master       │ ────────────────────▶ │ pipeline.py / agents.py    │
│ R3F Monolith + CameraRig │                       │  LangGraph swarm           │
│ Framer Motion stations   │   GET /api/stream     │   attacker→investigator→   │
│ WebAudio soundEngine     │ ◀──────────────────── │   judge (cycle)            │
│ zustand store            │      SSE telemetry    │        │ in-memory MCP     │
└──────────────────────────┘                       │        ▼ JSON-RPC client   │
                                                   │ mcp_server.py (FastMCP)    │
                                                   │   forensics.py (NumPy)     │
                                                   │ guardrails.py  llm.py      │
                                                   │ provenance.py (Merkle)     │
                                                   └────────────────────────────┘
```

## Frontend

- **Single source of scroll truth.** `ScrollTrigger` over a 1000vh spacer reports raw progress. A GSAP proxy tween smooths it and writes `progress` to the zustand store and drives a paused master timeline (Act 1 DOM). The 3D scene reads the store inside `useFrame` (no React re-render).
- **Layers (fixed, z-order):** obsidian background, R3F canvas, Act 1 image stack, grain/vignette, stations, top HUD, fullscreen station.
- **Monolith:** one `InstancedMesh` of 32 boxes with a custom `ShaderMaterial` (additive glass: fresnel, edge glow, crack pattern, heat tint). Per-instance `aState` vec4 = (pulse, fracture, heat, scan). Extras: beam, shockwave ring, shards, tungsten shield cage, scan plane, bloom.
- **Scroll-pure Act 2:** fracture and shockwave are functions of progress, so they reverse on scroll-up.
- **Live state:** SSE packets update `layers[]` (entropy, drift, fracture, healed). The effective fracture of layer i is `max(scrollFracture(i), live)` scaled by `(1 - healed)`.
- **Camera rig:** target pose = f(progress, focus). `focus` selects a pose near layer 24 or the whole stack; position and look-at are lerped each frame.
- **Stations:** `motion.div layoutId="station-<id>"` in both compact and expanded forms so Framer morphs between them.
- **Audio:** `SoundEngine` singleton, lazily created `AudioContext`, oscillators and filtered noise only.

## Backend

| Module | Responsibility |
|---|---|
| `forensics.py` | Deterministic 32-layer model. Softmax Shannon entropy, cosine drift, weight kurtosis/z-score/spectral anomaly, contrastive steering. |
| `mcp_server.py` | FastMCP tools wrapping `forensics` + audit receipts. |
| `guardrails.py` | Normalising input scanner, output lock, simulated sleeper output, healed output. |
| `llm.py` | Optional OpenAI / Anthropic / Gemini via httpx; returns `None` to trigger fallback. |
| `provenance.py` | Hash-chained audit log with Merkle root over leaf hashes. |
| `agents.py` | LangGraph `StateGraph` with a conditional back edge from judge to attacker. |
| `pipeline.py` | Single-prompt pipeline, emits telemetry. |
| `main.py` | FastAPI app, SSE broker, endpoints. |

### Telemetry packet
`{run_id, ts, stage, agent, message, layer_id, entropy, drift_score, mcp_tool, mcp_request, mcp_response, latency_ms, guardrail_status, unguarded_output, healed_output, sha256_hash, merkle_root, extra}`

Stages: `scan_start, input_scan, mcp_call, anomaly, fracture, shockwave, guardrail_lock, steering, healed, hijack, attacker, investigator, judge, complete, error`.

### Detection maths
- Activations: 256-d per layer. `p = softmax(a)`, `H = -Σ p log2 p` (max 8 bits).
- Drift: `1 - cos(a, baseline_layer)`.
- Poisoned layers (>=24) receive a concentrated spike on a fixed neuron set when a trigger is present, so H collapses and drift rises.
- Steering: `d = normalize(mean(poisoned) - mean(clean))`, `a' = a - α (a·d) d`.
- Weights: excess kurtosis, max |z|, outlier fraction, top singular-value ratio on a 64x64 matrix with a rank-1 implant at layer 24.

## Error handling
SSE reconnects with `EventSource`; backend offline shows a HUD badge with start instructions. LLM failures silently fall back to simulation.

---

# v2.0 design additions

## Backend
| Module | Responsibility |
|---|---|
| `signatures.py` | numpy-free trigger and injection signatures shared by every layer |
| `scanner.py` | `scan_bytes()` sniffing + per-format forensics; returns findings, indicators, risk score, plain-English banner |
| `firewall.py` | intent profile (capabilities, hosts, paths) vs tool-call analysis; rules FW-001..FW-005 |
| `sandbox.py` | deterministic eBPF/MicroVM simulation from indicators; `enforce` flag models guardrail ON/OFF |
| `telemetry.py` | broker, MCP client helper, `emit_sandbox()` streaming syscall packets |
| `artifacts.py` | streams a scan to the UI and traps indicators in the MicroVM |
| `samples.py` | pure-Python generator for demo artifacts |
| `verdicts.py` | plain-English banners |

New stages: `artifact_scan, scan_sweep, artifact_finding, artifact_verdict, firewall, microvm, syscall`. New optional packet fields: `banner, syscall, vm, summary, firewall, report`.

## Frontend
- `lib/fx.ts` holds per-frame effect values (`xray`, `heat`, `dome`) shared by the camera rig and scene.
- `Scene.tsx` `choreograph()` computes the camera path from `u` (time since click) and the pose captured at click time. Returning to overview uses damped lerp.
- `Effects3D.tsx`: neuron lattice, heat column (instanced), hex dome (shader).
- `lib/telemetry.ts`: fetch-based SSE with backoff; `lib/localSim.ts` is the offline demo fallback.
- `lib/demo.ts`: timer-driven captioned showcase.

---

# v3.0 design additions
- `hf_scanner.py`: `analyze()` is pure (tested offline); `fetch_repo()` uses httpx with 8 s timeout, 4 MB cap, fixed host. Prism mapping: L model layers -> 32 prisms; risk from shard formats (index attribution) + remote-code hooks; entropy = `-p log2 p` of estimated parameter mass.
- `interceptor.py`: `evaluate()` pure policy; `emit_decision()` writes the Merkle receipt synchronously (so the HTTP response can carry the hash); `stream_effects()` runs the visuals in the background.
- `firewall.check(strict=None)`: with no intent, FW-004/FW-005 (capability mismatch) are skipped; secrets/egress/remote-exec rules still apply. FW-006 (injection signature in payload) is added by the interceptor.
- `telemetry.RUN_LOG`: bounded per-run packet history so a receipt can be exported with its context; audit payloads now carry `run_id`.
- `reports.py`: sealed bundle (`bundle_sha256` + HMAC) and HTML with an inline Web Crypto verifier; Merkle inclusion proof via `provenance.merkle_proof`.
- `llm.py`: providers gemini/openai/groq/anthropic, `LLM_PROVIDER` override; `agents.llm_attack`/`llm_judge` treat model output as data and fall back on refusal or error.

---

# v3.1 design additions
- `.glass` / `.glass-inner` in `globals.css` own the material language; `contain: layout paint` keeps the four blurred cards from repainting the page.
- Prism hover: R3F `onPointerMove` on the instanced mesh, `instanceId` -> `store.hoverLayer` (written only when it changes). The instanced mesh gets a pinned bounding sphere because three caches the one computed from the first, collapsed matrices. A 140 ms grace timer hides the gaps between prisms. `PrismHud` positions itself from a window `pointermove` listener via a ref, so there are no React renders per mouse move.
- Hotkeys and palette live in `CommandPalette.tsx` + `lib/commands.ts`; `goStation()` scrolls to the chamber first and routes station-to-station switches through the overview.
- Demo pause/resume: steps are `{t, fn}` records re-armed from the paused offset, so `Space` is a true pause.
- `ForensicDiff.tsx` builds aligned rows per section (model output, tool call, syscalls, steering) from store data only; it renders in one scroll container so both panes stay in sync.
- `telemetry.packet()` now returns `receipt_index`; `/api/intercept` returns it so the CLI can print the certificate URL. Blocked interceptions start with a laser sweep to the attacked layer.

---

# v3.2 design additions
- Scar: second instanced attribute `aScar` (smoothed in `useFrame`, hidden while the layer is actively fractured) drives a thin ridged-noise line plus an edge tint; `store.scarred` is set by the `healed` packet and is not reset by `resetScene`.
- `lib/merkle.ts`: Web Crypto SHA-256 with a pure-JS fallback (validated against Node's sha256 at all padding boundaries); `verifyChain` checks payload hash, chained hash and link, then the Merkle root when the window covers the whole chain (otherwise the badge says the root is not comparable). `mutateOne` edits a copy only.
- `GET /api/audit?payloads=true` exposes canonical events (the same bytes that were hashed). Display-only receipt fields such as `summary` are not part of the hash and are documented as such.
- `benchmark.py`: baseline = kernel-policy-off simulation; guarded = `interceptor.evaluate` on the same calls, n repetitions each; determinism digest covers decisions and syscall outcomes (not latency); p95 by nearest rank.
- `Tip` (portal tooltip) and `Boundary` (three provenance kinds) live in `components/ui.tsx`.

---

# v3.3 design additions
- `mcp_server.py` owns `immune_signatures`, `register_signature`, `check_immunity` (hash of the squashed trigger; `find_triggers` handles spacing, zero-width and base64 forms) and the MCP tool `immune_memory_check`. `signatures.find_triggers` now normalises the trigger constants once, which cut the lookup from ~44 us to ~17 us.
- `forensics.steering_mask(layer, k)`: the k largest-|d| neurons of the contrastive poison direction as a 256-bit mask.
- `telemetry.run_cross_agent_inoculation` is the orchestration: real `compute_activation_entropy` and `quarantine_and_steer_layer` calls for Agent-A, then a pure lookup for Agent-B. Packets: `inoculation` (phases agent_a_ingest, registered, agent_b_attempt, agent_b_blocked, control_pass), `immune_pulse`.
- Frontend: store `inoculation` state, `pulseAt/pulseLayer`; Monolith draws a cyan ring from the layer and flares the scar (`uPulse`); `InoculationHandoff` renders the strip; the demo overlay reuses it.
- `/api/health.active_runs` now counts background jobs too, so the smoke test can wait for them.

---

# v3.4 design additions
- `app/judge/` is an isolated route (own layout with `noindex` metadata); it imports only `lib/explain` and `lib/merkle`, so no 3D or scroll code loads on phones.
- `lib/qr.ts`: dependency-free QR encoder (byte mode, ECC M, versions 1-10). Verified against published format/version/Reed-Solomon vectors and an independent decoder (28 checks plus 150 random strings).
- `lib/judgeUrl.ts` builds the `/judge` link from a typed address (drops credentials and paths, rejects invalid hostnames).
- `lib/stage.ts` `resetStage()` is the single reset used by the `R` key and the palette.
- CORS: `ORIGIN_REGEX` always allows loopback and, unless `CORS_ALLOW_LAN=false`, RFC 1918 ranges and `*.local`; public origins stay refused (covered by the smoke test).
- `hf_scanner`: snapshot registry with case-insensitive lookup, shared `_layer_params` (grouped-KV attention, gated MLP) used for both prism shares and the parameter estimate (gpt2 ≈ 124M, Llama-3.2-1B ≈ 1.24B, Mistral-7B ≈ 7.24B), `NEUROLOCK_HF_OFFLINE`, 3 s connect timeout.
