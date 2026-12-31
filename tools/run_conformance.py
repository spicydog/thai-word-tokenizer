#!/usr/bin/env python3
"""
TWS v2 Central Cross-Language Conformance & Throughput Benchmark Runner.

Verifies that all 5 zero-dependency implementations (PHP, Rust, Go, Vanilla JS, Python)
produce 100% bit-for-bit identical results across the shared spec/test_cases.json suite
and measures steady-state segmentation throughput + cold-start latency.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import subprocess
import sys
import time
from typing import Any, Dict, List, Tuple

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SPEC_FILE = ROOT / "spec" / "test_cases.json"

BENCHMARK_PARAGRAPH = (
    "ระบบตัดคำภาษาไทยด้วยเทคนิคเหมืองข้อความพัฒนาต่อยอดจากงานวิจัยวิทยานิพนธ์ "
    "เพื่อแก้ปัญหากำกวมในการแบ่งขอบเขตคำทั้งคำมูลและคำประสม เช่น ฉันทำงานมาปีกว่าแล้ว "
    "หมอวางยาสลบคนไข้ก่อนผ่าตัด แม่กกกอดลูกน้อยด้วยความรัก อยากกินขนมอบร้อนๆ "
    "โครงการบ่มเพาะวิสาหกิจเริ่มต้นติดต่อกันเป็นปีที่สามของบริษัทเทคโนโลยีในประเทศไทย "
    "สามารถตรวจสอบข้อมูลเพิ่มเติมได้ที่ https://spicydog.org หรือหมายเลข 1,250.50 บาท 😂😂😂"
)


def build_binaries() -> None:
    print("==> Building compiled implementations (Go & Rust, zero external dependencies)...")
    go_dir = ROOT / "impl" / "go"
    subprocess.run(
        ["go", "build", "-o", "tws", "./cmd/tws"],
        cwd=str(go_dir),
        check=True,
    )
    rust_dir = ROOT / "impl" / "rust"
    subprocess.run(
        ["cargo", "build", "--release", "--quiet"],
        cwd=str(rust_dir),
        check=True,
    )


def get_runners() -> List[Tuple[str, str, List[str]]]:
    return [
        ("php", "PHP", ["php", str(ROOT / "impl" / "php" / "cli.php"), "--data-dir", str(DATA_DIR), "--test-batch"]),
        ("rust", "Rust", [str(ROOT / "impl" / "rust" / "target" / "release" / "tws"), "--data-dir", str(DATA_DIR), "--test-batch"]),
        ("go", "Go", [str(ROOT / "impl" / "go" / "tws"), "--data-dir", str(DATA_DIR), "--test-batch"]),
        ("js", "Vanilla JS (Node)", ["node", str(ROOT / "impl" / "js" / "cli.js"), "--data-dir", str(DATA_DIR), "--test-batch"]),
        ("python", "Python", [sys.executable, str(ROOT / "impl" / "python" / "cli.py"), "--data-dir", str(DATA_DIR), "--test-batch"]),
    ]


def invoke_batch(cmd: List[str], payload_bytes: bytes) -> Tuple[Dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(cmd, input=payload_bytes, capture_output=True)
    wall_ms = (time.perf_counter() - t0) * 1000.0
    if proc.returncode != 0:
        stderr = proc.stderr.decode("utf-8", errors="replace")
        raise RuntimeError(f"Command {' '.join(cmd)} failed (rc={proc.returncode}):\n{stderr}")
    out = json.loads(proc.stdout.decode("utf-8"))
    return out, wall_ms


def run_conformance(runners: List[Tuple[str, str, List[str]]]) -> Tuple[bool, List[Dict[str, Any]]]:
    spec = json.loads(SPEC_FILE.read_text(encoding="utf-8"))
    cases = spec["cases"]
    payload_bytes = json.dumps(spec, ensure_ascii=False).encode("utf-8")

    print(f"\n==> Running Central Conformance Suite ({len(cases)} golden cases across 5 languages)...")
    all_ok = True
    summary_rows: List[Dict[str, Any]] = []
    reference_results: Dict[str, Dict[str, Any]] | None = None
    reference_lang: str | None = None

    for key, label, cmd in runners:
        out, wall_ms = invoke_batch(cmd, payload_bytes)
        got_map = {
            r["id"]: {k: v for k, v in r.items() if k not in ("id", "op")}
            for r in out["results"]
        }

        passed = 0
        for tc in cases:
            cid = tc["id"]
            got = got_map.get(cid)
            exp = tc["expected"]
            if got == exp:
                passed += 1
            else:
                all_ok = False
                print(f"  [FAIL] {label} mismatch on {cid}:")
                print(f"    expected: {json.dumps(exp, ensure_ascii=False)}")
                print(f"    actual  : {json.dumps(got, ensure_ascii=False)}")

        if reference_results is None:
            reference_results = got_map
            reference_lang = label
        else:
            if got_map != reference_results:
                all_ok = False
                print(f"  [FAIL] Cross-language drift detected between {label} and {reference_lang}!")

        batch_ms = out["elapsed_us"] / 1000.0
        summary_rows.append(
            {
                "key": key,
                "label": label,
                "passed": passed,
                "total": len(cases),
                "batch_ms": round(batch_ms, 2),
                "wall_ms": round(wall_ms, 2),
            }
        )
        status = "PASS" if passed == len(cases) else "FAIL"
        print(f"  [{status}] {label:<18} {passed}/{len(cases)} cases | batch={batch_ms:7.2f} ms | total+init={wall_ms:7.2f} ms")

    return all_ok, summary_rows


def run_benchmark(runners: List[Tuple[str, str, List[str]]], iterations: int = 80) -> List[Dict[str, Any]]:
    bench_cases = [
        {"id": f"bench_{i:03d}", "op": "segment", "text": BENCHMARK_PARAGRAPH, "top_k": 3}
        for i in range(iterations)
    ]
    payload_bytes = json.dumps({"version": "2.0.0", "cases": bench_cases}, ensure_ascii=False).encode("utf-8")
    chars_per_iter = len(list(BENCHMARK_PARAGRAPH))

    print(f"\n==> Running Steady-State Throughput Benchmark ({iterations} paragraphs x {chars_per_iter} chars)...")
    bench_rows: List[Dict[str, Any]] = []
    ref_output: str | None = None

    for key, label, cmd in runners:
        out, wall_ms = invoke_batch(cmd, payload_bytes)
        first_res = out["results"][0]
        if ref_output is None:
            ref_output = first_res["output"]
        elif first_res["output"] != ref_output:
            raise AssertionError(f"Benchmark output mismatch in {label}!")

        words_per_iter = len(first_res["compound_tokens"])
        total_words = words_per_iter * iterations
        total_chars = chars_per_iter * iterations
        elapsed_sec = max(out["elapsed_us"], 1) / 1_000_000.0
        init_ms = max(0.0, wall_ms - (out["elapsed_us"] / 1000.0))
        words_per_sec = int(round(total_words / elapsed_sec))
        chars_per_sec = int(round(total_chars / elapsed_sec))

        row = {
            "key": key,
            "label": label,
            "iterations": iterations,
            "total_words": total_words,
            "steady_ms": round(out["elapsed_us"] / 1000.0, 2),
            "init_ms": round(init_ms, 2),
            "words_per_sec": words_per_sec,
            "chars_per_sec": chars_per_sec,
        }
        bench_rows.append(row)
        print(
            f"  {label:<18} | steady={row['steady_ms']:7.2f} ms | init={row['init_ms']:6.2f} ms "
            f"| {words_per_sec:>9,} words/s | {chars_per_sec:>10,} chars/s"
        )

    return bench_rows


def main() -> None:
    parser = argparse.ArgumentParser(description="TWS v2 5-Language Conformance & Benchmark Suite")
    parser.add_argument("--no-build", action="store_true", help="Skip compiling Go and Rust binaries")
    parser.add_argument("--no-benchmark", action="store_true", help="Skip throughput benchmark")
    parser.add_argument("--iterations", type=int, default=80, help="Benchmark paragraph iterations")
    parser.add_argument("--json-out", help="Write JSON report to path")
    args = parser.parse_args()

    if not args.no_build:
        build_binaries()

    runners = get_runners()
    ok, conf_rows = run_conformance(runners)
    if not ok:
        print("\nCONFORMANCE FAILED.")
        sys.exit(1)

    print("\n100% 5-LANGUAGE CONFORMANCE VERIFIED (PHP == Rust == Go == Vanilla JS == Python).")

    bench_rows: List[Dict[str, Any]] = []
    if not args.no_benchmark:
        bench_rows = run_benchmark(runners, iterations=args.iterations)

    if args.json_out:
        report = {
            "conformance_passed": ok,
            "conformance": conf_rows,
            "benchmark": bench_rows,
        }
        pathlib.Path(args.json_out).write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
