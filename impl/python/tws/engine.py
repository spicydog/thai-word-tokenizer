"""TWS v2 Core Engine — Pure Python 3 Standard Library Reference Implementation."""
from __future__ import annotations

import math
import pathlib
from dataclasses import dataclass
from typing import Dict, List, Optional, Set, Tuple

DEFAULT_LOG_PROB = -6_907_755
WORD_BOUNDARY_PENALTY = -250_000
OOV_PENALTY = -20_000_000
OOV_CHAR_PENALTY = -500_000


def is_whitespace(cp: int) -> bool:
    return cp in (0x20, 0x09, 0x0A, 0x0D)


def is_thai_char(cp: int) -> bool:
    return 0x0E01 <= cp <= 0x0E5B


def is_non_prefix(cp: int) -> bool:
    return (0x0E30 <= cp <= 0x0E3A) or cp == 0x0E45 or (0x0E47 <= cp <= 0x0E4E)


def is_leading_thai_vowel(cp: int) -> bool:
    return 0x0E40 <= cp <= 0x0E44


def is_ascii_digit(cp: int) -> bool:
    return 0x30 <= cp <= 0x39


def is_thai_digit(cp: int) -> bool:
    return 0x0E50 <= cp <= 0x0E59


def is_ascii_alpha(cp: int) -> bool:
    return (0x41 <= cp <= 0x5A) or (0x61 <= cp <= 0x7A)


def ascii_lower(cp: int) -> int:
    return (cp + 32) if (0x41 <= cp <= 0x5A) else cp


def is_valid_boundary(cps: List[int], pos: int) -> bool:
    n = len(cps)
    if pos == 0 or pos == n:
        return True
    if is_non_prefix(cps[pos]):
        return False
    if is_leading_thai_vowel(cps[pos - 1]):
        return False
    if pos + 1 < n and is_thai_char(cps[pos]) and cps[pos + 1] == 0x0E4C:
        return False
    return True


def starts_with_url(cps: List[int], i: int) -> bool:
    rem = len(cps) - i
    if rem >= 7 and [ascii_lower(cps[i + k]) for k in range(7)] == [104, 116, 116, 112, 58, 47, 47]:
        return True
    if rem >= 8 and [ascii_lower(cps[i + k]) for k in range(8)] == [104, 116, 116, 112, 115, 58, 47, 47]:
        return True
    if rem >= 4 and [ascii_lower(cps[i + k]) for k in range(4)] == [119, 119, 119, 46]:
        return True
    return False


class CharTrieNode:
    __slots__ = ("children", "is_end")

    def __init__(self) -> None:
        self.children: Dict[int, CharTrieNode] = {}
        self.is_end: bool = False


class CompoundTrieNode:
    __slots__ = ("children", "compound")

    def __init__(self) -> None:
        self.children: Dict[str, CompoundTrieNode] = {}
        self.compound: Optional[str] = None


def build_char_trie(words: List[str]) -> CharTrieNode:
    root = CharTrieNode()
    for w in words:
        if not w:
            continue
        node = root
        for ch in w:
            cp = ord(ch)
            nxt = node.children.get(cp)
            if nxt is None:
                nxt = CharTrieNode()
                node.children[cp] = nxt
            node = nxt
        node.is_end = True
    return root


def build_compound_trie(
    breakable_lines: List[str],
    removed_set: Optional[Set[str]] = None,
) -> Tuple[CompoundTrieNode, Dict[str, List[str]]]:
    root = CompoundTrieNode()
    reverse_map: Dict[str, List[str]] = {}
    for line in sorted(breakable_lines):
        if ":" not in line:
            continue
        comp, rhs = line.split(":", 1)
        if not comp or (removed_set and comp in removed_set):
            continue
        parts = [p for p in rhs.split("|") if p]
        if len(parts) < 2:
            continue
        if removed_set and any(p in removed_set for p in parts):
            continue
        node = root
        for part in parts:
            nxt = node.children.get(part)
            if nxt is None:
                nxt = CompoundTrieNode()
                node.children[part] = nxt
            node = nxt
        if node.compound is None:
            node.compound = comp
        if comp not in reverse_map:
            reverse_map[comp] = parts
    return root, reverse_map


@dataclass
class PathCand:
    tokens: List[str]
    joined: str
    score: int
    oov_count: int


def cand_sort_key(c: PathCand) -> Tuple[int, int, str]:
    return (c.oov_count, -c.score, c.joined)


@dataclass
class LatticeEdge:
    start: int
    end: int
    word: str
    is_oov: bool
    paths: List[PathCand]


class TwsEngine:
    def __init__(
        self,
        unbreakable_words: List[str],
        breakable_lines: List[str],
        word_pairs: Dict[str, Dict[str, int]],
    ) -> None:
        self.base_unbreakable: List[str] = sorted(set(w.strip() for w in unbreakable_words if w.strip()))
        self.base_unbreakable_set: Set[str] = set(self.base_unbreakable)
        self.base_breakable: List[str] = sorted(set(l.strip() for l in breakable_lines if ":" in l))

        self.unbreakable_trie: CharTrieNode = build_char_trie(self.base_unbreakable)
        self.compound_trie, self.compound_to_basic = build_compound_trie(self.base_breakable)

        self.pair_count: Dict[str, Dict[str, int]] = {}
        self.front_total: Dict[str, int] = {}
        for fw, rmap in word_pairs.items():
            inner: Dict[str, int] = {}
            tot = 0
            for rw, cnt in rmap.items():
                if cnt > 0:
                    inner[rw] = cnt
                    tot += cnt
            if tot > 0:
                self.pair_count[fw] = inner
                self.front_total[fw] = tot

    @classmethod
    def from_data_dir(cls, data_dir: pathlib.Path | str) -> "TwsEngine":
        d = pathlib.Path(data_dir)
        unbreakable = (d / "dict_unbreakable.txt").read_text(encoding="utf-8").splitlines()
        breakable = (d / "dict_breakable.txt").read_text(encoding="utf-8").splitlines()
        pairs: Dict[str, Dict[str, int]] = {}
        wp_file = d / "word_pairs.tsv"
        if wp_file.exists():
            for raw in wp_file.read_text(encoding="utf-8").splitlines():
                cols = raw.strip().split("\t")
                if len(cols) != 3 or cols[0] == "front_word":
                    continue
                fw, rw, cnt_s = cols[0], cols[1], cols[2]
                cnt = int(cnt_s)
                if fw and rw and cnt > 0:
                    pairs.setdefault(fw, {})[rw] = cnt
        return cls(unbreakable, breakable, pairs)

    def _transition_score(
        self,
        prev_word: str,
        curr_word: str,
        is_oov: bool,
        pair_count: Dict[str, Dict[str, int]],
        front_total: Dict[str, int],
    ) -> int:
        if is_oov:
            return (
                DEFAULT_LOG_PROB
                + WORD_BOUNDARY_PENALTY
                + OOV_PENALTY
                + OOV_CHAR_PENALTY * len(list(curr_word))
            )
        tot = front_total.get(prev_word, 0)
        if tot > 0:
            c = pair_count.get(prev_word, {}).get(curr_word, 0)
            p = (float(c) + 0.1) / (float(tot) + 100.0)
            logp = int(math.log(p) * 1_000_000.0)
        else:
            logp = DEFAULT_LOG_PROB
        return logp + WORD_BOUNDARY_PENALTY

    def _segment_chunk(
        self,
        chunk: str,
        top_k: int,
        char_trie: CharTrieNode,
        comp_trie: CompoundTrieNode,
        pair_count: Dict[str, Dict[str, int]],
        front_total: Dict[str, int],
    ) -> List[Dict]:
        chars = list(chunk)
        cps = [ord(ch) for ch in chars]
        L = len(cps)
        if L == 0:
            return []

        known_ends: List[Set[int]] = [set() for _ in range(L)]

        def add_known(i_pos: int, j_pos: int) -> None:
            if j_pos > i_pos and j_pos <= L and is_valid_boundary(cps, j_pos):
                known_ends[i_pos].add(j_pos)

        for i in range(L):
            if not is_valid_boundary(cps, i):
                continue

            if starts_with_url(cps, i):
                add_known(i, L)
                continue

            # Dictionary Trie
            node = char_trie
            for k in range(i, L):
                node = node.children.get(cps[k])
                if node is None:
                    break
                if node.is_end:
                    add_known(i, k + 1)

            # Numbers
            if is_ascii_digit(cps[i]):
                j = i + 1
                while j < L:
                    if is_ascii_digit(cps[j]):
                        j += 1
                    elif (cps[j] in (0x2E, 0x2C)) and (j + 1 < L) and is_ascii_digit(cps[j + 1]):
                        j += 1
                    else:
                        break
                add_known(i, j)
            elif is_thai_digit(cps[i]):
                j = i + 1
                while j < L and is_thai_digit(cps[j]):
                    j += 1
                add_known(i, j)

            # ASCII Identifier
            if is_ascii_alpha(cps[i]):
                j = i + 1
                while j < L and (is_ascii_alpha(cps[j]) or is_ascii_digit(cps[j]) or cps[j] == 0x5F):
                    j += 1
                add_known(i, j)

            # Special Thai & Symbols/Emojis
            if cps[i] in (0x0E46, 0x0E2F):
                add_known(i, i + 1)

            if is_thai_char(cps[i]) and (i + 2 < L) and cps[i] == cps[i + 1] and cps[i] == cps[i + 2]:
                j = i + 3
                while j < L and cps[j] == cps[i]:
                    j += 1
                add_known(i, j)

            if (not is_thai_char(cps[i])) and (not is_ascii_alpha(cps[i])) and (not is_ascii_digit(cps[i])):
                if cps[i] in (0x23, 0x40):
                    add_known(i, i + 1)
                else:
                    j = i + 1
                    while (
                        j < L
                        and (not is_thai_char(cps[j]))
                        and (not is_ascii_alpha(cps[j]))
                        and (not is_ascii_digit(cps[j]))
                        and (cps[j] == cps[i] or cps[j] >= 0x1F000 or cps[j] == 0xFE0F or cps[j] == 0x200D)
                    ):
                        j += 1
                    add_known(i, j)

        has_known = [len(known_ends[i]) > 0 for i in range(L)]
        edges_from: List[List[LatticeEdge]] = [[] for _ in range(L)]
        edges_ending_at: List[List[LatticeEdge]] = [[] for _ in range(L + 1)]

        for i in range(L):
            if has_known[i]:
                for j in sorted(known_ends[i]):
                    w = "".join(chars[i:j])
                    e = LatticeEdge(i, j, w, False, [])
                    edges_from[i].append(e)
                    edges_ending_at[j].append(e)
            elif is_valid_boundary(cps, i):
                target_j = L
                for cand_j in range(i + 1, L + 1):
                    if is_valid_boundary(cps, cand_j) and (cand_j == L or has_known[cand_j]):
                        target_j = cand_j
                        break
                w = "".join(chars[i:target_j])
                e = LatticeEdge(i, target_j, w, True, [])
                edges_from[i].append(e)
                edges_ending_at[target_j].append(e)

        start_edge = LatticeEdge(0, 0, "<BOS>", False, [PathCand([], "", 0, 0)])

        for pos in range(L):
            incoming = [start_edge] if pos == 0 else edges_ending_at[pos]
            if not incoming:
                continue
            for out_e in edges_from[pos]:
                cands: List[PathCand] = []
                for in_e in incoming:
                    if not in_e.paths:
                        continue
                    step_s = self._transition_score(
                        in_e.word, out_e.word, out_e.is_oov, pair_count, front_total
                    )
                    oov_inc = 1 if out_e.is_oov else 0
                    for p in in_e.paths:
                        ntoks = p.tokens + [out_e.word]
                        njoin = out_e.word if not p.joined else (p.joined + "|" + out_e.word)
                        cands.append(PathCand(ntoks, njoin, p.score + step_s, p.oov_count + oov_inc))
                if cands:
                    cands.sort(key=cand_sort_key)
                    out_e.paths = cands[:top_k]

        final_cands: List[PathCand] = []
        for in_e in edges_ending_at[L]:
            final_cands.extend(in_e.paths)
        final_cands.sort(key=cand_sort_key)
        final_cands = final_cands[:top_k]

        results = []
        for fc in final_cands:
            comp_toks = self._merge_compounds(fc.tokens, comp_trie, pair_count)
            results.append(
                {
                    "basic": fc.tokens,
                    "compound": comp_toks,
                    "output": "|".join(comp_toks),
                    "score": fc.score,
                    "oov_count": fc.oov_count,
                }
            )
        return results

    def _merge_compounds(
        self,
        basic: List[str],
        comp_trie: CompoundTrieNode,
        pair_count: Dict[str, Dict[str, int]],
    ) -> List[str]:
        M = len(basic)
        if M == 0:
            return []
        dp_score = [0] * (M + 1)
        dp_next = [M] * (M + 1)
        dp_word = [""] * (M + 1)

        for m in range(M - 1, -1, -1):
            best_s = dp_score[m + 1]
            best_n = m + 1
            best_w = basic[m]

            node = comp_trie
            for step in range(M - m):
                node = node.children.get(basic[m + step])
                if node is None:
                    break
                length = step + 1
                if length >= 2 and node.compound is not None:
                    cohesion = 0
                    for t in range(length - 1):
                        cohesion += pair_count.get(basic[m + t], {}).get(basic[m + t + 1], 0)
                    cand_s = (length - 1) * 1_000_000 + cohesion + dp_score[m + length]
                    if cand_s > best_s or (cand_s == best_s and (m + length) > best_n):
                        best_s = cand_s
                        best_n = m + length
                        best_w = node.compound

            dp_score[m] = best_s
            dp_next[m] = best_n
            dp_word[m] = best_w

        out: List[str] = []
        idx = 0
        while idx < M:
            out.append(dp_word[idx])
            idx = dp_next[idx]
        return out

    def segment(
        self,
        text: str,
        top_k: int = 5,
        added_words: Optional[List[str]] = None,
        removed_words: Optional[List[str]] = None,
        pair_count_override: Optional[Dict[str, Dict[str, int]]] = None,
        front_total_override: Optional[Dict[str, int]] = None,
    ) -> Dict:
        top_k = max(1, top_k)
        add_list = [w.strip() for w in (added_words or []) if w and w.strip()]
        rem_set = set(w.strip() for w in (removed_words or []) if w and w.strip())

        if add_list or rem_set:
            eff_words = [w for w in self.base_unbreakable if w not in rem_set]
            for w in add_list:
                if w not in rem_set:
                    eff_words.append(w)
            char_trie = build_char_trie(eff_words)
            comp_trie, _ = build_compound_trie(self.base_breakable, rem_set if rem_set else None)
        else:
            char_trie = self.unbreakable_trie
            comp_trie = self.compound_trie

        pc = pair_count_override if pair_count_override is not None else self.pair_count
        ft = front_total_override if front_total_override is not None else self.front_total

        # Split text on whitespace runs
        chunks: List[str] = []
        buf: List[str] = []
        for ch in text:
            if is_whitespace(ord(ch)):
                if buf:
                    chunks.append("".join(buf))
                    buf = []
            else:
                buf.append(ch)
        if buf:
            chunks.append("".join(buf))

        sentences = []
        all_basic: List[str] = []
        all_compound: List[str] = []
        best_outputs: List[str] = []
        total_score = 0
        total_oov = 0

        for ch_str in chunks:
            cands = self._segment_chunk(ch_str, top_k, char_trie, comp_trie, pc, ft)
            sentences.append({"text": ch_str, "candidates": cands})
            if cands:
                top1 = cands[0]
                all_basic.extend(top1["basic"])
                all_compound.extend(top1["compound"])
                best_outputs.append(top1["output"])
                total_score += top1["score"]
                total_oov += top1["oov_count"]

        return {
            "output": "| |".join(best_outputs),
            "compound_tokens": all_compound,
            "basic_tokens": all_basic,
            "top1_score": total_score,
            "top1_oov": total_oov,
            "sentences": sentences,
        }

    @staticmethod
    def build_dict(words: List[str]) -> Dict[str, List[str]]:
        cleaned = sorted(set(w.strip() for w in words if len(list(w.strip())) >= 2))
        trie = build_char_trie(cleaned)
        unbreakable: List[str] = []
        breakable: List[str] = []

        for w in cleaned:
            chars = list(w)
            cps = [ord(c) for c in chars]
            L = len(cps)
            memo: Dict[int, List[List[str]]] = {}

            def dfs(pos: int) -> List[List[str]]:
                if pos == L:
                    return [[]]
                if pos in memo:
                    return memo[pos]
                res: List[List[str]] = []
                node = trie
                for k in range(pos, L):
                    node = node.children.get(cps[k])
                    if node is None:
                        break
                    if node.is_end:
                        end_j = k + 1
                        if pos == 0 and end_j == L:
                            continue
                        tok = "".join(chars[pos:end_j])
                        for tail in dfs(end_j):
                            res.append([tok] + tail)
                memo[pos] = res
                return res

            decomps = [seq for seq in dfs(0) if len(seq) >= 2]
            if decomps:
                joined_seqs = sorted(set("|".join(seq) for seq in decomps))
                for js in joined_seqs:
                    breakable.append(f"{w}:{js}")
            else:
                unbreakable.append(w)

        return {"unbreakable": unbreakable, "breakable": breakable}

    def train_and_segment(
        self,
        corpus_lines: List[str],
        increment: int,
        text: str,
        top_k: int = 5,
    ) -> Dict:
        inc = max(1, increment)
        pc: Dict[str, Dict[str, int]] = {fw: dict(rm) for fw, rm in self.pair_count.items()}
        ft: Dict[str, int] = dict(self.front_total)
        new_words: List[str] = []
        new_set: Set[str] = set()

        for line in corpus_lines:
            # Split line on whitespace runs
            clauses: List[str] = []
            buf: List[str] = []
            for ch in line:
                if is_whitespace(ord(ch)):
                    if buf:
                        clauses.append("".join(buf))
                        buf = []
                else:
                    buf.append(ch)
            if buf:
                clauses.append("".join(buf))

            for clause in clauses:
                raw_toks = [t for t in clause.strip("|").split("|") if t]
                expanded: List[str] = []
                for t in raw_toks:
                    if t in self.compound_to_basic:
                        expanded.extend(self.compound_to_basic[t])
                    else:
                        expanded.append(t)
                        if (
                            t not in self.base_unbreakable_set
                            and len(list(t)) >= 2
                            and t not in new_set
                        ):
                            new_set.add(t)
                            new_words.append(t)
                for idx in range(len(expanded) - 1):
                    fw, rw = expanded[idx], expanded[idx + 1]
                    inner = pc.setdefault(fw, {})
                    inner[rw] = inner.get(rw, 0) + inc
                    ft[fw] = ft.get(fw, 0) + inc

        return self.segment(
            text,
            top_k=top_k,
            added_words=new_words,
            pair_count_override=pc,
            front_total_override=ft,
        )

    def evaluate(self, gold_lines: List[str]) -> Dict[str, int]:
        correct_spans = 0
        pred_spans = 0
        gold_spans = 0

        for line in gold_lines:
            clauses: List[str] = []
            buf: List[str] = []
            for ch in line:
                if is_whitespace(ord(ch)):
                    if buf:
                        clauses.append("".join(buf))
                        buf = []
                else:
                    buf.append(ch)
            if buf:
                clauses.append("".join(buf))

            for clause in clauses:
                g_toks = [t for t in clause.strip("|").split("|") if t]
                if not g_toks:
                    continue
                raw = "".join(g_toks)
                seg = self.segment(raw, top_k=1)
                p_toks = seg["compound_tokens"]

                g_set: Set[Tuple[int, int]] = set()
                pos = 0
                for t in g_toks:
                    ln = len(list(t))
                    g_set.add((pos, pos + ln))
                    pos += ln

                p_set: Set[Tuple[int, int]] = set()
                pos = 0
                for t in p_toks:
                    ln = len(list(t))
                    p_set.add((pos, pos + ln))
                    pos += ln

                gold_spans += len(g_set)
                pred_spans += len(p_set)
                correct_spans += len(g_set.intersection(p_set))

        return {
            "correct_spans": correct_spans,
            "pred_spans": pred_spans,
            "gold_spans": gold_spans,
        }
