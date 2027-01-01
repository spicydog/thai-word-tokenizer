# Practical Thai Tuning & 10,601-Word Open Benchmark Report

This report summarizes the **TWS v2.0** Practical Thai lexical tuning and reproducible multi-language evaluation executed with [`../tools/evaluate_practical_10k.py`](../tools/evaluate_practical_10k.py) on [`../data/practical_benchmark_10k.tsv`](../data/practical_benchmark_10k.tsv) (`483` sentences, `10,601` gold words across `8` modern domains, MIT License).

---

## 1. Key Lexical Improvements (InterBEST-2009 → Practical Thai Standard)

Auditing the legacy 2015 training script (`improve_dict_best2009.php`) revealed that it had pruned over `2,250` everyday Lexitron compounds to force sub-morphemic InterBEST-2009 splits (e.g., `การ|เมือง`, `ความ|สามารถ`, `ที่|สุด`, `เกิด|ขึ้น`), while leaving prepositional phrase globs inside `dict_breakable.txt` (e.g., `ในประเทศ`, `ในที่`, `ที่เกิด`, `มีความผิด`, `ถูกจับ`).

In **TWS v2.0** ([`../data/README.md`](../data/README.md)), the dataset was systematically rebuilt:

1. **Restored Lexicalized Lexitron Compounds (`+2,250` words):** `การเมือง`, `ดังนั้น`, `อย่างไรก็ตาม`, `นอกจากนี้`, `ความสามารถ`, `ความเข้าใจ`, `ความต้องการ`, `ความสำเร็จ`, `ที่สุด`, `เกิดขึ้น`, `รถติด`.
2. **Added Modern 2016–2027 Vocabulary (`+316` words):** `ปัญญาประดิษฐ์`, `สตาร์ตอัพ`, `ฟินเทค`, `แพลตฟอร์ม`, `คลาวด์`, `เรียลไทม์`, `อัลกอริทึม`, `ซอร์สโค้ด`, `โอเพนซอร์ส`, `ไซเบอร์`, `คิวอาร์โค้ด`, `พร้อมเพย์`, `รถยนต์ไฟฟ้า`, `โซลาร์เซลล์`, `พอดแคสต์`, `อินฟลูเอนเซอร์`, `มัทฉะลาเต้`, `คราฟต์โซดา`.
3. **Pruned Prepositional / Auxiliary Phrase Globs (`-1,770` rules):**
   - `ประเด็น|ทาง|การเมือง` and `ใน|ประเทศไทย` *(instead of `ทางการ|เมือง` or `ในประเทศ|ไทย`)*
   - `เรื่อง|ที่|เกิดขึ้น` and `ใน|ที่สุด` *(instead of `ที่เกิด|ขึ้น` or `ในที่|สุด`)*
   - `ผู้|ถูก|จับกุม` and `นำ|ไป|ใช้งาน` *(instead of `ถูกจับ|กุม` or `นำไปใช้|งาน`)*
   - Disambiguates adjacent homographs: `น้อง|ตากลม|เดิน|ตาก|ลม`.
4. **Calibrated Basic-Word Bi-Grams (`45,494` pairs in `word_pairs.tsv`):** Balanced frequencies (`front_total <= 220`) to match the Laplace smoothing parameters across all 5 engines.

---

## 2. 5-Language Execution Speed & Parity (`data/practical_benchmark_10k.tsv`)

Measured on macOS (latest run after renaming to `thai-word-segmentation`):

| # | Language | Output Tokens | Steady-State Time | Total Wall (incl. Init) | Throughput | 5-Way Match |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: |
| 1 | **Go** (`go build`) | `10,194` | `19.94 ms` | `70.26 ms` | **511,131 words/s** | **100%** |
| 2 | **Rust** (`--release`) | `10,194` | `21.79 ms` | `64.77 ms` | **467,786 words/s** | **100%** |
| 3 | **Vanilla JS** (`Node 22`) | `10,194` | `58.56 ms` | `203.49 ms` | **174,075 words/s** | **100%** |
| 4 | **PHP** (`8+`, `mbstring`) | `10,194` | `70.58 ms` | `197.88 ms` | **144,442 words/s** | **100%** |
| 5 | **Python** (`3.11`) | `10,194` | `157.00 ms` | `291.63 ms` | **64,929 words/s** | **100%** |

---

## 3. Accuracy Comparison vs. Greedy Longest-Match (with 95% Bootstrap CI)

| Model / Algorithm | Word-Span F1 (`95% CI`) | Boundary Cut F1 | Crossing Error Rate |
| :--- | :---: | :---: | :---: |
| **Baseline 1:** Greedy Longest-Match (Basic Words Only) | `52.66%` `[51.51%, 53.74%]` | `77.94%` | `0.52%` |
| **Baseline 2:** Greedy Longest-Match (Full Practical Dict) | `81.95%` `[80.89%, 83.07%]` | `90.95%` | `1.34%` |
| **TWS v2.0 Full 3-Stage** (Viterbi Bi-Gram + Compound DP) | **`86.57%`** `[85.94%, 87.41%]` | **`94.56%`** | **`0.11%`** |

> **Key Takeaway:** On the exact same dictionary, left-to-right Greedy Longest-Match produces **12× more crossing errors** (`1.34%` vs. `0.11%`) because it cannot condition boundaries on surrounding Bi-Gram context (`ขนม|อบ` vs. `ขน|มอบ`, `ปี|กว่า` vs. `ปีก|ว่า`, `ตากลม` vs. `ตาก|ลม`, `วาง|ยาสลบ` vs. `วางยา`).

---

## 4. Per-Domain Accuracy Breakdown (8 Domains — 10,601 Gold Words)

| Domain | Gold Words | Word-Span F1 (P / R) | Boundary Cut F1 | Crossing Error |
| :--- | :---: | :---: | :---: | :---: |
| `technology_ai` | `1,307` | **`89.71%`** (`89.37%` / `90.05%`) | **`95.87%`** | **`0.00%`** |
| `social_media` | `1,142` | **`87.98%`** (`89.13%` / `86.87%`) | **`94.54%`** | **`0.00%`** |
| `ambiguity_challenge` | `1,594` | **`87.64%`** (`90.23%` / `85.19%`) | **`94.95%`** | **`0.00%`** |
| `economy_finance` | `1,251` | **`87.04%`** (`88.78%` / `85.37%`) | **`94.95%`** | **`0.00%`** |
| `education_science` | `1,320` | **`86.80%`** (`89.01%` / `84.70%`) | **`94.63%`** | **`0.00%`** |
| `politics_governance` | `1,256` | **`85.05%`** (`87.33%` / `82.88%`) | **`93.80%`** | **`0.00%`** |
| `medicine_health` | `1,299` | **`84.39%`** (`85.59%` / `83.22%`) | **`93.88%`** | `0.35%` |
| `daily_conversation` | `1,431` | **`84.01%`** (`86.69%` / `81.48%`) | **`93.76%`** | `0.48%` |
