# Open Lexical Data & Practical Thai Segmentation Standard (`data/`)

The `data/` directory contains the **TWS v2.0** two-level Thai lexicon, calibrated Bi-Gram co-occurrence statistics, sample training corpus, and a modern **10,601-word** open evaluation benchmark — all distributed under the **MIT License**.

---

## 1. Distributable Data Files

| File | Entries | Description |
| :--- | :---: | :--- |
| [`dict.txt`](dict.txt) | `42,621` words | Unified practical Thai master dictionary (merging the KMUTT thesis lexicon, restored Lexitron compounds, specialized `tdict` gazetteers, and modern 2016–2027 digital terms). |
| [`dict_unbreakable.txt`](dict_unbreakable.txt) | `16,185` words | **Level 1 Lexicon (Atomic Basic Words)** used to build the Stage 1 character-position DAG and Stage 2 Viterbi lattice. |
| [`dict_breakable.txt`](dict_breakable.txt) | `26,688` rules (`26,436` compounds) | **Level 2 Lexicon (Compound Decomposition Rules)** formatted as `compound:basic1\|basic2\|...` for Stage 3 contextual merging. |
| [`word_pairs.tsv`](word_pairs.tsv) | `45,494` pairs | Adjacent basic-word Bi-Gram counts (`front_word \t rear_word \t count`), Laplace-calibrated (`front_total <= 220`) across news, articles, encyclopedia, fiction, and social media. |
| [`sample_corpus.txt`](sample_corpus.txt) | `40` sentences | Pipe-delimited (`\|`) sample sentences across 8 genres for quick `--eval-file` checks and interactive browser training. |
| [`practical_benchmark_10k.tsv`](practical_benchmark_10k.tsv) | `483` sentences (`10,601` gold words) | Original MIT-licensed practical Thai evaluation suite (`domain \t gold_segmented_sentence`) covering 8 modern domains. |

---

## 2. Practical Thai Guideline vs. InterBEST-2009 Sub-Morphemic Splitting

Legacy academic benchmarks (such as InterBEST 2009) frequently split lexicalized Thai words into minimal sub-morphemes (`การ|เมือง`, `ดัง|นั้น`, `ความ|สามารถ`, `โรง|พยาบาล`), which creates noisy tokens for downstream search, RAG/LLM chunking, analytics, and TTS applications.

**TWS v2.0** applies three pragmatic guidelines to its two-level lexicon:

1. **Preserve Lexicalized Compounds & Connectors as Single `compound_tokens`:**
   - Established `การ...` / `ความ...` nouns: `การเมือง`, `การแพทย์`, `การเงิน`, `การศึกษา`, `ความสามารถ`, `ความเข้าใจ`, `ความต้องการ`, `ความสำเร็จ`.
   - Fixed discourse connectors and modifiers: `ดังนั้น`, `อย่างไรก็ตาม`, `นอกจากนี้`, `เพราะฉะนั้น`, `เนื่องจาก`, `ขณะที่`, `ที่สุด`.
   - Everyday and modern terms (2016–2027): `ประเทศไทย`, `โรงพยาบาล`, `มหาวิทยาลัย`, `ปัญญาประดิษฐ์`, `สตาร์ตอัพ`, `ฟินเทค`, `แพลตฟอร์ม`, `คลาวด์`, `เรียลไทม์`, `รถยนต์ไฟฟ้า`, `โซลาร์เซลล์`, `พอดแคสต์`, `อินฟลูเอนเซอร์`, `มัทฉะลาเต้`, `คราฟต์โซดา`.
2. **Keep Prepositions & Auxiliary Verbs Cleanly Separated:**
   - Removes non-lexical preposition/auxiliary globs from `dict_breakable.txt` so boundaries remain consistent:
     - `ประเด็น|ทาง|การเมือง` *(not `ทางการเมือง` or `ทางการ|เมือง`)*
     - `ใน|ประเทศไทย` *(not `ในประเทศ|ไทย`)*
     - `ใน|ที่สุด` *(not `ในที่|สุด`)*
     - `เรื่อง|ที่|เกิดขึ้น` *(not `เรื่อง|ที่เกิด|ขึ้น`)*
     - `ผู้|ถูก|จับกุม` *(not `ผู้|ถูกจับ|กุม`)*
3. **Disambiguate Adjacent Homographs by Context:**
   - Keeps `ตากลม:ตา|กลม` ("round eyes") while leaving `ตาก|ลม` ("standing in the breeze") unmerged, allowing `น้องตากลมเดินตากลม` to segment cleanly as `น้อง|ตากลม|เดิน|ตาก|ลม`.
   - Always emits **`basic_tokens`** alongside **`compound_tokens`** in a single pass so downstream consumers needing finer morpheme granularity can read `basic_tokens` directly without re-segmenting.

---

## 3. Rebuilding & Packing the Browser Bundle

Whenever you edit dictionary files, `word_pairs.tsv`, or `sample_corpus.txt`, run:

```bash
python3 tools/pack_data.py
```

This normalizes, deduplicates, and UTF-8 sorts all files in `data/`, regenerates `demo/packed_data.js` (`~1.48 MiB`), and keeps all 5 language implementations and the static web demo synchronized. Re-run `python3 tools/run_conformance.py` afterward to verify 5-language parity.
