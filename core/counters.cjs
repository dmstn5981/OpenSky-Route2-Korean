"use strict";
// Runtime health only. Do not retain event objects, key names, time series,
// request text, audio, input actions, coordinates, images, or error strings.
// Why something was held back is kept as a count per fixed, listed reason.
const { reasons, other, malformed } = require("./asks.cjs");
const outcomes = ["changed", "moved", "none", "unknown"];
const ends = new Set([...Object.keys(reasons), ...Object.keys(other)]);
function sessionCounters() {
  const tally = {};
  const count = (name) => (tally[name] = (tally[name] || 0) + 1);
  let requests = 0,
    cancelled = 0,
    speechCancelled = 0,
    faults = 0,
    speechCount = 0,
    speechTime = 0,
    calls = 0,
    wall = 0,
    readings = 0,
    reads = 0,
    generated = 0,
    duration = 0;
  const ms = (x) => Number.isFinite(x) && x >= 0 && x <= 180000;
  function write(r) {
    if (r?.event === "thought")
      return count(
        r.fault === "cancelled"
          ? "thought_cut_short"
          : r.fault
            ? "thought_failed"
            : "thoughts",
      );
    if (!r || !["speech", "model"].includes(r.event)) return;
    if (r.event === "model") {
      requests++;
      for (const code of Array.isArray(r.refused) ? r.refused : [])
        if (Object.hasOwn(reasons, code)) count("refused_" + code);
      // Which part of the form was wrong, never what stood there.
      for (const code of Array.isArray(r.malformed) ? r.malformed : [])
        if (malformed.has(code)) count("form_" + code);
      if (Number.isSafeInteger(r.asks) && r.asks > 0 && r.asks < 9)
        for (let i = 0; i < r.asks; i++) count("asked_again");
      if (Object.hasOwn(reasons, r.held)) count("looked_again");
      if (r.covered === true) count("window_in_the_way");
      if (r.cleared) count("way_cleared");
      if (r.wider === true) count("other_ideas");
      if (r.whole) count(r.whole === "seen" ? "looked_at_whole" : "whole_unclear");
      if (r.kind === "ask") count("asked_other_assistant");
      if (Object.hasOwn(reasons, r.concluded)) count("concluded_" + r.concluded);
      if (r.aimed === true) count("click_moved_to_text");
      if (outcomes.includes(r.outcome)) count("input_" + r.outcome);
      if (r.hasOCR === false) count(r.slowRead ? "page_slow" : "page_empty");
      if (r.fault && r.fault !== "cancelled" && r.fault !== "superseded")
        count("ended_" + (ends.has(r.fault) ? r.fault : "invalid"));
    }
    if (r.fault) {
      // A sentence is recognised several times while it is being spoken, and
      // the earlier tries are dropped. That says nothing about a task.
      if (r.fault === "cancelled" || r.fault === "superseded")
        r.event === "speech" ? speechCancelled++ : cancelled++;
      else faults++;
      return;
    }
    if (r.event === "speech") {
      if (ms(r.ms)) {
        speechCount++;
        speechTime += r.ms;
      }
      return;
    }
    if (ms(r.ms)) {
      calls++;
      wall += r.ms;
    }
    if (ms(r.readMs)) {
      readings++;
      reads += r.readMs;
    }
    if (
      Number.isSafeInteger(r.predicted_n) &&
      r.predicted_n > 0 &&
      r.predicted_n <= 8192 &&
      ms(r.predicted_ms) &&
      r.predicted_ms > 0
    ) {
      generated += r.predicted_n;
      duration += r.predicted_ms;
    }
  }
  function snapshot() {
    const stats = {
      requests,
      cancelled,
      faults,
      speechCount,
      speechCancelled,
      ...tally,
    };
    if (duration > 0)
      stats.generatedTps = Math.round((100000 * generated) / duration) / 100;
    if (speechCount) stats.speechMeanMs = Math.round(speechTime / speechCount);
    if (calls) stats.inferenceMeanMs = Math.round(wall / calls);
    if (readings) stats.readMeanMs = Math.round(reads / readings);
    return stats;
  }
  return { write, snapshot };
}
module.exports = { sessionCounters };
