"use strict";
// Filling in a form box by box goes forward. It must not look like a way in circles.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { points } = require("../core/wider.cjs");
const form = (what, n, h, open = []) => ["빌리기", "자전거", what, "몇 대", n, "몇 시간", h, "같이 빌리기", "이전 화면으로", ...open].join("\n");
// As in the program: a picture with fewer lines looks empty where the list was.
const grid = (v) => {
  const g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  return g.fill(20, 2, 2 + 200 * v.split("\n").length);
};
const four = ["1", "2", "3", "4"];
test("choosing numbers and typing a name one after the other gives no points", () => {
  const views = [form("도시 자전거", "1", "1"), form("도시 자전거", "1", "1", ["산악 자전거", "어린이 자전거"]), form("어린이 자전거", "1", "1"), form("어린이 자전거", "1", "1", four), form("어린이 자전거", "2", "1"), form("어린이 자전거", "2", "1", four), form("어린이 자전거", "2", "3"), form("어린이 자전거", "2", "3", ["배수현"])];
  const did = ["도시 자전거", "어린이 자전거", "1", "2", "1", "3"].map((label) => ({ action: "click", label }));
  did.push({ action: "fill", text: "배수현", submit: false });
  const sent = did.map((a, i) => ({ ...a, x: 280, y: 160 + 45 * i, effect: "none", left: "남은 것 " + i, feedbackInfo: { confirmed: true }, frame: "f" + i, grid: grid(views[i]), whole: views[i], words: views[i] }));
  assert.equal(points({ context: { goal: "x" }, sent, frame: "end", grid: grid(views[7]), whole: views[7], words: views[7] }), 0);
  // Going back and forth between two pages still does.
  const a = "목록\n하나 있는 것\n둘 있는 것\n셋 있는 것", b = "안내\n여는 시간\n쉬는 날\n오시는 길";
  const round = ["안내", "목록", "안내", "목록", "안내", "목록"].map((label, i) => ({ action: "click", label, x: 100, y: 30, effect: "none", left: "여는 시간 찾기", feedbackInfo: { confirmed: true }, frame: "g" + i, whole: i % 2 ? b : a, words: i % 2 ? b : a }));
  assert.ok(points({ context: { goal: "x" }, sent: round, frame: "end", whole: a, words: a }) >= 2);
});
