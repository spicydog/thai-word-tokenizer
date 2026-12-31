#!/usr/bin/env php
<?php
declare(strict_types=1);

ini_set('memory_limit', '512M');

require_once __DIR__ . '/src/TwsEngine.php';

$dataDir = dirname(__DIR__, 2) . '/data';
$testBatch = false;
$text = null;
$evalFile = null;

for ($i = 1; $i < $argc; $i++) {
    if ($argv[$i] === '--data-dir' && $i + 1 < $argc) {
        $dataDir = $argv[++$i];
    } elseif ($argv[$i] === '--test-batch') {
        $testBatch = true;
    } elseif ($argv[$i] === '--text' && $i + 1 < $argc) {
        $text = $argv[++$i];
    } elseif ($argv[$i] === '--eval-file' && $i + 1 < $argc) {
        $evalFile = $argv[++$i];
    }
}

$engine = TwsEngine::fromDataDir($dataDir);

if ($evalFile !== null) {
    $raw = file_get_contents($evalFile);
    $lines = preg_split('/\r?\n/', (string)$raw) ?: [];
    $ev = $engine->evaluate($lines);
    $p = $ev['pred_spans'] > 0 ? $ev['correct_spans'] / $ev['pred_spans'] : 0.0;
    $r = $ev['gold_spans'] > 0 ? $ev['correct_spans'] / $ev['gold_spans'] : 0.0;
    $f1 = ($p + $r) > 0 ? (2.0 * $p * $r / ($p + $r)) : 0.0;
    echo json_encode(
        [
            'correct_spans' => $ev['correct_spans'],
            'pred_spans' => $ev['pred_spans'],
            'gold_spans' => $ev['gold_spans'],
            'precision' => round($p, 4),
            'recall' => round($r, 4),
            'f1' => round($f1, 4),
        ],
        JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR,
    ) . "\n";
    exit(0);
}

if ($testBatch) {
    $raw = stream_get_contents(STDIN) ?: '{}';
    $payload = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    $t0 = hrtime(true);
    $results = [];

    foreach ($payload['cases'] ?? [] as $c) {
        $op = $c['op'];
        $cid = $c['id'];
        if ($op === 'segment') {
            $res = $engine->segment(
                (string)$c['text'],
                (int)($c['top_k'] ?? 5),
                $c['added_words'] ?? [],
                $c['removed_words'] ?? [],
            );
            $firstTopK = [];
            if (count($res['sentences']) > 0) {
                foreach ($res['sentences'][0]['candidates'] as $cand) {
                    $firstTopK[] = [
                        'output' => $cand['output'],
                        'basic' => $cand['basic'],
                        'score' => $cand['score'],
                        'oov_count' => $cand['oov_count'],
                    ];
                }
            }
            $results[] = [
                'id' => $cid,
                'op' => $op,
                'output' => $res['output'],
                'compound_tokens' => $res['compound_tokens'],
                'basic_tokens' => $res['basic_tokens'],
                'top1_score' => $res['top1_score'],
                'top1_oov' => $res['top1_oov'],
                'first_sentence_top_k' => $firstTopK,
            ];
        } elseif ($op === 'build_dict') {
            $bd = TwsEngine::buildDict($c['words']);
            $results[] = [
                'id' => $cid,
                'op' => $op,
                'unbreakable' => $bd['unbreakable'],
                'breakable' => $bd['breakable'],
            ];
        } elseif ($op === 'train_and_segment') {
            $res = $engine->trainAndSegment(
                $c['corpus'],
                (int)($c['increment'] ?? 5),
                (string)$c['text'],
                (int)($c['top_k'] ?? 5),
            );
            $results[] = [
                'id' => $cid,
                'op' => $op,
                'output' => $res['output'],
                'compound_tokens' => $res['compound_tokens'],
                'basic_tokens' => $res['basic_tokens'],
                'top1_score' => $res['top1_score'],
                'top1_oov' => $res['top1_oov'],
            ];
        } elseif ($op === 'eval') {
            $ev = $engine->evaluate($c['gold']);
            $results[] = [
                'id' => $cid,
                'op' => $op,
                'correct_spans' => $ev['correct_spans'],
                'pred_spans' => $ev['pred_spans'],
                'gold_spans' => $ev['gold_spans'],
            ];
        } else {
            throw new RuntimeException("Unknown op: {$op}");
        }
    }

    $elapsedUs = intdiv(hrtime(true) - $t0, 1000);
    echo json_encode(
        ['language' => 'php', 'elapsed_us' => $elapsedUs, 'results' => $results],
        JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR,
    ) . "\n";
    exit(0);
}

$input = $text ?? trim(stream_get_contents(STDIN) ?: '');
echo json_encode($engine->segment($input), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR) . "\n";
