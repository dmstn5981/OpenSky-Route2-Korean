// Both Electron's video frame and the Linux compositor supply native pixels.
// Keep the two edges inside the requested rectangle and return what we drew.
function detailRect(width, height, { x, y, w, h }) {
  const left = Math.ceil((width * x) / 1000);
  const top = Math.ceil((height * y) / 1000);
  const wide = Math.floor((width * (x + w)) / 1000) - left;
  const tall = Math.floor((height * (y + h)) / 1000) - top;
  if (!(
    wide > 0 &&
    tall > 0 &&
    left >= 0 &&
    top >= 0 &&
    left + wide <= width &&
    top + tall <= height
  ))
    throw Error("Invalid region");
  return {
    rect: { x: left, y: top, width: wide, height: tall },
    region: {
      x: (left * 1000) / width,
      y: (top * 1000) / height,
      w: (wide * 1000) / width,
      h: (tall * 1000) / height,
    },
  };
}

function paint(canvas, source, rect) {
  const { x, y, width, height } = rect;
  const scale = Math.min(1, 1440 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.getContext("2d").drawImage(source, x, y, width, height, 0, 0, w, h);
  return canvas;
}
const drawScreen = (canvas, source, rect, detail = false) =>
  paint(canvas, source, rect).toDataURL("image/jpeg", detail ? 0.92 : 0.78);

// Changed here: is this still the screen from a moment ago? What blinks or ticks beside
// the work doesn't count: a caret, a thin line, and all outside of `area`, like the
// task bar with its clock. Everything a person would call a change does.
function sameScreen(a, b, width, area) {
  if (!a || !b || a.length !== b.length) return false;
  const left = area?.x ?? 0,
    top = area?.y ?? 0,
    right = left + (area?.w ?? width),
    bottom = top + (area?.h ?? Infinity),
    spots = new Map();
  for (let i = 0; i < a.length; i++) {
    const p = a[i],
      q = b[i];
    if (p === q) continue;
    const x = i % width,
      y = (i - x) / width;
    if (x < left || x >= right || y < top || y >= bottom) continue;
    const off = (n) => Math.abs(((p >>> n) & 255) - ((q >>> n) & 255));
    if (off(0) < 13 && off(8) < 13 && off(16) < 13) continue;
    // Squares of 32, and the same once more between them, so that no small mark
    // is only seen in parts.
    for (let shift = 0; shift < 4; shift++) {
      const key = (((y + (shift & 1) * 16) >> 5) * 512 + ((x + (shift >> 1) * 16) >> 5)) * 4 + shift,
        o = spots.get(key);
      if (!o) spots.set(key, [x, x, y, y]);
      else {
        if (x < o[0]) o[0] = x;
        else if (x > o[1]) o[1] = x;
        if (y > o[3]) o[3] = y;
        if (o[1] - o[0] > 2 && o[3] - o[2] > 2) return false;
      }
    }
  }
  return true;
}
// The picture that a model on this computer already works on while somebody still
// speaks. Their request goes with the very same one as long as it still shows the
// screen, so that nothing has to be looked at twice.
class Glimpse {
  #kept = null;
  // The picture kept before if this is still the same screen, or else nothing.
  again(canvas, area) {
    const { width, height } = canvas;
    const pixels = new Uint32Array(canvas.getContext("2d").getImageData(0, 0, width, height).data.buffer);
    const box = area && {
      x: Math.round(area.x * width),
      y: Math.round(area.y * height),
      w: Math.round(area.w * width),
      h: Math.round(area.h * height),
    };
    if (this.#kept?.width === width && sameScreen(this.#kept.pixels, pixels, width, box)) return this.#kept.frame;
    this.#kept = { width, pixels, frame: "" };
    return "";
  }
  keep(frame) {
    if (this.#kept) this.#kept.frame = frame;
  }
  clear() {
    this.#kept = null;
  }
}

// Changed here: the picture for the model is 1440 wide, and small text on a larger
// screen can't be read from it. What the last two were drawn from stays here at
// its own size, and is encoded only when the text reader asks for it.
class SharpScreens {
  #kept = [];
  draw(source, width, height, frame) {
    const spare = this.#kept.length > 1 ? this.#kept.pop() : { canvas: document.createElement("canvas") };
    const scale = Math.min(1, 3840 / Math.max(width, height)),
      w = Math.round(width * scale),
      h = Math.round(height * scale);
    if (spare.canvas.width !== w) spare.canvas.width = w;
    if (spare.canvas.height !== h) spare.canvas.height = h;
    spare.canvas.getContext("2d").drawImage(source, 0, 0, width, height, 0, 0, w, h);
    this.#kept.unshift({ canvas: spare.canvas, ...SharpScreens.key(frame) });
  }
  of(key) {
    const found = this.#kept.find((o) => o.length === key?.length && o.end === key.end);
    return found ? (found.image ||= found.canvas.toDataURL("image/jpeg", 0.88)) : "";
  }
  clear() {
    this.#kept = [];
  }
  static key = (frame) => ({ length: frame.length, end: frame.slice(-400) });
}

// Freeze just this frame while encoding both images. Only the close-up goes
// to the model. The overview stays local for focus and later click checks.
function detailSample(canvas, video, box) {
  const sample = new VideoFrame(video, { timestamp: 0 });
  try {
    const { displayWidth: width, displayHeight: height } = sample;
    const { rect, region } = detailRect(width, height, box);
    return {
      frame: drawScreen(canvas, sample, { x: 0, y: 0, width, height }),
      image: drawScreen(document.createElement("canvas"), sample, rect, true),
      region,
    };
  } finally {
    sample.close();
  }
}
if (typeof module !== "undefined")
  module.exports = { detailRect, drawScreen, detailSample, paint, sameScreen, Glimpse, SharpScreens };
