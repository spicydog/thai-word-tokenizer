#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { TwsEngine } = require("./tws.js");

function loadEngine(dataDir) {
  const unbreakable = fs
    .readFileSync(path.join(dataDir, "dict_unbreakable.txt"), "utf8")
    .split(/\r?\n/);
  const breakable = fs
    .readFileSync(path.join(dataDir, "dict_breakable.txt"), "utf8")
    .split(/\r?\n/);
  const wpPath = path.join(dataDir, "word_pairs.tsv");
  const pairs = [];
  if (fs.existsSync(wpPath)) {
    for (const raw of fs.readFileSync(wpPath, "utf8").split(/\r?\n/)) {
      const cols = raw.trim().split("\t");
      if (cols.length !== 3 || cols[0] === "front_word") continue;
      const cnt = parseInt(cols[2], 10);
      if (cols[0] && cols[1] && cnt > 0) {
        pairs.push([cols[0], cols[1], cnt]);
      }
    }
  }
  return new TwsEngine(unbreakable, breakable, pairs);
}

function runBatch(engine, payload) {
  const t0 = process.hrtime.bigint();
  const results = [];
  for (const c of payload.cases || []) {
    const op = c.op;
    if (op === "segment") {
      const res = engine.segment(c.text, {
        topK: c.top_k || 5,
        addedWords: c.added_words || [],
        removedWords: c.removed_words || [],
      });
      const firstTopK =
        res.sentences.length > 0
          ? res.sentences[0].candidates.map((cand) => ({
              output: cand.output,
              basic: cand.basic,
              score: cand.score,
              oov_count: cand.oov_count,
            }))
          : [];
      results.push({
        id: c.id,
        op,
        output: res.output,
        compound_tokens: res.compound_tokens,
        basic_tokens: res.basic_tokens,
        top1_score: res.top1_score,
        top1_oov: res.top1_oov,
        first_sentence_top_k: firstTopK,
      });
    } else if (op === "build_dict") {
      const bd = TwsEngine.buildDict(c.words);
      results.push({
        id: c.id,
        op,
        unbreakable: bd.unbreakable,
        breakable: bd.breakable,
      });
    } else if (op === "train_and_segment") {
      const res = engine.trainAndSegment(
        c.corpus,
        c.increment || 5,
        c.text,
        c.top_k || 5
      );
      results.push({
        id: c.id,
        op,
        output: res.output,
        compound_tokens: res.compound_tokens,
        basic_tokens: res.basic_tokens,
        top1_score: res.top1_score,
        top1_oov: res.top1_oov,
      });
    } else if (op === "eval") {
      const ev = engine.evaluate(c.gold);
      results.push({
        id: c.id,
        op,
        correct_spans: ev.correct_spans,
        pred_spans: ev.pred_spans,
        gold_spans: ev.gold_spans,
      });
    } else {
      throw new Error(`Unknown op: ${op}`);
    }
  }
  const elapsedUs = Number((process.hrtime.bigint() - t0) / 1000n);
  return { language: "js", elapsed_us: elapsedUs, results };
}

function main() {
  const args = process.argv.slice(2);
  let dataDir = path.resolve(__dirname, "../../data");
  let testBatch = false;
  let text = null;
  let evalFile = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--data-dir" && i + 1 < args.length) {
      dataDir = args[++i];
    } else if (args[i] === "--test-batch") {
      testBatch = true;
    } else if (args[i] === "--text" && i + 1 < args.length) {
      text = args[++i];
    } else if (args[i] === "--eval-file" && i + 1 < args.length) {
      evalFile = args[++i];
    }
  }

  const engine = loadEngine(dataDir);
  if (testBatch) {
    const input = fs.readFileSync(0, "utf8");
    const payload = JSON.parse(input);
    const out = runBatch(engine, payload);
    process.stdout.write(JSON.stringify(out) + "\n");
    return;
  }

  if (evalFile) {
    const lines = fs.readFileSync(evalFile, "utf8").split(/\r?\n/);
    const ev = engine.evaluate(lines);
    const p = ev.pred_spans > 0 ? ev.correct_spans / ev.pred_spans : 0;
    const r = ev.gold_spans > 0 ? ev.correct_spans / ev.gold_spans : 0;
    const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;
    const round4 = (v) => Math.round(v * 10000) / 10000;
    process.stdout.write(
      JSON.stringify({ ...ev, precision: round4(p), recall: round4(r), f1: round4(f1) }) + "\n"
    );
    return;
  }

  const rawText = text !== null ? text : fs.readFileSync(0, "utf8").trim();
  process.stdout.write(JSON.stringify(engine.segment(rawText), null, 2) + "\n");
}

main();
