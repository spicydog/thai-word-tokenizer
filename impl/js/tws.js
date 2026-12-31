/**
 * TWS v2 Core Engine — Zero-Dependency Vanilla JavaScript Reference Implementation.
 * Compatible with both Browser (<script> -> globalThis.TWS) and Node.js (CommonJS).
 */
(function (root, factory) {
  const api = factory();
  root.TWS = api;
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_LOG_PROB = -6907755;
  const WORD_BOUNDARY_PENALTY = -250000;
  const OOV_PENALTY = -20000000;
  const OOV_CHAR_PENALTY = -500000;

  function isWhitespace(cp) {
    return cp === 0x20 || cp === 0x09 || cp === 0x0a || cp === 0x0d;
  }

  function isThaiChar(cp) {
    return cp >= 0x0e01 && cp <= 0x0e5b;
  }

  function isNonPrefix(cp) {
    return (
      (cp >= 0x0e30 && cp <= 0x0e3a) ||
      cp === 0x0e45 ||
      (cp >= 0x0e47 && cp <= 0x0e4e)
    );
  }

  function isLeadingThaiVowel(cp) {
    return cp >= 0x0e40 && cp <= 0x0e44;
  }

  function isAsciiDigit(cp) {
    return cp >= 0x30 && cp <= 0x39;
  }

  function isThaiDigit(cp) {
    return cp >= 0x0e50 && cp <= 0x0e59;
  }

  function isAsciiAlpha(cp) {
    return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
  }

  function asciiLower(cp) {
    return cp >= 0x41 && cp <= 0x5a ? cp + 32 : cp;
  }

  function isValidBoundary(cps, pos) {
    const n = cps.length;
    if (pos === 0 || pos === n) return true;
    if (isNonPrefix(cps[pos])) return false;
    if (isLeadingThaiVowel(cps[pos - 1])) return false;
    if (pos + 1 < n && isThaiChar(cps[pos]) && cps[pos + 1] === 0x0e4c) return false;
    return true;
  }

  function startsWithUrl(cps, i) {
    const rem = cps.length - i;
    if (
      rem >= 7 &&
      asciiLower(cps[i]) === 104 &&
      asciiLower(cps[i + 1]) === 116 &&
      asciiLower(cps[i + 2]) === 116 &&
      asciiLower(cps[i + 3]) === 112 &&
      cps[i + 4] === 58 &&
      cps[i + 5] === 47 &&
      cps[i + 6] === 47
    ) {
      return true;
    }
    if (
      rem >= 8 &&
      asciiLower(cps[i]) === 104 &&
      asciiLower(cps[i + 1]) === 116 &&
      asciiLower(cps[i + 2]) === 116 &&
      asciiLower(cps[i + 3]) === 112 &&
      asciiLower(cps[i + 4]) === 115 &&
      cps[i + 5] === 58 &&
      cps[i + 6] === 47 &&
      cps[i + 7] === 47
    ) {
      return true;
    }
    if (
      rem >= 4 &&
      asciiLower(cps[i]) === 119 &&
      asciiLower(cps[i + 1]) === 119 &&
      asciiLower(cps[i + 2]) === 119 &&
      cps[i + 3] === 46
    ) {
      return true;
    }
    return false;
  }

  function compareCodepoints(a, b) {
    if (a === b) return 0;
    const ac = Array.from(a);
    const bc = Array.from(b);
    const lim = Math.min(ac.length, bc.length);
    for (let i = 0; i < lim; i++) {
      const ca = ac[i].codePointAt(0);
      const cb = bc[i].codePointAt(0);
      if (ca !== cb) return ca < cb ? -1 : 1;
    }
    return ac.length < bc.length ? -1 : 1;
  }

  function compareCandidates(a, b) {
    if (a.oov_count !== b.oov_count) return a.oov_count - b.oov_count;
    if (a.score !== b.score) return b.score - a.score;
    return compareCodepoints(a.joined, b.joined);
  }

  class CharTrieNode {
    constructor() {
      this.children = new Map();
      this.isEnd = false;
    }
  }

  class CompoundTrieNode {
    constructor() {
      this.children = new Map();
      this.compound = null;
    }
  }

  function buildCharTrie(words) {
    const root = new CharTrieNode();
    for (const w of words) {
      if (!w) continue;
      let node = root;
      for (const ch of w) {
        const cp = ch.codePointAt(0);
        let nxt = node.children.get(cp);
        if (!nxt) {
          nxt = new CharTrieNode();
          node.children.set(cp, nxt);
        }
        node = nxt;
      }
      node.isEnd = true;
    }
    return root;
  }

  function buildCompoundTrie(breakableLines, removedSet) {
    const root = new CompoundTrieNode();
    const reverseMap = new Map();
    const sorted = breakableLines.slice().sort(compareCodepoints);
    for (const line of sorted) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const comp = line.slice(0, idx);
      const rhs = line.slice(idx + 1);
      if (!comp || (removedSet && removedSet.has(comp))) continue;
      const parts = rhs.split("|").filter(Boolean);
      if (parts.length < 2) continue;
      if (removedSet && parts.some((p) => removedSet.has(p))) continue;
      let node = root;
      for (const part of parts) {
        let nxt = node.children.get(part);
        if (!nxt) {
          nxt = new CompoundTrieNode();
          node.children.set(part, nxt);
        }
        node = nxt;
      }
      if (node.compound === null) {
        node.compound = comp;
      }
      if (!reverseMap.has(comp)) {
        reverseMap.set(comp, parts);
      }
    }
    return { root, reverseMap };
  }

  function splitWhitespaceChunks(str) {
    const chunks = [];
    let buf = [];
    for (const ch of str) {
      if (isWhitespace(ch.codePointAt(0))) {
        if (buf.length > 0) {
          chunks.push(buf.join(""));
          buf = [];
        }
      } else {
        buf.push(ch);
      }
    }
    if (buf.length > 0) {
      chunks.push(buf.join(""));
    }
    return chunks;
  }

  class TwsEngine {
    constructor(unbreakableWords, breakableLines, wordPairsListOrMap) {
      const uSet = new Set();
      for (const w of unbreakableWords) {
        const s = (w || "").trim();
        if (s) uSet.add(s);
      }
      this.baseUnbreakable = Array.from(uSet).sort(compareCodepoints);
      this.baseUnbreakableSet = new Set(this.baseUnbreakable);

      const bSet = new Set();
      for (const l of breakableLines) {
        const s = (l || "").trim();
        if (s.includes(":")) bSet.add(s);
      }
      this.baseBreakable = Array.from(bSet).sort(compareCodepoints);

      this.unbreakableTrie = buildCharTrie(this.baseUnbreakable);
      const builtComp = buildCompoundTrie(this.baseBreakable, null);
      this.compoundTrie = builtComp.root;
      this.compoundToBasic = builtComp.reverseMap;

      this.pairCount = new Map();
      this.frontTotal = new Map();

      if (Array.isArray(wordPairsListOrMap)) {
        for (const row of wordPairsListOrMap) {
          const fw = row[0];
          const rw = row[1];
          const cnt = Number(row[2]);
          if (fw && rw && cnt > 0) {
            let inner = this.pairCount.get(fw);
            if (!inner) {
              inner = new Map();
              this.pairCount.set(fw, inner);
            }
            inner.set(rw, cnt);
            this.frontTotal.set(fw, (this.frontTotal.get(fw) || 0) + cnt);
          }
        }
      } else if (wordPairsListOrMap && typeof wordPairsListOrMap === "object") {
        for (const [fw, rmap] of Object.entries(wordPairsListOrMap)) {
          let tot = 0;
          const inner = new Map();
          for (const [rw, cnt] of Object.entries(rmap)) {
            if (cnt > 0) {
              inner.set(rw, cnt);
              tot += cnt;
            }
          }
          if (tot > 0) {
            this.pairCount.set(fw, inner);
            this.frontTotal.set(fw, tot);
          }
        }
      }
    }

    _transitionScore(prevWord, currWord, isOov, pairCount, frontTotal) {
      if (isOov) {
        return (
          DEFAULT_LOG_PROB +
          WORD_BOUNDARY_PENALTY +
          OOV_PENALTY +
          OOV_CHAR_PENALTY * Array.from(currWord).length
        );
      }
      const tot = frontTotal.get(prevWord) || 0;
      let logp;
      if (tot > 0) {
        const inner = pairCount.get(prevWord);
        const c = inner ? inner.get(currWord) || 0 : 0;
        const p = (c + 0.1) / (tot + 100.0);
        logp = Math.trunc(Math.log(p) * 1000000.0);
      } else {
        logp = DEFAULT_LOG_PROB;
      }
      return logp + WORD_BOUNDARY_PENALTY;
    }

    _mergeCompounds(basic, compTrie, pairCount) {
      const M = basic.length;
      if (M === 0) return [];
      const dpScore = new Array(M + 1).fill(0);
      const dpNext = new Array(M + 1).fill(M);
      const dpWord = new Array(M + 1).fill("");

      for (let m = M - 1; m >= 0; m--) {
        let bestS = dpScore[m + 1];
        let bestN = m + 1;
        let bestW = basic[m];

        let node = compTrie;
        for (let step = 0; step < M - m; step++) {
          node = node.children.get(basic[m + step]);
          if (!node) break;
          const length = step + 1;
          if (length >= 2 && node.compound !== null) {
            let cohesion = 0;
            for (let t = 0; t < length - 1; t++) {
              const inner = pairCount.get(basic[m + t]);
              if (inner) cohesion += inner.get(basic[m + t + 1]) || 0;
            }
            const candS = (length - 1) * 1000000 + cohesion + dpScore[m + length];
            if (candS > bestS || (candS === bestS && m + length > bestN)) {
              bestS = candS;
              bestN = m + length;
              bestW = node.compound;
            }
          }
        }
        dpScore[m] = bestS;
        dpNext[m] = bestN;
        dpWord[m] = bestW;
      }

      const out = [];
      let idx = 0;
      while (idx < M) {
        out.push(dpWord[idx]);
        idx = dpNext[idx];
      }
      return out;
    }

    _segmentChunk(chunk, topK, charTrie, compTrie, pairCount, frontTotal) {
      const chars = Array.from(chunk);
      const cps = chars.map((c) => c.codePointAt(0));
      const L = cps.length;
      if (L === 0) return [];

      const knownEnds = Array.from({ length: L }, () => new Set());
      const addKnown = (iPos, jPos) => {
        if (jPos > iPos && jPos <= L && isValidBoundary(cps, jPos)) {
          knownEnds[iPos].add(jPos);
        }
      };

      for (let i = 0; i < L; i++) {
        if (!isValidBoundary(cps, i)) continue;

        if (startsWithUrl(cps, i)) {
          addKnown(i, L);
          continue;
        }

        let node = charTrie;
        for (let k = i; k < L; k++) {
          node = node.children.get(cps[k]);
          if (!node) break;
          if (node.isEnd) addKnown(i, k + 1);
        }

        if (isAsciiDigit(cps[i])) {
          let j = i + 1;
          while (j < L) {
            if (isAsciiDigit(cps[j])) {
              j++;
            } else if (
              (cps[j] === 0x2e || cps[j] === 0x2c) &&
              j + 1 < L &&
              isAsciiDigit(cps[j + 1])
            ) {
              j++;
            } else {
              break;
            }
          }
          addKnown(i, j);
        } else if (isThaiDigit(cps[i])) {
          let j = i + 1;
          while (j < L && isThaiDigit(cps[j])) j++;
          addKnown(i, j);
        }

        if (isAsciiAlpha(cps[i])) {
          let j = i + 1;
          while (
            j < L &&
            (isAsciiAlpha(cps[j]) || isAsciiDigit(cps[j]) || cps[j] === 0x5f)
          ) {
            j++;
          }
          addKnown(i, j);
        }

        if (cps[i] === 0x0e46 || cps[i] === 0x0e2f) {
          addKnown(i, i + 1);
        }

        if (
          isThaiChar(cps[i]) &&
          i + 2 < L &&
          cps[i] === cps[i + 1] &&
          cps[i] === cps[i + 2]
        ) {
          let j = i + 3;
          while (j < L && cps[j] === cps[i]) j++;
          addKnown(i, j);
        }

        if (
          !isThaiChar(cps[i]) &&
          !isAsciiAlpha(cps[i]) &&
          !isAsciiDigit(cps[i])
        ) {
          if (cps[i] === 0x23 || cps[i] === 0x40) {
            addKnown(i, i + 1);
          } else {
            let j = i + 1;
            while (
              j < L &&
              !isThaiChar(cps[j]) &&
              !isAsciiAlpha(cps[j]) &&
              !isAsciiDigit(cps[j]) &&
              (cps[j] === cps[i] ||
                cps[j] >= 0x1f000 ||
                cps[j] === 0xfe0f ||
                cps[j] === 0x200d)
            ) {
              j++;
            }
            addKnown(i, j);
          }
        }
      }

      const hasKnown = knownEnds.map((s) => s.size > 0);
      const edgesFrom = Array.from({ length: L }, () => []);
      const edgesEndingAt = Array.from({ length: L + 1 }, () => []);

      for (let i = 0; i < L; i++) {
        if (hasKnown[i]) {
          const sortedJs = Array.from(knownEnds[i]).sort((a, b) => a - b);
          for (const j of sortedJs) {
            const w = chars.slice(i, j).join("");
            const e = { start: i, end: j, word: w, isOov: false, paths: [] };
            edgesFrom[i].push(e);
            edgesEndingAt[j].push(e);
          }
        } else if (isValidBoundary(cps, i)) {
          let targetJ = L;
          for (let candJ = i + 1; candJ <= L; candJ++) {
            if (isValidBoundary(cps, candJ) && (candJ === L || hasKnown[candJ])) {
              targetJ = candJ;
              break;
            }
          }
          const w = chars.slice(i, targetJ).join("");
          const e = { start: i, end: targetJ, word: w, isOov: true, paths: [] };
          edgesFrom[i].push(e);
          edgesEndingAt[targetJ].push(e);
        }
      }

      const startEdge = {
        start: 0,
        end: 0,
        word: "<BOS>",
        isOov: false,
        paths: [{ tokens: [], joined: "", score: 0, oov_count: 0 }],
      };

      for (let pos = 0; pos < L; pos++) {
        const incoming = pos === 0 ? [startEdge] : edgesEndingAt[pos];
        if (incoming.length === 0) continue;
        for (const outE of edgesFrom[pos]) {
          const cands = [];
          for (const inE of incoming) {
            if (inE.paths.length === 0) continue;
            const stepS = this._transitionScore(
              inE.word,
              outE.word,
              outE.isOov,
              pairCount,
              frontTotal
            );
            const oovInc = outE.isOov ? 1 : 0;
            for (const p of inE.paths) {
              const ntoks = p.tokens.concat([outE.word]);
              const njoin = p.joined === "" ? outE.word : p.joined + "|" + outE.word;
              cands.push({
                tokens: ntoks,
                joined: njoin,
                score: p.score + stepS,
                oov_count: p.oov_count + oovInc,
              });
            }
          }
          if (cands.length > 0) {
            cands.sort(compareCandidates);
            outE.paths = cands.slice(0, topK);
          }
        }
      }

      const finalCands = [];
      for (const inE of edgesEndingAt[L]) {
        for (const p of inE.paths) finalCands.push(p);
      }
      finalCands.sort(compareCandidates);
      const topCands = finalCands.slice(0, topK);

      return topCands.map((fc) => {
        const compToks = this._mergeCompounds(fc.tokens, compTrie, pairCount);
        return {
          basic: fc.tokens,
          compound: compToks,
          output: compToks.join("|"),
          score: fc.score,
          oov_count: fc.oov_count,
        };
      });
    }

    segment(text, options = {}) {
      const topK = Math.max(1, options.topK || options.top_k || 5);
      const addList = (options.addedWords || options.added_words || [])
        .map((w) => (w || "").trim())
        .filter(Boolean);
      const remSet = new Set(
        (options.removedWords || options.removed_words || [])
          .map((w) => (w || "").trim())
          .filter(Boolean)
      );

      let charTrie = this.unbreakableTrie;
      let compTrie = this.compoundTrie;
      if (addList.length > 0 || remSet.size > 0) {
        const effWords = this.baseUnbreakable.filter((w) => !remSet.has(w));
        for (const w of addList) {
          if (!remSet.has(w)) effWords.push(w);
        }
        charTrie = buildCharTrie(effWords);
        compTrie = buildCompoundTrie(
          this.baseBreakable,
          remSet.size > 0 ? remSet : null
        ).root;
      }

      const pc = options.pairCountOverride || this.pairCount;
      const ft = options.frontTotalOverride || this.frontTotal;

      const chunks = splitWhitespaceChunks(text || "");
      const sentences = [];
      const allBasic = [];
      const allCompound = [];
      const bestOutputs = [];
      let totalScore = 0;
      let totalOov = 0;

      for (const chStr of chunks) {
        const cands = this._segmentChunk(chStr, topK, charTrie, compTrie, pc, ft);
        sentences.push({ text: chStr, candidates: cands });
        if (cands.length > 0) {
          const top1 = cands[0];
          allBasic.push(...top1.basic);
          allCompound.push(...top1.compound);
          bestOutputs.push(top1.output);
          totalScore += top1.score;
          totalOov += top1.oov_count;
        }
      }

      return {
        output: bestOutputs.join("| |"),
        compound_tokens: allCompound,
        basic_tokens: allBasic,
        top1_score: totalScore,
        top1_oov: totalOov,
        sentences,
      };
    }

    learnFeedbackInPlace(basicSeq, increment = 5) {
      const inc = Math.max(1, increment);
      for (let i = 0; i < basicSeq.length - 1; i++) {
        const fw = basicSeq[i];
        const rw = basicSeq[i + 1];
        let inner = this.pairCount.get(fw);
        if (!inner) {
          inner = new Map();
          this.pairCount.set(fw, inner);
        }
        inner.set(rw, (inner.get(rw) || 0) + inc);
        this.frontTotal.set(fw, (this.frontTotal.get(fw) || 0) + inc);
      }
    }

    /**
     * Classic Left-to-Right Greedy Maximal Matching (Longest-Match) baseline on the
     * full practical vocabulary (unbreakable + breakable compounds) for side-by-side comparison.
     */
    greedySegment(text, options = {}) {
      const addList = (options.addedWords || options.added_words || [])
        .map((w) => (w || "").trim())
        .filter(Boolean);
      const remSet = new Set(
        (options.removedWords || options.removed_words || [])
          .map((w) => (w || "").trim())
          .filter(Boolean)
      );

      if (!this._fullGreedyTrie || addList.length > 0 || remSet.size > 0) {
        const vocab = [];
        for (const w of this.baseUnbreakable) {
          if (!remSet.has(w)) vocab.push(w);
        }
        for (const comp of this.compoundToBasic.keys()) {
          if (!remSet.has(comp)) vocab.push(comp);
        }
        for (const w of addList) {
          if (!remSet.has(w)) vocab.push(w);
        }
        const trie = buildCharTrie(vocab);
        if (addList.length === 0 && remSet.size === 0) {
          this._fullGreedyTrie = trie;
        } else {
          return this._runGreedyWithTrie(text, trie);
        }
      }
      return this._runGreedyWithTrie(text, this._fullGreedyTrie);
    }

    _runGreedyWithTrie(text, trie) {
      const chunks = splitWhitespaceChunks(text || "");
      const allTokens = [];
      const clauseOutputs = [];

      for (const chunk of chunks) {
        const chars = Array.from(chunk);
        const cps = chars.map((c) => c.codePointAt(0));
        const L = cps.length;
        const toks = [];
        let i = 0;
        while (i < L) {
          if (startsWithUrl(cps, i)) {
            toks.push(chars.slice(i, L).join(""));
            break;
          }
          let bestJ = -1;
          if (isValidBoundary(cps, i)) {
            let node = trie;
            for (let k = i; k < L; k++) {
              node = node.children.get(cps[k]);
              if (!node) break;
              if (node.isEnd && isValidBoundary(cps, k + 1)) {
                bestJ = k + 1;
              }
            }
            if (bestJ === -1 && isAsciiDigit(cps[i])) {
              let j = i + 1;
              while (
                j < L &&
                (isAsciiDigit(cps[j]) ||
                  ((cps[j] === 0x2e || cps[j] === 0x2c) &&
                    j + 1 < L &&
                    isAsciiDigit(cps[j + 1])))
              ) {
                j++;
              }
              if (isValidBoundary(cps, j)) bestJ = j;
            } else if (bestJ === -1 && isAsciiAlpha(cps[i])) {
              let j = i + 1;
              while (
                j < L &&
                (isAsciiAlpha(cps[j]) || isAsciiDigit(cps[j]) || cps[j] === 0x5f)
              ) {
                j++;
              }
              if (isValidBoundary(cps, j)) bestJ = j;
            }
          }
          if (bestJ > i) {
            toks.push(chars.slice(i, bestJ).join(""));
            i = bestJ;
          } else {
            let j = i + 1;
            while (j < L && !isValidBoundary(cps, j)) j++;
            toks.push(chars.slice(i, j).join(""));
            i = j;
          }
        }
        allTokens.push(...toks);
        clauseOutputs.push(toks.join("|"));
      }

      return {
        output: clauseOutputs.join("| |"),
        tokens: allTokens,
      };
    }

    /**
     * Returns full Stage 1 DAG edges, Stage 2 winning Viterbi transitions, and Stage 3
     * basic-to-compound alignments for interactive visualization in the web showcase.
     */
    inspectChunk(chunk, options = {}) {
      const addList = (options.addedWords || options.added_words || [])
        .map((w) => (w || "").trim())
        .filter(Boolean);
      const remSet = new Set(
        (options.removedWords || options.removed_words || [])
          .map((w) => (w || "").trim())
          .filter(Boolean)
      );

      let charTrie = this.unbreakableTrie;
      let compTrie = this.compoundTrie;
      if (addList.length > 0 || remSet.size > 0) {
        const effWords = this.baseUnbreakable.filter((w) => !remSet.has(w));
        for (const w of addList) {
          if (!remSet.has(w)) effWords.push(w);
        }
        charTrie = buildCharTrie(effWords);
        compTrie = buildCompoundTrie(
          this.baseBreakable,
          remSet.size > 0 ? remSet : null
        ).root;
      }

      const chars = Array.from(chunk || "");
      const cps = chars.map((c) => c.codePointAt(0));
      const L = cps.length;
      if (L === 0) {
        return { chars: [], basicEdges: [], compoundArcs: [], alignments: [], transitions: [] };
      }

      const cands = this._segmentChunk(
        chunk,
        Math.max(3, options.topK || 5),
        charTrie,
        compTrie,
        this.pairCount,
        this.frontTotal
      );
      const top1 = cands[0] || { basic: [], compound: [], score: 0, oov_count: 0 };

      // Reconstruct exact winning basic-token character spans
      const winningSpans = new Set();
      const transitions = [];
      let posCursor = 0;
      let prevBasic = "<BOS>";
      for (const bTok of top1.basic) {
        const bLen = Array.from(bTok).length;
        const start = posCursor;
        const end = posCursor + bLen;
        winningSpans.add(`${start}:${end}`);
        const tot = this.frontTotal.get(prevBasic) || 0;
        const inner = this.pairCount.get(prevBasic);
        const cnt = inner ? inner.get(bTok) || 0 : 0;
        const isKnown =
          this.baseUnbreakableSet.has(bTok) ||
          addList.includes(bTok) ||
          /^[0-9๐-๙A-Za-z_#@]/.test(bTok);
        const stepScore = this._transitionScore(
          prevBasic,
          bTok,
          !isKnown && top1.oov_count > 0,
          this.pairCount,
          this.frontTotal
        );
        transitions.push({
          start,
          end,
          prev: prevBasic,
          word: bTok,
          pairCount: cnt,
          frontTotal: tot,
          stepScore,
        });
        prevBasic = bTok;
        posCursor = end;
      }

      // Enumerate Stage 1 candidate edges for the DAG visualizer
      const basicEdges = [];
      const seenEdge = new Set();
      for (let i = 0; i < L; i++) {
        if (!isValidBoundary(cps, i)) continue;
        let node = charTrie;
        for (let k = i; k < L; k++) {
          node = node.children.get(cps[k]);
          if (!node) break;
          if (node.isEnd && isValidBoundary(cps, k + 1)) {
            const key = `${i}:${k + 1}`;
            seenEdge.add(key);
            basicEdges.push({
              start: i,
              end: k + 1,
              word: chars.slice(i, k + 1).join(""),
              isOov: false,
              isWinner: winningSpans.has(key),
            });
          }
        }
      }
      // Ensure every winning token (including numbers, URLs, emojis, OOV) is present in basicEdges
      for (const tr of transitions) {
        const key = `${tr.start}:${tr.end}`;
        if (!seenEdge.has(key)) {
          seenEdge.add(key);
          basicEdges.push({
            start: tr.start,
            end: tr.end,
            word: tr.word,
            isOov: !this.baseUnbreakableSet.has(tr.word) && !addList.includes(tr.word),
            isWinner: true,
          });
        }
      }

      // Enumerate competing compound arcs on top1.basic + exact basic->compound alignments
      const alignments = [];
      let bIdx = 0;
      let cCharPos = 0;
      for (const compWord of top1.compound) {
        const compLen = Array.from(compWord).length;
        const subBasics = [];
        let accLen = 0;
        while (bIdx < top1.basic.length && accLen < compLen) {
          const bw = top1.basic[bIdx++];
          subBasics.push(bw);
          accLen += Array.from(bw).length;
        }
        let cohesion = 0;
        for (let t = 0; t < subBasics.length - 1; t++) {
          const inner = this.pairCount.get(subBasics[t]);
          if (inner) cohesion += inner.get(subBasics[t + 1]) || 0;
        }
        alignments.push({
          compound: compWord,
          basics: subBasics,
          isMerged: subBasics.length >= 2,
          cohesion,
          start: cCharPos,
          end: cCharPos + compLen,
        });
        cCharPos += compLen;
      }

      // Also find competing Stage 3 compound possibilities along top1.basic that were NOT chosen
      const compoundArcs = [];
      const basicOffsets = [0];
      for (const bw of top1.basic) {
        basicOffsets.push(basicOffsets[basicOffsets.length - 1] + Array.from(bw).length);
      }
      const chosenCompSpans = new Set(
        alignments.filter((a) => a.isMerged).map((a) => `${a.start}:${a.end}`)
      );
      for (let m = 0; m < top1.basic.length; m++) {
        let node = compTrie;
        for (let step = 0; step < top1.basic.length - m; step++) {
          node = node.children.get(top1.basic[m + step]);
          if (!node) break;
          if (step + 1 >= 2 && node.compound !== null) {
            const cStart = basicOffsets[m];
            const cEnd = basicOffsets[m + step + 1];
            const skey = `${cStart}:${cEnd}`;
            let cohesion = 0;
            for (let t = 0; t < step; t++) {
              const inner = this.pairCount.get(top1.basic[m + t]);
              if (inner) cohesion += inner.get(top1.basic[m + t + 1]) || 0;
            }
            compoundArcs.push({
              start: cStart,
              end: cEnd,
              word: node.compound,
              basics: top1.basic.slice(m, m + step + 1),
              cohesion,
              isWinner: chosenCompSpans.has(skey),
            });
          }
        }
      }

      return {
        chars,
        candidates: cands,
        basicEdges,
        compoundArcs,
        alignments,
        transitions,
      };
    }

    static buildDict(words) {
      const uSet = new Set();
      for (const raw of words) {
        const s = (raw || "").trim();
        if (Array.from(s).length >= 2) uSet.add(s);
      }
      const cleaned = Array.from(uSet).sort(compareCodepoints);
      const trie = buildCharTrie(cleaned);
      const unbreakable = [];
      const breakable = [];

      for (const w of cleaned) {
        const chars = Array.from(w);
        const cps = chars.map((c) => c.codePointAt(0));
        const L = cps.length;
        const memo = new Map();

        const dfs = (pos) => {
          if (pos === L) return [[]];
          if (memo.has(pos)) return memo.get(pos);
          const res = [];
          let node = trie;
          for (let k = pos; k < L; k++) {
            node = node.children.get(cps[k]);
            if (!node) break;
            if (node.isEnd) {
              const endJ = k + 1;
              if (pos === 0 && endJ === L) continue;
              const tok = chars.slice(pos, endJ).join("");
              for (const tail of dfs(endJ)) {
                res.push([tok].concat(tail));
              }
            }
          }
          memo.set(pos, res);
          return res;
        };

        const decomps = dfs(0).filter((seq) => seq.length >= 2);
        if (decomps.length > 0) {
          const joinedSet = new Set(decomps.map((seq) => seq.join("|")));
          const sortedJoined = Array.from(joinedSet).sort(compareCodepoints);
          for (const js of sortedJoined) {
            breakable.push(`${w}:${js}`);
          }
        } else {
          unbreakable.push(w);
        }
      }

      return { unbreakable, breakable };
    }

    trainAndSegment(corpusLines, increment, text, topK = 5) {
      const inc = Math.max(1, increment || 1);
      const pc = new Map();
      for (const [fw, rm] of this.pairCount.entries()) {
        pc.set(fw, new Map(rm));
      }
      const ft = new Map(this.frontTotal);
      const newWords = [];
      const newSet = new Set();

      for (const line of corpusLines) {
        const clauses = splitWhitespaceChunks(line || "");
        for (const clause of clauses) {
          const trimmed = clause.replace(/^\|+|\|+$/g, "");
          const rawToks = trimmed.split("|").filter(Boolean);
          const expanded = [];
          for (const t of rawToks) {
            if (this.compoundToBasic.has(t)) {
              expanded.push(...this.compoundToBasic.get(t));
            } else {
              expanded.push(t);
              if (
                !this.baseUnbreakableSet.has(t) &&
                Array.from(t).length >= 2 &&
                !newSet.has(t)
              ) {
                newSet.add(t);
                newWords.push(t);
              }
            }
          }
          for (let i = 0; i < expanded.length - 1; i++) {
            const fw = expanded[i];
            const rw = expanded[i + 1];
            let inner = pc.get(fw);
            if (!inner) {
              inner = new Map();
              pc.set(fw, inner);
            }
            inner.set(rw, (inner.get(rw) || 0) + inc);
            ft.set(fw, (ft.get(fw) || 0) + inc);
          }
        }
      }

      return this.segment(text, {
        topK,
        addedWords: newWords,
        pairCountOverride: pc,
        frontTotalOverride: ft,
      });
    }

    evaluate(goldLines) {
      let correctSpans = 0;
      let predSpans = 0;
      let goldSpans = 0;

      for (const line of goldLines) {
        const clauses = splitWhitespaceChunks(line || "");
        for (const clause of clauses) {
          const trimmed = clause.replace(/^\|+|\|+$/g, "");
          const gToks = trimmed.split("|").filter(Boolean);
          if (gToks.length === 0) continue;
          const raw = gToks.join("");
          const seg = this.segment(raw, { topK: 1 });
          const pToks = seg.compound_tokens;

          const gSet = new Set();
          let pos = 0;
          for (const t of gToks) {
            const ln = Array.from(t).length;
            gSet.add(`${pos}:${pos + ln}`);
            pos += ln;
          }

          const pSet = new Set();
          pos = 0;
          for (const t of pToks) {
            const ln = Array.from(t).length;
            pSet.add(`${pos}:${pos + ln}`);
            pos += ln;
          }

          goldSpans += gSet.size;
          predSpans += pSet.size;
          for (const sp of gSet) {
            if (pSet.has(sp)) correctSpans++;
          }
        }
      }

      return {
        correct_spans: correctSpans,
        pred_spans: predSpans,
        gold_spans: goldSpans,
      };
    }
  }

  return { TwsEngine, compareCodepoints };
});
