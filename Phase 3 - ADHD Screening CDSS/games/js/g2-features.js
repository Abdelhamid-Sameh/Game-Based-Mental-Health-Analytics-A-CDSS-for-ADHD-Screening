/**
 * g2-features.js — G2 (Memory Card Matching) feature extractor.
 *
 * Exposes a single global function: computeG2Features(game2Log)
 *
 * The logic is identical to the computeGame2() function in the Phase 1
 * results.html, ensuring feature values are consistent across the data
 * collection pipeline and the Phase 3 clinical dashboard.
 */

(function () {
  "use strict";

  // ── Rounding helper (4 decimal places) ───────────────────────────────────────
  function round4(v) {
    return Math.round(v * 10000) / 10000;
  }

  // ── Main extractor ────────────────────────────────────────────────────────────
  /**
   * Compute the 10 G2 memory/shifting features from the raw event log.
   *
   * @param {Array} log  game2_log array produced by games/game2/js/BrowserInterface.js
   * @returns {Object}   flat dict keyed by feature name, values rounded to 4 d.p.
   */
  function computeG2Features(log) {
    // Second-flip events carry pair outcomes
    var pairs    = log.filter(function (e) { return e.event_type === "flip" && e.flip_in_pair === 2; });
    var allFlips = log.filter(function (e) { return e.event_type === "flip"; });

    function roundAcc(roundNum) {
      var rp = pairs.filter(function (p) { return p.round === roundNum; });
      if (rp.length === 0) return null;
      return rp.filter(function (p) { return p.match_result === "correct"; }).length / rp.length;
    }

    // g2_wm_easy / g2_wm_medium / g2_wm_hard: per-round accuracy (rounds 1–3)
    var wmEasy   = roundAcc(1);
    var wmMedium = roundAcc(2);
    var wmHard   = roundAcc(3);

    // g2_mean_time_per_pair: rounds 1–3 only
    // Round 4 is excluded — the sum-to-21 arithmetic inflates flip time
    // structurally, not due to processing speed differences.
    var validPairs = pairs.filter(function (p) {
      return p.round <= 3 &&
             p.time_between_flips_ms !== null &&
             p.time_between_flips_ms <= 30000;
    });
    var meanTime = validPairs.length > 0
      ? validPairs.reduce(function (s, p) { return s + p.time_between_flips_ms; }, 0) / validPairs.length
      : null;

    // g2_switch_cost: round-3 accuracy minus round-4 accuracy
    // A positive value means performance dropped after the rule switch.
    var accR3 = roundAcc(3);
    var accR4 = roundAcc(4);
    var switchCost     = (accR3 !== null && accR4 !== null) ? accR3 - accR4 : null;
    var accPostSwitch  = accR4;

    // g2_perseveration_rate:
    // Round-4 incorrect pairs where both card_values are identical / total round-4 incorrect pairs.
    // Tests whether the participant perseverates on the old "identical match" rule.
    var r4incorrect = pairs.filter(function (p) {
      return p.round === 4 && p.match_result === "incorrect";
    });
    var perseverationRate = null;
    if (r4incorrect.length > 0) {
      // Build map: pair_attempt_id → [card_values] for all round-4 flips
      var pairMap = {};
      allFlips.filter(function (f) { return f.round === 4; }).forEach(function (f) {
        if (!pairMap[f.pair_attempt_id]) pairMap[f.pair_attempt_id] = [];
        pairMap[f.pair_attempt_id].push(f.card_value);
      });
      var persCount = 0;
      r4incorrect.forEach(function (p) {
        var vals = pairMap[p.pair_attempt_id];
        if (vals && vals.length === 2 && vals[0] === vals[1]) persCount++;
      });
      perseverationRate = persCount / r4incorrect.length;
    }

    // g2_wm_accuracy_slope: OLS slope of accuracy across rounds 1 → 2 → 3.
    // A steeper negative slope = accelerating WM breakdown under increasing load.
    var wmAccuracySlope = null;
    if (wmEasy !== null && wmMedium !== null && wmHard !== null) {
      var xs = [1, 2, 3];
      var ys = [wmEasy, wmMedium, wmHard];
      var xMean = 2; // (1+2+3)/3
      var yMean = (wmEasy + wmMedium + wmHard) / 3;
      var num = xs.reduce(function (s, x, i) { return s + (x - xMean) * (ys[i] - yMean); }, 0);
      var den = xs.reduce(function (s, x)    { return s + Math.pow(x - xMean, 2); }, 0); // = 2
      wmAccuracySlope = num / den;
    }

    // g2_round4_vs_round13_time_ratio: mean flip-time in Round 4 / mean flip-time in Rounds 1–3.
    // A large ratio suggests genuine sum computation; near 1 suggests guessing/perseveration.
    var r4ValidPairs = pairs.filter(function (p) {
      return p.round === 4 &&
             p.time_between_flips_ms !== null &&
             p.time_between_flips_ms <= 30000;
    });
    var r4MeanTime = r4ValidPairs.length > 0
      ? r4ValidPairs.reduce(function (s, p) { return s + p.time_between_flips_ms; }, 0) / r4ValidPairs.length
      : null;
    var round4VsRound13TimeRatio = (r4MeanTime !== null && meanTime !== null && meanTime > 0)
      ? r4MeanTime / meanTime : null;

    // g2_first_pair_accuracy: mean accuracy on the first pair attempted in each of rounds 1–3.
    // Captures early-round WM performance before fatigue/load effects compound.
    function firstPairAcc(roundNum) {
      var roundPairs = pairs.filter(function (p) { return p.round === roundNum; });
      if (roundPairs.length === 0) return null;
      var minId = Math.min.apply(null, roundPairs.map(function (p) { return p.pair_attempt_id; }));
      var fp = roundPairs.filter(function (p) { return p.pair_attempt_id === minId; })[0];
      return fp ? (fp.match_result === "correct" ? 1 : 0) : null;
    }
    var fpAccs = [1, 2, 3].map(firstPairAcc).filter(function (v) { return v !== null; });
    var firstPairAccuracy = fpAccs.length > 0
      ? fpAccs.reduce(function (a, b) { return a + b; }, 0) / fpAccs.length : null;

    return {
      g2_wm_easy:                        wmEasy      !== null ? round4(wmEasy)      : null,
      g2_wm_medium:                      wmMedium    !== null ? round4(wmMedium)    : null,
      g2_wm_hard:                        wmHard      !== null ? round4(wmHard)      : null,
      g2_mean_time_per_pair:             meanTime    !== null ? round4(meanTime)    : null,
      g2_switch_cost:                    switchCost  !== null ? round4(switchCost)  : null,
      g2_accuracy_post_switch:           accPostSwitch !== null ? round4(accPostSwitch) : null,
      g2_perseveration_rate:             perseverationRate !== null ? round4(perseverationRate) : null,
      g2_wm_accuracy_slope:              wmAccuracySlope !== null ? round4(wmAccuracySlope) : null,
      g2_round4_vs_round13_time_ratio:   round4VsRound13TimeRatio !== null ? round4(round4VsRound13TimeRatio) : null,
      g2_first_pair_accuracy:            firstPairAccuracy !== null ? round4(firstPairAccuracy) : null,
    };
  }

  window.computeG2Features = computeG2Features;
})();
