/**
 * session-continuity.js — Phase 3 replacement
 *
 * In Phase 1 this file provided a SessionController (SC) that managed session
 * tokens and posted data to the remote Render backend.
 *
 * In Phase 3 the games are served by a local Flask server on the
 * psychologist's LAN.  This replacement SC:
 *   - Makes ensureSessionReady() a no-op (session is managed by Flask cookie).
 *   - Makes postPartialPatch() POST directly to /api/features/<gameId>.
 *   - Makes all other methods no-ops so the existing game code runs unchanged.
 */

(function () {
  "use strict";

  /**
   * Map the patch key that uniquely identifies a game to its endpoint ID.
   * G1 and G2 now post pre-computed feature dicts (computed by g1-features.js
   * and g2-features.js) — same logic as the Phase 1 results.html.
   */
  var GAME_KEY_MAP = {
    game1_features: "g1",
    game2_features: "g2",
    game3_features: "g3",
    game4_features: "g4",
  };

  var SC = {
    /**
     * No-op in Phase 3.  In Phase 1 this blocked the page until the user had
     * a valid session token; here the Flask server controls session validity.
     */
    ensureSessionReady: async function (_requiredKeys, _redirectUrl) {
      return true;
    },

    /**
     * Copies a sessionStorage value into localStorage so the data survives
     * page transitions across game sub-pages.  No-op in Phase 3 — sessionStorage
     * already persists across same-origin page navigations in the same tab.
     */
    setAndMirrorFromSession: function (_key) {},

    /**
     * Reads a list of sessionStorage keys and returns them as a plain object.
     * The game code calls this immediately before postPartialPatch, so we need
     * the real implementation.
     */
    collectPatch: function (keys) {
      var patch = {};
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var raw = sessionStorage.getItem(key);
        if (raw != null) {
          try {
            patch[key] = JSON.parse(raw);
          } catch (_e) {
            patch[key] = raw;
          }
        }
      }
      return patch;
    },

    /**
     * POSTs the feature/log data to the local Flask endpoint that corresponds
     * to the game that just finished.  The game is identified by which key
     * appears in the patch object.
     */
    postPartialPatch: async function (patch) {
      var keys = Object.keys(patch);
      var gameId = null;
      for (var i = 0; i < keys.length; i++) {
        if (GAME_KEY_MAP[keys[i]]) {
          gameId = GAME_KEY_MAP[keys[i]];
          break;
        }
      }
      if (!gameId) return false;

      try {
        var response = await fetch("/api/features/" + gameId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        return response.ok;
      } catch (err) {
        console.error("[SC] Failed to post features for game " + gameId, err);
        return false;
      }
    },

    /** No-op — the progress banner was a Phase 1 UI element. */
    renderProgressBanner: function () {},

    /** No-op — localStorage mirroring was a Phase 1 mechanism. */
    restoreFromLocalStorage: function () {},
  };

  window.SC = SC;
})();
