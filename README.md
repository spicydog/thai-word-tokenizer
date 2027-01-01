# Thai Word Tokenizer v2.0 — 3-Stage Text Mining & 5-Language Zero-Dependency Engine

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies: Zero](https://img.shields.io/badge/Dependencies-0%20External%20Libs-success.svg)](spec/ALGORITHM_SPEC.md)
[![Languages: 5](https://img.shields.io/badge/Languages-PHP%20%7C%20Rust%20%7C%20Go%20%7C%20JS%20%7C%20Python-1d3557.svg)](tools/run_conformance.py)
[![IEEE JCSSE 2016](https://img.shields.io/badge/DOI-10.1109%2FJCSSE.2016.7561298-357430.svg)](https://doi.org/10.1109/JCSSE.2016.7561298)

**Thai Word Tokenizer v2.0** (`spicydog/thai-word-tokenizer`) upgrades the original v1 JavaScript Longest-Match utility into a complete, dependency-free **Thai Word Segmentation Using Text Mining** engine implemented from scratch with **100% Zero External Dependencies** across **5 languages (PHP, Rust, Go, Vanilla JS, and Python)** — verified to produce bit-identical results against a single shared conformance specification ([`spec/test_cases.json`](spec/test_cases.json)).

- **Live Interactive Demo**: [`index.html`](index.html) — deployed at https://spicydog.github.io/thai-word-tokenizer/ and https://thai-word-tokenizer.pages.dev/ (also works offline via `file://`).
- **Research & Master’s Thesis Page**: [`thesis.html`](thesis.html) — evolved from the KMUTT Master’s Thesis ([`docs/thesis.pdf`](docs/thesis.pdf), [`docs/ecti_poster.jpg`](docs/ecti_poster.jpg)) and IEEE JCSSE 2016 publication:
  > **Kriangkrai Chaonithi & Santitham Prom-on**, *"Platform for Thai Word Segmentation Using Text Mining"*, 2016 13th International Joint Conference on Computer Science and Software Engineering (JCSSE), IEEE, 2016 (`DOI: 10.1109/JCSSE.2016.7561298`).

---

## Key Capabilities in v2.0

1. **Practical Two-Level Thai Lexicon (`42,621` words)**:
   - Combines the KMUTT thesis lexicon, Lexitron compounds, specialized `tdict` gazetteers (cities, districts, countries, science, IT), and modern digital vocabulary (`ปัญญาประดิษฐ์`, `สตาร์ตอัพ`, `ฟินเทค`, `แพลตฟอร์ม`, `คลาวด์`, `มัทฉะลาเต้`, `คราฟต์โซดา`).
   - Simultaneously outputs **Practical Compounds (`compound_tokens`)** (e.g. `การเมือง`, `ดังนั้น`, `ความสามารถ`, `ประเทศไทย`) and **Atomic Basic Words (`basic_tokens`)**, while keeping prepositions cleanly separated (`ประเด็น|ทาง|การเมือง`, `ใน|ประเทศไทย`).
2. **Stage 1 & 2 — Character-Trie DAG + Top-`K` Viterbi Bi-Gram (`int64` Log-Probability)**:
   - Uses `45,494` Laplace-calibrated basic-word Bi-Grams to disambiguate context-sensitive homographs and overlapping words (e.g. `น้อง|ตากลม|เดิน|ตาก|ลม`, `ปี|กว่า` vs. `ปีก|ว่า`, `ขนม|อบ` vs. `ขน|มอบ`).
3. **Stage 3 — Contextual Compound Merging DP**:
   - Reassembles basic words into compounds via Dynamic Programming weighted by pair cohesion, preventing greedy compound traps such as `หมอ|วาง|ยาสลบ` (never mis-grouped as `วางยา|สลบ`).
4. **Drop-In v1 Backward Compatibility (`js/tokenizer.js`)**:
   - Legacy callers using `buildThaiDictionary()` and `tokenize(text)` continue to work seamlessly without jQuery or external HTTP fetches.

---

## 5-Language Conformance & Benchmark Summary

Verified via [`tools/run_conformance.py`](tools/run_conformance.py) and [`tools/evaluate_practical_10k.py`](tools/evaluate_practical_10k.py) on the open 10,600-word benchmark ([`data/practical_benchmark_10k.tsv`](data/practical_benchmark_10k.tsv)):

| # | Language | External Dependencies | Conformance (`spec/test_cases.json`) | Steady-State Throughput | Boundary F1 (10.6K Open Benchmark) |
| :-: | :--- | :---: | :---: | :---: | :---: |
| 1 | **PHP** (`8+`) | **0** (Pure PHP) | **29 / 29 PASS (100%)** | ~160,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 2 | **Rust** (`--release`) | **0** (Pure `std`) | **29 / 29 PASS (100%)** | ~480,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 3 | **Go** (`go build`) | **0** (Pure `std`) | **29 / 29 PASS (100%)** | ~508,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 4 | **Vanilla JS** (`Node 22`) | **0** (Pure ES2020) | **29 / 29 PASS (100%)** | ~203,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 5 | **Python** (`3.11+`) | **0** (Pure `stdlib`) | **29 / 29 PASS (100%)** | ~73,500 words/sec | **94.54%** (Crossing Err `0.11%`) |

---

## Repository Layout

```text
thai-word-tokenizer/
├── index.html                   # ★ Live Interactive Demo & 3-Stage Lattice X-Ray
├── thesis.html                  # ★ Dedicated KMUTT Master's Thesis & IEEE JCSSE 2016 Research Page
├── demo/                        # Academic Parchment CSS, Lattice Visualizer & Packed Lexical Bundle
├── js/tokenizer.js              # Backward-compatible API shim for v1 (buildThaiDictionary / tokenize)
├── impl/
│   ├── php/                     # 1. Pure PHP 8+ Engine & CLI
│   ├── rust/                    # 2. Pure Rust (std only) Engine, JSON Parser & CLI
│   ├── go/                      # 3. Pure Go (std only) Engine & CLI
│   ├── js/                      # 4. Pure Vanilla JS (Browser UMD + Node CommonJS) Engine & CLI
│   └── python/                  # 5. Pure Python 3 (stdlib only) Engine & CLI
├── data/                        # MIT-licensed Two-Level Thai Lexicon, Bi-Grams & 10.6K Benchmark
├── spec/                        # Mathematical Specification (ALGORITHM_SPEC.md) + 29 Golden Cases
├── docs/                        # Full Master's Thesis (thesis.pdf), Research Poster & Eval Report
├── tools/                       # Conformance Runner, Data Packer & 10K Benchmark Evaluator
└── .github/workflows/           # 5-Language CI + GitHub Pages Deployment
```

---

## Quickstart

### 1. Browser & JavaScript

```html
<script src="impl/js/tws.js"></script>
<script src="demo/packed_data.js"></script>
<script>
  const d = globalThis.TWS_PACKED_DATA;
  const engine = new TWS.TwsEngine(d.unbreakable, d.breakable, d.wordPairs);
  const res = engine.segment("การเมืองไทยมีความซับซ้อน ดังนั้นประเด็นทางการเมืองในประเทศไทยจึงสำคัญที่สุด");
  console.log(res.output);
  // => "การเมือง|ไทย|มี|ความซับซ้อน| |ดังนั้น|ประเด็น|ทาง|การเมือง|ใน|ประเทศไทย|จึง|สำคัญ|ที่สุด"
</script>
```

### 2. Command-Line Interface (All 5 Languages)

```bash
# Verify 100% 5-language conformance and run benchmarks
python3 tools/run_conformance.py

# 1. PHP
php impl/php/cli.php --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"

# 2. Rust
(cd impl/rust && cargo build --release)
./impl/rust/target/release/tws --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"

# 3. Go
(cd impl/go && go build -o tws ./cmd/tws)
./impl/go/tws --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"

# 4. Vanilla JS (Node.js)
node impl/js/cli.js --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"

# 5. Python
python3 impl/python/cli.py --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"
```

---

## Academic Citation

```bibtex
@inproceedings{chaonithi2016tws,
  author    = {Chaonithi, Kriangkrai and Prom-on, Santitham},
  title     = {Platform for Thai Word Segmentation Using Text Mining},
  booktitle = {2016 13th International Joint Conference on Computer Science and Software Engineering (JCSSE)},
  year      = {2016},
  publisher = {IEEE},
  doi       = {10.1109/JCSSE.2016.7561298}
}

@mastersthesis{chaonithi2015thesis,
  author    = {Chaonithi, Kriangkrai},
  title     = {Platform for Thai Word Segmentation Using Text Mining},
  school    = {King Mongkut's University of Technology Thonburi (KMUTT)},
  address   = {Bangkok, Thailand},
  year      = {2015},
  note      = {Advisor: Asst. Prof. Dr. Santitham Prom-on}
}
```
