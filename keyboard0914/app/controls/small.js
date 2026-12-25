// Changed here: a changed letter or digit, such as "켜짐" to "꺼짐" or 1 to 2, is
// only 15 to 60 pixels. That is below the limit that ignores a blinking caret,
// so a click that worked was reported as one without effect. A letter differs
// from a caret, an underline or a focus ring by its shape: it is a compact
// spot. Two pictures of an unchanged place do not differ at all.
const strong = 84;
// The mouse pointer can be in the picture too, and the person can move it while
// a click is being checked. An arrow or a hand hangs below its point; a text
// pointer stands around it.
const pointer = [
  [-8, -3, 20, 32],
  [-7, -14, 7, 14],
];
// `points` are the places in this picture where the pointer was or is.
// `scale` is how much larger than on a screen of 1920 pixels it is drawn.
function smallChange(first, second, width, height, points = [], scale = 1) {
  if (!width || !height || first.length !== second.length) return false;
  const mask = new Uint8Array(width * height);
  for (let i = 0, k = 0; i < mask.length; i++, k += 4)
    mask[i] =
      Math.abs(first[k] - second[k]) +
        Math.abs(first[k + 1] - second[k + 1]) +
        Math.abs(first[k + 2] - second[k + 2]) >
      strong
        ? 1
        : 0;
  for (const { x, y } of points)
    for (const [left, top, right, bottom] of pointer)
      for (
        let v = Math.max(0, Math.floor(y + top * scale));
        v <= Math.min(height - 1, y + bottom * scale);
        v++
      )
        for (
          let u = Math.max(0, Math.floor(x + left * scale));
          u <= Math.min(width - 1, x + right * scale);
          u++
        )
          mask[v * width + u] = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    mask[start] = 0;
    const spot = [start];
    let count = 0,
      left = width,
      right = 0,
      top = height,
      bottom = 0;
    while (spot.length) {
      const at = spot.pop(),
        x = at % width,
        y = (at / width) | 0;
      count++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      // Strokes of one letter can lie two pixels apart.
      for (let v = Math.max(0, y - 2); v <= Math.min(height - 1, y + 2); v++)
        for (let u = Math.max(0, x - 2); u <= Math.min(width - 1, x + 2); u++)
          if (mask[v * width + u]) {
            mask[v * width + u] = 0;
            spot.push(v * width + u);
          }
    }
    const w = right - left + 1,
      h = bottom - top + 1;
    if (count >= 12 && w >= 4 && h >= 5 && h < 3 * w && count >= 0.25 * w * h)
      return true;
  }
  return false;
}
module.exports = { smallChange };
