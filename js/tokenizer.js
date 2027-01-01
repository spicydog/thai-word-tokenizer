/**
 * Backwards-Compatible v1 API Shim (`buildThaiDictionary()`, `tokenize(str)`)
 * for `spicydog/thai-word-segmentation` (formerly `thai-word-tokenizer`),
 * now powered by the Zero-Dependency v2 3-Stage Text Mining Engine
 * (`impl/js/tws.js` + `demo/packed_data.js`).
 *
 * No jQuery and no external network requests required.
 */
(function (root) {
  "use strict";

  var cachedEngine = null;

  function ensureEngine() {
    if (cachedEngine) return cachedEngine;
    if (typeof module === "object" && module.exports && typeof require === "function") {
      var TWS = root.TWS || require("../impl/js/tws.js");
      if (!root.TWS_PACKED_DATA) {
        require("../demo/packed_data.js");
      }
      var d = root.TWS_PACKED_DATA;
      cachedEngine = new TWS.TwsEngine(d.unbreakable, d.breakable, d.wordPairs);
      return cachedEngine;
    }
    if (root.TWS && root.TWS_PACKED_DATA) {
      var p = root.TWS_PACKED_DATA;
      cachedEngine = new root.TWS.TwsEngine(p.unbreakable, p.breakable, p.wordPairs);
      return cachedEngine;
    }
    throw new Error(
      "Thai Word Segmentation v2: include impl/js/tws.js and demo/packed_data.js before calling tokenize()."
    );
  }

  function buildThaiDictionary() {
    return ensureEngine();
  }

  function tokenize(text) {
    var eng = ensureEngine();
    return eng.segment(String(text || ""), { topK: 1 }).compound_tokens;
  }

  root.buildThaiDictionary = buildThaiDictionary;
  root.tokenize = tokenize;

  if (typeof module === "object" && module.exports) {
    module.exports = { buildThaiDictionary: buildThaiDictionary, tokenize: tokenize };
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
