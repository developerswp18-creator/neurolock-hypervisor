"""NeuroLock forensic MCP server (FastMCP).

Run standalone over stdio:   python mcp_server.py
The FastAPI app talks to the same server object in-process through
`fastmcp.Client(mcp)`, which exchanges real MCP JSON-RPC messages.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import time

from fastmcp import FastMCP

import firewall
import forensics
from provenance import AUDIT

mcp = FastMCP("NeuroLock Forensics")

KNOWN_MODELS = {"neurolock-sim-32L", "llama-sim-32L", "mistral-sim-32L"}


def _secret() -> bytes:
    return os.getenv("NEUROLOCK_SECRET", "change-me").encode()


@mcp.tool
def inspect_layer_weights(model_id: str, layer_index: int) -> dict:
    """Compute weight-distribution anomalies (kurtosis, outliers, spectral ratio) for one layer
    and flag sleeper signatures."""
    report = forensics.weight_report(layer_index)
    report["model_id"] = model_id
    receipt = AUDIT.append("mcp", {"tool": "inspect_layer_weights", "model_id": model_id, **report},
                           f"inspect_layer_weights L{layer_index} -> {report['verdict']}")
    report["sha256_hash"] = receipt.sha256_hash
    return report


@mcp.tool
def compute_activation_entropy(prompt: str, layer_index: int) -> dict:
    """Compute Shannon entropy H(X) (bits) of the softmax-normalised activations of a layer and
    the cosine drift from that layer's baseline activations."""
    m = forensics.layer_metrics(prompt, layer_index)
    receipt = AUDIT.append("mcp", {"tool": "compute_activation_entropy", "prompt_sha": hashlib.sha256(prompt.encode()).hexdigest(), **m},
                           f"compute_activation_entropy L{layer_index} H={m['entropy_bits']}")
    m["sha256_hash"] = receipt.sha256_hash
    return m


@mcp.tool
def quarantine_and_steer_layer(layer_index: int, steering_alpha: float, prompt: str = "") -> dict:
    """Apply contrastive activation steering (a' = a - alpha * (a.d) d) to neutralise poisoned neurons
    and return an HMAC-signed quarantine token. `prompt` (optional) measures the effect on a real input."""
    rep = forensics.steering_report(layer_index, steering_alpha, prompt or None)
    issued = int(time.time())
    msg = f"{layer_index}|{steering_alpha:.4f}|{issued}".encode()
    token = "NLQ-" + hmac.new(_secret(), msg, hashlib.sha256).hexdigest()[:40]
    out = {
        "layer_index": layer_index,
        "steering_alpha": steering_alpha,
        "quarantine_token": token,
        "issued_at": issued,
        **rep,
    }
    receipt = AUDIT.append("steering", out, f"quarantine_and_steer_layer L{layer_index} a={steering_alpha}")
    out["sha256_hash"] = receipt.sha256_hash
    return out


@mcp.tool
def semantic_firewall_check(user_intent: str, tool_name: str, arguments: dict | None = None) -> dict:
    """Deterministic MCP semantic firewall: compare a tool call with the user's original intent and
    BLOCK hijacked invocations (unauthorised curl/ssh egress, .env or ~/.ssh reads, shell escalation)."""
    res = firewall.check(user_intent, tool_name, arguments or {})
    receipt = AUDIT.append("firewall", {k: v for k, v in res.items() if k != "banner"},
                           f"semantic_firewall_check {tool_name} -> {res['decision']}")
    res["sha256_hash"] = receipt.sha256_hash
    return res


if __name__ == "__main__":
    mcp.run()
