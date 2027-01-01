# Multi-Language Implementations (`impl/`)

All five engines in `impl/` implement the exact same formal specification ([`../spec/ALGORITHM_SPEC.md`](../spec/ALGORITHM_SPEC.md)) with **zero external runtime dependencies** and pass **100% bit-exact parity** on [`../spec/test_cases.json`](../spec/test_cases.json) and the 10,601-word benchmark ([`../data/practical_benchmark_10k.tsv`](../data/practical_benchmark_10k.tsv)).

---

## Summary Matrix

| Directory | Language | Minimum Runtime | External Dependencies | Module / Class | CLI Entrypoint |
| :--- | :--- | :--- | :---: | :--- | :--- |
| [`go/`](go/) | Go | Go 1.21+ | **0** (pure `std`) | `module tws` (`*tws.Engine`) | `./impl/go/tws` |
| [`rust/`](rust/) | Rust | Rust 2021 edition | **0** (pure `std`) | `tws::TwsEngine` | `./impl/rust/target/release/tws` |
| [`js/`](js/) | Vanilla JS | ES2020 / Node 18+ | **0** | `TWS.TwsEngine` | `node impl/js/cli.js` |
| [`php/`](php/) | PHP | PHP 8.1+ (`ext-mbstring`) | **0** | `TwsEngine` | `php impl/php/cli.php` |
| [`python/`](python/) | Python | Python 3.9+ | **0** (pure `stdlib`) | `tws.engine.TwsEngine` | `python3 impl/python/cli.py` |

---

## Common CLI Flags

Every CLI binary/script supports the same four modes:

```bash
# 1. Segment a single text string (pretty-printed JSON on stdout)
<runner> --data-dir data --text "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้"

# 2. Segment text from stdin
echo "การเมืองไทยมีความซับซ้อน" | <runner> --data-dir data

# 3. Evaluate exact span Precision / Recall / F1 against a |-delimited gold file
<runner> --data-dir data --eval-file data/sample_corpus.txt

# 4. Run the shared JSON conformance batch protocol
<runner> --data-dir data --test-batch < spec/test_cases.json
```

---

## Unified Segmentation Return Schema

Each implementation exposes `output` (`|`-delimited practical compounds), `compound_tokens`, `basic_tokens`, `top1_score` (`int64` scaled log-probability), `top1_oov`, and per-sentence `sentences[].candidates` (Top-`K` Viterbi alternatives with `output`, `basic`, `score`, and `oov_count`).

---

## Per-Language Guides

### 1. Go (`impl/go/`)

- **Build:**
  ```bash
  cd impl/go && go build -o tws ./cmd/tws
  ```
- **API (`module tws`):**
  - `tws.FromDataDir(dataDir string) (*Engine, error)`
  - `tws.NewEngine(unbreakableWords, breakableLines []string, wordPairs map[string]map[string]int) *Engine`
  - `(*Engine).Segment(text string, topK int, addedWords, removedWords []string) SegmentResult`
  - `tws.BuildDict(words []string) DictBuildResult`
  - `(*Engine).TrainAndSegment(corpusLines []string, increment int, text string, topK int) SegmentResult`
  - `(*Engine).Evaluate(goldLines []string) EvalResult`

### 2. Rust (`impl/rust/`)

Includes a custom zero-dependency JSON parser/serializer in `src/json.rs`.

- **Build:**
  ```bash
  cd impl/rust && cargo build --release
  ```
- **API (`crate tws`):**
  - `TwsEngine::from_data_dir(data_dir: &Path) -> Result<Self, String>`
  - `TwsEngine::new(unbreakable_words, breakable_lines, word_pairs) -> Self`
  - `TwsEngine::segment(&self, text: &str, top_k: usize, added_words: Option<&[String]>, removed_words: Option<&[String]>) -> SegmentResult`
  - `TwsEngine::build_dict(words: &[String]) -> DictBuildResult`
  - `TwsEngine::train_and_segment(&self, corpus_lines, increment, text, top_k) -> SegmentResult`
  - `TwsEngine::evaluate(&self, gold_lines: &[String]) -> EvalResult`

### 3. Vanilla JavaScript (`impl/js/` + `js/tokenizer.js`)

Works identically in browsers (UMD global `TWS`) and Node.js (CommonJS).

- **Browser:** Include `impl/js/tws.js` and `demo/packed_data.js`, then construct `new TWS.TwsEngine(d.unbreakable, d.breakable, d.wordPairs)`.
- **Legacy v1 API Shim:** [`../js/tokenizer.js`](../js/tokenizer.js) preserves `buildThaiDictionary()` and `tokenize(text)` using the v2 engine.
- **API (`TwsEngine`):**
  - `new TwsEngine(unbreakableWords, breakableLines, wordPairsListOrMap)`
  - `segment(text, { topK = 5, addedWords = [], removedWords = [] })`
  - `greedySegment(text, options)` *(baseline comparison helper used by the live demo)*
  - `inspectChunk(chunk, options)` *(lattice DAG inspection helper used by the SVG X-Ray)*
  - `learnFeedbackInPlace(basicSeq, increment = 5)` *(online Bi-Gram reinforcement)*
  - `static buildDict(words)`
  - `trainAndSegment(corpusLines, increment, text, topK = 5)`
  - `evaluate(goldLines)`

### 4. PHP (`impl/php/`)

Requires PHP 8.1+ with the standard `mbstring` extension enabled.

- **Composer manifest:** `spicydog/thai-word-segmentation` (classmap autoloading `src/`).
- **API (`TwsEngine`):**
  - `TwsEngine::fromDataDir(string $dataDir): self`
  - `new TwsEngine(array $unbreakableWords, array $breakableLines, array $wordPairs)`
  - `segment(string $text, int $topK = 5, array $addedWords = [], array $removedWords = []): array`
  - `TwsEngine::buildDict(array $words): array`
  - `trainAndSegment(array $corpusLines, int $increment, string $text, int $topK = 5): array`
  - `evaluate(array $goldLines): array`

### 5. Python (`impl/python/`)

Pure Python 3.9+ standard library (`pyproject.toml` lists `dependencies = []`).

- **API (`from tws.engine import TwsEngine`):**
  - `TwsEngine.from_data_dir(data_dir) -> TwsEngine`
  - `TwsEngine(unbreakable_words, breakable_lines, word_pairs)`
  - `segment(text, top_k=5, added_words=None, removed_words=None) -> dict`
  - `TwsEngine.build_dict(words) -> dict`
  - `train_and_segment(corpus_lines, increment, text, top_k=5) -> dict`
  - `evaluate(gold_lines) -> dict`

---

## Verifying Parity After Changes

Whenever modifying any implementation, run:

```bash
python3 tools/run_conformance.py
python3 tools/evaluate_practical_10k.py
```

Both commands must report `29/29` passing cases and `100%` 5-way match.
