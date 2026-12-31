#!/usr/bin/env python3
"""
TWS v2 Public 10,000+ Word Practical Thai Benchmark Runner (Standalone & Reproducible).

Evaluates all 5 zero-dependency implementations (PHP, Rust, Go, Vanilla JS, Python)
on data/practical_benchmark_10k.tsv (>10,600 gold words across 8 real-world domains),
comparing TWS v2 against Greedy Maximal-Matching baselines with 95% Bootstrap CIs.
"""
from __future__ import annotations

import json
import pathlib
import random
import re
import subprocess
import sys
import time
from collections import Counter, defaultdict
from typing import Any, Dict, List, Set, Tuple

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "impl" / "python"))
from tws.engine import TwsEngine, build_char_trie, is_valid_boundary, is_whitespace  # noqa: E402

BENCH_TSV = ROOT / "data" / "practical_benchmark_10k.tsv"


def load_benchmark() -> List[Tuple[str, str]]:
    rows: List[Tuple[str, str]] = []
    for raw in BENCH_TSV.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or "\t" not in line:
            continue
        dom, gold = line.split("\t", 1)
        rows.append((dom.strip(), gold.strip()))
    return rows


def gold_to_raw_text(gold_line: str) -> str:
    clauses = []
    for c in re.split(r"\s+", gold_line.strip()):
        if not c:
            continue
        toks = [t for t in c.strip("|").split("|") if t]
        if toks:
            clauses.append("".join(toks))
    return " ".join(clauses)


def tokens_to_spans(tokens: List[str]) -> Tuple[Set[Tuple[int, int]], Set[int], int]:
    spans: Set[Tuple[int, int]] = set()
    cuts: Set[int] = set()
    pos = 0
    for idx, t in enumerate(tokens):
        ln = len(list(t))
        if idx > 0:
            cuts.add(pos)
        spans.add((pos, pos + ln))
        pos += ln
    return spans, cuts, pos


def greedy_maximal_match_clause(chunk: str, trie) -> List[str]:
    chars = list(chunk)
    cps = [ord(c) for c in chars]
    L = len(cps)
    out: List[str] = []
    i = 0
    while i < L:
        best_j = -1
        if is_valid_boundary(cps, i):
            node = trie
            for k in range(i, L):
                node = node.children.get(cps[k])
                if node is None:
                    break
                if node.is_end and is_valid_boundary(cps, k + 1):
                    best_j = k + 1
        if best_j > i:
            out.append("".join(chars[i:best_j]))
            i = best_j
        else:
            j = i + 1
            while j < L and not is_valid_boundary(cps, j):
                j += 1
            out.append("".join(chars[i:j]))
            i = j
    return out


def evaluate_clauses(clause_pairs: List[Tuple[List[str], List[str]]]) -> Dict[str, Any]:
    c_sp = p_sp = g_sp = 0
    c_ct = p_ct = g_ct = 0
    cross_ct = 0

    for g_toks, p_toks in clause_pairs:
        gs, gc, gl = tokens_to_spans(g_toks)
        ps, pc, pl = tokens_to_spans(p_toks)
        assert gl == pl
        g_sp += len(gs)
        p_sp += len(ps)
        c_sp += len(gs & ps)
        g_ct += len(gc)
        p_ct += len(pc)
        c_ct += len(gc & pc)

        for s, e in ps:
            internal_g = [x for x in gc if s < x < e]
            if internal_g:
                s_ok = (s == 0) or (s in gc)
                e_ok = (e == gl) or (e in gc)
                if not (s_ok and e_ok):
                    cross_ct += len(internal_g)

    sp_p = c_sp / p_sp if p_sp else 0.0
    sp_r = c_sp / g_sp if g_sp else 0.0
    sp_f1 = (2 * sp_p * sp_r / (sp_p + sp_r)) if (sp_p + sp_r) else 0.0

    ct_p = c_ct / p_ct if p_ct else 0.0
    ct_r = c_ct / g_ct if g_ct else 0.0
    ct_f1 = (2 * ct_p * ct_r / (ct_p + ct_r)) if (ct_p + ct_r) else 0.0

    return {
        "correct_spans": c_sp,
        "pred_spans": p_sp,
        "gold_spans": g_sp,
        "span_precision": round(sp_p, 4),
        "span_recall": round(sp_r, 4),
        "span_f1": round(sp_f1, 4),
        "boundary_precision": round(ct_p, 4),
        "boundary_recall": round(ct_r, 4),
        "boundary_f1": round(ct_f1, 4),
        "crossing_error_rate": round(cross_ct / max(g_ct, 1), 4),
    }


def bootstrap_ci(sent_groups: List[List[Tuple[List[str], List[str]]]], n_boot: int = 250) -> Tuple[float, float]:
    rng = random.Random(42)
    counts = []
    for grp in sent_groups:
        c = p = g = 0
        for gt, pt in grp:
            gs, _, _ = tokens_to_spans(gt)
            ps, _, _ = tokens_to_spans(pt)
            c += len(gs & ps)
            p += len(ps)
            g += len(gs)
        counts.append((c, p, g))
    n = len(counts)
    vals = []
    for _ in range(n_boot):
        cs = ps = gs = 0
        for _ in range(n):
            c, p, g = counts[rng.randrange(n)]
            cs += c
            ps += p
            gs += g
        pr = cs / ps if ps else 0.0
        rc = cs / gs if gs else 0.0
        vals.append((2 * pr * rc / (pr + rc)) if (pr + rc) else 0.0)
    vals.sort()
    return round(vals[int(0.025 * n_boot)], 4), round(vals[int(0.975 * n_boot)], 4)


def main() -> None:
    dataset = load_benchmark()
    cases = [
        {"id": f"p10k_{i:04d}", "op": "segment", "text": gold_to_raw_text(g), "top_k": 1}
        for i, (_, g) in enumerate(dataset)
    ]
    payload = json.dumps({"version": "2.0.0", "cases": cases}, ensure_ascii=False).encode("utf-8")

    runners = [
        ("PHP", ["php", str(ROOT / "impl" / "php" / "cli.php"), "--data-dir", str(ROOT / "data"), "--test-batch"]),
        ("Rust", [str(ROOT / "impl" / "rust" / "target" / "release" / "tws"), "--data-dir", str(ROOT / "data"), "--test-batch"]),
        ("Go", [str(ROOT / "impl" / "go" / "tws"), "--data-dir", str(ROOT / "data"), "--test-batch"]),
        ("Vanilla JS", ["node", str(ROOT / "impl" / "js" / "cli.js"), "--data-dir", str(ROOT / "data"), "--test-batch"]),
        ("Python", [sys.executable, str(ROOT / "impl" / "python" / "cli.py"), "--data-dir", str(ROOT / "data"), "--test-batch"]),
    ]

    print(f"==> Evaluating Public Practical Thai Benchmark ({len(dataset)} sentences) across all 5 languages...")
    ref_results = None
    for label, cmd in runners:
        t0 = time.perf_counter()
        proc = subprocess.run(cmd, input=payload, capture_output=True, check=True)
        wall_ms = (time.perf_counter() - t0) * 1000.0
        out = json.loads(proc.stdout.decode("utf-8"))
        res = out["results"]
        for c, r in zip(cases, res):
            raw_chars = "".join(ch for ch in c["text"] if not is_whitespace(ord(ch)))
            assert "".join(r["compound_tokens"]) == raw_chars
            assert "".join(r["basic_tokens"]) == raw_chars
        if ref_results is None:
            ref_results = res
        else:
            assert res == ref_results, f"Mismatch in {label}!"
        pred_words = sum(len(r["compound_tokens"]) for r in res)
        steady_ms = out["elapsed_us"] / 1000.0
        wps = int(round(pred_words / (max(out["elapsed_us"], 1) / 1_000_000.0)))
        print(f"  [PASS] {label:<12} | {pred_words:,} words | steady={steady_ms:6.2f} ms | wall={wall_ms:6.2f} ms | {wps:>9,} words/s | 5-way match=100%")

    engine = TwsEngine.from_data_dir(ROOT / "data")
    full_words = [w.strip() for w in (ROOT / "data" / "dict.txt").read_text(encoding="utf-8").splitlines() if w.strip()]
    basic_trie = build_char_trie(engine.base_unbreakable)
    full_trie = build_char_trie(full_words)

    models_clauses: Dict[str, List[Tuple[List[str], List[str]]]] = defaultdict(list)
    models_sents: Dict[str, List[List[Tuple[List[str], List[str]]]]] = defaultdict(list)
    dom_clauses: Dict[str, List[Tuple[List[str], List[str]]]] = defaultdict(list)
    mismatches: Counter[str] = Counter()

    for dom, gline in dataset:
        g_mm_b, g_mm_f, g_tws = [], [], []
        for cg in [c for c in re.split(r"\s+", gline.strip()) if c]:
            gt = [t for t in cg.strip("|").split("|") if t]
            if not gt:
                continue
            raw = "".join(gt)
            pmb = greedy_maximal_match_clause(raw, basic_trie)
            pmf = greedy_maximal_match_clause(raw, full_trie)
            ptw = engine.segment(raw, top_k=1)["compound_tokens"]
            if ptw != gt:
                mismatches[f"GOLD: {'|'.join(gt)}\n      PRED: {'|'.join(ptw)}"] += 1
            g_mm_b.append((gt, pmb))
            g_mm_f.append((gt, pmf))
            g_tws.append((gt, ptw))
            dom_clauses[dom].append((gt, ptw))
        models_clauses["mm_basic"].extend(g_mm_b)
        models_clauses["mm_full"].extend(g_mm_f)
        models_clauses["tws_v2"].extend(g_tws)
        models_sents["mm_basic"].append(g_mm_b)
        models_sents["mm_full"].append(g_mm_f)
        models_sents["tws_v2"].append(g_tws)

    print("\n==> Baseline vs TWS v2 on Practical Thai Standard (10,601 Gold Words):")
    for key, label in [
        ("mm_basic", "Greedy Longest-Match (Basic Words Only)"),
        ("mm_full", "Greedy Longest-Match (Full Practical Dict)"),
        ("tws_v2", "TWS v2 Full 3-Stage (Viterbi Bi-Gram + Compound DP)"),
    ]:
        ev = evaluate_clauses(models_clauses[key])
        lo, hi = bootstrap_ci(models_sents[key])
        print(
            f"  - {label:<52}: Span F1={ev['span_f1']*100:6.2f}% [{lo*100:5.2f}%, {hi*100:5.2f}%] | "
            f"Boundary F1={ev['boundary_f1']*100:6.2f}% | Crossing Err={ev['crossing_error_rate']*100:4.2f}%"
        )

    print("\n==> Per-Domain Accuracy (TWS v2):")
    for dom in [
        "politics_governance", "economy_finance", "technology_ai", "medicine_health",
        "education_science", "daily_conversation", "social_media", "ambiguity_challenge",
    ]:
        ev = evaluate_clauses(dom_clauses[dom])
        print(
            f"  - {dom:<22}: Gold={ev['gold_spans']:>5,}w | Span F1={ev['span_f1']*100:6.2f}% "
            f"(P={ev['span_precision']*100:5.2f}%, R={ev['span_recall']*100:5.2f}%) | "
            f"Boundary F1={ev['boundary_f1']*100:6.2f}% | Crossing Err={ev['crossing_error_rate']*100:4.2f}%"
        )

    if mismatches:
        print(f"\n==> Sample Remaining Clause Differences ({len(mismatches)} distinct clauses):")
        for ex, cnt in mismatches.most_common(10):
            print(f"  [{cnt}x] {ex}")


if __name__ == "__main__":
    main()
