# Contributing to Thai Word Segmentation (TWS v2.0)

Thank you for your interest in contributing to **Thai Word Segmentation**! Contributions to the engines, specification, lexical datasets, benchmarks, and interactive web demo are warmly welcome.

---

## Core Design Principles

1. **Zero External Runtime Dependencies:** Every engine under `impl/` (`php`, `rust`, `go`, `js`, `python`) and the static frontend (`index.html`, `thesis.html`, `demo/`) must rely strictly on standard language/browser APIs. Do not add third-party runtime packages.
2. **Bit-Exact 5-Language Parity:** Any behavioral or algorithmic change must be reflected across all 5 implementations and documented in [`spec/ALGORITHM_SPEC.md`](spec/ALGORITHM_SPEC.md).
3. **Deterministic Ordering:** All tie-breaking and sorting follow Unicode codepoint / UTF-8 byte order (never locale-dependent collation).
4. **English Documentation & Clean Demo UI:** Keep all code comments, READMEs, and web UI copy in English (Thai script is reserved for lexical data, segmentation test cases, and rendered outputs).

---

## Local Verification Workflow

Before opening a pull request against `main`, run the full verification suite:

```bash
# 1. Build Go & Rust and verify 29/29 golden test cases across all 5 languages
python3 tools/run_conformance.py

# 2. Verify 100% 5-way match and F1 metrics on the 10,601-word Practical Thai benchmark
python3 tools/evaluate_practical_10k.py

# 3. Check frontend JavaScript syntax (if touching demo/ or js/)
node --check demo/app.js
node --check impl/js/tws.js
```

---

## Modifying Lexical Data (`data/`)

1. Edit the source word lists or statistics in `data/` (`dict.txt`, `dict_unbreakable.txt`, `dict_breakable.txt`, `word_pairs.tsv`, or `sample_corpus.txt`).
2. Re-pack and sort deterministically:
   ```bash
   python3 tools/pack_data.py
   ```
   This updates both `data/` formatting and `demo/packed_data.js`.
3. Re-run `python3 tools/run_conformance.py` and `python3 tools/evaluate_practical_10k.py` to confirm there are no regressions and all 5 languages still match identically.

---

## Adding Conformance Test Cases

When fixing an ambiguity or boundary edge case:

1. Add a minimal reproducible case to [`spec/test_cases.json`](spec/test_cases.json).
2. Implement the fix across PHP, Rust, Go, Vanilla JS, and Python.
3. Verify `python3 tools/run_conformance.py` passes `100%` before submitting your pull request.

---

## Reporting Bugs or Submitting Lexicon Fixes

Please open an issue at https://github.com/spicydog/thai-word-segmentation/issues with:
- The exact Thai input text.
- Current output (`output`, `compound_tokens`, `basic_tokens`).
- Expected practical segmentation and rationale.
- Which language runtime or browser you used.
