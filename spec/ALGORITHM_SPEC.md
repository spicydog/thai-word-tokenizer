# TWS v2.0 — Formal Language-Agnostic Algorithm Specification

This document defines the exact mathematical rules, data structures, tie-breaking invariants, and CLI batch protocol for **Thai Word Segmentation (TWS v2.0)** so every zero-dependency implementation (**PHP, Rust, Go, Vanilla JS, and Python**) produces **bit-identical output** on [`test_cases.json`](test_cases.json).

---

## 1. Architectural Heritage (2015 KMUTT Thesis → v2.0)

TWS v2.0 evolves the architecture introduced in *"Platform for Thai Word Segmentation Using Text Mining"* (Kriangkrai Chaonithi, KMUTT Master’s Thesis, 2015; IEEE JCSSE 2016):

1. **Two-Level Dictionary Decomposition:** Partitions the master vocabulary into atomic basic words (`dict_unbreakable.txt`) and compound decomposition rules (`dict_breakable.txt`), cutting Stage 1 branching factor by ~47% while returning dual-granularity tokens in one pass.
2. **Stage 1 — Character-Position DAG:** Upgrades the original recursive backtracking tree ($O(2^n)$) into a linear-time Directed Acyclic Graph ($O(L)$) with Thai orthographic boundary guards, URL/number/identifier/emoji rules, and grouped OOV connectivity.
3. **Stage 2 — Scaled Integer (`int64`) Bi-Gram Top-`K` Viterbi:** Replaces floating-point probability products with `int64` log-probabilities scaled by $10^6$, using `<BOS>` context, Laplace smoothing, and OOV boundary protection.
4. **Stage 3 — Contextual Compound Merging DP:** Replaces greedy left-to-right merging with dynamic programming weighted by adjacent basic-word pair cohesion (`pairCount`), cleanly resolving overlapping compounds (e.g., `วางยาสลบ` → `วาง|ยาสลบ` vs. `วางยา|สลบ`).

---

## 2. Exact Algorithmic Rules

### 2.1 Unicode Codepoint Indexing & Boundary Guards

All implementations index input text as **Unicode Scalar Values (Codepoints)** `cps[0..L-1]`:

- `isWhitespace(cp)`: `0x20`, `0x09`, `0x0A`, `0x0D`
- `isThaiChar(cp)`: `0x0E01 <= cp <= 0x0E5B`
- `isNonPrefix(cp)`: `{0x0E30..0x0E3A, 0x0E45, 0x0E47..0x0E4E}` (`ะ ั า ำ ิ ี ึ ื ุ ู ฺ ๅ ็ ่ ้ ๊ ๋ ์ ํ ๎`)
- `isLeadingThaiVowel(cp)`: `{0x0E40..0x0E44}` (`เ แ โ ใ ไ`)
- `isValidBoundary(cps, pos)` for $0 \le \text{pos} \le L$:
  - `true` if `pos == 0` or `pos == L`
  - `false` if `isNonPrefix(cps[pos])` or `isLeadingThaiVowel(cps[pos - 1])`
  - `false` if `pos + 1 < L` and `isThaiChar(cps[pos])` and `cps[pos + 1] == 0x0E4C` (prevents starting a new word on a bare consonant followed by Thanthakhat `์`, e.g., `|ย์`, `|ต์`, `|ร์`)
  - `true` otherwise

### 2.2 Stage 1 — DAG Edges on Non-Whitespace Chunks

Split the input string on `isWhitespace(cp)`. For each non-whitespace chunk `cps[0..L-1]`:

1. **Pass 1 (Known & Rule Edges):** For every $i \in [0, L-1]$ with `isValidBoundary(cps, i) == true`:
   - **URL:** If `cps[i..L]` (ASCII-lowercased) starts with `"http://"`, `"https://"`, or `"www."`, emit edge `(i -> L, is_oov = false)` and skip remaining rules at $i$.
   - **Dictionary Prefix Trie:** Walk `UnbreakableTrie` from $i$; for every $j > i$ ending a dictionary word where `isValidBoundary(cps, j)` holds, emit `(i -> j, is_oov = false)`.
   - **Arabic / Thai Numerals:** Contiguous ASCII digits (allowing `.` or `,` only when immediately followed by a digit, e.g., `1,250.50`) or contiguous Thai digits `๐-๙` → emit `(i -> j, is_oov = false)` if `isValidBoundary(cps, j)`.
   - **ASCII Identifiers:** `[A-Za-z][A-Za-z0-9_]*` → emit `(i -> j, is_oov = false)` if `isValidBoundary(cps, j)`.
   - **Special Thai & Symbols:**
     - Single `ๆ` (`0x0E46`) or `ฯ` (`0x0E2F`) → `(i -> i+1, is_oov = false)`.
     - Repeated identical Thai character of length $\ge 3$ (e.g., `กกกก`) → longest run `(i -> j, is_oov = false)`.
     - Non-Thai, non-alphanumeric symbols/emojis: isolate `#` and `@` as `(i -> i+1)`; otherwise group contiguous repeats or emoji codepoints (`>= 0x1F000`, `0xFE0F`, `0x200D`) as `(i -> j, is_oov = false)`.
2. **Pass 2 (OOV Grouping Connectivity):** Record the set `hasKnown[idx]` of vertices touched by Pass 1 edges. For every $i \in [0, L-1]$ where `isValidBoundary(cps, i)` and `!hasKnown[i]`:
   - Find the smallest $j > i$ such that `isValidBoundary(cps, j)` and (`j == L` or `hasKnown[j]`).
   - Emit edge `(i -> j, is_oov = true)`.

### 2.3 Stage 2 — Scaled Integer Bi-Gram Viterbi (`int64`)

Constants:
- `DEFAULT_LOG_PROB = -6_907_755` (`trunc(ln(0.1 / 100.0) * 1_000_000)`)
- `WORD_BOUNDARY_PENALTY = -250_000`
- `OOV_PENALTY = -20_000_000`
- `OOV_CHAR_PENALTY = -500_000`

Transition score for `prevWord -> currWord`:
- If `isOov == true`:
  `DEFAULT_LOG_PROB + WORD_BOUNDARY_PENALTY + OOV_PENALTY + OOV_CHAR_PENALTY * codepoint_len(currWord)`
  *(Uses uniform `DEFAULT_LOG_PROB` so frequent known words are not unfairly penalized and robbed of trailing consonants by adjacent OOV spans.)*
- If `isOov == false`:
  - If `frontTotal[prevWord] > 0`:
    `p = (pairCount[prevWord][currWord] + 0.1) / (frontTotal[prevWord] + 100.0)`
    `logp = trunc_toward_zero(ln(p) * 1_000_000.0)`
  - Else: `logp = -6_907_755`
  - Step score = `logp + WORD_BOUNDARY_PENALTY`

Deterministic candidate comparator `betterCandidate(a, b)`:
1. `a.oov_count < b.oov_count`
2. `a.score > b.score`
3. `codepoint_lex_compare(a.basic_joined, b.basic_joined) < 0` (Unicode codepoint / UTF-8 byte order on `"|"`-joined `basic_tokens`)

### 2.4 Stage 3 — Contextual Compound Merging DP

Load `dict_breakable.txt` sorted in ascending UTF-8 order; if duplicate basic-token sequences map to multiple compounds, retain the first occurrence. For `basic[0..M-1]`, evaluate DP backward from $m = M-1 \dots 0$:

- Unmerged (`len = 1`): `score = dpScore[m + 1]`
- Merged compound `C` spanning `len >= 2`:
  `cohesion = sum_{t=0..len-2} pairCount[basic[m+t]][basic[m+t+1]]`
  `candScore = (len - 1) * 1_000_000 + cohesion + dpScore[m + len]`

Choose the transition maximizing `candScore` (breaking ties in favor of the longer span `len`).

---

## 3. Uniform `--test-batch` JSON Conformance Protocol

Every language CLI must support:

```bash
<runner> --data-dir <path/to/data> --test-batch < spec/test_cases.json
```

- **stdin:** JSON object `{ "cases": [ ... ] }`
- **stdout:** JSON object `{ "language": "<lang>", "elapsed_us": <int>, "results": [ ... ] }`
- **Operations:** `segment`, `build_dict`, `train_and_segment`, and `eval`.
