use std::env;
use std::fs;
use std::io::{self, Read};
use std::path::PathBuf;
use std::process;
use std::time::Instant;

use tws::json::{parse_json, to_json_string, to_json_string_pretty, JsonValue};
use tws::{SegmentResult, TwsEngine};

fn str_vec_to_json(items: &[String]) -> JsonValue {
    JsonValue::Array(items.iter().cloned().map(JsonValue::Str).collect())
}

fn segment_result_to_json(res: &SegmentResult) -> JsonValue {
    let sentences_json: Vec<JsonValue> = res
        .sentences
        .iter()
        .map(|s| {
            let cands_json: Vec<JsonValue> = s
                .candidates
                .iter()
                .map(|c| {
                    JsonValue::Object(vec![
                        ("basic".to_string(), str_vec_to_json(&c.basic)),
                        ("compound".to_string(), str_vec_to_json(&c.compound)),
                        ("output".to_string(), JsonValue::Str(c.output.clone())),
                        ("score".to_string(), JsonValue::Int(c.score)),
                        ("oov_count".to_string(), JsonValue::Int(c.oov_count as i64)),
                    ])
                })
                .collect();
            JsonValue::Object(vec![
                ("text".to_string(), JsonValue::Str(s.text.clone())),
                ("candidates".to_string(), JsonValue::Array(cands_json)),
            ])
        })
        .collect();

    JsonValue::Object(vec![
        ("output".to_string(), JsonValue::Str(res.output.clone())),
        (
            "compound_tokens".to_string(),
            str_vec_to_json(&res.compound_tokens),
        ),
        (
            "basic_tokens".to_string(),
            str_vec_to_json(&res.basic_tokens),
        ),
        ("top1_score".to_string(), JsonValue::Int(res.top1_score)),
        ("top1_oov".to_string(), JsonValue::Int(res.top1_oov as i64)),
        ("sentences".to_string(), JsonValue::Array(sentences_json)),
    ])
}

fn run_batch(engine: &TwsEngine, payload: &JsonValue) -> Result<JsonValue, String> {
    let t0 = Instant::now();
    let cases = payload
        .get("cases")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "missing 'cases' array in batch payload".to_string())?;

    let mut results = Vec::with_capacity(cases.len());
    for case in cases {
        let cid = case
            .get_str("id")
            .ok_or_else(|| "missing case 'id'".to_string())?
            .to_string();
        let op = case
            .get_str("op")
            .ok_or_else(|| "missing case 'op'".to_string())?
            .to_string();

        match op.as_str() {
            "segment" => {
                let text = case.get_str("text").unwrap_or("");
                let top_k = case.get_i64("top_k").unwrap_or(5).max(1) as usize;
                let added = case.get_string_vec("added_words");
                let removed = case.get_string_vec("removed_words");
                let res = engine.segment(
                    text,
                    top_k,
                    added.as_deref(),
                    removed.as_deref(),
                );

                let mut first_top_k = Vec::new();
                if let Some(first_sent) = res.sentences.first() {
                    for c in &first_sent.candidates {
                        first_top_k.push(JsonValue::Object(vec![
                            ("output".to_string(), JsonValue::Str(c.output.clone())),
                            ("basic".to_string(), str_vec_to_json(&c.basic)),
                            ("score".to_string(), JsonValue::Int(c.score)),
                            ("oov_count".to_string(), JsonValue::Int(c.oov_count as i64)),
                        ]));
                    }
                }

                results.push(JsonValue::Object(vec![
                    ("id".to_string(), JsonValue::Str(cid)),
                    ("op".to_string(), JsonValue::Str(op)),
                    ("output".to_string(), JsonValue::Str(res.output)),
                    (
                        "compound_tokens".to_string(),
                        str_vec_to_json(&res.compound_tokens),
                    ),
                    (
                        "basic_tokens".to_string(),
                        str_vec_to_json(&res.basic_tokens),
                    ),
                    ("top1_score".to_string(), JsonValue::Int(res.top1_score)),
                    ("top1_oov".to_string(), JsonValue::Int(res.top1_oov as i64)),
                    (
                        "first_sentence_top_k".to_string(),
                        JsonValue::Array(first_top_k),
                    ),
                ]));
            }
            "build_dict" => {
                let words = case.get_string_vec("words").unwrap_or_default();
                let bd = TwsEngine::build_dict(&words);
                results.push(JsonValue::Object(vec![
                    ("id".to_string(), JsonValue::Str(cid)),
                    ("op".to_string(), JsonValue::Str(op)),
                    ("unbreakable".to_string(), str_vec_to_json(&bd.unbreakable)),
                    ("breakable".to_string(), str_vec_to_json(&bd.breakable)),
                ]));
            }
            "train_and_segment" => {
                let corpus = case.get_string_vec("corpus").unwrap_or_default();
                let inc = case.get_i64("increment").unwrap_or(5);
                let text = case.get_str("text").unwrap_or("");
                let top_k = case.get_i64("top_k").unwrap_or(5).max(1) as usize;
                let res = engine.train_and_segment(&corpus, inc, text, top_k);
                results.push(JsonValue::Object(vec![
                    ("id".to_string(), JsonValue::Str(cid)),
                    ("op".to_string(), JsonValue::Str(op)),
                    ("output".to_string(), JsonValue::Str(res.output)),
                    (
                        "compound_tokens".to_string(),
                        str_vec_to_json(&res.compound_tokens),
                    ),
                    (
                        "basic_tokens".to_string(),
                        str_vec_to_json(&res.basic_tokens),
                    ),
                    ("top1_score".to_string(), JsonValue::Int(res.top1_score)),
                    ("top1_oov".to_string(), JsonValue::Int(res.top1_oov as i64)),
                ]));
            }
            "eval" => {
                let gold = case.get_string_vec("gold").unwrap_or_default();
                let ev = engine.evaluate(&gold);
                results.push(JsonValue::Object(vec![
                    ("id".to_string(), JsonValue::Str(cid)),
                    ("op".to_string(), JsonValue::Str(op)),
                    (
                        "correct_spans".to_string(),
                        JsonValue::Int(ev.correct_spans as i64),
                    ),
                    (
                        "pred_spans".to_string(),
                        JsonValue::Int(ev.pred_spans as i64),
                    ),
                    (
                        "gold_spans".to_string(),
                        JsonValue::Int(ev.gold_spans as i64),
                    ),
                ]));
            }
            _ => return Err(format!("unknown op: {}", op)),
        }
    }

    let elapsed_us = t0.elapsed().as_micros() as i64;
    Ok(JsonValue::Object(vec![
        ("language".to_string(), JsonValue::Str("rust".to_string())),
        ("elapsed_us".to_string(), JsonValue::Int(elapsed_us)),
        ("results".to_string(), JsonValue::Array(results)),
    ]))
}

fn main() {
    let mut data_dir: Option<PathBuf> = None;
    let mut test_batch = false;
    let mut text_arg: Option<String> = None;
    let mut eval_file: Option<PathBuf> = None;

    let args: Vec<String> = env::args().skip(1).collect();
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--data-dir" => {
                i += 1;
                if i < args.len() {
                    data_dir = Some(PathBuf::from(&args[i]));
                }
            }
            "--test-batch" => {
                test_batch = true;
            }
            "--text" => {
                i += 1;
                if i < args.len() {
                    text_arg = Some(args[i].clone());
                }
            }
            "--eval-file" => {
                i += 1;
                if i < args.len() {
                    eval_file = Some(PathBuf::from(&args[i]));
                }
            }
            _ => {}
        }
        i += 1;
    }

    let resolved_data = data_dir.unwrap_or_else(|| PathBuf::from("data"));
    let engine = match TwsEngine::from_data_dir(&resolved_data) {
        Ok(eng) => eng,
        Err(e) => {
            eprintln!("error loading data dir {:?}: {}", resolved_data, e);
            process::exit(1);
        }
    };

    if test_batch {
        let mut raw = String::new();
        if let Err(e) = io::stdin().read_to_string(&mut raw) {
            eprintln!("failed reading stdin: {}", e);
            process::exit(1);
        }
        let payload = match parse_json(&raw) {
            Ok(v) => v,
            Err(e) => {
                eprintln!("failed parsing JSON batch: {}", e);
                process::exit(1);
            }
        };
        match run_batch(&engine, &payload) {
            Ok(out) => {
                println!("{}", to_json_string(&out));
            }
            Err(e) => {
                eprintln!("batch execution failed: {}", e);
                process::exit(1);
            }
        }
        return;
    }

    if let Some(ef) = eval_file {
        let raw = match fs::read_to_string(&ef) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("failed reading eval file {:?}: {}", ef, e);
                process::exit(1);
            }
        };
        let lines: Vec<String> = raw.lines().map(|s| s.to_string()).collect();
        let ev = engine.evaluate(&lines);
        let p = if ev.pred_spans > 0 {
            ev.correct_spans as f64 / ev.pred_spans as f64
        } else {
            0.0
        };
        let r = if ev.gold_spans > 0 {
            ev.correct_spans as f64 / ev.gold_spans as f64
        } else {
            0.0
        };
        let f1 = if p + r > 0.0 {
            2.0 * p * r / (p + r)
        } else {
            0.0
        };
        let round4 = |v: f64| ((v * 10000.0).round()) / 10000.0;
        let out = JsonValue::Object(vec![
            (
                "correct_spans".to_string(),
                JsonValue::Int(ev.correct_spans as i64),
            ),
            (
                "pred_spans".to_string(),
                JsonValue::Int(ev.pred_spans as i64),
            ),
            (
                "gold_spans".to_string(),
                JsonValue::Int(ev.gold_spans as i64),
            ),
            ("precision".to_string(), JsonValue::Float(round4(p))),
            ("recall".to_string(), JsonValue::Float(round4(r))),
            ("f1".to_string(), JsonValue::Float(round4(f1))),
        ]);
        println!("{}", to_json_string(&out));
        return;
    }

    let input = match text_arg {
        Some(s) => s,
        None => {
            let mut raw = String::new();
            let _ = io::stdin().read_to_string(&mut raw);
            raw.trim().to_string()
        }
    };
    let res = engine.segment(&input, 5, None, None);
    println!("{}", to_json_string_pretty(&segment_result_to_json(&res)));
}
