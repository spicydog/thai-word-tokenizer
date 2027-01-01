# Changelog

All notable changes to **Thai Word Segmentation (`spicydog/thai-word-segmentation`)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.0.0] — 2027-01-01

### Changed
- **Repository Rename & Default Branch:** Renamed repository from `thai-word-tokenizer` to **`thai-word-segmentation`** (`https://github.com/spicydog/thai-word-segmentation`) and migrated default branch from `master` to **`main`**.
- **Full Open-Source English Documentation:** Translated and expanded `README.md`, `data/README.md`, `spec/ALGORITHM_SPEC.md`, and `docs/EVALUATION_10K_REPORT.md`; added `impl/README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and `SECURITY.md`.
- **Package Manifests:** Updated `impl/php/composer.json`, `impl/js/package.json`, `impl/python/pyproject.toml`, `impl/rust/Cargo.toml`, and `CITATION.cff` with canonical repository URLs, metadata, and zero dependencies. *(Internal module/crate names `tws` in Go and Rust are preserved for CLI compatibility.)*

### Added
- **5 Zero-Dependency Engine Implementations:** Pure standard-library engines and unified CLIs for **Go**, **Rust**, **Vanilla JS**, **PHP 8.1+**, and **Python 3.9+**, verified with `29/29` bit-exact conformance tests in `spec/test_cases.json`.
- **3-Stage Text Mining Pipeline:** Upgraded from v1 Longest-Match to Prefix-Trie Character DAG (Stage 1) → Scaled `int64` Laplace-smoothed Top-`K` Viterbi Bi-Gram Lattice (Stage 2) → Contextual Compound Merging DP (Stage 3), plus OOV boundary protection and Thanthakhat (`์`) start guards.
- **MIT-Licensed Practical Thai Dataset (`data/`):** `42,621` unified words (`16,185` atomic basic words + `26,688` compound rules covering `26,436` compounds), `45,494` calibrated Bi-Gram pairs, `40` sample corpus sentences, and the `483`-sentence / `10,601`-word benchmark (`data/practical_benchmark_10k.tsv`) achieving `94.56%` Boundary F1 and `0.11%` Crossing Error.
- **Interactive Demo & Dedicated Thesis Page:** Rebuilt `index.html` as an English demo-first web app using the Academic Parchment design system (live two-tier alignment, interactive SVG Word Lattice X-Ray, v2 vs. v1 comparison, 5-language code explorer, and corpus F1 trainer), and separated academic details into `thesis.html` with bundled `docs/thesis.pdf` and `docs/ecti_poster.jpg`.
- **Backward-Compatible v1 Shim:** `js/tokenizer.js` continues exposing `buildThaiDictionary()` and `tokenize(text)` powered by the v2 engine with zero external dependencies.

### Fixed
- Corrected academic advisor/co-author attribution across `CITATION.cff`, `README.md`, `index.html`, and `thesis.html` to **Asst. Prof. Dr. Santitham Prom-on** (Department of Computer Engineering, KMUTT).
- Resolved OOV consonant-stealing edge cases and Thai combining-mark boundary splits across all 5 languages.

---

## [1.0.0] — 2015

### Added
- Initial web-based JavaScript Longest-Match Thai word tokenizer (`thai-word-tokenizer`) with bundled `tdict-*` word lists.
