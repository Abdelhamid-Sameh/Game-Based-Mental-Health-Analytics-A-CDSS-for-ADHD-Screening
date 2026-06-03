# Game 3 - Stroop Colour-Word

Standalone implementation of Game 3 for your thesis workflow.

## Implemented

- 210-second fixed session timer
- 3 blocks with decreasing ISI: 1800 -> 1400 -> 1200 ms
- Exact trial mix per block (total 48):
  - Block 1: baseline 5, congruent 5, incongruent 6
  - Block 2: baseline 4, congruent 4, incongruent 8
  - Block 3: baseline 3, congruent 3, incongruent 10
- Touch-friendly 4-button response (red/blue/green/yellow)
- Event logger with one JSON object per trial using required fields:
  - trial_id, block, trial_type, word_shown, ink_colour,
  - response_colour, correct, reaction_time_ms,
  - timestamp_appear, timestamp_response
- Feature calculator for all 8 Game 3 features plus quality-check diagnostics

## Local Testing

Run with any static server (recommended so ES modules work):

```bash
# option 1 (node)
npx serve .

# option 2 (python)
python -m http.server 5500
```

Open `index.html`, play a full session, then click **View Debug Results**.

The debug page reads from `sessionStorage`:

- `game3_log`
- `game3_features`
- `game3_meta`

## Integration into Main Web App

Copy this folder into your main frontend as `frontend/game3/`.

### What this module writes

- `sessionStorage["game3_log"] = JSON.stringify(events)`
- `sessionStorage["game3_features"] = JSON.stringify(featureObject)`
- `sessionStorage["game3_meta"] = JSON.stringify(meta)`

### results.html integration pattern

In your `results.html` feature assembly logic:

1. Parse `game3_log` from sessionStorage.
2. Parse `game3_features` from sessionStorage.
3. Merge `game3_features` into `feature_row` before POST `/submit`.
4. Include `game3_log` in `raw_log` payload.
5. Keep neutral thank-you behavior and no participant-visible risk output.

### Key implementation file responsibilities

- `js/stroop-engine.js` - trial generation, timing, and event logging
- `js/feature-calculator.js` - 8 feature calculations and helper formatters
- `js/main.js` - UI wiring and sessionStorage persistence
- `js/debug.js` - local inspection utility for logs and features
- `js/integration-helper.js` - utility to merge Game 3 data into your existing `/submit` payload

### Integration helper example

```js
import { mergeGame3IntoSubmitPayload } from "./game3/js/integration-helper.js";

const existingFeatureRow = { age, gender, ...game1Features, ...game2Features };
const existingRawLog = { game1_log, game2_log };

const merged = mergeGame3IntoSubmitPayload(existingFeatureRow, existingRawLog);

await fetch("/submit", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    token,
    feature_row: merged.feature_row,
    raw_log: merged.raw_log,
    session_duration_seconds,
  }),
});
```

## Notes

- RT features follow your rule: only correct trials with RT <= 2000 ms are included.
- Error-based and accuracy-based metrics include all completed trial outcomes.
- If session time expires mid-block, the current completed events are still stored for inspection.
