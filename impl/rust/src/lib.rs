//! TWS v2 Core Engine — Zero-Dependency Pure Rust Reference Implementation.

pub mod json;

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::Path;

pub const DEFAULT_LOG_PROB: i64 = -6_907_755;
pub const WORD_BOUNDARY_PENALTY: i64 = -250_000;
pub const OOV_PENALTY: i64 = -20_000_000;
pub const OOV_CHAR_PENALTY: i64 = -500_000;

#[inline]
fn is_whitespace(cp: u32) -> bool {
    matches!(cp, 0x20 | 0x09 | 0x0A | 0x0D)
}

#[inline]
fn is_thai_char(cp: u32) -> bool {
    (0x0E01..=0x0E5B).contains(&cp)
}

#[inline]
fn is_non_prefix(cp: u32) -> bool {
    (0x0E30..=0x0E3A).contains(&cp) || cp == 0x0E45 || (0x0E47..=0x0E4E).contains(&cp)
}

#[inline]
fn is_leading_thai_vowel(cp: u32) -> bool {
    (0x0E40..=0x0E44).contains(&cp)
}

#[inline]
fn is_ascii_digit(cp: u32) -> bool {
    (0x30..=0x39).contains(&cp)
}

#[inline]
fn is_thai_digit(cp: u32) -> bool {
    (0x0E50..=0x0E59).contains(&cp)
}

#[inline]
fn is_ascii_alpha(cp: u32) -> bool {
    (0x41..=0x5A).contains(&cp) || (0x61..=0x7A).contains(&cp)
}

#[inline]
fn ascii_lower(cp: u32) -> u32 {
    if (0x41..=0x5A).contains(&cp) {
        cp + 32
    } else {
        cp
    }
}

#[inline]
fn is_valid_boundary(cps: &[u32], pos: usize) -> bool {
    let n = cps.len();
    if pos == 0 || pos == n {
        return true;
    }
    if is_non_prefix(cps[pos]) {
        return false;
    }
    if is_leading_thai_vowel(cps[pos - 1]) {
        return false;
    }
    if pos + 1 < n && is_thai_char(cps[pos]) && cps[pos + 1] == 0x0E4C {
        return false;
    }
    true
}

fn starts_with_url(cps: &[u32], i: usize) -> bool {
    let rem = cps.len() - i;
    if rem >= 7
        && ascii_lower(cps[i]) == 104
        && ascii_lower(cps[i + 1]) == 116
        && ascii_lower(cps[i + 2]) == 116
        && ascii_lower(cps[i + 3]) == 112
        && cps[i + 4] == 58
        && cps[i + 5] == 47
        && cps[i + 6] == 47
    {
        return true;
    }
    if rem >= 8
        && ascii_lower(cps[i]) == 104
        && ascii_lower(cps[i + 1]) == 116
        && ascii_lower(cps[i + 2]) == 116
        && ascii_lower(cps[i + 3]) == 112
        && ascii_lower(cps[i + 4]) == 115
        && cps[i + 5] == 58
        && cps[i + 6] == 47
        && cps[i + 7] == 47
    {
        return true;
    }
    if rem >= 4
        && ascii_lower(cps[i]) == 119
        && ascii_lower(cps[i + 1]) == 119
        && ascii_lower(cps[i + 2]) == 119
        && cps[i + 3] == 46
    {
        return true;
    }
    false
}

fn split_whitespace_chunks(text: &str) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut buf = String::new();
    for ch in text.chars() {
        if is_whitespace(ch as u32) {
            if !buf.is_empty() {
                chunks.push(std::mem::take(&mut buf));
            }
        } else {
            buf.push(ch);
        }
    }
    if !buf.is_empty() {
        chunks.push(buf);
    }
    chunks
}

#[derive(Default)]
struct CharTrieNode {
    children: BTreeMap<u32, usize>,
    is_end: bool,
}

struct CharTrie {
    nodes: Vec<CharTrieNode>,
}

impl CharTrie {
    fn build(words: &[String]) -> Self {
        let mut nodes = vec![CharTrieNode::default()];
        for w in words {
            if w.is_empty() {
                continue;
            }
            let mut cur = 0usize;
            for ch in w.chars() {
                let cp = ch as u32;
                if let Some(&nxt) = nodes[cur].children.get(&cp) {
                    cur = nxt;
                } else {
                    let nxt = nodes.len();
                    nodes.push(CharTrieNode::default());
                    nodes[cur].children.insert(cp, nxt);
                    cur = nxt;
                }
            }
            nodes[cur].is_end = true;
        }
        Self { nodes }
    }
}

#[derive(Default)]
struct CompoundTrieNode {
    children: HashMap<String, usize>,
    compound: Option<String>,
}

struct CompoundTrie {
    nodes: Vec<CompoundTrieNode>,
}

impl CompoundTrie {
    fn build(
        breakable_lines: &[String],
        removed_set: Option<&HashSet<String>>,
    ) -> (Self, HashMap<String, Vec<String>>) {
        let mut nodes = vec![CompoundTrieNode::default()];
        let mut reverse_map: HashMap<String, Vec<String>> = HashMap::new();

        let mut sorted = breakable_lines.to_vec();
        sorted.sort();

        for line in &sorted {
            let Some((comp, rhs)) = line.split_once(':') else {
                continue;
            };
            if comp.is_empty() {
                continue;
            }
            if let Some(rem) = removed_set {
                if rem.contains(comp) {
                    continue;
                }
            }
            let parts: Vec<String> = rhs
                .split('|')
                .filter(|p| !p.is_empty())
                .map(|p| p.to_string())
                .collect();
            if parts.len() < 2 {
                continue;
            }
            if let Some(rem) = removed_set {
                if parts.iter().any(|p| rem.contains(p)) {
                    continue;
                }
            }

            let mut cur = 0usize;
            for part in &parts {
                if let Some(&nxt) = nodes[cur].children.get(part) {
                    cur = nxt;
                } else {
                    let nxt = nodes.len();
                    nodes.push(CompoundTrieNode::default());
                    nodes[cur].children.insert(part.clone(), nxt);
                    cur = nxt;
                }
            }
            if nodes[cur].compound.is_none() {
                nodes[cur].compound = Some(comp.to_string());
            }
            reverse_map
                .entry(comp.to_string())
                .or_insert_with(|| parts);
        }

        (Self { nodes }, reverse_map)
    }
}

#[derive(Clone)]
struct PathCand {
    tokens: Vec<String>,
    joined: String,
    score: i64,
    oov_count: usize,
}

fn sort_path_cands(cands: &mut [PathCand]) {
    cands.sort_by(|a, b| {
        a.oov_count
            .cmp(&b.oov_count)
            .then_with(|| b.score.cmp(&a.score))
            .then_with(|| a.joined.cmp(&b.joined))
    });
}

struct LatticeEdge {
    word: String,
    is_oov: bool,
    paths: Vec<PathCand>,
}

#[derive(Debug, Clone)]
pub struct CandidateResult {
    pub basic: Vec<String>,
    pub compound: Vec<String>,
    pub output: String,
    pub score: i64,
    pub oov_count: usize,
}

#[derive(Debug, Clone)]
pub struct SentenceResult {
    pub text: String,
    pub candidates: Vec<CandidateResult>,
}

#[derive(Debug, Clone)]
pub struct SegmentResult {
    pub output: String,
    pub compound_tokens: Vec<String>,
    pub basic_tokens: Vec<String>,
    pub top1_score: i64,
    pub top1_oov: usize,
    pub sentences: Vec<SentenceResult>,
}

#[derive(Debug, Clone)]
pub struct DictBuildResult {
    pub unbreakable: Vec<String>,
    pub breakable: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct EvalResult {
    pub correct_spans: usize,
    pub pred_spans: usize,
    pub gold_spans: usize,
}

pub struct TwsEngine {
    base_unbreakable: Vec<String>,
    base_unbreakable_set: HashSet<String>,
    base_breakable: Vec<String>,
    unbreakable_trie: CharTrie,
    compound_trie: CompoundTrie,
    compound_to_basic: HashMap<String, Vec<String>>,
    pair_count: HashMap<String, HashMap<String, i64>>,
    front_total: HashMap<String, i64>,
}

impl TwsEngine {
    pub fn new(
        unbreakable_words: Vec<String>,
        breakable_lines: Vec<String>,
        word_pairs: HashMap<String, HashMap<String, i64>>,
    ) -> Self {
        let mut u_btree = BTreeSet::new();
        for w in unbreakable_words {
            let s = w.trim();
            if !s.is_empty() {
                u_btree.insert(s.to_string());
            }
        }
        let base_unbreakable: Vec<String> = u_btree.into_iter().collect();
        let base_unbreakable_set: HashSet<String> = base_unbreakable.iter().cloned().collect();

        let mut b_btree = BTreeSet::new();
        for l in breakable_lines {
            let s = l.trim();
            if s.contains(':') {
                b_btree.insert(s.to_string());
            }
        }
        let base_breakable: Vec<String> = b_btree.into_iter().collect();

        let unbreakable_trie = CharTrie::build(&base_unbreakable);
        let (compound_trie, compound_to_basic) = CompoundTrie::build(&base_breakable, None);

        let mut pair_count = HashMap::new();
        let mut front_total = HashMap::new();
        for (fw, rmap) in word_pairs {
            let mut inner = HashMap::new();
            let mut tot = 0i64;
            for (rw, cnt) in rmap {
                if cnt > 0 {
                    inner.insert(rw, cnt);
                    tot += cnt;
                }
            }
            if tot > 0 {
                pair_count.insert(fw.clone(), inner);
                front_total.insert(fw, tot);
            }
        }

        Self {
            base_unbreakable,
            base_unbreakable_set,
            base_breakable,
            unbreakable_trie,
            compound_trie,
            compound_to_basic,
            pair_count,
            front_total,
        }
    }

    pub fn from_data_dir(data_dir: &Path) -> Result<Self, String> {
        let u_raw = fs::read_to_string(data_dir.join("dict_unbreakable.txt"))
            .map_err(|e| format!("failed reading dict_unbreakable.txt: {}", e))?;
        let b_raw = fs::read_to_string(data_dir.join("dict_breakable.txt"))
            .map_err(|e| format!("failed reading dict_breakable.txt: {}", e))?;

        let unbreakable: Vec<String> = u_raw.lines().map(|s| s.to_string()).collect();
        let breakable: Vec<String> = b_raw.lines().map(|s| s.to_string()).collect();

        let mut pairs: HashMap<String, HashMap<String, i64>> = HashMap::new();
        let wp_path = data_dir.join("word_pairs.tsv");
        if wp_path.exists() {
            let wp_raw = fs::read_to_string(&wp_path)
                .map_err(|e| format!("failed reading word_pairs.tsv: {}", e))?;
            for raw in wp_raw.lines() {
                let line = raw.trim();
                if line.is_empty() {
                    continue;
                }
                let mut cols = line.split('\t');
                let (Some(fw), Some(rw), Some(cnt_s), None) =
                    (cols.next(), cols.next(), cols.next(), cols.next())
                else {
                    continue;
                };
                if fw == "front_word" || fw.is_empty() || rw.is_empty() {
                    continue;
                }
                if let Ok(cnt) = cnt_s.parse::<i64>() {
                    if cnt > 0 {
                        pairs
                            .entry(fw.to_string())
                            .or_default()
                            .insert(rw.to_string(), cnt);
                    }
                }
            }
        }

        Ok(Self::new(unbreakable, breakable, pairs))
    }

    #[inline]
    fn transition_score(
        prev_word: &str,
        curr_word: &str,
        is_oov: bool,
        pair_count: &HashMap<String, HashMap<String, i64>>,
        front_total: &HashMap<String, i64>,
    ) -> i64 {
        if is_oov {
            return DEFAULT_LOG_PROB
                + WORD_BOUNDARY_PENALTY
                + OOV_PENALTY
                + OOV_CHAR_PENALTY * (curr_word.chars().count() as i64);
        }
        let tot = front_total.get(prev_word).copied().unwrap_or(0);
        let logp = if tot > 0 {
            let c = pair_count
                .get(prev_word)
                .and_then(|m| m.get(curr_word))
                .copied()
                .unwrap_or(0);
            let p = (c as f64 + 0.1) / (tot as f64 + 100.0);
            (p.ln() * 1_000_000.0) as i64
        } else {
            DEFAULT_LOG_PROB
        };
        logp + WORD_BOUNDARY_PENALTY
    }

    fn merge_compounds(
        basic: &[String],
        comp_trie: &CompoundTrie,
        pair_count: &HashMap<String, HashMap<String, i64>>,
    ) -> Vec<String> {
        let m_len = basic.len();
        if m_len == 0 {
            return Vec::new();
        }
        let mut dp_score = vec![0i64; m_len + 1];
        let mut dp_next = vec![m_len; m_len + 1];
        let mut dp_word = vec![String::new(); m_len + 1];

        for m in (0..m_len).rev() {
            let mut best_s = dp_score[m + 1];
            let mut best_n = m + 1;
            let mut best_w = basic[m].clone();

            let mut cur = 0usize;
            for step in 0..(m_len - m) {
                let Some(&nxt) = comp_trie.nodes[cur].children.get(&basic[m + step]) else {
                    break;
                };
                cur = nxt;
                let length = step + 1;
                if length >= 2 {
                    if let Some(ref comp_word) = comp_trie.nodes[cur].compound {
                        let mut cohesion = 0i64;
                        for t in 0..(length - 1) {
                            if let Some(inner) = pair_count.get(&basic[m + t]) {
                                cohesion += inner.get(&basic[m + t + 1]).copied().unwrap_or(0);
                            }
                        }
                        let cand_s =
                            ((length as i64) - 1) * 1_000_000 + cohesion + dp_score[m + length];
                        if cand_s > best_s || (cand_s == best_s && (m + length) > best_n) {
                            best_s = cand_s;
                            best_n = m + length;
                            best_w = comp_word.clone();
                        }
                    }
                }
            }

            dp_score[m] = best_s;
            dp_next[m] = best_n;
            dp_word[m] = best_w;
        }

        let mut out = Vec::with_capacity(m_len);
        let mut idx = 0usize;
        while idx < m_len {
            out.push(dp_word[idx].clone());
            idx = dp_next[idx];
        }
        out
    }

    fn segment_chunk(
        chunk: &str,
        top_k: usize,
        char_trie: &CharTrie,
        comp_trie: &CompoundTrie,
        pair_count: &HashMap<String, HashMap<String, i64>>,
        front_total: &HashMap<String, i64>,
    ) -> Vec<CandidateResult> {
        let chars: Vec<char> = chunk.chars().collect();
        let cps: Vec<u32> = chars.iter().map(|&c| c as u32).collect();
        let l = cps.len();
        if l == 0 {
            return Vec::new();
        }

        let mut known_ends: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); l];
        let mut add_known = |i_pos: usize, j_pos: usize| {
            if j_pos > i_pos && j_pos <= l && is_valid_boundary(&cps, j_pos) {
                known_ends[i_pos].insert(j_pos);
            }
        };

        for i in 0..l {
            if !is_valid_boundary(&cps, i) {
                continue;
            }

            if starts_with_url(&cps, i) {
                add_known(i, l);
                continue;
            }

            // Dictionary Trie
            let mut cur = 0usize;
            for k in i..l {
                let Some(&nxt) = char_trie.nodes[cur].children.get(&cps[k]) else {
                    break;
                };
                cur = nxt;
                if char_trie.nodes[cur].is_end {
                    add_known(i, k + 1);
                }
            }

            // Numbers
            if is_ascii_digit(cps[i]) {
                let mut j = i + 1;
                while j < l {
                    if is_ascii_digit(cps[j]) {
                        j += 1;
                    } else if (cps[j] == 0x2E || cps[j] == 0x2C)
                        && (j + 1 < l)
                        && is_ascii_digit(cps[j + 1])
                    {
                        j += 1;
                    } else {
                        break;
                    }
                }
                add_known(i, j);
            } else if is_thai_digit(cps[i]) {
                let mut j = i + 1;
                while j < l && is_thai_digit(cps[j]) {
                    j += 1;
                }
                add_known(i, j);
            }

            // ASCII Identifier
            if is_ascii_alpha(cps[i]) {
                let mut j = i + 1;
                while j < l && (is_ascii_alpha(cps[j]) || is_ascii_digit(cps[j]) || cps[j] == 0x5F)
                {
                    j += 1;
                }
                add_known(i, j);
            }

            // Special Thai & Symbols/Emojis
            if cps[i] == 0x0E46 || cps[i] == 0x0E2F {
                add_known(i, i + 1);
            }

            if is_thai_char(cps[i])
                && (i + 2 < l)
                && cps[i] == cps[i + 1]
                && cps[i] == cps[i + 2]
            {
                let mut j = i + 3;
                while j < l && cps[j] == cps[i] {
                    j += 1;
                }
                add_known(i, j);
            }

            if !is_thai_char(cps[i]) && !is_ascii_alpha(cps[i]) && !is_ascii_digit(cps[i]) {
                if cps[i] == 0x23 || cps[i] == 0x40 {
                    add_known(i, i + 1);
                } else {
                    let mut j = i + 1;
                    while j < l
                        && !is_thai_char(cps[j])
                        && !is_ascii_alpha(cps[j])
                        && !is_ascii_digit(cps[j])
                        && (cps[j] == cps[i]
                            || cps[j] >= 0x1F000
                            || cps[j] == 0xFE0F
                            || cps[j] == 0x200D)
                    {
                        j += 1;
                    }
                    add_known(i, j);
                }
            }
        }

        let has_known: Vec<bool> = known_ends.iter().map(|s| !s.is_empty()).collect();
        let mut edges: Vec<LatticeEdge> = Vec::new();
        let mut edges_from: Vec<Vec<usize>> = vec![Vec::new(); l];
        let mut edges_ending_at: Vec<Vec<usize>> = vec![Vec::new(); l + 1];

        for i in 0..l {
            if has_known[i] {
                for &j in &known_ends[i] {
                    let w: String = chars[i..j].iter().collect();
                    let eid = edges.len();
                    edges.push(LatticeEdge {
                        word: w,
                        is_oov: false,
                        paths: Vec::new(),
                    });
                    edges_from[i].push(eid);
                    edges_ending_at[j].push(eid);
                }
            } else if is_valid_boundary(&cps, i) {
                let mut target_j = l;
                for cand_j in (i + 1)..=l {
                    if is_valid_boundary(&cps, cand_j) && (cand_j == l || has_known[cand_j]) {
                        target_j = cand_j;
                        break;
                    }
                }
                let w: String = chars[i..target_j].iter().collect();
                let eid = edges.len();
                edges.push(LatticeEdge {
                    word: w,
                    is_oov: true,
                    paths: Vec::new(),
                });
                edges_from[i].push(eid);
                edges_ending_at[target_j].push(eid);
            }
        }

        let bos_edge = LatticeEdge {
            word: "<BOS>".to_string(),
            is_oov: false,
            paths: vec![PathCand {
                tokens: Vec::new(),
                joined: String::new(),
                score: 0,
                oov_count: 0,
            }],
        };

        for pos in 0..l {
            if pos > 0 && edges_ending_at[pos].is_empty() {
                continue;
            }
            for &out_id in &edges_from[pos] {
                let out_word = edges[out_id].word.clone();
                let out_oov = edges[out_id].is_oov;
                let oov_inc = if out_oov { 1usize } else { 0usize };
                let mut cands: Vec<PathCand> = Vec::new();

                if pos == 0 {
                    let step_s = Self::transition_score(
                        &bos_edge.word,
                        &out_word,
                        out_oov,
                        pair_count,
                        front_total,
                    );
                    for p in &bos_edge.paths {
                        let mut ntoks = p.tokens.clone();
                        ntoks.push(out_word.clone());
                        let njoin = if p.joined.is_empty() {
                            out_word.clone()
                        } else {
                            format!("{}|{}", p.joined, out_word)
                        };
                        cands.push(PathCand {
                            tokens: ntoks,
                            joined: njoin,
                            score: p.score + step_s,
                            oov_count: p.oov_count + oov_inc,
                        });
                    }
                } else {
                    for &in_id in &edges_ending_at[pos] {
                        let in_e = &edges[in_id];
                        if in_e.paths.is_empty() {
                            continue;
                        }
                        let step_s = Self::transition_score(
                            &in_e.word,
                            &out_word,
                            out_oov,
                            pair_count,
                            front_total,
                        );
                        for p in &in_e.paths {
                            let mut ntoks = Vec::with_capacity(p.tokens.len() + 1);
                            ntoks.extend_from_slice(&p.tokens);
                            ntoks.push(out_word.clone());
                            let njoin = if p.joined.is_empty() {
                                out_word.clone()
                            } else {
                                format!("{}|{}", p.joined, out_word)
                            };
                            cands.push(PathCand {
                                tokens: ntoks,
                                joined: njoin,
                                score: p.score + step_s,
                                oov_count: p.oov_count + oov_inc,
                            });
                        }
                    }
                }

                if !cands.is_empty() {
                    sort_path_cands(&mut cands);
                    cands.truncate(top_k);
                    edges[out_id].paths = cands;
                }
            }
        }

        let mut final_cands: Vec<PathCand> = Vec::new();
        for &in_id in &edges_ending_at[l] {
            final_cands.extend(edges[in_id].paths.iter().cloned());
        }
        sort_path_cands(&mut final_cands);
        final_cands.truncate(top_k);

        final_cands
            .into_iter()
            .map(|fc| {
                let comp_toks = Self::merge_compounds(&fc.tokens, comp_trie, pair_count);
                let output = comp_toks.join("|");
                CandidateResult {
                    basic: fc.tokens,
                    compound: comp_toks,
                    output,
                    score: fc.score,
                    oov_count: fc.oov_count,
                }
            })
            .collect()
    }

    pub fn segment(
        &self,
        text: &str,
        top_k: usize,
        added_words: Option<&[String]>,
        removed_words: Option<&[String]>,
    ) -> SegmentResult {
        self.segment_internal(text, top_k, added_words, removed_words, None, None)
    }

    fn segment_internal(
        &self,
        text: &str,
        top_k: usize,
        added_words: Option<&[String]>,
        removed_words: Option<&[String]>,
        pc_override: Option<&HashMap<String, HashMap<String, i64>>>,
        ft_override: Option<&HashMap<String, i64>>,
    ) -> SegmentResult {
        let k = top_k.max(1);
        let add_list: Vec<String> = added_words
            .unwrap_or(&[])
            .iter()
            .map(|w| w.trim().to_string())
            .filter(|w| !w.is_empty())
            .collect();
        let rem_set: HashSet<String> = removed_words
            .unwrap_or(&[])
            .iter()
            .map(|w| w.trim().to_string())
            .filter(|w| !w.is_empty())
            .collect();

        let custom_tries: Option<(CharTrie, CompoundTrie)> =
            if !add_list.is_empty() || !rem_set.is_empty() {
                let mut eff_words: Vec<String> = self
                    .base_unbreakable
                    .iter()
                    .filter(|w| !rem_set.contains(*w))
                    .cloned()
                    .collect();
                for w in &add_list {
                    if !rem_set.contains(w) {
                        eff_words.push(w.clone());
                    }
                }
                let ct = CharTrie::build(&eff_words);
                let rem_opt = if rem_set.is_empty() {
                    None
                } else {
                    Some(&rem_set)
                };
                let (cpt, _) = CompoundTrie::build(&self.base_breakable, rem_opt);
                Some((ct, cpt))
            } else {
                None
            };

        let (char_trie, comp_trie) = match custom_tries {
            Some((ref ct, ref cpt)) => (ct, cpt),
            None => (&self.unbreakable_trie, &self.compound_trie),
        };

        let pc = pc_override.unwrap_or(&self.pair_count);
        let ft = ft_override.unwrap_or(&self.front_total);

        let chunks = split_whitespace_chunks(text);
        let mut sentences = Vec::with_capacity(chunks.len());
        let mut all_basic = Vec::new();
        let mut all_compound = Vec::new();
        let mut best_outputs = Vec::with_capacity(chunks.len());
        let mut total_score = 0i64;
        let mut total_oov = 0usize;

        for ch_str in chunks {
            let cands = Self::segment_chunk(&ch_str, k, char_trie, comp_trie, pc, ft);
            if let Some(top1) = cands.first() {
                all_basic.extend(top1.basic.iter().cloned());
                all_compound.extend(top1.compound.iter().cloned());
                best_outputs.push(top1.output.clone());
                total_score += top1.score;
                total_oov += top1.oov_count;
            }
            sentences.push(SentenceResult {
                text: ch_str,
                candidates: cands,
            });
        }

        SegmentResult {
            output: best_outputs.join("| |"),
            compound_tokens: all_compound,
            basic_tokens: all_basic,
            top1_score: total_score,
            top1_oov: total_oov,
            sentences,
        }
    }

    pub fn build_dict(words: &[String]) -> DictBuildResult {
        let mut u_set = BTreeSet::new();
        for raw in words {
            let s = raw.trim();
            if s.chars().count() >= 2 {
                u_set.insert(s.to_string());
            }
        }
        let cleaned: Vec<String> = u_set.into_iter().collect();
        let trie = CharTrie::build(&cleaned);
        let mut unbreakable = Vec::new();
        let mut breakable = Vec::new();

        for w in &cleaned {
            let chars: Vec<char> = w.chars().collect();
            let cps: Vec<u32> = chars.iter().map(|&c| c as u32).collect();
            let l = cps.len();
            let mut memo: HashMap<usize, Vec<Vec<String>>> = HashMap::new();

            fn dfs(
                pos: usize,
                l: usize,
                chars: &[char],
                cps: &[u32],
                trie: &CharTrie,
                memo: &mut HashMap<usize, Vec<Vec<String>>>,
            ) -> Vec<Vec<String>> {
                if pos == l {
                    return vec![Vec::new()];
                }
                if let Some(cached) = memo.get(&pos) {
                    return cached.clone();
                }
                let mut res = Vec::new();
                let mut cur = 0usize;
                for k in pos..l {
                    let Some(&nxt) = trie.nodes[cur].children.get(&cps[k]) else {
                        break;
                    };
                    cur = nxt;
                    if trie.nodes[cur].is_end {
                        let end_j = k + 1;
                        if pos == 0 && end_j == l {
                            continue;
                        }
                        let tok: String = chars[pos..end_j].iter().collect();
                        for tail in dfs(end_j, l, chars, cps, trie, memo) {
                            let mut seq = Vec::with_capacity(1 + tail.len());
                            seq.push(tok.clone());
                            seq.extend(tail);
                            res.push(seq);
                        }
                    }
                }
                memo.insert(pos, res.clone());
                res
            }

            let all_seqs = dfs(0, l, &chars, &cps, &trie, &mut memo);
            let mut joined_set = BTreeSet::new();
            for seq in all_seqs {
                if seq.len() >= 2 {
                    joined_set.insert(seq.join("|"));
                }
            }
            if !joined_set.is_empty() {
                for js in joined_set {
                    breakable.push(format!("{}:{}", w, js));
                }
            } else {
                unbreakable.push(w.clone());
            }
        }

        DictBuildResult {
            unbreakable,
            breakable,
        }
    }

    pub fn train_and_segment(
        &self,
        corpus_lines: &[String],
        increment: i64,
        text: &str,
        top_k: usize,
    ) -> SegmentResult {
        let inc = increment.max(1);
        let mut pc = self.pair_count.clone();
        let mut ft = self.front_total.clone();
        let mut new_words = Vec::new();
        let mut new_set = HashSet::new();

        for line in corpus_lines {
            let clauses = split_whitespace_chunks(line);
            for clause in clauses {
                let trimmed = clause.trim_matches('|');
                let raw_toks: Vec<&str> = trimmed.split('|').filter(|s| !s.is_empty()).collect();
                let mut expanded: Vec<String> = Vec::new();
                for t in raw_toks {
                    if let Some(parts) = self.compound_to_basic.get(t) {
                        expanded.extend(parts.iter().cloned());
                    } else {
                        expanded.push(t.to_string());
                        if !self.base_unbreakable_set.contains(t)
                            && t.chars().count() >= 2
                            && !new_set.contains(t)
                        {
                            new_set.insert(t.to_string());
                            new_words.push(t.to_string());
                        }
                    }
                }
                if expanded.len() >= 2 {
                    for i in 0..(expanded.len() - 1) {
                        let fw = &expanded[i];
                        let rw = &expanded[i + 1];
                        *pc.entry(fw.clone())
                            .or_default()
                            .entry(rw.clone())
                            .or_insert(0) += inc;
                        *ft.entry(fw.clone()).or_insert(0) += inc;
                    }
                }
            }
        }

        self.segment_internal(text, top_k, Some(&new_words), None, Some(&pc), Some(&ft))
    }

    pub fn evaluate(&self, gold_lines: &[String]) -> EvalResult {
        let mut correct_spans = 0usize;
        let mut pred_spans = 0usize;
        let mut gold_spans = 0usize;

        for line in gold_lines {
            let clauses = split_whitespace_chunks(line);
            for clause in clauses {
                let trimmed = clause.trim_matches('|');
                let g_toks: Vec<&str> = trimmed.split('|').filter(|s| !s.is_empty()).collect();
                if g_toks.is_empty() {
                    continue;
                }
                let raw: String = g_toks.concat();
                let seg = self.segment(&raw, 1, None, None);
                let p_toks = seg.compound_tokens;

                let mut g_set = HashSet::with_capacity(g_toks.len());
                let mut pos = 0usize;
                for t in &g_toks {
                    let ln = t.chars().count();
                    g_set.insert((pos, pos + ln));
                    pos += ln;
                }

                let mut p_set = HashSet::with_capacity(p_toks.len());
                pos = 0;
                for t in &p_toks {
                    let ln = t.chars().count();
                    p_set.insert((pos, pos + ln));
                    pos += ln;
                }

                gold_spans += g_set.len();
                pred_spans += p_set.len();
                correct_spans += g_set.intersection(&p_set).count();
            }
        }

        EvalResult {
            correct_spans,
            pred_spans,
            gold_spans,
        }
    }
}
