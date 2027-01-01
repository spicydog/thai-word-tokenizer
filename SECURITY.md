# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `2.0.x` (`main`) | Yes |
| `1.x` (legacy Longest-Match) | No — please upgrade to `2.0.x` |

---

## Security Design Properties

- **Zero External Dependencies:** None of the 5 language engines (`php`, `rust`, `go`, `js`, `python`) or the static frontend (`index.html`, `thesis.html`, `demo/`) ship third-party runtime packages, reducing supply-chain exposure.
- **Deterministic Linear-Time Execution:** Stage 1 DAG construction and Stage 2–3 dynamic programming run in bounded polynomial/linear time with respect to input length and `top_k`, avoiding catastrophic regex backtracking (ReDoS).
- **Safe Text Rendering:** The interactive browser demo escapes user-provided strings via DOM `textContent` APIs rather than inserting untrusted text as HTML.
- **Offline Capable:** The web demo performs zero outbound API requests for segmentation; all computation runs locally inside the user's browser.

---

## Reporting a Vulnerability

If you discover a security issue (for example, denial-of-service on crafted Unicode inputs, parser issues in the pure-Rust JSON reader `impl/rust/src/json.rs`, or XSS in the static demo):

1. **Preferred:** Report it privately via [GitHub Security Advisories](https://github.com/spicydog/thai-word-segmentation/security/advisories/new).
2. **Alternatively:** If the issue does not expose sensitive production deployments, open an issue at https://github.com/spicydog/thai-word-segmentation/issues with a minimal reproduction input and language/runtime version.

Please include the affected language implementation, runtime version, input snippet, and expected versus observed behavior.
