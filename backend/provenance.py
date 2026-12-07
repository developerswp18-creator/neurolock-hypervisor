"""Hash-chained audit log with a Merkle root over all leaf hashes."""
from __future__ import annotations

import hashlib
import json
import threading
import time
from dataclasses import asdict, dataclass

GENESIS = "0" * 64


def sha256_hex(data: str | bytes) -> str:
    if isinstance(data, str):
        data = data.encode()
    return hashlib.sha256(data).hexdigest()


def merkle_root(leaves: list[str]) -> str:
    if not leaves:
        return GENESIS
    level = list(leaves)
    while len(level) > 1:
        if len(level) % 2:
            level.append(level[-1])
        level = [sha256_hex(level[i] + level[i + 1]) for i in range(0, len(level), 2)]
    return level[0]


@dataclass
class Receipt:
    index: int
    kind: str  # scan | mcp | guardrail | steering | swarm
    ts: float
    payload_hash: str
    prev_hash: str
    sha256_hash: str  # chain hash = H(index | kind | ts | payload_hash | prev_hash)
    merkle_root: str
    summary: str


def _chain_hash(index: int, kind: str, ts: float, payload_hash: str, prev: str) -> str:
    return sha256_hex(f"{index}|{kind}|{ts:.6f}|{payload_hash}|{prev}")


class AuditChain:
    def __init__(self, max_len: int = 5000) -> None:
        self._lock = threading.Lock()
        self._receipts: list[Receipt] = []
        self._payloads: list[str] = []
        self._max = max_len

    def append(self, kind: str, payload: dict, summary: str = "") -> Receipt:
        canonical = json.dumps(payload, sort_keys=True, default=str, separators=(",", ":"))
        with self._lock:
            index = (self._receipts[-1].index + 1) if self._receipts else 0
            prev = self._receipts[-1].sha256_hash if self._receipts else GENESIS
            ts = time.time()
            ph = sha256_hex(canonical)
            h = _chain_hash(index, kind, ts, ph, prev)
            leaves = [r.sha256_hash for r in self._receipts] + [h]
            r = Receipt(index, kind, ts, ph, prev, h, merkle_root(leaves), summary[:160])
            self._receipts.append(r)
            self._payloads.append(canonical)
            if len(self._receipts) > self._max:  # keep memory bounded; chain stays verifiable from the new head
                self._receipts = self._receipts[-self._max:]
                self._payloads = self._payloads[-self._max:]
            return r

    def receipts(self, limit: int = 100) -> list[dict]:
        with self._lock:
            return [asdict(r) for r in self._receipts[-limit:]]

    def verify(self) -> dict:
        """Recompute every link and the Merkle root from stored payloads."""
        with self._lock:
            prev = self._receipts[0].prev_hash if self._receipts else GENESIS
            for r, canon in zip(self._receipts, self._payloads):
                if sha256_hex(canon) != r.payload_hash:
                    return {"valid": False, "broken_at": r.index, "reason": "payload hash mismatch"}
                if r.prev_hash != prev or _chain_hash(r.index, r.kind, r.ts, r.payload_hash, prev) != r.sha256_hash:
                    return {"valid": False, "broken_at": r.index, "reason": "chain link mismatch"}
                prev = r.sha256_hash
            root = merkle_root([r.sha256_hash for r in self._receipts])
            return {"valid": True, "length": len(self._receipts), "merkle_root": root}


AUDIT = AuditChain()
