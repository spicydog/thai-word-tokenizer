# Thai Word Tokenizer v2.0 — 3-Stage Text Mining & 5-Language Zero-Dependency Engine

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies: Zero](https://img.shields.io/badge/Dependencies-0%20External%20Libs-success.svg)](spec/ALGORITHM_SPEC.md)
[![Languages: 5](https://img.shields.io/badge/Languages-PHP%20%7C%20Rust%20%7C%20Go%20%7C%20JS%20%7C%20Python-0b5ed7.svg)](tools/run_conformance.py)

**Thai Word Tokenizer v2.0** (`spicydog/thai-word-tokenizer`) คือการรวมร่างและยกเครื่องใหม่ทั้งหมดจากรุ่น v1 (ซึ่งเดิมเป็นเพียง JavaScript Longest-Match) สู่แพลตฟอร์มตัดคำภาษาไทยด้วยเทคนิคเหมืองข้อความ (**Thai Word Segmentation Using Text Mining**) ที่เขียนขึ้นใหม่จากศูนย์แบบ **100% Zero External Dependencies ("แบบดิบๆ" ไม่พึ่งพาไลบรารี NLP หรือแพ็กเกจภายนอกแม้แต่ตัวเดียว)** พร้อมกันครบ **5 ภาษา (PHP, Rust, Go, Vanilla JS, Python)** โดยบังคับผลลัพธ์ให้ตรงกันทุกบิตผ่านชุดทดสอบกลางชุดเดียว ([`spec/test_cases.json`](spec/test_cases.json))

- **Live Static Demo (GitHub Pages / Cloudflare Pages)**: เปิดใช้งานได้ทันทีผ่าน [`index.html`](index.html) (รองรับทั้ง `https://spicydog.github.io/thai-word-tokenizer/`, `https://thai-word-tokenizer.pages.dev/`, และการดับเบิลคลิกเปิดไฟล์ผ่าน `file://` แบบออฟไลน์)
- **ที่มางานวิจัย (Academic Heritage — KMUTT Master's Thesis & IEEE JCSSE 2016)**:
  - **วิทยานิพนธ์ ป.โท**: นายเกรียงไกร เชาว์นิธิ (*Kriangkrai Chaonithi*), *"การตัดคำภาษาไทยโดยใช้เหมืองข้อมูลของข้อความ (Platform for Thai Word Segmentation Using Text Mining)"*, วิทยาศาสตรมหาบัณฑิต สาขาวิชาวิศวกรรมคอมพิวเตอร์ มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี (KMUTT), ปีการศึกษา 2558 — อาจารย์ที่ปรึกษา: **ผศ. ดร.สันติธรรม พรหมอ่อน (*Asst. Prof. Dr. Santitham Prom-on*)** ([อ่านวิทยานิพนธ์ฉบับเต็ม PDF](docs/thesis.pdf) · [ดูโปสเตอร์งานวิจัย](docs/ecti_poster.jpg))
  - **บทความวิจัย IEEE**: **Kriangkrai Chaonithi & Santitham Prom-on**, *"Platform for Thai Word Segmentation Using Text Mining"*, 2016 13th International Joint Conference on Computer Science and Software Engineering (JCSSE), IEEE, 2016 (`DOI: 10.1109/JCSSE.2016.7561298`). ดูรายละเอียดการอ้างอิงใน [`CITATION.cff`](CITATION.cff)

---

## จาก v1 (Longest-Match) สู่ v2.0 (3-Stage Text Mining)

ในรุ่น v1 โปรเจกต์นี้ใช้วิธีเปรียบเทียบคำที่ยาวที่สุดจากซ้ายไปขวา (Greedy Longest-Match) ซึ่งไม่สามารถแก้ปัญหาคำกำกวมหรือคำประสมซ้อนทับได้ ใน **v2.0** เราได้แก้ข้อจำกัดดังกล่าวอย่างสมบูรณ์:

1. **พจนานุกรม 2 ระดับสำหรับภาษาไทยใช้งานจริง (`42,623` คำ)**:
   - ผสานคลังคำจากงานวิจัย มจธ. + Lexitron + คลังคำเฉพาะทาง `tdict` เดิมของโปรเจกต์ (ชื่อเมือง เขต ประเทศ ไอที วิทยาศาสตร์) + คำศัพท์ยุคดิจิทัลปี 2026 (`ปัญญาประดิษฐ์`, `สตาร์ตอัพ`, `ฟินเทค`, `แพลตฟอร์ม`, `คลาวด์`, `พอดแคสต์`, `มัทฉะลาเต้`, `คราฟต์โซดา`)
   - ปรับจูนตามเกณฑ์ **Practical Thai Standard** ([`data/README.md`](data/README.md)): คงรูปคำที่มีความหมายเฉพาะตัว เช่น `การเมือง`, `ดังนั้น`, `อย่างไรก็ตาม`, `ความสามารถ`, `ประเทศไทย` เป็นคำเดียวกัน ในขณะที่แยกคำบุพบทอย่างสะอาด เช่น `ประเด็น|ทาง|การเมือง` และ `ใน|ประเทศไทย`
   - คืนค่าพร้อมกันทั้ง **ระดับคำประสม (`compound_tokens`)** และ **ระดับคำมูล (`basic_tokens`)**
2. **Stage 1 & 2 — Character-Trie DAG + Top-`K` Viterbi Bi-Gram (`int64` Log-Probability)**:
   - ใช้สถิติความถี่คู่คำมูล `45,494` คู่คำ ตัดสินประโยคกำกวมตามบริบทได้แม่นยำ เช่น แยก `น้อง|ตากลม|เดิน|ตาก|ลม` ที่อยู่ติดกันในประโยคเดียว, `ปี|กว่า` vs `ปีก|ว่า`, `ขนม|อบ` vs `ขน|มอบ`
3. **Stage 3 — Contextual Compound Merging DP**:
   - รวมคำมูลกลับเป็นคำประสมด้วย Dynamic Programming ที่ถ่วงน้ำหนักความเหนียวแน่นของคู่คำ (`cohesion`) แก้ปัญหาคำประสมซ้อนทับ เช่น `หมอ|วาง|ยาสลบ` (ไม่รวบผิดเป็น `วางยา|สลบ` เหมือน v1)
4. **รองรับ Backward Compatibility กับโค้ดเดิมของ v1 (`js/tokenizer.js`)**:
   - โค้ดเดิมที่เรียก `buildThaiDictionary()` และ `tokenize(text)` ยังคงทำงานได้ทันทีโดยไม่ต้องใช้ jQuery และไม่ต้องยิงเครือข่ายภายนอก

---

## ผลทดสอบความสอดคล้องและความเร็วทั้ง 5 ภาษา

รันทดสอบด้วย [`tools/run_conformance.py`](tools/run_conformance.py) และ [`tools/evaluate_practical_10k.py`](tools/evaluate_practical_10k.py) บนชุดข้อมูลเปิดขนาด **10,600 คำ (8 หมวดหมู่)** ใน [`data/practical_benchmark_10k.tsv`](data/practical_benchmark_10k.tsv):

| ลำดับ | ภาษา | External Dependencies | Conformance (`spec/test_cases.json`) | ความเร็วตัดคำจริง (10,600 คำ) | ความแม่นยำรอยต่อคำ (Boundary F1) |
| :---: | :--- | :---: | :---: | :---: | :---: |
| 1 | **PHP** (`8.6`) | **0** (Pure PHP) | **29 / 29 PASS (100%)** | ~160,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 2 | **Rust** (`--release`) | **0** (Pure `std`) | **29 / 29 PASS (100%)** | ~480,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 3 | **Go** (`go build`) | **0** (Pure `std`) | **29 / 29 PASS (100%)** | ~508,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 4 | **Vanilla JS** (`Node v22`) | **0** (Pure ES2020) | **29 / 29 PASS (100%)** | ~203,000 words/sec | **94.54%** (Crossing Err `0.11%`) |
| 5 | **Python** (`3.11`) | **0** (Pure `stdlib`) | **29 / 29 PASS (100%)** | ~73,500 words/sec | **94.54%** (Crossing Err `0.11%`) |

> ดูรายงานการปรับจูนและผลการวัดความแม่นยำเทียบกับ Longest-Match แบบละเอียดได้ที่ [`docs/EVALUATION_10K_REPORT.md`](docs/EVALUATION_10K_REPORT.md)

---

## โครงสร้างโปรเจกต์ (Repository Layout)

```text
thai-word-tokenizer/
├── index.html                   # ★ หน้าเว็บ Interactive Showcase (GitHub Pages / Cloudflare Pages / file://)
├── demo/                        # ไฟล์ CSS, UI Visualizer (SVG Lattice X-Ray) และ Packed Lexical Bundle
├── js/tokenizer.js              # Backward-compatible API shim สำหรับผู้ใช้รุ่น v1 (buildThaiDictionary / tokenize)
├── impl/
│   ├── php/                     # 1. Pure PHP 8+ Engine & CLI
│   ├── rust/                    # 2. Pure Rust (std only) Engine, JSON Parser & CLI
│   ├── go/                      # 3. Pure Go (std only) Engine & CLI
│   ├── js/                      # 4. Pure Vanilla JS (Browser UMD + Node CommonJS) Engine & CLI
│   └── python/                  # 5. Pure Python 3 (stdlib only) Engine & CLI
├── data/                        # ชุดข้อมูลเปิด Practical Thai (MIT License) พร้อมเผยแพร่และฝึกสอนเพิ่ม
├── spec/                        # สเปกคณิตศาสตร์กลาง (ALGORITHM_SPEC.md) + ชุดทดสอบกลาง 29 เคส
├── docs/                        # วิทยานิพนธ์ฉบับเต็ม (thesis.pdf), โปสเตอร์วิจัย (ecti_poster.jpg) และรายงาน Benchmark 10K คำ
├── tools/                       # สคริปต์ Pack ข้อมูล, รัน Conformance 5 ภาษา และวัดผล Benchmark 10K คำ
└── .github/workflows/           # CI ทดสอบ 5 ภาษาอัตโนมัติ + Deploy ขึ้น GitHub Pages อัตโนมัติ
```

---

## เริ่มต้นใช้งานอย่างรวดเร็ว (Quickstart)

### 1. ใช้งานบนหน้าเว็บหรือ JavaScript (Browser & Node.js)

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

### 2. ใช้งานผ่าน CLI ทั้ง 5 ภาษา

```bash
# รันชุดทดสอบมาตรฐานกลางและวัดความเร็วครบทั้ง 5 ภาษา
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

## การอ้างอิงงานวิจัย (Citation)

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
  year      = {2015},
  note      = {Advisor: Asst. Prof. Dr. Santitham Prom-on}
}
```
