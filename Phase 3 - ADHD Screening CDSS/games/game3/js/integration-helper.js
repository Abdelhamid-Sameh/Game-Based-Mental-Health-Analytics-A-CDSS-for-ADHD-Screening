export function getStoredGame3Data() {
  const eventsRaw = sessionStorage.getItem("game3_log");
  const featuresRaw = sessionStorage.getItem("game3_features");
  const metaRaw = sessionStorage.getItem("game3_meta");

  return {
    events: eventsRaw ? JSON.parse(eventsRaw) : [],
    features: featuresRaw ? JSON.parse(featuresRaw) : {},
    meta: metaRaw ? JSON.parse(metaRaw) : null,
  };
}

export function mergeGame3IntoSubmitPayload(
  existingFeatureRow,
  existingRawLog,
) {
  const { events, features, meta } = getStoredGame3Data();

  return {
    feature_row: {
      ...existingFeatureRow,
      ...features,
    },
    raw_log: {
      ...existingRawLog,
      game3_log: events,
      game3_meta: meta,
    },
  };
}
