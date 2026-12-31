# TWS v2 — Formal Language-Agnostic Algorithm Specification

เอกสารกำหนดข้อตกลงเชิงคณิตศาสตร์และโครงสร้างข้อมูลกลางสำหรับ **TWS v2** เพื่อให้ทุกภาษา (**PHP, Rust, Go, Vanilla JS, Python**) ที่เขียนขึ้นจากศูนย์แบบ **Zero External Dependencies** ให้ผลลัพธ์ตรงกัน **100% แบบ Bit-Exact** บนชุดทดสอบกลาง `spec/test_cases.json`

---

## 1. Core Architectural Heritage (From 2015 KMUTT Thesis to v2)

TWS v2 สืบทอดแกนหลักจากวิทยานิพนธ์ *"Platform for Thai Word Segmentation Using Text Mining"* (Kriangkrai Chaonithi, KMUTT 2015):
1. **Two-Level Dictionary Decomposition:** แยกพจนานุกรมเป็น **คำมูล (`dict_unbreakable.txt`)** และ **คำประสม (`dict_breakable.txt`)** ลดพื้นที่การค้นหาลง ~47% และให้ผลลัพธ์ได้ทั้ง 2 ระดับความละเอียดพร้อมกัน
2. **Stage 1 — Word Lattice (DAG) Construction:** อัปเกรดจาก Recursive Brute-Force Tree ($O(2^n)$) เป็น Directed Acyclic Graph ($O(L)$) พร้อมกฎอักขระไทยจาก **Table 3.1** (`Cannot be a prefix` + สระหน้า `เ แ โ ใ ไ`), URL, ตัวเลข, ภาษาอังกฤษ, อิโมติคอน และอักขระซ้ำโซเชียล (`มากกกก`)
3. **Stage 2 — Scaled Integer (`int64`) Bi-Gram Top-$K$ Viterbi:** อัปเกรดจากผลคูณทศนิยมเป็น Log-Probability แบบเลขจำนวนเต็มสเกล $10^6$ พร้อม `<BOS>`, Laplace Smoothing และ OOV Grouping
4. **Stage 3 — Context-Aware Compound Word Merging DP:** อัปเกรดจาก Greedy Left-to-Right เป็น Dynamic Programming ที่ใช้คะแนนความสอดคล้องของคู่คำ (`pairCount` cohesion) ช่วยตัดสินกรณีคำประสมทับซ้อน (เช่น `วางยาสลบ`: `วางยา|สลบ` vs `วาง|ยาสลบ`)

---

## 2. Exact Rules

### 2.1 Unicode Codepoint Indexing & Boundary Guards
ทุกภาษาต้องแปลงข้อความเป็นลำดับของ **Unicode Scalar Values (Codepoints)** `cps[0..L-1]`:
- `isWhitespace(cp)`: `0x20, 0x09, 0x0A, 0x0D`
- `isThaiChar(cp)`: `0x0E01 <= cp <= 0x0E5B`
- `isNonPrefix(cp)`: `{0x0E30..0x0E3A, 0x0E45, 0x0E47..0x0E4E}` (`ะ ั า ำ ิ ี ึ ื ุ ู ฺ ๅ ็ ่ ้ ๊ ๋ ์ ํ ๎`)
- `isLeadingThaiVowel(cp)`: `{0x0E40..0x0E44}` (`เ แ โ ใ ไ`)
- `isValidBoundary(cps, pos)` ($0 \le \text{pos} \le L$):
  - `true` เมื่อ `pos == 0` หรือ `pos == L`
  - `false` เมื่อ `isNonPrefix(cps[pos])` หรือ `isLeadingThaiVowel(cps[pos - 1])`
  - `false` เมื่อ `pos + 1 < L` และ `isThaiChar(cps[pos])` และ `cps[pos + 1] == 0x0E4C` (ห้ามตัดเริ่มคำใหม่ที่พยัญชนะเดี่ยวติดตัวการันต์ `์` เช่น `|ย์`, `|ต์`, `|ร์`)
  - อื่นๆ คืน `true`

### 2.2 Stage 1 — DAG Edges on Non-Whitespace Chunks
แบ่งข้อความตาม `isWhitespace(cp)` เป็นกลุ่มคำย่อย (chunks) สำหรับแต่ละ chunk `cps[0..L-1]`:
1. **Pass 1 (Known & Rule Edges):** สำหรับทุก $i \in [0, L-1]$ ที่ `isValidBoundary(cps, i) == true`:
   - **URL:** หาก `cps[i..L]` (ASCII lowercase) ขึ้นต้นด้วย `"http://"`, `"https://"`, หรือ `"www."` → เพิ่ม edge `(i -> L, is_oov = false)` และข้ามกฎอื่นที่ตำแหน่ง $i$
   - **Dictionary Prefix Trie:** เดิน `UnbreakableTrie` จาก $i$ ทุกตำแหน่ง $j > i$ ที่จบคำในพจนานุกรมและ `isValidBoundary(cps, j)` → เพิ่ม `(i -> j, is_oov = false)`
   - **ASCII / Thai Numbers:** ตัวเลขอารบิกติดกัน (รวม `.` หรือ `,` ที่มีตัวเลขตามหลังทันที เช่น `1,250.50`) หรือเลขไทย `๐-๙` ติดกัน → เพิ่ม `(i -> j, is_oov = false)` (ถ้า `isValidBoundary(cps, j)`)
   - **ASCII Identifier:** ตัวอักษรอังกฤษ `[A-Za-z]` ตามด้วย `[A-Za-z0-9_]*` → เพิ่ม `(i -> j, is_oov = false)` (ถ้า `isValidBoundary(cps, j)`)
   - **Special Thai & Symbols:**
     - `ๆ` (`0x0E46`) หรือ `ฯ` (`0x0E2F`) เดี่ยว → `(i -> i+1, is_oov = false)`
     - อักขระไทยซ้ำติดกัน $\ge 3$ ตัว (เช่น `กกกก`) → รวบยาวสุด `(i -> j, is_oov = false)`
     - สัญลักษณ์/อิโมจิที่ไม่ใช่ไทยและไม่ใช่ `[A-Za-z0-9]`: หากเป็น `#` หรือ `@` ให้แยกเดี่ยว `(i -> i+1)`; อื่นๆ รวบตัวซ้ำหรือรหัส `>= 0x1F000`, `0xFE0F`, `0x200D` ติดกัน `(i -> j, is_oov = false)`
2. **Pass 2 (OOV Grouping Connectivity):** บันทึกชุด index ที่มี edge จาก Pass 1 ไว้ก่อน (`hasKnown[idx]`) จากนั้นวน $i \in [0, L-1]$ ที่ `isValidBoundary(cps, i)` และ `!hasKnown[i]`:
   - หา $j > i$ ที่เล็กที่สุดที่ `isValidBoundary(cps, j)` และ (`j == L` หรือ `hasKnown[j] == true`)
   - เพิ่ม edge `(i -> j, is_oov = true)`

### 2.3 Stage 2 — Scaled Integer Bi-Gram Viterbi (`int64`)
- `DEFAULT_LOG_PROB = -6_907_755` (`trunc(ln(0.1 / 100.0) * 1_000_000)`)
- `WORD_BOUNDARY_PENALTY = -250_000`
- `OOV_PENALTY = -20_000_000`
- `OOV_CHAR_PENALTY = -500_000`
- สำหรับการเปลี่ยนสถานะ `prevWord -> currWord`:
  - หาก `isOov == true` (คำปลายทางอยู่นอกพจนานุกรม):
    ใช้ค่าเปลี่ยนสถานะคงที่ `DEFAULT_LOG_PROB + WORD_BOUNDARY_PENALTY + OOV_PENALTY + OOV_CHAR_PENALTY * codepoint_len(currWord)` (ไม่หารด้วย `frontTotal[prevWord]` เพื่อไม่ให้คำไทยที่พบบ่อยในพจนานุกรมเสียเปรียบคำสั้นแล้วถูกขโมยพยัญชนะท้ายไปรวมกับ OOV)
  - หาก `isOov == false`:
    - ถ้า `frontTotal[prevWord] > 0`:
      `p = (pairCount[prevWord][currWord] + 0.1) / (frontTotal[prevWord] + 100.0)`
      `logp = trunc_toward_zero(ln(p) * 1_000_000.0)`
    - มิฉะนั้น `logp = -6_907_755`
    - คะแนนรวมต่อขั้น = `logp + WORD_BOUNDARY_PENALTY`
- ลำดับการเปรียบเทียบ Candidate (`betterCandidate(a, b)`):
  1. `a.oov_count < b.oov_count`
  2. `a.score > b.score`
  3. `codepoint_lex_compare(a.basic_joined, b.basic_joined) < 0` (เทียบลำดับ Unicode codepoint / UTF-8 byte order ของ `basic_tokens` ที่คั่นด้วย `"|"`)

### 2.4 Stage 3 — Compound Word Merging DP
โหลด `dict_breakable.txt` (เรียงบรรทัด UTF-8 ascending; หากลำดับคำมูลซ้ำกันให้เก็บคำประสมรายการแรกที่พบ) สำหรับ `basic[0..M-1]` คำนวณ DP จาก $m = M-1 \dots 0$:
- ไม่รวมคำ (`len = 1`): `score = dpScore[m + 1]`
- รวมคำประสม `C` ความยาว `len >= 2`:
  `cohesion = sum_{t=0..len-2} pairCount[basic[m+t]][basic[m+t+1]]`
  `candScore = (len - 1) * 1_000_000 + cohesion + dpScore[m + len]`
  เลือกทางที่ `candScore` สูงสุด (หากเท่ากันเลือก `len` ที่ยาวกว่า)

---

## 3. Uniform `--test-batch` JSON CLI Protocol

ทุกภาษาต้องรองรับคำสั่ง:
```bash
<runner> --data-dir <path/to/data> --test-batch < spec/test_cases.json
```
รับ JSON object `{ "cases": [ ... ] }` ทาง `stdin` และพิมพ์ JSON object `{ "language": "<lang>", "elapsed_us": <int>, "results": [ ... ] }` ทาง `stdout` รองรับ 4 operations: `segment`, `build_dict`, `train_and_segment`, และ `eval`
