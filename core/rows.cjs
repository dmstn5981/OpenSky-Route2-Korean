"use strict";
// An OCR association, never a target resolver. Show a possible nearby
// heading only for well-spaced identical controls in an aligned column.
// No words are accepted from outside the filtered, current observation.
function groupRows(items, targets) {
  const rows = [];
  const groupByLabel = new Map();
  for (const t of targets) {
    const label = t[0].replace(/\s+/gu, "").toLowerCase();
    if (!groupByLabel.has(label)) groupByLabel.set(label, []);
    groupByLabel.get(label).push(t);
  }
  for (const list of groupByLabel.values()) {
    if (list.length < 2 || list.length > 8) continue;
    list.sort((a, b) => a[2] - b[2]);
    const gap = Math.min(...list.slice(1).map((q, i) => q[2] - list[i][2]));
    if (
      gap < 29 ||
      gap > 210 ||
      list.some((q) => Math.abs(q[1] - list[0][1]) > 14)
    )
      continue;
    const tolerance = Math.min(24, Math.round(gap * 0.36));
    const cells = list.map(([, x, y]) =>
      items
        .filter(
          (o) =>
            !o.framed &&
            o.x >= 115 &&
            o.x + o.w / 2 < x - 16 &&
            Math.abs(y - o.y) <= tolerance &&
            o.v.length <= 46 &&
            o.h >= 7 &&
            /[가-힣a-z]/iu.test(o.v),
        )
        .map((o) => ({
          v: o.v,
          l: o.x - o.w / 2,
          h: o.h,
          dy: Math.abs(o.y - y),
        })),
    );
    if (cells.some((c) => !c.length)) continue;
    // Require independent support for a continuous left edge. No nearest
    // label fallbacks for a missing cell or for a control row left blank.
    const combinations = [];
    for (const anchor of cells[0]) {
      const options = cells.map((c) =>
        c
          .filter((o) => Math.abs(o.l - anchor.l) < 19)
          .sort((a, b) => b.h - a.h || a.dy - b.dy),
      );
      if (
        options.some(
          (c) =>
            !c[0] ||
            (c[1] &&
              Math.abs(c[1].h - c[0].h) <= 1 &&
              Math.abs(c[1].dy - c[0].dy) <= 4),
        )
      )
        continue;
      const column = options.map((c) => c[0]);
      if (
        column[0] !== anchor ||
        new Set(
          column.map((o) =>
            o.v.normalize("NFKC").toLowerCase().replace(/\s/gu, ""),
          ),
        ).size !== list.length
      )
        continue;
      const heights = column.map((o) => o.h);
      if (Math.max(...heights) > Math.min(...heights) * 1.45) continue;
      combinations.push({ column, size: Math.min(...heights), left: anchor.l });
    }
    combinations.sort((a, b) => b.size - a.size || a.left - b.left);
    if (!combinations.length) continue;
    const col = combinations[0].column;
    if (rows.length + list.length > 10) continue;
    for (const [i, t] of list.entries()) rows.push([col[i].v, ...t]);
  }
  return rows;
}
module.exports = { groupRows };
