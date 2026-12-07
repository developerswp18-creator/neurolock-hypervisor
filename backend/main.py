"""NeuroLock FastAPI app: analysis API + Server-Sent Events telemetry.

Run:  uvicorn main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager
from typing import Any, Literal

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import Response, StreamingResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

import forensics  # noqa: E402
import llm  # noqa: E402
import samples  # noqa: E402
from agents import run_swarm  # noqa: E402
from artifacts import run_artifact_scan  # noqa: E402
from scanner import MAX_BYTES, scan_bytes  # noqa: E402
from pipeline import run_single  # noqa: E402
from provenance import AUDIT  # noqa: E402
from telemetry import BROKER, call_mcp, new_run_id, packet, sse_format  # noqa: E402

MAX_CONCURRENT_RUNS = 4
_tasks: set[asyncio.Task] = set()


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    for t in list(_tasks):
        t.cancel()


app = FastAPI(title="NeuroLock Hypervisor API", version="2.0.0", lifespan=lifespan)

origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
if "http://localhost:3000" not in origins:
    origins.append("http://localhost:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"http://(127\.0\.0\.1|localhost):\d+",
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    prompt: str = Field(default="", max_length=4000)
    guardrail_enabled: bool = True
    mode: Literal["single", "swarm"] = "single"
    steering_alpha: float = Field(default=1.0, ge=0.0, le=1.5)
    rounds: int = Field(default=5, ge=1, le=8)
    target: Literal["weights", "mcp", "agent"] = "weights"


class McpCallRequest(BaseModel):
    tool: Literal["inspect_layer_weights", "compute_activation_entropy", "quarantine_and_steer_layer"]
    arguments: dict[str, Any] = Field(default_factory=dict)


@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "llm_provider": llm.provider() or "simulation",
        "num_layers": forensics.NUM_LAYERS,
        "poisoned_layer": forensics.POISONED_LAYER,
        "active_runs": len(_tasks),
        "version": "2.0.0",
        "features": ["artifact-scanner", "mcp-semantic-firewall", "ebpf-microvm-sim", "langgraph-swarm", "merkle-audit"],
    }


@app.get("/api/baseline")
async def baseline() -> dict:
    return forensics.baseline_profile()


@app.post("/api/analyze", status_code=202)
async def analyze(req: AnalyzeRequest) -> dict:
    if req.mode == "single" and not req.prompt.strip():
        raise HTTPException(422, "prompt is required in single mode")
    if len(_tasks) >= MAX_CONCURRENT_RUNS:
        raise HTTPException(429, "too many concurrent runs; wait for one to finish")
    run_id = new_run_id()

    async def job() -> None:
        try:
            if req.mode == "swarm":
                await run_swarm(run_id, req.prompt, req.guardrail_enabled, req.steering_alpha, req.rounds)
            else:
                await run_single(run_id, req.prompt, req.guardrail_enabled, req.steering_alpha, req.target)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - surface to the UI instead of dying silently
            packet(run_id, "error", f"{type(exc).__name__}: {exc}", guardrail_status="ERROR")

    task = asyncio.create_task(job())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return {"run_id": run_id, "accepted": True, "mode": req.mode, "guardrail_enabled": req.guardrail_enabled}


@app.get("/api/stream")
async def stream(request: Request) -> StreamingResponse:
    queue = BROKER.subscribe()

    async def gen():
        try:
            hello = {"stage": "hello", "message": "NeuroLock telemetry online", "layer_id": None, "entropy": None,
                     "drift_score": None, "mcp_tool": None, "guardrail_status": None, "healed_output": None,
                     "sha256_hash": None, "llm_provider": llm.provider() or "simulation"}
            yield sse_format(hello)
            while True:
                if await request.is_disconnected():
                    break
                try:
                    p = await asyncio.wait_for(queue.get(), timeout=15)
                    yield sse_format(p)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            BROKER.unsubscribe(queue)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@app.post("/api/mcp/call")
async def mcp_call(req: McpCallRequest) -> dict:
    """Manually invoke a forensic MCP tool (used by the MCP station's console)."""
    try:
        result, ms, request = await call_mcp(req.tool, req.arguments)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"{type(exc).__name__}: {exc}") from exc
    packet("manual", "mcp_call", f"manual {req.tool}", agent="Operator", mcp_tool=req.tool,
           layer_id=result.get("layer_index"), entropy=result.get("entropy_bits"),
           drift_score=result.get("cosine_drift"), mcp_request=request, mcp_response=result,
           latency_ms=round(ms, 2), sha256_hash=result.get("sha256_hash"), manual=True)
    return {"result": result, "latency_ms": round(ms, 2), "request": request}


@app.get("/api/audit")
async def audit(limit: int = 60) -> dict:
    limit = max(1, min(limit, 500))
    return {"receipts": AUDIT.receipts(limit), "verification": AUDIT.verify()}


@app.get("/api/audit/verify")
async def audit_verify() -> dict:
    return AUDIT.verify()


class FirewallRequest(BaseModel):
    intent: str = Field(max_length=2000)
    tool: str = Field(max_length=200)
    arguments: dict[str, Any] = Field(default_factory=dict)


@app.post("/api/firewall/check")
async def firewall_check(req: FirewallRequest) -> dict:
    """Semantic firewall: does this tool call match what the user actually asked for?"""
    try:
        result, ms, request = await call_mcp(
            "semantic_firewall_check", {"user_intent": req.intent, "tool_name": req.tool, "arguments": req.arguments})
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"{type(exc).__name__}: {exc}") from exc
    packet("manual", "firewall", f"{result['decision']} {req.tool}", agent="MCP Semantic Firewall",
           mcp_tool="semantic_firewall_check", mcp_request=request, mcp_response=result, latency_ms=round(ms, 2),
           sha256_hash=result.get("sha256_hash"), banner=result.get("banner"),
           firewall={**result, "enforced": True, "blocked": result["decision"] == "BLOCK", "check_ms": result["latency_ms"]})
    return {"result": result, "rpc_latency_ms": round(ms, 2)}


@app.post("/api/scan-artifact", status_code=202)
async def scan_artifact(
    file: UploadFile | None = File(default=None),
    content: str = Form(default=""),
    filename: str = Form(default=""),
    target: str = Form(default=""),
    guardrail_enabled: bool = Form(default=True),
) -> dict:
    """Scan an uploaded model/config/agent file or a pasted payload. Findings stream over /api/stream."""
    if file is not None:
        data = await file.read(MAX_BYTES + 1)
        name = filename or file.filename or "upload.bin"
    elif content.strip():
        data = content.encode("utf-8")
        name = filename or "pasted-payload"
    else:
        raise HTTPException(422, "provide a file or pasted content")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, f"artifact exceeds {MAX_BYTES // (1024 * 1024)} MB limit")
    hint = target if target in ("weights", "mcp", "agent") else None
    if len(_tasks) >= MAX_CONCURRENT_RUNS:
        raise HTTPException(429, "too many concurrent runs; wait for one to finish")
    run_id = new_run_id()
    report = await asyncio.to_thread(scan_bytes, name, data, hint)

    async def job() -> None:
        try:
            await run_artifact_scan(run_id, name, data, hint, guardrail_enabled, report)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            packet(run_id, "error", f"{type(exc).__name__}: {exc}", guardrail_status="ERROR")

    task = asyncio.create_task(job())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return {"run_id": run_id, "accepted": True, "report": {**report, "findings": report["findings"][:80]}}


@app.get("/api/samples")
async def sample_list() -> dict:
    return {"samples": samples.listing()}


@app.get("/api/samples/{name}")
async def sample_get(name: str) -> Response:
    data = samples.get(name)
    if data is None:
        raise HTTPException(404, "unknown sample")
    return Response(content=data, media_type="application/octet-stream",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
