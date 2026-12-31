<?php
declare(strict_types=1);

/**
 * TWS v2 Core Engine — Pure PHP 8.x Zero-Dependency Reference Implementation.
 */

final class CharTrieNode
{
    /** @var array<int, CharTrieNode> */
    public array $children = [];
    public bool $isEnd = false;
}

final class CompoundTrieNode
{
    /** @var array<string, CompoundTrieNode> */
    public array $children = [];
    public ?string $compound = null;
}

final class PathCand
{
    /** @param list<string> $tokens */
    public function __construct(
        public array $tokens,
        public string $joined,
        public int $score,
        public int $oovCount,
    ) {}
}

final class LatticeEdge
{
    /** @var list<PathCand> */
    public array $paths = [];

    public function __construct(
        public int $start,
        public int $end,
        public string $word,
        public bool $isOov,
    ) {}
}

final class TwsEngine
{
    private const DEFAULT_LOG_PROB = -6_907_755;
    private const WORD_BOUNDARY_PENALTY = -250_000;
    private const OOV_PENALTY = -20_000_000;
    private const OOV_CHAR_PENALTY = -500_000;

    /** @var list<string> */
    private array $baseUnbreakable = [];
    /** @var array<string, bool> */
    private array $baseUnbreakableSet = [];
    /** @var list<string> */
    private array $baseBreakable = [];
    private CharTrieNode $unbreakableTrie;
    private CompoundTrieNode $compoundTrie;
    /** @var array<string, list<string>> */
    private array $compoundToBasic = [];
    /** @var array<string, array<string, int>> */
    private array $pairCount = [];
    /** @var array<string, int> */
    private array $frontTotal = [];

    /**
     * Note: prefix string keys in associative arrays with "_" whenever a Thai/number word
     * could look like an integer ("0", "194"), preventing PHP's int-key coercion!
     */
    private static function sk(string $w): string
    {
        return '_' . $w;
    }

    /**
     * @param list<string> $unbreakableWords
     * @param list<string> $breakableLines
     * @param list<array{0:string,1:string,2:int}> $wordPairs
     */
    public function __construct(array $unbreakableWords, array $breakableLines, array $wordPairs)
    {
        $uMap = [];
        foreach ($unbreakableWords as $w) {
            $s = trim($w);
            if ($s !== '') {
                $uMap[self::sk($s)] = $s;
            }
        }
        $uList = array_values($uMap);
        sort($uList, SORT_STRING);
        $this->baseUnbreakable = $uList;
        foreach ($uList as $w) {
            $this->baseUnbreakableSet[self::sk($w)] = true;
        }

        $bMap = [];
        foreach ($breakableLines as $l) {
            $s = trim($l);
            if (str_contains($s, ':')) {
                $bMap[self::sk($s)] = $s;
            }
        }
        $bList = array_values($bMap);
        sort($bList, SORT_STRING);
        $this->baseBreakable = $bList;

        $this->unbreakableTrie = self::buildCharTrie($this->baseUnbreakable);
        [$this->compoundTrie, $this->compoundToBasic] = self::buildCompoundTrie($this->baseBreakable, null);

        foreach ($wordPairs as $row) {
            [$fw, $rw, $cnt] = $row;
            if ($fw !== '' && $rw !== '' && $cnt > 0) {
                $fk = self::sk($fw);
                $rk = self::sk($rw);
                $this->pairCount[$fk][$rk] = $cnt;
                $this->frontTotal[$fk] = ($this->frontTotal[$fk] ?? 0) + $cnt;
            }
        }
    }

    public static function fromDataDir(string $dataDir): self
    {
        $uRaw = file_get_contents($dataDir . '/dict_unbreakable.txt') ?: '';
        $bRaw = file_get_contents($dataDir . '/dict_breakable.txt') ?: '';
        $unbreakable = preg_split('/\r?\n/', $uRaw) ?: [];
        $breakable = preg_split('/\r?\n/', $bRaw) ?: [];

        $pairs = [];
        $wpFile = $dataDir . '/word_pairs.tsv';
        if (is_file($wpFile)) {
            $lines = preg_split('/\r?\n/', file_get_contents($wpFile) ?: '') ?: [];
            foreach ($lines as $raw) {
                $s = trim($raw);
                if ($s === '') {
                    continue;
                }
                $cols = explode("\t", $s);
                if (count($cols) !== 3 || $cols[0] === 'front_word') {
                    continue;
                }
                $cnt = (int)$cols[2];
                if ($cols[0] !== '' && $cols[1] !== '' && $cnt > 0) {
                    $pairs[] = [$cols[0], $cols[1], $cnt];
                }
            }
        }
        return new self($unbreakable, $breakable, $pairs);
    }

    private static function isWhitespace(int $cp): bool
    {
        return $cp === 0x20 || $cp === 0x09 || $cp === 0x0A || $cp === 0x0D;
    }

    private static function isThaiChar(int $cp): bool
    {
        return $cp >= 0x0E01 && $cp <= 0x0E5B;
    }

    private static function isNonPrefix(int $cp): bool
    {
        return ($cp >= 0x0E30 && $cp <= 0x0E3A) || $cp === 0x0E45 || ($cp >= 0x0E47 && $cp <= 0x0E4E);
    }

    private static function isLeadingThaiVowel(int $cp): bool
    {
        return $cp >= 0x0E40 && $cp <= 0x0E44;
    }

    private static function isAsciiDigit(int $cp): bool
    {
        return $cp >= 0x30 && $cp <= 0x39;
    }

    private static function isThaiDigit(int $cp): bool
    {
        return $cp >= 0x0E50 && $cp <= 0x0E59;
    }

    private static function isAsciiAlpha(int $cp): bool
    {
        return ($cp >= 0x41 && $cp <= 0x5A) || ($cp >= 0x61 && $cp <= 0x7A);
    }

    private static function asciiLower(int $cp): int
    {
        return ($cp >= 0x41 && $cp <= 0x5A) ? ($cp + 32) : $cp;
    }

    /** @param list<int> $cps */
    private static function isValidBoundary(array $cps, int $pos): bool
    {
        $n = count($cps);
        if ($pos === 0 || $pos === $n) {
            return true;
        }
        if (self::isNonPrefix($cps[$pos])) {
            return false;
        }
        if (self::isLeadingThaiVowel($cps[$pos - 1])) {
            return false;
        }
        if ($pos + 1 < $n && self::isThaiChar($cps[$pos]) && $cps[$pos + 1] === 0x0E4C) {
            return false;
        }
        return true;
    }

    /** @param list<int> $cps */
    private static function startsWithUrl(array $cps, int $i): bool
    {
        $rem = count($cps) - $i;
        if (
            $rem >= 7 &&
            self::asciiLower($cps[$i]) === 104 &&
            self::asciiLower($cps[$i + 1]) === 116 &&
            self::asciiLower($cps[$i + 2]) === 116 &&
            self::asciiLower($cps[$i + 3]) === 112 &&
            $cps[$i + 4] === 58 && $cps[$i + 5] === 47 && $cps[$i + 6] === 47
        ) {
            return true;
        }
        if (
            $rem >= 8 &&
            self::asciiLower($cps[$i]) === 104 &&
            self::asciiLower($cps[$i + 1]) === 116 &&
            self::asciiLower($cps[$i + 2]) === 116 &&
            self::asciiLower($cps[$i + 3]) === 112 &&
            self::asciiLower($cps[$i + 4]) === 115 &&
            $cps[$i + 5] === 58 && $cps[$i + 6] === 47 && $cps[$i + 7] === 47
        ) {
            return true;
        }
        if (
            $rem >= 4 &&
            self::asciiLower($cps[$i]) === 119 &&
            self::asciiLower($cps[$i + 1]) === 119 &&
            self::asciiLower($cps[$i + 2]) === 119 &&
            $cps[$i + 3] === 46
        ) {
            return true;
        }
        return false;
    }

    /** @param list<string> $words */
    private static function buildCharTrie(array $words): CharTrieNode
    {
        $root = new CharTrieNode();
        foreach ($words as $w) {
            if ($w === '') {
                continue;
            }
            $node = $root;
            $chars = mb_str_split($w, 1, 'UTF-8');
            foreach ($chars as $ch) {
                $cp = mb_ord($ch, 'UTF-8');
                if (!isset($node->children[$cp])) {
                    $node->children[$cp] = new CharTrieNode();
                }
                $node = $node->children[$cp];
            }
            $node->isEnd = true;
        }
        return $root;
    }

    /**
     * @param list<string> $breakableLines
     * @param ?array<string, bool> $removedSet
     * @return array{0:CompoundTrieNode, 1:array<string, list<string>>}
     */
    private static function buildCompoundTrie(array $breakableLines, ?array $removedSet): array
    {
        $root = new CompoundTrieNode();
        $reverseMap = [];
        $sorted = $breakableLines;
        sort($sorted, SORT_STRING);

        foreach ($sorted as $line) {
            $pos = strpos($line, ':');
            if ($pos === false) {
                continue;
            }
            $comp = substr($line, 0, $pos);
            $rhs = substr($line, $pos + 1);
            $ck = self::sk($comp);
            if ($comp === '' || ($removedSet !== null && isset($removedSet[$ck]))) {
                continue;
            }
            $rawParts = explode('|', $rhs);
            $parts = [];
            $blocked = false;
            foreach ($rawParts as $p) {
                if ($p !== '') {
                    if ($removedSet !== null && isset($removedSet[self::sk($p)])) {
                        $blocked = true;
                        break;
                    }
                    $parts[] = $p;
                }
            }
            if ($blocked || count($parts) < 2) {
                continue;
            }
            $node = $root;
            foreach ($parts as $part) {
                $pk = self::sk($part);
                if (!isset($node->children[$pk])) {
                    $node->children[$pk] = new CompoundTrieNode();
                }
                $node = $node->children[$pk];
            }
            if ($node->compound === null) {
                $node->compound = $comp;
            }
            if (!isset($reverseMap[$ck])) {
                $reverseMap[$ck] = $parts;
            }
        }
        return [$root, $reverseMap];
    }

    private static function compareCandidates(PathCand $a, PathCand $b): int
    {
        if ($a->oovCount !== $b->oovCount) {
            return $a->oovCount <=> $b->oovCount;
        }
        if ($a->score !== $b->score) {
            return $b->score <=> $a->score;
        }
        return strcmp($a->joined, $b->joined);
    }

    /**
     * @param array<string, array<string, int>> $pairCount
     * @param array<string, int> $frontTotal
     */
    private function transitionScore(
        string $prevWord,
        string $currWord,
        bool $isOov,
        array $pairCount,
        array $frontTotal,
    ): int {
        if ($isOov) {
            return self::DEFAULT_LOG_PROB
                + self::WORD_BOUNDARY_PENALTY
                + self::OOV_PENALTY
                + self::OOV_CHAR_PENALTY * mb_strlen($currWord, 'UTF-8');
        }
        $pk = self::sk($prevWord);
        $tot = $frontTotal[$pk] ?? 0;
        if ($tot > 0) {
            $ck = self::sk($currWord);
            $c = $pairCount[$pk][$ck] ?? 0;
            $p = ((float)$c + 0.1) / ((float)$tot + 100.0);
            $logp = (int)(log($p) * 1_000_000.0);
        } else {
            $logp = self::DEFAULT_LOG_PROB;
        }
        return $logp + self::WORD_BOUNDARY_PENALTY;
    }

    /**
     * @param list<string> $basic
     * @param array<string, array<string, int>> $pairCount
     * @return list<string>
     */
    private function mergeCompounds(array $basic, CompoundTrieNode $compTrie, array $pairCount): array
    {
        $M = count($basic);
        if ($M === 0) {
            return [];
        }
        $dpScore = array_fill(0, $M + 1, 0);
        $dpNext = array_fill(0, $M + 1, $M);
        $dpWord = array_fill(0, $M + 1, '');

        for ($m = $M - 1; $m >= 0; $m--) {
            $bestS = $dpScore[$m + 1];
            $bestN = $m + 1;
            $bestW = $basic[$m];

            $node = $compTrie;
            for ($step = 0; $step < $M - $m; $step++) {
                $pk = self::sk($basic[$m + $step]);
                if (!isset($node->children[$pk])) {
                    break;
                }
                $node = $node->children[$pk];
                $length = $step + 1;
                if ($length >= 2 && $node->compound !== null) {
                    $cohesion = 0;
                    for ($t = 0; $t < $length - 1; $t++) {
                        $fk = self::sk($basic[$m + $t]);
                        $rk = self::sk($basic[$m + $t + 1]);
                        $cohesion += $pairCount[$fk][$rk] ?? 0;
                    }
                    $candS = ($length - 1) * 1_000_000 + $cohesion + $dpScore[$m + $length];
                    if ($candS > $bestS || ($candS === $bestS && ($m + $length) > $bestN)) {
                        $bestS = $candS;
                        $bestN = $m + $length;
                        $bestW = $node->compound;
                    }
                }
            }
            $dpScore[$m] = $bestS;
            $dpNext[$m] = $bestN;
            $dpWord[$m] = $bestW;
        }

        $out = [];
        $idx = 0;
        while ($idx < $M) {
            $out[] = $dpWord[$idx];
            $idx = $dpNext[$idx];
        }
        return $out;
    }

    /**
     * @param array<string, array<string, int>> $pairCount
     * @param array<string, int> $frontTotal
     * @return list<array{basic:list<string>,compound:list<string>,output:string,score:int,oov_count:int}>
     */
    private function segmentChunk(
        string $chunk,
        int $topK,
        CharTrieNode $charTrie,
        CompoundTrieNode $compTrie,
        array $pairCount,
        array $frontTotal,
    ): array {
        $chars = mb_str_split($chunk, 1, 'UTF-8');
        $L = count($chars);
        if ($L === 0) {
            return [];
        }
        $cps = [];
        foreach ($chars as $ch) {
            $cps[] = mb_ord($ch, 'UTF-8');
        }

        /** @var list<array<int, bool>> $knownEnds */
        $knownEnds = array_fill(0, $L, []);
        $addKnown = static function (int $iPos, int $jPos) use (&$knownEnds, $cps, $L): void {
            if ($jPos > $iPos && $jPos <= $L && self::isValidBoundary($cps, $jPos)) {
                $knownEnds[$iPos][$jPos] = true;
            }
        };

        for ($i = 0; $i < $L; $i++) {
            if (!self::isValidBoundary($cps, $i)) {
                continue;
            }
            if (self::startsWithUrl($cps, $i)) {
                $addKnown($i, $L);
                continue;
            }

            $node = $charTrie;
            for ($k = $i; $k < $L; $k++) {
                $cp = $cps[$k];
                if (!isset($node->children[$cp])) {
                    break;
                }
                $node = $node->children[$cp];
                if ($node->isEnd) {
                    $addKnown($i, $k + 1);
                }
            }

            if (self::isAsciiDigit($cps[$i])) {
                $j = $i + 1;
                while ($j < $L) {
                    if (self::isAsciiDigit($cps[$j])) {
                        $j++;
                    } elseif (($cps[$j] === 0x2E || $cps[$j] === 0x2C) && ($j + 1 < $L) && self::isAsciiDigit($cps[$j + 1])) {
                        $j++;
                    } else {
                        break;
                    }
                }
                $addKnown($i, $j);
            } elseif (self::isThaiDigit($cps[$i])) {
                $j = $i + 1;
                while ($j < $L && self::isThaiDigit($cps[$j])) {
                    $j++;
                }
                $addKnown($i, $j);
            }

            if (self::isAsciiAlpha($cps[$i])) {
                $j = $i + 1;
                while ($j < $L && (self::isAsciiAlpha($cps[$j]) || self::isAsciiDigit($cps[$j]) || $cps[$j] === 0x5F)) {
                    $j++;
                }
                $addKnown($i, $j);
            }

            if ($cps[$i] === 0x0E46 || $cps[$i] === 0x0E2F) {
                $addKnown($i, $i + 1);
            }

            if (self::isThaiChar($cps[$i]) && ($i + 2 < $L) && $cps[$i] === $cps[$i + 1] && $cps[$i] === $cps[$i + 2]) {
                $j = $i + 3;
                while ($j < $L && $cps[$j] === $cps[$i]) {
                    $j++;
                }
                $addKnown($i, $j);
            }

            if (!self::isThaiChar($cps[$i]) && !self::isAsciiAlpha($cps[$i]) && !self::isAsciiDigit($cps[$i])) {
                if ($cps[$i] === 0x23 || $cps[$i] === 0x40) {
                    $addKnown($i, $i + 1);
                } else {
                    $j = $i + 1;
                    while (
                        $j < $L &&
                        !self::isThaiChar($cps[$j]) &&
                        !self::isAsciiAlpha($cps[$j]) &&
                        !self::isAsciiDigit($cps[$j]) &&
                        ($cps[$j] === $cps[$i] || $cps[$j] >= 0x1F000 || $cps[$j] === 0xFE0F || $cps[$j] === 0x200D)
                    ) {
                        $j++;
                    }
                    $addKnown($i, $j);
                }
            }
        }

        $hasKnown = [];
        for ($i = 0; $i < $L; $i++) {
            $hasKnown[$i] = count($knownEnds[$i]) > 0;
        }

        /** @var list<list<LatticeEdge>> $edgesFrom */
        $edgesFrom = array_fill(0, $L, []);
        /** @var list<list<LatticeEdge>> $edgesEndingAt */
        $edgesEndingAt = array_fill(0, $L + 1, []);

        for ($i = 0; $i < $L; $i++) {
            if ($hasKnown[$i]) {
                $js = array_keys($knownEnds[$i]);
                sort($js, SORT_NUMERIC);
                foreach ($js as $j) {
                    $w = implode('', array_slice($chars, $i, $j - $i));
                    $e = new LatticeEdge($i, $j, $w, false);
                    $edgesFrom[$i][] = $e;
                    $edgesEndingAt[$j][] = $e;
                }
            } elseif (self::isValidBoundary($cps, $i)) {
                $targetJ = $L;
                for ($candJ = $i + 1; $candJ <= $L; $candJ++) {
                    if (self::isValidBoundary($cps, $candJ) && ($candJ === $L || $hasKnown[$candJ])) {
                        $targetJ = $candJ;
                        break;
                    }
                }
                $w = implode('', array_slice($chars, $i, $targetJ - $i));
                $e = new LatticeEdge($i, $targetJ, $w, true);
                $edgesFrom[$i][] = $e;
                $edgesEndingAt[$targetJ][] = $e;
            }
        }

        $startEdge = new LatticeEdge(0, 0, '<BOS>', false);
        $startEdge->paths = [new PathCand([], '', 0, 0)];

        for ($pos = 0; $pos < $L; $pos++) {
            $incoming = ($pos === 0) ? [$startEdge] : $edgesEndingAt[$pos];
            if (count($incoming) === 0) {
                continue;
            }
            foreach ($edgesFrom[$pos] as $outE) {
                $cands = [];
                foreach ($incoming as $inE) {
                    if (count($inE->paths) === 0) {
                        continue;
                    }
                    $stepS = $this->transitionScore($inE->word, $outE->word, $outE->isOov, $pairCount, $frontTotal);
                    $oovInc = $outE->isOov ? 1 : 0;
                    foreach ($inE->paths as $p) {
                        $ntoks = $p->tokens;
                        $ntoks[] = $outE->word;
                        $njoin = ($p->joined === '') ? $outE->word : ($p->joined . '|' . $outE->word);
                        $cands[] = new PathCand($ntoks, $njoin, $p->score + $stepS, $p->oovCount + $oovInc);
                    }
                }
                if (count($cands) > 0) {
                    usort($cands, [self::class, 'compareCandidates']);
                    $outE->paths = array_slice($cands, 0, $topK);
                }
            }
        }

        $finalCands = [];
        foreach ($edgesEndingAt[$L] as $inE) {
            foreach ($inE->paths as $p) {
                $finalCands[] = $p;
            }
        }
        usort($finalCands, [self::class, 'compareCandidates']);
        $finalCands = array_slice($finalCands, 0, $topK);

        $results = [];
        foreach ($finalCands as $fc) {
            $compToks = $this->mergeCompounds($fc->tokens, $compTrie, $pairCount);
            $results[] = [
                'basic' => $fc->tokens,
                'compound' => $compToks,
                'output' => implode('|', $compToks),
                'score' => $fc->score,
                'oov_count' => $fc->oovCount,
            ];
        }
        return $results;
    }

    /** @return list<string> */
    private static function splitWhitespaceChunks(string $text): array
    {
        if ($text === '') {
            return [];
        }
        $chars = mb_str_split($text, 1, 'UTF-8');
        $chunks = [];
        $buf = [];
        foreach ($chars as $ch) {
            if (self::isWhitespace(mb_ord($ch, 'UTF-8'))) {
                if (count($buf) > 0) {
                    $chunks[] = implode('', $buf);
                    $buf = [];
                }
            } else {
                $buf[] = $ch;
            }
        }
        if (count($buf) > 0) {
            $chunks[] = implode('', $buf);
        }
        return $chunks;
    }

    /**
     * @param list<string> $addedWords
     * @param list<string> $removedWords
     * @param ?array<string, array<string, int>> $pairCountOverride
     * @param ?array<string, int> $frontTotalOverride
     */
    public function segment(
        string $text,
        int $topK = 5,
        array $addedWords = [],
        array $removedWords = [],
        ?array $pairCountOverride = null,
        ?array $frontTotalOverride = null,
    ): array {
        $topK = max(1, $topK);
        $addList = [];
        foreach ($addedWords as $w) {
            $s = trim($w);
            if ($s !== '') {
                $addList[] = $s;
            }
        }
        $remSet = [];
        foreach ($removedWords as $w) {
            $s = trim($w);
            if ($s !== '') {
                $remSet[self::sk($s)] = true;
            }
        }

        if (count($addList) > 0 || count($remSet) > 0) {
            $effWords = [];
            foreach ($this->baseUnbreakable as $w) {
                if (!isset($remSet[self::sk($w)])) {
                    $effWords[] = $w;
                }
            }
            foreach ($addList as $w) {
                if (!isset($remSet[self::sk($w)])) {
                    $effWords[] = $w;
                }
            }
            $charTrie = self::buildCharTrie($effWords);
            [$compTrie, ] = self::buildCompoundTrie($this->baseBreakable, count($remSet) > 0 ? $remSet : null);
        } else {
            $charTrie = $this->unbreakableTrie;
            $compTrie = $this->compoundTrie;
        }

        $pc = $pairCountOverride ?? $this->pairCount;
        $ft = $frontTotalOverride ?? $this->frontTotal;

        $chunks = self::splitWhitespaceChunks($text);
        $sentences = [];
        $allBasic = [];
        $allCompound = [];
        $bestOutputs = [];
        $totalScore = 0;
        $totalOov = 0;

        foreach ($chunks as $chStr) {
            $cands = $this->segmentChunk($chStr, $topK, $charTrie, $compTrie, $pc, $ft);
            $sentences[] = ['text' => $chStr, 'candidates' => $cands];
            if (count($cands) > 0) {
                $top1 = $cands[0];
                foreach ($top1['basic'] as $t) {
                    $allBasic[] = $t;
                }
                foreach ($top1['compound'] as $t) {
                    $allCompound[] = $t;
                }
                $bestOutputs[] = $top1['output'];
                $totalScore += $top1['score'];
                $totalOov += $top1['oov_count'];
            }
        }

        return [
            'output' => implode('| |', $bestOutputs),
            'compound_tokens' => $allCompound,
            'basic_tokens' => $allBasic,
            'top1_score' => $totalScore,
            'top1_oov' => $totalOov,
            'sentences' => $sentences,
        ];
    }

    /**
     * @param list<string> $words
     * @return array{unbreakable:list<string>, breakable:list<string>}
     */
    public static function buildDict(array $words): array
    {
        $uMap = [];
        foreach ($words as $raw) {
            $s = trim($raw);
            if ($s !== '' && count(mb_str_split($s, 1, 'UTF-8')) >= 2) {
                $uMap[self::sk($s)] = $s;
            }
        }
        $cleaned = array_values($uMap);
        sort($cleaned, SORT_STRING);
        $trie = self::buildCharTrie($cleaned);
        $unbreakable = [];
        $breakable = [];

        foreach ($cleaned as $w) {
            $chars = mb_str_split($w, 1, 'UTF-8');
            $L = count($chars);
            $cps = [];
            foreach ($chars as $c) {
                $cps[] = mb_ord($c, 'UTF-8');
            }
            $memo = [];

            $dfs = static function (int $pos) use (&$dfs, &$memo, $trie, $chars, $cps, $L): array {
                if ($pos === $L) {
                    return [[]];
                }
                if (isset($memo[$pos])) {
                    return $memo[$pos];
                }
                $res = [];
                $node = $trie;
                for ($k = $pos; $k < $L; $k++) {
                    $cp = $cps[$k];
                    if (!isset($node->children[$cp])) {
                        break;
                    }
                    $node = $node->children[$cp];
                    if ($node->isEnd) {
                        $endJ = $k + 1;
                        if ($pos === 0 && $endJ === $L) {
                            continue;
                        }
                        $tok = implode('', array_slice($chars, $pos, $endJ - $pos));
                        foreach ($dfs($endJ) as $tail) {
                            $res[] = array_merge([$tok], $tail);
                        }
                    }
                }
                $memo[$pos] = $res;
                return $res;
            };

            $decomps = [];
            foreach ($dfs(0) as $seq) {
                if (count($seq) >= 2) {
                    $decomps[] = implode('|', $seq);
                }
            }
            if (count($decomps) > 0) {
                $decomps = array_values(array_unique($decomps));
                sort($decomps, SORT_STRING);
                foreach ($decomps as $js) {
                    $breakable[] = $w . ':' . $js;
                }
            } else {
                $unbreakable[] = $w;
            }
        }

        return ['unbreakable' => $unbreakable, 'breakable' => $breakable];
    }

    /** @param list<string> $corpusLines */
    public function trainAndSegment(array $corpusLines, int $increment, string $text, int $topK = 5): array
    {
        $inc = max(1, $increment);
        $pc = $this->pairCount;
        $ft = $this->frontTotal;
        $newWords = [];
        $newSet = [];

        foreach ($corpusLines as $line) {
            foreach (self::splitWhitespaceChunks($line) as $clause) {
                $trimmed = trim($clause, '|');
                $rawToks = array_values(array_filter(explode('|', $trimmed), static fn($t) => $t !== ''));
                $expanded = [];
                foreach ($rawToks as $t) {
                    $tk = self::sk($t);
                    if (isset($this->compoundToBasic[$tk])) {
                        foreach ($this->compoundToBasic[$tk] as $sub) {
                            $expanded[] = $sub;
                        }
                    } else {
                        $expanded[] = $t;
                        if (
                            !isset($this->baseUnbreakableSet[$tk]) &&
                            count(mb_str_split($t, 1, 'UTF-8')) >= 2 &&
                            !isset($newSet[$tk])
                        ) {
                            $newSet[$tk] = true;
                            $newWords[] = $t;
                        }
                    }
                }
                $cnt = count($expanded);
                for ($i = 0; $i < $cnt - 1; $i++) {
                    $fk = self::sk($expanded[$i]);
                    $rk = self::sk($expanded[$i + 1]);
                    $pc[$fk][$rk] = ($pc[$fk][$rk] ?? 0) + $inc;
                    $ft[$fk] = ($ft[$fk] ?? 0) + $inc;
                }
            }
        }

        return $this->segment($text, $topK, $newWords, [], $pc, $ft);
    }

    /**
     * @param list<string> $goldLines
     * @return array{correct_spans:int, pred_spans:int, gold_spans:int}
     */
    public function evaluate(array $goldLines): array
    {
        $correctSpans = 0;
        $predSpans = 0;
        $goldSpans = 0;

        foreach ($goldLines as $line) {
            foreach (self::splitWhitespaceChunks($line) as $clause) {
                $trimmed = trim($clause, '|');
                $gToks = array_values(array_filter(explode('|', $trimmed), static fn($t) => $t !== ''));
                if (count($gToks) === 0) {
                    continue;
                }
                $raw = implode('', $gToks);
                $seg = $this->segment($raw, 1);
                $pToks = $seg['compound_tokens'];

                $gSet = [];
                $pos = 0;
                foreach ($gToks as $t) {
                    $ln = count(mb_str_split($t, 1, 'UTF-8'));
                    $gSet[$pos . ':' . ($pos + $ln)] = true;
                    $pos += $ln;
                }

                $pSet = [];
                $pos = 0;
                foreach ($pToks as $t) {
                    $ln = count(mb_str_split($t, 1, 'UTF-8'));
                    $pSet[$pos . ':' . ($pos + $ln)] = true;
                    $pos += $ln;
                }

                $goldSpans += count($gSet);
                $predSpans += count($pSet);
                foreach ($gSet as $sp => $_) {
                    if (isset($pSet[$sp])) {
                        $correctSpans++;
                    }
                }
            }
        }

        return [
            'correct_spans' => $correctSpans,
            'pred_spans' => $predSpans,
            'gold_spans' => $goldSpans,
        ];
    }
}
