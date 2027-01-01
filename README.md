<p align="left">
  <img src="demo/logo.svg" alt="Thai Word Segmentation Logo — The Viterbi Lattice Bridge" width="72" height="72">
</p>

# Thai Word Segmentation (TWS v2.0)

[![5-Language Conformance CI](https://github.com/spicydog/thai-word-segmentation/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/spicydog/thai-word-segmentation/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-1d3557.svg)](https://spicydog.github.io/thai-word-segmentation/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies: Zero](https://img.shields.io/badge/Dependencies-0%20External%20Libs-357430.svg)](spec/ALGORITHM_SPEC.md)
[![Languages: 5](https://img.shields.io/badge/Languages-PHP%20%7C%20Rust%20%7C%20Go%20%7C%20JS%20%7C%20Python-565249.svg)](impl/README.md)
[![IEEE Xplore](https://img.shields.io/badge/IEEE%20Xplore-JCSSE%202016-b57c28.svg)](https://ieeexplore.ieee.org/document/7561298/)

**Thai Word Segmentation (`spicydog/thai-word-segmentation`, TWS v2.0)** is a fast, deterministic, **100% zero-dependency** Thai word segmentation engine implemented from scratch across **5 languages — PHP, Rust, Go, Vanilla JavaScript, and Python** — all producing **bit-identical output** verified against a single shared conformance suite ([`spec/test_cases.json`](spec/test_cases.json)).

Originally developed as a **Master of Science thesis at KMUTT** and published at **IEEE JCSSE 2016**, v2.0 upgrades the legacy JavaScript Longest-Match utility (formerly `thai-word-tokenizer`) into a complete, linear-time **3-stage text mining engine** outputting both practical compound words and atomic basic words simultaneously.

- **Interactive Live Demo & Lattice X-Ray:** https://spicydog.github.io/thai-word-segmentation/ *(also runs offline via `index.html`)*
- **Academic Paper & Master’s Thesis Page:** https://spicydog.github.io/thai-word-segmentation/thesis.html · [IEEE Xplore](https://ieeexplore.ieee.org/document/7561298/) · [Full Thesis PDF](docs/thesis.pdf) · [Research Poster](docs/ecti_poster.jpg)

---

## Why TWS v2.0?

- **Zero External Dependencies Everywhere:** Pure standard library code in PHP, Rust (`[dependencies]` empty), Go (pure `std`), Vanilla JS (zero `npm` packages), and Python (zero `pip` packages) — plus a zero-framework static web demo.
- **Bit-Exact 5-Language Parity:** Run the same dictionary and Bi-Gram statistics across web frontends, serverless workers, and backend services with **100% identical segmentation** (`29/29` golden conformance tests and `10,194/10,194` benchmark tokens match verbatim across all 5 languages).
- **Dual-Granularity Output:** Returns both **Practical Compounds** (`compound_tokens`, e.g., `การเมือง`, `ดังนั้น`, `ประเทศไทย`, `มัทฉะลาเต้`) for search/NLP/LLM pipelines and **Atomic Basic Words** (`basic_tokens`, e.g., `การ`, `เมือง`, `ดัง`, `นั้น`) for morphological indexing in a single pass.
- **Context-Aware Disambiguation:** Resolves overlapping homographs and ambiguous spans where Greedy Longest-Match fails — e.g., `น้อง|ตากลม|เดิน|ตาก|ลม` ("round-eyed girl walks in the breeze"), `ปี|กว่า` vs. `ปีก|ว่า`, `ขนม|อบ` vs. `ขน|มอบ`, and `หมอ|วาง|ยาสลบ` (never mis-grouped as `วางยา|สลบ`).
- **Linear-Time Safety & Runtime Customization:** `O(L · K)` dynamic programming eliminates catastrophic backtracking. Supports runtime `added_words` / `removed_words`, online feedback/corpus training, and exact span evaluation out of the box.

---

## How It Works (3-Stage Architecture)

```mermaid
flowchart LR
    A["Input Thai Text"] --> B["Stage 1: Prefix-Trie DAG<br/>(Unicode rules, URLs, nums,<br/>emoji, OOV grouping)"]
    B --> C["Stage 2: Top-K Viterbi<br/>(int64 Laplace-smoothed<br/>Bi-Gram log-probabilities)"]
    C --> D["Stage 3: Compound DP<br/>(Contextual merging using<br/>dict_breakable + cohesion)"]
    D --> E["compound_tokens<br/>+ basic_tokens<br/>+ Top-K candidates"]
```

1. **Stage 1 — Character-Position Prefix-Trie DAG:** Splits text on whitespace and builds a valid-boundary Directed Acyclic Graph from `dict_unbreakable.txt` (`16,185` atomic basic words), preserving URLs, numbers (`1,250.50`), English identifiers, Thai numerals, repeated social-media characters (`มากกกก`), emojis, and grouped out-of-vocabulary (OOV) spans. Guards against invalid Thai combining-mark boundaries and stray Thanthakhat (`์`) starts.
2. **Stage 2 — Scaled Integer (`int64`) Top-`K` Viterbi Bi-Gram:** Scores candidate paths in integer log-space (`× 10^6`) using `45,494` Laplace-smoothed basic-word pairs (`word_pairs.tsv`) with deterministic tie-breaking and OOV boundary protection.
3. **Stage 3 — Contextual Compound Merging DP:** Reassembles winning basic words into practical compounds from `dict_breakable.txt` (`26,688` rules / `26,436` compounds) using dynamic programming weighted by adjacent pair cohesion (`pairCount`), avoiding left-to-right greedy compound traps.

See the complete mathematical specification in [`spec/ALGORITHM_SPEC.md`](spec/ALGORITHM_SPEC.md).

---

## Quickstart

Clone the repository (includes all MIT-licensed lexical data and the pre-packed browser bundle):

```bash
git clone https://github.com/spicydog/thai-word-segmentation.git
cd thai-word-segmentation
```

### Browser (Zero Build Step)

```html
<script src="impl/js/tws.js"></script>
<script src="demo/packed_data.js"></script>
<script>
  const d = globalThis.TWS_PACKED_DATA;
  const engine = new TWS.TwsEngine(d.unbreakable, d.breakable, d.wordPairs);
  const res = engine.segment(
    "การเมืองไทยมีความซับซ้อน ดังนั้นประเด็นทางการเมืองในประเทศไทยจึงสำคัญที่สุด",
    { topK: 5 }
  );
  console.log(res.output);
  // => "การเมือง|ไทย|มี|ความซับซ้อน| |ดังนั้น|ประเด็น|ทาง|การเมือง|ใน|ประเทศไทย|จึง|สำคัญ|ที่สุด"
  console.log(res.compound_tokens);
  console.log(res.basic_tokens);
</script>
```

> **Legacy v1 Compatibility (`js/tokenizer.js`):** Existing code calling `buildThaiDictionary()` and `tokenize(text)` continues to work as a drop-in shim powered by the v2 engine — no jQuery or external network requests required.

### Node.js (`impl/js`)

```js
const { loadEngine } = require("./impl/js/cli.js"); // or construct new TwsEngine(...)
const fs = require("fs");
const path = require("path");
const { TwsEngine } = require("./impl/js/tws.js");

const dataDir = path.join(__dirname, "data");
const unbreakable = fs.readFileSync(path.join(dataDir, "dict_unbreakable.txt"), "utf8").split(/\r?\n/);
const breakable = fs.readFileSync(path.join(dataDir, "dict_breakable.txt"), "utf8").split(/\r?\n/);
const pairs = fs.readFileSync(path.join(dataDir, "word_pairs.tsv"), "utf8")
  .split(/\r?\n/)
  .map((l) => l.split("\t"))
  .filter((c) => c.length === 3 && c[0] !== "front_word")
  .map(([fw, rw, cnt]) => [fw, rw, Number(cnt)]);

const engine = new TwsEngine(unbreakable, breakable, pairs);
const res = engine.segment("น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้", {
  topK: 5,
  addedWords: [],
  removedWords: [],
});
console.log(res.output);
// => "น้อง|ตากลม|เดิน|ตาก|ลม|ไป|สั่ง|มัทฉะลาเต้"
```

### Go (`impl/go`), Rust (`impl/rust`), PHP (`impl/php`), & Python (`impl/python`)

```go
// Go (module tws — pure standard library)
engine, err := tws.FromDataDir("data")
res := engine.Segment("น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้", 5, nil, nil)
fmt.Println(res.Output)
```

```rust
// Rust (crate tws — empty [dependencies])
let engine = TwsEngine::from_data_dir(Path::new("data"))?;
let res = engine.segment("น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้", 5, None, None);
println!("{}", res.output);
```

```php
// PHP 8.1+ (ext-mbstring only, 0 Composer packages)
require_once __DIR__ . '/impl/php/src/TwsEngine.php';
$engine = TwsEngine::fromDataDir(__DIR__ . '/data');
$res = $engine->segment('น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้', topK: 5);
echo $res['output'];
```

```python
# Python 3.9+ (pure stdlib, 0 pip packages)
from tws.engine import TwsEngine
engine = TwsEngine.from_data_dir("data")
res = engine.segment("น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้", top_k=5)
print(res["output"])
```

### Unified CLI Across All 5 Languages

```bash
# Run full build, 29-case 5-language conformance suite, and speed benchmark
python3 tools/run_conformance.py

# Evaluate all 5 languages on the 10,601-word Practical Thai benchmark
python3 tools/evaluate_practical_10k.py

# Segment a single sentence from any language
php impl/php/cli.php --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"
./impl/rust/target/release/tws --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"
./impl/go/tws --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"
node impl/js/cli.js --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"
python3 impl/python/cli.py --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"
```

See [`impl/README.md`](impl/README.md) for complete per-language API signatures, build commands, `--eval-file`, and `--test-batch` JSON protocol details.

---

## Benchmarks & Accuracy

### 1. 5-Language Conformance & Steady-State Throughput (`10,601`-Word Open Benchmark)

Measured locally via [`tools/evaluate_practical_10k.py`](tools/evaluate_practical_10k.py) on [`data/practical_benchmark_10k.tsv`](data/practical_benchmark_10k.tsv) (`483` sentences, `8` domains):

| # | Language | External Deps | Conformance (`spec/test_cases.json`) | Steady-State Time | Throughput | 5-Way Parity |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: |
| 1 | **Go** (`go build`) | **0** | **29 / 29 PASS** | `19.94 ms` | **~511,000 words/s** | **100%** |
| 2 | **Rust** (`--release`) | **0** | **29 / 29 PASS** | `21.79 ms` | **~468,000 words/s** | **100%** |
| 3 | **Vanilla JS** (`Node 22`) | **0** | **29 / 29 PASS** | `58.56 ms` | **~174,000 words/s** | **100%** |
| 4 | **PHP** (`8+`, `mbstring`) | **0** | **29 / 29 PASS** | `70.58 ms` | **~144,000 words/s** | **100%** |
| 5 | **Python** (`3.9+`) | **0** | **29 / 29 PASS** | `157.00 ms` | **~65,000 words/s** | **100%** |

### 2. Segmentation Quality: TWS v2.0 vs. Greedy Longest-Match (`10,601` Gold Words)

| Method | Word-Span F1 (`95% Bootstrap CI`) | Boundary Cut F1 | Crossing Error Rate |
| :--- | :---: | :---: | :---: |
| Greedy Longest-Match (Basic Words Only) | `52.66%` `[51.51%, 53.74%]` | `77.94%` | `0.52%` |
| Greedy Longest-Match (Full Practical Dict) | `81.95%` `[80.89%, 83.07%]` | `90.95%` | `1.34%` |
| **TWS v2.0 Full 3-Stage (Viterbi + Compound DP)** | **`86.57%`** `[85.94%, 87.41%]` | **`94.56%`** | **`0.11%`** |

Full per-domain accuracy breakdown across all 8 domains is available in [`docs/EVALUATION_10K_REPORT.md`](docs/EVALUATION_10K_REPORT.md).

### 3. Original Academic Thesis Benchmarks (KMUTT 2015 / IEEE JCSSE 2016)

Evaluated on the **NECTEC InterBEST 2009** corpus (`5,036,228` words across Article, Encyclopedia, News, and Novel) and Thai **Twitter** posts:

- **InterBEST 2009 Average:** Precision `97.52%` · Recall `97.70%` · **F-Measure `97.63%`** (vs. GLR+N-Gram `89.67%`, NECTEC TLex `95.24%`)
- **Thai Social Media (Twitter):** Precision `98.47%` · Recall `98.59%` · **F-Measure `98.54%`**

See the full academic write-up, poster, and downloadable thesis PDF on [`thesis.html`](https://spicydog.github.io/thai-word-segmentation/thesis.html).

---

## Repository Structure

```text
thai-word-segmentation/
├── index.html                   # Interactive Live Demo & 3-Stage Lattice X-Ray
├── thesis.html                  # Dedicated KMUTT Master's Thesis & IEEE JCSSE 2016 Page
├── demo/                        # Academic Parchment CSS, Visualizer JS & Packed Data Bundle
├── js/tokenizer.js              # Drop-in v1 compatibility shim (buildThaiDictionary / tokenize)
├── impl/
│   ├── README.md                # Per-language embedding, API & CLI guide
│   ├── go/                      # Pure Go (std) engine & CLI
│   ├── rust/                    # Pure Rust (std) engine, JSON parser & CLI
│   ├── js/                      # Pure Vanilla JS (Browser UMD + Node CJS) engine & CLI
│   ├── php/                     # Pure PHP 8.1+ engine & CLI
│   └── python/                  # Pure Python 3.9+ engine & CLI
├── data/                        # MIT-licensed Two-Level Thai Lexicon, Bi-Grams & 10K+ Benchmark
│   └── README.md                # Dataset documentation & Practical Thai guideline
├── spec/
│   ├── ALGORITHM_SPEC.md        # Formal mathematical specification & --test-batch protocol
│   └── test_cases.json          # 29 shared golden conformance test cases
├── docs/
│   ├── thesis.pdf               # Full M.Sc. Thesis PDF (KMUTT, 2015)
│   ├── ecti_poster.jpg          # Conference Presentation Poster (CPE KMUTT / CAST Lab)
│   └── EVALUATION_10K_REPORT.md # Detailed 8-domain benchmark & lexical tuning report
├── tools/                       # Data packer, conformance runner & 10K benchmark evaluator
├── .github/workflows/           # 5-language CI (ci.yml) & GitHub Pages deploy (pages.yml)
├── CONTRIBUTING.md              # Contribution guide & conformance checklist
├── CHANGELOG.md                 # Release history (v1.0.0 → v2.0.0)
├── SECURITY.md                  # Security design & vulnerability reporting policy
├── CITATION.cff                 # Machine-readable academic citation metadata
└── LICENSE                      # MIT License
```

---

## Contributing, Security & License

- **Contributing:** Pull requests, new Thai lexicon entries, and additional edge-case tests in `spec/test_cases.json` are welcome! Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) first (note: all 5 engines must remain zero-dependency and pass `python3 tools/run_conformance.py`).
- **Changelog:** See [`CHANGELOG.md`](CHANGELOG.md).
- **Security:** See [`SECURITY.md`](SECURITY.md).
- **License:** Distributed under the [MIT License](LICENSE).

---

## Academic Citation

If you use this codebase, algorithm specification, or open lexical dataset in academic research or production systems, please cite both the IEEE JCSSE 2016 paper and the KMUTT Master’s Thesis (also available in [`CITATION.cff`](CITATION.cff)):

```bibtex
@inproceedings{chaonithi2016tws,
  author    = {Chaonithi, Kriangkrai and Prom-on, Santitham},
  title     = {Platform for Thai Word Segmentation Using Text Mining},
  booktitle = {2016 13th International Joint Conference on Computer Science and Software Engineering (JCSSE)},
  year      = {2016},
  publisher = {IEEE},
  doi       = {10.1109/JCSSE.2016.7561298},
  url       = {https://ieeexplore.ieee.org/document/7561298/}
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
