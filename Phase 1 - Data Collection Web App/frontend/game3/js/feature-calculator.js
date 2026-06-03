function safeMean(values) {
  if (!values.length) {
    return null;
  }
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function safeStd(values) {
  if (values.length < 2) {
    return null;
  }
  const mean = safeMean(values);
  const variance =
    values.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function meanCorrectRtFiltered(events) {
  const rt = events
    .filter(
      (e) =>
        e.correct === true &&
        typeof e.reaction_time_ms === "number" &&
        e.reaction_time_ms <= 2000,
    )
    .map((e) => e.reaction_time_ms);
  return safeMean(rt);
}

function errorRate(events) {
  if (!events.length) {
    return null;
  }
  const errorCount = events.filter((e) => e.correct !== true).length;
  return errorCount / events.length;
}

function accuracy(events) {
  if (!events.length) {
    return null;
  }
  const correctCount = events.filter((e) => e.correct === true).length;
  return correctCount / events.length;
}

export function computeGame3Features(allEvents) {
  const baseline = allEvents.filter((e) => e.trial_type === "baseline");
  const congruent = allEvents.filter((e) => e.trial_type === "congruent");
  const incongruent = allEvents.filter((e) => e.trial_type === "incongruent");

  const meanBaselineRt = meanCorrectRtFiltered(baseline);
  const meanCongruentRt = meanCorrectRtFiltered(congruent);
  const meanIncongruentRt = meanCorrectRtFiltered(incongruent);

  const baselineErrorRate = errorRate(baseline);
  const incongruentErrorRate = errorRate(incongruent);
  const congruentAcc = accuracy(congruent);
  const incongruentAcc = accuracy(incongruent);

  const block1Incongruent = allEvents.filter(
    (e) => e.block === 1 && e.trial_type === "incongruent",
  );
  const block3Incongruent = allEvents.filter(
    (e) => e.block === 3 && e.trial_type === "incongruent",
  );

  const block1IncongruentMeanRt = meanCorrectRtFiltered(block1Incongruent);
  const block3IncongruentMeanRt = meanCorrectRtFiltered(block3Incongruent);

  const incongruentCorrectRt = incongruent
    .filter(
      (e) =>
        e.correct === true &&
        typeof e.reaction_time_ms === "number" &&
        e.reaction_time_ms <= 2000,
    )
    .map((e) => e.reaction_time_ms);

  const baselineCorrectRt = baseline
    .filter(
      (e) =>
        e.correct === true &&
        typeof e.reaction_time_ms === "number" &&
        e.reaction_time_ms <= 2000,
    )
    .map((e) => e.reaction_time_ms);

  const congruentCorrectRt = congruent
    .filter(
      (e) =>
        e.correct === true &&
        typeof e.reaction_time_ms === "number" &&
        e.reaction_time_ms <= 2000,
    )
    .map((e) => e.reaction_time_ms);

  return {
    g3_rt_interference_cost_ms:
      meanIncongruentRt == null || meanBaselineRt == null
        ? null
        : meanIncongruentRt - meanBaselineRt,
    g3_error_interference_cost:
      incongruentErrorRate == null || baselineErrorRate == null
        ? null
        : incongruentErrorRate - baselineErrorRate,
    g3_mean_congruent_rt_ms: meanCongruentRt,
    g3_congruent_accuracy: congruentAcc,
    g3_mean_incongruent_rt_ms: meanIncongruentRt,
    g3_incongruent_accuracy: incongruentAcc,
    g3_rt_variability_incongruent: safeStd(incongruentCorrectRt),
    g3_vigilance_decrement:
      block3IncongruentMeanRt == null || block1IncongruentMeanRt == null
        ? null
        : block3IncongruentMeanRt - block1IncongruentMeanRt,
    g3_quality_checks: {
      total_events: allEvents.length,
      baseline_trials: baseline.length,
      congruent_trials: congruent.length,
      incongruent_trials: incongruent.length,
      mean_baseline_rt_ms: meanBaselineRt,
      block1_incongruent_mean_rt_ms: block1IncongruentMeanRt,
      block3_incongruent_mean_rt_ms: block3IncongruentMeanRt,
      baseline_rt_sample_n: baselineCorrectRt.length,
      congruent_rt_sample_n: congruentCorrectRt.length,
      incongruent_rt_sample_n: incongruentCorrectRt.length,
      rt_cutoff_ms: 2000,
      rt_rule: "Only correct trials with RT <= 2000 ms included in RT means",
    },
  };
}

export function toRoundedFeatureRow(features, decimals = 6) {
  const output = {};
  for (const [key, value] of Object.entries(features)) {
    if (value != null && typeof value === "number") {
      output[key] = Number(value.toFixed(decimals));
    } else {
      output[key] = value;
    }
  }
  return output;
}

export function makeGame3Payload(events) {
  const rawFeatures = computeGame3Features(events);
  return {
    game3_log: events,
    game3_features: toRoundedFeatureRow(rawFeatures),
  };
}
