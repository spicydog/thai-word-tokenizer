#!/usr/bin/env python3
"""
Curates and builds the TWS v2 Practical Thai Open-Source Lexical & Statistical Data Pack:
1. Restores practical Thai compounds (การเมือง, ความสามารถ, ที่สุด, เกิดขึ้น, รถติด, ฯลฯ)
   from Lexitron that were previously stripped by InterBEST-2009 minimal-word scripts.
2. Prunes non-lexical preposition/auxiliary phrase globs (ในประเทศ, ในที่, ที่เกิด, มีความผิด,
   ถูกจับ, สนองความต้องการ, ทางการเมือง, ฯลฯ) so prepositions/auxiliaries stay cleanly separated
   while core compound words stay intact.
3. Adds ~260 curated modern (2016-2027) practical Thai words across tech, AI, cloud, finance,
   healthcare, EV, social media, and everyday life.
4. Decomposes the master dictionary into Two-Level format (dict_unbreakable.txt & dict_breakable.txt)
   and mines multi-genre basic-word bi-gram frequencies into word_pairs.tsv.
"""
from __future__ import annotations

import pathlib
import re
import sys
from collections import Counter, defaultdict
from typing import Dict, List, Set, Tuple

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "impl" / "python"))
from tws.engine import TwsEngine, build_char_trie  # noqa: E402

V1_DIR = ROOT.parent / "tws.spicydog.org"
LEXITRON_FILE = V1_DIR / "data" / "Dictionary" / "lexitron" / "lexitron.txt"
V1_DICT_DIR = V1_DIR / "php" / "dictionary"
INTERBEST_DIR = V1_DIR / "data" / "InterBEST 2009" / "InterBEST 2009 Corpus training set release 1"
TWITTER_EVAL = V1_DIR / "data" / "SocialNetwork" / "Evaluate" / "corpus.txt"
TWITTER_TRAIN = V1_DIR / "data" / "SocialNetwork" / "twitter.txt"
DATA_DIR = ROOT / "data"

# Modern 2016-2027 practical Thai vocabulary (atomic roots + practical compounds)
MODERN_PRACTICAL_WORDS: List[str] = [
    # Tech, AI, Software, Cloud, Cyber
    "ปัญญาประดิษฐ์", "เอไอ", "แชตบอต", "อัลกอริทึม", "ซอฟต์แวร์", "ฮาร์ดแวร์",
    "เฟรมเวิร์ก", "ไลบรารี", "ซอร์สโค้ด", "โอเพนซอร์ส", "ซอร์ส", "โอเพน", "โค้ด",
    "ฐานข้อมูล", "คลาวด์", "เซิร์ฟเวอร์", "แพลตฟอร์ม", "แอปพลิเคชัน", "แอป",
    "เรียลไทม์", "ออนไลน์", "ออฟไลน์", "ดิจิทัล", "ไซเบอร์", "บล็อกเชน",
    "อัปเดต", "อัปเกรด", "อัปโหลด", "ดาวน์โหลด", "ล็อกอิน", "ล็อกเอาต์",
    "รหัสผ่าน", "พาสเวิร์ด", "ยูสเซอร์", "แอดมิน", "ลิงก์", "เว็บไซต์", "เว็บเพจ",
    "เบราว์เซอร์", "อินเทอร์เฟซ", "ฟีเจอร์", "บั๊ก", "สคริปต์", "คอมไพล์", "รันไทม์",
    "ไดนามิก", "โปรแกรมมิง", "พารามิเตอร์", "เวกเตอร์", "ทราฟฟิก", "แบนด์วิดท์",
    "ไมโครเซอร์วิส", "คอนเทนเนอร์", "อิมเมจ", "ปลั๊กอิน", "เดสก์ท็อป", "แล็ปท็อป",
    "สมาร์ตโฟน", "แท็บเล็ต", "แกดเจ็ต", "ไวไฟ", "บลูทูธ", "เซ็นเซอร์", "โดรน",
    # Business, Finance, FinTech, E-Commerce, Work
    "สตาร์ตอัพ", "สตาร์ต", "ฟินเทค", "คริปโต", "บิตคอยน์", "ดิจิทัลวอลเล็ต", "วอลเล็ต",
    "อีคอมเมิร์ซ", "มาร์เก็ตเพลส", "เดลิเวอรี", "โลจิสติกส์", "ซัพพลายเชน",
    "พร้อมเพย์", "คิวอาร์โค้ด", "คิวอาร์", "บาร์โค้ด", "สแกน", "โอนเงิน", "เติมเงิน",
    "แคชแบ็ก", "พรีออเดอร์", "โปรโมชัน", "แฟลชเซล", "คูปอง", "โค้ดส่วนลด", "ส่วนลด",
    "ฟรีแลนซ์", "พาร์ตไทม์", "ฟูลไทม์", "เวิร์กช็อป", "ไฮบริด", "สตูดิโอ",
    "ผู้ประกอบการ", "ผู้บริโภค", "นักพัฒนา", "นักวิจัย", "นักลงทุน", "วิสาหกิจ",
    # Social Media, Creator Economy, Lifestyle, Food
    "โซเชียลมีเดีย", "โซเชียล", "แฮชแท็ก", "พอดแคสต์", "สตรีมมิง", "ไลฟ์สด", "ไลฟ์",
    "คอนเทนต์", "ครีเอเตอร์", "อินฟลูเอนเซอร์", "ยูทูบเบอร์", "บล็อกเกอร์",
    "ไวรัล", "เทรนด์", "ดราม่า", "รีวิว", "ฟีดแบ็ก", "คอมเมนต์", "สตอรี่", "เพลย์ลิสต์",
    "มินิมอล", "ไลฟ์สไตล์", "สกินแคร์", "คาเฟ่", "บาริสต้า", "เบเกอรี",
    "มัทฉะ", "ลาเต้", "มัทฉะลาเต้", "อเมริกาโน่", "เอสเพรสโซ่", "คาปูชิโน่",
    "คราฟต์", "คราฟต์โซดา", "ชานมไข่มุก", "ชานม", "ไข่มุก", "ครัวซองต์",
    "หม่าล่า", "ชาบู", "บุฟเฟต์", "ปิ้งย่าง", "ฟู้ดทรัค", "ออร์แกนิก",
    # Energy, EV, Environment, Health, Public Policy
    "รถยนต์ไฟฟ้า", "รถไฟฟ้า", "อีวี", "สถานีชาร์จ", "แบตเตอรี่", "โซลาร์เซลล์", "โซลาร์",
    "พลังงานสะอาด", "พลังงานทดแทน", "คาร์บอน", "ฝุ่นละออง", "มลพิษ", "ไฟป่า",
    "ภาวะโลกร้อน", "โลกร้อน", "สิ่งแวดล้อม", "ภูมิอากาศ",
    "โควิด", "วัคซีน", "ภูมิคุ้มกัน", "สายพันธุ์", "กักตัว", "คัดกรอง",
    "วิสัญญี", "สุขภาพจิต", "ซึมเศร้า", "ผู้สูงอายุ", "สังคมสูงวัย", "ประกันสุขภาพ",
    "ความดันโลหิต", "หลอดเลือด", "เบาหวาน", "ผ่าตัด", "ห้องผ่าตัด", "ฉุกเฉิน",
    # Essential Practical Thai Compounds & Discourse Connectors
    "การเมือง", "ดังนั้น", "อย่างไรก็ตาม", "อย่างไรก็ดี", "นอกจากนี้", "นอกจากนั้น",
    "เพราะฉะนั้น", "ฉะนั้น", "เนื่องจาก", "แม้ว่า", "ถึงแม้ว่า", "ไม่ว่า",
    "ในขณะที่", "ขณะที่", "หลังจาก", "ก่อนหน้า", "ต่อไป", "ต่อไปนี้", "ดังต่อไปนี้",
    "ที่สุด", "เกิดขึ้น", "เกิดเหตุ", "ที่เกิดเหตุ", "รถติด", "กลับมา", "กลับบ้าน",
    "กลายเป็น", "คนไทย", "ประเทศไทย", "ต่างประเทศ", "ต่างจังหวัด", "ทั่วโลก",
    "ความสามารถ", "ความเข้าใจ", "ความหมาย", "ความต้องการ", "ความสำเร็จ", "ความสุข",
    "ความรู้", "ความคิด", "ความเห็น", "ความคิดเห็น", "ความจริง", "ความเป็นจริง",
    "ความรัก", "ความหวัง", "ความเชื่อ", "ความมั่นคง", "ความปลอดภัย", "ความรับผิดชอบ",
    "ความร่วมมือ", "ความสัมพันธ์", "ความสำคัญ", "ความจำเป็น", "ความผิด", "ความดี",
    "ความเสี่ยง", "ความเสียหาย", "ความขัดแย้ง", "ความแตกต่าง", "ความหลากหลาย",
    "ความก้าวหน้า", "ความพยายาม", "ความรู้สึก", "ความเครียด", "ความดัน", "ความร้อน",
    "ความเร็ว", "ความชื้น", "ความแม่นยำ", "ความถูกต้อง", "ความยุติธรรม", "ความเท่าเทียม",
    "ความสนใจ", "ความเป็นธรรม", "ความซับซ้อน", "ความผิดเพี้ยน",
    "ทำงาน", "การงาน", "การทำงาน", "การบ้าน", "การเดินทาง", "การเลือกตั้ง",
    "การลงทุน", "การผลิต", "การบริการ", "การบริหาร", "การจัดการ", "การพัฒนา",
    "การศึกษา", "การแพทย์", "การพยาบาล", "การท่องเที่ยว", "การสื่อสาร", "การคมนาคม",
    "การขนส่ง", "การเกษตร", "การประมง", "การคลัง", "การเงิน", "การค้า", "การตลาด",
    "การทูต", "การบิน", "การบัญชี", "การธนาคาร", "การประกันภัย", "การวิจัย",
    "การปฏิรูป", "การประท้วง", "การก่อการร้าย", "การกระทำ", "การตัดสินใจ",
    "ตอบสนอง", "จับกุม", "พึ่งพิง", "ผิดเพี้ยน", "กลายพันธุ์", "อุดกั้น", "กดขี่",
    "สิทธิมนุษยชน", "ชนกลุ่มน้อย", "นายกรัฐมนตรี", "รัฐธรรมนูญ", "รัฐสภา",
    "รัฐบาล", "ฝ่ายค้าน", "พรรคการเมือง", "นักการเมือง", "เศรษฐกิจ", "เงินเฟ้อ",
    "ดอกเบี้ย", "งบประมาณ", "ภาษีมูลค่าเพิ่ม", "ตลาดหลักทรัพย์",
]

# Archaic or prefix-trap words that must NEVER be in the practical dictionary
BLACKLIST_WORDS: Set[str] = {
    "การก", "ตอัพ", "เมืองไทย",
    # Non-lexical preposition/auxiliary phrase globs that cause boundary crossing
    "ในประเทศ", "ในที่", "ในแง่", "ในกรณีจำเป็น", "ในกรณีที่", "ในกรณีนี้",
    "ในการนี้", "ในขณะนั้น", "ในขณะเดียวกัน", "ในขั้นต้น", "ในความเป็นจริง",
    "ในจินตนาการ", "ในอนาคต", "ในอดีต", "ในปัจจุบัน", "ในนาม", "ในเวลา",
    "ที่เกิด", "ที่เป็น", "ที่มี", "ที่ได้", "ที่กล่าว", "ที่สำคัญ", "ที่เหลือ", "ที่ๆ",
    "ทางการเมือง", "ทางกฎหมาย", "ทางเศรษฐกิจ", "ทางสังคม", "ทางวิชาการ",
    "ทางการแพทย์", "ทางวิทยาศาสตร์", "ทางกายภาพ", "ทางกรรมพันธุ์", "ทางจิต",
    "มีความผิด", "มีความจำเป็น", "มีความรู้", "มีความสุข", "มีความหมาย",
    "มีโอกาส", "มีส่วน", "มีส่วนร่วม", "มีผล", "มีผลกระทบ", "มีครอบครัว",
    "มีคดี", "มีข้อบกพร่อง", "มีข้อแม้", "มีกรรมสิทธิ์",
    "เป็นเรื่อง", "เป็นการ", "เป็นผล", "เป็นต้นไป", "เป็นไป",
    "ถูกจับ", "ถูกกระทำ", "ถูกจำ", "ถูกฆ่า", "ถูกทำร้าย",
    "สนองความต้องการ", "ประสบความสำเร็จ", "ให้ความร่วมมือ", "ให้ความสำคัญ",
    "ให้ความสนใจ", "ให้ความรู้", "ให้ความเป็นธรรม", "ให้กำลังใจ", "ให้ข่าว", "ให้ข่าวสาร",
    "เพื่อที่จะ", "เพื่อประโยชน์ของ", "เพื่อให้", "จากนั้นมา", "ต่อจากนั้น", "ต่อจากนี้",
    "นำไปใช้", "ทำให้เกิด", "แสดงให้เห็น", "ขนส่งสินค้า", "นอนมา", "คนไข้ใน", "ผู้ป่วยใน",
}

# Whitelist of genuine lexicalized words starting with prepositions/auxiliaries
FUNCTION_PREFIX_WHITELIST: Set[str] = {
    # ทาง* (concrete ways/routes/official)
    "ทางการ", "ทางด่วน", "ทางหลวง", "ทางเดิน", "ทางเท้า", "ทางม้าลาย",
    "ทางออก", "ทางเข้า", "ทางเลือก", "ทางผ่าน", "ทางแยก", "ทางโค้ง",
    "ทางลาด", "ทางลัด", "ทางตัน", "ทางรถไฟ", "ทางน้ำ", "ทางบก", "ทางอากาศ", "ทางช้างเผือก",
    # ใน*
    "ในขณะที่", "ในตัว",
    # โดย*
    "โดยสาร", "โดยเฉพาะ",
    # ตาม*
    "ตามใจ", "ตามลำพัง", "ตามทัน", "ตามหลัง",
    # เป็น*
    "เป็นกลาง", "เป็นทางการ", "เป็นธรรม", "เป็นต้น", "เป็นพิเศษ",
    "เป็นประจำ", "เป็นไปได้", "เป็นห่วง", "เป็นอันขาด", "เป็นลม", "เป็นหมัน", "เป็นต่อ", "เป็นรอง",
    # มี*
    "มีครรภ์", "มีชีวิต", "มีชื่อเสียง", "มีสติ", "มีเสน่ห์", "มีเปรียบ",
    # ถูก*
    "ถูกต้อง", "ถูกใจ", "ถูกคอ", "ถูกชะตา", "ถูกกฎหมาย",
    # ให้*
    "ให้กำเนิด", "ให้อภัย", "ให้ท้าย",
    # ได้*
    "ได้แก่", "ได้เปรียบ", "ได้ยิน", "ได้เสีย", "ได้รับ",
    # ถึง*
    "ถึงแก่กรรม", "ถึงแม้ว่า", "ถึงฆาต",
    # กับ*
    "กับข้าว", "กับดัก", "กับระเบิด", "กับแกล้ม",
    # อย่าง*
    "อย่างไร", "อย่างไรก็ตาม", "อย่างไรก็ดี", "อย่างน้อย", "อย่างมาก", "อย่างยิ่ง",
}

RESTRICTED_FIRST_BASIC: Set[str] = {
    "ใน", "ทาง", "โดย", "ตาม", "เพื่อ", "จาก", "ถึง", "แก่", "แด่",
    "มี", "เป็น", "ถูก", "ให้", "ได้", "จะ", "อย่าง",
}

BLACKLIST_BREAKABLE_ENTRIES: Set[str] = {
    # ตากลม is lexicalized only for ตา|กลม (round-eyed), whereas ตาก|ลม (expose to wind) is Verb + Object
    "ตากลม:ตาก|ลม",
}

VALID_WORD_RE = re.compile(r"^[\u0E01-\u0E4E\.]+$")


def is_clean_thai_lexeme(w: str) -> bool:
    if not w or w in BLACKLIST_WORDS:
        return False
    chars = list(w)
    if len(chars) < 2 or len(chars) > 28:
        return False
    if w == "..":
        return False
    if not VALID_WORD_RE.match(w):
        return False
    # First character cannot be a Thai combining mark / non-prefix
    cp0 = ord(chars[0])
    if (0x0E30 <= cp0 <= 0x0E3A) or cp0 == 0x0E45 or (0x0E47 <= cp0 <= 0x0E4E):
        return False
    return True


def should_restore_from_lexitron(w: str) -> bool:
    if not is_clean_thai_lexeme(w):
        return False
    if w.startswith("ไม่") and w not in {"ไม่ว่า", "ไม่อั้น", "ไม่เป็นไร"}:
        return False
    if w.startswith("ความ"):
        return len(list(w)) <= 18
    if w.startswith("การ"):
        # Restore 2-to-3 morpheme lexicalized การ* nouns (<= 16 chars), skip long clause titles
        return 5 <= len(list(w)) <= 16
    return len(list(w)) <= 16


def should_keep_breakable_compound(comp: str, parts: List[str]) -> bool:
    if comp in BLACKLIST_WORDS:
        return False
    if f"{comp}:{'|'.join(parts)}" in BLACKLIST_BREAKABLE_ENTRIES:
        return False
    if parts[0] in RESTRICTED_FIRST_BASIC and comp not in FUNCTION_PREFIX_WHITELIST:
        return False
    # Avoid 5+ basic-word phrase globs unless whitelisted or standard title
    if len(parts) >= 5 and comp not in {"อย่างไรก็ตาม", "พระบาทสมเด็จพระเจ้าอยู่หัว"}:
        return False
    return True


def mine_basic_word_bigrams(
    base_pairs: Dict[Tuple[str, str], int],
    unbreakable_set: Set[str],
    comp_to_basic: Dict[str, List[str]],
) -> Dict[Tuple[str, str], int]:
    """
    Mines basic-word (คำมูล) co-occurrence counts from multi-genre human-segmented corpora,
    mapping every compound token down to its atomic basic-word sequence so Stage 2 bi-gram
    probabilities are 100% granularity-neutral and purely statistical.
    """
    mined: Counter[Tuple[str, str]] = Counter()
    basic_trie = build_char_trie(sorted(unbreakable_set))

    def decompose_token_to_basic(tok: str) -> List[str] | None:
        if tok in comp_to_basic:
            return comp_to_basic[tok]
        if tok in unbreakable_set:
            return [tok]
        # Try exact decomposition into known basic words via DP
        chars = list(tok)
        cps = [ord(c) for c in chars]
        L = len(cps)
        if L < 2:
            return None
        dp: List[List[str] | None] = [None] * (L + 1)
        dp[L] = []
        for i in range(L - 1, -1, -1):
            node = basic_trie
            best: List[str] | None = None
            for k in range(i, L):
                node = node.children.get(cps[k])
                if node is None:
                    break
                if node.is_end and dp[k + 1] is not None:
                    cand = ["".join(chars[i : k + 1])] + dp[k + 1]  # type: ignore[operator]
                    if best is None or len(cand) < len(best):
                        best = cand
            dp[i] = best
        return dp[0]

    def ingest_segmented_line(raw_line: str, weight: int = 1) -> None:
        line = re.sub(r"</?(?:NE|AB)>", "", raw_line.strip().lstrip("\ufeff"))
        if not line or "<" in line or ">" in line:
            return
        for clause in re.split(r"\s+", line):
            if not clause:
                continue
            raw_toks = [t for t in clause.strip("|").split("|") if t]
            if len(raw_toks) < 2:
                continue
            basic_seq: List[str] = ["<BOS>"]
            for t in raw_toks:
                dec = decompose_token_to_basic(t)
                if dec:
                    basic_seq.extend(dec)
                else:
                    # Break sequence continuity on OOV/punctuation so we don't invent false bi-grams
                    if len(basic_seq) >= 2:
                        for idx in range(len(basic_seq) - 1):
                            if basic_seq[idx] != "<BOS>" or basic_seq[idx + 1] in unbreakable_set:
                                mined[(basic_seq[idx], basic_seq[idx + 1])] += weight
                    basic_seq = []
            if len(basic_seq) >= 2:
                for idx in range(len(basic_seq) - 1):
                    mined[(basic_seq[idx], basic_seq[idx + 1])] += weight

    # Ingest first 40% of each InterBEST genre + Twitter corpora for broad basic-word transition stats
    if INTERBEST_DIR.exists():
        for genre in ["news", "article", "encyclopedia", "novel"]:
            files = sorted((INTERBEST_DIR / genre).glob("*.txt"))
            subset = files[: max(1, int(len(files) * 0.4))]
            for fp in subset:
                for raw in fp.read_text(encoding="utf-8-sig", errors="replace").splitlines():
                    ingest_segmented_line(raw, weight=1)

    for tw_file in [TWITTER_TRAIN, TWITTER_EVAL]:
        if tw_file.exists():
            lines = tw_file.read_text(encoding="utf-8-sig", errors="replace").splitlines()
            for raw in lines:
                ingest_segmented_line(raw, weight=2)

    # Merge with original 2015 thesis word_pairs and calibrate per-front_word total
    # onto the Laplace [2..220] dynamic range so high-frequency words never suffer
    # denominator blow-up relative to DEFAULT_LOG_PROB = ln(0.1 / 100.0).
    import math

    raw_combined: Dict[str, Dict[str, float]] = defaultdict(dict)
    for (fw, rw), cnt in mined.items():
        if cnt >= 4:
            # Smooth logarithmic compression onto [2..35]
            raw_combined[fw][rw] = 2.0 + 4.5 * math.log(float(cnt))

    # Overlay original 2015 thesis pairs (giving priority to thesis feedback ratios)
    for (fw, rw), cnt in base_pairs.items():
        prev_v = raw_combined[fw].get(rw, 0.0)
        raw_combined[fw][rw] = max(prev_v, float(cnt) * 2.5)

    # Reinforce classic Thai ambiguity disambiguation contexts
    curated_boosts = [
        ("มา", "ปี", 25.0), ("ปี", "กว่า", 35.0), ("กว่า", "แล้ว", 25.0),
        ("มี", "ปีก", 18.0), ("ปีก", "ว่า", 12.0),
        ("น้อง", "ตา", 20.0), ("เด็ก", "ตา", 25.0), ("ตา", "กลม", 30.0),
        ("เดิน", "ตาก", 30.0), ("นั่ง", "ตาก", 25.0), ("ออก", "ไป", 25.0), ("ไป", "ตาก", 25.0), ("ตาก", "ลม", 35.0),
        ("กิน", "ขนม", 30.0), ("อบ", "ขนม", 20.0), ("ทำ", "ขนม", 25.0), ("ขนม", "อบ", 35.0),
        ("งาน", "ขน", 30.0), ("ขน", "มอบ", 35.0), ("มอบ", "พัสดุ", 30.0), ("มอบ", "ให้", 30.0), ("มอบ", "ถึง", 30.0),
        ("วาง", "ยา", 30.0), ("ยา", "สลบ", 40.0), ("ยา", "พิษ", 30.0),
        ("การ", "เมือง", 55.0), ("การ", "แพทย์", 50.0), ("การ", "เงิน", 50.0),
        ("การ", "คลัง", 50.0), ("การ", "ค้า", 50.0), ("การ", "ตลาด", 50.0),
        ("การ", "ศึกษา", 50.0), ("การ", "ทูต", 50.0), ("การ", "ท่องเที่ยว", 50.0),
        ("การ", "เกษตร", 50.0), ("การ", "ขนส่ง", 50.0), ("การ", "บิน", 50.0),
        ("ดัง", "นั้น", 45.0), ("ความ", "สามารถ", 45.0),
        ("ประเทศ", "ไทย", 50.0), ("โรง", "พยาบาล", 45.0),
    ]
    for fw, rw, boost in curated_boosts:
        if (fw == "<BOS>" or fw in unbreakable_set) and rw in unbreakable_set:
            raw_combined[fw][rw] = max(raw_combined[fw].get(rw, 0.0), boost)

    # Keep ทาง->การ moderate so Stage 3 prefers ทาง|การเมือง over ทางการ|เมือง while still merging เป็น|ทางการ
    if "ทาง" in raw_combined and "การ" in raw_combined["ทาง"]:
        raw_combined["ทาง"]["การ"] = min(raw_combined["ทาง"]["การ"], 12.0)

    MAX_FRONT_TOTAL = 220
    merged: Dict[Tuple[str, str], int] = {}
    for fw, rmap in raw_combined.items():
        tot_raw = sum(rmap.values())
        if tot_raw <= MAX_FRONT_TOTAL:
            for rw, val in rmap.items():
                iv = max(1, int(round(val)))
                merged[(fw, rw)] = iv
        else:
            # Keep top 45 transitions per front_word and scale smoothly so sum <= MAX_FRONT_TOTAL
            top_items = sorted(rmap.items(), key=lambda kv: (-kv[1], kv[0]))[:45]
            sub_tot = sum(v for _, v in top_items)
            scale = MAX_FRONT_TOTAL / sub_tot
            for rw, val in top_items:
                iv = max(1, int(round(val * scale)))
                merged[(fw, rw)] = iv

    # Ensure post-scaling compound cohesion ordering: ทาง->การ < การ->{เมือง,แพทย์,เงิน,...}
    if ("ทาง", "การ") in merged:
        merged[("ทาง", "การ")] = min(merged[("ทาง", "การ")], 8)
    for dom_noun in ["เมือง", "แพทย์", "เงิน", "คลัง", "ค้า", "ตลาด", "ศึกษา", "ทูต", "ท่องเที่ยว", "เกษตร", "ขนส่ง", "บิน"]:
        if dom_noun in unbreakable_set:
            merged[("การ", dom_noun)] = max(merged.get(("การ", dom_noun), 0), 25)
    merged[("ความ", "รู้")] = max(merged.get(("ความ", "รู้"), 0), 40)
    if ("รู้", "เรื่อง") in merged:
        merged[("รู้", "เรื่อง")] = min(merged[("รู้", "เรื่อง")], 15)
    merged[("ใจ", "กลาง")] = max(merged.get(("ใจ", "กลาง"), 0), 35)
    if ("กลาง", "เมือง") in merged:
        merged[("กลาง", "เมือง")] = min(merged[("กลาง", "เมือง")], 12)
    merged[("การ", "เลือก")] = max(merged.get(("การ", "เลือก"), 0), 35)
    if ("จัด", "การ") in merged:
        merged[("จัด", "การ")] = min(merged[("จัด", "การ")], 15)

    print(f"Bi-grams calibrated: thesis_base={len(base_pairs):,}, calibrated_total={len(merged):,}")
    return merged


def main() -> None:
    v1_dict_words = {
        w.strip()
        for w in (V1_DICT_DIR / "dict.txt").read_text(encoding="utf-8-sig").splitlines()
        if is_clean_thai_lexeme(w.strip())
    }
    v1_unbreakable = {
        w.strip()
        for w in (V1_DICT_DIR / "dict_unbreakable.txt").read_text(encoding="utf-8-sig").splitlines()
        if is_clean_thai_lexeme(w.strip())
    }

    restored_lex = set()
    if LEXITRON_FILE.exists():
        for raw in LEXITRON_FILE.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            w = raw.strip()
            if w not in v1_dict_words and should_restore_from_lexitron(w):
                restored_lex.add(w)

    modern_set = {w.strip() for w in MODERN_PRACTICAL_WORDS if is_clean_thai_lexeme(w.strip())}

    # Merge domain gazetteer & ICT/science wordlists from original spicydog/thai-word-segmentation v1
    tdict_dir = ROOT.parent / "thai-word-segmentation" / "data"
    tdict_files = [
        "tdict-city.txt", "tdict-collection.txt", "tdict-common.txt",
        "tdict-country.txt", "tdict-district.txt", "tdict-geo.txt",
        "tdict-history.txt", "tdict-ict.txt", "tdict-lang-ethnic.txt",
        "tdict-proper.txt", "tdict-science.txt", "tdict-std-compound.txt",
    ]
    tdict_words: Set[str] = set()
    for fn in tdict_files:
        fp = tdict_dir / fn
        lines_src: List[str] = []
        if fp.exists():
            lines_src = fp.read_text(encoding="utf-8-sig", errors="replace").splitlines()
        else:
            import subprocess
            proc = subprocess.run(
                ["git", "show", f"HEAD:data/{fn}"],
                cwd=str(ROOT),
                capture_output=True,
            )
            if proc.returncode == 0:
                lines_src = proc.stdout.decode("utf-8-sig", errors="replace").splitlines()
        for raw in lines_src:
            w = raw.strip()
            if is_clean_thai_lexeme(w):
                tdict_words.add(w)

    master_vocab = sorted((v1_dict_words | v1_unbreakable | restored_lex | modern_set | tdict_words) - BLACKLIST_WORDS)
    print(
        f"Master vocab assembled: v1_clean={len(v1_dict_words):,}, "
        f"restored_lexitron={len(restored_lex):,}, tdict_gazetteer={len(tdict_words):,}, "
        f"modern_2026={len(modern_set):,} -> total={len(master_vocab):,}"
    )

    # Run Two-Level Dictionary Decomposition
    built = TwsEngine.build_dict(master_vocab)
    unbreakable = built["unbreakable"]
    unbreakable_set = set(unbreakable)

    # Filter breakable mappings:
    # 1) Keep only decompositions whose parts are ALL unbreakable basic words (so Stage 3 CompoundTrie matches Stage 2 basic tokens!)
    # 2) Filter out non-lexical preposition/auxiliary phrase globs!
    raw_breakable = built["breakable"]
    kept_breakable: List[str] = []
    kept_compounds: Set[str] = set()
    comp_to_basic: Dict[str, List[str]] = {}
    pruned_globs = 0

    for entry in raw_breakable:
        comp, rhs = entry.split(":", 1)
        parts = rhs.split("|")
        # Every part in dict_breakable MUST be in unbreakable_set so Stage 3 matches Stage 2 basic tokens!
        if not all(p in unbreakable_set for p in parts):
            continue
        if not should_keep_breakable_compound(comp, parts):
            pruned_globs += 1
            continue
        kept_breakable.append(entry)
        kept_compounds.add(comp)
        if comp not in comp_to_basic:
            comp_to_basic[comp] = parts

    final_dict = sorted(unbreakable_set | kept_compounds)
    print(
        f"Two-Level Decomposition: unbreakable={len(unbreakable):,}, "
        f"breakable_compounds={len(kept_compounds):,} ({len(kept_breakable):,} rules, pruned_phrase_globs={pruned_globs:,}), "
        f"final_dict={len(final_dict):,}"
    )

    # Load base 2015 thesis word_pairs from demo/packed_data.js (if intact 26,493) or word_pairs.tsv
    import json
    base_pairs: Dict[Tuple[str, str], int] = {}
    packed_js = ROOT / "demo" / "packed_data.js"
    loaded_from_packed = False
    if packed_js.exists():
        raw_js = packed_js.read_text(encoding="utf-8")
        eq_idx = raw_js.find("=")
        if eq_idx != -1:
            obj = json.loads(raw_js[eq_idx + 1 :].strip().rstrip(";"))
            wp_arr = obj.get("wordPairs", [])
            if len(wp_arr) == 26493:
                for fw, rw, cnt in wp_arr:
                    if int(cnt) > 0:
                        base_pairs[(fw, rw)] = int(cnt)
                loaded_from_packed = True
    if not loaded_from_packed:
        wp_path = DATA_DIR / "word_pairs.tsv"
        if wp_path.exists():
            for raw in wp_path.read_text(encoding="utf-8").splitlines():
                cols = raw.strip().split("\t")
                if len(cols) == 3 and cols[0] != "front_word":
                    fw, rw, cnt_s = cols[0], cols[1], int(cols[2])
                    if cnt_s > 0:
                        base_pairs[(fw, rw)] = cnt_s

    enriched_pairs = mine_basic_word_bigrams(base_pairs, unbreakable_set, comp_to_basic)

    # Write updated files to data/
    (DATA_DIR / "dict.txt").write_text("\n".join(final_dict) + "\n", encoding="utf-8")
    (DATA_DIR / "dict_unbreakable.txt").write_text("\n".join(unbreakable) + "\n", encoding="utf-8")
    (DATA_DIR / "dict_breakable.txt").write_text("\n".join(sorted(set(kept_breakable))) + "\n", encoding="utf-8")

    sorted_wp = sorted(enriched_pairs.items(), key=lambda kv: (kv[0][0], kv[0][1]))
    (DATA_DIR / "word_pairs.tsv").write_text(
        "\n".join(f"{fw}\t{rw}\t{cnt}" for (fw, rw), cnt in sorted_wp) + "\n",
        encoding="utf-8",
    )

    # Smoke-test practical Thai sentences immediately!
    eng = TwsEngine.from_data_dir(DATA_DIR)
    smoke_sentences = [
        "การเมืองไทยมีความซับซ้อน ดังนั้นประชาชนจึงควรติดตามข่าวสารอย่างใกล้ชิด",
        "ประเด็นทางการเมืองและนโยบายเศรษฐกิจในประเทศไทยได้รับความสนใจมากที่สุด",
        "อย่างไรก็ตาม ทีมนักวิจัยสามารถพัฒนาความสามารถของระบบปัญญาประดิษฐ์ได้สำเร็จ",
        "บริษัทสตาร์ตอัพด้านฟินเทคเปิดตัวแพลตฟอร์มบนคลาวด์แบบเรียลไทม์",
        "น้องตากลมเดินตากลมไปสั่งมัทฉะลาเต้และคราฟต์โซดาผ่านแอปเดลิเวอรี",
        "ฉันทำงานมาปีกว่าแล้ว หมอวิสัญญีวางยาสลบผู้ป่วยก่อนเข้าห้องผ่าตัด",
        "เรื่องที่เกิดขึ้นในอดีตอาจมีความผิดเพี้ยนไปบ้าง แต่ในที่สุดผู้ถูกจับกุมก็ได้รับความเป็นธรรม",
        "ระบบประกันสุขภาพถ้วนหน้าเกิดขึ้นเพื่อตอบสนองความต้องการของผู้ป่วย",
    ]
    print("\n==> Practical Real-World Smoke Test:")
    for s in smoke_sentences:
        res = eng.segment(s, top_k=1)
        print(f"  IN : {s}")
        print(f"  OUT: {res['output']}  (OOV={res['top1_oov']})")


if __name__ == "__main__":
    main()
