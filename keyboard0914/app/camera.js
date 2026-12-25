"use strict";
// Changed here: one camera for the whole request. It goes on while the model thinks
// and while a step runs, and every picture that a check takes counts as its own.
// What it passes on is only a screen that has changed and stands still. A film,
// a clock or a caret is no news.
const COLS = 128,
  ROWS = 72,
  BAR = 4; // rows at the lower edge: the task bar with its clock
const LIGHT = 8; // how much lighter or darker one field has to become
// Shares of what stands on the screen, not of its whole area: a page of text is
// mostly empty. Measured on 66 pairs of pages of 2026-12: another page of the
// same site 0.12 to 0.44, another entry on the same page up to 0.04.
const REST = 0.006; // two pictures of a screen that stands still
const NEWS = 0.18; // a page that has loaded, or a window on top
const SOME = 0.03;
function fields(frame) {
  const { nativeImage } = require("electron");
  const b = nativeImage.createFromDataURL(frame).resize({ width: COLS, height: ROWS, quality: "good" }).toBitmap();
  const light = new Uint8Array(COLS * (ROWS - BAR)),
    ink = new Uint8Array(light.length);
  for (let i = 0; i < light.length; i++) light[i] = (b[i * 4] * 29 + b[i * 4 + 1] * 150 + b[i * 4 + 2] * 77) >> 8;
  for (let i = 0; i < light.length; i++)
    ink[i] = +((i % COLS && Math.abs(light[i] - light[i - 1]) >= LIGHT) || (i >= COLS && Math.abs(light[i] - light[i - COLS]) >= LIGHT));
  return { light, ink };
}
class Camera {
  constructor({ take, pause, grid = fields, clock = () => performance.now() }) {
    Object.assign(this, { take, pause, grid, clock, frame: "", at: -Infinity, asked: "", told: "", known: new Map() });
  }
  // A picture that somebody took, whoever it was.
  saw(frame) {
    if (typeof frame === "string" && frame) {
      this.frame = frame;
      this.at = this.clock();
    }
    return frame;
  }
  async now(age = 0) {
    if (this.frame && this.clock() - this.at < age) return this.frame;
    return this.saw(await this.take());
  }
  #of(frame) {
    let g = this.known.get(frame);
    if (!g) {
      g = this.grid(frame);
      this.known.set(frame, g);
      if (this.known.size > 4) this.known.delete(this.known.keys().next().value);
    }
    return g;
  }
  // How much of what stands on the screen is different, from 0 to 1.
  share(a, b) {
    if (a === b) return 0;
    if (!a || !b) return 1;
    const x = this.#of(a), y = this.#of(b);
    if (x.light.length !== y.light.length) return 1;
    let n = 0,
      all = 0;
    for (let i = 0; i < x.light.length; i++) {
      const other = Math.abs(x.light[i] - y.light[i]) >= LIGHT;
      if (other) n++;
      if (other || x.ink[i] || y.ink[i]) all++;
    }
    return all ? n / all : 0;
  }
  // The new picture as soon as the screen is another one than `from` and stands
  // still. Null when the time or the signal ends first.
  async other(from, signal, { least = NEWS, every = 350, until = Infinity, front } = {}) {
    const end = this.clock() + until;
    let last = from;
    while (!signal.aborted && this.clock() < end) {
      await this.pause(every);
      if (signal.aborted) break;
      const frame = await this.now(every / 2).catch(() => "");
      if (signal.aborted) break;
      if (!frame) continue;
      const rests = this.share(last, frame) <= REST;
      last = frame;
      if (!rests || frame === from) continue;
      const share = this.share(from, frame);
      if (share >= least || (share >= SOME && front?.())) return frame;
    }
    return null;
  }
  // While a step runs. A check looks more often than this, and tells by itself.
  async follow(signal, pass, every = 300) {
    // Only a page that is really another one is passed on. Reading every small change anew kept the model busy with
    // pictures nobody needed: 0.2 to 0.4 s more for each step, measured on 2026-12-25.
    let last = "";
    this.told = this.asked;
    while (!signal.aborted) {
      await this.pause(every);
      if (signal.aborted) return;
      if (this.clock() - this.at < every * 0.8) {
        last = this.frame;
        continue;
      }
      const frame = await this.now().catch(() => "");
      if (signal.aborted) return;
      if (frame && frame === last && frame !== this.told && this.share(this.told, frame) >= SOME) pass((this.told = frame));
      last = frame;
    }
  }
}
module.exports = { Camera, NEWS, SOME, REST };
