"use strict";
// How long to leave the graphics card alone before the next thought. Thinking
// goes on for as long as nobody needs the assistant, so it must not get in the
// way of other work on this card and must not heat it up.
const WARM = 76; // The assistant ends at 83.
const COOL = 15000;
// The card only tells how busy it is as a whole. So the thoughts pause for a
// moment now and then, and what is left is what other programs do.
const LOOK = 45000,
  STILL = 1300,
  OTHERS = 45,
  YIELD = 20000;
function pacer({ sample, now = Date.now }) {
  let checked = now(),
    asked = 0;
  return () => {
    const t = now();
    if (t - checked < LOOK) return 0;
    if (!asked || t - asked > 3 * STILL) {
      asked = t;
      return STILL;
    }
    if (t - asked < STILL - 100) return STILL - (t - asked);
    asked = 0;
    let card;
    try {
      card = sample();
    } catch {
      return YIELD;
    }
    if (card.temp >= WARM) return COOL;
    if (card.busy >= OTHERS) return YIELD;
    checked = t;
    return 0;
  };
}
module.exports = { pacer, WARM, COOL, LOOK, STILL, OTHERS, YIELD };
