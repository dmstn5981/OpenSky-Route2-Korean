"use strict";
// The lane of the words. What is heard goes to the model at once, without waiting for a picture: it makes the whole plan
// there and looks the goal up. The other lane takes the pictures. They meet where the step and its safety are decided.
const NOW =
  'Only the words of the goal are here, no image yet. Send no step. Think it through once, now, so that the steps later need no long thought. Reply with exactly one JSON object and nothing else: {"plan":"1. … 2. … 3. …"}. Up to 8 short steps in Korean in the order they are done on this PC, each one a thing to press, to type, to drag or to read, with what the goal names in it, and the last one says how it is seen that the goal is reached. Take the shortest way of knowHow if it holds one. If one step or one answer is enough, write only that one.';
const plain = (t) => String(t || "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function lane({ on = true, ask, wait = 1800, clock = Date.now }) {
  let now = null;
  const same = (words) => now && plain(now.words) === plain(words);
  function think(words, body) {
    if (!on || !plain(words) || same(words)) return now;
    now?.stop.abort();
    const stop = new AbortController(), mine = (now = { words, stop, at: clock(), plan: "" });
    mine.run = Promise.resolve().then(() => ask(body(NOW), AbortSignal.any([stop.signal, AbortSignal.timeout(9000)])))
      .then((r) => {
        const text = r?.choices?.[0]?.message?.content || "", m = /"plan"\s*:\s*"((?:[^"\\]|\\.)*)/u.exec(text);
        if (m) mine.plan = m[1].replace(/\\n/gu, " ").replace(/\\(.)/gu, "$1").trim().slice(0, 700);
        mine.ms = clock() - mine.at;
      })
      .catch(() => {});
    return mine;
  }
  return {
    think,
    // Nothing else is read while the plan is being made: the engine does one thing at a time.
    settled: (most = wait) => (now ? Promise.race([now.run, new Promise((r) => setTimeout(r, most).unref?.())]) : Promise.resolve()),
    of: (words) => (same(words) ? now.plan : ""),
    took: (words) => (same(words) ? now.ms : undefined),
    stop: () => now?.stop.abort(),
  };
}
module.exports = { lane, NOW };
