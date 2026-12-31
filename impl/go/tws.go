// Package tws implements the TWS v2 Thai Word Segmentation Engine using only
// the Go standard library (zero external dependencies).
package tws

import (
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

const (
	DefaultLogProb      int64 = -6_907_755
	WordBoundaryPenalty int64 = -250_000
	OovPenalty          int64 = -20_000_000
	OovCharPenalty      int64 = -500_000
)

func isWhitespace(cp rune) bool {
	return cp == 0x20 || cp == 0x09 || cp == 0x0A || cp == 0x0D
}

func isThaiChar(cp rune) bool {
	return cp >= 0x0E01 && cp <= 0x0E5B
}

func isNonPrefix(cp rune) bool {
	return (cp >= 0x0E30 && cp <= 0x0E3A) || cp == 0x0E45 || (cp >= 0x0E47 && cp <= 0x0E4E)
}

func isLeadingThaiVowel(cp rune) bool {
	return cp >= 0x0E40 && cp <= 0x0E44
}

func isAsciiDigit(cp rune) bool {
	return cp >= 0x30 && cp <= 0x39
}

func isThaiDigit(cp rune) bool {
	return cp >= 0x0E50 && cp <= 0x0E59
}

func isAsciiAlpha(cp rune) bool {
	return (cp >= 0x41 && cp <= 0x5A) || (cp >= 0x61 && cp <= 0x7A)
}

func asciiLower(cp rune) rune {
	if cp >= 0x41 && cp <= 0x5A {
		return cp + 32
	}
	return cp
}

func isValidBoundary(cps []rune, pos int) bool {
	n := len(cps)
	if pos == 0 || pos == n {
		return true
	}
	if isNonPrefix(cps[pos]) {
		return false
	}
	if isLeadingThaiVowel(cps[pos-1]) {
		return false
	}
	if pos+1 < n && isThaiChar(cps[pos]) && cps[pos+1] == 0x0E4C {
		return false
	}
	return true
}

func startsWithURL(cps []rune, i int) bool {
	rem := len(cps) - i
	if rem >= 7 &&
		asciiLower(cps[i]) == 'h' &&
		asciiLower(cps[i+1]) == 't' &&
		asciiLower(cps[i+2]) == 't' &&
		asciiLower(cps[i+3]) == 'p' &&
		cps[i+4] == ':' &&
		cps[i+5] == '/' &&
		cps[i+6] == '/' {
		return true
	}
	if rem >= 8 &&
		asciiLower(cps[i]) == 'h' &&
		asciiLower(cps[i+1]) == 't' &&
		asciiLower(cps[i+2]) == 't' &&
		asciiLower(cps[i+3]) == 'p' &&
		asciiLower(cps[i+4]) == 's' &&
		cps[i+5] == ':' &&
		cps[i+6] == '/' &&
		cps[i+7] == '/' {
		return true
	}
	if rem >= 4 &&
		asciiLower(cps[i]) == 'w' &&
		asciiLower(cps[i+1]) == 'w' &&
		asciiLower(cps[i+2]) == 'w' &&
		cps[i+3] == '.' {
		return true
	}
	return false
}

func splitWhitespaceChunks(s string) []string {
	chunks := make([]string, 0)
	var buf []rune
	for _, r := range s {
		if isWhitespace(r) {
			if len(buf) > 0 {
				chunks = append(chunks, string(buf))
				buf = buf[:0]
			}
		} else {
			buf = append(buf, r)
		}
	}
	if len(buf) > 0 {
		chunks = append(chunks, string(buf))
	}
	return chunks
}

type charTrieNode struct {
	children map[rune]*charTrieNode
	isEnd    bool
}

func newCharTrieNode() *charTrieNode {
	return &charTrieNode{
		children: make(map[rune]*charTrieNode),
	}
}

func buildCharTrie(words []string) *charTrieNode {
	root := newCharTrieNode()
	for _, w := range words {
		if w == "" {
			continue
		}
		node := root
		for _, r := range w {
			nxt, ok := node.children[r]
			if !ok {
				nxt = newCharTrieNode()
				node.children[r] = nxt
			}
			node = nxt
		}
		node.isEnd = true
	}
	return root
}

type compoundTrieNode struct {
	children    map[string]*compoundTrieNode
	compound    string
	hasCompound bool
}

func newCompoundTrieNode() *compoundTrieNode {
	return &compoundTrieNode{
		children: make(map[string]*compoundTrieNode),
	}
}

func buildCompoundTrie(breakableLines []string, removedSet map[string]bool) (*compoundTrieNode, map[string][]string) {
	root := newCompoundTrieNode()
	reverseMap := make(map[string][]string)
	sorted := make([]string, len(breakableLines))
	copy(sorted, breakableLines)
	sort.Strings(sorted)

	for _, line := range sorted {
		idx := strings.IndexByte(line, ':')
		if idx < 0 {
			continue
		}
		comp := line[:idx]
		rhs := line[idx+1:]
		if comp == "" {
			continue
		}
		if removedSet != nil && removedSet[comp] {
			continue
		}
		rawParts := strings.Split(rhs, "|")
		parts := make([]string, 0, len(rawParts))
		skipPart := false
		for _, p := range rawParts {
			if p != "" {
				if removedSet != nil && removedSet[p] {
					skipPart = true
					break
				}
				parts = append(parts, p)
			}
		}
		if skipPart || len(parts) < 2 {
			continue
		}
		node := root
		for _, part := range parts {
			nxt, ok := node.children[part]
			if !ok {
				nxt = newCompoundTrieNode()
				node.children[part] = nxt
			}
			node = nxt
		}
		if !node.hasCompound {
			node.compound = comp
			node.hasCompound = true
		}
		if _, exists := reverseMap[comp]; !exists {
			reverseMap[comp] = parts
		}
	}
	return root, reverseMap
}

type pathCand struct {
	tokens   []string
	joined   string
	score    int64
	oovCount int
}

func sortPathCands(cands []pathCand) {
	sort.Slice(cands, func(i, j int) bool {
		if cands[i].oovCount != cands[j].oovCount {
			return cands[i].oovCount < cands[j].oovCount
		}
		if cands[i].score != cands[j].score {
			return cands[i].score > cands[j].score
		}
		return cands[i].joined < cands[j].joined
	})
}

type latticeEdge struct {
	start int
	end   int
	word  string
	isOov bool
	paths []pathCand
}

// CandidateResult represents a single ranked candidate segmentation for a chunk.
type CandidateResult struct {
	Basic    []string `json:"basic"`
	Compound []string `json:"compound"`
	Output   string   `json:"output"`
	Score    int64    `json:"score"`
	OovCount int      `json:"oov_count"`
}

// SentenceResult represents the segmentation output for one whitespace-delimited chunk.
type SentenceResult struct {
	Text       string            `json:"text"`
	Candidates []CandidateResult `json:"candidates"`
}

// SegmentResult represents the complete segmentation result across all chunks.
type SegmentResult struct {
	Output         string           `json:"output"`
	CompoundTokens []string         `json:"compound_tokens"`
	BasicTokens    []string         `json:"basic_tokens"`
	Top1Score      int64            `json:"top1_score"`
	Top1Oov        int              `json:"top1_oov"`
	Sentences      []SentenceResult `json:"sentences"`
}

// DictBuildResult holds decomposed two-level dictionary lists.
type DictBuildResult struct {
	Unbreakable []string `json:"unbreakable"`
	Breakable   []string `json:"breakable"`
}

// EvalResult holds exact character-span boundary evaluation counts.
type EvalResult struct {
	CorrectSpans int `json:"correct_spans"`
	PredSpans    int `json:"pred_spans"`
	GoldSpans    int `json:"gold_spans"`
}

// Engine holds lexical tries and bi-gram count tables for TWS v2.
type Engine struct {
	baseUnbreakable    []string
	baseUnbreakableSet map[string]bool
	baseBreakable      []string
	unbreakableTrie    *charTrieNode
	compoundTrie       *compoundTrieNode
	compoundToBasic    map[string][]string
	pairCount          map[string]map[string]int
	frontTotal         map[string]int
}

// NewEngine constructs an Engine from in-memory word lists and bi-gram counts.
func NewEngine(unbreakableWords []string, breakableLines []string, wordPairs map[string]map[string]int) *Engine {
	uSet := make(map[string]bool, len(unbreakableWords))
	for _, w := range unbreakableWords {
		s := strings.TrimSpace(w)
		if s != "" {
			uSet[s] = true
		}
	}
	baseU := make([]string, 0, len(uSet))
	for w := range uSet {
		baseU = append(baseU, w)
	}
	sort.Strings(baseU)

	bSet := make(map[string]bool, len(breakableLines))
	for _, l := range breakableLines {
		s := strings.TrimSpace(l)
		if strings.Contains(s, ":") {
			bSet[s] = true
		}
	}
	baseB := make([]string, 0, len(bSet))
	for l := range bSet {
		baseB = append(baseB, l)
	}
	sort.Strings(baseB)

	uTrie := buildCharTrie(baseU)
	cTrie, cRev := buildCompoundTrie(baseB, nil)

	pc := make(map[string]map[string]int, len(wordPairs))
	ft := make(map[string]int, len(wordPairs))
	for fw, rmap := range wordPairs {
		inner := make(map[string]int, len(rmap))
		tot := 0
		for rw, cnt := range rmap {
			if cnt > 0 {
				inner[rw] = cnt
				tot += cnt
			}
		}
		if tot > 0 {
			pc[fw] = inner
			ft[fw] = tot
		}
	}

	return &Engine{
		baseUnbreakable:    baseU,
		baseUnbreakableSet: uSet,
		baseBreakable:      baseB,
		unbreakableTrie:    uTrie,
		compoundTrie:       cTrie,
		compoundToBasic:    cRev,
		pairCount:          pc,
		frontTotal:         ft,
	}
}

// FromDataDir loads dict_unbreakable.txt, dict_breakable.txt, and word_pairs.tsv.
func FromDataDir(dataDir string) (*Engine, error) {
	uBytes, err := os.ReadFile(filepath.Join(dataDir, "dict_unbreakable.txt"))
	if err != nil {
		return nil, err
	}
	bBytes, err := os.ReadFile(filepath.Join(dataDir, "dict_breakable.txt"))
	if err != nil {
		return nil, err
	}
	unbreakable := strings.Split(strings.ReplaceAll(string(uBytes), "\r\n", "\n"), "\n")
	breakable := strings.Split(strings.ReplaceAll(string(bBytes), "\r\n", "\n"), "\n")

	pairs := make(map[string]map[string]int)
	wpPath := filepath.Join(dataDir, "word_pairs.tsv")
	if wpBytes, err := os.ReadFile(wpPath); err == nil {
		lines := strings.Split(strings.ReplaceAll(string(wpBytes), "\r\n", "\n"), "\n")
		for _, raw := range lines {
			line := strings.TrimSpace(raw)
			if line == "" {
				continue
			}
			cols := strings.Split(line, "\t")
			if len(cols) != 3 || cols[0] == "front_word" {
				continue
			}
			cnt, err := strconv.Atoi(cols[2])
			if err != nil || cnt <= 0 || cols[0] == "" || cols[1] == "" {
				continue
			}
			inner, ok := pairs[cols[0]]
			if !ok {
				inner = make(map[string]int)
				pairs[cols[0]] = inner
			}
			inner[cols[1]] = cnt
		}
	}

	return NewEngine(unbreakable, breakable, pairs), nil
}

func transitionScore(prevWord, currWord string, isOov bool, pairCount map[string]map[string]int, frontTotal map[string]int) int64 {
	if isOov {
		return DefaultLogProb + WordBoundaryPenalty + OovPenalty + OovCharPenalty*int64(len([]rune(currWord)))
	}
	tot := frontTotal[prevWord]
	var logp int64
	if tot > 0 {
		c := 0
		if inner, ok := pairCount[prevWord]; ok {
			c = inner[currWord]
		}
		p := (float64(c) + 0.1) / (float64(tot) + 100.0)
		logp = int64(math.Log(p) * 1_000_000.0)
	} else {
		logp = DefaultLogProb
	}
	return logp + WordBoundaryPenalty
}

func mergeCompounds(basic []string, compTrie *compoundTrieNode, pairCount map[string]map[string]int) []string {
	M := len(basic)
	if M == 0 {
		return make([]string, 0)
	}
	dpScore := make([]int64, M+1)
	dpNext := make([]int, M+1)
	for i := range dpNext {
		dpNext[i] = M
	}
	dpWord := make([]string, M+1)

	for m := M - 1; m >= 0; m-- {
		bestS := dpScore[m+1]
		bestN := m + 1
		bestW := basic[m]

		node := compTrie
		for step := 0; step < M-m; step++ {
			nxt, ok := node.children[basic[m+step]]
			if !ok {
				break
			}
			node = nxt
			length := step + 1
			if length >= 2 && node.hasCompound {
				var cohesion int64
				for t := 0; t < length-1; t++ {
					if inner, ok := pairCount[basic[m+t]]; ok {
						cohesion += int64(inner[basic[m+t+1]])
					}
				}
				candS := int64(length-1)*1_000_000 + cohesion + dpScore[m+length]
				if candS > bestS || (candS == bestS && (m+length) > bestN) {
					bestS = candS
					bestN = m + length
					bestW = node.compound
				}
			}
		}

		dpScore[m] = bestS
		dpNext[m] = bestN
		dpWord[m] = bestW
	}

	out := make([]string, 0, M)
	idx := 0
	for idx < M {
		out = append(out, dpWord[idx])
		idx = dpNext[idx]
	}
	return out
}

func (e *Engine) segmentChunk(
	chunk string,
	topK int,
	charTrie *charTrieNode,
	compTrie *compoundTrieNode,
	pairCount map[string]map[string]int,
	frontTotal map[string]int,
) []CandidateResult {
	cps := []rune(chunk)
	L := len(cps)
	if L == 0 {
		return make([]CandidateResult, 0)
	}

	knownEnds := make([]map[int]bool, L)
	for i := 0; i < L; i++ {
		knownEnds[i] = make(map[int]bool)
	}
	addKnown := func(iPos, jPos int) {
		if jPos > iPos && jPos <= L && isValidBoundary(cps, jPos) {
			knownEnds[iPos][jPos] = true
		}
	}

	for i := 0; i < L; i++ {
		if !isValidBoundary(cps, i) {
			continue
		}

		if startsWithURL(cps, i) {
			addKnown(i, L)
			continue
		}

		node := charTrie
		for k := i; k < L; k++ {
			nxt, ok := node.children[cps[k]]
			if !ok {
				break
			}
			node = nxt
			if node.isEnd {
				addKnown(i, k+1)
			}
		}

		if isAsciiDigit(cps[i]) {
			j := i + 1
			for j < L {
				if isAsciiDigit(cps[j]) {
					j++
				} else if (cps[j] == '.' || cps[j] == ',') && (j+1 < L) && isAsciiDigit(cps[j+1]) {
					j++
				} else {
					break
				}
			}
			addKnown(i, j)
		} else if isThaiDigit(cps[i]) {
			j := i + 1
			for j < L && isThaiDigit(cps[j]) {
				j++
			}
			addKnown(i, j)
		}

		if isAsciiAlpha(cps[i]) {
			j := i + 1
			for j < L && (isAsciiAlpha(cps[j]) || isAsciiDigit(cps[j]) || cps[j] == '_') {
				j++
			}
			addKnown(i, j)
		}

		if cps[i] == 0x0E46 || cps[i] == 0x0E2F {
			addKnown(i, i+1)
		}

		if isThaiChar(cps[i]) && (i+2 < L) && cps[i] == cps[i+1] && cps[i] == cps[i+2] {
			j := i + 3
			for j < L && cps[j] == cps[i] {
				j++
			}
			addKnown(i, j)
		}

		if !isThaiChar(cps[i]) && !isAsciiAlpha(cps[i]) && !isAsciiDigit(cps[i]) {
			if cps[i] == '#' || cps[i] == '@' {
				addKnown(i, i+1)
			} else {
				j := i + 1
				for j < L &&
					!isThaiChar(cps[j]) &&
					!isAsciiAlpha(cps[j]) &&
					!isAsciiDigit(cps[j]) &&
					(cps[j] == cps[i] || cps[j] >= 0x1F000 || cps[j] == 0xFE0F || cps[j] == 0x200D) {
					j++
				}
				addKnown(i, j)
			}
		}
	}

	hasKnown := make([]bool, L)
	for i := 0; i < L; i++ {
		hasKnown[i] = len(knownEnds[i]) > 0
	}

	edgesFrom := make([][]*latticeEdge, L)
	edgesEndingAt := make([][]*latticeEdge, L+1)

	for i := 0; i < L; i++ {
		if hasKnown[i] {
			js := make([]int, 0, len(knownEnds[i]))
			for j := range knownEnds[i] {
				js = append(js, j)
			}
			sort.Ints(js)
			for _, j := range js {
				ed := &latticeEdge{
					start: i,
					end:   j,
					word:  string(cps[i:j]),
					isOov: false,
				}
				edgesFrom[i] = append(edgesFrom[i], ed)
				edgesEndingAt[j] = append(edgesEndingAt[j], ed)
			}
		} else if isValidBoundary(cps, i) {
			targetJ := L
			for candJ := i + 1; candJ <= L; candJ++ {
				if isValidBoundary(cps, candJ) && (candJ == L || hasKnown[candJ]) {
					targetJ = candJ
					break
				}
			}
			ed := &latticeEdge{
				start: i,
				end:   targetJ,
				word:  string(cps[i:targetJ]),
				isOov: true,
			}
			edgesFrom[i] = append(edgesFrom[i], ed)
			edgesEndingAt[targetJ] = append(edgesEndingAt[targetJ], ed)
		}
	}

	startEdge := &latticeEdge{
		start: 0,
		end:   0,
		word:  "<BOS>",
		isOov: false,
		paths: []pathCand{
			{
				tokens:   make([]string, 0),
				joined:   "",
				score:    0,
				oovCount: 0,
			},
		},
	}

	for pos := 0; pos < L; pos++ {
		var incoming []*latticeEdge
		if pos == 0 {
			incoming = []*latticeEdge{startEdge}
		} else {
			incoming = edgesEndingAt[pos]
		}
		if len(incoming) == 0 {
			continue
		}
		for _, outE := range edgesFrom[pos] {
			cands := make([]pathCand, 0)
			for _, inE := range incoming {
				if len(inE.paths) == 0 {
					continue
				}
				stepS := transitionScore(inE.word, outE.word, outE.isOov, pairCount, frontTotal)
				oovInc := 0
				if outE.isOov {
					oovInc = 1
				}
				for _, p := range inE.paths {
					ntoks := make([]string, len(p.tokens)+1)
					copy(ntoks, p.tokens)
					ntoks[len(p.tokens)] = outE.word
					var njoin string
					if p.joined == "" {
						njoin = outE.word
					} else {
						njoin = p.joined + "|" + outE.word
					}
					cands = append(cands, pathCand{
						tokens:   ntoks,
						joined:   njoin,
						score:    p.score + stepS,
						oovCount: p.oovCount + oovInc,
					})
				}
			}
			if len(cands) > 0 {
				sortPathCands(cands)
				if len(cands) > topK {
					cands = cands[:topK]
				}
				outE.paths = cands
			}
		}
	}

	finalCands := make([]pathCand, 0)
	for _, inE := range edgesEndingAt[L] {
		finalCands = append(finalCands, inE.paths...)
	}
	sortPathCands(finalCands)
	if len(finalCands) > topK {
		finalCands = finalCands[:topK]
	}

	results := make([]CandidateResult, 0, len(finalCands))
	for _, fc := range finalCands {
		compToks := mergeCompounds(fc.tokens, compTrie, pairCount)
		basicToks := fc.tokens
		if basicToks == nil {
			basicToks = make([]string, 0)
		}
		results = append(results, CandidateResult{
			Basic:    basicToks,
			Compound: compToks,
			Output:   strings.Join(compToks, "|"),
			Score:    fc.score,
			OovCount: fc.oovCount,
		})
	}
	return results
}

// Segment segments text using default or custom lexical overrides.
func (e *Engine) Segment(text string, topK int, addedWords []string, removedWords []string) SegmentResult {
	return e.segmentInternal(text, topK, addedWords, removedWords, nil, nil)
}

func (e *Engine) segmentInternal(
	text string,
	topK int,
	addedWords []string,
	removedWords []string,
	pcOverride map[string]map[string]int,
	ftOverride map[string]int,
) SegmentResult {
	if topK < 1 {
		topK = 1
	}

	addList := make([]string, 0, len(addedWords))
	for _, w := range addedWords {
		s := strings.TrimSpace(w)
		if s != "" {
			addList = append(addList, s)
		}
	}
	remSet := make(map[string]bool, len(removedWords))
	for _, w := range removedWords {
		s := strings.TrimSpace(w)
		if s != "" {
			remSet[s] = true
		}
	}

	charTrie := e.unbreakableTrie
	compTrie := e.compoundTrie
	if len(addList) > 0 || len(remSet) > 0 {
		effWords := make([]string, 0, len(e.baseUnbreakable)+len(addList))
		for _, w := range e.baseUnbreakable {
			if !remSet[w] {
				effWords = append(effWords, w)
			}
		}
		for _, w := range addList {
			if !remSet[w] {
				effWords = append(effWords, w)
			}
		}
		charTrie = buildCharTrie(effWords)
		var remArg map[string]bool
		if len(remSet) > 0 {
			remArg = remSet
		}
		compTrie, _ = buildCompoundTrie(e.baseBreakable, remArg)
	}

	pc := e.pairCount
	if pcOverride != nil {
		pc = pcOverride
	}
	ft := e.frontTotal
	if ftOverride != nil {
		ft = ftOverride
	}

	chunks := splitWhitespaceChunks(text)
	sentences := make([]SentenceResult, 0, len(chunks))
	allBasic := make([]string, 0)
	allCompound := make([]string, 0)
	bestOutputs := make([]string, 0, len(chunks))
	var totalScore int64
	totalOov := 0

	for _, chStr := range chunks {
		cands := e.segmentChunk(chStr, topK, charTrie, compTrie, pc, ft)
		sentences = append(sentences, SentenceResult{
			Text:       chStr,
			Candidates: cands,
		})
		if len(cands) > 0 {
			top1 := cands[0]
			allBasic = append(allBasic, top1.Basic...)
			allCompound = append(allCompound, top1.Compound...)
			bestOutputs = append(bestOutputs, top1.Output)
			totalScore += top1.Score
			totalOov += top1.OovCount
		}
	}

	return SegmentResult{
		Output:         strings.Join(bestOutputs, "| |"),
		CompoundTokens: allCompound,
		BasicTokens:    allBasic,
		Top1Score:      totalScore,
		Top1Oov:        totalOov,
		Sentences:      sentences,
	}
}

// BuildDict decomposes a raw dictionary into unbreakable basic words and breakable compound mappings.
func BuildDict(words []string) DictBuildResult {
	uSet := make(map[string]bool, len(words))
	for _, raw := range words {
		s := strings.TrimSpace(raw)
		if len([]rune(s)) >= 2 {
			uSet[s] = true
		}
	}
	cleaned := make([]string, 0, len(uSet))
	for w := range uSet {
		cleaned = append(cleaned, w)
	}
	sort.Strings(cleaned)

	trie := buildCharTrie(cleaned)
	unbreakable := make([]string, 0)
	breakable := make([]string, 0)

	for _, w := range cleaned {
		cps := []rune(w)
		L := len(cps)
		memo := make(map[int][][]string)

		var dfs func(pos int) [][]string
		dfs = func(pos int) [][]string {
			if pos == L {
				return [][]string{{}}
			}
			if cached, ok := memo[pos]; ok {
				return cached
			}
			res := make([][]string, 0)
			node := trie
			for k := pos; k < L; k++ {
				nxt, ok := node.children[cps[k]]
				if !ok {
					break
				}
				node = nxt
				if node.isEnd {
					endJ := k + 1
					if pos == 0 && endJ == L {
						continue
					}
					tok := string(cps[pos:endJ])
					for _, tail := range dfs(endJ) {
						seq := make([]string, 1+len(tail))
						seq[0] = tok
						copy(seq[1:], tail)
						res = append(res, seq)
					}
				}
			}
			memo[pos] = res
			return res
		}

		allSeqs := dfs(0)
		joinedSet := make(map[string]bool)
		for _, seq := range allSeqs {
			if len(seq) >= 2 {
				joinedSet[strings.Join(seq, "|")] = true
			}
		}
		if len(joinedSet) > 0 {
			sortedJoined := make([]string, 0, len(joinedSet))
			for js := range joinedSet {
				sortedJoined = append(sortedJoined, js)
			}
			sort.Strings(sortedJoined)
			for _, js := range sortedJoined {
				breakable = append(breakable, w+":"+js)
			}
		} else {
			unbreakable = append(unbreakable, w)
		}
	}

	return DictBuildResult{
		Unbreakable: unbreakable,
		Breakable:   breakable,
	}
}

// TrainAndSegment learns online bi-grams and OOV tokens from a |-delimited corpus and segments text.
func (e *Engine) TrainAndSegment(corpusLines []string, increment int, text string, topK int) SegmentResult {
	inc := increment
	if inc < 1 {
		inc = 1
	}

	pc := make(map[string]map[string]int, len(e.pairCount))
	for fw, rm := range e.pairCount {
		cpMap := make(map[string]int, len(rm))
		for rw, cnt := range rm {
			cpMap[rw] = cnt
		}
		pc[fw] = cpMap
	}
	ft := make(map[string]int, len(e.frontTotal))
	for fw, tot := range e.frontTotal {
		ft[fw] = tot
	}

	newWords := make([]string, 0)
	newSet := make(map[string]bool)

	for _, line := range corpusLines {
		clauses := splitWhitespaceChunks(line)
		for _, clause := range clauses {
			trimmed := strings.Trim(clause, "|")
			parts := strings.Split(trimmed, "|")
			expanded := make([]string, 0, len(parts))
			for _, t := range parts {
				if t == "" {
					continue
				}
				if basicParts, ok := e.compoundToBasic[t]; ok {
					expanded = append(expanded, basicParts...)
				} else {
					expanded = append(expanded, t)
					if !e.baseUnbreakableSet[t] && len([]rune(t)) >= 2 && !newSet[t] {
						newSet[t] = true
						newWords = append(newWords, t)
					}
				}
			}
			for i := 0; i < len(expanded)-1; i++ {
				fw := expanded[i]
				rw := expanded[i+1]
				inner, ok := pc[fw]
				if !ok {
					inner = make(map[string]int)
					pc[fw] = inner
				}
				inner[rw] += inc
				ft[fw] += inc
			}
		}
	}

	return e.segmentInternal(text, topK, newWords, nil, pc, ft)
}

// Evaluate computes exact character-span boundary counts on a |-delimited gold corpus.
func (e *Engine) Evaluate(goldLines []string) EvalResult {
	correctSpans := 0
	predSpans := 0
	goldSpans := 0

	for _, line := range goldLines {
		clauses := splitWhitespaceChunks(line)
		for _, clause := range clauses {
			trimmed := strings.Trim(clause, "|")
			rawParts := strings.Split(trimmed, "|")
			gToks := make([]string, 0, len(rawParts))
			for _, t := range rawParts {
				if t != "" {
					gToks = append(gToks, t)
				}
			}
			if len(gToks) == 0 {
				continue
			}
			raw := strings.Join(gToks, "")
			seg := e.Segment(raw, 1, nil, nil)
			pToks := seg.CompoundTokens

			gSet := make(map[[2]int]bool, len(gToks))
			pos := 0
			for _, t := range gToks {
				ln := len([]rune(t))
				gSet[[2]int{pos, pos + ln}] = true
				pos += ln
			}

			pSet := make(map[[2]int]bool, len(pToks))
			pos = 0
			for _, t := range pToks {
				ln := len([]rune(t))
				pSet[[2]int{pos, pos + ln}] = true
				pos += ln
			}

			goldSpans += len(gSet)
			predSpans += len(pSet)
			for sp := range gSet {
				if pSet[sp] {
					correctSpans++
				}
			}
		}
	}

	return EvalResult{
		CorrectSpans: correctSpans,
		PredSpans:    predSpans,
		GoldSpans:    goldSpans,
	}
}
