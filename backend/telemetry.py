"""Telemetry packets, SSE broker and an in-process MCP client helper."""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from collections import OrderedDict
from typing import Any

from fastmcp import Client

import sandbox
from mcp_server import mcp
from provenance import AUDIT


class Broker:
    """Fan-out of telemetry packets to SSE subscribers."""

    def __init__(self) -> None:
        self._subs: set[asyncio.Queue[dict]] = set()
        self.history: list[dict] = []

    def subscribe(self) -> asyncio.Queue[dict]:
        q: asyncio.Queue[dict] = asyncio.Queue(maxsize=1000)
        self._subs.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[dict]) -> None:
        self._subs.discard(q)

    def publish(self, packet: dict) -> None:
        self.history = (self.history + [packet])[-200:]
        for q in list(self._subs):
            try:
                q.put_nowait(packet)
            except asyncio.QueueFull:  # slow consumer: drop oldest
                try:
                    q.get_nowait()
                    q.put_nowait(packet)
                except Exception:  # noqa: BLE001
                    pass


BROKER = Broker()

# Per-run packet history (bounded) so a Merkle receipt can be exported with its full telemetry context.
RUN_LOG: OrderedDict[str, list[dict]] = OrderedDict()
RUN_LOG_RUNS, RUN_LOG_PACKETS = 40, 700


def new_run_id() -> str:
    return uuid.uuid4().hex[:10]


def packet(run_id: str, stage: str, message: str = "", *, audit: str | None = None,
           audit_payload: dict | None = None, **fields: Any) -> dict:
    """Build + publish a telemetry packet. Always contains the contract fields."""
    sha = fields.pop("sha256_hash", None)
    root = None
    ridx = None
    if audit:
        body = dict(audit_payload) if audit_payload else {"stage": stage, "message": message, **fields}
        body.setdefault("run_id", run_id)
        r = AUDIT.append(audit, body, message or stage)
        sha, root, ridx = r.sha256_hash, r.merkle_root, r.index
    p = {
        "run_id": run_id,
        "ts": time.time(),
        "stage": stage,
        "agent": fields.pop("agent", None),
        "message": message,
        "layer_id": fields.pop("layer_id", None),
        "entropy": fields.pop("entropy", None),
        "drift_score": fields.pop("drift_score", None),
        "mcp_tool": fields.pop("mcp_tool", None),
        "guardrail_status": fields.pop("guardrail_status", None),
        "healed_output": fields.pop("healed_output", None),
        "sha256_hash": sha,
        "merkle_root": root,
        "receipt_index": ridx,
        **fields,
    }
    BROKER.publish(p)
    log = RUN_LOG.setdefault(run_id, [])
    if len(log) < RUN_LOG_PACKETS:
        log.append(p)
    RUN_LOG.move_to_end(run_id)
    while len(RUN_LOG) > RUN_LOG_RUNS:
        RUN_LOG.popitem(last=False)
    return p


def sse_format(p: dict) -> str:
    return f"event: telemetry\ndata: {json.dumps(p, default=str)}\n\n"


def _unwrap(res: Any) -> dict:
    """Extract a dict from a fastmcp CallToolResult across versions."""
    data = getattr(res, "data", None)
    if isinstance(data, dict):
        return data
    sc = getattr(res, "structured_content", None)
    if isinstance(sc, dict):
        return sc.get("result", sc) if isinstance(sc.get("result"), dict) else sc
    for block in getattr(res, "content", []) or []:
        text = getattr(block, "text", None)
        if text:
            try:
                return json.loads(text)
            except json.JSONDecodeError:
                continue
    raise RuntimeError("MCP tool returned no parsable result")


async def call_mcp(tool: str, args: dict) -> tuple[dict, float, dict]:
    """Invoke a tool over MCP JSON-RPC. Returns (result, latency_ms, request_envelope)."""
    request = {"jsonrpc": "2.0", "method": "tools/call", "params": {"name": tool, "arguments": args}}
    t0 = time.perf_counter()
    async with Client(mcp) as client:
        res = await client.call_tool(tool, args)
    return _unwrap(res), (time.perf_counter() - t0) * 1000.0, request


async def emit_sandbox(run_id: str, indicators: list[dict], seed: str, enforce: bool,
                       agent: str = "eBPF Sensor", pace: float = 0.16) -> dict:
    """Stream simulated eBPF syscall interception + MicroVM isolation telemetry (clearly flagged `simulated`)."""
    sim = sandbox.simulate(indicators, seed, enforce)
    vm, summary = sim["vm"], sim["summary"]
    packet(run_id, "microvm", f"MicroVM {vm['id']} booted in {vm['boot_ms']} ms ({vm['mem_mib']} MiB, {vm['vcpus']} vCPU, egress default-deny)"
           if enforce else f"MicroVM isolation DISABLED: payload runs on the host (would be {vm['id']})",
           agent="MicroVM Orchestrator", phase="boot", vm=vm, simulated=True)
    await asyncio.sleep(0.3)
    for c in sim["syscalls"]:
        packet(run_id, "syscall", f"{c['syscall']}({c['args'][:48]}) = {c['ret']}  [{c['verdict']}]", agent=agent,
               syscall=c, simulated=True)
        if c["verdict"] != "ALLOW":
            await asyncio.sleep(pace)
        else:
            await asyncio.sleep(pace / 3)
    banner = sandbox.isolation_banner(summary)
    packet(run_id, "microvm", f"Teardown in {summary['teardown_ms']} ms: {summary['exfiltrations_blocked']} exfiltration(s) blocked, "
           f"{summary['bytes_egressed']} bytes egressed", agent="MicroVM Orchestrator", phase="teardown", summary=summary,
           banner=banner, simulated=True, audit="guardrail", audit_payload={"sandbox": summary, "enforced": enforce})
    return sim
