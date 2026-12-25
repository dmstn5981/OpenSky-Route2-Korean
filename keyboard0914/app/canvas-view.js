// Draws what canvas.js sends. Every part gets an edge in the opposite tone, so it stands out from any wallpaper.
const svg = document.querySelector("svg");
const make = (tag, set) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(set)) el.setAttribute(k, v);
  return el;
};
const bright = (c) => {
  const h = c.length === 4 ? [...c.slice(1)].map((x) => x + x).join("") : c.slice(1),
    [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 120;
};
// desk: 0 to 1000 is a square in the middle. screen: 0 to 1000 is the width and the height of the screen itself.
function frame(on) {
  const unit = (innerHeight * (on === "desk" ? 0.92 : 1)) / 1000;
  return on === "desk"
    ? { x: (x) => innerWidth / 2 + (x - 500) * unit, y: (y) => innerHeight * 0.48 + (y - 500) * unit, unit }
    : { x: (x) => (x * innerWidth) / 1000, y: (y) => (y * innerHeight) / 1000, unit };
}
function smooth(p, closed) {
  const at = (i) => (closed ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))]);
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - (closed ? 0 : 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6},${c[1] - (e[1] - b[1]) / 6} ${c[0]},${c[1]}`;
  }
  return d + (closed ? "Z" : "");
}
function part(s, f, wait) {
  const p = s.at.map(([x, y]) => [f.x(x), f.y(y)]),
    edge = bright(s.colour) ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.6)",
    late = `animation-delay:${wait}ms`;
  if (s.kind === "line" || s.kind === "curve") {
    const d = s.kind === "curve" ? smooth(p) : "M" + p.map((q) => q.join(",")).join("L"),
      wide = Math.max(1.5, s.wide * f.unit),
      way = { d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1, "stroke-dasharray": 1, class: "drawn", style: late };
    return [make("path", { ...way, stroke: edge, "stroke-width": wide + 3 }), make("path", { ...way, stroke: s.colour, "stroke-width": wide })];
  }
  if (s.kind === "arrow") {
    // The shaft ends inside the head, so the tip stays sharp and touches the very spot.
    const tip = p.at(-1), before = p.at(-2), wide = Math.max(3, s.wide * f.unit), size = wide * 4,
      a = Math.atan2(tip[1] - before[1], tip[0] - before[0]),
      back = (r, turn) => [tip[0] - r * Math.cos(a + turn), tip[1] - r * Math.sin(a + turn)],
      way = { d: smooth([...p.slice(0, -1), back(size * 0.7, 0)]), fill: "none", "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, class: "drawn", style: late },
      head = "M" + [tip, back(size, 0.45), back(size * 0.75, 0), back(size, -0.45)].map((q) => q.join(",")).join("L") + "Z",
      after = { class: "shown", style: `animation-delay:${wait + 300}ms` };
    return [make("path", { ...way, stroke: edge, "stroke-width": wide + 3 }), make("path", { ...way, stroke: s.colour, "stroke-width": wide }), make("path", { d: head, fill: s.colour, stroke: edge, "stroke-width": 1.5, "stroke-linejoin": "round", ...after })];
  }
  if (s.kind === "round" || s.kind === "frame") {
    const wide = Math.max(3, s.wide * f.unit), gap = wide + 5,
      [l, r] = [p[0][0], p[1][0]].sort((x, y) => x - y), [t, b] = [p[0][1], p[1][1]].sort((x, y) => x - y),
      // An oval through the corners of a box is wider than the box. A little less looks right and still hides nothing.
      k = s.kind === "round" ? 1.22 : 1, rx = ((r - l) / 2) * k + gap, ry = ((b - t) / 2) * k + gap, x = (l + r) / 2, y = (t + b) / 2,
      way = { fill: "none", pathLength: 1, "stroke-dasharray": 1, class: "drawn", style: late, ...(s.kind === "round" ? { cx: x, cy: y, rx, ry } : { x: x - rx, y: y - ry, width: 2 * rx, height: 2 * ry, rx: 6 }) },
      tag = s.kind === "round" ? "ellipse" : "rect";
    return [make(tag, { ...way, stroke: edge, "stroke-width": wide + 3 }), make(tag, { ...way, stroke: s.colour, "stroke-width": wide })];
  }
  if (s.kind === "area" || s.kind === "blob")
    return [make("path", { d: s.kind === "blob" ? smooth(p, true) : "M" + p.map((q) => q.join(",")).join("L") + "Z", fill: s.colour, stroke: edge, "stroke-width": 1.5, "stroke-linejoin": "round", class: "shown", style: late })];
  if (s.kind === "oval" || s.kind === "ring") {
    const o = { cx: p[0][0], cy: p[0][1], rx: s.rx * f.unit, ry: s.ry * f.unit };
    if (s.kind === "oval") return [make("ellipse", { ...o, fill: s.colour, stroke: edge, "stroke-width": 1.5, class: "shown", style: late })];
    const wide = Math.max(1.5, s.wide * f.unit),
      way = { ...o, fill: "none", pathLength: 1, "stroke-dasharray": 1, class: "drawn", style: late };
    return [make("ellipse", { ...way, stroke: edge, "stroke-width": wide + 3 }), make("ellipse", { ...way, stroke: s.colour, "stroke-width": wide })];
  }
  const el = make("text", { x: p[0][0], y: p[0][1], fill: s.colour, stroke: edge, "stroke-width": Math.max(2, s.size * f.unit * 0.08), "paint-order": "stroke", "stroke-linejoin": "round", "font-family": "'Malgun Gothic',system-ui,sans-serif", "font-weight": 700, "font-size": Math.max(12, s.size * f.unit), "text-anchor": "middle", "dominant-baseline": "middle", class: "shown", style: late });
  el.textContent = s.words;
  return [el];
}
sky.on("clear", () => svg.replaceChildren());
sky.on("mark", ({ on, parts }) => {
  const f = frame(on);
  // One after another, as a hand would, but never slower than the next lines come.
  const beat = Math.min(140, 900 / parts.length);
  parts.forEach((s, i) => svg.append(...part(s, f, Math.round(i * beat))));
});
