"use strict";
// A pure sinusoid obeys a second-order recurrence. Two tones therefore have
// a symmetric fourth-order recurrence. Fit the middle of each 20ms block
// independently. Keep any ordinary sound, mixed speech, or uncertain result.
// Only very clean electronic sounds can skip the local speech decoder.
// No spectrum, text, or audio survives this request.
function tonal(x, power) {
  let aa = 0,
    ab = 0,
    bb = 0,
    ay = 0,
    by = 0,
    yy = 0;
  for (let i = 2; i < x.length - 2; i++) {
    const a = x[i - 1] + x[i + 1],
      b = x[i],
      y = x[i - 2] + x[i + 2];
    aa += a * a;
    ab += a * b;
    bb += b * b;
    ay += a * y;
    by += b * y;
    yy += y * y;
  }
  // A single line has a nearly rank-one design. Use the simpler fit first.
  let residual = yy - (by * by) / bb;
  const d = aa * bb - ab * ab;
  if (d > aa * bb * 1e-8) {
    const u = (ay * bb - by * ab) / d,
      v = (by * aa - ay * ab) / d;
    residual = Math.min(residual, yy - u * ay - v * by);
  }
  return (
    Number.isFinite(residual) &&
    residual >= -1 &&
    residual <= Math.max(power * 0.00006, 320 * 10)
  );
}
function tonesOnly(pcm) {
  if (
    !Buffer.isBuffer(pcm) ||
    pcm.length % 640 !== 0 ||
    pcm.length < 2560 ||
    pcm.length > 320000
  )
    return false;
  const x = new Int16Array(320);
  let loud = 0;
  for (let pos = 0; pos < pcm.length; pos += 640) {
    let power = 0;
    for (let i = 0; i < 320; i++) {
      x[i] = pcm.readInt16LE(pos + 2 * i);
      power += x[i] * x[i];
    }
    if (power < 320 * 110 ** 2) continue;
    if (!tonal(x, power)) return false;
    if (power > 320 * 380 ** 2) loud++;
  }
  return loud >= 4;
}
module.exports = { tonesOnly };
