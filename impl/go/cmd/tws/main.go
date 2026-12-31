package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"tws"
)

type batchPayload struct {
	Cases []batchCase `json:"cases"`
}

type batchCase struct {
	ID           string   `json:"id"`
	Op           string   `json:"op"`
	Text         string   `json:"text"`
	TopK         *int     `json:"top_k"`
	AddedWords   []string `json:"added_words"`
	RemovedWords []string `json:"removed_words"`
	Words        []string `json:"words"`
	Corpus       []string `json:"corpus"`
	Increment    *int     `json:"increment"`
	Gold         []string `json:"gold"`
}

type topKItem struct {
	Output   string   `json:"output"`
	Basic    []string `json:"basic"`
	Score    int64    `json:"score"`
	OovCount int      `json:"oov_count"`
}

type segmentCaseOut struct {
	ID                string     `json:"id"`
	Op                string     `json:"op"`
	Output            string     `json:"output"`
	CompoundTokens    []string   `json:"compound_tokens"`
	BasicTokens       []string   `json:"basic_tokens"`
	Top1Score         int64      `json:"top1_score"`
	Top1Oov           int        `json:"top1_oov"`
	FirstSentenceTopK []topKItem `json:"first_sentence_top_k"`
}

type buildDictCaseOut struct {
	ID          string   `json:"id"`
	Op          string   `json:"op"`
	Unbreakable []string `json:"unbreakable"`
	Breakable   []string `json:"breakable"`
}

type trainCaseOut struct {
	ID             string   `json:"id"`
	Op             string   `json:"op"`
	Output         string   `json:"output"`
	CompoundTokens []string `json:"compound_tokens"`
	BasicTokens    []string `json:"basic_tokens"`
	Top1Score      int64    `json:"top1_score"`
	Top1Oov        int      `json:"top1_oov"`
}

type evalCaseOut struct {
	ID           string `json:"id"`
	Op           string `json:"op"`
	CorrectSpans int    `json:"correct_spans"`
	PredSpans    int    `json:"pred_spans"`
	GoldSpans    int    `json:"gold_spans"`
}

type batchResponse struct {
	Language  string        `json:"language"`
	ElapsedUs int64         `json:"elapsed_us"`
	Results   []interface{} `json:"results"`
}

func runBatch(engine *tws.Engine, payload batchPayload) (batchResponse, error) {
	t0 := time.Now()
	results := make([]interface{}, 0, len(payload.Cases))

	for _, c := range payload.Cases {
		switch c.Op {
		case "segment":
			topK := 5
			if c.TopK != nil {
				topK = *c.TopK
			}
			res := engine.Segment(c.Text, topK, c.AddedWords, c.RemovedWords)
			firstTopK := make([]topKItem, 0)
			if len(res.Sentences) > 0 {
				for _, cand := range res.Sentences[0].Candidates {
					firstTopK = append(firstTopK, topKItem{
						Output:   cand.Output,
						Basic:    cand.Basic,
						Score:    cand.Score,
						OovCount: cand.OovCount,
					})
				}
			}
			results = append(results, segmentCaseOut{
				ID:                c.ID,
				Op:                c.Op,
				Output:            res.Output,
				CompoundTokens:    res.CompoundTokens,
				BasicTokens:       res.BasicTokens,
				Top1Score:         res.Top1Score,
				Top1Oov:           res.Top1Oov,
				FirstSentenceTopK: firstTopK,
			})
		case "build_dict":
			bd := tws.BuildDict(c.Words)
			results = append(results, buildDictCaseOut{
				ID:          c.ID,
				Op:          c.Op,
				Unbreakable: bd.Unbreakable,
				Breakable:   bd.Breakable,
			})
		case "train_and_segment":
			inc := 5
			if c.Increment != nil {
				inc = *c.Increment
			}
			topK := 5
			if c.TopK != nil {
				topK = *c.TopK
			}
			res := engine.TrainAndSegment(c.Corpus, inc, c.Text, topK)
			results = append(results, trainCaseOut{
				ID:             c.ID,
				Op:             c.Op,
				Output:         res.Output,
				CompoundTokens: res.CompoundTokens,
				BasicTokens:    res.BasicTokens,
				Top1Score:      res.Top1Score,
				Top1Oov:        res.Top1Oov,
			})
		case "eval":
			ev := engine.Evaluate(c.Gold)
			results = append(results, evalCaseOut{
				ID:           c.ID,
				Op:           c.Op,
				CorrectSpans: ev.CorrectSpans,
				PredSpans:    ev.PredSpans,
				GoldSpans:    ev.GoldSpans,
			})
		default:
			return batchResponse{}, fmt.Errorf("unknown op: %s", c.Op)
		}
	}

	elapsedUs := time.Since(t0).Microseconds()
	return batchResponse{
		Language:  "go",
		ElapsedUs: elapsedUs,
		Results:   results,
	}, nil
}

func main() {
	exePath, _ := os.Executable()
	defaultData := filepath.Join(filepath.Dir(exePath), "..", "..", "data")

	dataDir := flag.String("data-dir", defaultData, "Path to packed data directory")
	testBatch := flag.Bool("test-batch", false, "Run shared conformance test batch from stdin")
	textFlag := flag.String("text", "", "Segment a single text string")
	evalFile := flag.String("eval-file", "", "Evaluate against a |-delimited file")
	flag.Parse()

	engine, err := tws.FromDataDir(*dataDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to load data-dir %s: %v\n", *dataDir, err)
		os.Exit(1)
	}

	enc := json.NewEncoder(os.Stdout)
	enc.SetEscapeHTML(false)

	if *testBatch {
		raw, err := io.ReadAll(os.Stdin)
		if err != nil {
			fmt.Fprintf(os.Stderr, "failed reading stdin: %v\n", err)
			os.Exit(1)
		}
		var payload batchPayload
		if err := json.Unmarshal(raw, &payload); err != nil {
			fmt.Fprintf(os.Stderr, "failed parsing JSON batch: %v\n", err)
			os.Exit(1)
		}
		out, err := runBatch(engine, payload)
		if err != nil {
			fmt.Fprintf(os.Stderr, "batch execution error: %v\n", err)
			os.Exit(1)
		}
		if err := enc.Encode(out); err != nil {
			os.Exit(1)
		}
		return
	}

	if *evalFile != "" {
		raw, err := os.ReadFile(*evalFile)
		if err != nil {
			fmt.Fprintf(os.Stderr, "failed reading eval file: %v\n", err)
			os.Exit(1)
		}
		lines := strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n")
		ev := engine.Evaluate(lines)
		var p, r, f1 float64
		if ev.PredSpans > 0 {
			p = float64(ev.CorrectSpans) / float64(ev.PredSpans)
		}
		if ev.GoldSpans > 0 {
			r = float64(ev.CorrectSpans) / float64(ev.GoldSpans)
		}
		if p+r > 0 {
			f1 = 2 * p * r / (p + r)
		}
		out := map[string]interface{}{
			"correct_spans": ev.CorrectSpans,
			"pred_spans":    ev.PredSpans,
			"gold_spans":    ev.GoldSpans,
			"precision":     mathRound4(p),
			"recall":        mathRound4(r),
			"f1":            mathRound4(f1),
		}
		_ = enc.Encode(out)
		return
	}

	input := *textFlag
	if input == "" {
		raw, _ := io.ReadAll(os.Stdin)
		input = strings.TrimSpace(string(raw))
	}
	res := engine.Segment(input, 5, nil, nil)
	enc.SetIndent("", "  ")
	_ = enc.Encode(res)
}

func mathRound4(v float64) float64 {
	return float64(int64(v*10000.0+0.5)) / 10000.0
}
