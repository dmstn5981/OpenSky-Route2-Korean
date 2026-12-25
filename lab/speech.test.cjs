"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { safeTranscript, options } = require("../core/speech.cjs");
const { spokenStop } = require("../upstream-0.9.14/app/languages.js");
test("context words are not replacements", () => {
  const request = options("small-gpu");
  assert.equal(request.beam_size, "3");
  assert.equal(request.language, "ko");
  assert.equal(request.no_timestamps, "true");
  assert.equal(options("small").beam_size, "1");
  for (const text of [
    "데이터베이스 탭에서 레디스 찾아봐.",
    "뉴스에서 해외 축구 결과 보여 줘",
    "Reddit 말고 제품 홈페이지에서 찾자",
    "이거 중지하지 마.",
    "듣기 중지.",
  ]) {
    assert.equal(safeTranscript(text), text);
  }
});
test("reject prompt echoes and looping recordings before any desktop action", () => {
  assert.equal(safeTranscript(options("small-gpu").prompt), "");
  for (const text of [
    "...",
    "감사합니다. 감사합니다. 감사합니다. 감사합니다. 감사합니다.",
    "확인 확인 확인 확인 확인 확인 확인",
    "열어줘열어줘열어줘열어줘열어줘열어줘",
    "결과를 다시 보여줘. 결과를 다시 보여줘. 결과를 다시 보여줘. 결과를 다시 보여줘.",
  ])
    assert.equal(safeTranscript(text), "");
  assert.equal(
    safeTranscript("앞으로 두 번, 다음으로 두 번"),
    "앞으로 두 번, 다음으로 두 번",
  );
  assert(spokenStop(safeTranscript("중지.")));
  assert(!spokenStop(safeTranscript("멈추지 마.")));
});
test("more words than anybody can say in that time are not believed",()=>{
 const {unspeakable}=require("../core/speech.cjs");
 assert.equal(unspeakable("가".repeat(238),171),true);
 assert.equal(unspeakable("서울에서 부산 가는 첫 기차가 몇 시에 출발하는지 알아봐 줘",171),false);
 assert.equal(unspeakable("네",20),false);assert.equal(unspeakable("이거 좀 알아봐 줘",60),false);
});
