function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toSafeInteger(value) {
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isInteger(parsed)) return parsed;
    return null;
  }

  if (Number.isInteger(value)) return value;
  return null;
}

function sanitizeParticipantInfo(value) {
  if (!isPlainObject(value)) {
    return {
      ok: false,
      value: null,
      reason: "participant_info must be an object.",
    };
  }

  const ageRaw = value.age;
  const genderRaw = value.gender;

  let age = null;
  if (ageRaw !== null && ageRaw !== undefined) {
    const parsedAge = toSafeInteger(ageRaw);
    if (parsedAge === null || parsedAge < 16 || parsedAge > 99) {
      return {
        ok: false,
        value: null,
        reason:
          "participant_info.age must be an integer between 16 and 99 or null.",
      };
    }
    age = parsedAge;
  }

  let gender = null;
  if (genderRaw !== null && genderRaw !== undefined) {
    const parsedGender = toSafeInteger(genderRaw);
    if (parsedGender === null || ![0, 1, 2].includes(parsedGender)) {
      return {
        ok: false,
        value: null,
        reason: "participant_info.gender must be 0, 1, 2, or null.",
      };
    }
    gender = parsedGender;
  }

  return { ok: true, value: { age, gender } };
}

function sanitizeBoundedInteger(value, min, max, fieldName) {
  const parsed = toSafeInteger(value);
  if (parsed === null || parsed < min || parsed > max) {
    return {
      ok: false,
      value: null,
      reason: `${fieldName} must be an integer between ${min} and ${max}.`,
    };
  }

  return { ok: true, value: parsed };
}

function sanitizeBinaryInteger(value, fieldName) {
  const parsed = toSafeInteger(value);
  if (parsed === null || (parsed !== 0 && parsed !== 1)) {
    return {
      ok: false,
      value: null,
      reason: `${fieldName} must be either 0 or 1.`,
    };
  }

  return { ok: true, value: parsed };
}

function sanitizeSessionStartTime(value) {
  const parsed = toSafeInteger(value);
  if (parsed === null) {
    return {
      ok: false,
      value: null,
      reason: "session_start_time must be an integer millisecond timestamp.",
    };
  }

  return { ok: true, value: parsed };
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function validateFinalRawLogCompleteness(rawLog) {
  if (!isPlainObject(rawLog)) {
    return { ok: false, reason: "raw_log must be a JSON object." };
  }

  const requiredTopLevelKeys = [
    "game1_log",
    "game2_log",
    "game3_log",
    "game3_meta",
    "game4_log",
  ];

  for (const key of requiredTopLevelKeys) {
    if (!hasOwn(rawLog, key)) {
      return {
        ok: false,
        reason: `${key} is required in raw_log for final submission.`,
      };
    }
  }

  if (!Array.isArray(rawLog.game1_log)) {
    return { ok: false, reason: "game1_log must be an array." };
  }

  if (!Array.isArray(rawLog.game2_log)) {
    return { ok: false, reason: "game2_log must be an array." };
  }

  if (!Array.isArray(rawLog.game3_log)) {
    return { ok: false, reason: "game3_log must be an array." };
  }

  if (!isPlainObject(rawLog.game3_meta)) {
    return { ok: false, reason: "game3_meta must be an object." };
  }

  if (rawLog.game3_meta.reason !== "all_trials_completed") {
    return {
      ok: false,
      reason: "Game 3 must be completed before final submission.",
    };
  }

  if (!isPlainObject(rawLog.game4_log)) {
    return { ok: false, reason: "game4_log must be an object." };
  }

  if (!Array.isArray(rawLog.game4_log.trials)) {
    return { ok: false, reason: "game4_log.trials must be an array." };
  }

  if (!Array.isArray(rawLog.game4_log.events)) {
    return { ok: false, reason: "game4_log.events must be an array." };
  }

  const hasCompletedGame4 = rawLog.game4_log.events.some((event) => {
    if (!isPlainObject(event)) return false;
    if (event.event_type !== "session_end") return false;
    return (
      event.reason === "failed_both_trials" ||
      event.reason === "max_span_reached"
    );
  });

  if (!hasCompletedGame4) {
    return {
      ok: false,
      reason: "Game 4 must be completed before final submission.",
    };
  }

  return { ok: true };
}

function sanitizeSessionDurationSeconds(value) {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }

  const parsed = toSafeInteger(value);
  if (parsed === null || parsed < 0 || parsed > 172800) {
    return {
      ok: false,
      value: null,
      reason:
        "session_duration_seconds must be an integer between 0 and 172800.",
    };
  }

  return { ok: true, value: parsed };
}

function sanitizeRawLogMetadata(rawLog) {
  if (!isPlainObject(rawLog)) {
    return { ok: false, value: null, reason: "raw_log must be a JSON object." };
  }

  const sanitized = { ...rawLog };

  if (Object.prototype.hasOwnProperty.call(rawLog, "participant_info")) {
    const participantResult = sanitizeParticipantInfo(rawLog.participant_info);
    if (!participantResult.ok) return participantResult;
    sanitized.participant_info = participantResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(rawLog, "asrs_score")) {
    const asrsResult = sanitizeBoundedInteger(
      rawLog.asrs_score,
      0,
      24,
      "asrs_score",
    );
    if (!asrsResult.ok) return asrsResult;
    sanitized.asrs_score = asrsResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(rawLog, "asrs_label")) {
    const asrsLabelResult = sanitizeBinaryInteger(
      rawLog.asrs_label,
      "asrs_label",
    );
    if (!asrsLabelResult.ok) return asrsLabelResult;
    sanitized.asrs_label = asrsLabelResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(rawLog, "pss10_score")) {
    const pssResult = sanitizeBoundedInteger(
      rawLog.pss10_score,
      0,
      40,
      "pss10_score",
    );
    if (!pssResult.ok) return pssResult;
    sanitized.pss10_score = pssResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(rawLog, "session_start_time")) {
    const startTimeResult = sanitizeSessionStartTime(rawLog.session_start_time);
    if (!startTimeResult.ok) return startTimeResult;
    sanitized.session_start_time = startTimeResult.value;
  }

  return { ok: true, value: sanitized };
}

function sanitizeFeatureRowMetadata(featureRow) {
  if (!isPlainObject(featureRow)) {
    return {
      ok: false,
      value: null,
      reason: "feature_row must be a JSON object.",
    };
  }

  const sanitized = { ...featureRow };

  if (Object.prototype.hasOwnProperty.call(featureRow, "age")) {
    const ageRaw = featureRow.age;
    if (ageRaw === null || ageRaw === undefined) {
      sanitized.age = null;
    } else {
      const ageResult = sanitizeBoundedInteger(ageRaw, 16, 99, "age");
      if (!ageResult.ok) return ageResult;
      sanitized.age = ageResult.value;
    }
  }

  if (Object.prototype.hasOwnProperty.call(featureRow, "gender")) {
    const genderRaw = featureRow.gender;
    if (genderRaw === null || genderRaw === undefined) {
      sanitized.gender = null;
    } else {
      const genderParsed = toSafeInteger(genderRaw);
      if (genderParsed === null || ![0, 1, 2].includes(genderParsed)) {
        return {
          ok: false,
          value: null,
          reason: "gender must be 0, 1, 2, or null.",
        };
      }
      sanitized.gender = genderParsed;
    }
  }

  if (Object.prototype.hasOwnProperty.call(featureRow, "asrs_score")) {
    const asrsResult = sanitizeBoundedInteger(
      featureRow.asrs_score,
      0,
      24,
      "asrs_score",
    );
    if (!asrsResult.ok) return asrsResult;
    sanitized.asrs_score = asrsResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(featureRow, "asrs_label")) {
    const asrsLabelResult = sanitizeBinaryInteger(
      featureRow.asrs_label,
      "asrs_label",
    );
    if (!asrsLabelResult.ok) return asrsLabelResult;
    sanitized.asrs_label = asrsLabelResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(featureRow, "pss10_score")) {
    const pssResult = sanitizeBoundedInteger(
      featureRow.pss10_score,
      0,
      40,
      "pss10_score",
    );
    if (!pssResult.ok) return pssResult;
    sanitized.pss10_score = pssResult.value;
  }

  return { ok: true, value: sanitized };
}

module.exports = {
  sanitizeRawLogMetadata,
  sanitizeSessionDurationSeconds,
  sanitizeParticipantInfo,
  sanitizeBoundedInteger,
  sanitizeBinaryInteger,
  sanitizeSessionStartTime,
  validateFinalRawLogCompleteness,
  sanitizeFeatureRowMetadata,
};
