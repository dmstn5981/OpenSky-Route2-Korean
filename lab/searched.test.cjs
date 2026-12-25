"use strict";
// The model writes out the address of a search. Typed into a line, its words are taken. Opened, it is told where to type them.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { parse } = require("../core/decision.cjs"), { searched } = require("../core/entry.cjs"), { explain } = require("../core/asks.cjs");
const said = (o) => parse(JSON.stringify({ effect: "none", left: "찾기", ...o })),
  typed = (text) => said({ action: "fill", x: 400, y: 40, text, submit: true }).steps.find((s) => s.text !== undefined && s.action !== "click").text;
test("the address of a search, typed into a line, becomes its words", () => {
  assert.equal(typed("https://www.google.com/search?q=%EA%B5%AD%EC%88%98+%EC%A3%BC%EC%B0%A8"), "국수 주차");
  assert.equal(typed("https://search.naver.com/search.naver?where=nexearch&query=%EB%82%A0%EC%94%A8"), "날씨");
  assert.equal(typed("github.com/search?q=opensky&type=code"), "github opensky");
  for (const v of ["youtube.com", "국수 주차", "https://example.com/a?q=1", "https://www.google.com/search?q=%E0%A4%A", ""]) assert.equal(searched(v), "");
});
test.skip("opened, it is no program, and the model is told where the words go", () => {
  assert.throws(() => said({ action: "open", text: "https://www.google.com/search?q=%EB%82%A0%EC%94%A8" }), (e) => e.code === "no_search" || /no_search/.test(e.message));
  assert.match(explain("no_search").why, /fill/u);
});
test("what may not be typed is not let in through a search address", () => {
  for (const v of ["https://www.google.com/search?q=cmd+/c+del", "https://www.google.com/search?q=http://1.2.3.4/x", "https://example.com/a?q=1"]) assert.throws(() => typed(v));
});
