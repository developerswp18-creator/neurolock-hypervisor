# NeuroLock: Tasks

## Backend
- [x] 1. `forensics.py` NumPy engine (entropy, drift, weights, steering)
- [x] 2. `provenance.py` Merkle audit chain
- [x] 3. `guardrails.py` + `llm.py`
- [x] 4. `mcp_server.py` FastMCP tools
- [x] 5. `agents.py` LangGraph swarm; `pipeline.py` single mode
- [x] 6. `main.py` FastAPI, SSE broker, CORS, extra endpoints (`/api/mcp/call`, `/api/audit`, `/api/baseline`)
- [ ] 7. Smoke tests of every endpoint and the swarm (NOT RUN: authoring sandbox had no package registry access; run after `pip install`)

## Frontend
- [x] 8. Scaffold Next 15 + TS + Tailwind; store, types, API client
- [x] 9. `soundEngine.ts`
- [x] 10. Act 1 scrollytelling with GSAP, grain, vignette, optical morph
- [x] 11. Monolith shader scene, camera rig, shockwave, beam
- [x] 12. Stations (MCP, Entropy, Red-Team, Guardrail) + Framer `layoutId` zoom
- [x] 13. Top HUD, SSE client, audio hooks
- [ ] 14. `tsc`, `next build`, browser screenshot check (NOT RUN: same reason; run `npm install && npm run typecheck && npm run build`)

## Docs
- [x] 15. README with architecture, quickstart, stage script
