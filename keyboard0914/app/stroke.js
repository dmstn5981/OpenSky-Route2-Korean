"use strict";
// The way of the pointer while the button is held: straight to the end, or to
// and fro over the whole rectangle, as with an eraser or a brush.
function stroke(from, to, rub) {
  const out = [from], add = (x, y) => out.push({ x: Math.round(x), y: Math.round(y) });
  const w = to.x - from.x, h = to.y - from.y;
  if (!rub) {
    const n = Math.max(10, Math.min(30, Math.round(Math.hypot(w, h) / 25)));
    for (let i = 1; i <= n; i++) add(from.x + (w * i) / n, from.y + (h * i) / n);
    return out;
  }
  const wide = Math.abs(w) >= Math.abs(h), across = wide ? w : h, along = wide ? h : w;
  const rows = Math.max(1, Math.min(40, Math.ceil(Math.abs(along) / 6))),
    n = Math.max(2, Math.min(12, Math.ceil(Math.abs(across) / 40)));
  for (let r = 0; r <= rows; r++)
    for (let i = r ? 0 : 1; i <= n; i++) {
      const a = (across * (r % 2 ? n - i : i)) / n, b = (along * r) / rows;
      add(from.x + (wide ? a : b), from.y + (wide ? b : a));
    }
  return out;
}
module.exports = { stroke };
