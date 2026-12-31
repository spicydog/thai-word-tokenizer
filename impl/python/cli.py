#!/usr/bin/env python3
"""TWS v2 Python CLI & Shared --test-batch Conformance Runner."""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tws.engine import TwsEngine  # noqa: E402


def run_batch(engine: TwsEngine, payload: dict) -> dict:
    t0 = time.perf_counter_ns()
    results = []
    for case in payload.get("cases", []):
        op = case["op"]
        cid = case["id"]
        if op == "segment":
            res = engine.segment(
                case["text"],
                top_k=case.get("top_k", 5),
                added_words=case.get("added_words"),
                removed_words=case.get("removed_words"),
            )
            first_top_k = []
            if res["sentences"]:
                for c in res["sentences"][0]["candidates"]:
                    first_top_k.append(
                        {
                            "output": c["output"],
                            "basic": c["basic"],
                            "score": c["score"],
                            "oov_count": c["oov_count"],
                        }
                    )
            results.append(
                {
                    "id": cid,
                    "op": op,
                    "output": res["output"],
                    "compound_tokens": res["compound_tokens"],
                    "basic_tokens": res["basic_tokens"],
                    "top1_score": res["top1_score"],
                    "top1_oov": res["top1_oov"],
                    "first_sentence_top_k": first_top_k,
                }
            )
        elif op == "build_dict":
            bd = TwsEngine.build_dict(case["words"])
            results.append(
                {
                    "id": cid,
                    "op": op,
                    "unbreakable": bd["unbreakable"],
                    "breakable": bd["breakable"],
                }
            )
        elif op == "train_and_segment":
            res = engine.train_and_segment(
                case["corpus"],
                case.get("increment", 5),
                case["text"],
                top_k=case.get("top_k", 5),
            )
            results.append(
                {
                    "id": cid,
                    "op": op,
                    "output": res["output"],
                    "compound_tokens": res["compound_tokens"],
                    "basic_tokens": res["basic_tokens"],
                    "top1_score": res["top1_score"],
                    "top1_oov": res["top1_oov"],
                }
            )
        elif op == "eval":
            ev = engine.evaluate(case["gold"])
            results.append(
                {
                    "id": cid,
                    "op": op,
                    "correct_spans": ev["correct_spans"],
                    "pred_spans": ev["pred_spans"],
                    "gold_spans": ev["gold_spans"],
                }
            )
        else:
            raise ValueError(f"Unknown op: {op}")

    elapsed_us = (time.perf_counter_ns() - t0) // 1000
    return {"language": "python", "elapsed_us": elapsed_us, "results": results}


def main() -> None:
    parser = argparse.ArgumentParser(description="TWS v2 Python CLI")
    default_data = pathlib.Path(__file__).resolve().parent.parent.parent / "data"
    parser.add_argument("--data-dir", default=str(default_data))
    parser.add_argument("--test-batch", action="store_true")
    parser.add_argument("--text", help="Segment a single text string")
    parser.add_argument("--eval-file", help="Evaluate against a |-delimited file")
    args = parser.parse_args()

    engine = TwsEngine.from_data_dir(args.data_dir)

    if args.test_batch:
        payload = json.loads(sys.stdin.read())
        out = run_batch(engine, payload)
        sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
        return

    if args.eval_file:
        lines = pathlib.Path(args.eval_file).read_text(encoding="utf-8").splitlines()
        ev = engine.evaluate(lines)
        p = ev["correct_spans"] / ev["pred_spans"] if ev["pred_spans"] else 0.0
        r = ev["correct_spans"] / ev["gold_spans"] if ev["gold_spans"] else 0.0
        f1 = (2 * p * r / (p + r)) if (p + r) else 0.0
        print(json.dumps({**ev, "precision": round(p, 4), "recall": round(r, 4), "f1": round(f1, 4)}, ensure_ascii=False))
        return

    text = args.text if args.text is not None else sys.stdin.read().strip()
    res = engine.segment(text)
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
