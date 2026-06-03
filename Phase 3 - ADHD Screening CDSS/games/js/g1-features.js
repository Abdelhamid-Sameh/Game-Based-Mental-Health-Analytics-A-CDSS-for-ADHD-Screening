/**
 * g1-features.js — G1 (Whack-a-Mole CPT) feature extractor.
 *
 * Exposes a single global function: computeG1Features(game1Log)
 *
 * The logic is identical to the computeGame1() function in the Phase 1
 * results.html, ensuring feature values are consistent across the data
 * collection pipeline and the Phase 3 clinical dashboard.
 *
 * Offline-safe: the inverse normal CDF used for d-prime is implemented
 * inline (Acklam rational approximation, ~9-digit accuracy) so no CDN
 * dependency is needed.
 */

(function () {
  "use strict";

  // ── Inverse normal CDF (probit) ──────────────────────────────────────────────
  // Acklam (2010) rational approximation — matches jStat.normal.inv to >9 digits.
  // Used only for d-prime; replaces the CDN jStat dependency from results.html.
  function normInv(p) {
    var a = [
      -3.969683028665376e+01,  2.209460984245205e+02,
      -2.759285104469687e+02,  1.383577518672690e+02,
      -3.066479806614716e+01,  2.506628277459239e+00,
    ];
    var b = [
      -5.447609879822406e+01,  1.615858368580409e+02,
      -1.556989798598866e+02,  6.680131188771972e+01,
      -1.328068155288572e+01,
    ];
    var c = [
      -7.784894002430293e-03, -3.223964580411365e-01,
      -2.400758277161838e+00, -2.549732539343734e+00,
       4.374664141464968e+00,  2.938163982698783e+00,
    ];
    var d = [
       7.784695709041462e-03,  3.224671290700398e-01,
       2.445134137142996e+00,  3.754408661907416e+00,
    ];

    var pLow = 0.02425;
    var pHigh = 1 - pLow;
    var q, r;

    if (p < pLow) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /
             ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);
    } else if (p <= pHigh) {
      q = p - 0.5;
      r = q * q;
      return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q /
             (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
    } else {
      q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /
              ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);
    }
  }

  // ── Rounding helper (4 decimal places) ───────────────────────────────────────
  function round4(v) {
    return Math.round(v * 10000) / 10000;
  }

  // ── Main extractor ────────────────────────────────────────────────────────────
  /**
   * Compute the 10 G1 CPT features from the raw event log.
   *
   * @param {Array} log  game1_log array produced by games/game1/js/script.js
   * @returns {Object}   flat dict keyed by feature name, values rounded to 4 d.p.
   */
  function computeG1Features(log) {
    var targets     = log.filter(function (t) { return t.entity_type === "target";     });
    var distractors = log.filter(function (t) { return t.entity_type === "distractor"; });

    var targetHits = targets.filter(function (t) { return t.correct === true; });

    var hitRate = targets.length > 0
      ? targetHits.length / targets.length : 0;
    var omissionRate = targets.length > 0
      ? (targets.length - targetHits.length) / targets.length : 0;
    var commissionErrors = distractors.filter(function (t) { return t.correct === false; });
    var commissionRate = distractors.length > 0
      ? commissionErrors.length / distractors.length : 0;

    // RT on correct target hits (all positive RTs — no upper cutoff)
    var rts = targetHits
      .map(function (t) { return t.reaction_time_ms; })
      .filter(function (v) { return v !== null && v > 0; });
    var meanRt = rts.length > 0
      ? rts.reduce(function (a, b) { return a + b; }, 0) / rts.length : null;
    var rtStd = rts.length > 1
      ? Math.sqrt(rts.reduce(function (s, v) { return s + Math.pow(v - meanRt, 2); }, 0) / (rts.length - 1))
      : null;

    // Vigilance decrement: hit_rate_block3 − hit_rate_block1 (rate difference, not RT)
    function blockHitRate(blockNum) {
      var bt = targets.filter(function (t) { return t.block === blockNum; });
      return bt.length > 0
        ? bt.filter(function (t) { return t.correct; }).length / bt.length : null;
    }
    var hrB1 = blockHitRate(1);
    var hrB3 = blockHitRate(3);
    var vigilanceDecrement = (hrB1 !== null && hrB3 !== null) ? hrB3 - hrB1 : null;

    // d-prime: Z(clamp(hitRate)) − Z(clamp(falseAlarmRate))
    // Clamp to [0.01, 0.99] — matches results.html exactly
    var clamp = function (v) { return Math.max(0.01, Math.min(0.99, v)); };
    var dPrime = normInv(clamp(hitRate), 0, 1) - normInv(clamp(commissionRate), 0, 1);

    // g1_double_hit_mole_rate: targets tapped more than once / total targets
    var doubleHitMoleCount = targets.filter(function (t) {
      return (t.double_hit_count || 0) > 0;
    }).length;
    var doubleHitMoleRate = targets.length > 0 ? doubleHitMoleCount / targets.length : 0;

    // g1_double_hit_rabbit_rate: distractors tapped more than once / total distractors
    var doubleHitRabbitCount = commissionErrors.filter(function (t) {
      return (t.double_hit_count || 0) > 0;
    }).length;
    var doubleHitRabbitRate = distractors.length > 0
      ? doubleHitRabbitCount / distractors.length : 0;

    // g1_fast_commission_rate: commissions with RT below the participant's own
    // 10th-percentile RT (computed across all taps: hits + commissions).
    // Falls back to 200 ms if fewer than 10 taps.
    var commissionRTs = commissionErrors
      .map(function (t) { return t.reaction_time_ms; })
      .filter(function (v) { return v !== null && v > 0; });
    var allTapRTs = rts.concat(commissionRTs).sort(function (a, b) { return a - b; });
    var rtThreshold = allTapRTs.length >= 10
      ? allTapRTs[Math.floor(allTapRTs.length * 0.1)]
      : 200;
    var fastCommissionRate = distractors.length > 0
      ? commissionRTs.filter(function (rt) { return rt < rtThreshold; }).length / distractors.length
      : 0;

    return {
      g1_hit_rate:              round4(hitRate),
      g1_omission_error_rate:   round4(omissionRate),
      g1_commission_error_rate: round4(commissionRate),
      g1_mean_rt:               meanRt  !== null ? round4(meanRt)  : null,
      g1_rt_std:                rtStd   !== null ? round4(rtStd)   : null,
      g1_vigilance_decrement:   vigilanceDecrement !== null ? round4(vigilanceDecrement) : null,
      g1_d_prime:               round4(dPrime),
      g1_double_hit_mole_rate:  round4(doubleHitMoleRate),
      g1_double_hit_rabbit_rate:round4(doubleHitRabbitRate),
      g1_fast_commission_rate:  round4(fastCommissionRate),
    };
  }

  window.computeG1Features = computeG1Features;
})();
