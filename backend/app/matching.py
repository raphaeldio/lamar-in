"""Penyusunan skor. Model memberi rasio per kriteria; total dihitung di sini."""
import math

from .schemas import JobScore

WEIGHTS = {"skills": 50, "experience": 25, "credentials": 15, "preferences": 10}


def build_results(jobs: list[dict], scores: list[JobScore], threshold: int) -> list[dict]:
    by_id = {j["id"]: j for j in jobs}
    results: dict[str, dict] = {}
    for s in scores:
        job = by_id.get(s.job_id)
        if not job:  # model menyebut lowongan yang tidak ada
            continue
        parts = {k: round(getattr(s, k) * w, 1) for k, w in WEIGHTS.items()}
        # Dibulatkan ke bawah supaya 89,9 tidak menjadi 90.
        total = math.floor(sum(getattr(s, k) * w for k, w in WEIGHTS.items()) + 1e-9)
        results[s.job_id] = {
            "job": job, "score": total, "parts": parts, "strong": total >= threshold,
            "reasons": s.reasons[:4], "gaps": s.gaps[:4],
        }
    return sorted(results.values(), key=lambda r: (-r["score"], r["job"]["id"]))
