# Game 4 - Digit Span Forward / Backward

Standalone implementation of the Game 4 digit span task for the thesis project.

## What is included

- Forward and backward digit span gameplay
- Visual-only digit presentation with a 1200ms interval
- Adaptive staircase by span length
- Trial-level event logging
- Feature calculation for:
  - `g4_forward_span_max`
  - `g4_backward_span_max`
  - `g4_span_ratio`
  - `g4_total_raw_score`
- Mobile-first responsive layout
- QA demo mode to inspect feature output immediately

## How to test

1. Open `index.html` in a browser.
2. Tap `Start session` to play the task normally.
3. Tap digits, then `Submit answer` after each sequence.
4. When the session ends, the feature panel and raw logs appear below the game.
5. If you want to inspect the calculator immediately, tap `Load QA demo`.

## Notes

- The session uses `sessionStorage` so a refresh can preserve state during testing.
- `Load QA demo` is intended for verifying the logger and feature computation without waiting for a full 180-second playthrough.
- The layout is optimized for phones with large touch targets and a single-column flow on small screens.
