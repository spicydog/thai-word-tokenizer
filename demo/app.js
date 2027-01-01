/**
 * Thai Word Segmentation v2.0 — Interactive Demo Workbench & Shared UI Controller (demo/app.js)
 * 100% English UI, Zero External Dependencies, Exact SVG Pill Measurement & Overflow Protection.
 */
(function () {
  "use strict";

  const STORAGE_ADDED = "tws_v2_added_words";
  const STORAGE_REMOVED = "tws_v2_removed_words";

  // 1. Adaptive Single-Row Site Navigation (Modern Web Guidance navbar pattern)
  const siteHeader = document.getElementById("site-header");
  const topbarInner = document.getElementById("topbar-inner");
  const siteMenu = document.getElementById("site-menu");
  const menuBtn = document.getElementById("btn-site-menu");
  const hasNativePopover = Object.hasOwn(HTMLElement.prototype, "popover");

  if (siteHeader && topbarInner && siteMenu && menuBtn) {
    let lastCollapsedWidth = 0;

    function isMenuOpen() {
      if (hasNativePopover && siteMenu.hasAttribute("popover")) {
        try {
          return siteMenu.matches(":popover-open");
        } catch (_) {}
      }
      return siteMenu.classList.contains(":popover-open");
    }

    function closeMobileMenu() {
      if (hasNativePopover && siteMenu.hasAttribute("popover")) {
        try {
          if (siteMenu.matches(":popover-open")) siteMenu.hidePopover();
        } catch (_) {}
      }
      siteMenu.classList.remove(":popover-open");
    }

    if (!hasNativePopover) {
      menuBtn.addEventListener("click", () => {
        if (siteHeader.classList.contains("is-wide")) return;
        siteMenu.classList.toggle(":popover-open");
      });
      document.addEventListener("click", (ev) => {
        if (
          siteMenu.classList.contains(":popover-open") &&
          !siteMenu.contains(ev.target) &&
          !menuBtn.contains(ev.target)
        ) {
          closeMobileMenu();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") closeMobileMenu();
      });
    }

    siteMenu.addEventListener("click", (ev) => {
      if (ev.target.closest("a") && !siteHeader.classList.contains("is-wide")) {
        closeMobileMenu();
      }
    });

    function syncNavbarLayout(forceMeasure) {
      const currentlyWide = siteHeader.classList.contains("is-wide");
      const headerWidth = siteHeader.clientWidth;
      if (!forceMeasure && !currentlyWide && headerWidth <= lastCollapsedWidth) {
        return;
      }

      const wasOpen = !currentlyWide && isMenuOpen();
      siteHeader.classList.add("is-measuring", "is-wide");
      siteMenu.removeAttribute("popover");

      const fitsInline = topbarInner.scrollWidth <= topbarInner.clientWidth;
      if (!fitsInline) {
        siteHeader.classList.remove("is-wide");
        siteMenu.setAttribute("popover", "auto");
        lastCollapsedWidth = headerWidth;
        if (wasOpen) {
          if (hasNativePopover) {
            try {
              siteMenu.showPopover();
            } catch (_) {}
          } else {
            siteMenu.classList.add(":popover-open");
          }
        }
      } else {
        lastCollapsedWidth = 0;
        siteMenu.classList.remove(":popover-open");
      }

      requestAnimationFrame(() => {
        siteHeader.classList.remove("is-measuring");
      });
    }

    syncNavbarLayout(true);
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(() => syncNavbarLayout(false));
      ro.observe(siteHeader);
    } else {
      window.addEventListener("resize", () => syncNavbarLayout(true));
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => syncNavbarLayout(true)).catch(() => {});
    }
  }

  // 2. Native Light-Dismiss Poster Modal (Used on thesis.html)
  const posterDialog = document.getElementById("poster-dialog");
  const posterImg = document.getElementById("poster-dialog-img");
  const zoomBtn = document.getElementById("btn-toggle-poster-zoom");

  if (posterDialog) {
    function openPosterModal() {
      if (posterImg) posterImg.classList.remove("is-zoomed");
      if (zoomBtn) zoomBtn.textContent = "Zoom 100% (Full Resolution)";
      posterDialog.showModal();
    }

    document.querySelectorAll("[data-open-poster]").forEach((btn) => {
      btn.addEventListener("click", openPosterModal);
    });

    if (zoomBtn && posterImg) {
      zoomBtn.addEventListener("click", () => {
        const zoomed = posterImg.classList.toggle("is-zoomed");
        zoomBtn.textContent = zoomed ? "Fit to Window" : "Zoom 100% (Full Resolution)";
      });
    }

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      posterDialog.addEventListener("click", (event) => {
        if (event.target !== posterDialog) return;
        const rect = posterDialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!isDialogContent) {
          posterDialog.close();
        }
      });
    }
  }

  // 3. Accessible Copy Button Handler (Invoker Commands + click fallback)
  const copyTimers = new WeakMap();
  let lastCopyAnnouncement = "";

  function legacyCopyFallback(text) {
    const prev = document.activeElement;
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand("copy");
    } finally {
      ta.remove();
      if (prev && prev.focus) prev.focus({ preventScroll: true });
    }
  }

  function reportCopyStatus(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");
    let msg = ok ? "Copied!" : "Copy failed";
    if (msg === lastCopyAnnouncement) msg += "\u00A0";
    lastCopyAnnouncement = msg;
    if (tip) tip.textContent = "";
    void button.offsetWidth;
    button.setAttribute(ok ? "data-copied" : "data-failed", "");
    if (tip) requestAnimationFrame(() => (tip.textContent = msg));
    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute("data-copied");
        button.removeAttribute("data-failed");
        if (tip) tip.textContent = "";
      }, 1800)
    );
  }

  async function executeCopyCommand(button, target) {
    const text = target.matches("input, textarea")
      ? target.value
      : (target.textContent || "").trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      reportCopyStatus(button, true);
    } catch (_) {
      const ok = legacyCopyFallback(text);
      reportCopyStatus(button, ok);
    }
  }

  if ("CommandEvent" in window) {
    document.addEventListener(
      "command",
      (ev) => {
        if (ev.command && ev.command.startsWith("--copy")) {
          executeCopyCommand(ev.source, ev.target);
        }
      },
      true
    );
  } else {
    document.addEventListener("click", (ev) => {
      if (ev.defaultPrevented) return;
      const btn = ev.target.closest('button[command^="--copy"]');
      if (!btn) return;
      const target = document.getElementById(btn.getAttribute("commandfor"));
      if (target) executeCopyCommand(btn, target);
    });
  }

  // 4. Accessible Tablists
  function wireTabGroup(rootId) {
    const container = document.getElementById(rootId);
    if (!container) return;
    const tabs = Array.from(container.querySelectorAll(':scope > .tablist > [role="tab"]'));
    const panels = Array.from(container.querySelectorAll(':scope > [role="tabpanel"]'));

    function activate(targetTab, focusIt) {
      tabs.forEach((tab, idx) => {
        const active = tab === targetTab;
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.toggleAttribute("focusgroupstart", active);
        tab.tabIndex = active ? 0 : -1;
        if (active) {
          panels[idx].removeAttribute("hidden");
        } else {
          panels[idx].setAttribute("hidden", "until-found");
        }
      });
      if (focusIt) targetTab.focus();
      requestAnimationFrame(() => syncHorizontalScrollers());
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener("click", () => activate(tab, false));
      tab.addEventListener("keydown", (ev) => {
        if (Object.hasOwn(HTMLElement.prototype, "focusGroup")) return;
        let next = null;
        if (ev.key === "ArrowRight") next = (idx + 1) % tabs.length;
        else if (ev.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
        else if (ev.key === "Home") next = 0;
        else if (ev.key === "End") next = tabs.length - 1;
        if (next !== null) {
          ev.preventDefault();
          activate(tabs[next], true);
        }
      });
      panels[idx].addEventListener("beforematch", () => activate(tab, false));
    });
  }

  // Dynamic Scroll-Container & Auto-Grow Textarea Sync (avoids unnecessary scroll traps)
  function syncAutoGrowTextarea(el) {
    if (!el || el.id === "corpus-input") return;
    el.style.blockSize = "auto";
    const needed = el.scrollHeight;
    if (needed > 288) {
      el.style.blockSize = "288px";
      el.style.overflowY = "auto";
    } else {
      el.style.blockSize = `${Math.max(74, needed + 2)}px`;
      el.style.overflowY = "hidden";
    }
  }

  function syncAllAutoGrowTextareas() {
    document.querySelectorAll("textarea:not(#corpus-input)").forEach(syncAutoGrowTextarea);
  }

  function syncHorizontalScrollers() {
    const dagScroller = document.querySelector(".dag-scroller");
    const dagSvg = document.getElementById("dag-svg");
    const dagHint = document.getElementById("dag-swipe-hint");
    if (dagScroller && dagSvg) {
      const svgW = Number(dagSvg.getAttribute("width")) || dagSvg.getBoundingClientRect().width;
      const canScroll = svgW > dagScroller.clientWidth + 1;
      dagScroller.classList.toggle("is-scrollable-x", canScroll);
      if (canScroll) {
        dagScroller.tabIndex = 0;
        dagScroller.setAttribute("role", "region");
        dagScroller.setAttribute("aria-label", "Scrollable word lattice diagram");
      } else {
        dagScroller.removeAttribute("tabindex");
        dagScroller.removeAttribute("role");
        dagScroller.removeAttribute("aria-label");
      }
      if (dagHint) dagHint.hidden = !canScroll;
    }

    document.querySelectorAll(".code-stage pre:not(.json-preview-pre)").forEach((pre) => {
      if (!pre.offsetParent) return;
      pre.classList.add("is-scrollable-x");
      const canScroll = pre.scrollWidth > pre.clientWidth + 1;
      pre.classList.toggle("is-scrollable-x", canScroll);
      if (canScroll) {
        pre.tabIndex = 0;
        pre.setAttribute("role", "region");
        pre.setAttribute("aria-label", "Scrollable code block");
      } else {
        pre.removeAttribute("tabindex");
        pre.removeAttribute("role");
        pre.removeAttribute("aria-label");
      }
    });
  }

  if ("ResizeObserver" in window) {
    const layoutRo = new ResizeObserver(() => {
      syncHorizontalScrollers();
      syncAllAutoGrowTextareas();
    });
    const pageWrap = document.querySelector(".page-wrap");
    if (pageWrap) layoutRo.observe(pageWrap);
  } else {
    window.addEventListener("resize", () => {
      syncHorizontalScrollers();
      syncAllAutoGrowTextareas();
    });
  }

  wireTabGroup("polyglot-tabs");
  wireTabGroup("studio-tabs");
  syncHorizontalScrollers();

  // Stop here on pages without the live tokenizer workbench (e.g. thesis.html)
  const inputEl = document.getElementById("input-text");
  const packed = globalThis.TWS_PACKED_DATA;
  if (!inputEl || !packed || !globalThis.TWS) {
    return;
  }

  // 5. Initialize TWS v2 Engine
  const t0Init = performance.now();
  let engine = new TWS.TwsEngine(packed.unbreakable, packed.breakable, packed.wordPairs);
  const initMs = (performance.now() - t0Init).toFixed(1);

  const totalVocab = packed.unbreakable.length + engine.compoundToBasic.size;
  document.getElementById("kpi-vocab").textContent = totalVocab.toLocaleString();
  document.getElementById("kpi-bigrams").textContent = packed.wordPairs.length.toLocaleString();
  document.getElementById("kpi-init-ms").textContent = "Trie " + initMs + " ms";

  let voteCounter = 0;
  const learnedDeltas = new Map();
  let selectedClauseIdx = 0;

  try {
    const sa = localStorage.getItem(STORAGE_ADDED);
    const sr = localStorage.getItem(STORAGE_REMOVED);
    if (sa) document.getElementById("added-words-input").value = sa;
    if (sr) document.getElementById("removed-words-input").value = sr;
  } catch (_) {}

  function getLinesFromTextarea(id) {
    const el = document.getElementById(id);
    return (el ? el.value : "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  // 6. Interactive SVG Word Lattice (DAG) Renderer with Exact Text Measurement & Edge Clamping
  const SVG_NS = "http://www.w3.org/2000/svg";

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function renderLatticeSvg(chunkText, options) {
    const svg = document.getElementById("dag-svg");
    svg.innerHTML = "";
    const readout = document.getElementById("math-formula-readout");
    const inspectorBox = document.getElementById("math-inspector");

    if (!chunkText) {
      svg.setAttribute("viewBox", "0 0 540 90");
      svg.setAttribute("width", "540");
      svg.setAttribute("height", "90");
      svg.style.inlineSize = "540px";
      svg.style.blockSize = "90px";
      inspectorBox.firstElementChild.textContent = "Enter Thai text above to render the word lattice.";
      readout.textContent = "";
      return;
    }

    const info = engine.inspectChunk(chunkText, options);
    const chars = info.chars;
    const L = chars.length;
    const cellW = L > 40 ? 28 : 32;
    const padX = 44;
    const topBand = 108;
    const railY = topBand + 26;
    const bottomBand = 100;
    const totalW = Math.max(540, padX * 2 + L * cellW);
    const totalH = railY + 38 + bottomBand;

    svg.setAttribute("viewBox", `0 0 ${totalW} ${totalH}`);
    svg.setAttribute("width", String(totalW));
    svg.setAttribute("height", String(totalH));
    svg.style.inlineSize = `${totalW}px`;
    svg.style.blockSize = `${totalH}px`;

    function showArcDetail(title, detail) {
      inspectorBox.firstElementChild.textContent = title;
      readout.textContent = detail;
    }

    for (let i = 0; i <= L; i++) {
      const x = padX + i * cellW;
      svg.appendChild(
        svgEl("line", {
          x1: x,
          y1: railY - 6,
          x2: x,
          y2: railY + 26,
          stroke: "var(--border)",
          "stroke-width": 1,
        })
      );
      svg.appendChild(
        svgEl("circle", {
          cx: x,
          cy: railY - 6,
          r: 2.6,
          fill: "var(--text-muted)",
        })
      );
      if (i % 5 === 0 || i === L) {
        const idxTxt = svgEl("text", {
          x,
          y: railY + 38,
          "text-anchor": "middle",
          fill: "var(--text-muted)",
          "font-size": "9.5",
          "font-family": "var(--font-mono)",
        });
        idxTxt.textContent = String(i);
        svg.appendChild(idxTxt);
      }
      if (i < L) {
        svg.appendChild(
          svgEl("rect", {
            x: x + 1.5,
            y: railY,
            width: cellW - 3,
            height: 24,
            rx: 4,
            fill: "var(--surface-elev)",
            stroke: "var(--border)",
          })
        );

        const chTxt = svgEl("text", {
          x: x + cellW / 2,
          y: railY + 16.5,
          "text-anchor": "middle",
          fill: "var(--text)",
          "font-size": "13.5",
          "font-weight": "600",
        });
        chTxt.textContent = chars[i];
        svg.appendChild(chTxt);
      }
    }

    function drawArc(start, end, dir, heightPx, strokeColor, dashed, rawLabelText, onSelect) {
      const x1 = padX + start * cellW;
      const x2 = padX + end * cellW;
      const yBase = dir < 0 ? railY - 8 : railY + 28;
      const yPeak = yBase + dir * heightPx;
      const midX = (x1 + x2) / 2;

      const glyphs = Array.from(rawLabelText);
      const labelText = glyphs.length > 18 ? glyphs.slice(0, 17).join("") + "…" : rawLabelText;

      const g = svgEl("g", { class: "dag-arc-group" });
      const d = `M ${x1} ${yBase} Q ${midX} ${yPeak} ${x2} ${yBase}`;
      const pathAttrs = {
        d,
        fill: "none",
        stroke: strokeColor,
        "stroke-width": dashed ? "1.6" : "2.4",
        opacity: dashed ? "0.74" : "0.96",
      };
      if (dashed) pathAttrs["stroke-dasharray"] = "4 3";
      g.appendChild(svgEl("path", pathAttrs));

      const apexY = 0.5 * yBase + 0.5 * yPeak;
      const pillRect = svgEl("rect", {
        x: midX - 16,
        y: apexY - 9.5,
        width: 32,
        height: 18,
        rx: 5,
        fill: "var(--surface)",
        stroke: strokeColor,
        "stroke-width": "1.2",
      });
      const lbl = svgEl("text", {
        x: midX,
        y: apexY + 3.5,
        "text-anchor": "middle",
        fill: strokeColor,
        "font-size": "10.5",
        "font-weight": "700",
      });
      lbl.textContent = labelText;

      g.appendChild(pillRect);
      g.appendChild(lbl);
      svg.appendChild(g);

      // Measure actual rendered SVG glyph width so text never protrudes outside pillRect
      let measuredW = glyphs.length * 9.5;
      try {
        const computedLen = lbl.getComputedTextLength();
        if (computedLen > 0) measuredW = computedLen;
      } catch (_) {}
      const pillW = Math.max(26, Math.ceil(measuredW) + 14);
      const clampedCenterX = Math.max(
        pillW / 2 + 4,
        Math.min(totalW - pillW / 2 - 4, midX)
      );
      pillRect.setAttribute("x", String(clampedCenterX - pillW / 2));
      pillRect.setAttribute("width", String(pillW));
      lbl.setAttribute("x", String(clampedCenterX));

      g.addEventListener("mouseenter", onSelect);
      g.addEventListener("click", onSelect);
    }

    for (const tr of info.transitions) {
      const spanLen = tr.end - tr.start;
      const h = Math.min(56, 24 + spanLen * 4.2);
      drawArc(tr.start, tr.end, -1, h, "var(--accent)", false, tr.word, () => {
        showArcDetail(
          `[Stage 2 Winning Basic Word] “${tr.prev}” → “${tr.word}” (pos ${tr.start}..${tr.end})`,
          `count=${tr.pairCount} / front_total=${tr.frontTotal} | step_score=${tr.stepScore.toLocaleString()}`
        );
      });
    }

    for (const al of info.alignments) {
      if (!al.isMerged) continue;
      const spanLen = al.end - al.start;
      const h = Math.min(96, 56 + spanLen * 4.4);
      drawArc(al.start, al.end, -1, h, "var(--emerald-stroke)", false, al.compound, () => {
        showArcDetail(
          `[Stage 3 Merged Compound] “${al.compound}” ← ${al.basics.join(" + ")}`,
          `merge_bonus=+${((al.basics.length - 1) * 1000000).toLocaleString()} | pair_cohesion=+${al.cohesion}`
        );
      });
    }

    const rejectedBasic = info.basicEdges
      .filter((e) => !e.isWinner && e.end - e.start >= 2)
      .sort((a, b) => b.end - b.start - (a.end - a.start))
      .slice(0, 12);

    const rejectedComp = info.compoundArcs
      .filter((c) => !c.isWinner)
      .slice(0, 6);

    rejectedBasic.forEach((edge, idx) => {
      const lane = idx % 3;
      const h = 28 + lane * 20 + Math.min(18, (edge.end - edge.start) * 2.2);
      drawArc(edge.start, edge.end, 1, h, "var(--text-muted)", true, edge.word, () => {
        showArcDetail(
          `[Stage 1 Rejected Basic Candidate] “${edge.word}” (pos ${edge.start}..${edge.end})`,
          "Present in Prefix Trie, outscored by winning Viterbi Bi-Gram path"
        );
      });
    });

    rejectedComp.forEach((comp, idx) => {
      const h = 58 + (idx % 2) * 22;
      drawArc(comp.start, comp.end, 1, h, "var(--amber-fg)", true, comp.word, () => {
        showArcDetail(
          `[Stage 3 Unmerged Overlapping Compound] “${comp.word}” (${comp.basics.join("|")})`,
          `Outscored by Contextual Compound DP (cohesion=${comp.cohesion})`
        );
      });
    });

    const firstMerged = info.alignments.find((a) => a.isMerged);
    if (firstMerged) {
      showArcDetail(
        `Clause highlight: merged compound “${firstMerged.compound}” ← [${firstMerged.basics.join(" + ")}]`,
        `DP bonus=+${((firstMerged.basics.length - 1) * 1000000).toLocaleString()} · cohesion=+${firstMerged.cohesion}`
      );
    } else if (info.transitions.length > 0) {
      const t0 = info.transitions[0];
      showArcDetail(
        `Clause highlight: transition “${t0.prev}” → “${t0.word}”`,
        `count=${t0.pairCount} / total=${t0.frontTotal} · score=${t0.stepScore.toLocaleString()}`
      );
    }
  }

  // 7. Polyglot 5-Language Live Code Snippets
  function renderPolyglotPanels(inputText, segResult) {
    const escaped = inputText.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
    const snippets = {
      js: {
        title: "impl/js/tws.js · Browser & Node.js (0 npm dependencies)",
        code:
          `const { TwsEngine } = require("./impl/js/tws.js");\n` +
          `const res = engine.segment("${escaped}", { topK: 5 });\n` +
          `console.log(res.output);\n` +
          `// => "${segResult.output}"`,
      },
      go: {
        title: "impl/go/tws.go · Pure Go Standard Library (0 external modules)",
        code:
          `engine, err := tws.FromDataDir("data")\n` +
          `if err != nil { log.Fatal(err) }\n` +
          `res := engine.Segment("${escaped}", 5, nil, nil)\n` +
          `fmt.Println(res.Output) // => "${segResult.output}"`,
      },
      rust: {
        title: "impl/rust/src/lib.rs · Pure Rust std ([dependencies] is empty)",
        code:
          `use std::path::Path;\n` +
          `use tws::TwsEngine;\n\n` +
          `let engine = TwsEngine::from_data_dir(Path::new("data"))?;\n` +
          `let res = engine.segment("${escaped}", 5, None, None);\n` +
          `println!("{}", res.output); // => "${segResult.output}"`,
      },
      php: {
        title: "impl/php/src/TwsEngine.php · Pure PHP 8+ (0 Composer packages)",
        code:
          `require_once __DIR__ . '/impl/php/src/TwsEngine.php';\n\n` +
          `$engine = TwsEngine::fromDataDir(__DIR__ . '/data');\n` +
          `$res = $engine->segment("${escaped}", topK: 5);\n` +
          `echo $res['output']; // => "${segResult.output}"`,
      },
      python: {
        title: "impl/python/tws/engine.py · Pure Python 3 stdlib (0 pip packages)",
        code:
          `from tws.engine import TwsEngine\n\n` +
          `engine = TwsEngine.from_data_dir("data")\n` +
          `res = engine.segment("${escaped}", top_k=5)\n` +
          `print(res["output"]) # => "${segResult.output}"`,
      },
    };

    for (const [lang, meta] of Object.entries(snippets)) {
      const slot = document.querySelector(`[data-lang-panel="${lang}"]`);
      if (!slot) continue;
      const codeId = `poly-code-${lang}`;
      slot.innerHTML =
        `<div class="code-stage">` +
        `<div class="code-stage-head">` +
        `<span>${meta.title}</span>` +
        `<span class="copy-wrap">` +
        `<button type="button" class="copy-button" command="--copy" commandfor="${codeId}">Copy Code</button>` +
        `<span class="tip" role="status"></span>` +
        `</span>` +
        `</div>` +
        `<pre><code id="${codeId}"></code></pre>` +
        `</div>`;
      document.getElementById(codeId).textContent = meta.code;
    }

    const compactJson =
      `{\n` +
      `  "output": ${JSON.stringify(segResult.output)},\n` +
      `  "compound_tokens": ${JSON.stringify(segResult.compound_tokens)},\n` +
      `  "basic_tokens": ${JSON.stringify(segResult.basic_tokens)},\n` +
      `  "top1_score": ${segResult.top1_score},\n` +
      `  "top1_oov": ${segResult.top1_oov}\n` +
      `}`;
    document.getElementById("live-json-preview").textContent = compactJson;
    syncHorizontalScrollers();
  }

  function computeTokenSpans(tokens) {
    const map = new Set();
    let pos = 0;
    for (const t of tokens) {
      const ln = Array.from(t).length;
      map.add(`${pos}:${pos + ln}:${t}`);
      pos += ln;
    }
    return map;
  }

  // 8. Master Live Demo Update
  function runAllLiveViews() {
    const text = inputEl.value || "";
    const topK = Number(document.getElementById("select-topk").value) || 5;
    const addedWords = getLinesFromTextarea("added-words-input");
    const removedWords = getLinesFromTextarea("removed-words-input");
    const opts = { topK, addedWords, removedWords };

    document.getElementById("custom-dict-indicator").textContent =
      `Custom Lexicon: +${addedWords.length} / -${removedWords.length}`;

    const t0 = performance.now();
    const res = engine.segment(text, opts);
    const segMs = (performance.now() - t0).toFixed(2);

    const metricsEl = document.getElementById("live-metrics");
    metricsEl.innerHTML = "";
    const pTime = document.createElement("span");
    pTime.className = "metric-pill";
    pTime.innerHTML = `<strong>${segMs} ms</strong>`;

    const pWords = document.createElement("span");
    pWords.className = "metric-pill";
    pWords.innerHTML = `Compounds: <strong>${res.compound_tokens.length}</strong> · Basic: <strong>${res.basic_tokens.length}</strong>`;

    const pOov = document.createElement("span");
    pOov.className = res.top1_oov > 0 ? "metric-pill warn" : "metric-pill ok";
    pOov.textContent = res.top1_oov > 0 ? `OOV: ${res.top1_oov}` : "OOV: 0";
    metricsEl.append(pTime, pWords, pOov);

    const alignFlow = document.getElementById("alignment-flow");
    alignFlow.innerHTML = "";
    res.sentences.forEach((sent, sIdx) => {
      if (sIdx > 0) {
        const sp = document.createElement("div");
        sp.className = "align-card is-space";
        sp.textContent = "␣";
        sp.setAttribute("aria-label", "Space delimiter");
        alignFlow.appendChild(sp);
      }
      const inspect = engine.inspectChunk(sent.text, opts);
      for (const al of inspect.alignments) {
        const card = document.createElement("div");
        card.className = al.isMerged ? "align-card is-compound" : "align-card";
        const top = document.createElement("div");
        top.className = "align-top";
        top.textContent = al.compound;

        const sub = document.createElement("div");
        sub.className = "align-sub";
        sub.textContent = al.isMerged ? al.basics.join(" · ") : "basic";

        card.append(top, sub);
        alignFlow.appendChild(card);
      }
    });

    document.getElementById("pipe-output-code").textContent = res.output || "";
    document.getElementById("basic-output-hidden").textContent = res.basic_tokens.join("|");
    document.getElementById("json-array-hidden").textContent = JSON.stringify(res.compound_tokens);

    const pillsEl = document.getElementById("clause-pills");
    pillsEl.innerHTML = "";
    if (selectedClauseIdx >= res.sentences.length) {
      selectedClauseIdx = 0;
    }
    if (res.sentences.length > 1) {
      res.sentences.forEach((sent, idx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "clause-btn";
        b.setAttribute("aria-pressed", idx === selectedClauseIdx ? "true" : "false");
        b.textContent = `Clause ${idx + 1}: “${sent.text.slice(0, 26)}${sent.text.length > 26 ? "…" : ""}”`;
        b.addEventListener("click", () => {
          selectedClauseIdx = idx;
          runAllLiveViews();
        });
        pillsEl.appendChild(b);
      });
    }

    const activeChunk = res.sentences[selectedClauseIdx]
      ? res.sentences[selectedClauseIdx].text
      : "";
    renderLatticeSvg(activeChunk, opts);

    // Battle vs Greedy Longest-Match
    const greedyRes = engine.greedySegment(text, opts);
    const twsSpanSet = computeTokenSpans(res.compound_tokens);
    const greedySpanSet = computeTokenSpans(greedyRes.tokens);

    const twsListEl = document.getElementById("battle-tws-tokens");
    const greedyListEl = document.getElementById("battle-greedy-tokens");
    twsListEl.innerHTML = "";
    greedyListEl.innerHTML = "";

    let diffCount = 0;
    let posT = 0;
    for (const tok of res.compound_tokens) {
      const ln = Array.from(tok).length;
      const key = `${posT}:${posT + ln}:${tok}`;
      posT += ln;
      const span = document.createElement("span");
      const differs = !greedySpanSet.has(key);
      if (differs) diffCount++;
      span.className = differs ? "btok diff-win" : "btok";
      span.textContent = tok;
      twsListEl.appendChild(span);
    }

    let posG = 0;
    for (const tok of greedyRes.tokens) {
      const ln = Array.from(tok).length;
      const key = `${posG}:${posG + ln}:${tok}`;
      posG += ln;
      const span = document.createElement("span");
      span.className = !twsSpanSet.has(key) ? "btok diff-greedy" : "btok";
      span.textContent = tok;
      greedyListEl.appendChild(span);
    }

    document.getElementById("tws-token-count").textContent = `${res.compound_tokens.length} tokens`;
    document.getElementById("greedy-token-count").textContent = `${greedyRes.tokens.length} tokens`;

    const diffBadge = document.getElementById("battle-diff-badge");
    if (diffCount > 0) {
      diffBadge.className = "metric-pill ok";
      diffBadge.textContent = `v2 resolved ${diffCount} boundary ${diffCount === 1 ? "difference" : "differences"} vs. Longest-Match`;
    } else {
      diffBadge.className = "metric-pill";
      diffBadge.textContent = "Identical boundaries on this input";
    }

    // Top-K Candidate Tables
    const topkWrap = document.getElementById("topk-tables-wrap");
    topkWrap.innerHTML = "";
    res.sentences.forEach((sent, sIdx) => {
      if (!sent.candidates || sent.candidates.length === 0) return;
      const capId = `tk-cap-${sIdx}`;
      const wrapper = document.createElement("div");
      wrapper.className = "table-wrapper";
      if (sIdx > 0) wrapper.style.marginBlockStart = "0.85rem";

      const table = document.createElement("table");
      table.className = "cand-table";
      const cap = document.createElement("caption");
      cap.id = capId;
      cap.textContent = `Top\u2011${topK} Viterbi Bi\u2011Gram Candidate Paths (Clause ${sIdx + 1}: “${sent.text}”)`;
      table.appendChild(cap);

      const thead = document.createElement("thead");
      thead.innerHTML =
        `<tr>` +
        `<th scope="col">Rank</th>` +
        `<th scope="col">Compound Output</th>` +
        `<th scope="col">Basic Word Lattice</th>` +
        `<th scope="col">Log-Score</th>` +
        `<th scope="col">OOV</th>` +
        `<th scope="col">Online Teaching</th>` +
        `</tr>`;
      table.appendChild(thead);

      const scores = sent.candidates.map((c) => c.score);
      const maxS = Math.max(...scores);
      const minS = Math.min(...scores);
      const spanS = Math.max(1, maxS - minS);

      const tbody = document.createElement("tbody");
      sent.candidates.forEach((cand, cIdx) => {
        const tr = document.createElement("tr");

        const th = document.createElement("th");
        th.scope = "row";
        th.textContent = cIdx === 0 ? "#1 (Winner)" : `#${cIdx + 1}`;

        const tdOut = document.createElement("td");
        tdOut.className = "seq-cell";
        tdOut.lang = "th";
        tdOut.textContent = cand.output;

        const tdBas = document.createElement("td");
        tdBas.className = "seq-cell";
        tdBas.lang = "th";
        tdBas.textContent = cand.basic.join(" · ");

        const pct =
          sent.candidates.length === 1
            ? 100
            : Math.round(22 + 78 * ((cand.score - minS) / spanS));
        const tdScore = document.createElement("td");
        tdScore.innerHTML =
          `<div class="score-meter">` +
          `<div class="score-bar-bg"><div class="score-bar-fg" style="inline-size:${pct}%"></div></div>` +
          `<span style="font-family:var(--font-mono);">${cand.score.toLocaleString()}</span>` +
          `</div>`;

        const tdOov = document.createElement("td");
        tdOov.textContent = String(cand.oov_count);

        const tdVote = document.createElement("td");
        const vBtn = document.createElement("button");
        vBtn.type = "button";
        vBtn.className = "btn btn-sm";
        vBtn.textContent = "Teach Path (+15)";
        vBtn.disabled = cand.basic.length < 2;
        vBtn.addEventListener("click", () => {
          engine.learnFeedbackInPlace(cand.basic, 15);
          voteCounter++;
          document.getElementById("vote-counter").textContent = String(voteCounter);
          for (let i = 0; i < cand.basic.length - 1; i++) {
            const pk = `${cand.basic[i]} → ${cand.basic[i + 1]}`;
            learnedDeltas.set(pk, (learnedDeltas.get(pk) || 0) + 15);
          }
          const tray = document.getElementById("learned-tray");
          tray.hidden = false;
          document.getElementById("learned-items").textContent = Array.from(
            learnedDeltas.entries()
          )
            .slice(-8)
            .map(([k, v]) => `${k} (+${v})`)
            .join("  ·  ");
          runAllLiveViews();
        });
        tdVote.appendChild(vBtn);

        tr.append(th, tdOut, tdBas, tdScore, tdOov, tdVote);
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      wrapper.appendChild(table);
      topkWrap.appendChild(wrapper);
    });

    renderPolyglotPanels(text, res);
    syncAllAutoGrowTextareas();
    syncHorizontalScrollers();
  }

  // Preset Chips, Random Sample & Clear Buttons
  const extraSamples = [
    "คณะรัฐมนตรีอนุมัติงบประมาณพัฒนาโครงสร้างพื้นฐานด้านเศรษฐกิจดิจิทัลอย่างต่อเนื่อง",
    "คนไข้ในโรงพยาบาลขอนอนพักในห้องพิเศษหลังจากหมอวางยาสลบเสร็จเรียบร้อย",
    "นักวิเคราะห์มองว่าตลาดหุ้นไทยและเทคโนโลยีปัญญาประดิษฐ์จะเติบโตอย่างก้าวกระโดด",
    "ตากลมเย็นสบายริมทะเลจนเด็กตากลมเผลอหลับอยู่บนเตียงผ้าใบ",
    "ผู้ประกอบการสตาร์ตอัพด้านฟินเทคใช้ระบบคลาวด์ประมวลผลข้อมูลขนาดใหญ่แบบเรียลไทม์",
  ];
  let sampleCursor = 0;

  const presetChips = Array.from(document.querySelectorAll(".preset-chip"));
  presetChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      presetChips.forEach((c) => c.removeAttribute("data-active"));
      chip.setAttribute("data-active", "true");
      selectedClauseIdx = 0;
      inputEl.value = chip.getAttribute("data-preset");
      runAllLiveViews();
    });
  });

  document.getElementById("btn-segment").addEventListener("click", runAllLiveViews);
  document.getElementById("btn-random-sample").addEventListener("click", () => {
    presetChips.forEach((c) => c.removeAttribute("data-active"));
    const pool = packed.sampleCorpus
      .map((line) => line.replace(/\|/g, ""))
      .concat(extraSamples);
    inputEl.value = pool[sampleCursor % pool.length];
    sampleCursor += 3;
    selectedClauseIdx = 0;
    runAllLiveViews();
  });

  document.getElementById("btn-clear-input").addEventListener("click", () => {
    presetChips.forEach((c) => c.removeAttribute("data-active"));
    inputEl.value = "";
    inputEl.focus();
    runAllLiveViews();
  });

  inputEl.addEventListener("input", () => {
    presetChips.forEach((c) => c.removeAttribute("data-active"));
    runAllLiveViews();
  });
  document.getElementById("select-topk").addEventListener("change", runAllLiveViews);

  document.getElementById("btn-reset-votes").addEventListener("click", () => {
    engine = new TWS.TwsEngine(packed.unbreakable, packed.breakable, packed.wordPairs);
    voteCounter = 0;
    learnedDeltas.clear();
    document.getElementById("vote-counter").textContent = "0";
    document.getElementById("learned-tray").hidden = true;
    runAllLiveViews();
  });

  // 9. Custom Dictionary Studio & Two-Level Builder
  function persistCustomDict() {
    try {
      localStorage.setItem(STORAGE_ADDED, document.getElementById("added-words-input").value);
      localStorage.setItem(STORAGE_REMOVED, document.getElementById("removed-words-input").value);
    } catch (_) {}
    const toast = document.getElementById("dict-save-toast");
    toast.hidden = false;
    setTimeout(() => (toast.hidden = true), 2000);
    runAllLiveViews();
  }

  document.getElementById("btn-save-dict").addEventListener("click", persistCustomDict);
  document.getElementById("btn-demo-oov").addEventListener("click", () => {
    document.getElementById("added-words-input").value = "ฟลักซ์\nฟลักซ์โซดา\nควาร์กซิงก์\nฟลักซ์ยูซุ";
    document.getElementById("removed-words-input").value = "";
    persistCustomDict();
  });
  document.getElementById("btn-clear-dict").addEventListener("click", () => {
    document.getElementById("added-words-input").value = "";
    document.getElementById("removed-words-input").value = "";
    persistCustomDict();
  });

  function renderTwoLevelDictBuilder() {
    const raw = document.getElementById("raw-dict-builder-input").value || "";
    const words = raw
      .split(/[\n,]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    const built = TWS.TwsEngine.buildDict(words);
    const out = document.getElementById("build-dict-output");
    out.innerHTML = "";

    const uCard = document.createElement("div");
    uCard.className = "battle-card";
    uCard.innerHTML = `<div class="battle-head"><h3>Unbreakable Basic Words (${built.unbreakable.length})</h3></div>`;
    const uList = document.createElement("div");
    uList.className = "tok-list";
    uList.lang = "th";
    for (const w of built.unbreakable) {
      const s = document.createElement("span");
      s.className = "btok";
      s.textContent = w;
      uList.appendChild(s);
    }
    uCard.appendChild(uList);

    const bCard = document.createElement("div");
    bCard.className = "battle-card tws-card";
    bCard.innerHTML = `<div class="battle-head"><h3>Breakable Compound Rules (${built.breakable.length})</h3></div>`;
    const bList = document.createElement("div");
    bList.className = "tok-list";
    bList.lang = "th";
    for (const rule of built.breakable) {
      const s = document.createElement("span");
      s.className = "btok diff-win";
      s.style.fontFamily = "var(--font-mono)";
      s.style.fontSize = "0.83rem";
      s.textContent = rule;
      bList.appendChild(s);
    }
    bCard.appendChild(bList);

    out.append(uCard, bCard);
  }

  document.getElementById("btn-build-dict").addEventListener("click", renderTwoLevelDictBuilder);

  // 10. Corpus Trainer & Exact Character-Span F1 Evaluator
  document.getElementById("corpus-input").value = packed.sampleCorpus.join("\n");

  function calcF1(ev) {
    const p = ev.pred_spans > 0 ? ev.correct_spans / ev.pred_spans : 0;
    const r = ev.gold_spans > 0 ? ev.correct_spans / ev.gold_spans : 0;
    const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;
    return { p, r, f1 };
  }

  function fmtPct(v) {
    return (v * 100).toFixed(2) + "%";
  }

  function runCorpusTrainerAndEval() {
    const lines = getLinesFromTextarea("corpus-input");
    const inc = Math.max(1, Number(document.getElementById("train-inc-input").value) || 35);
    const probe = document.getElementById("train-probe-input").value || "";

    const baseEv = engine.evaluate(lines);
    const baseM = calcF1(baseEv);
    const beforeProbe = engine.segment(probe, { topK: 2 });
    const afterProbe = engine.trainAndSegment(lines, inc, probe, 2);

    const trainedPairs = new Map();
    for (const [fw, rm] of engine.pairCount.entries()) {
      trainedPairs.set(fw, new Map(rm));
    }
    const newWords = [];
    const newSet = new Set();
    for (const line of lines) {
      for (const clause of line.split(/\s+/).filter(Boolean)) {
        const toks = clause.replace(/^\|+|\|+$/g, "").split("|").filter(Boolean);
        const exp = [];
        for (const t of toks) {
          if (engine.compoundToBasic.has(t)) {
            exp.push(...engine.compoundToBasic.get(t));
          } else {
            exp.push(t);
            if (!engine.baseUnbreakableSet.has(t) && Array.from(t).length >= 2 && !newSet.has(t)) {
              newSet.add(t);
              newWords.push(t);
            }
          }
        }
        for (let i = 0; i < exp.length - 1; i++) {
          let inner = trainedPairs.get(exp[i]);
          if (!inner) {
            inner = new Map();
            trainedPairs.set(exp[i], inner);
          }
          inner.set(exp[i + 1], (inner.get(exp[i + 1]) || 0) + inc);
        }
      }
    }

    const pairRows = [];
    for (const [fw, rm] of trainedPairs.entries()) {
      for (const [rw, cnt] of rm.entries()) {
        pairRows.push([fw, rw, cnt]);
      }
    }
    const trainedEng = new TWS.TwsEngine(
      packed.unbreakable.concat(newWords),
      packed.breakable,
      pairRows
    );
    const afterEv = trainedEng.evaluate(lines);
    const afterM = calcF1(afterEv);

    const area = document.getElementById("eval-results-area");
    area.innerHTML = "";

    const grid = document.createElement("div");
    grid.className = "battle-grid";

    const cBefore = document.createElement("div");
    cBefore.className = "battle-card";
    cBefore.innerHTML =
      `<div class="battle-head"><h3>Before Training (Base Model)</h3><span class="metric-pill">OOV: ${beforeProbe.top1_oov}</span></div>` +
      `<code class="pipe-code" lang="th"></code>`;
    cBefore.querySelector("code").textContent = beforeProbe.output;

    const cAfter = document.createElement("div");
    cAfter.className = "battle-card tws-card";
    cAfter.innerHTML =
      `<div class="battle-head"><h3>After Corpus Training (+${newWords.length} new words)</h3><span class="metric-pill ok">OOV: ${afterProbe.top1_oov}</span></div>` +
      `<code class="pipe-code" lang="th"></code>`;
    cAfter.querySelector("code").textContent = afterProbe.output;

    grid.append(cBefore, cAfter);
    area.appendChild(grid);

    const wrap = document.createElement("div");
    wrap.className = "table-wrapper";
    wrap.innerHTML =
      `<table class="eval-table">` +
      `<caption id="eval-cap">Exact Character-Span Accuracy across ${lines.length} Corpus Sentences</caption>` +
      `<thead><tr>` +
      `<th scope="col">Model</th><th scope="col">Precision</th><th scope="col">Recall</th><th scope="col">F1-Score</th><th scope="col">Spans (Hit / Pred / Gold)</th>` +
      `</tr></thead>` +
      `<tbody>` +
      `<tr><th scope="row">Base Practical Model</th><td>${fmtPct(baseM.p)}</td><td>${fmtPct(baseM.r)}</td><td><strong>${fmtPct(baseM.f1)}</strong></td><td>${baseEv.correct_spans} / ${baseEv.pred_spans} / ${baseEv.gold_spans}</td></tr>` +
      `<tr><th scope="row">Trained Model (+Increment ${inc})</th><td>${fmtPct(afterM.p)}</td><td>${fmtPct(afterM.r)}</td><td><strong>${fmtPct(afterM.f1)}</strong></td><td>${afterEv.correct_spans} / ${afterEv.pred_spans} / ${afterEv.gold_spans}</td></tr>` +
      `</tbody></table>`;
    area.appendChild(wrap);

    globalThis.__latestTrainedPairRows = pairRows;
    document.getElementById("trainer-summary-pill").textContent =
      `Learned +${newWords.length} new words · ${pairRows.length.toLocaleString()} total Bi-Grams`;
  }

  document.getElementById("btn-run-train-eval").addEventListener("click", runCorpusTrainerAndEval);
  document.getElementById("btn-inject-new-corpus").addEventListener("click", () => {
    const el = document.getElementById("corpus-input");
    const extra = [
      "น้อง|ตา|กลม|ดื่ม|ฟลักซ์ยูซุ|ร้อน|ทุก|เช้า",
      "ทีม|วิศวกร|ทำงาน|ที่|ควาร์กซิงก์|ไทย",
    ].join("\n");
    el.value = el.value.trim() + "\n" + extra;
    runCorpusTrainerAndEval();
  });

  document.getElementById("btn-export-tsv").addEventListener("click", () => {
    if (!globalThis.__latestTrainedPairRows) runCorpusTrainerAndEval();
    const rows = (globalThis.__latestTrainedPairRows || []).slice();
    rows.sort((a, b) => TWS.compareCodepoints(a[0], b[0]) || TWS.compareCodepoints(a[1], b[1]));
    const tsv = rows.map((r) => `${r[0]}\t${r[1]}\t${r[2]}`).join("\n") + "\n";
    const blob = new Blob([tsv], { type: "text/tab-separated-values;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "word_pairs_trained.tsv";
    a.click();
    URL.revokeObjectURL(url);
  });

  ["added-words-input", "removed-words-input", "raw-dict-builder-input"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", () => syncAutoGrowTextarea(el));
  });

  runAllLiveViews();
  renderTwoLevelDictBuilder();
  runCorpusTrainerAndEval();
  syncAllAutoGrowTextareas();
  syncHorizontalScrollers();
})();
